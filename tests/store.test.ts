import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { GameError } from "../src/lib/errors.ts";
import type { Db, Sql } from "../src/lib/sql-types.ts";
import {
  acceptSurprise,
  addJournal,
  createPair,
  getState,
  joinPair,
  leaveSurprise,
  markMission,
} from "../src/lib/store.ts";

const migration = readFileSync("migrations/001_init.sql", "utf8");

function wrap(pg: PGlite): Db {
  const sql: Sql = async (text, params = []) => (await pg.query(text, params)).rows as never[];
  return {
    sql,
    transaction: (fn) =>
      pg.transaction(async (tx) => {
        const q: Sql = async (text, params = []) => (await tx.query(text, params)).rows as never[];
        return fn(q);
      }),
  };
}

async function withDb(fn: (db: Db) => Promise<void>) {
  const pg = new PGlite();
  try {
    await pg.exec(migration);
    await fn(wrap(pg));
  } finally {
    await pg.close();
  }
}

test("pairing isolates two couples and rejects a third phone", async () => {
  await withDb(async (db) => {
    const anna = await createPair(db, "Anna", "BUDAPEST");
    const bela = await joinPair(db, "BUDAPEST", "Béla");
    const other = await createPair(db, "Csilla", "KETTES23");
    const annaState = await getState(db, anna.inviteCode, anna.playerId);
    const belaState = await getState(db, "BUDAPEST", bela.playerId);
    assert.equal(annaState.players.length, 2);
    assert.equal(belaState.missions.length, 9);
    assert.equal(annaState.xp, 0);
    await assert.rejects(() => getState(db, "BUDAPEST", other.playerId), (error: unknown) => {
      return error instanceof GameError && error.status === 401;
    });
    await assert.rejects(() => getState(db, "KETTES23", anna.playerId), (error: unknown) => {
      return error instanceof GameError && error.status === 401;
    });
    await assert.rejects(() => joinPair(db, "URES2345", "Dóra"), (error: unknown) => {
      return error instanceof GameError && error.status === 404;
    });
    await assert.rejects(() => joinPair(db, "BUDAPEST", "Dóra"), (error: unknown) => {
      return error instanceof GameError && error.status === 409;
    });
    await addJournal(db, "KETTES23", other.playerId, "titkos szo narval");
    const again = await getState(db, "BUDAPEST", anna.playerId);
    assert.equal(JSON.stringify(again).includes("narval"), false);
  });
});

test("mission XP is shared and awarded only when both have finished", async () => {
  await withDb(async (db) => {
    const anna = await createPair(db, "Anna", "LANCH234");
    const open = await getState(db, "LANCH234", anna.playerId);
    const mission = open.missions.find((item) => item.placeName === "Lánchíd");
    assert.ok(mission);
    assert.equal(mission.xpReward, 40);
    const afterAnna = await markMission(db, "LANCH234", anna.playerId, mission.id);
    assert.equal(afterAnna.xp, 0);
    assert.equal(afterAnna.missions.find((item) => item.id === mission.id)?.complete, false);
    const bela = await joinPair(db, "LANCH234", "Béla");
    const still = await getState(db, "LANCH234", bela.playerId);
    assert.equal(still.xp, 0);
    const done = await markMission(db, "LANCH234", bela.playerId, mission.id);
    assert.equal(done.xp, 40);
    assert.equal(done.level, 1);
    assert.equal(done.missions.find((item) => item.id === mission.id)?.complete, true);
    const repeat = await markMission(db, "LANCH234", anna.playerId, mission.id);
    assert.equal(repeat.xp, 40);
    const stranger = await createPair(db, "Csilla", "EGYEB234");
    await assert.rejects(() => markMission(db, "EGYEB234", stranger.playerId, mission.id), (error: unknown) => {
      return error instanceof GameError && error.status === 404;
    });
    const untouched = await getState(db, "LANCH234", anna.playerId);
    assert.equal(untouched.xp, 40);
  });
});

test("a surprise mission stays sealed until the partner accepts it", async () => {
  await withDb(async (db) => {
    const anna = await createPair(db, "Anna", "REJTETT2");
    const bela = await joinPair(db, "REJTETT2", "Béla");
    const hidden = await leaveSurprise(db, "REJTETT2", anna.playerId, "opera", "A kek sal a zsebemben.");
    const annaView = hidden.missions.find((item) => item.isSurprise);
    assert.ok(annaView);
    assert.equal(annaView.sealed, false);
    assert.match(annaView.body ?? "", /sal/);
    const belaView = (await getState(db, "REJTETT2", bela.playerId)).missions.find((item) => item.isSurprise);
    assert.ok(belaView);
    assert.equal(belaView.sealed, true);
    assert.equal(belaView.title, null);
    assert.equal(belaView.placeName, null);
    assert.equal(belaView.body, null);
    assert.equal(belaView.lat, null);
    assert.equal(JSON.stringify(belaView).includes("sal"), false);
    assert.equal(JSON.stringify(belaView).includes("Opera"), false);
    await assert.rejects(() => markMission(db, "REJTETT2", bela.playerId, belaView.id), (error: unknown) => {
      return error instanceof GameError && error.status === 409;
    });
    const opened = await acceptSurprise(db, "REJTETT2", bela.playerId, belaView.id);
    const visible = opened.missions.find((item) => item.id === belaView.id);
    assert.equal(visible?.sealed, false);
    assert.match(visible?.body ?? "", /sal/);
    assert.equal(visible?.placeName, "Operaház");
    await assert.rejects(() => acceptSurprise(db, "REJTETT2", anna.playerId, belaView.id), (error: unknown) => {
      return error instanceof GameError && error.status === 409;
    });
  });
});
