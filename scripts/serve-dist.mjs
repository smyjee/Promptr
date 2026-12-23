#!/usr/bin/env node
/**
 * Production preview for tests: serves dist/ and applies dist/_headers the way
 * Cloudflare's static asset server does (for the rule shapes we use: exact
 * paths and trailing "/*" splats). /api/event answers 204 with no body,
 * like the Worker without an Analytics Engine binding.
 *
 *   node scripts/serve-dist.mjs [port]        (DIST_DIR=other-dir to serve another build)
 *
 * For the real Workers runtime use `npm run preview:cf` (wrangler dev).
 */
import { createServer } from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import { extname, join, normalize, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..", process.env.DIST_DIR ?? "dist");
const PORT = Number(process.argv[2] ?? process.env.PORT ?? 4173);

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".webmanifest": "application/manifest+json",
  ".json": "application/json",
  ".txt": "text/plain; charset=utf-8",
};

function parseHeaders() {
  const rules = [];
  let current = null;
  for (const raw of readFileSync(join(ROOT, "_headers"), "utf8").split("\n")) {
    if (!raw.trim() || raw.trim().startsWith("#")) continue;
    if (!raw.startsWith(" ")) {
      current = { pattern: raw.trim(), headers: [] };
      rules.push(current);
    } else if (current) {
      const i = raw.indexOf(":");
      current.headers.push([raw.slice(0, i).trim(), raw.slice(i + 1).trim()]);
    }
  }
  return rules;
}

const matches = (pattern, path) => (pattern.endsWith("/*") ? path.startsWith(pattern.slice(0, -1)) : pattern === path);

const server = createServer((req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  if (url.pathname === "/api/event") {
    res.writeHead(req.method === "POST" ? 204 : 405, { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
    req.resume();
    return res.end();
  }
  let rel = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, "");
  let file = join(ROOT, rel);
  if (!file.startsWith(ROOT) || rel.includes("_headers")) {
    res.writeHead(404);
    return res.end();
  }
  if (!existsSync(file) || statSync(file).isDirectory()) {
    file = join(ROOT, "index.html"); // SPA fallback, as not_found_handling does
    rel = "/index.html";
  }
  const headers = { "Content-Type": TYPES[extname(file)] ?? "application/octet-stream" };
  for (const rule of parseHeaders()) {
    if (matches(rule.pattern, url.pathname) || (url.pathname === "/" && rule.pattern === "/")) {
      for (const [k, v] of rule.headers) headers[k] = v;
    }
  }
  res.writeHead(200, headers);
  res.end(readFileSync(file));
});

server.listen(PORT, () => console.log(`Serving dist/ with _headers on http://localhost:${PORT}`));
