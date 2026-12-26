import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";

const source = await readFile(new URL("../service-worker.js", import.meta.url), "utf8");

function installWorker(addAll) {
  const handlers = {};
  let skipped = false;
  const self = {
    addEventListener: (name, handler) => { handlers[name] = handler; },
    skipWaiting: async () => { skipped = true; }
  };
  class Request {
    constructor(url, options) {
      this.url = url;
      this.cache = options.cache;
    }
  }
  const caches = { open: async () => ({ addAll }) };
  runInNewContext(source, { self, caches, Request });
  let installation;
  handlers.install({ waitUntil: (promise) => { installation = promise; } });
  return { installation, wasSkipped: () => skipped };
}

test("activates an update only after refreshing the app shell", async () => {
  let finishCaching;
  let requests;
  let signalCaching;
  const pending = new Promise((resolve) => { finishCaching = resolve; });
  const cachingStarted = new Promise((resolve) => { signalCaching = resolve; });
  const worker = installWorker((items) => { requests = items; signalCaching(); return pending; });
  await cachingStarted;
  assert.equal(worker.wasSkipped(), false);
  assert.ok(requests.some((request) => request.url === "./src/encounters.js"));
  assert.ok(requests.every((request) => request.cache === "reload"));
  finishCaching();
  await worker.installation;
  assert.equal(worker.wasSkipped(), true);
});

test("does not activate an update if its app shell could not be cached", async () => {
  const worker = installWorker(async () => { throw new Error("offline"); });
  await assert.rejects(worker.installation, /offline/);
  assert.equal(worker.wasSkipped(), false);
});

test("does not serve database API requests from the offline cache", () => {
  const handlers = {};
  const self = {
    location: { origin: "https://example.test" },
    registration: { scope: "https://example.test/" },
    addEventListener: (name, handler) => { handlers[name] = handler; }
  };
  runInNewContext(source, { self, URL });
  let intercepted = false;
  handlers.fetch({
    request: { method: "GET", url: "https://example.test/api/runs/1/captures" },
    respondWith() { intercepted = true; }
  });
  assert.equal(intercepted, false);
});

test("uses cached Pokémon species metadata when offline", async () => {
  const handlers = {};
  const self = {
    location: { origin: "https://example.test" },
    registration: { scope: "https://example.test/" },
    addEventListener: (name, handler) => { handlers[name] = handler; }
  };
  const cached = { ok: true, source: "cache" };
  const caches = { open: async () => ({ match: async () => cached }) };
  runInNewContext(source, { self, URL, caches, fetch: async () => { throw new Error("offline"); } });
  let response;
  handlers.fetch({
    request: { method: "GET", url: "https://pokeapi.co/api/v2/pokemon/550/" },
    respondWith(value) { response = value; }
  });
  assert.equal(await response, cached);
});
