import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { request } from "node:http";
import { fileURLToPath } from "node:url";

function getResponse(port, path, method = "GET") {
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path, method }, (response) => {
      let body = "";
      response.setEncoding("utf8");
      response.on("data", (chunk) => { body += chunk; });
      response.on("end", () => resolve({ status: response.statusCode, headers: response.headers, body }));
    });
    req.on("error", reject);
    req.end();
  });
}

test("serves only public app files on the configured port", async () => {
  const server = spawn(process.execPath, ["scripts/serve.js"], {
    cwd: fileURLToPath(new URL("../", import.meta.url)),
    env: { ...process.env, PORT: "0", DATABASE_URL: "" },
    stdio: ["ignore", "pipe", "pipe"]
  });
  try {
    const [output] = await Promise.race([
      once(server.stdout, "data"),
      once(server, "exit").then(([code]) => { throw new Error(`Server exited before starting: ${code}`); })
    ]);
    const match = output.toString().match(/http:\/\/localhost:(\d+)/);
    assert.ok(match, `Missing server address: ${output}`);
    const port = Number(match[1]);
    assert.ok(port > 0);

    for (const path of [
      "/", "/index.html", "/styles.css", "/locations.json", "/manifest.webmanifest",
      "/service-worker.js", "/src/app.js", "/src/encounters.js", "/src/locations.js", "/src/runs.js",
      "/icons/icon.svg", "/icons/icon-192.png", "/icons/icon-512.png"
    ]) {
      assert.equal((await getResponse(port, path)).status, 200, path);
    }
    for (const path of [
      "/.git/config", "/.env", "/package.json", "/scripts/serve.js", "/test/serve.test.js",
      "/%2egit%2fconfig", "/%2e%2e%2fpackage.json", "/src%2fapp.js"
    ]) {
      assert.equal((await getResponse(port, path)).status, 404, path);
    }
    const head = await getResponse(port, "/", "HEAD");
    assert.equal(head.status, 200);
    assert.equal(head.body, "");
    const post = await getResponse(port, "/", "POST");
    assert.equal(post.status, 405);
    assert.equal(post.headers.allow, "GET, HEAD");
    const api = await getResponse(port, "/api/runs/1/captures");
    assert.equal(api.status, 503);
    assert.equal(api.headers["cache-control"], "no-store");
  } finally {
    if (server.exitCode === null && server.signalCode === null) {
      const exited = once(server, "exit");
      server.kill();
      await exited;
    }
  }
});
