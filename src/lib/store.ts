import { randomBytes, randomUUID } from "node:crypto";
import { NIGHT_MISSIONS, findSurprise } from "./catalog";
import { GameError } from "./errors";
import {
  cleanName,
  cleanNote,
  computeAchievements,
  levelFromXp,
  missionVisibility,
  parseInviteCode,
  readOptionalNote,
  shouldAward,
} from "./game";
import type { Db, Sql } from "./sql-types";
import type { GameState, PublicMission } from "./types";

const INVITE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

type Member = { pairId: string; xp: number; displayName: string };

type MissionRow = {
  id: string;
  slug: string | null;
  title: string;
  place_name: string;
  body: string;
  lat: number;
  lng: number;
  xp_reward: number;
  is_surprise: boolean;
  author_player_id: string | null;
  accepted_at: string | Date | null;
  xp_awarded: boolean;
};

function num(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function asBool(value: unknown): boolean {
  return value === true || value === 1 || value === "t" || value === "true" || value === "1";
}

function toIso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  const parsed = new Date(String(value));
  return Number.isNaN(parsed.getTime()) ? String(value) : parsed.toISOString();
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && (error as { code: unknown }).code === "23505";
}

export function createInviteCode(): string {
  const bytes = randomBytes(8);
  let code = "";
  for (const byte of bytes) code += INVITE_ALPHABET[byte % INVITE_ALPHABET.length];
  return code;
}

async function requireMember(sql: Sql, code: string, playerId: string): Promise<Member> {
  const rows = await sql<{ pair_id: string; xp: number; display_name: string }>(
    `select p.id as pair_id, p.xp, me.display_name
     from pairs p
     join players me on me.pair_id = p.id
     where p.invite_code = $1 and me.id = $2`,
    [code, playerId],
  );
  const row = rows[0];
  if (!row) throw new GameError(401, "Ismeretlen munkamenet.");
  return { pairId: String(row.pair_id), xp: num(row.xp), displayName: String(row.display_name) };
}

export async function createPair(
  db: Db,
  displayName: string,
  inviteCode?: string,
): Promise<{ inviteCode: string; playerId: string }> {
  const name = cleanName(displayName);
  if (!name) throw new GameError(400, "Írd be a neved.");
  if (inviteCode != null && parseInviteCode(inviteCode) !== inviteCode) {
    throw new GameError(400, "Érvénytelen kód.");
  }
  let last: unknown;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const code = inviteCode ?? createInviteCode();
    const pairId = randomUUID();
    const playerId = randomUUID();
    try {
      await db.transaction(async (sql) => {
        await sql("insert into pairs (id, invite_code) values ($1, $2)", [pairId, code]);
        await sql("insert into players (id, pair_id, display_name) values ($1, $2, $3)", [playerId, pairId, name]);
        for (let index = 0; index < NIGHT_MISSIONS.length; index += 1) {
          const mission = NIGHT_MISSIONS[index];
          await sql(
            `insert into missions (
               id, pair_id, slug, title, place_name, body, lat, lng, xp_reward, is_surprise, sort_order
             ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, false, $10)`,
            [
              randomUUID(),
              pairId,
              mission.slug,
              mission.title,
              mission.placeName,
              mission.body,
              mission.lat,
              mission.lng,
              mission.xp,
              index,
            ],
          );
        }
      });
      return { inviteCode: code, playerId };
    } catch (error) {
      last = error;
      if (inviteCode || !isUniqueViolation(error) || attempt === 4) throw error;
    }
  }
  throw last instanceof Error ? last : new GameError(500, "Váratlan hiba.");
}

export async function joinPair(db: Db, code: string, displayName: string): Promise<{ playerId: string }> {
  const invite = parseInviteCode(code);
  const name = cleanName(displayName);
  if (!invite) throw new GameError(404, "Nincs ilyen meghívó.");
  if (!name) throw new GameError(400, "Írd be a neved.");
  const playerId = randomUUID();
  await db.transaction(async (sql) => {
    const pairs = await sql<{ id: string }>("select id from pairs where invite_code = $1 for update", [invite]);
    const pair = pairs[0];
    if (!pair) throw new GameError(404, "Nincs ilyen meghívó.");
    const counts = await sql<{ n: number }>("select count(*)::int as n from players where pair_id = $1", [pair.id]);
    if (num(counts[0]?.n) >= 2) throw new GameError(409, "Ez a pár már teljes.");
    await sql("insert into players (id, pair_id, display_name) values ($1, $2, $3)", [playerId, pair.id, name]);
  });
  return { playerId };
}

export async function getState(db: Db, code: string, playerId: string): Promise<GameState> {
  return db.transaction(async (sql) => {
    const member = await requireMember(sql, code, playerId);
    const players = await sql<{ id: string; display_name: string }>(
      `select id, display_name
       from players
       where pair_id = $1
       order by created_at, id`,
      [member.pairId],
    );
    const missions = await sql<MissionRow>(
      `select id, slug, title, place_name, body, lat, lng, xp_reward, is_surprise,
              author_player_id, accepted_at, xp_awarded
       from missions
       where pair_id = $1
       order by sort_order, created_at`,
      [member.pairId],
    );
    const marks = await sql<{ mission_id: string; player_id: string }>(
      `select mm.mission_id, mm.player_id
       from mission_marks mm
       join missions m on m.id = mm.mission_id
       where m.pair_id = $1`,
      [member.pairId],
    );
    const journal = await sql<{ id: string; body: string; created_at: string | Date; display_name: string }>(
      `select j.id, j.body, j.created_at, pl.display_name
       from journal_entries j
       join players pl on pl.id = j.player_id
       where j.pair_id = $1
       order by j.created_at desc
       limit 50`,
      [member.pairId],
    );
    const names = new Map(players.map((player) => [String(player.id), String(player.display_name)]));
    const publicMissions: PublicMission[] = missions.map((mission) => {
      const authorId = mission.author_player_id ? String(mission.author_player_id) : null;
      const accepted = mission.accepted_at != null;
      const sealed =
        missionVisibility(
          { isSurprise: asBool(mission.is_surprise), accepted, authorId },
          playerId,
        ) === "sealed";
      const missionMarks = marks.filter((mark) => String(mark.mission_id) === String(mission.id));
      const youMarked = missionMarks.some((mark) => String(mark.player_id) === playerId);
      const partnerMarked = missionMarks.some((mark) => String(mark.player_id) !== playerId);
      if (sealed) {
        return {
          id: String(mission.id),
          sealed: true,
          isSurprise: true,
          title: null,
          placeName: null,
          body: null,
          lat: null,
          lng: null,
          xpReward: null,
          authorName: authorId ? names.get(authorId) ?? null : null,
          isMine: authorId === playerId,
          accepted: false,
          youMarked: false,
          partnerMarked: false,
          complete: false,
        };
      }
      return {
        id: String(mission.id),
        sealed: false,
        isSurprise: asBool(mission.is_surprise),
        title: String(mission.title),
        placeName: String(mission.place_name),
        body: String(mission.body),
        lat: num(mission.lat),
        lng: num(mission.lng),
        xpReward: num(mission.xp_reward),
        authorName: authorId ? names.get(authorId) ?? null : null,
        isMine: authorId === playerId,
        accepted,
        youMarked,
        partnerMarked,
        complete: asBool(mission.xp_awarded),
      };
    });
    const completedSlugs = missions
      .filter((mission) => asBool(mission.xp_awarded) && mission.slug)
      .map((mission) => String(mission.slug));
    const level = levelFromXp(member.xp);
    return {
      inviteCode: code,
      xp: member.xp,
      level: level.level,
      levelName: level.name,
      levelCurrent: level.current,
      levelSpan: level.span,
      players: players.map((player) => ({
        displayName: String(player.display_name),
        isYou: String(player.id) === playerId,
      })),
      missions: publicMissions,
      achievements: computeAchievements({
        playerCount: players.length,
        completedSlugs,
        journalCount: journal.length,
        acceptedSurprises: missions.filter((mission) => asBool(mission.is_surprise) && mission.accepted_at != null).length,
        level: level.level,
      }),
      journal: journal.map((entry) => ({
        id: String(entry.id),
        authorName: String(entry.display_name),
        body: String(entry.body),
        createdAt: toIso(entry.created_at),
        missionId: null,
        missionTitle: null,
      })),
    };
  });
}

export async function markMission(db: Db, code: string, playerId: string, missionId: string): Promise<GameState> {
  await db.transaction(async (sql) => {
    const member = await requireMember(sql, code, playerId);
    const found = await sql<MissionRow>(
      `select id, slug, title, place_name, body, lat, lng, xp_reward, is_surprise,
              author_player_id, accepted_at, xp_awarded
       from missions
       where id = $1 and pair_id = $2`,
      [missionId, member.pairId],
    );
    const mission = found[0];
    if (!mission) throw new GameError(404, "Nincs ilyen küldetés.");
    if (asBool(mission.is_surprise) && mission.accepted_at == null) {
      throw new GameError(409, "Ez a küldetés még rejtett.");
    }
    await sql(
      `insert into mission_marks (mission_id, player_id)
       select m.id, me.id
       from missions m
       join pairs p on p.id = m.pair_id
       join players me on me.pair_id = p.id
       where m.id = $1 and p.invite_code = $2 and me.id = $3
         and (m.is_surprise = false or m.accepted_at is not null)
       on conflict do nothing`,
      [missionId, code, playerId],
    );
    const markCount = await sql<{ n: number }>("select count(*)::int as n from mission_marks where mission_id = $1", [
      missionId,
    ]);
    const playerCount = await sql<{ n: number }>("select count(*)::int as n from players where pair_id = $1", [
      member.pairId,
    ]);
    if (shouldAward(num(playerCount[0]?.n), num(markCount[0]?.n), asBool(mission.xp_awarded))) {
      const awarded = await sql<{ xp_reward: number }>(
        `update missions
         set xp_awarded = true
         where id = $1 and pair_id = $2 and xp_awarded = false
         returning xp_reward`,
        [missionId, member.pairId],
      );
      if (awarded[0]) {
        await sql("update pairs set xp = xp + $1 where id = $2 and invite_code = $3", [
          num(awarded[0].xp_reward),
          member.pairId,
          code,
        ]);
      }
    }
  });
  return getState(db, code, playerId);
}

export async function acceptSurprise(db: Db, code: string, playerId: string, missionId: string): Promise<GameState> {
  await db.transaction(async (sql) => {
    const member = await requireMember(sql, code, playerId);
    const found = await sql<{ author_player_id: string | null; is_surprise: boolean; accepted_at: string | null }>(
      `select author_player_id, is_surprise, accepted_at
       from missions
       where id = $1 and pair_id = $2`,
      [missionId, member.pairId],
    );
    const mission = found[0];
    if (!mission || !asBool(mission.is_surprise)) throw new GameError(404, "Nincs ilyen küldetés.");
    if (String(mission.author_player_id) === playerId) {
      throw new GameError(409, "A saját meglepetésedet nem fogadhatod el.");
    }
    if (mission.accepted_at != null) return;
    const updated = await sql<{ id: string }>(
      `update missions
       set accepted_at = now(), recipient_player_id = $1
       where id = $2 and pair_id = $3 and is_surprise = true and author_player_id <> $1 and accepted_at is null
       returning id`,
      [playerId, missionId, member.pairId],
    );
    if (!updated[0]) throw new GameError(409, "Ezt a meglepetést nem tudod elfogadni.");
  });
  return getState(db, code, playerId);
}

export async function leaveSurprise(
  db: Db,
  code: string,
  playerId: string,
  placeKey: string,
  note: unknown,
): Promise<GameState> {
  const place = findSurprise(placeKey);
  if (!place) throw new GameError(400, "Válassz egy budapesti helyet.");
  const extra = readOptionalNote(note, 180);
  if (!extra.ok) throw new GameError(400, "Ezt a szöveget nem tudom eltenni.");
  const body = extra.value ? place.body + " " + extra.value : place.body;
  if (body.length > 700) throw new GameError(400, "Ezt a szöveget nem tudom eltenni.");
  await db.transaction(async (sql) => {
    const member = await requireMember(sql, code, playerId);
    const open = await sql<{ n: number }>(
      `select count(*)::int as n
       from missions
       where pair_id = $1 and is_surprise = true and accepted_at is null`,
      [member.pairId],
    );
    if (num(open[0]?.n) >= 8) throw new GameError(409, "Egyszerre nyolc rejtett meglepetés lehet.");
    await sql(
      `insert into missions (
         id, pair_id, slug, title, place_name, body, lat, lng, xp_reward, is_surprise, author_player_id, sort_order
       )
       select $1, p.id, null, $2, $3, $4, $5, $6, $7, true, me.id, 1000
       from pairs p
       join players me on me.pair_id = p.id
       where p.invite_code = $8 and me.id = $9`,
      [randomUUID(), place.title, place.placeName, body, place.lat, place.lng, place.xp, code, playerId],
    );
  });
  return getState(db, code, playerId);
}

export async function addJournal(db: Db, code: string, playerId: string, text: unknown): Promise<GameState> {
  const body = cleanNote(text, 400);
  if (!body) throw new GameError(400, "Ezt a szöveget nem tudom eltenni.");
  await db.transaction(async (sql) => {
    const member = await requireMember(sql, code, playerId);
    const counts = await sql<{ n: number }>("select count(*)::int as n from journal_entries where pair_id = $1", [
      member.pairId,
    ]);
    if (num(counts[0]?.n) >= 80) throw new GameError(409, "A napló megtelt.");
    const inserted = await sql<{ id: string }>(
      `insert into journal_entries (id, pair_id, player_id, body)
       select $1, p.id, me.id, $2
       from pairs p
       join players me on me.pair_id = p.id
       where p.invite_code = $3 and me.id = $4
       returning id`,
      [randomUUID(), body, code, playerId],
    );
    if (!inserted[0]) throw new GameError(401, "Ismeretlen munkamenet.");
  });
  return getState(db, code, playerId);
}
