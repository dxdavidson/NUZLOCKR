import test from "node:test";
import assert from "node:assert/strict";
import { areaLabel, collectEncounters, formatLevels, groupEncountersByAverageLevel, groupSpeciesEncounters, methodLabel } from "../src/encounters.js";
import { applyCaptures } from "../src/runs.js";

const detail = (chance, method = "walk", conditions = []) => ({
  chance, method: { name: method }, min_level: 2, max_level: 4,
  condition_values: conditions.map((name) => ({ name }))
});
const version = (name, details) => ({ version: { name }, encounter_details: details });
const area = (versions, name = "unova-route-1-area") => ({
  name, pokemon_encounters: [{ pokemon: { name: "patrat", url: "https://pokeapi.co/api/v2/pokemon/504/" }, version_details: versions }]
});

test("groups forms of the same species across games while preserving game-specific details", () => {
  const rows = [
    { pokemon: "basculin-red-striped", pokemonUrl: "https://pokeapi.co/api/v2/pokemon/550/", area: "Main area", areaId: "main", method: "surf", conditions: [], levels: [[5, 10]], chance: 30, games: ["black-2"] },
    { pokemon: "basculin-blue-striped", pokemonUrl: "https://pokeapi.co/api/v2/pokemon/10016/", area: "Main area", areaId: "main", method: "surf", conditions: [], levels: [[8, 15]], chance: 50, games: ["white-2"] }
  ];
  const species = new Map([[550, { id: "550", name: "basculin" }], [10016, { id: "550", name: "basculin" }]]);
  const [group] = groupSpeciesEncounters(rows, species);
  assert.equal(group.pokemon, "basculin");
  assert.deepEqual(group.games, ["black-2", "white-2"]);
  assert.deepEqual(group.details, [
    { game: "black-2", levels: [[5, 10]], rateLabel: "30%" },
    { game: "white-2", levels: [[8, 15]], rateLabel: "50%" }
  ]);
  assert.deepEqual(group.variants.map(({ id, games }) => [id, games]), [[550, ["black-2"]], [10016, ["white-2"]]]);
  assert.equal(groupSpeciesEncounters(rows.filter((row) => row.games.includes("white-2")), species)[0].variants[0].id, 10016);
});

test("recombines the same Pokémon after run calculations split the games", () => {
  const rows = collectEncounters([area([
    version("black-2", [detail(40)]),
    version("white-2", [detail(40)])
  ])], "unova-route-1");
  const adjusted = applyCaptures(rows, [], "unova-route-19", new Map([[504, 10]]));
  assert.equal(adjusted.length, 2);
  const grouped = groupSpeciesEncounters(adjusted, new Map([[504, { id: "504", name: "patrat" }]]));
  assert.equal(grouped.length, 1);
  assert.deepEqual(grouped[0].games, ["black-2", "white-2"]);
  assert.equal(grouped[0].variants.length, 1);
  assert.deepEqual(grouped[0].details.map((detail) => detail.rateLabel), ["100% (estimate)", "100% (estimate)"]);
});

test("combines same-game form rates without rounding early or merging different species and conditions", () => {
  const row = (id, name, conditions = []) => ({
    pokemon: name, pokemonUrl: `https://pokeapi.co/api/v2/pokemon/${id}/`, area: "Main area",
    areaId: "main", method: "walk", conditions, levels: [[2, 4]], chance: 1, games: ["black-2"]
  });
  const rows = [row(1, "form-a"), row(2, "form-b"), row(3, "form-c")];
  const species = new Map([[1, { id: "1", name: "species" }], [2, { id: "1", name: "species" }], [3, { id: "1", name: "species" }]]);
  const families = new Map([[1, 10], [2, 10], [3, 10]]);
  const adjusted = applyCaptures(rows, [], "unova-route-19", families);
  assert.equal(groupSpeciesEncounters(adjusted, species)[0].details[0].rateLabel, "100% (estimate)");
  const separate = groupSpeciesEncounters([...rows, row(1, "form-a", ["winter"]), row(4, "evolution")],
    new Map([...species, [4, { id: "4", name: "evolution" }]]));
  assert.equal(separate.length, 3);
});

test("groups caught forms into one unavailable row without losing the capture", () => {
  const rows = [
    { pokemon: "red", pokemonUrl: "https://pokeapi.co/api/v2/pokemon/1/", area: "Main area", areaId: "main", method: "surf", conditions: [], levels: [[5, 15]], chance: 100, games: ["black-2"] },
    { pokemon: "blue", pokemonUrl: "https://pokeapi.co/api/v2/pokemon/2/", area: "Main area", areaId: "main", method: "surf", conditions: [], levels: [[5, 15]], chance: 100, games: ["white-2"] }
  ];
  const capture = { id: "9", pokemon_id: 1, evolution_chain_id: 10, location_name: "unova-route-19" };
  const adjusted = applyCaptures(rows, [capture], "unova-route-19", new Map([[1, 10], [2, 10]]));
  const grouped = groupSpeciesEncounters(adjusted, new Map([[1, { id: "1", name: "fish" }], [2, { id: "1", name: "fish" }]]));
  assert.equal(grouped.length, 1);
  assert.equal(grouped[0].capture.id, "9");
  assert.ok(grouped[0].details.every((detail) => detail.rateLabel === "No available encounters"));
});

test("combines matching game encounters but preserves different rates and conditions", () => {
  const rows = collectEncounters([area([
    version("black-2", [detail(40), detail(10, "walk", ["season-winter"])]),
    version("white-2", [detail(40), detail(20, "walk", ["season-winter"])]),
    version("black", [detail(99)])
  ])], "unova-route-1");
  assert.equal(rows.length, 3);
  assert.deepEqual(rows.find((row) => row.chance === 40).games, ["black-2", "white-2"]);
  assert.deepEqual(rows.find((row) => row.chance === 10).games, ["black-2"]);
  assert.deepEqual(rows.find((row) => row.chance === 20).conditions, ["season-winter"]);
});

test("keeps areas and encounter methods separate", () => {
  const rows = collectEncounters([
    area([version("black-2", [detail(20), detail(20, "surf")])]),
    area([version("black-2", [detail(20)])], "unova-route-1-south")
  ], "unova-route-1");
  assert.equal(rows.length, 3);
  assert.deepEqual(new Set(rows.map((row) => row.area)), new Set(["Main area", "South"]));
  assert.equal(methodLabel("surf"), "Surfing");
  assert.equal(areaLabel({ name: "unova-route-1-b1f" }, "unova-route-1"), "B1f");
});

test("sums repeated encounter slots separately for each game", () => {
  const rows = collectEncounters([area([
    version("black-2", [detail(5), detail(5)]),
    version("white-2", [detail(5)])
  ])], "unova-route-1");
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.map((row) => [row.chance, row.games]), [[10, ["black-2"]], [5, ["white-2"]]]);
});

test("groups matching slots into one row without adding rates across games", () => {
  const slots = [[14, 20], [15, 10], [16, 10], [17, 4], [17, 1]]
    .map(([level, chance]) => ({ ...detail(chance), min_level: level, max_level: level }));
  const rows = collectEncounters([area([
    version("black-2", slots),
    version("white-2", slots)
  ], "castelia-sewers-area")], "castelia-sewers");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].chance, 45);
  assert.equal(formatLevels(rows[0].levels), "14–17");
  assert.deepEqual(rows[0].games, ["black-2", "white-2"]);
});

test("keeps gaps in level availability and game differences visible", () => {
  const slot = (min, max, chance) => ({ ...detail(chance), min_level: min, max_level: max });
  const rows = collectEncounters([area([
    version("black-2", [slot(2, 3, 10), slot(3, 4, 10), slot(7, 7, 5)]),
    version("white-2", [slot(2, 4, 20), slot(8, 8, 5)])
  ])], "unova-route-1");
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.map((row) => formatLevels(row.levels)), ["2–4, 7", "2–4, 8"]);
  assert.deepEqual(rows.map((row) => row.games), [["black-2"], ["white-2"]]);
});

test("shows walking before Super Rod encounters without changing their levels", () => {
  const fishing = { ...detail(40, "super-rod"), min_level: 40, max_level: 60 };
  const walking = { ...detail(20, "walk"), min_level: 14, max_level: 14 };
  const rows = collectEncounters([area([version("black-2", [fishing, walking])], "castelia-sewers-area")], "castelia-sewers");

  assert.deepEqual(rows.map(({ method, levels }) => [method, levels]), [
    ["walk", [[14, 14]]],
    ["super-rod", [[40, 60]]]
  ]);
  assert.equal(methodLabel("walk"), "Walking");
  assert.equal(methodLabel("super-rod"), "Fishing (Super Rod)");
});

test("sorts methods by average level with equal weight per row, not encounter rate", () => {
  const rows = [
    { method: "walk", levels: [[5, 5]], chance: 99 },
    { method: "walk", levels: [[15, 15]], chance: 1 },
    { method: "surf", levels: [[8, 8]], chance: 100 }
  ];
  const groups = groupEncountersByAverageLevel(rows);
  assert.deepEqual(groups.map(([method]) => method), ["surf", "walk"]);
  assert.deepEqual(groups[1][1], rows.slice(0, 2));
});

test("averages all available levels across disjoint ranges and keeps ties deterministic", () => {
  const rows = [
    { method: "dark-grass", levels: [[8, 8]] },
    { method: "surf", levels: [[1, 1], [9, 11]] },
    { method: "walk", levels: [[7, 7]] },
    { method: "grass-spots", levels: [[7, 7]] }
  ];
  assert.deepEqual(groupEncountersByAverageLevel(rows).map(([method]) => method), [
    "walk", "grass-spots", "surf", "dark-grass"
  ]);
});

test("method order reflects the selected game's displayed rows", () => {
  const rows = [
    { method: "walk", levels: [[5, 5]], games: ["black-2"] },
    { method: "walk", levels: [[25, 25]], games: ["white-2"] },
    { method: "surf", levels: [[10, 10]], games: ["black-2", "white-2"] }
  ];
  const methodsFor = (game) => groupEncountersByAverageLevel(
    rows.filter((row) => row.games.includes(game))
  ).map(([method]) => method);
  assert.deepEqual(methodsFor("black-2"), ["walk", "surf"]);
  assert.deepEqual(methodsFor("white-2"), ["surf", "walk"]);
});
