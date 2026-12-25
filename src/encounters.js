export const GAMES = ["black-2", "white-2"];

const METHOD_ORDER = [
  "walk", "dark-grass", "grass-spots", "cave-spots",
  "surf", "surf-spots", "super-rod", "super-rod-spots"
];

function compareMethods(a, b) {
  const aOrder = METHOD_ORDER.indexOf(a);
  const bOrder = METHOD_ORDER.indexOf(b);
  return (aOrder < 0 ? METHOD_ORDER.length : aOrder) - (bOrder < 0 ? METHOD_ORDER.length : bOrder) ||
    a.localeCompare(b);
}

export function titleCase(value) {
  return value.replace(/-/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function areaLabel(area, locationName) {
  const suffix = area.name.startsWith(`${locationName}-`)
    ? area.name.slice(locationName.length + 1)
    : area.name;
  return suffix === "area" ? "Main area" : titleCase(suffix);
}

function mergeLevels(levels) {
  const merged = [];
  for (const [min, max] of levels.sort((a, b) => a[0] - b[0] || a[1] - b[1])) {
    const previous = merged[merged.length - 1];
    if (previous && min <= previous[1] + 1) previous[1] = Math.max(previous[1], max);
    else merged.push([min, max]);
  }
  return merged;
}

export function formatLevels(levels) {
  return levels.map(([min, max]) => min === max ? String(min) : `${min}–${max}`).join(", ");
}

export function collectEncounters(areas, locationName) {
  const perGame = new Map();
  for (const area of areas) {
    for (const encounter of area.pokemon_encounters) {
      for (const version of encounter.version_details) {
        const game = version.version.name;
        if (!GAMES.includes(game)) continue;
        for (const detail of version.encounter_details) {
          const conditions = detail.condition_values.map((condition) => condition.name).sort();
          const key = JSON.stringify([encounter.pokemon.name, area.name, detail.method.name, conditions, game]);
          if (!perGame.has(key)) perGame.set(key, {
            pokemon: encounter.pokemon.name, pokemonUrl: encounter.pokemon.url,
            area: areaLabel(area, locationName), areaId: area.name,
            method: detail.method.name, conditions, game, levels: [], chance: 0
          });
          const row = perGame.get(key);
          row.levels.push([detail.min_level, detail.max_level]);
          row.chance += detail.chance;
        }
      }
    }
  }

  const rows = new Map();
  for (const { game, ...row } of perGame.values()) {
    row.levels = mergeLevels(row.levels);
    const key = JSON.stringify([row.pokemon, row.areaId, row.method, row.conditions, row.levels, row.chance]);
    if (!rows.has(key)) rows.set(key, { ...row, games: [] });
    rows.get(key).games.push(game);
  }

  return [...rows.values()].sort((a, b) =>
    compareMethods(a.method, b.method) || a.area.localeCompare(b.area, "en", { numeric: true }) ||
    a.pokemon.localeCompare(b.pokemon) || a.levels[0][0] - b.levels[0][0] || b.chance - a.chance
  );
}

export function groupEncountersByAverageLevel(rows) {
  const groups = new Map();
  for (const row of rows) {
    if (!groups.has(row.method)) groups.set(row.method, { method: row.method, rows: [], total: 0 });
    const group = groups.get(row.method);
    let levelSum = 0;
    let levelCount = 0;
    for (const [min, max] of row.levels) {
      const count = max - min + 1;
      levelSum += (min + max) * count / 2;
      levelCount += count;
    }
    group.rows.push(row);
    group.total += levelSum / levelCount;
  }
  return [...groups.values()]
    .sort((a, b) => a.total / a.rows.length - b.total / b.rows.length || compareMethods(a.method, b.method))
    .map(({ method, rows: encounters }) => [method, encounters]);
}

export function methodLabel(method) {
  return ({
    walk: "Walking",
    "dark-grass": "Dark grass",
    surf: "Surfing",
    "super-rod": "Fishing (Super Rod)",
    "surf-spots": "Rippling water",
    "super-rod-spots": "Fishing in rippling water (Super Rod)",
    "cave-spots": "Dust clouds",
    "grass-spots": "Shaking grass"
  })[method] ?? titleCase(method);
}
