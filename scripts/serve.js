import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { handleApi } from "./api.js";

const root = fileURLToPath(new URL("../", import.meta.url));
const pool = process.env.DATABASE_URL ? new pg.Pool({ connectionString: process.env.DATABASE_URL }) : null;
if (pool) pool.on("error", (error) => console.error("Idle database connection failed:", error));
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png"
};
const publicFiles = new Set([
  "/index.html", "/styles.css", "/locations.json", "/manifest.webmanifest", "/service-worker.js",
  "/src/app.js", "/src/encounters.js", "/src/locations.js", "/src/runs.js",
  "/icons/icon.svg", "/icons/icon-192.png", "/icons/icon-512.png"
]);
const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url, "http://localhost");
    if (url.pathname.startsWith("/api/")) {
      await handleApi(request, response, pool);
      return;
    }
    if (request.method !== "GET" && request.method !== "HEAD") {
      response.writeHead(405, { Allow: "GET, HEAD" }).end("Method not allowed");
      return;
    }
    const pathname = url.pathname === "/" ? "/index.html" : url.pathname;
    if (!publicFiles.has(pathname)) {
      response.writeHead(404).end("Not found");
      return;
    }
    const path = resolve(root, `.${pathname}`);
    const content = await readFile(path);
    response.writeHead(200, { "Content-Type": types[extname(path)] ?? "application/octet-stream" });
    response.end(content);
  } catch (error) {
    console.error("Could not serve request:", error);
    response.writeHead(500).end("Server error");
  }
});
const port = Number(process.env.PORT || 4173);
server.listen(port, "0.0.0.0", () => console.log(`NUZLOCKR: http://localhost:${server.address().port}`));
