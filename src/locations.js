const GAME_ORDER = [
  "aspertia-city", "unova-route-19", "floccesy-town", "unova-route-20", "floccesy-ranch",
  "virbank-city", "virbank-complex", "castelia-city", "castelia-sewers", "relic-passage",
  "unova-route-4", "desert-resort", "relic-castle", "unova-route-16", "lostlorn-forest",
  "unova-route-5", "driftveil-drawbridge", "driftveil-city", "unova-route-6", "mistralton-cave",
  "chargestone-cave", "unova-route-7", "celestial-tower", "strange-house", "reversal-mountain",
  "undella-town", "undella-bay", "unova-route-13", "unova-route-12", "village-bridge",
  "unova-route-11", "humilau-city", "unova-route-22", "unova-route-21", "seaside-cave",
  "giant-chasm", "unova-route-23", "unova-victory-road-2", "unova-victory-road",
  "unova-route-14", "abundant-shrine", "unova-route-15", "marvelous-bridge",
  "unova-route-9", "unova-route-8", "moor-of-icirrus", "icirrus-city", "dragonspiral-tower",
  "twist-mountain", "clay-tunnel", "underground-ruins", "rocky-mountain-room", "iron-room",
  "glacier-room", "guidance-chamber", "pinwheel-forest", "nacrene-city", "unova-route-3",
  "striaton-city", "dreamyard", "wellspring-cave", "unova-route-2", "accumula-town",
  "unova-route-1", "unova-route-17", "unova-route-18", "p2-laboratory", "nature-sanctuary"
];

const gameOrder = new Map(GAME_ORDER.map((name, index) => [name, index]));

export function locationRank(name) {
  return gameOrder.get(name);
}

export function sortLocations(locations, order) {
  return [...locations].sort((a, b) => {
    if (order === "game") {
      const difference = (gameOrder.get(a.name) ?? GAME_ORDER.length) - (gameOrder.get(b.name) ?? GAME_ORDER.length);
      if (difference) return difference;
    }
    return a.label.localeCompare(b.label, "en", { numeric: true }) || a.name.localeCompare(b.name);
  });
}
