BEGIN;

ALTER TABLE captures
  ADD COLUMN storage_kind text,
  ADD COLUMN storage_box integer,
  ADD COLUMN storage_slot integer;

WITH numbered AS (
  SELECT id, row_number() OVER (PARTITION BY run_id ORDER BY id) - 1 AS position
  FROM captures
)
UPDATE captures
SET storage_kind = 'box',
    storage_box = (numbered.position / 30 + 1)::integer,
    storage_slot = (numbered.position % 30 + 1)::integer
FROM numbered
WHERE captures.id = numbered.id;

ALTER TABLE captures
  ALTER COLUMN storage_kind SET NOT NULL,
  ADD CONSTRAINT captures_storage_valid CHECK (
    (storage_kind = 'team' AND storage_box IS NOT NULL AND storage_box = 0
      AND storage_slot IS NOT NULL AND storage_slot BETWEEN 1 AND 6)
    OR (storage_kind = 'box' AND storage_box IS NOT NULL AND storage_box > 0
      AND storage_slot IS NOT NULL AND storage_slot BETWEEN 1 AND 30)
    OR (storage_kind = 'graveyard' AND storage_box IS NULL AND storage_slot IS NULL)
  ),
  ADD CONSTRAINT captures_storage_position_key UNIQUE (run_id, storage_kind, storage_box, storage_slot)
    DEFERRABLE INITIALLY DEFERRED;

COMMIT;
