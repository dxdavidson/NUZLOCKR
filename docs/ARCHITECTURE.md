# Architecture

## Purpose and overview

NUZLOCKR is an installable, browser-based wild encounter field guide for Pokémon Black 2 and White 2. It provides:

- A searchable and sortable index of Unova locations.
- Encounter data grouped by Pokémon, encounter method, area, game, conditions, level, and rate.
- Filters for Black 2, White 2, or both.
- Installable/PWA behavior and offline caching for previously loaded app and data assets.

The application uses a Node.js server for static files and a PostgreSQL-backed API. The browser fetches the location index from the app and encounter data directly from PokéAPI, then transforms it for rendering.

Verified from [README.md](../README.md), [index.html](../index.html), [src/app.js](../src/app.js), and [scripts/serve.js](../scripts/serve.js).

## Languages, frameworks, key libraries and versions

| Technology | Version/status | Evidence |
|---|---|---|
| JavaScript | Modern ECMAScript modules | `"type": "module"` in [package.json](../package.json); imports and `await` in browser and Node scripts |
| HTML | HTML5 | [index.html](../index.html) |
| CSS | Plain CSS | [styles.css](../styles.css); no CSS framework |
| Node.js | 20 or newer | [README.md](../README.md) |
| PostgreSQL client | `pg` | [package.json](../package.json) |
| npm package | `nuzlockr` 1.0.0, private | [package.json](../package.json) |

The application uses the browser Fetch API, DOM APIs, Cache Storage, Service Workers, Web App Manifest, and native ES modules.

Google Fonts is loaded as an external stylesheet in [styles.css](../styles.css), but no pinned font package/version is declared.

## Project structure

| Path | Responsibility |
|---|---|
| [README.md](../README.md) | Local run instructions, data behavior, sorting rules, PWA refresh guidance, and test command |
| [package.json](../package.json) | npm package metadata and `start`, `build:index`, and `test` scripts |
| [index.html](../index.html) | Application shell and DOM structure for location search, sorting, game filters, encounter tables, and PWA metadata |
| [styles.css](../styles.css) | Complete application presentation and responsive UI styling |
| [manifest.webmanifest](../manifest.webmanifest) | Installable PWA identity, start URL, display mode, theme, and icons |
| [locations.json](../locations.json) | Generated static index of 68 verified indexed locations and their PokéAPI location-area URLs |
| [src/app.js](../src/app.js) | Browser application state, event handling, API loading, location selection, filtering, and HTML rendering |
| [src/locations.js](../src/locations.js) | Curated game-progression order and alphabetical/game-order sorting |
| [src/encounters.js](../src/encounters.js) | PokéAPI encounter normalization, grouping, level/rate aggregation, method labels, and method ordering |
| [src/runs.js](../src/runs.js) | Capture availability and run-adjusted encounter rates |
| [service-worker.js](../service-worker.js) | App-shell cache, API/sprite cache, offline fallback, activation, and stale-shell update cleanup |
| [scripts/serve.js](../scripts/serve.js) | HTTP server with an explicit public-file allowlist and database pool |
| [scripts/api.js](../scripts/api.js) | Player, run, and capture API with trusted PokéAPI validation |
| [scripts/build-index.js](../scripts/build-index.js) | Generates `locations.json` by querying PokéAPI for Unova locations and Black 2/White 2 encounter areas |
| [db/](../db/) | PostgreSQL schema and initial migration for player runs and captures |
| [docs/database-schema.md](database-schema.md) | Database model, constraints, and application responsibilities |
| [test/](../test/) | Node test runner coverage for encounter transformation, location sorting, server allowlisting, and service-worker behavior |
| [icons/](../icons/) | PWA SVG and PNG icon assets |
| `docs/` | Repository documentation, including this architecture document |

## Components and interactions

```mermaid
flowchart LR
    U[Browser user] --> H[index.html]
    H --> A[src/app.js]
    A --> L[src/locations.js]
    A --> E[src/encounters.js]
    A --> R[src/runs.js]
    A -->|player, run and capture API| N[scripts/serve.js]
    N --> D[(PostgreSQL)]
    N -->|validate captures| P
    A -->|fetch locations.json| I[Static location index]
    A -->|fetch location-area URLs| P[PokeAPI location-area endpoints]
    A -->|fetch sprite PNG| S[PokeAPI sprites repository]
    A --> SW[service-worker.js]
    SW -->|precache app shell| H
    SW -->|cache API and sprites| P
    SW -->|cache API and sprites| S
    N[scripts/serve.js] -->|serve allowlisted files| H
    N -->|serve allowlisted files| I
    B[scripts/build-index.js] -->|build-time API request| P
    B -->|write| I
```

### Component flow

1. [scripts/serve.js](../scripts/serve.js) serves only an explicit allowlist of public files over HTTP or HTTPS. It defaults to port 4173 and honors `PORT`.
2. [index.html](../index.html) loads the CSS, PWA manifest, and `src/app.js` ES module.
3. [src/app.js](../src/app.js) loads [locations.json](../locations.json), renders searchable location buttons, and selects Route 1 as the initial location when available.
4. For the selected location, `app.js` concurrently fetches each indexed `location-area` URL.
5. [src/encounters.js](../src/encounters.js) retains only `black-2` and `white-2` encounter details, merges matching slots, and prepares rows for rendering.
6. [src/locations.js](../src/locations.js) applies the curated game progression or alphabetical order.
7. The service worker precaches the app shell and caches location-area responses, Pokémon metadata, and sprites, with cache fallback offline.

Player runs and captures use the server API and PostgreSQL. There is no authentication; names do not establish ownership.

## Data model and storage

### Static location index

The generated [locations.json](../locations.json) model is:

- `name`: PokéAPI location slug.
- `label`: English display name when available.
- `url`: PokéAPI location endpoint.
- `areas`: array of location-area objects.
- `areas[].name`: PokéAPI location-area slug.
- `areas[].url`: PokéAPI location-area endpoint.

The file is generated by [scripts/build-index.js](../scripts/build-index.js). The verified current index has 68 locations and 137 areas.

### Encounter row model

Normalization in [src/encounters.js](../src/encounters.js) produces encounter rows containing:

- `pokemon` and `pokemonUrl`
- `area` and `areaId`
- `method`
- `conditions`
- `levels`
- `chance`
- `games`

Encounter slots are summed separately per game. For display, rows are grouped by species, area, method, and conditions; game-specific levels and rates remain distinct when they differ. Forms remain selectable for capture. Data upstream of PokéAPI can be incomplete.

### Storage

- Persistent repository data: [locations.json](../locations.json).
- Browser memory: location list, selected location, game filter, encounter rows, request sequence, and an in-memory location-area cache in [src/app.js](../src/app.js).
- Browser localStorage: the last successfully opened player name, used to prefill the player form.
- Browser Cache Storage:
  - `unova-shell-v12` for the app shell.
  - `unova-data-v1` for location-area responses, Pokémon metadata, and sprites.
- PostgreSQL stores players, runs, the Pokémon family catalog, and captures. The service worker does not cache application API responses. See [database-schema.md](database-schema.md).

## External services/APIs

| Service | Use | Evidence |
|---|---|---|
| PokéAPI | Region/location discovery and location-area encounter data | [scripts/build-index.js](../scripts/build-index.js) and [src/app.js](../src/app.js) |
| PokeAPI Sprites repository | Pokémon PNG sprites | `raw.githubusercontent.com/PokeAPI/sprites` URL in [src/app.js](../src/app.js) |
| Google Fonts | DM Sans and DM Serif Display web fonts | `@import` in [styles.css](../styles.css) |

The browser fetches encounter and sprite content at runtime. Fonts and external sprite/API content may not be available offline unless they were previously cached; the README states that unvisited locations require a connection.

Assumption: the public PokéAPI and raw sprite hosts remain compatible and available. The repository defines no API key or paid-service integration.

## Build, test, and deploy steps

### Local run

Requirements:

- Node.js 20 or newer.
- No package installation is required by the repository manifest.

```sh
npm start
```

Open `http://localhost:4173`. Set `PORT` to choose another port.

### Data rebuild

```sh
npm run build:index
```

This is a live-network operation: it queries every Unova location and area from PokéAPI and rewrites [locations.json](../locations.json). It uses bounded concurrency and retries, but it is not a normal build step and should not be run without an intended data refresh.

### Tests

```sh
npm test
```

This runs `node --test` over [test/](../test/).

The current suite covers encounter aggregation, location sorting, static server routing/allowlisting, and service-worker install activation.

### Build/deploy

There is no compiled frontend build, bundler, or deployment configuration in the repository. Deployable content is the repository's static files plus [scripts/serve.js](../scripts/serve.js), using Node.js 20 or newer.

The README mentions Railway as an environment where `PORT` is honored, but no Railway or other platform configuration file is present. Therefore:

- Railway deployment steps: **Assumption** based only on the README and a Node-compatible host.
- A CI/CD pipeline: **Assumption**; none is defined in the repository.

When changing app-shell files, [README.md](../README.md) and [service-worker.js](../service-worker.js) require incrementing `SHELL_CACHE` so existing installations receive the update.

## Key design decisions and trade-offs

- **No build framework:** Browser code owns encounter normalization and rendering; the Node server provides the database API and serves only allowlisted static files.
- **Static location index:** [locations.json](../locations.json) avoids querying all of Unova on every page load. Trade-off: location coverage can become stale until `npm run build:index` is run.
- **Curated game-order sorting:** [src/locations.js](../src/locations.js) provides a useful approximate journey sequence. Trade-off: optional or revisitable locations cannot have a universally exact ordering.
- **Direct PokéAPI fetches:** Encounter details remain current and only load for selected locations. Trade-off: encounter selection requires network access and can fail if PokéAPI is unavailable.
- **Per-game aggregation before cross-game merging:** [src/encounters.js](../src/encounters.js) prevents encounter chances from being accidentally summed across games or encounter conditions. Trade-off: the normalized row model is more complex but preserves upstream distinctions.
- **Method grouping and average-level sorting:** The UI groups encounter methods and sorts them by the average of all available level values in displayed rows, equal weighting rows rather than rates. Trade-off: this is a navigation aid rather than a probability-weighted ranking.
- **Service worker caching:** The app shell is cached for install/offline use, and location-area data, Pokémon metadata, and sprites are cached separately. Trade-off: cache names must be updated for app-shell deployments, and stale API data can remain until the cache is changed or browser storage is cleared.
- **Explicit HTTP public-file allowlist:** [scripts/serve.js](../scripts/serve.js) limits access to known files and rejects unsupported methods. Trade-off: new public assets must be added to the allowlist, as documented in [README.md](../README.md).
