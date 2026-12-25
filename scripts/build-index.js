import { writeFile } from "node:fs/promises";

const API = "https://pokeapi.co/api/v2/";
const games = new Set(["black-2", "white-2"]);

async function get(url) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`${response.status} ${response.statusText}: ${url}`);
      return await response.json();
    } catch (error) {
      if (attempt === 2) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1000 * (attempt + 1)));
    }
  }
}

async function mapLimit(items, limit, mapper) {
  const results = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await mapper(items[index], index);
    }
  }));
  return results;
}

const region = await get(`${API}region/unova/`);
console.log(`Reading ${region.locations.length} Unova locations...`);
const locations = await mapLimit(region.locations, 8, (location) => get(location.url));
const areas = locations.flatMap((location) => location.areas);
console.log(`Checking ${areas.length} areas for Black 2 and White 2 encounters...`);
let checked = 0;
const available = await mapLimit(areas, 8, async (area) => {
  const data = await get(area.url);
  if (++checked % 50 === 0) console.log(`Checked ${checked}/${areas.length} areas`);
  return data.pokemon_encounters.some((encounter) =>
    encounter.version_details.some((version) => games.has(version.version.name) && version.encounter_details.length > 0)
  );
});
const availableAreas = new Set(areas.filter((_, index) => available[index]).map((area) => area.url));
const index = locations
  .filter((location) => location.areas.some((area) => availableAreas.has(area.url)))
  .map((location) => ({
    name: location.name,
    label: location.names.find((name) => name.language.name === "en")?.name ?? location.name,
    url: `${API}location/${location.id}/`,
    areas: location.areas.filter((area) => availableAreas.has(area.url))
  }))
  .sort((a, b) => a.label.localeCompare(b.label, "en", { numeric: true }));
await writeFile(new URL("../locations.json", import.meta.url), `${JSON.stringify(index, null, 2)}\n`);
console.log(`Wrote ${index.length} locations to locations.json.`);
