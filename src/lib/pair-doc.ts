import { GameError } from "./errors";
import {
  cleanName, cleanNote, computeAchievements, levelFromXp, MAX_PLACE_LENGTH, MAX_TASK_LENGTH,
  missionVisibility, readOptionalNote, shouldAward,
} from "./game";
import { findPlace } from "./places";
import type { GameState, PublicMission } from "./types";

// Keep XP earned before the built-in missions were removed.
const LEGACY_REWARDS = new Map([
  ["bazilika", 30], ["romkocsma", 45], ["parlament", 40], ["lanchid", 40],
  ["halaszbastya", 50], ["var", 45], ["gellert", 60], ["szabadsaghid", 35], ["margitsziget", 50],
]);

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

export function sharedXp(doc: PairDoc): { xp: number; awarded: string[] } {
  const players = doc.players.map((player) => player.id);
  const awarded: string[] = [];
  let xp = 0;
  const marks = new Map<string, Set<string>>();
  for (const mark of doc.marks) {
    if (!players.includes(mark.playerId)) continue;
    const who = marks.get(mark.missionId) ?? new Set<string>();
    who.add(mark.playerId);
    marks.set(mark.missionId, who);
  }
  const rewards = new Map(LEGACY_REWARDS);
  for (const mission of doc.surprises) {
    if (mission.acceptedAt) rewards.set(mission.id, mission.xp);
  }
  for (const [missionId, who] of marks) {
    const reward = rewards.get(missionId);
    if (reward == null) continue;
    if (shouldAward(players.length, who.size, false)) {
      awarded.push(missionId);
      xp += reward;
    }
  }
  return { xp, awarded };
}

export function markDoc(doc: PairDoc, playerId: string, missionId: string): PairDoc {
  if (!doc.players.some((player) => player.id === playerId)) throw new GameError(401, "Ismeretlen munkamenet.");
  const surprise = doc.surprises.find((mission) => mission.id === missionId);
  if (!surprise) throw new GameError(404, "Nincs ilyen küldetés.");
  if (!surprise.acceptedAt) throw new GameError(409, "Ez a küldetés még rejtett.");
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

export function surpriseDoc(doc: PairDoc, playerId: string, task: unknown, placeText: unknown, id: string): PairDoc {
  if (!doc.players.some((player) => player.id === playerId)) throw new GameError(401, "Ismeretlen munkamenet.");
  if (doc.surprises.some((mission) => mission.id === id && mission.authorId === playerId)) return doc;
  const body = cleanNote(task, MAX_TASK_LENGTH);
  if (!body) throw new GameError(400, "Írj be egy feladatot legfeljebb 240 karakterben.");
  const placeRaw = readOptionalNote(placeText, MAX_PLACE_LENGTH);
  if (!placeRaw.ok) throw new GameError(400, "A helyszín legfeljebb 60 karakter lehet.");
  const open = doc.surprises.filter((mission) => !mission.acceptedAt).length;
  if (open >= 8) throw new GameError(409, "Egyszerre nyolc rejtett meglepetés lehet.");
  const matched = placeRaw.value ? findPlace(placeRaw.value) : null;
  const letters = Array.from(body);
  const title = letters.length <= 48 ? body : letters.slice(0, 45).join("").trimEnd() + "…";
  const surprise: PairSurprise = {
    id,
    placeKey: matched?.key ?? null,
    title,
    placeName: matched?.placeName ?? placeRaw.value,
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
  if (doc.journal.some((entry) => entry.id === id && entry.playerId === playerId)) return doc;
  const extra = readOptionalNote(text, 400);
  if (!extra.ok || !extra.value) throw new GameError(400, "Ezt a szöveget nem tudom eltenni.");
  if (doc.journal.length >= 80) throw new GameError(409, "A napló megtelt.");
  const linked = doc.surprises.find((mission) =>
    mission.id === missionId && (mission.acceptedAt || mission.authorId === playerId),
  )?.id ?? null;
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
  const awarded = new Set(progress.awarded);
  const level = levelFromXp(progress.xp);
  const names = new Map(doc.players.map((player) => [player.id, player.name]));
  const missions: PublicMission[] = [];
  for (const surprise of doc.surprises.slice().reverse()) {
    const sealed = missionVisibility(
      { isSurprise: true, accepted: surprise.acceptedAt != null, authorId: surprise.authorId },
      playerId,
    ) === "sealed";
    const youMarked = doc.marks.some((mark) => mark.missionId === surprise.id && mark.playerId === playerId);
    const partnerMarked = doc.marks.some((mark) => mark.missionId === surprise.id && mark.playerId !== playerId && names.has(mark.playerId));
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
      isMine: surprise.authorId === playerId,
      accepted: surprise.acceptedAt != null,
      youMarked: sealed ? false : youMarked,
      partnerMarked: sealed ? false : partnerMarked,
      complete: !sealed && awarded.has(surprise.id),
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
      completedPlaceKeys: doc.surprises.flatMap((mission) => mission.placeKey && awarded.has(mission.id) ? [mission.placeKey] : []),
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
