import { collectEncounters, formatLevels, groupEncountersByAverageLevel, groupSpeciesEncounters, methodLabel, titleCase } from "./encounters.js";
import { sortLocations } from "./locations.js";
import { applyCaptures } from "./runs.js";

const $ = (selector) => document.querySelector(selector);
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]
);
const state = { locations: [], selected: null, game: "all", rows: [], request: 0, player: null, run: "", captures: [], families: new Map(), species: new Map(), speciesWarning: false, viewRequest: 0, runRequest: 0, busy: false, box: 1, storageSelected: null, dragging: false };
const areaCache = new Map();
const familyCache = new Map();
const pokemonCache = new Map();
const pokemonNames = new Map();
const pendingNames = new Set();
const lastPlayerKey = "nuzlockr-last-player";

try {
  const lastPlayer = localStorage.getItem(lastPlayerKey);
  if (lastPlayer !== null) $("#player-name").value = lastPlayer;
} catch (error) {
  console.warn("Could not load the last player name:", error);
  $("#run-message").textContent = "Could not load the last player name on this device.";
}

async function getJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Request failed (${response.status})`);
  return response.json();
}

function pokemonFor(id) {
  if (!pokemonCache.has(id)) pokemonCache.set(id,
    getJson(`https://pokeapi.co/api/v2/pokemon/${id}/`).catch((error) => {
      pokemonCache.delete(id);
      throw error;
    })
  );
  return pokemonCache.get(id);
}

async function speciesFor(id) {
  const pokemon = await pokemonFor(id);
  const speciesId = pokemon.species?.url?.match(/\/(\d+)\/?$/)?.[1];
  if (!speciesId || typeof pokemon.species.name !== "string" || !pokemon.species.name) {
    throw new Error(`Invalid species for Pokémon ${id}.`);
  }
  return { id: speciesId, name: pokemon.species.name };
}

async function api(url, method = "GET", data) {
  const response = await fetch(url, {
    method, cache: "no-store",
    headers: data ? { "Content-Type": "application/json" } : {},
    body: data ? JSON.stringify(data) : undefined
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || `Request failed (${response.status})`);
  return result;
}

function loadPokemonNames(captures) {
  for (const { pokemon_id: id } of captures) {
    if (pokemonNames.has(id) || pendingNames.has(id)) continue;
    pendingNames.add(id);
    pokemonFor(id).then((pokemon) => {
      if (typeof pokemon.name !== "string" || !pokemon.name) throw new Error("Missing Pokémon name.");
      pokemonNames.set(id, titleCase(pokemon.name));
    }).catch((error) => {
      console.error(`Could not load Pokémon #${id}:`, error);
      pokemonNames.set(id, `Name unavailable (#${id})`);
    }).finally(() => {
      pendingNames.delete(id);
      if (!state.dragging) renderStorage();
    });
  }
}

function renderStorage() {
  const storage = $("#storage");
  storage.hidden = !state.run;
  if (!state.run) return;
  const focused = document.activeElement?.closest("[data-storage-slot]");
  const focusSelector = focused
    ? `[data-storage-slot][data-kind="${focused.dataset.kind}"][data-box="${focused.dataset.box}"][data-slot="${focused.dataset.slot}"]`
    : null;
  const selected = state.captures.find((capture) => capture.id === state.storageSelected && capture.storage_kind !== "graveyard");
  if (!selected) state.storageSelected = null;
  const team = state.captures.filter((capture) => capture.storage_kind === "team");
  const box = state.captures.filter((capture) => capture.storage_kind === "box" && capture.storage_box === state.box);
  const graveyard = state.captures.filter((capture) => capture.storage_kind === "graveyard");
  loadPokemonNames([...team, ...box, ...graveyard]);
  const name = (capture) => pokemonNames.get(capture.pokemon_id) || `Pokémon #${capture.pokemon_id}`;
  const image = (capture) => `<img src="https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${capture.pokemon_id}.png" alt="" loading="lazy">`;
  const slots = (kind, boxNumber, count, captures) => Array.from({ length: count }, (_, index) => {
    const number = index + 1;
    const capture = captures.find((item) => item.storage_slot === number);
    const label = `${kind === "team" ? "Team" : `Box ${boxNumber}`} slot ${number}: ${capture ? name(capture) : "empty"}`;
    return `<button type="button" class="storage-slot ${capture ? "occupied" : ""} ${capture?.id === state.storageSelected ? "selected" : ""}"
      data-storage-slot data-kind="${kind}" data-box="${boxNumber}" data-slot="${number}" ${capture ? `data-storage-id="${escapeHtml(capture.id)}" draggable="true"` : ""}
      aria-label="${escapeHtml(label)}" aria-pressed="${capture?.id === state.storageSelected}" ${state.busy ? "disabled" : ""}>
      ${capture ? `${image(capture)}<span>${escapeHtml(name(capture))}</span>` : `<span>${number}</span>`}</button>`;
  }).join("");
  $("#box-title").textContent = `Box ${state.box}`;
  $("#box-previous").disabled = state.box === 1 || state.busy;
  $("#box-next").disabled = state.box === 2147483647 || state.busy;
  $("#box-slots").innerHTML = slots("box", state.box, 30, box);
  $("#team-slots").innerHTML = slots("team", 0, 6, team);
  $("#team-count").textContent = `${team.length}/6`;
  $("#storage-selection").textContent = selected ? `Selected: ${name(selected)}` : "No Pokémon selected.";
  $("#storage-cancel").hidden = !selected;
  $("#storage-cancel").disabled = state.busy;
  $("#storage-faint").disabled = !selected || state.busy;
  $("#graveyard-slots").innerHTML = graveyard.length ? graveyard.map((capture) =>
    `<div class="graveyard-entry">${image(capture)}<span>${escapeHtml(name(capture))}</span>
      <button type="button" class="storage-button" data-restore="${escapeHtml(capture.id)}" aria-label="Restore ${escapeHtml(name(capture))}" ${state.busy ? "disabled" : ""}>Restore</button></div>`
  ).join("") : '<span class="graveyard-empty">No fainted Pokémon.</span>';
  if (focusSelector) storage.querySelector(focusSelector)?.focus();
}

async function changePlacement(id, data) {
  if (!state.run || state.busy) return;
  const run = state.run;
  const request = state.runRequest;
  state.busy = true;
  $("#storage-message").textContent = "Saving…";
  renderStorage();
  try {
    const captures = await api(`/api/runs/${run}/captures/${id}/placement`, "POST", data);
    if (state.run !== run || state.runRequest !== request) return;
    state.captures = captures;
    state.storageSelected = null;
    const restored = data.action === "restore" ? captures.find((capture) => capture.id === id) : null;
    if (restored) state.box = restored.storage_box;
    $("#storage-message").textContent = data.action === "faint" ? "Moved to the Graveyard." :
      restored ? `Restored to Box ${restored.storage_box}, slot ${restored.storage_slot}.` : "Pokémon moved.";
  } catch (error) {
    if (state.run !== run || state.runRequest !== request) return;
    $("#storage-message").textContent = error.message;
    try {
      const captures = await api(`/api/runs/${run}/captures`);
      if (state.run === run && state.runRequest === request) state.captures = captures;
    } catch (refreshError) {
      $("#storage-message").textContent = `${error.message} Could not refresh storage: ${refreshError.message}`;
    }
  } finally {
    state.busy = false;
    if (state.run === run && state.runRequest === request) await refreshEncounterView();
    else renderStorage();
  }
}

function activateStorageSlot(slot) {
  if (state.busy) return;
  const id = slot.dataset.storageId;
  if (!state.storageSelected) {
    if (id) state.storageSelected = id;
    renderStorage();
  } else if (id === state.storageSelected) {
    state.storageSelected = null;
    renderStorage();
  } else {
    changePlacement(state.storageSelected, {
      action: "move", kind: slot.dataset.kind, box: Number(slot.dataset.box), slot: Number(slot.dataset.slot)
    });
  }
}

async function familyFor(id) {
  if (!familyCache.has(id)) familyCache.set(id, (async () => {
    const pokemon = await pokemonFor(id);
    const speciesId = pokemon.species.url.match(/\/(\d+)\/?$/)?.[1];
    if (!speciesId) throw new Error("Invalid Pokémon species.");
    const species = await getJson(`https://pokeapi.co/api/v2/pokemon-species/${speciesId}/`);
    const chain = Number(species.evolution_chain.url.match(/\/(\d+)\/?$/)?.[1]);
    if (!chain) throw new Error("Invalid evolution family.");
    return chain;
  })().catch((error) => { familyCache.delete(id); throw error; }));
  return familyCache.get(id);
}

async function refreshEncounterView() {
  const request = ++state.viewRequest;
  renderStorage();
  if (!state.rows.length) {
    renderEncounters();
    return;
  }
  $("#encounters").innerHTML = '<div class="empty-state"><span class="loader"></span> Checking Pokémon species…</div>';
  try {
    const ids = [...new Set([
      ...state.rows.map((row) => Number(row.pokemonUrl.match(/\/(\d+)\/?$/)?.[1])),
      ...(state.run ? state.captures.map((capture) => capture.pokemon_id) : [])
    ])];
    if (ids.some((id) => !id)) throw new Error("Invalid Pokémon reference.");
    const resolved = await Promise.allSettled(ids.map(speciesFor));
    if (request !== state.viewRequest) return;
    const species = new Map();
    let incomplete = false;
    for (const [index, result] of resolved.entries()) {
      const id = ids[index];
      if (result.status === "fulfilled") species.set(id, result.value);
      else {
        if (state.run) throw result.reason;
        console.warn(`Could not load species for Pokémon ${id}:`, result.reason);
        const row = state.rows.find((item) => Number(item.pokemonUrl.match(/\/(\d+)\/?$/)?.[1]) === id);
        species.set(id, { id: `pokemon:${id}`, name: row.pokemon });
        incomplete = true;
      }
    }
    if (state.run) {
      const families = await Promise.all(ids.map(familyFor));
      if (request !== state.viewRequest) return;
      state.families = new Map(ids.map((id, index) => [id, families[index]]));
      if (state.captures.some((capture) => state.families.get(capture.pokemon_id) !== capture.evolution_chain_id)) {
        throw new Error("A recorded Pokémon family has changed. Database reconciliation is required.");
      }
    }
    state.species = species;
    state.speciesWarning = incomplete;
    renderEncounters();
  } catch (error) {
    if (request !== state.viewRequest) return;
    console.error("Could not check Pokémon species or families:", error);
    $("#encounters").innerHTML = `<div class="empty-state">Couldn’t check Pokémon species or families: ${escapeHtml(error.message)} Captures and adjusted rates are unavailable. <button class="retry" type="button">Try again</button>.</div>`;
  }
}

function renderLocations() {
  const query = $("#location-search").value.trim().toLowerCase();
  const locations = sortLocations(
    state.locations.filter((location) => location.label.toLowerCase().includes(query)),
    $("#location-sort").value
  );
  $("#location-count").textContent = locations.length;
  $("#locations").innerHTML = locations.length ? locations.map((location) => `
    <button class="location ${state.selected?.name === location.name ? "selected" : ""}" type="button"
      data-location="${escapeHtml(location.name)}" ${state.selected?.name === location.name ? 'aria-current="true"' : ""}>
      <span class="location-pin" aria-hidden="true">⌖</span>
      <span>${escapeHtml(location.label)}</span><span class="location-arrow" aria-hidden="true">↗</span>
    </button>`).join("") : '<p class="nav-message">No locations found.</p>';
}

function renderEncounters() {
  let rows = state.rows.filter((row) => state.game === "all" || row.games.includes(state.game));
  if (state.run && state.selected && rows.length) rows = applyCaptures(rows, state.captures, state.selected.name, state.families);
  if (rows.length) rows = groupSpeciesEncounters(rows, state.species);
  const uniquePokemon = new Set(rows.map((row) => row.speciesId)).size;
  $("#encounter-count").textContent = `${uniquePokemon} Pokémon`;
  $("#location-description").textContent = rows.length
    ? `${uniquePokemon} Pokémon discovered across ${new Set(rows.map((row) => row.areaId)).size} area${new Set(rows.map((row) => row.areaId)).size === 1 ? "" : "s"}.${state.speciesWarning ? " Some forms could not be grouped; check your connection and select the location again." : ""}`
    : state.run ? "No available encounters for this run and game." : "No recorded wild encounters for this game.";
  if (!rows.length) {
    $("#encounters").innerHTML = state.run
      ? '<div class="empty-state">No available encounters for this run and game.</div>'
      : '<div class="empty-state">No encounters found for this selection. Try another game or location.</div>';
    return;
  }
  const groups = groupEncountersByAverageLevel(rows);
  $("#encounters").innerHTML = groups.map(([method, encounters]) => `
    <div class="method-heading"><span class="method-symbol">✦</span><strong>${escapeHtml(methodLabel(method))}</strong><span>${encounters.length} ENCOUNTER${encounters.length === 1 ? "" : "S"}</span></div>
    <div class="table-scroll"><table>
      <thead><tr><th>POKÉMON</th><th>GAMES</th><th>AREA / CONDITIONS</th><th>LEVEL</th><th>RATE</th>${state.run ? "<th>CAPTURE</th>" : ""}</tr></thead>
      <tbody>${encounters.map((row) => {
        const id = row.variants[0].id;
        const sprite = id ? `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${id}.png` : "";
        const perGame = (format) => {
          const values = row.details.map((detail) => format(detail));
          if (values.every((value) => value === values[0])) return escapeHtml(values[0]);
          return row.details.map((detail, index) => `${detail.game === "black-2" ? "B2" : "W2"}: ${escapeHtml(values[index])}`).join("<br>");
        };
        const capturedSpecies = row.capture && state.species.get(row.capture.pokemon_id)?.id === row.speciesId;
        const options = row.variants.length > 1 ? `<select class="capture-form" data-capture-form aria-label="Choose ${escapeHtml(titleCase(row.pokemon))} form" ${state.busy ? "disabled" : ""}>
          <option value="">Choose form</option>${row.variants.map((variant) => `<option value="${variant.id}">${escapeHtml(titleCase(variant.name))} (${variant.games.map((game) => game === "black-2" ? "B2" : "W2").join(", ")})</option>`).join("")}</select>` : "";
        return `<tr>
          <td><div class="pokemon-cell"><span class="sprite">${sprite ? `<img src="${sprite}" alt="" loading="lazy">` : ""}</span><strong>${escapeHtml(titleCase(row.pokemon))}</strong></div></td>
          <td><div class="games"><span class="game-badge black ${row.games.includes("black-2") ? "" : "unavailable"}" aria-label="Black 2: ${row.games.includes("black-2") ? "available" : "not available"}" title="Black 2: ${row.games.includes("black-2") ? "available" : "not available"}">B2</span><span class="game-badge white ${row.games.includes("white-2") ? "" : "unavailable"}" aria-label="White 2: ${row.games.includes("white-2") ? "available" : "not available"}" title="White 2: ${row.games.includes("white-2") ? "available" : "not available"}">W2</span></div></td>
          <td><span class="area-name">${escapeHtml(row.area)}</span>${row.conditions.length ? `<small class="conditions">${escapeHtml(row.conditions.map(titleCase).join(" · "))}</small>` : ""}</td>
          <td><span class="level">${perGame((detail) => `Lv. ${formatLevels(detail.levels)}`)}</span></td>
          <td><span class="rate">${perGame((detail) => detail.rateLabel)}</span></td>
          ${state.run ? `<td>${row.capture && row.capture.location_name === state.selected.name && capturedSpecies
            ? `<button type="button" class="capture-action" data-remove="${escapeHtml(row.capture.id)}" ${state.busy ? "disabled" : ""}>Remove capture</button>`
            : row.capture ? `Already caught${row.unknown ? " (game order unknown)" : ""}` : row.eligible
              ? `${options}<button type="button" class="capture-action" data-capture="${row.variants.length === 1 ? id : ""}" ${state.busy ? "disabled" : ""}>Record capture</button>`
              : "Location already caught"}</td>` : ""}
        </tr>`;
      }).join("")}</tbody>
    </table></div>`).join("");
}

async function selectLocation(location) {
  state.selected = location;
  const request = ++state.request;
  ++state.viewRequest;
  state.rows = [];
  renderLocations();
  $("#location-title").textContent = location.label;
  $("#location-description").textContent = "Looking up wild encounters…";
  $("#encounter-count").textContent = "";
  $("#encounters").setAttribute("aria-busy", "true");
  $("#encounters").innerHTML = '<div class="empty-state"><span class="loader"></span> Loading encounters…</div>';
  try {
    const areas = await Promise.all(location.areas.map(async (area) => {
      if (!areaCache.has(area.url)) areaCache.set(area.url, getJson(area.url).catch((error) => {
        areaCache.delete(area.url);
        throw error;
      }));
      return areaCache.get(area.url);
    }));
    if (request !== state.request) return;
    state.rows = collectEncounters(areas, location.name);
    await refreshEncounterView();
  } catch (error) {
    if (request !== state.request) return;
    console.error("Could not load encounter data:", error);
    state.rows = [];
    $("#location-description").textContent = "Encounter data could not be loaded.";
    $("#encounters").innerHTML = '<div class="empty-state">Couldn’t load encounters. Check your connection and <button class="retry" type="button">try again</button>.</div>';
  } finally {
    if (request === state.request) $("#encounters").setAttribute("aria-busy", "false");
  }
}

$("#locations").addEventListener("click", (event) => {
  const button = event.target.closest("[data-location]");
  if (!button) return;
  const location = state.locations.find((item) => item.name === button.dataset.location);
  if (location) selectLocation(location);
});
$("#location-search").addEventListener("input", renderLocations);
$("#location-sort").addEventListener("change", renderLocations);
$("#encounters").addEventListener("click", (event) => {
  if (event.target.closest(".retry") && state.selected) selectLocation(state.selected);
  const capture = event.target.closest("[data-capture]");
  const remove = event.target.closest("[data-remove]");
  if (!capture && !remove) return;
  if (state.busy || !state.run) return;
  const pokemonId = capture && Number(capture.closest("td").querySelector("[data-capture-form]")?.value || capture.dataset.capture);
  if (capture && !pokemonId) {
    $("#run-message").textContent = "Choose a Pokémon form first.";
    capture.closest("td").querySelector("[data-capture-form]")?.focus();
    return;
  }
  const run = state.run;
  const location = state.selected.name;
  state.busy = true;
  renderEncounters();
  renderStorage();
  (async () => {
    try {
      if (capture) await api(`/api/runs/${run}/captures`, "POST", { location, pokemonId });
      else await api(`/api/runs/${run}/captures/${remove.dataset.remove}`, "DELETE");
      $("#run-message").textContent = capture ? "Capture recorded." : "Capture removed.";
    } catch (error) {
      $("#run-message").textContent = error.message;
    }
    try {
      const captures = await api(`/api/runs/${run}/captures`);
      if (state.run === run) state.captures = captures;
    } catch (error) {
      if (state.run === run) {
        state.run = "";
        $("#run-select").value = "";
        $("#run-message").textContent = `Could not refresh captures: ${error.message}. Select the run again.`;
      }
    } finally {
      state.busy = false;
      await refreshEncounterView();
    }
  })();
});
$("#player-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (state.busy) return;
  state.busy = true;
  try {
    const player = await api("/api/players", "POST", { name: $("#player-name").value });
    const runs = await api(`/api/players/${player.id}/runs`);
    state.player = player;
    ++state.runRequest;
    state.run = "";
    state.captures = [];
    state.storageSelected = null;
    state.box = 1;
    $("#storage-message").textContent = "";
    $("#run-select").innerHTML = '<option value="">Choose a run</option>' + runs.map((run) =>
      `<option value="${escapeHtml(run.id)}">${escapeHtml(run.name || `Run ${run.id}`)}</option>`).join("");
    $("#run-form").hidden = false;
    $("#run-select-label").hidden = false;
    $("#run-message").textContent = `Player: ${player.name}. Choose or create a run.`;
    try {
      localStorage.setItem(lastPlayerKey, player.name);
    } catch (error) {
      console.warn("Could not remember the player name:", error);
      $("#run-message").textContent += " Could not remember this name on this device.";
    }
    state.busy = false;
    await refreshEncounterView();
  } catch (error) {
    $("#run-message").textContent = error.message;
  } finally { state.busy = false; }
});
$("#run-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (state.busy || !state.player) return;
  state.busy = true;
  try {
    const run = await api(`/api/players/${state.player.id}/runs`, "POST", { name: $("#run-name").value });
    $("#run-select").add(new Option(run.name || `Run ${run.id}`, run.id));
    $("#run-select").value = run.id;
    $("#run-name").value = "";
    state.run = run.id;
    ++state.runRequest;
    state.captures = [];
    state.storageSelected = null;
    state.box = 1;
    $("#storage-message").textContent = "";
    $("#run-message").textContent = "Run created.";
    state.busy = false;
    await refreshEncounterView();
  } catch (error) {
    $("#run-message").textContent = error.message;
  } finally { state.busy = false; }
});
$("#run-select").addEventListener("change", async (event) => {
  const run = event.target.value;
  const request = ++state.runRequest;
  state.run = "";
  state.captures = [];
  state.storageSelected = null;
  state.box = 1;
  $("#storage-message").textContent = "";
  renderStorage();
  ++state.viewRequest;
  if (!run) {
    await refreshEncounterView();
    return;
  }
  $("#encounters").innerHTML = '<div class="empty-state">Loading captures…</div>';
  try {
    const captures = await api(`/api/runs/${run}/captures`);
    if (request !== state.runRequest) return;
    state.run = run;
    state.captures = captures;
    $("#run-message").textContent = "Run loaded.";
    await refreshEncounterView();
  } catch (error) {
    if (request !== state.runRequest) return;
    event.target.value = "";
    $("#run-message").textContent = `Could not load run: ${error.message}`;
    await refreshEncounterView();
  }
});
$("#box-previous").addEventListener("click", () => { if (state.box > 1) { state.box--; renderStorage(); } });
$("#box-next").addEventListener("click", () => { if (state.box < 2147483647) { state.box++; renderStorage(); } });
$("#storage-cancel").addEventListener("click", () => { state.storageSelected = null; renderStorage(); });
$("#storage-faint").addEventListener("click", () => {
  if (state.storageSelected) changePlacement(state.storageSelected, { action: "faint" });
});
$("#storage").addEventListener("click", (event) => {
  const restore = event.target.closest("[data-restore]");
  if (restore) return void changePlacement(restore.dataset.restore, { action: "restore" });
  const slot = event.target.closest("[data-storage-slot]");
  if (slot) activateStorageSlot(slot);
});
$("#storage").addEventListener("dragstart", (event) => {
  const slot = event.target.closest("[data-storage-id]");
  if (!slot || state.busy) return event.preventDefault();
  state.dragging = true;
  state.storageSelected = slot.dataset.storageId;
  event.dataTransfer.setData("text/plain", slot.dataset.storageId);
  event.dataTransfer.effectAllowed = "move";
});
$("#storage").addEventListener("dragover", (event) => {
  if (state.storageSelected && event.target.closest("[data-storage-slot]")) event.preventDefault();
});
$("#storage").addEventListener("drop", (event) => {
  const slot = event.target.closest("[data-storage-slot]");
  if (!slot || !state.storageSelected) return;
  event.preventDefault();
  state.dragging = false;
  activateStorageSlot(slot);
});
$("#storage").addEventListener("dragend", () => { state.dragging = false; renderStorage(); });
document.querySelectorAll(".filter").forEach((button) => button.addEventListener("click", () => {
  state.game = button.dataset.game;
  document.querySelectorAll(".filter").forEach((item) => {
    const active = item === button;
    item.classList.toggle("active", active);
    item.setAttribute("aria-pressed", String(active));
  });
  if ($("#encounters").getAttribute("aria-busy") !== "true" && state.rows.length) refreshEncounterView();
}));
document.addEventListener("keydown", (event) => {
  if (event.key === "/" && !["INPUT", "TEXTAREA"].includes(document.activeElement.tagName)) {
    event.preventDefault();
    $("#location-search").focus();
  }
});

if ("serviceWorker" in navigator) {
  let controlled = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (controlled) window.location.reload();
    else controlled = true;
  });
}

const serviceWorkerReady = "serviceWorker" in navigator
  ? navigator.serviceWorker.register("./service-worker.js").then(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise((resolve) => {
        navigator.serviceWorker.addEventListener("controllerchange", resolve, { once: true });
        setTimeout(resolve, 2000);
      });
    }
  }).catch((error) => console.error("Service worker registration failed:", error))
  : Promise.resolve();

try {
  state.locations = await getJson("./locations.json");
  renderLocations();
  const initial = state.locations.find((location) => location.name === "unova-route-1") ?? state.locations[0];
  await serviceWorkerReady;
  if (initial && !state.selected) selectLocation(initial);
  else $("#locations").innerHTML = '<p class="nav-message">No indexed locations are available.</p>';
} catch (error) {
  console.error("Could not load the location index:", error);
  $("#locations").innerHTML = '<p class="nav-message">Couldn’t load locations. Please reload the app.</p>';
}
