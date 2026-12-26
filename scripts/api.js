import { readFile } from "node:fs/promises";
import { firstBoxPosition, planPlacement, StorageError } from "./storage.js";

const locations = JSON.parse(await readFile(new URL("../locations.json", import.meta.url), "utf8"));
const indexedLocations = new Map(locations.map((location) => [location.name, location]));
const idPattern = /^[1-9]\d{0,18}$/;
const isId = (value) => idPattern.test(value) && BigInt(value) <= 9223372036854775807n;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function validName(value, required = true) {
  if (!required && (value === null || value === "" || value === undefined)) return null;
  if (typeof value !== "string" || !value.trim() || [...value.trim()].length > 100) {
    throw new HttpError(400, "Name must contain 1–100 characters.");
  }
  return value.trim();
}

async function bodyJson(request) {
  let body = "";
  request.setEncoding("utf8");
  for await (const chunk of request) {
    body += chunk;
    if (Buffer.byteLength(body) > 4096) throw new HttpError(413, "Request is too large.");
  }
  try {
    const data = JSON.parse(body);
    if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("Invalid object");
    return data;
  } catch {
    throw new HttpError(400, "Invalid JSON object.");
  }
}

async function pokeJson(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`PokéAPI request failed (${response.status})`);
  return response.json();
}

function resourceId(url, type) {
  const match = url?.match(new RegExp(`^https://pokeapi\\.co/api/v2/${type}/([1-9]\\d*)/$`));
  if (!match || Number(match[1]) > 2147483647) throw new Error(`Invalid PokéAPI ${type} reference`);
  return Number(match[1]);
}

async function captureDetails(locationName, pokemonId) {
  const location = indexedLocations.get(locationName);
  if (!location || !Number.isInteger(pokemonId) || pokemonId <= 0 || pokemonId > 2147483647) {
    throw new HttpError(400, "Invalid location or Pokémon.");
  }
  const areas = await Promise.all(location.areas.map((area) => {
    resourceId(area.url, "location-area");
    return pokeJson(area.url);
  }));
  const found = areas.some((area) => area.pokemon_encounters.some((encounter) =>
    resourceId(encounter.pokemon.url, "pokemon") === pokemonId &&
    encounter.version_details.some((version) => ["black-2", "white-2"].includes(version.version.name) && version.encounter_details.length)
  ));
  if (!found) throw new HttpError(400, "This Pokémon is not recorded at that location.");
  const pokemon = await pokeJson(`https://pokeapi.co/api/v2/pokemon/${pokemonId}/`);
  const speciesId = resourceId(pokemon.species.url, "pokemon-species");
  const species = await pokeJson(`https://pokeapi.co/api/v2/pokemon-species/${speciesId}/`);
  return resourceId(species.evolution_chain.url, "evolution-chain");
}

function send(response, status, data) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  response.end(JSON.stringify(data));
}

async function lockRun(client, runId) {
  const result = await client.query("SELECT id FROM runs WHERE id = $1 FOR UPDATE", [runId]);
  if (!result.rows.length) throw new HttpError(404, "Run not found.");
}

async function getCaptures(client, runId) {
  const result = await client.query(
    "SELECT id, location_name, pokemon_id, evolution_chain_id, storage_kind, storage_box, storage_slot FROM captures WHERE run_id = $1 ORDER BY id",
    [runId]
  );
  return result.rows;
}

export async function handleApi(request, response, pool) {
  try {
    if (!pool) throw new HttpError(503, "Database is not configured.");
    const path = new URL(request.url, "http://localhost").pathname;
    const method = request.method;
    let result;
    let match;
    if (path === "/api/players" && method === "POST") {
      const { name } = await bodyJson(request);
      result = await pool.query(
        "INSERT INTO players (name) VALUES ($1) ON CONFLICT (lower(name)) DO UPDATE SET name = players.name RETURNING id, name",
        [validName(name)]
      );
      return send(response, 200, result.rows[0]);
    }
    if ((match = path.match(/^\/api\/players\/([^/]+)\/runs$/)) && isId(match[1])) {
      if (method === "GET") {
        result = await pool.query("SELECT id, name FROM runs WHERE player_id = $1 ORDER BY id", [match[1]]);
        return send(response, 200, result.rows);
      }
      if (method === "POST") {
        const { name } = await bodyJson(request);
        result = await pool.query("INSERT INTO runs (player_id, name) SELECT id, $2 FROM players WHERE id = $1 RETURNING id, name", [match[1], validName(name, false)]);
        if (!result.rows.length) throw new HttpError(404, "Player not found.");
        return send(response, 201, result.rows[0]);
      }
    }
    if ((match = path.match(/^\/api\/runs\/([^/]+)\/captures$/)) && isId(match[1])) {
      const runId = match[1];
      if (method === "GET") {
        result = await pool.query("SELECT id FROM runs WHERE id = $1", [runId]);
        if (!result.rows.length) throw new HttpError(404, "Run not found.");
        return send(response, 200, await getCaptures(pool, runId));
      }
      if (method === "POST") {
        const { location, pokemonId } = await bodyJson(request);
        const chainId = await captureDetails(location, pokemonId);
        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          await lockRun(client, runId);
          const position = firstBoxPosition(await getCaptures(client, runId));
          await client.query("INSERT INTO pokemon_catalog (pokemon_id, evolution_chain_id) VALUES ($1, $2) ON CONFLICT (pokemon_id) DO NOTHING", [pokemonId, chainId]);
          result = await client.query("INSERT INTO captures (run_id, location_name, pokemon_id, evolution_chain_id, storage_kind, storage_box, storage_slot) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id, location_name, pokemon_id, evolution_chain_id, storage_kind, storage_box, storage_slot", [runId, location, pokemonId, chainId, position.storage_kind, position.storage_box, position.storage_slot]);
          await client.query("COMMIT");
        } catch (error) {
          await client.query("ROLLBACK");
          throw error;
        } finally {
          client.release();
        }
        return send(response, 201, result.rows[0]);
      }
    }
    if ((match = path.match(/^\/api\/runs\/([^/]+)\/captures\/([^/]+)\/placement$/)) && isId(match[1]) && isId(match[2]) && method === "POST") {
      const [runId, captureId] = [match[1], match[2]];
      const data = await bodyJson(request);
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await lockRun(client, runId);
        const changes = planPlacement(await getCaptures(client, runId), captureId, data);
        for (const change of changes) {
          await client.query("UPDATE captures SET storage_kind = $3, storage_box = $4, storage_slot = $5 WHERE run_id = $1 AND id = $2",
            [runId, change.id, change.storage_kind, change.storage_box, change.storage_slot]);
        }
        const captures = await getCaptures(client, runId);
        await client.query("COMMIT");
        return send(response, 200, captures);
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    }
    if ((match = path.match(/^\/api\/runs\/([^/]+)\/captures\/([^/]+)$/)) && isId(match[1]) && isId(match[2]) && method === "DELETE") {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await lockRun(client, match[1]);
        result = await client.query("DELETE FROM captures WHERE run_id = $1 AND id = $2 RETURNING id", [match[1], match[2]]);
        if (!result.rows.length) throw new HttpError(404, "Capture not found.");
        await client.query("COMMIT");
        return send(response, 200, { deleted: true });
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    }
    throw new HttpError(404, "API endpoint not found.");
  } catch (error) {
    if (error.constraint === "captures_run_location_key") return send(response, 409, { error: "This location already has a capture." });
    if (error.constraint === "captures_run_evolution_chain_key") return send(response, 409, { error: "Two Pokémon from the same family cannot be caught." });
    if (error.constraint === "captures_pokemon_chain_fkey") return send(response, 409, { error: "Pokémon family mapping has changed; reconciliation is required." });
    if (error.constraint === "captures_run_id_fkey") return send(response, 404, { error: "Run not found." });
    if (error instanceof HttpError || error instanceof StorageError) return send(response, error.status, { error: error.message });
    if (error.constraint === "captures_storage_position_key") return send(response, 409, { error: "That storage slot is already occupied. Please retry." });
    console.error("API request failed:", error);
    return send(response, 500, { error: "Request failed. Please try again." });
  }
}
