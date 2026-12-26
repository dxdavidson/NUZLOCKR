export class StorageError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function firstBoxPosition(captures) {
  const occupied = new Set(captures.filter((capture) => capture.storage_kind === "box")
    .map((capture) => `${capture.storage_box}:${capture.storage_slot}`));
  for (let index = 0; index <= captures.length; index++) {
    const box = Math.floor(index / 30) + 1;
    const slot = index % 30 + 1;
    if (!occupied.has(`${box}:${slot}`)) {
      return { storage_kind: "box", storage_box: box, storage_slot: slot };
    }
  }
  throw new Error("Could not find a free box slot.");
}

export function planPlacement(captures, captureId, request) {
  const capture = captures.find((item) => item.id === captureId);
  if (!capture) throw new StorageError(404, "Capture not found in this run.");
  const current = {
    storage_kind: capture.storage_kind, storage_box: capture.storage_box, storage_slot: capture.storage_slot
  };
  let destination;
  if (request.action === "faint") {
    if (capture.storage_kind === "graveyard") throw new StorageError(409, "Pokémon is already in the Graveyard.");
    destination = { storage_kind: "graveyard", storage_box: null, storage_slot: null };
  } else if (request.action === "restore") {
    if (capture.storage_kind !== "graveyard") throw new StorageError(409, "Pokémon is not in the Graveyard.");
    destination = firstBoxPosition(captures);
  } else if (request.action === "move") {
    if (capture.storage_kind === "graveyard") throw new StorageError(409, "Restore this Pokémon before moving it.");
    if (!Number.isInteger(request.slot) ||
      (request.kind === "team" && (request.slot < 1 || request.slot > 6)) ||
      (request.kind === "box" && (!Number.isInteger(request.box) || request.box < 1 ||
        request.box > 2147483647 || request.slot < 1 || request.slot > 30)) ||
      !["team", "box"].includes(request.kind)) {
      throw new StorageError(400, "Invalid destination.");
    }
    destination = {
      storage_kind: request.kind, storage_box: request.kind === "team" ? 0 : request.box, storage_slot: request.slot
    };
  } else {
    throw new StorageError(400, "Invalid storage action.");
  }
  const changes = [{ id: capture.id, ...destination }];
  const occupant = destination.storage_kind !== "graveyard" && captures.find((item) => item.id !== capture.id &&
    item.storage_kind === destination.storage_kind && item.storage_box === destination.storage_box &&
    item.storage_slot === destination.storage_slot);
  if (occupant) changes.push({ id: occupant.id, ...current });
  return changes;
}
