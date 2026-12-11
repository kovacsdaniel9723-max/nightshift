import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createDoc, joinDoc, journalDoc, viewDoc } from "../src/lib/pair-doc.ts";
import { distanceKm, inviteUrl, nearestFirst, notices, seenFrom } from "../src/lib/play.ts";
import type { PublicMission } from "../src/lib/types.ts";

test("the nearer Budapest place comes first", () => {
  const parliament = { id: "parlament", lat: 47.50712, lng: 19.04559 };
  const hill = { id: "gellert", lat: 47.48694, lng: 19.04639 };
  const hidden = { id: "sealed", lat: null, lng: null };
  const ordered = nearestFirst([hill, hidden, parliament], 47.507, 19.046);
  assert.deepEqual(ordered.map((item) => item.id), ["parlament", "gellert", "sealed"]);
  assert.ok(distanceKm(47.5, 19.04, 47.5, 19.05) < 2);
});

test("an invite link carries the pair code", () => {
  assert.equal(inviteUrl("ab12cd34"), "https://kovacsdaniel9723-max.github.io/nightshift/?code=ab12cd34");
});

test("the bell rings for a new surprise, a partner mark, and a shared clear", () => {
  const seen = { sealed: [], partnerMarks: 0, completes: 0 };
  assert.deepEqual(notices(null, seen), []);
  assert.deepEqual(notices(seen, { sealed: ["s1"], partnerMarks: 0, completes: 0 }), ["Rejtett küldetés érkezett."]);
  assert.deepEqual(notices(seen, { sealed: [], partnerMarks: 1, completes: 0 }), ["A párod kész egy küldetéssel."]);
  assert.deepEqual(notices(seen, { sealed: [], partnerMarks: 0, completes: 1 }), ["Közös küldetés zárult."]);
});

test("a journal line stays attached to its mission", () => {
  const doc = joinDoc(createDoc("Anna", "anna", "2026-12-11T20:00:00.000Z"), "Béla", "bela", "2026-12-11T20:01:00.000Z");
  const noted = journalDoc(doc, "anna", "A híd közepén álltunk.", "j1", "2026-12-11T21:00:00.000Z", "lanchid");
  const view = viewDoc(noted, "bela", "abcd1234");
  assert.equal(view.journal[0]?.missionId, "lanchid");
  assert.equal(view.journal[0]?.missionTitle, "Megállni a közepén");
  const snap = seenFrom(view.missions as PublicMission[]);
  assert.equal(snap.completes, 0);
});

test("the phone install files are present", () => {
  const manifest = JSON.parse(readFileSync("public/manifest.json", "utf8")) as {
    display: string;
    start_url: string;
    scope: string;
    icons: { sizes: string }[];
  };
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.start_url, "/nightshift/");
  assert.equal(manifest.scope, "/nightshift/");
  assert.ok(manifest.icons.some((icon) => icon.sizes === "192x192"));
  assert.ok(manifest.icons.some((icon) => icon.sizes === "512x512"));
  const worker = readFileSync("public/sw.js", "utf8");
  assert.match(worker, /addEventListener\("fetch"/);
  const layout = readFileSync("src/app/layout.tsx", "utf8");
  assert.match(layout, /appleWebApp/);
  assert.match(layout, /manifest\.json/);
  assert.ok(readFileSync("public/icon-192.png").length > 100);
  assert.ok(readFileSync("public/icon-512.png").length > 100);
});
