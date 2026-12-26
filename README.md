# NUZLOCKR

Gregor 
A small, installable wild encounter guide for Pokémon Black 2 and White 2. Choose a Unova location, browse encounters by method and area, and filter by game. Data comes from [PokéAPI](https://pokeapi.co/); Pokémon sprites are provided by its sprite repository.

## Run locally

Requires Node.js 20 or newer. Install dependencies before starting:

```sh
npm install
npm start
```

Open http://localhost:4173. Use your browser's install option to add the app to your device. A service worker requires localhost or HTTPS.

The server listens on all network interfaces and uses the `PORT` environment variable when provided, including on Railway. Only explicitly listed app files are served; add new public assets to the allowlist in `scripts/serve.js`.

## Player runs and captures

Apply the PostgreSQL migrations in order, as described in [database-schema.md](docs/database-schema.md). If the initial schema is already deployed, apply only the new storage migration before deploying this version; do not rerun the initial schema. Set the server's `DATABASE_URL` to the PostgreSQL connection string before starting. On Railway, reference the PostgreSQL service's `DATABASE_URL` from the app service; never put the connection string in browser code or commit it. The encounter guide still works without this variable, but recording runs requires the database and an internet connection.

Open or create a player by entering a name, create or select a run, and record or remove captures from encounter rows. The last successfully opened name is remembered on the device for next time. Names are case-insensitive and **not authenticated**: anyone who knows a name can access and modify its runs. Do not use this for private data. Captures apply across both games; a location and an evolution family can each be captured only once per run.

Each run has boxes of 30 slots, a team of six, and a Graveyard. Use the **Team & boxes** heading to collapse or expand the builder. New captures go into the first free box slot. Select a Pokémon and then another slot to move or swap it, or drag it; select it and choose **Mark as fainted** to move it to the Graveyard. Restore returns it to the first free box slot. Fainting or restoring does not delete the capture or make its family available again. More numbered boxes are available using the box arrows.

Caught families are hidden on later ranked locations and marked unavailable on earlier ones. Unranked locations show an unknown-order warning instead of assuming their position. Eligible rates are normalized separately per game, area, method, and conditions; incomplete upstream totals are marked as estimates. Family lookups and capture validation require PokéAPI; failures are reported rather than recording unverified data. Captures are not available offline or queued for later.

The location index and app shell are cached for offline use after the first visit. Encounter data and sprites for locations you have already viewed are cached as they load; unvisited locations require a connection. Fonts may fall back to system fonts offline.

When an app update is installed, open pages reload to use it. If an older installation still shows stale content, refresh with Ctrl+Shift+R (or close and reopen the installed app).

## Data and development

The included index contains Unova locations with at least one recorded Black 2 or White 2 wild encounter in PokéAPI, not every place that can be visited in the games. Rebuild it with `npm run build:index` when needed; this makes requests to PokéAPI for all Unova locations and areas. Encounter details are retrieved directly from the API when a location is selected.

Locations are sorted by approximate game progression by default, with alphabetical sorting also available. Game order is curated using the [Black 2 and White 2 walkthrough](https://www.thonky.com/pokemon-black-2-white-2/): optional areas are placed near related story locations, and later or post-game areas follow the main journey. Because optional areas can be visited in different orders, the sequence is a guide rather than a strict timeline. New, unranked locations appear alphabetically at the end.

Each row groups encounter slots for the same species, area, method, and conditions, including forms such as Basculin's stripes. Levels and rates are shown separately when they differ between games; rates are never added across games, areas, methods, or conditions. When recording a species with multiple available forms, choose the form caught. Some game data may be missing or incomplete upstream. Species information is cached for offline use after viewing a location; if it is unavailable, the guide warns that some forms could not be grouped.

Encounter methods are shown separately, ordered by average level for the selected game filter. Each displayed row counts equally; its average is calculated across its available levels without weighting by encounter rate. Ties use the original method order. Super Rod fishing can have much higher levels than Pokémon encountered on foot in the same location.

When changing app-shell files, increment `SHELL_CACHE` in `service-worker.js` so existing installations receive the update.

Run the focused checks with `npm test`.
