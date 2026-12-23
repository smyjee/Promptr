/**
 * The privacy test: paste content with unique markers, use every feature,
 * capture ALL network requests (page, worker, service worker), storage,
 * cookies, IndexedDB and Cache Storage, and assert no marker, finding value or
 * mapping appears anywhere, and that no request is content-related.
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

for (const variant of [
  { name: "analytics off", base: "http://localhost:4173", analytics: false },
  { name: "analytics on", base: "http://localhost:4174", analytics: true },
]) {
  test(`no content leaves the page (${variant.name})`, async ({ browser }) => {
    test.setTimeout(120_000);
    const context = await browser.newContext({ baseURL: variant.base });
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
    for (const style of ["Masking", "Fake values", "Placeholders"]) {
      await page.getByRole("radio", { name: style }).check();
    }
    await page.getByRole("button", { name: "Redact all high confidence" }).click();
    await page.getByRole("button", { name: /Review medium\/low/ }).click();
    await page.getByRole("button", { name: "Show all findings" }).click();
    await page.getByRole("button", { name: /Copy safe text/ }).click();
    const output = await page.getByLabel("Redacted text").inputValue();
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
    await page.waitForTimeout(2500); // let debounced analytics (settings_changed) flush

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

    // Every request is a same-origin static GET, or (analytics build only) an allowlisted POST /api/event.
    const origin = new URL(variant.base).origin;
    const contentRelated = requests.filter((r) => {
      const u = new URL(r.url);
      if (u.origin !== origin) return true;
      if (r.method === "GET" && !u.search) return false;
      if (variant.analytics && r.method === "POST" && u.pathname === "/api/event") return false; // bodies checked below
      return true;
    });
    expect(contentRelated).toEqual([]);
    const posts = requests.filter((r) => r.method === "POST");
    expect(posts.length).toBe(beacons.length); // every POST is a recorded beacon
    const events = beacons.map((b) => JSON.parse(b.body) as Record<string, string>);
    const allowedKeys = new Set(["event", "style", "secret", "pii", "custom"]);
    const allowedValues = new Set(["scan_run", "example_loaded", "copy_safe_output", "restore_used", "settings_changed", "placeholder", "mask", "fake", "0", "1-2", "3-5", "6+"]);
    for (const e of events) {
      for (const [k, v] of Object.entries(e)) {
        expect(allowedKeys.has(k), `analytics key ${k}`).toBe(true);
        expect(allowedValues.has(v), `analytics value ${v}`).toBe(true);
      }
    }
    if (variant.analytics) {
      expect(events.map((e) => e.event)).toEqual(expect.arrayContaining(["scan_run", "copy_safe_output", "restore_used", "example_loaded", "settings_changed"]));
    } else {
      expect(events).toEqual([]);
    }
    expect(storage.ls).toEqual({});
    expect(storage.ss).toEqual({});
    expect(storage.idb).toEqual([]);
    expect(storage.cookies).toEqual([]);
    for (const c of storage.cacheEntries) expect(new URL(c.url).pathname).toMatch(/^\/(?:$|index\.html$|sw\.js$|assets\/|favicon\.svg$|icon-\d+\.png$|manifest\.webmanifest$)/);

    expect(probe.problems).toEqual([]);
    expect(await probe.violations()).toEqual([]);

    mkdirSync("test-results", { recursive: true });
    writeFileSync(
      `test-results/privacy-requests-${variant.analytics ? "analytics-on" : "analytics-off"}.json`,
      JSON.stringify(
        {
          requests: requests.map((r) => ({ method: r.method, url: r.url.replace(origin, ""), type: r.resourceType })),
          analyticsBodies: events,
          storage: { localStorage: storage.ls, sessionStorage: storage.ss, indexedDB: storage.idb, cookies: storage.cookies, cacheStorage: storage.cacheEntries.map((c) => c.url.replace(origin, "")) },
        },
        null,
        2,
      ),
    );
    await context.close();
  });
}
