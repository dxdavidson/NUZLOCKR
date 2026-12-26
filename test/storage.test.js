import test from "node:test";
import assert from "node:assert/strict";
import { firstBoxPosition, planPlacement } from "../scripts/storage.js";

const box = (id, number, slot) => ({ id: String(id), storage_kind: "box", storage_box: number, storage_slot: slot });
const team = (id, slot) => ({ id: String(id), storage_kind: "team", storage_box: 0, storage_slot: slot });
const grave = (id) => ({ id: String(id), storage_kind: "graveyard", storage_box: null, storage_slot: null });

test("fills the first free box slot and creates another box when full", () => {
  const full = Array.from({ length: 30 }, (_, index) => box(index + 1, 1, index + 1));
  assert.deepEqual(firstBoxPosition(full), { storage_kind: "box", storage_box: 2, storage_slot: 1 });
  assert.deepEqual(firstBoxPosition(full.filter((item) => item.storage_slot !== 2)),
    { storage_kind: "box", storage_box: 1, storage_slot: 2 });
});

test("moves or swaps between team and box slots without duplicating captures", () => {
  const captures = [box(1, 1, 3), team(2, 1)];
  assert.deepEqual(planPlacement(captures, "1", { action: "move", kind: "team", slot: 1 }), [
    { id: "1", storage_kind: "team", storage_box: 0, storage_slot: 1 },
    { id: "2", storage_kind: "box", storage_box: 1, storage_slot: 3 }
  ]);
  assert.deepEqual(planPlacement(captures, "1", { action: "move", kind: "team", slot: 6 }), [
    { id: "1", storage_kind: "team", storage_box: 0, storage_slot: 6 }
  ]);
  assert.throws(() => planPlacement(captures, "1", { action: "move", kind: "team", slot: 7 }), /Invalid destination/);
  assert.throws(() => planPlacement(captures, "3", { action: "faint" }), /not found/);
});

test("fainting retains other graveyard entries and restoration uses the first free box slot", () => {
  const captures = [team(1, 4), grave(2), box(3, 1, 2)];
  assert.deepEqual(planPlacement(captures, "1", { action: "faint" }), [
    { id: "1", storage_kind: "graveyard", storage_box: null, storage_slot: null }
  ]);
  assert.deepEqual(planPlacement(captures, "2", { action: "restore" }), [
    { id: "2", storage_kind: "box", storage_box: 1, storage_slot: 1 }
  ]);
  assert.throws(() => planPlacement(captures, "2", { action: "move", kind: "team", slot: 1 }), /Restore/);
  assert.throws(() => planPlacement(captures, "1", { action: "restore" }), /not in the Graveyard/);
});
