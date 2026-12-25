# NUZLOCKR

Gregor 
A small, installable wild encounter guide for Pokémon Black 2 and White 2. Choose a Unova location, browse encounters by method and area, and filter by game. Data comes from [PokéAPI](https://pokeapi.co/); Pokémon sprites are provided by its sprite repository.

## Run locally

Requires Node.js 20 or newer. No packages need to be installed.

```sh
npm start
```

Open http://localhost:4173. Use your browser's install option to add the app to your device. A service worker requires localhost or HTTPS.

The server listens on all network interfaces and uses the `PORT` environment variable when provided, including on Railway. Only explicitly listed app files are served; add new public assets to the allowlist in `scripts/serve.js`.

The location index and app shell are cached for offline use after the first visit. Encounter data and sprites for locations you have already viewed are cached as they load; unvisited locations require a connection. Fonts may fall back to system fonts offline.

When an app update is installed, open pages reload to use it. If an older installation still shows stale content, refresh with Ctrl+Shift+R (or close and reopen the installed app).

## Data and development

The included index contains Unova locations with at least one recorded Black 2 or White 2 wild encounter in PokéAPI, not every place that can be visited in the games. Rebuild it with `npm run build:index` when needed; this makes requests to PokéAPI for all Unova locations and areas. Encounter details are retrieved directly from the API when a location is selected.

Locations are sorted by approximate game progression by default, with alphabetical sorting also available. Game order is curated using the [Black 2 and White 2 walkthrough](https://www.thonky.com/pokemon-black-2-white-2/): optional areas are placed near related story locations, and later or post-game areas follow the main journey. Because optional areas can be visited in different orders, the sequence is a guide rather than a strict timeline. New, unranked locations appear alphabetically at the end.

Each row groups encounter slots for the same Pokémon, area, method, game, and conditions. The rate is the sum of those slots, and the level column shows the available levels or ranges. Rows are combined across games only when their grouped levels and rates match; rates are never added across games, areas, methods, or conditions. Some game data may be missing or incomplete upstream.

Encounter methods are shown separately, ordered by average level for the selected game filter. Each displayed row counts equally; its average is calculated across its available levels without weighting by encounter rate. Ties use the original method order. Super Rod fishing can have much higher levels than Pokémon encountered on foot in the same location.

When changing app-shell files, increment `SHELL_CACHE` in `service-worker.js` so existing installations receive the update.

Run the focused checks with `npm test`.
