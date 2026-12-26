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
      return { rows: [] };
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
      return { rows: sql.startsWith("INSERT INTO captures") ? [{ id: "4", pokemon_id: 1, evolution_chain_id: 10 }] : [] };
    },
    release() {}
  }) };
  try {
    const result = await call("/api/runs/7/captures", "POST", { location: "accumula-town", pokemonId: 1, evolutionChainId: 99 }, pool);
    assert.equal(result.status, 201);
    assert.equal(result.body.evolution_chain_id, 10);
    assert.deepEqual(queries[1][1], [1, 10]);
    assert.deepEqual(queries[2][1], ["7", "accumula-town", 1, 10]);
    assert.equal(queries[3][0], "COMMIT");
    const invalid = await call("/api/runs/7/captures", "POST", { location: "unknown", pokemonId: 1 }, pool);
    assert.equal(invalid.status, 400);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
