import test from "node:test";
import assert from "node:assert/strict";
import { applyCaptures } from "../src/runs.js";

const row = (id, chance, games = ["black-2", "white-2"], conditions = []) => ({
  pokemonUrl: `https://pokeapi.co/api/v2/pokemon/${id}/`, chance, games,
  areaId: "main", method: "walk", conditions
});
const families = new Map([[1, 10], [2, 20], [3, 30]]);
const capture = { id: "1", pokemon_id: 1, evolution_chain_id: 10, location_name: "unova-route-19" };

test("normalizes each game independently and hides caught families on later routes", () => {
  const rows = [row(1, 20), row(2, 30, ["black-2"]), row(3, 50, ["black-2"]), row(2, 80, ["white-2"])];
  const result = applyCaptures(rows, [capture], "unova-route-20", families);
  assert.equal(result.some((item) => item.capture), false);
  assert.deepEqual(result.map((item) => [item.games[0], item.rateLabel]), [
    ["black-2", "37.5%"], ["black-2", "62.5%"], ["white-2", "100%"]
  ]);
});

test("keeps caught families visible on earlier routes and reports incomplete data estimates", () => {
  const result = applyCaptures([row(1, 10), row(2, 40)], [capture], "aspertia-city", families);
  assert.equal(result[0].rateLabel, "Unavailable");
  assert.equal(result[2].rateLabel, "100% (estimate)");
  assert.equal(result[0].hidden, false);
});

test("does not assume game order for unranked locations", () => {
  const result = applyCaptures([row(1, 50), row(2, 50)], [capture], "unranked-place", families);
  assert.ok(result.every((item) => item.rateLabel === "Game order unknown"));
  assert.equal(result[0].unknown, true);
});

test("a fainted capture still excludes its evolution family", () => {
  const fainted = { ...capture, storage_kind: "graveyard" };
  const result = applyCaptures([row(1, 50), row(2, 50)], [fainted], "unova-route-20", families);
  assert.ok(result.every((item) => item.pokemonUrl !== row(1, 50).pokemonUrl));
  assert.ok(result.every((item) => item.rateLabel === "100%"));
});

test("a capture makes its whole location unavailable and isolated conditions stay separate", () => {
  const result = applyCaptures([row(1, 50), row(2, 50), row(3, 25, ["black-2"], ["winter"])], [capture], "unova-route-19", families);
  assert.ok(result.every((item) => item.rateLabel === "No available encounters"));
  assert.equal(result.find((item) => item.capture).capture.id, "1");
  const uncaught = applyCaptures([row(2, 50), row(3, 25, ["black-2"], ["winter"])], [], "unova-route-20", families);
  assert.deepEqual(uncaught.map((item) => item.rateLabel), ["100% (estimate)", "100% (estimate)", "100% (estimate)"]);
});
