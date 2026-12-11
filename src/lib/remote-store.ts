import { CHUNK_LIMIT, decodeChunk, encodeChunk, splitText } from "./codec";
import { GameError } from "./errors";
import {
  acceptDoc,
  createDoc,
  joinDoc,
  journalDoc,
  markDoc,
  mergeDocs,
  surpriseDoc,
  viewDoc,
  type PairDoc,
} from "./pair-doc";
import type { PublicState } from "./types";

const API = "https://keyvalue.immanuel.co/api/KeyVal";

export function parsePairCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const code = value.trim().toLowerCase().replace(/[\s-]/g, "");
  if (!/^[a-z0-9]{8}$/.test(code)) return null;
  return code;
}

async function callStore(url: string, init?: RequestInit): Promise<string> {
  let last = "";
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      const response = await fetch(url, { ...init, cache: "no-store" });
      if (response.ok) return response.text();
      last = String(response.status);
    } catch {
      last = "network";
    }
    await new Promise((resolve) => setTimeout(resolve, 250 * (attempt + 1)));
  }
  throw new GameError(503, "Most nem érem el a közös játékot. (" + last + ")");
}

async function readKey(code: string, key: string): Promise<string | null> {
  const text = await callStore(API + "/GetValue/" + code + "/" + key);
  if (!text || text === "null") return null;
  const parsed = JSON.parse(text) as unknown;
  if (typeof parsed !== "string" || parsed === "") return null;
  return parsed;
}

async function writeKey(code: string, key: string, value: string): Promise<void> {
  const encoded = encodeChunk(value);
  if (encoded.length > CHUNK_LIMIT) throw new GameError(500, "A közös adat egy darabja túl nagy.");
  await callStore(API + "/UpdateValue/" + code + "/" + key + "/" + encoded, {
    method: "POST",
    headers: { "content-type": "text/plain" },
    body: "",
  });
}

export async function loadDoc(code: string): Promise<PairDoc | null> {
  const countEncoded = await readKey(code, "n");
  if (!countEncoded) return null;
  const count = Number(decodeChunk(countEncoded));
  if (!Number.isInteger(count) || count < 1 || count > 40) return null;
  const parts: string[] = [];
  for (let index = 0; index < count; index += 1) {
    const part = await readKey(code, "c" + index);
    if (part == null) return null;
    parts.push(decodeChunk(part));
  }
  const parsed = JSON.parse(parts.join("")) as PairDoc;
  if (!parsed || !Array.isArray(parsed.players) || !Array.isArray(parsed.marks)) return null;
  return {
    v: Number(parsed.v) || 0,
    players: parsed.players,
    marks: parsed.marks,
    surprises: Array.isArray(parsed.surprises) ? parsed.surprises : [],
    journal: Array.isArray(parsed.journal) ? parsed.journal : [],
  };
}

export async function saveDoc(code: string, doc: PairDoc): Promise<void> {
  const parts = splitText(JSON.stringify(doc));
  for (let index = 0; index < parts.length; index += 1) {
    await writeKey(code, "c" + index, parts[index]);
  }
  await writeKey(code, "n", String(parts.length));
}

function sameDoc(left: PairDoc, right: PairDoc): boolean {
  return JSON.stringify({ ...left, v: 0 }) === JSON.stringify({ ...right, v: 0 });
}

async function changeDoc(code: string, playerId: string, change: (doc: PairDoc) => PairDoc): Promise<PublicState> {
  let base = await loadDoc(code);
  if (!base) throw new GameError(404, "Nincs ilyen meghívó.");
  if (!base.players.some((player) => player.id === playerId)) throw new GameError(401, "Ismeretlen munkamenet.");
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const next = change(base);
    next.v = base.v + 1;
    await saveDoc(code, next);
    const after = await loadDoc(code);
    if (!after) throw new GameError(503, "Most nem érem el a közös játékot.");
    if (sameDoc(after, next)) return { ...viewDoc(after, playerId, code), sample: false };
    base = mergeDocs(after, next);
  }
  return { ...viewDoc(base, playerId, code), sample: false };
}

export async function createSharedPair(name: string): Promise<{ playerId: string; state: PublicState }> {
  const raw = await callStore(API + "/GetAppKey");
  const code = parsePairCode(JSON.parse(raw) as string);
  if (!code) throw new GameError(503, "Most nem érem el a közös játékot.");
  const playerId = crypto.randomUUID();
  const doc = createDoc(name, playerId, new Date().toISOString());
  await saveDoc(code, doc);
  return { playerId, state: { ...viewDoc(doc, playerId, code), sample: false } };
}

export async function joinSharedPair(inviteCode: string, name: string): Promise<{ playerId: string; state: PublicState }> {
  const code = parsePairCode(inviteCode);
  if (!code) throw new GameError(404, "Nincs ilyen meghívó.");
  let base = await loadDoc(code);
  if (!base) throw new GameError(404, "Nincs ilyen meghívó.");
  const playerId = crypto.randomUUID();
  const at = new Date().toISOString();
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const next = joinDoc(base, name, playerId, at);
    next.v = base.v + 1;
    await saveDoc(code, next);
    const after = await loadDoc(code);
    if (!after) throw new GameError(503, "Most nem érem el a közös játékot.");
    if (after.players.some((player) => player.id === playerId)) {
      return { playerId, state: { ...viewDoc(after, playerId, code), sample: false } };
    }
    base = mergeDocs(after, next);
  }
  throw new GameError(503, "Most nem érem el a közös játékot.");
}

export async function loadShared(code: string, playerId: string): Promise<PublicState> {
  const doc = await loadDoc(code);
  if (!doc) throw new GameError(401, "Ismeretlen munkamenet.");
  if (!doc.players.some((player) => player.id === playerId)) throw new GameError(401, "Ismeretlen munkamenet.");
  return { ...viewDoc(doc, playerId, code), sample: false };
}

export function markShared(code: string, playerId: string, missionId: string): Promise<PublicState> {
  return changeDoc(code, playerId, (doc) => markDoc(doc, playerId, missionId));
}

export function acceptShared(code: string, playerId: string, missionId: string): Promise<PublicState> {
  return changeDoc(code, playerId, (doc) => acceptDoc(doc, playerId, missionId, new Date().toISOString()));
}

export function surpriseShared(code: string, playerId: string, task: unknown, placeName: unknown): Promise<PublicState> {
  return changeDoc(code, playerId, (doc) => surpriseDoc(doc, playerId, task, placeName, crypto.randomUUID()));
}

export function journalShared(code: string, playerId: string, body: unknown, missionId?: string | null): Promise<PublicState> {
  return changeDoc(code, playerId, (doc) => journalDoc(doc, playerId, body, crypto.randomUUID(), new Date().toISOString(), missionId));
}

