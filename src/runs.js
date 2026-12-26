import { locationRank } from "./locations.js";

export function applyCaptures(rows, captures, location, families) {
  const here = captures.find((capture) => capture.location_name === location);
  const currentRank = locationRank(location);
  const expanded = rows.flatMap((row) => row.games.map((game) => {
    const pokemonId = Number(row.pokemonUrl.match(/\/(\d+)\/?$/)?.[1]);
    const family = families.get(pokemonId);
    if (!family) throw new Error("Missing Pokémon family.");
    const capture = captures.find((item) => item.evolution_chain_id === family);
    const captureRank = capture && locationRank(capture.location_name);
    const unknown = Boolean(capture && capture.location_name !== location &&
      (currentRank === undefined || captureRank === undefined));
    const hidden = Boolean(capture && !unknown && capture.location_name !== location && captureRank < currentRank);
    return { ...row, games: [game], capture, unknown, hidden, eligible: !here && !capture };
  }));
  const groups = new Map();
  for (const row of expanded) {
    const key = JSON.stringify([row.games[0], row.areaId, row.method, row.conditions]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  for (const group of groups.values()) {
    const total = group.reduce((sum, row) => sum + row.chance, 0);
    const eligibleTotal = group.reduce((sum, row) => sum + (row.eligible ? row.chance : 0), 0);
    const unknown = group.some((row) => row.unknown);
    for (const row of group) {
      row.rateValue = !here && !unknown && eligibleTotal && row.eligible ? row.chance * 100 / eligibleTotal : null;
      row.rateEstimate = total !== 100;
      row.rateLabel = here ? "No available encounters" : unknown ? "Game order unknown" :
        !eligibleTotal ? "No available encounters" : !row.eligible ? "Unavailable" :
          `${Number(row.rateValue.toFixed(1))}%${row.rateEstimate ? " (estimate)" : ""}`;
    }
  }
  return expanded.filter((row) => !row.hidden);
}
