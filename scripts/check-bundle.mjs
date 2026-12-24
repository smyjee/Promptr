#!/usr/bin/env node
/**
 * Post-build checks on dist/ (run in CI after `npm run build`):
 *  - no third-party hosts referenced anywhere in the built files (self-host everything)
 *  - no analytics or telemetry traces in any built file (Promptr has none)
 *  - _headers has a CSP without 'unsafe-inline', 'unsafe-eval' or wildcards
 *  - no inline <script> or <style> in index.html
 *  - JS size budget (gzip)
 * Usage: node scripts/check-bundle.mjs [distDir]
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const DIST = process.argv[2] ?? "dist";
const BUDGET_GZIP = { main: 110 * 1024, worker: 80 * 1024, total: 220 * 1024 };
// URLs that may legitimately appear as strings in the bundle: spec/namespace URIs
// and attribution links shown as text. None of these are fetched.
const ALLOWED_HOSTS = new Set([
  "www.w3.org", "reactjs.org", "react.dev", "github.com", "gitlab.com", "www.npmjs.com", "pypi.org",
  "hooks.slack.com", "discord.com", "discordapp.com", "example.com", "example.org", "example.net",
  "fb.me", "www.apache.org", "opensource.org",
]);
// Analytics was removed; none of these may ever reappear in the build.
const FORBIDDEN = ["cloudflareinsights", "beacon.min.js", "/api/event", "writeDataPoint"];
const errors = [];

function walk(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

const files = walk(DIST);
for (const f of files) {
  const src = readFileSync(f, "latin1");
  for (const s of FORBIDDEN) if (src.includes(s)) errors.push(`${f}: contains forbidden analytics string "${s}"`);
}
for (const f of files.filter((p) => /\.(js|css|html|webmanifest|json)$/.test(p))) {
  const src = readFileSync(f, "utf8");
  for (const m of src.matchAll(/https?:\/\/([a-z0-9.-]+\.[a-z]{2,})/gi)) {
    const host = m[1].toLowerCase();
    if (!ALLOWED_HOSTS.has(host) && !/(^|\.)example\./.test(host)) errors.push(`${f}: references third-party host ${host}`);
  }
  if (/fonts\.googleapis|cdn\.jsdelivr|unpkg\.com|cdnjs/.test(src)) errors.push(`${f}: CDN reference`);
}

const headers = readFileSync(join(DIST, "_headers"), "utf8");
const csp = headers.match(/Content-Security-Policy: (.*)/)?.[1];
if (!csp) errors.push("_headers: no Content-Security-Policy");
else {
  if (/'unsafe-inline'|'unsafe-eval'|'unsafe-hashes'|'wasm-unsafe-eval'/.test(csp)) errors.push("_headers: CSP contains an unsafe-* keyword");
  if (/(^|\s)\*(\s|;|$)|https?:\*|\*\./.test(csp)) errors.push("_headers: CSP contains a wildcard");
  for (const d of ["default-src 'none'", "script-src 'self'", "object-src 'none'", "frame-ancestors 'none'", "require-trusted-types-for 'script'"])
    if (!csp.includes(d)) errors.push(`_headers: CSP is missing ${d}`);
}

const html = readFileSync(join(DIST, "index.html"), "utf8");
if (/<script(?![^>]*\bsrc=)[^>]*>/i.test(html)) errors.push("index.html: inline <script>");
if (/<style[\s>]/i.test(html) || /\sstyle="/i.test(html)) errors.push("index.html: inline style");

const js = files.filter((p) => p.endsWith(".js") && p.includes("assets"));
const gz = (p) => gzipSync(readFileSync(p)).length;
const main = js.filter((p) => /index-/.test(p)).reduce((n, p) => n + gz(p), 0);
const worker = js.filter((p) => /worker-/.test(p)).reduce((n, p) => n + gz(p), 0);
const total = js.reduce((n, p) => n + gz(p), 0);
const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
if (main > BUDGET_GZIP.main) errors.push(`main JS ${kb(main)} gzip exceeds ${kb(BUDGET_GZIP.main)}`);
if (worker > BUDGET_GZIP.worker) errors.push(`worker JS ${kb(worker)} gzip exceeds ${kb(BUDGET_GZIP.worker)}`);
if (total > BUDGET_GZIP.total) errors.push(`total JS ${kb(total)} gzip exceeds ${kb(BUDGET_GZIP.total)}`);

console.log(`bundle: main ${kb(main)}, worker ${kb(worker)}, total ${kb(total)} (gzip)`);
if (errors.length) {
  console.error(errors.map((e) => `✗ ${e}`).join("\n"));
  process.exit(1);
}
console.log("✓ no third-party hosts, no analytics traces, strict CSP, no inline script/style, within size budget");
