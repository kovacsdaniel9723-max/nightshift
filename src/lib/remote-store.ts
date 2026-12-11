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
const MAX_PARTS = 512;

function unavailable() {
  return new GameError(503, "A közös tárhely most nem érhető el. Próbáld újra.");
}

function notMember() {
  return new GameError(401, "Ismeretlen munkamenet.");
}

export function parsePairCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const code = value.trim().toLowerCase().replace(/[\s-]/g, "");
  if (!/^[a-z0-9]{8}$/.test(code)) return null;
  return code;
}

async function callStore(url: string, init?: RequestInit): Promise<string> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);
    try {
      const response = await fetch(url, { ...init, cache: "no-store", signal: controller.signal });
      if (response.ok) return await response.text();
      if (response.status < 500 && response.status !== 408 && response.status !== 429) break;
    } catch {
      /* The same key write can be retried if the response was lost. */
    } finally {
      clearTimeout(timeout);
    }
    if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 250 * (attempt + 1)));
  }
  throw unavailable();
}

function readJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw unavailable();
  }
}

async function readKey(code: string, key: string): Promise<string | null> {
  const text = await callStore(API + "/GetValue/" + code + "/" + key);
  const parsed = text.trim() ? readJson(text) : null;
  if (parsed == null || parsed === "") return null;
  if (typeof parsed !== "string") throw unavailable();
  return parsed;
}

function decodeValue(encoded: string) {
  try {
    return decodeChunk(encoded);
  } catch {
    throw unavailable();
  }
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

async function loadDoc(code: string): Promise<PairDoc | null> {
  const countEncoded = await readKey(code, "n");
  if (countEncoded == null) return null;
  const count = Number(decodeValue(countEncoded));
  if (!Number.isInteger(count) || count < 1 || count > MAX_PARTS) throw unavailable();
  const parts: string[] = [];
  for (let index = 0; index < count; index += 1) {
    const part = await readKey(code, "c" + index);
    if (part == null) throw unavailable();
    parts.push(decodeValue(part));
  }
  const parsed = readJson(parts.join("")) as Partial<PairDoc> | null;
  if (!parsed || !Array.isArray(parsed.players) || parsed.players.length < 1 || parsed.players.length > 2
    || !parsed.players.every((player) => typeof player?.id === "string" && typeof player.name === "string")
    || !Array.isArray(parsed.marks)
    || (parsed.surprises != null && !Array.isArray(parsed.surprises))
    || (parsed.journal != null && !Array.isArray(parsed.journal))) throw unavailable();
  return {
    v: Number(parsed.v) || 0,
    players: parsed.players,
    marks: parsed.marks,
    surprises: parsed.surprises ?? [],
    journal: parsed.journal ?? [],
  };
}

async function saveDoc(code: string, doc: PairDoc): Promise<void> {
  const parts = splitText(JSON.stringify(doc));
  if (parts.length > MAX_PARTS) throw new GameError(409, "A közös tárhely megtelt. A módosítást nem mentettük.");
  for (let index = 0; index < parts.length; index += 1) {
    await writeKey(code, "c" + index, parts[index]);
  }
  await writeKey(code, "n", String(parts.length));
}

function sameDoc(left: PairDoc, right: PairDoc): boolean {
  return JSON.stringify({ ...left, v: 0 }) === JSON.stringify({ ...right, v: 0 });
}

async function loadMemberDoc(code: string, playerId: string): Promise<PairDoc> {
  const doc = await loadDoc(code);
  if (!doc) throw unavailable();
  if (!doc.players.some((player) => player.id === playerId)) throw notMember();
  return doc;
}

async function changeDoc(inviteCode: string, playerId: string, change: (doc: PairDoc) => PairDoc): Promise<PublicState> {
  const code = parsePairCode(inviteCode);
  if (!code) throw notMember();
  const base = await loadMemberDoc(code, playerId);
  let next = change(base);
  if (next === base) return { ...viewDoc(base, playerId, code), sample: false };
  for (let attempt = 0; attempt < 4; attempt += 1) {
    await saveDoc(code, next);
    const after = await loadMemberDoc(code, playerId);
    if (sameDoc(after, next)) return { ...viewDoc(after, playerId, code), sample: false };
    const merged = mergeDocs(after, next);
    if (sameDoc(after, merged)) return { ...viewDoc(after, playerId, code), sample: false };
    next = { ...merged, v: merged.v + 1 };
  }
  throw unavailable();
}

export async function createSharedPair(name: string): Promise<{ playerId: string; state: PublicState }> {
  const raw = await callStore(API + "/GetAppKey");
  const code = parsePairCode(readJson(raw));
  if (!code) throw unavailable();
  const playerId = crypto.randomUUID();
  const doc = createDoc(name, playerId, new Date().toISOString());
  await saveDoc(code, doc);
  return { playerId, state: await loadShared(code, playerId) };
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
    await saveDoc(code, next);
    const after = await loadDoc(code);
    if (!after) throw unavailable();
    if (after.players.some((player) => player.id === playerId)) {
      return { playerId, state: { ...viewDoc(after, playerId, code), sample: false } };
    }
    base = mergeDocs(after, next);
  }
  throw unavailable();
}

export async function loadShared(inviteCode: string, playerId: string): Promise<PublicState> {
  const code = parsePairCode(inviteCode);
  if (!code) throw notMember();
  const doc = await loadMemberDoc(code, playerId);
  return { ...viewDoc(doc, playerId, code), sample: false };
}

export function markShared(code: string, playerId: string, missionId: string): Promise<PublicState> {
  return changeDoc(code, playerId, (doc) => markDoc(doc, playerId, missionId));
}

export function acceptShared(code: string, playerId: string, missionId: string): Promise<PublicState> {
  return changeDoc(code, playerId, (doc) => acceptDoc(doc, playerId, missionId, new Date().toISOString()));
}

export function surpriseShared(code: string, playerId: string, task: unknown, placeName: unknown, id: string): Promise<PublicState> {
  return changeDoc(code, playerId, (doc) => surpriseDoc(doc, playerId, task, placeName, id));
}

export function journalShared(code: string, playerId: string, body: unknown, missionId?: string | null): Promise<PublicState> {
  const id = crypto.randomUUID();
  const at = new Date().toISOString();
  return changeDoc(code, playerId, (doc) => journalDoc(doc, playerId, body, id, at, missionId));
}

