import test from "node:test";
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { handleApi } from "../scripts/api.js";

async function call(path, method, data, pool) {
  const request = Readable.from(data === undefined ? [] : [JSON.stringify(data)]);
  request.url = path;
  request.method = method;
  let status;
  let body;
  const response = {
    writeHead(code) { status = code; },
    end(value) { body = JSON.parse(value); }
  };
  await handleApi(request, response, pool);
  return { status, body };
}

test("reports missing database and validates player input", async () => {
  assert.equal((await call("/api/players", "POST", { name: "Ash" }, null)).status, 503);
  const pool = { query() { throw new Error("Should not query"); } };
  assert.equal((await call("/api/players", "POST", { name: "  " }, pool)).status, 400);
});

test("capture verifies upstream Pokémon and rolls back a concurrent family conflict", async () => {
  const originalFetch = globalThis.fetch;
  const queries = [];
  globalThis.fetch = async (url) => ({
    ok: true,
    json: async () => url.includes("location-area")
      ? { pokemon_encounters: [{ pokemon: { url: "https://pokeapi.co/api/v2/pokemon/1/" }, version_details: [{ version: { name: "black-2" }, encounter_details: [{}] }] }] }
      : url.includes("pokemon-species")
        ? { evolution_chain: { url: "https://pokeapi.co/api/v2/evolution-chain/10/" } }
        : { species: { url: "https://pokeapi.co/api/v2/pokemon-species/1/" } }
  });

  const pool = { connect: async () => ({
    query: async (sql) => {
      queries.push(sql);
      if (sql.startsWith("INSERT INTO captures")) throw Object.assign(new Error("conflict"), { constraint: "captures_run_evolution_chain_key" });
      return { rows: sql.startsWith("SELECT id FROM runs") ? [{ id: "1" }] : [] };
    },
    release() { queries.push("release"); }
  }) };
  try {
    const result = await call("/api/runs/1/captures", "POST", { location: "accumula-town", pokemonId: 1 }, pool);
    assert.equal(result.status, 409);
    assert.match(result.body.error, /same family/);
    assert.equal(queries[0], "BEGIN");
    assert.deepEqual(queries.slice(-2), ["ROLLBACK", "release"]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("inserts a validated capture and its catalog mapping in one transaction", async () => {
  const originalFetch = globalThis.fetch;
  const queries = [];
  globalThis.fetch = async (url) => ({
    ok: true,
    json: async () => url.includes("location-area")
      ? { pokemon_encounters: [{ pokemon: { url: "https://pokeapi.co/api/v2/pokemon/1/" }, version_details: [{ version: { name: "white-2" }, encounter_details: [{}] }] }] }
      : url.includes("pokemon-species")
        ? { evolution_chain: { url: "https://pokeapi.co/api/v2/evolution-chain/10/" } }
        : { species: { url: "https://pokeapi.co/api/v2/pokemon-species/1/" } }
  });
  const pool = { connect: async () => ({
    query: async (sql, params) => {
      queries.push([sql, params]);
      return { rows: sql.startsWith("INSERT INTO captures") ? [{ id: "4", pokemon_id: 1, evolution_chain_id: 10 }] :
        sql.startsWith("SELECT id FROM runs") ? [{ id: "7" }] : [] };
    },
    release() {}
  }) };
  try {
    const result = await call("/api/runs/7/captures", "POST", { location: "accumula-town", pokemonId: 1, evolutionChainId: 99 }, pool);
    assert.equal(result.status, 201);
    assert.equal(result.body.evolution_chain_id, 10);
    assert.deepEqual(queries[3][1], [1, 10]);
    assert.deepEqual(queries[4][1], ["7", "accumula-town", 1, 10, "box", 1, 1]);
    assert.equal(queries[5][0], "COMMIT");
    const invalid = await call("/api/runs/7/captures", "POST", { location: "unknown", pokemonId: 1 }, pool);
    assert.equal(invalid.status, 400);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("storage swaps under a run lock and commits both updates together", async () => {
  const queries = [];
  const captures = [
    { id: "1", storage_kind: "box", storage_box: 1, storage_slot: 1 },
    { id: "2", storage_kind: "team", storage_box: 0, storage_slot: 1 }
  ];
  const pool = { connect: async () => ({
    query: async (sql, params) => {
      queries.push([sql, params]);
      if (sql.startsWith("SELECT id FROM runs")) return { rows: [{ id: "7" }] };
      if (sql.startsWith("SELECT id, location_name")) return { rows: captures };
      return { rows: [] };
    },
    release() {}
  }) };
  const result = await call("/api/runs/7/captures/1/placement", "POST", { action: "move", kind: "team", slot: 1 }, pool);
  assert.equal(result.status, 200);
  assert.match(queries[1][0], /FOR UPDATE/);
  assert.deepEqual(queries.filter(([sql]) => sql.startsWith("UPDATE captures")).map(([, params]) => params), [
    ["7", "1", "team", 0, 1], ["7", "2", "box", 1, 1]
  ]);
  assert.equal(queries.at(-1)[0], "COMMIT");
});

test("faint and restore move the same capture without deleting it", async () => {
  const captures = [
    { id: "1", pokemon_id: 1, evolution_chain_id: 10, storage_kind: "team", storage_box: 0, storage_slot: 1 },
    { id: "2", pokemon_id: 2, evolution_chain_id: 20, storage_kind: "box", storage_box: 1, storage_slot: 1 }
  ];
  const pool = { connect: async () => ({
    query: async (sql, params) => {
      if (sql.startsWith("SELECT id FROM runs")) return { rows: [{ id: "7" }] };
      if (sql.startsWith("SELECT id, location_name")) return { rows: captures.map((capture) => ({ ...capture })) };
      if (sql.startsWith("UPDATE captures")) {
        const capture = captures.find((item) => item.id === params[1]);
        [capture.storage_kind, capture.storage_box, capture.storage_slot] = params.slice(2);
      }
      assert.doesNotMatch(sql, /^DELETE/);
      return { rows: [] };
    },
    release() {}
  }) };
  const fainted = await call("/api/runs/7/captures/1/placement", "POST", { action: "faint" }, pool);
  assert.equal(fainted.status, 200);
  assert.equal(fainted.body[0].storage_kind, "graveyard");
  assert.equal(fainted.body[0].evolution_chain_id, 10);
  const restored = await call("/api/runs/7/captures/1/placement", "POST", { action: "restore" }, pool);
  assert.equal(restored.status, 200);
  assert.deepEqual([restored.body[0].storage_kind, restored.body[0].storage_box, restored.body[0].storage_slot], ["box", 1, 2]);
  assert.equal(restored.body[0].evolution_chain_id, 10);
});
