const SHELL_CACHE = "unova-shell-v12";
const DATA_CACHE = "unova-data-v1";
const SHELL = [
  "./", "./index.html", "./styles.css", "./src/app.js", "./src/encounters.js", "./src/locations.js", "./src/runs.js",
  "./locations.json", "./manifest.webmanifest", "./icons/icon.svg",
  "./icons/icon-192.png", "./icons/icon-512.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    await cache.addAll(SHELL.map((url) => new Request(url, { cache: "reload" })));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith("unova-") && ![SHELL_CACHE, DATA_CACHE].includes(key))
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin === self.location.origin && url.pathname.startsWith("/api/")) return;
  const isApi = url.origin === "https://pokeapi.co" &&
    (url.pathname.startsWith("/api/v2/location-area/") || /^\/api\/v2\/pokemon\/[1-9]\d*\/?$/.test(url.pathname));
  const isSprite = url.origin === "https://raw.githubusercontent.com" && url.pathname.startsWith("/PokeAPI/sprites/");
  if (isApi || isSprite) {
    event.respondWith((async () => {
      const cache = await caches.open(DATA_CACHE);
      if (isSprite) {
        const cached = await cache.match(event.request);
        if (cached) return cached;
      }
      try {
        const response = await fetch(event.request);
        if (response.ok) await cache.put(event.request, response.clone());
        return response;
      } catch (error) {
        const cached = await cache.match(event.request);
        if (cached) return cached;
        throw error;
      }
    })());
  } else if (url.origin === self.location.origin && url.href.startsWith(self.registration.scope)) {
    event.respondWith(caches.match(event.request).then((cached) => cached || fetch(event.request)));
  }
});
