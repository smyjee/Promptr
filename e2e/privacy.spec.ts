/**
 * The privacy test: paste content with unique markers, use every feature,
 * capture ALL network requests (page, worker, service worker), storage,
 * cookies, IndexedDB and Cache Storage, and assert no marker, finding value or
 * mapping appears anywhere. Promptr has no analytics or telemetry, so the
 * only requests allowed are same-origin GETs for the app's own static files:
 * no POSTs, no /api/*, no query strings, no Cloudflare Insights, no beacons.
 */
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { expect, test, type BrowserContext, type Page, type Request } from "@playwright/test";
import { instrument, scan } from "./helpers";
import { expand } from "../test/eval/corpus";

const MARKERS = {
  email: "zq-mark-5531@privacy-probe.example.org",
  secret: "PRB-unique-Pa55-77qx",
  term: "Quetzalcoatl-Probe",
  allow: "allow-probe-9911@acme-probe.io",
  reply: "REPLY-MARKER-31337",
};

function corpusText(): string {
  const dir = "test/eval/corpus";
  return readdirSync(dir)
    .filter((f) => f.endsWith(".txt"))
    .map((f) => expand(readFileSync(`${dir}/${f}`, "utf8")).replace(/\[\[[a-z0-9-]+\|([\s\S]*?)\]\]/g, "$1").replace(/^#!.*\n/, ""))
    .join("\n\n");
}

interface Captured {
  method: string;
  url: string;
  resourceType: string;
  postData: string | null;
  headers: Record<string, string>;
}

function capture(context: BrowserContext): Captured[] {
  const out: Captured[] = [];
  const add = (r: Request) =>
    out.push({ method: r.method(), url: r.url(), resourceType: r.resourceType(), postData: r.postData(), headers: r.headers() });
  context.on("request", add); // includes dedicated workers and service workers
  return out;
}

async function dumpStorage(page: Page, context: BrowserContext) {
  const pageState = await page.evaluate(async () => {
    const ls = Object.fromEntries(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)]));
    const ss = Object.fromEntries(Object.keys(sessionStorage).map((k) => [k, sessionStorage.getItem(k)]));
    const idb = (await indexedDB.databases?.())?.map((d) => d.name) ?? [];
    const cacheEntries: { cache: string; url: string; body: string }[] = [];
    for (const name of await caches.keys()) {
      const c = await caches.open(name);
      for (const req of await c.keys()) {
        const res = await c.match(req);
        cacheEntries.push({ cache: name, url: req.url, body: res ? (await res.text()).slice(0, 200_000) : "" });
      }
    }
    return { ls, ss, idb, cacheEntries, cookie: document.cookie };
  });
  return { ...pageState, cookies: await context.cookies() };
}

const BASE = "http://localhost:4173";
/** Every path the app may request: its HTML, service worker, hashed assets, icons and manifest. */
const STATIC_PATH = /^\/(?:$|index\.html$|sw\.js$|assets\/[\w.-]+$|favicon\.svg$|icon-\d+\.png$|manifest\.webmanifest$)/;

test("no content leaves the page, and nothing but static files is requested", async ({ browser }) => {
  test.setTimeout(120_000);
  const context = await browser.newContext({ baseURL: BASE });
  const requests = capture(context);
  const page = await context.newPage();
  const probe = await instrument(page);
  await page.goto("/");
  // Let the service worker install and precache static files before we start.
  await page.evaluate(async () => {
    const reg = await navigator.serviceWorker?.ready;
    return Boolean(reg);
  });

  const input = [
    `Contact ${MARKERS.email} and ${MARKERS.allow}.`,
    `password=${MARKERS.secret}`,
    `Project ${MARKERS.term} is confidential.`,
    corpusText(),
  ].join("\n");

  // Settings: custom term, allowlist, every detector incl. experimental, low confidence.
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByLabel(/Custom sensitive terms/).fill(MARKERS.term);
  await page.getByLabel(/Never flag these values/).fill(MARKERS.allow);
  await page.getByLabel(/Experimental: names/).check();
  await page.getByLabel(/Show low-confidence findings/).check();
  await page.getByLabel(/Default phone region/).selectOption("GB");
  await page.getByRole("button", { name: "Done" }).click();

  await scan(page, input);
  for (const style of ["Mask", "Use dummy values", "Redact with typed placeholders"]) {
    await page.getByRole("radio", { name: style }).check();
  }
  await page.getByRole("button", { name: "Redact all high confidence" }).click();
  await page.getByRole("button", { name: /Review medium\/low/ }).click();
  await page.getByRole("button", { name: "Show all findings" }).click();
  await page.getByRole("button", { name: /Copy refined prompt/ }).click();
  const output = await page.getByLabel(/^Refined Prompt/).inputValue();
  expect(output).not.toContain(MARKERS.email);
  expect(output).not.toContain(MARKERS.secret);
  expect(output).not.toContain(MARKERS.term);
  expect(output).toContain(MARKERS.allow); // allowlisted: kept by design

  const placeholders = output.match(/\[[A-Z_]+_\d+\]/g) ?? [];
  await page.getByLabel("AI reply").fill(`${MARKERS.reply} ${placeholders.join(" ")}`);
  await page.getByRole("button", { name: "Restore values" }).click();
  await expect(page.getByLabel(/Restored reply/)).toHaveValue(new RegExp(MARKERS.email.replace(/[.]/g, "\\.")));
  await page.getByRole("button", { name: /Copy restored reply/ }).click();
  await page.getByRole("button", { name: /Switch to (dark|light) theme/ }).click();
  await page.getByRole("button", { name: "Try an example" }).click();
  await expect(page.locator(".summary").first()).toContainText("Found");
  await page.getByText("How it works").click();
  await page.getByRole("button", { name: "Clear all" }).click();
  await expect(page.getByLabel("Paste your prompt here")).toHaveValue("");
  await page.waitForTimeout(1000); // give any late request (there should be none) time to appear

  const storage = await dumpStorage(page, context);
  const beacons = await probe.beacons();
  // Unique values that exist only in what we pasted (the built-in example's values ship in the static bundle,
  // so they'd match the cached JS and aren't useful here).
  const findingValues = [MARKERS.email, MARKERS.secret, MARKERS.term, MARKERS.reply, MARKERS.allow, "Gx7-kd93-Lmq2", "m.okafor@brightlane-logistics.com", "Tf-Var-Secret-881"];
  const haystacks = [
    ...requests.map((r) => `${r.method} ${r.url}\n${r.postData ?? ""}\n${JSON.stringify(r.headers)}`),
    ...beacons.map((b) => `${b.url}\n${b.body}`),
    JSON.stringify(storage.ls),
    JSON.stringify(storage.ss),
    JSON.stringify(storage.idb),
    storage.cookie,
    JSON.stringify(storage.cookies),
    ...storage.cacheEntries.map((c) => `${c.url}\n${c.body}`),
  ];
  for (const v of findingValues) for (const h of haystacks) expect(h.includes(v), `"${v}" leaked`).toBe(false);
  // Mapping tokens: never in any request or storage (cached static files are checked byte-for-byte below).
  const nonCache = haystacks.slice(0, haystacks.length - storage.cacheEntries.length);
  for (const p of placeholders.slice(0, 50)) for (const h of nonCache) expect(h.includes(p), `mapping token ${p} leaked`).toBe(false);
  // Cache Storage holds only unmodified static files.
  for (const c of storage.cacheEntries) {
    const served = await (await context.request.get(c.url)).text();
    expect(c.body, `cached ${c.url} differs from the static file`).toBe(served.slice(0, 200_000));
  }

  // Only same-origin static GETs: no other origin (Cloudflare Insights included), no POST/PUT/etc.,
  // no /api/*, no query strings, nothing outside the static file list, and no sendBeacon calls.
  const origin = new URL(BASE).origin;
  expect(requests.length).toBeGreaterThan(0);
  expect(requests.filter((r) => /cloudflareinsights|beacon\.min\.js/i.test(r.url))).toEqual([]);
  expect(requests.filter((r) => new URL(r.url).origin !== origin)).toEqual([]);
  expect(requests.filter((r) => r.method !== "GET")).toEqual([]);
  expect(requests.filter((r) => new URL(r.url).pathname.startsWith("/api/"))).toEqual([]);
  expect(requests.filter((r) => new URL(r.url).search !== "")).toEqual([]);
  expect(requests.filter((r) => r.postData !== null)).toEqual([]);
  expect(requests.map((r) => new URL(r.url).pathname).filter((p) => !STATIC_PATH.test(p))).toEqual([]);
  expect(beacons).toEqual([]);
  expect(storage.ls).toEqual({});
  expect(storage.ss).toEqual({});
  expect(storage.idb).toEqual([]);
  expect(storage.cookies).toEqual([]);
  for (const c of storage.cacheEntries) expect(new URL(c.url).pathname).toMatch(STATIC_PATH);

  expect(probe.problems).toEqual([]);
  expect(await probe.violations()).toEqual([]);

  mkdirSync("test-results", { recursive: true });
  writeFileSync(
    "test-results/privacy-requests.json",
    JSON.stringify(
      {
        requests: requests.map((r) => ({ method: r.method, url: r.url.replace(origin, ""), type: r.resourceType })),
        storage: { localStorage: storage.ls, sessionStorage: storage.ss, indexedDB: storage.idb, cookies: storage.cookies, cacheStorage: storage.cacheEntries.map((c) => c.url.replace(origin, "")) },
      },
      null,
      2,
    ),
  );
  await context.close();
});
