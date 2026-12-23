#!/usr/bin/env node
/**
 * Owner-only analytics report. Runs on your machine; never built, bundled or
 * deployed, and the site has no way to read analytics.
 *
 *   npm run analytics:report -- --days 7          # print tables
 *   npm run analytics:report -- --days 30 --csv   # also write reports/*.csv
 *   npm run analytics:report -- --html            # also write reports/report-<days>d.html
 *
 * Needs CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN in the environment or a
 * git-ignored .env.local. The token needs only "Account Analytics: Read".
 * Counts use SUM(_sample_interval) because Analytics Engine samples.
 *
 * Data point layout (worker/event.ts): blob1 event, blob2 style,
 * blob3 secret bucket, blob4 pii bucket, blob5 custom bucket.
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";

const DATASET = "promptr_events"; // keep in sync with src/analytics/schema.ts and wrangler.jsonc
const ROOT = resolve(import.meta.dirname, "..");
const OUT_DIR = resolve(ROOT, "reports");

const { values: args } = parseArgs({
  options: {
    days: { type: "string", default: "7" },
    csv: { type: "boolean", default: false },
    html: { type: "boolean", default: false },
    help: { type: "boolean", short: "h", default: false },
  },
});
if (args.help) {
  console.log("Usage: npm run analytics:report -- [--days N (1-90, default 7)] [--csv] [--html]");
  process.exit(0);
}
const days = Number(args.days);
if (!Number.isInteger(days) || days < 1 || days > 90) {
  console.error("--days must be a whole number from 1 to 90.");
  process.exit(2);
}

const envFile = resolve(ROOT, ".env.local");
if (existsSync(envFile)) process.loadEnvFile(envFile);
const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
const token = process.env.CLOUDFLARE_API_TOKEN;
if (!accountId || !token) {
  console.error('Set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN (shell or git-ignored .env.local). The token needs only "Account Analytics: Read".');
  process.exit(2);
}
if (!/^[0-9a-f]{32}$/i.test(accountId)) {
  console.error("CLOUDFLARE_ACCOUNT_ID should be the 32-character hex account id.");
  process.exit(2);
}

const since = `timestamp > NOW() - INTERVAL '${days}' DAY`; // days is a validated integer
const scans = `${since} AND blob1 = 'scan_run'`;
const QUERIES = {
  "Events per day": `SELECT formatDateTime(toStartOfInterval(timestamp, INTERVAL '1' DAY), '%Y-%m-%d') AS day, SUM(_sample_interval) AS events FROM ${DATASET} WHERE ${since} GROUP BY day ORDER BY day`,
  "Events by type": `SELECT blob1 AS event, SUM(_sample_interval) AS events FROM ${DATASET} WHERE ${since} GROUP BY event ORDER BY events DESC`,
  "Redaction style (scans)": `SELECT blob2 AS style, SUM(_sample_interval) AS scans FROM ${DATASET} WHERE ${scans} GROUP BY style ORDER BY scans DESC`,
  "Secrets per scan (bucket)": `SELECT blob3 AS secrets, SUM(_sample_interval) AS scans FROM ${DATASET} WHERE ${scans} GROUP BY secrets ORDER BY secrets`,
  "PII per scan (bucket)": `SELECT blob4 AS pii, SUM(_sample_interval) AS scans FROM ${DATASET} WHERE ${scans} GROUP BY pii ORDER BY pii`,
  "Custom terms per scan (bucket)": `SELECT blob5 AS custom, SUM(_sample_interval) AS scans FROM ${DATASET} WHERE ${scans} GROUP BY custom ORDER BY custom`,
  "Copy / restore by style": `SELECT blob1 AS event, blob2 AS style, SUM(_sample_interval) AS events FROM ${DATASET} WHERE ${since} AND blob1 IN ('copy_safe_output','restore_used') GROUP BY event, style ORDER BY event, events DESC`,
};

async function query(sql) {
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/analytics_engine/sql`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "text/plain" },
    body: `${sql} FORMAT JSON`,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`SQL API ${res.status}: ${text.slice(0, 300)}`);
  return JSON.parse(text).data ?? [];
}

const toCsv = (rows) => {
  if (rows.length === 0) return "";
  const cols = Object.keys(rows[0]);
  const cell = (v) => `"${String(v ?? "").replaceAll('"', '""')}"`;
  return [cols.join(","), ...rows.map((r) => cols.map((c) => cell(r[c])).join(","))].join("\n") + "\n";
};
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const toHtmlTable = (title, rows) => {
  if (rows.length === 0) return `<h2>${esc(title)}</h2><p>No data.</p>`;
  const cols = Object.keys(rows[0]);
  return `<h2>${esc(title)}</h2><table><thead><tr>${cols.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>${rows
    .map((r) => `<tr>${cols.map((c) => `<td>${esc(r[c])}</td>`).join("")}</tr>`)
    .join("")}</tbody></table>`;
};
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const results = {};
for (const [title, sql] of Object.entries(QUERIES)) {
  try {
    results[title] = await query(sql);
  } catch (err) {
    console.error(`${title}: ${err.message}`);
    process.exitCode = 1;
    results[title] = [];
  }
}

// Derived product metrics (see docs/PRD.md "Success metrics").
const byType = Object.fromEntries((results["Events by type"] ?? []).map((r) => [r.event, Number(r.events)]));
const scansN = byType.scan_run ?? 0;
const pct = (n) => (scansN ? `${((100 * n) / scansN).toFixed(1)}%` : "n/a");
const withAny = (results["Secrets per scan (bucket)"] ?? []).filter((r) => r.secrets !== "0").reduce((n, r) => n + Number(r.scans), 0);

console.log(`Promptr analytics, last ${days} day(s) (dataset ${DATASET})\n`);
console.log(`Scans: ${scansN} | copy-through: ${pct(byType.copy_safe_output ?? 0)} | restore usage: ${pct(byType.restore_used ?? 0)} | scans with ≥1 secret: ${pct(withAny)}\n`);
for (const [title, rows] of Object.entries(results)) {
  console.log(`== ${title}`);
  if (rows.length === 0) console.log("(no data)");
  else console.table(rows);
  console.log();
}

if (args.csv || args.html) {
  mkdirSync(OUT_DIR, { recursive: true });
  if (args.csv) for (const [title, rows] of Object.entries(results)) writeFileSync(resolve(OUT_DIR, `${slug(title)}-${days}d.csv`), toCsv(rows));
  if (args.html) {
    const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex"><title>Promptr analytics (${days}d)</title>
<style>body{font:14px system-ui,sans-serif;margin:2rem;max-width:60rem}table{border-collapse:collapse;margin-bottom:1.5rem}th,td{border:1px solid #ccc;padding:.25rem .6rem;text-align:left}th{background:#eef5fa}</style>
</head><body><h1>Promptr analytics, last ${days} day(s)</h1><p>Generated ${esc(new Date().toISOString())}. Counts use SUM(_sample_interval).</p>
${Object.entries(results).map(([t, r]) => toHtmlTable(t, r)).join("\n")}</body></html>\n`;
    writeFileSync(resolve(OUT_DIR, `report-${days}d.html`), html);
  }
  console.log(`Wrote report files to ${OUT_DIR} (git-ignored, never deployed).`);
}
