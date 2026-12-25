import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { sortLocations } from "../src/locations.js";

const locations = JSON.parse(await readFile(new URL("../locations.json", import.meta.url), "utf8"));
const names = (items) => items.map((item) => item.name);

test("game order follows the main journey and retains every indexed location", () => {
  const result = sortLocations(locations, "game");
  assert.deepEqual(names(result.slice(0, 5)), [
    "aspertia-city", "unova-route-19", "floccesy-town", "unova-route-20", "floccesy-ranch"
  ]);
  const order = names(result);
  for (const [earlier, later] of [
    ["castelia-sewers", "unova-route-4"],
    ["driftveil-city", "chargestone-cave"],
    ["reversal-mountain", "undella-town"],
    ["unova-route-13", "unova-route-12"],
    ["unova-route-22", "seaside-cave"],
    ["giant-chasm", "unova-victory-road-2"]
  ]) {
    assert.ok(order.indexOf(earlier) < order.indexOf(later), `${earlier} should precede ${later}`);
  }
  assert.equal(result.length, locations.length);
  assert.deepEqual(new Set(order), new Set(names(locations)));
});

test("alphabetical order and unknown game-order locations are sorted by name", () => {
  const input = [
    { name: "unknown-z", label: "Route 10" },
    { name: "unova-route-19", label: "Route 19" },
    { name: "unknown-a", label: "Route 2" },
    { name: "aspertia-city", label: "Aspertia City" }
  ];
  assert.deepEqual(names(sortLocations(input, "alphabetical")), [
    "aspertia-city", "unknown-a", "unknown-z", "unova-route-19"
  ]);
  assert.deepEqual(names(sortLocations(input, "game")), [
    "aspertia-city", "unova-route-19", "unknown-a", "unknown-z"
  ]);
  assert.equal(input[0].name, "unknown-z");
});
