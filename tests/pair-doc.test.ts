import assert from "node:assert/strict";
import test from "node:test";
import { CHUNK_LIMIT, decodeChunk, encodeChunk, splitText } from "../src/lib/codec.ts";
import { GameError } from "../src/lib/errors.ts";
import {
  acceptDoc,
  createDoc,
  joinDoc,
  markDoc,
  mergeDocs,
  sharedXp,
  surpriseDoc,
  viewDoc,
} from "../src/lib/pair-doc.ts";

test("shared XP is awarded once when both phones have marked", () => {
  const anna = createDoc("Anna", "anna", "2026-12-11T20:00:00.000Z");
  const pair = joinDoc(anna, "Béla", "bela", "2026-12-11T20:01:00.000Z");
  const one = markDoc(pair, "anna", "lanchid");
  assert.equal(sharedXp(one).xp, 0);
  const both = markDoc(one, "bela", "lanchid");
  assert.equal(sharedXp(both).xp, 40);
  const again = markDoc(both, "anna", "lanchid");
  assert.equal(sharedXp(again).xp, 40);
});

test("a third phone cannot join and a stranger cannot mark", () => {
  let doc = createDoc("Anna", "anna", "2026-12-11T20:00:00.000Z");
  doc = joinDoc(doc, "Béla", "bela", "2026-12-11T20:01:00.000Z");
  assert.throws(() => joinDoc(doc, "Dóra", "dora", "2026-12-11T20:02:00.000Z"), (error: unknown) => {
    return error instanceof GameError && error.status === 409;
  });
  assert.throws(() => markDoc(doc, "dora", "lanchid"), (error: unknown) => {
    return error instanceof GameError && error.status === 401;
  });
});

test("a surprise stays sealed for the partner until they accept it", () => {
  let doc = createDoc("Anna", "anna", "2026-12-11T20:00:00.000Z");
  doc = joinDoc(doc, "Béla", "bela", "2026-12-11T20:01:00.000Z");
  doc = surpriseDoc(doc, "anna", "A kek sal a zsebemben.", "Operaház", "sur-1");
  const hidden = viewDoc(doc, "bela", "abcd1234").missions.find((mission) => mission.id === "sur-1");
  assert.ok(hidden);
  assert.equal(hidden.sealed, true);
  assert.equal(hidden.body, null);
  assert.equal(JSON.stringify(hidden).includes("sal"), false);
  assert.equal(JSON.stringify(hidden).includes("Opera"), false);
  const author = viewDoc(doc, "anna", "abcd1234").missions.find((mission) => mission.id === "sur-1");
  assert.match(author?.body ?? "", /sal/);
  assert.throws(() => markDoc(doc, "bela", "sur-1"), (error: unknown) => error instanceof GameError && error.status === 409);
  const opened = acceptDoc(doc, "bela", "sur-1", "2026-12-11T20:05:00.000Z");
  const visible = viewDoc(opened, "bela", "abcd1234").missions.find((mission) => mission.id === "sur-1");
  assert.equal(visible?.sealed, false);
  assert.equal(visible?.placeName, "Operaház");
  assert.equal(visible?.lat, 47.50265);
  assert.match(visible?.body ?? "", /sal/);
  const coffee = surpriseDoc(opened, "anna", "Hozz nekem egy kávét a Magból.", "", "sur-2");
  const plain = viewDoc(coffee, "anna", "abcd1234").missions.find((mission) => mission.id === "sur-2");
  assert.equal(plain?.placeName, null);
  assert.equal(plain?.lat, null);
  assert.match(plain?.body ?? "", /Magból/);
  const hiddenCoffee = viewDoc(coffee, "bela", "abcd1234").missions.find((mission) => mission.id === "sur-2");
  assert.equal(hiddenCoffee?.sealed, true);
  assert.equal(JSON.stringify(hiddenCoffee).includes("Magból"), false);
});

test("merging two phones keeps both marks and awards XP once", () => {
  const base = joinDoc(createDoc("Anna", "anna", "2026-12-11T20:00:00.000Z"), "Béla", "bela", "2026-12-11T20:01:00.000Z");
  const anna = markDoc(base, "anna", "lanchid");
  const bela = markDoc(base, "bela", "lanchid");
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
