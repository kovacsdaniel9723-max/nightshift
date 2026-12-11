import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { decodeChunk, encodeChunk, splitText } from "../src/lib/codec.ts";
import { GameError } from "../src/lib/errors.ts";
import { createDoc, type PairDoc } from "../src/lib/pair-doc.ts";
import {
  acceptShared, createSharedPair, joinSharedPair, loadShared, markShared, surpriseShared,
} from "../src/lib/remote-store.ts";

function fakeStore(t: TestContext) {
  const keys = new Map<string, string>();
  const fake = { keys, ignoreUpdates: false };
  const codes = ["abcd1234", "abcd5678"];
  t.mock.method(globalThis, "fetch", async (input: string, init?: RequestInit) => {
    const [, , , action, code, key, value] = new URL(input).pathname.split("/");
    if (action === "GetAppKey") return Response.json(codes.shift());
    if (action === "GetValue") return Response.json(keys.get(`${code}/${key}`) ?? null);
    if (action === "UpdateValue" && init?.method === "POST") {
      if (!fake.ignoreUpdates) keys.set(`${code}/${key}`, value);
      return Response.json(true);
    }
    throw new Error("Unexpected request");
  });
  return fake;
}

function seed(keys: Map<string, string>, code: string, doc: PairDoc) {
  const parts = splitText(JSON.stringify(doc));
  parts.forEach((part, index) => keys.set(`${code}/c${index}`, encodeChunk(part)));
  keys.set(`${code}/n`, encodeChunk(String(parts.length)));
  return parts.length;
}

function status(expected: number) {
  return (error: unknown) => error instanceof GameError && error.status === expected;
}

test("two sessions share a text-only mission from sending to completion", async (t) => {
  fakeStore(t);
  const first = await createSharedPair("Anna");
  const code = first.state.inviteCode;
  const second = await joinSharedPair(code.toUpperCase(), "Anna");
  assert.notEqual(first.playerId, second.playerId);
  assert.deepEqual(first.state.missions, []);
  assert.deepEqual(second.state.missions, []);
  const task = "Hozz nekem egy kávét a Magból.";
  const sent = await surpriseShared(code, first.playerId, task, "", "coffee");
  assert.equal(sent.missions[0]?.body, task);
  assert.equal(sent.missions[0]?.isMine, true);
  const received = await loadShared(code, second.playerId);
  assert.equal(received.missions[0]?.sealed, true);
  assert.equal(received.missions[0]?.body, null);
  assert.equal(received.missions[0]?.isMine, false);
  const opened = await acceptShared(code, second.playerId, "coffee");
  assert.equal(opened.missions[0]?.body, task);
  assert.equal(opened.missions[0]?.placeName, null);
  assert.equal((await markShared(code, second.playerId, "coffee")).xp, 0);
  assert.equal((await markShared(code, first.playerId, "coffee")).xp, 40);
  assert.equal((await loadShared(code, second.playerId)).xp, 40);

  const another = await createSharedPair("Béla");
  await assert.rejects(loadShared(another.state.inviteCode, first.playerId), status(401));
  await assert.rejects(surpriseShared(code, another.playerId, "Ne jelenjen meg.", null, "foreign"), status(401));
});

test("a larger legacy document can still load and accept a mission", async (t) => {
  const { keys } = fakeStore(t);
  const code = "abcd1234";
  const doc = createDoc("Anna", "anna", "2026-12-11T20:00:00.000Z");
  doc.journal = Array.from({ length: 20 }, (_, i) => ({
    id: `note-${i}`, playerId: "anna", body: "ő".repeat(240), at: "2026-12-11T20:00:00.000Z",
  }));
  assert.ok(seed(keys, code, doc) > 40);
  const next = await surpriseShared(code, "anna", "Hozz nekem kávét.", "Mag", "coffee");
  assert.equal(next.missions[0]?.placeName, "Mag");
  assert.equal(next.journal.length, 20);
  assert.ok(Number(decodeChunk(keys.get(`${code}/n`)!)) > 40);

  keys.delete(`${code}/c1`);
  await assert.rejects(loadShared(code, "anna"), status(503));
  keys.set(`${code}/n`, "invalid-chunk-count");
  await assert.rejects(loadShared(code, "anna"), status(503));
});

test("a failed write is not reported as saved and retrying a submission does not duplicate it", async (t) => {
  const fake = fakeStore(t);
  const { state: { inviteCode }, playerId } = await createSharedPair("Anna");
  const send = () => surpriseShared(inviteCode, playerId, "Hozz nekem kávét.", "Lánchíd", "coffee");
  fake.ignoreUpdates = true;
  await assert.rejects(send(), status(503));
  assert.deepEqual((await loadShared(inviteCode, playerId)).missions, []);
  fake.ignoreUpdates = false;
  await send();
  await send();
  const { missions } = await loadShared(inviteCode, playerId);
  assert.equal(missions.length, 1);
  assert.equal(missions[0].placeName, "Lánchíd");
  assert.equal(missions[0].lat, 47.49899);
});
