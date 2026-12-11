import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MissionForm } from "../src/components/mission-form.tsx";
import { acceptDoc, createDoc, joinDoc, journalDoc, surpriseDoc, viewDoc } from "../src/lib/pair-doc.ts";
import { distanceKm, inviteUrl, nearestFirst, notices, seenFrom } from "../src/lib/play.ts";
import { SITE_URL } from "../src/lib/site.ts";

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
  const task = surpriseDoc(doc, "anna", "Találkozzunk a hídon.", "Lánchíd", "meet");
  const accepted = acceptDoc(task, "bela", "meet", "2026-12-11T20:02:00.000Z");
  const noted = journalDoc(accepted, "anna", "A híd közepén álltunk.", "j1", "2026-12-11T21:00:00.000Z", "meet");
  const view = viewDoc(noted, "bela", "abcd1234");
  assert.equal(view.journal[0]?.missionId, "meet");
  assert.equal(view.journal[0]?.missionTitle, "Találkozzunk a hídon.");
  const snap = seenFrom(view.missions);
  assert.equal(snap.completes, 0);
});

test("the mission form has just one required field and only suggests places", () => {
  const props = { task: "Hozz nekem egy kávét a Magból.", place: "", pending: false, onTaskChange() {}, onPlaceChange() {}, onSubmit() {} };
  const html = renderToStaticMarkup(createElement(MissionForm, props));
  const fields = html.match(/<(?:input|textarea)\b[^>]*>/g) ?? [];
  assert.equal(fields.length, 2);
  assert.match(fields[0], /^<textarea\b[^>]*\brequired\b/);
  assert.doesNotMatch(fields[1], /\brequired\b/);
  assert.match(html, /Helyszín \(opcionális\)/);
  assert.match(html, /<datalist id="budapest-places"><option value="Szent István-bazilika"/);
  assert.match(html, /<button [^>]*type="submit">Küldés a páromnak<\/button>/);
  const blank = renderToStaticMarkup(createElement(MissionForm, { ...props, task: " " }));
  assert.match(blank, /<button [^>]*type="submit" disabled=""/);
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
  assert.equal(new URL(manifest.start_url, SITE_URL).href, SITE_URL);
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

test("the phone worker refreshes Nightshift from the network and leaves other sites' caches alone", async () => {
  const cached = new Map<string, Response>();
  const deleted: string[] = [];
  let online = true;
  type WorkerEvent = {
    request: Request;
    waitUntil: (promise: Promise<unknown>) => void;
    respondWith: (promise: Promise<Response>) => void;
  };
  const handlers = new Map<string, (event: WorkerEvent) => void>();
  runInNewContext(readFileSync("public/sw.js", "utf8"), {
    URL,
    Response,
    self: {
      location: new URL(SITE_URL),
      registration: { scope: SITE_URL },
      clients: { claim: async () => {} },
      addEventListener: (name: string, handler: (event: WorkerEvent) => void) => handlers.set(name, handler),
    },
    caches: {
      keys: async () => ["another-app-v1", "nightshift-v1", "nightshift-v2"],
      delete: async (key: string) => deleted.push(key),
      open: async () => ({
        put: async (request: Request, response: Response) => cached.set(request.url, response),
        match: async (request: Request) => cached.get(request.url),
      }),
    },
    fetch: async () => {
      if (!online) throw new Error("offline");
      return new Response("Nightshift");
    },
  });
  async function dispatch(name: string, url: string) {
    const waits: Promise<unknown>[] = [];
    let response: Promise<Response> | undefined;
    handlers.get(name)?.({
      request: new Request(url),
      waitUntil: (promise) => waits.push(promise),
      respondWith: (promise) => { response = promise; },
    });
    await Promise.all(waits);
    return response;
  }
  await dispatch("activate", SITE_URL);
  assert.deepEqual(deleted, ["nightshift-v1"]);
  assert.equal(await (await dispatch("fetch", SITE_URL))?.text(), "Nightshift");
  online = false;
  assert.equal(await (await dispatch("fetch", SITE_URL))?.text(), "Nightshift");
  assert.equal(await dispatch("fetch", new URL("/another-app/", SITE_URL).href), undefined);
});
