import { NIGHT_MISSIONS, SURPRISE_PLACES } from "./catalog";
import { GameError } from "./errors";
import { cleanName, cleanNote, computeAchievements, levelFromXp, missionVisibility, readOptionalNote, shouldAward } from "./game";
import type { GameState, PublicMission } from "./types";

export type PairPlayer = { id: string; name: string; at: string };

export type PairMark = { missionId: string; playerId: string };

export type PairSurprise = {
  id: string;
  placeKey: string | null;
  title: string;
  placeName: string | null;
  body: string;
  lat: number | null;
  lng: number | null;
  xp: number;
  authorId: string;
  acceptedAt: string | null;
};

export type PairJournal = { id: string; playerId: string; body: string; at: string; missionId?: string | null };

export type PairDoc = {
  v: number;
  players: PairPlayer[];
  marks: PairMark[];
  surprises: PairSurprise[];
  journal: PairJournal[];
};

export function emptyDoc(): PairDoc {
  return { v: 0, players: [], marks: [], surprises: [], journal: [] };
}

export function createDoc(name: string, playerId: string, at: string): PairDoc {
  const clean = cleanName(name);
  if (!clean) throw new GameError(400, "Írd be a neved.");
  return { v: 1, players: [{ id: playerId, name: clean, at }], marks: [], surprises: [], journal: [] };
}

export function joinDoc(doc: PairDoc, name: string, playerId: string, at: string): PairDoc {
  const clean = cleanName(name);
  if (!clean) throw new GameError(400, "Írd be a neved.");
  if (doc.players.some((player) => player.id === playerId)) return doc;
  if (doc.players.length >= 2) throw new GameError(409, "Ez a pár már teljes.");
  return {
    ...doc,
    v: doc.v + 1,
    players: doc.players.concat({ id: playerId, name: clean, at }),
  };
}

function rewardOf(doc: PairDoc, missionId: string): number {
  const seed = NIGHT_MISSIONS.find((mission) => mission.slug === missionId);
  if (seed) return seed.xp;
  return doc.surprises.find((mission) => mission.id === missionId)?.xp ?? 0;
}

function knownMission(doc: PairDoc, missionId: string): boolean {
  return NIGHT_MISSIONS.some((mission) => mission.slug === missionId) || doc.surprises.some((mission) => mission.id === missionId);
}

export function sharedXp(doc: PairDoc): { xp: number; awarded: string[] } {
  const players = doc.players.map((player) => player.id);
  const awarded: string[] = [];
  let xp = 0;
  const ids = NIGHT_MISSIONS.map((mission) => mission.slug).concat(doc.surprises.map((mission) => mission.id));
  for (const missionId of ids) {
    const who = new Set(
      doc.marks.filter((mark) => mark.missionId === missionId && players.includes(mark.playerId)).map((mark) => mark.playerId),
    );
    if (shouldAward(players.length, who.size, false)) {
      awarded.push(missionId);
      xp += rewardOf(doc, missionId);
    }
  }
  return { xp, awarded };
}

export function markDoc(doc: PairDoc, playerId: string, missionId: string): PairDoc {
  if (!doc.players.some((player) => player.id === playerId)) throw new GameError(401, "Ismeretlen munkamenet.");
  if (!knownMission(doc, missionId)) throw new GameError(404, "Nincs ilyen küldetés.");
  const surprise = doc.surprises.find((mission) => mission.id === missionId);
  if (surprise && !surprise.acceptedAt) throw new GameError(409, "Ez a küldetés még rejtett.");
  if (doc.marks.some((mark) => mark.missionId === missionId && mark.playerId === playerId)) return doc;
  return { ...doc, v: doc.v + 1, marks: doc.marks.concat({ missionId, playerId }) };
}

export function acceptDoc(doc: PairDoc, playerId: string, missionId: string, at: string): PairDoc {
  if (!doc.players.some((player) => player.id === playerId)) throw new GameError(401, "Ismeretlen munkamenet.");
  const surprise = doc.surprises.find((mission) => mission.id === missionId);
  if (!surprise) throw new GameError(404, "Nincs ilyen küldetés.");
  if (surprise.authorId === playerId) throw new GameError(409, "A saját meglepetésedet nem fogadhatod el.");
  if (surprise.acceptedAt) return doc;
  return {
    ...doc,
    v: doc.v + 1,
    surprises: doc.surprises.map((mission) => (mission.id === missionId ? { ...mission, acceptedAt: at } : mission)),
  };
}

function matchPlace(name: string): { key: string; lat: number; lng: number } | null {
  const needle = name.trim().toLowerCase();
  const known = [
    ...SURPRISE_PLACES.map((place) => ({ key: place.key, placeName: place.placeName, lat: place.lat, lng: place.lng })),
    ...NIGHT_MISSIONS.map((place) => ({ key: place.slug, placeName: place.placeName, lat: place.lat, lng: place.lng })),
  ];
  return known.find((place) => place.placeName.toLowerCase() === needle) ?? null;
}

export function surpriseDoc(doc: PairDoc, playerId: string, task: unknown, placeText: unknown, id: string): PairDoc {
  if (!doc.players.some((player) => player.id === playerId)) throw new GameError(401, "Ismeretlen munkamenet.");
  const body = cleanNote(task, 240);
  if (!body) throw new GameError(400, "Írd be a feladatot.");
  const placeRaw = readOptionalNote(placeText, 60);
  if (!placeRaw.ok) throw new GameError(400, "A hely túl hosszú.");
  const open = doc.surprises.filter((mission) => !mission.acceptedAt).length;
  if (open >= 8) throw new GameError(409, "Egyszerre nyolc rejtett meglepetés lehet.");
  const matched = placeRaw.value ? matchPlace(placeRaw.value) : null;
  const title = body.length <= 48 ? body : body.slice(0, 45).trimEnd() + "…";
  const surprise: PairSurprise = {
    id,
    placeKey: matched?.key ?? null,
    title,
    placeName: placeRaw.value,
    body,
    lat: matched?.lat ?? null,
    lng: matched?.lng ?? null,
    xp: 40,
    authorId: playerId,
    acceptedAt: null,
  };
  return { ...doc, v: doc.v + 1, surprises: doc.surprises.concat(surprise) };
}

export function journalDoc(
  doc: PairDoc,
  playerId: string,
  text: unknown,
  id: string,
  at: string,
  missionId?: string | null,
): PairDoc {
  if (!doc.players.some((player) => player.id === playerId)) throw new GameError(401, "Ismeretlen munkamenet.");
  const extra = readOptionalNote(text, 400);
  if (!extra.ok || !extra.value) throw new GameError(400, "Ezt a szöveget nem tudom eltenni.");
  if (doc.journal.length >= 80) throw new GameError(409, "A napló megtelt.");
  const linked = missionId && knownMission(doc, missionId) ? missionId : null;
  return {
    ...doc,
    v: doc.v + 1,
    journal: [{ id, playerId, body: extra.value, at, missionId: linked }, ...doc.journal],
  };
}

export function mergeDocs(left: PairDoc, right: PairDoc): PairDoc {
  const players: PairPlayer[] = [];
  for (const player of left.players.concat(right.players)) {
    if (players.some((item) => item.id === player.id)) continue;
    if (players.length >= 2) continue;
    players.push(player);
  }
  const marks: PairMark[] = [];
  for (const mark of left.marks.concat(right.marks)) {
    if (marks.some((item) => item.missionId === mark.missionId && item.playerId === mark.playerId)) continue;
    if (!players.some((player) => player.id === mark.playerId)) continue;
    marks.push(mark);
  }
  const surprises: PairSurprise[] = [];
  for (const surprise of left.surprises.concat(right.surprises)) {
    const index = surprises.findIndex((item) => item.id === surprise.id);
    if (index === -1) {
      surprises.push(surprise);
      continue;
    }
    const current = surprises[index];
    surprises[index] = {
      ...current,
      acceptedAt: current.acceptedAt ?? surprise.acceptedAt,
    };
  }
  const journal: PairJournal[] = [];
  for (const entry of left.journal.concat(right.journal)) {
    if (journal.some((item) => item.id === entry.id)) continue;
    journal.push(entry);
  }
  journal.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  return {
    v: Math.max(left.v, right.v),
    players,
    marks,
    surprises,
    journal: journal.slice(0, 80),
  };
}

export function viewDoc(doc: PairDoc, playerId: string, inviteCode: string): GameState {
  const progress = sharedXp(doc);
  const level = levelFromXp(progress.xp);
  const names = new Map(doc.players.map((player) => [player.id, player.name]));
  const missions: PublicMission[] = [];
  for (const mission of NIGHT_MISSIONS) {
    const youMarked = doc.marks.some((mark) => mark.missionId === mission.slug && mark.playerId === playerId);
    const partnerMarked = doc.marks.some((mark) => mark.missionId === mission.slug && mark.playerId !== playerId);
    missions.push({
      id: mission.slug,
      sealed: false,
      isSurprise: false,
      title: mission.title,
      placeName: mission.placeName,
      body: mission.body,
      lat: mission.lat,
      lng: mission.lng,
      xpReward: mission.xp,
      authorName: null,
      accepted: true,
      youMarked,
      partnerMarked,
      complete: progress.awarded.includes(mission.slug),
    });
  }
  for (const surprise of doc.surprises) {
    const sealed = missionVisibility(
      { isSurprise: true, accepted: surprise.acceptedAt != null, authorId: surprise.authorId },
      playerId,
    ) === "sealed";
    const youMarked = doc.marks.some((mark) => mark.missionId === surprise.id && mark.playerId === playerId);
    const partnerMarked = doc.marks.some((mark) => mark.missionId === surprise.id && mark.playerId !== playerId);
    missions.push({
      id: surprise.id,
      sealed,
      isSurprise: true,
      title: sealed ? null : surprise.title,
      placeName: sealed ? null : surprise.placeName,
      body: sealed ? null : surprise.body,
      lat: sealed ? null : surprise.lat,
      lng: sealed ? null : surprise.lng,
      xpReward: sealed ? null : surprise.xp,
      authorName: names.get(surprise.authorId) ?? null,
      accepted: surprise.acceptedAt != null,
      youMarked: sealed ? false : youMarked,
      partnerMarked: sealed ? false : partnerMarked,
      complete: sealed ? false : progress.awarded.includes(surprise.id),
    });
  }
  return {
    inviteCode,
    xp: progress.xp,
    level: level.level,
    levelName: level.name,
    levelCurrent: level.current,
    levelSpan: level.span,
    players: doc.players.map((player) => ({ displayName: player.name, isYou: player.id === playerId })),
    missions,
    achievements: computeAchievements({
      playerCount: doc.players.length,
      completedSlugs: progress.awarded,
      journalCount: doc.journal.length,
      acceptedSurprises: doc.surprises.filter((mission) => mission.acceptedAt).length,
      level: level.level,
    }),
    journal: doc.journal.map((entry) => {
      const linked = entry.missionId ? missions.find((mission) => mission.id === entry.missionId) : undefined;
      const hidden = linked?.sealed === true;
      return {
        id: entry.id,
        authorName: names.get(entry.playerId) ?? "",
        body: entry.body,
        createdAt: entry.at,
        missionId: hidden ? null : entry.missionId ?? null,
        missionTitle: hidden ? null : linked?.title ?? null,
      };
    }),
  };
}
