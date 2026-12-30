#!/usr/bin/env node
/* Tiny zero-dependency local static server for GNDEC Pulse (local use only). */
import http from "node:http";
import { createReadStream, statSync } from "node:fs";
import { extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = fileURLToPath(new URL(".", import.meta.url));
const ROOT = resolve(__dirname, "..", "public");
const PORT = Number(process.env.PORT || process.argv[2] || 4173);
const HOST = process.env.HOST || "127.0.0.1";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".pdf": "application/pdf",
  ".woff2": "font/woff2"
};

function send(res, status, body, headers = {}) {
  res.writeHead(status, { "Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff", ...headers });
  res.end(body);
}

const server = http.createServer((req, res) => {
  try {
    if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, "Method not allowed", { Allow: "GET, HEAD" });
    const urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
    if (urlPath.includes("\0")) return send(res, 400, "Bad request");
    let rel = normalize(urlPath).replace(/^([/\\])+/, "");
    if (rel === "" || rel === ".") rel = "index.html";
    let file = resolve(join(ROOT, rel));
    if (file !== ROOT && !file.startsWith(ROOT + sep)) return send(res, 403, "Forbidden");
    let st;
    try { st = statSync(file); } catch { st = null; }
    if (st && st.isDirectory()) { file = join(file, "index.html"); try { st = statSync(file); } catch { st = null; } }
    if (!st || !st.isFile()) {
      // SPA fallback only for extension-less routes
      if (extname(rel) === "") {
        file = join(ROOT, "index.html");
        try { st = statSync(file); } catch { st = null; }
      }
      if (!st || !st.isFile()) return send(res, 404, "Not found", { "Content-Type": "text/plain; charset=utf-8" });
    }
    const type = MIME[extname(file).toLowerCase()] || "application/octet-stream";
    res.writeHead(200, { "Content-Type": type, "Content-Length": st.size, "Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff" });
    if (req.method === "HEAD") return res.end();
    createReadStream(file).pipe(res);
  } catch (err) {
    send(res, 500, `Server error: ${err?.message || err}`, { "Content-Type": "text/plain; charset=utf-8" });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`\n  GNDEC Pulse is running at  http://${HOST}:${PORT}/\n  Local preview only — press Ctrl+C to stop.\n`);
});
server.on("error", (err) => {
  if (err && err.code === "EADDRINUSE") console.error(`Port ${PORT} is already in use. Try: PORT=${PORT + 1} npm start`);
  else console.error(err);
  process.exitCode = 1;
});
