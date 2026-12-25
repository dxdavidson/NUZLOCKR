import { collectEncounters, formatLevels, methodLabel, titleCase } from "./encounters.js";
import { sortLocations } from "./locations.js";

const $ = (selector) => document.querySelector(selector);
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]
);
const state = { locations: [], selected: null, game: "all", rows: [], request: 0 };
const areaCache = new Map();

async function getJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Request failed (${response.status})`);
  return response.json();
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
  const rows = state.rows.filter((row) => state.game === "all" || row.games.includes(state.game));
  const uniquePokemon = new Set(rows.map((row) => row.pokemon)).size;
  $("#encounter-count").textContent = `${uniquePokemon} Pokémon`;
  $("#location-description").textContent = rows.length
    ? `${uniquePokemon} Pokémon discovered across ${new Set(rows.map((row) => row.areaId)).size} area${new Set(rows.map((row) => row.areaId)).size === 1 ? "" : "s"}.`
    : "No recorded wild encounters for this game.";
  if (!rows.length) {
    $("#encounters").innerHTML = '<div class="empty-state">No encounters found for this selection. Try another game or location.</div>';
    return;
  }
  const groups = new Map();
  for (const row of rows) {
    if (!groups.has(row.method)) groups.set(row.method, []);
    groups.get(row.method).push(row);
  }
  $("#encounters").innerHTML = [...groups].map(([method, encounters]) => `
    <div class="method-heading"><span class="method-symbol">✦</span><strong>${escapeHtml(methodLabel(method))}</strong><span>${encounters.length} ENCOUNTER${encounters.length === 1 ? "" : "S"}</span></div>
    <div class="table-scroll"><table>
      <thead><tr><th>POKÉMON</th><th>GAMES</th><th>AREA / CONDITIONS</th><th>LEVEL</th><th>RATE</th></tr></thead>
      <tbody>${encounters.map((row) => {
        const id = row.pokemonUrl.match(/\/(\d+)\/?$/)?.[1];
        const sprite = id ? `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${id}.png` : "";
        const level = formatLevels(row.levels);
        return `<tr>
          <td><div class="pokemon-cell"><span class="sprite">${sprite ? `<img src="${sprite}" alt="" loading="lazy">` : ""}</span><strong>${escapeHtml(titleCase(row.pokemon))}</strong></div></td>
          <td><div class="games"><span class="game-badge black ${row.games.includes("black-2") ? "" : "unavailable"}" aria-label="Black 2: ${row.games.includes("black-2") ? "available" : "not available"}" title="Black 2: ${row.games.includes("black-2") ? "available" : "not available"}">B2</span><span class="game-badge white ${row.games.includes("white-2") ? "" : "unavailable"}" aria-label="White 2: ${row.games.includes("white-2") ? "available" : "not available"}" title="White 2: ${row.games.includes("white-2") ? "available" : "not available"}">W2</span></div></td>
          <td><span class="area-name">${escapeHtml(row.area)}</span>${row.conditions.length ? `<small class="conditions">${escapeHtml(row.conditions.map(titleCase).join(" · "))}</small>` : ""}</td>
          <td><span class="level">Lv. ${escapeHtml(level)}</span></td>
          <td><span class="rate">${escapeHtml(row.chance)}%</span></td>
        </tr>`;
      }).join("")}</tbody>
    </table></div>`).join("");
}

async function selectLocation(location) {
  state.selected = location;
  const request = ++state.request;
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
    renderEncounters();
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
});
document.querySelectorAll(".filter").forEach((button) => button.addEventListener("click", () => {
  state.game = button.dataset.game;
  document.querySelectorAll(".filter").forEach((item) => {
    const active = item === button;
    item.classList.toggle("active", active);
    item.setAttribute("aria-pressed", String(active));
  });
  if ($("#encounters").getAttribute("aria-busy") !== "true" && state.rows.length) renderEncounters();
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
