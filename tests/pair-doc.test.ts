import assert from "node:assert/strict";
import test from "node:test";
import { CHUNK_LIMIT, decodeChunk, encodeChunk, splitText } from "../src/lib/codec.ts";
import { GameError } from "../src/lib/errors.ts";
import {
  acceptDoc,
  createDoc,
  joinDoc,
  journalDoc,
  markDoc,
  mergeDocs,
  sharedXp,
  surpriseDoc,
  viewDoc,
} from "../src/lib/pair-doc.ts";

const at = "2026-12-11T20:00:00.000Z";
const code = "abcd1234";

function pair() {
  return joinDoc(createDoc("Anna", "anna", at), "Béla", "bela", at);
}

function acceptedMission() {
  const task = surpriseDoc(pair(), "anna", "Hozz nekem egy kávét a Magból.", "", "coffee");
  return acceptDoc(task, "bela", "coffee", at);
}

test("there are no built-in missions before or after a partner joins", () => {
  assert.deepEqual(viewDoc(createDoc("Anna", "anna", at), "anna", code).missions, []);
  const doc = pair();
  for (const playerId of ["anna", "bela"]) {
    const state = viewDoc(doc, playerId, code);
    assert.deepEqual(state.missions, []);
    assert.equal(state.xp, 0);
  }
});

test("shared XP is awarded once when both phones have marked", () => {
  const one = markDoc(acceptedMission(), "anna", "coffee");
  assert.equal(sharedXp(one).xp, 0);
  const both = markDoc(one, "bela", "coffee");
  assert.equal(sharedXp(both).xp, 40);
  const again = markDoc(both, "anna", "coffee");
  assert.equal(sharedXp(again).xp, 40);
  assert.equal(viewDoc(again, "bela", code).missions[0]?.complete, true);
});

test("a third phone cannot join and a stranger cannot mark", () => {
  const doc = acceptedMission();
  assert.throws(() => joinDoc(doc, "Dóra", "dora", at), (error: unknown) => {
    return error instanceof GameError && error.status === 409;
  });
  assert.throws(() => markDoc(doc, "dora", "coffee"), (error: unknown) => {
    return error instanceof GameError && error.status === 401;
  });
});

test("a surprise stays sealed for the partner until they accept it", () => {
  const doc = surpriseDoc(pair(), "anna", "A kék sál a zsebemben.", "  operaház  ", "sur-1");
  const hidden = viewDoc(doc, "bela", code).missions[0];
  assert.ok(hidden);
  assert.equal(hidden.sealed, true);
  assert.equal(hidden.body, null);
  assert.equal(hidden.placeName, null);
  assert.equal(hidden.lat, null);
  assert.equal(hidden.isMine, false);
  const author = viewDoc(doc, "anna", code).missions[0];
  assert.equal(author?.body, "A kék sál a zsebemben.");
  assert.equal(author?.isMine, true);
  assert.throws(() => acceptDoc(doc, "anna", "sur-1", at), (error: unknown) => error instanceof GameError && error.status === 409);
  assert.throws(() => markDoc(doc, "anna", "sur-1"), (error: unknown) => error instanceof GameError && error.status === 409);
  assert.throws(() => markDoc(doc, "bela", "sur-1"), (error: unknown) => error instanceof GameError && error.status === 409);
  const opened = acceptDoc(doc, "bela", "sur-1", at);
  const visible = viewDoc(opened, "bela", code).missions[0];
  assert.equal(visible?.sealed, false);
  assert.equal(visible?.placeName, "Operaház");
  assert.equal(visible?.lat, 47.50265);
  assert.equal(visible?.body, "A kék sál a zsebemben.");
});

test("only task text is required; a custom place is just text", () => {
  const doc = pair();
  const text = "Hozz nekem egy kávét a Magból.";
  assert.throws(() => surpriseDoc(doc, "anna", " ", "Lánchíd", "sur-1"),
    (error: unknown) => error instanceof GameError && error.status === 400);
  const coffee = surpriseDoc(doc, "anna", text, "   ", "sur-2");
  const plain = viewDoc(coffee, "anna", code).missions[0];
  assert.equal(plain?.placeName, null);
  assert.equal(plain?.lat, null);
  assert.equal(plain?.body, text);
  const hiddenCoffee = viewDoc(coffee, "bela", code).missions[0];
  assert.equal(hiddenCoffee?.sealed, true);
  assert.equal(hiddenCoffee?.body, null);
  const customPlace = surpriseDoc(coffee, "bela", "Kérj még egy sütit.", " Mag ", "sur-3");
  const latest = viewDoc(customPlace, "bela", code).missions[0];
  assert.equal(latest?.placeName, "Mag");
  assert.equal(latest?.lat, null);
  assert.equal(latest?.lng, null);
  assert.equal(surpriseDoc(customPlace, "bela", "Kérj még egy sütit.", " Mag ", "sur-3"), customPlace);
});

test("legacy marks keep earned XP without returning presets to the list or accepting more marks", () => {
  const doc = journalDoc(acceptedMission(), "anna", "Finom volt a kávé.", "note", at, "coffee");
  doc.marks.push(
    { missionId: "lanchid", playerId: "anna" },
    { missionId: "lanchid", playerId: "bela" },
    { missionId: "gellert", playerId: "anna" },
    { missionId: "gellert", playerId: "anna" },
  );
  const state = viewDoc(doc, "bela", code);
  assert.equal(state.xp, 40);
  assert.deepEqual(state.missions.map((mission) => mission.id), ["coffee"]);
  assert.equal(state.journal[0]?.body, "Finom volt a kávé.");
  assert.throws(() => markDoc(doc, "bela", "gellert"),
    (error: unknown) => error instanceof GameError && error.status === 404);
});

test("completing a task at a known place can unlock the location achievement", () => {
  const doc = surpriseDoc(pair(), "anna", "Találkozzunk este.", "Lánchíd", "meet");
  const accepted = acceptDoc(doc, "bela", "meet", at);
  const done = markDoc(markDoc(accepted, "anna", "meet"), "bela", "meet");
  assert.equal(viewDoc(done, "anna", code).achievements.find((item) => item.id === "hidfo")?.unlocked, true);
});

test("merging two phones keeps both marks and awards XP once", () => {
  const base = acceptedMission();
  const anna = markDoc(base, "anna", "coffee");
  const bela = markDoc(base, "bela", "coffee");
  const merged = mergeDocs(anna, bela);
  assert.equal(sharedXp(merged).xp, 40);
  assert.equal(merged.players.length, 2);
  assert.equal(merged.marks.length, 2);
});

test("chunks round-trip Hungarian text without colons in the stored form", () => {
  const text = JSON.stringify({ place: "Lánchíd", note: "a:b" }).repeat(30);
  const parts = splitText(text);
  assert.ok(parts.length > 1);
  for (const part of parts) assert.ok(encodeChunk(part).length <= CHUNK_LIMIT);
  assert.equal(parts.map((part) => decodeChunk(encodeChunk(part))).join(""), text);
});
