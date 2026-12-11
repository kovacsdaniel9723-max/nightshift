import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { NIGHT_MISSIONS } from "../src/lib/catalog.ts";
import {
  applyMark,
  cleanName,
  computeAchievements,
  levelFromXp,
  missionVisibility,
  parseInviteCode,
  project,
  readOptionalNote,
  shouldAward,
} from "../src/lib/game.ts";

const fresh = { playerIds: ["a", "b"], marks: [] as string[], awarded: false, reward: 40, xp: 0 };

test("level rises every 100 XP", () => {
  assert.deepEqual(levelFromXp(0), { level: 1, name: "Alkonypár", current: 0, span: 100 });
  assert.equal(levelFromXp(99).level, 1);
  assert.equal(levelFromXp(99).current, 99);
  assert.equal(levelFromXp(100).level, 2);
  assert.equal(levelFromXp(100).name, "Utcai őrség");
  assert.equal(levelFromXp(100).current, 0);
  assert.equal(levelFromXp(250).level, 3);
  assert.equal(levelFromXp(-20).level, 1);
});

test("shared XP lands once when both players have marked", () => {
  let state = applyMark(fresh, "a");
  assert.equal(state.xp, 0);
  assert.equal(state.awarded, false);
  state = applyMark(state, "a");
  assert.equal(state.xp, 0);
  assert.equal(state.marks.length, 1);
  state = applyMark(state, "b");
  assert.equal(state.xp, 40);
  assert.equal(state.awarded, true);
  state = applyMark(state, "b");
  assert.equal(state.xp, 40);
});

test("a stranger cannot mark and one player cannot finish alone", () => {
  const stranger = applyMark(fresh, "c");
  assert.deepEqual(stranger.marks, []);
  assert.equal(stranger.xp, 0);
  const alone = applyMark({ ...fresh, playerIds: ["a"] }, "a");
  assert.equal(alone.awarded, false);
  assert.equal(shouldAward(1, 1, false), false);
  assert.equal(shouldAward(2, 2, false), true);
  assert.equal(shouldAward(2, 2, true), false);
});

test("a surprise stays hidden until the other player accepts it", () => {
  const mission = { isSurprise: true, accepted: false, authorId: "a", title: "Opera" };
  assert.equal(missionVisibility(mission, "b"), "sealed");
  assert.equal(missionVisibility(mission, "a"), "full");
  assert.equal(missionVisibility({ ...mission, accepted: true }, "b"), "full");
  assert.equal(missionVisibility({ isSurprise: false, accepted: false, authorId: null }, "b"), "full");
});

test("invite codes and names stay in a safe alphabet", () => {
  assert.equal(parseInviteCode("buda pest"), "BUDAPEST");
  assert.equal(parseInviteCode("BUDA-PEST"), "BUDAPEST");
  assert.equal(parseInviteCode("BUDA"), null);
  assert.equal(parseInviteCode("BUDAPES1"), null);
  assert.equal(cleanName("  Dániel  "), "Dániel");
  assert.equal(cleanName(""), null);
  assert.equal(cleanName("<b>"), null);
  assert.equal(cleanName("a".repeat(33)), null);
  assert.deepEqual(readOptionalNote("  ", 20), { ok: true, value: null });
  assert.deepEqual(readOptionalNote("hello <x>", 20), { ok: false });
});

test("the night catalog uses real Budapest places", () => {
  const names = NIGHT_MISSIONS.map((mission) => mission.placeName).join(" ");
  for (const needle of ["Lánchíd", "Parlament", "Halászbástya", "Gellért-hegy", "Szimpla"]) {
    assert.match(names, new RegExp(needle));
  }
  const slugs = new Set<string>();
  for (const mission of NIGHT_MISSIONS) {
    assert.equal(slugs.has(mission.slug), false);
    slugs.add(mission.slug);
    assert.ok(mission.lat > 47.4 && mission.lat < 47.6);
    assert.ok(mission.lng > 18.9 && mission.lng < 19.2);
    assert.ok(mission.body.length > 40);
    assert.equal(/lorem/i.test(mission.body), false);
    assert.ok(mission.xp >= 30 && mission.xp <= 60);
  }
  const chain = project(47.49899, 19.04364);
  const fish = project(47.50217, 19.03483);
  const hill = project(47.48694, 19.04639);
  assert.ok(fish.x < chain.x);
  assert.ok(hill.y > chain.y);
});

test("achievements follow shared progress", () => {
  const early = computeAchievements({
    playerCount: 1,
    completedSlugs: [],
    journalCount: 0,
    acceptedSurprises: 0,
    level: 1,
  });
  assert.equal(early.find((item) => item.id === "kettesben")?.unlocked, false);
  const later = computeAchievements({
    playerCount: 2,
    completedSlugs: ["lanchid"],
    journalCount: 1,
    acceptedSurprises: 1,
    level: 1,
  });
  assert.equal(later.find((item) => item.id === "elso-feny")?.unlocked, true);
  assert.equal(later.find((item) => item.id === "hidfo")?.unlocked, true);
  assert.equal(later.find((item) => item.id === "hegyteto")?.unlocked, false);
  assert.equal(later.find((item) => item.id === "naplo")?.unlocked, true);
  assert.equal(later.find((item) => item.id === "meglepetes")?.unlocked, true);
});

test("the app declares postgres and does not bake a database url", () => {
  const manifest = JSON.parse(readFileSync("cursor-app.json", "utf8")) as { database: string };
  assert.equal(manifest.database, "postgres");
  const db = readFileSync("src/lib/db.ts", "utf8");
  assert.equal(db.includes("postgres://"), false);
  assert.equal(db.includes("postgresql://"), false);
  assert.match(db, /process\.env\.DATABASE_URL/);
  const store = readFileSync("src/lib/store.ts", "utf8");
  const literals = store.match(/`[^`]*`/gs) ?? [];
  assert.ok(literals.length > 0);
  for (const literal of literals) assert.equal(literal.includes("${"), false);
  for (const file of ["src/app/home-client.tsx", "src/components/city-map.tsx"]) {
    const src = readFileSync(file, "utf8");
    assert.equal(src.includes("@/lib/db"), false);
    assert.equal(src.includes("@/lib/store"), false);
    assert.equal(src.includes("DATABASE_URL"), false);
    assert.equal(src.includes("dangerouslySetInnerHTML"), false);
  }
});
