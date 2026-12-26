# Database schema

This PostgreSQL schema supports [STORY1](stories/STORY1%20RecordPlayerRoutes.md). The server connects using `DATABASE_URL`; configuring and migrating a database is a deployment responsibility.

For a new database, apply [001_initial_schema.sql](../db/migrations/001_initial_schema.sql), then [002_capture_storage.sql](../db/migrations/002_capture_storage.sql), once each in order. Alternatively, apply the current [schema.sql](../db/schema.sql) once to an empty database; do not also apply the migrations. No migration runner is implemented yet.

For an existing database already using the initial schema, back up the database, then execute only `002_capture_storage.sql` in pgAdmin's Query Tool before deploying the updated app. The migration preserves every capture and assigns it to a box in capture-ID order. Old app versions cannot create captures after the migration, so coordinate the migration and deployment. Do not rerun `001_initial_schema.sql` or `schema.sql` on an existing database.

## Relationships

```mermaid
erDiagram
    players ||--o{ runs : owns
    runs ||--o{ captures : contains
    pokemon_catalog ||--o{ captures : identifies
```

### `players`

| Column | Type | Description |
|---|---|---|
| `id` | `bigint` | Generated primary key |
| `name` | `text` | Required display name, 1–100 characters, without leading or trailing whitespace |
| `created_at` | `timestamptz` | Creation time |

The `players_name_case_insensitive_key` index enforces uniqueness using PostgreSQL `lower(name)`. Case conversion follows the database's collation; it is not a guarantee of Unicode full case folding or Unicode normalization. The application must apply the same trimming and name-comparison policy. Players have no password or authentication; a name alone does not establish ownership.

### `runs`

| Column | Type | Description |
|---|---|---|
| `id` | `bigint` | Generated primary key |
| `player_id` | `bigint` | Required foreign key to `players` |
| `name` | `text` | Optional display label, 1–100 characters when present, without leading or trailing whitespace; not required to be unique |
| `created_at` | `timestamptz` | Creation time |

A run starts with no capture rows. It is not tied to either game; the game filter is not stored. Deleting a player cascades to its runs and captures.

### `pokemon_catalog`

| Column | Type | Description |
|---|---|---|
| `pokemon_id` | `integer` | Positive PokéAPI Pokémon resource ID, primary key |
| `evolution_chain_id` | `integer` | Positive PokéAPI evolution-chain resource ID |

This shared lookup maps each Pokémon resource, including alternate forms, to its whole evolution chain. The server resolves the Pokémon-to-species-to-evolution-chain mapping from PokéAPI before writing it. The schema alone cannot verify upstream data; the catalog is populated as captures are recorded.

The `(pokemon_id, evolution_chain_id)` unique constraint supports the composite capture foreign key. Captures prevent changing or deleting a referenced mapping. If upstream mappings change, a future migration or reconciliation process must handle affected captures and family conflicts rather than silently changing the mapping.

### `captures`

| Column | Type | Description |
|---|---|---|
| `id` | `bigint` | Generated primary key |
| `run_id` | `bigint` | Required foreign key to `runs` |
| `location_name` | `text` | Indexed location slug from [locations.json](../locations.json), not an individual area |
| `pokemon_id` | `integer` | Caught PokéAPI Pokémon resource ID |
| `evolution_chain_id` | `integer` | Family ID matching the catalog entry |
| `storage_kind` | `text` | `box`, `team`, or `graveyard` |
| `storage_box` | `integer` | Positive box number, `0` for team, or null in the Graveyard |
| `storage_slot` | `integer` | Slot 1–30 for a box, 1–6 for the team, or null in the Graveyard |
| `created_at` | `timestamptz` | Capture record creation time |

- `captures_run_location_key` permits at most one capture per indexed location in a run.
- `captures_run_evolution_chain_key` permits at most one capture per evolution family in a run.
- `captures_pokemon_chain_fkey` prevents a capture from using a family ID inconsistent with its catalog entry.
- These constraints are enforced atomically by PostgreSQL, including simultaneous inserts. The API translates the named unique-constraint violations into location or family conflicts. If an insert violates both constraints, the database may report either.
- Deleting a capture frees its location and family. Deleting a run cascades to its captures.
- Each capture has exactly one storage location. Storage positions are unique within a run; the position constraint is deferred so two occupied slots can be swapped in a transaction. The Graveyard has no capacity limit.
- Fainting moves a capture to the Graveyard without deleting it. Restoring places it in the first free box slot. New captures use the same allocation, and run-level database locks serialize storage and capture changes.
- The database checks the location slug's format, not whether it exists in the index or whether a Pokémon can be encountered there. The API validates both against the index and PokéAPI and resolves the family itself.

## Application responsibilities and boundaries

The schema stores capture facts, not encounter rows, adjusted rates, game-order rankings, offline queues, or derived availability. The browser applies game-order, unknown-order, and rate-normalization behavior. A run's captures remain independent of its current game filter.

The server validates captures against indexed location areas and resolves evolution families from PokéAPI. It inserts catalog rows and captures transactionally and reports failed lookups or persistence.

The schema is not an authentication or authorization mechanism. The story explicitly accepts name-only access; anyone who knows a player's name can view or change that player's runs.
