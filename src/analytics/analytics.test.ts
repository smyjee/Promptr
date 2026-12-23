import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { toBucket } from "./bucket";
import { BUCKETS, EVENTS, validateEvent } from "./schema";

describe("schema allowlist", () => {
  it("accepts exactly-allowlisted events", () => {
    expect(validateEvent({ event: "scan_run", style: "mask", secret: "0", pii: "1-2", custom: "6+" })).not.toBeNull();
    expect(validateEvent({ event: "example_loaded" })).not.toBeNull();
    expect(validateEvent({ event: "copy_safe_output", style: "fake" })).not.toBeNull();
  });
  it.each([
    ["unknown event", { event: "page_view" }],
    ["missing prop", { event: "scan_run", style: "mask", secret: "0", pii: "0" }],
    ["extra prop", { event: "example_loaded", text: "hello" }],
    ["extra prop on scan", { event: "scan_run", style: "mask", secret: "0", pii: "0", custom: "0", value: "x" }],
    ["raw count", { event: "scan_run", style: "mask", secret: 3, pii: "0", custom: "0" }],
    ["unbucketed string", { event: "scan_run", style: "mask", secret: "3", pii: "0", custom: "0" }],
    ["content as style", { event: "copy_safe_output", style: "jane@acme.io" }],
    ["array", [{ event: "example_loaded" }]],
    ["null", null],
    ["string", "scan_run"],
    ["prototype trick", Object.assign(Object.create({ evil: 1 }), { event: "example_loaded" })],
    ["input length", { event: "settings_changed", length: "1-2" }],
  ])("rejects %s", (_n, input) => {
    expect(validateEvent(input)).toBeNull();
  });
  it("bucketing is coarse", () => {
    expect([0, 1, 2, 3, 5, 6, 10_000, -1, NaN].map(toBucket)).toEqual(["0", "1-2", "1-2", "3-5", "3-5", "6+", "6+", "0", "0"]);
    expect(BUCKETS).toHaveLength(4);
    expect(EVENTS).toEqual(["scan_run", "example_loaded", "copy_safe_output", "restore_used", "settings_changed"]);
  });
});

describe("isolation", () => {
  it("analytics source imports nothing from content modules", () => {
    const dir = join(import.meta.dirname);
    for (const f of readdirSync(dir).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"))) {
      const src = readFileSync(join(dir, f), "utf8");
      const imports = [...src.matchAll(/from\s+["']([^"']+)["']/g)].map((m) => m[1]);
      for (const i of imports) expect(i, `${f} imports ${i}`).toMatch(/^\.\/[a-z-]+$/);
    }
  });
});

describe("track()", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  async function setup(env: string | undefined, nav: Record<string, unknown> = {}) {
    if (env !== undefined) vi.stubEnv("VITE_ANALYTICS_ENABLED", env);
    const sent: string[] = [];
    const beacon = vi.fn((_url: string, blob: Blob) => {
      void blob.text().then((t) => sent.push(t));
      return true;
    });
    vi.stubGlobal("navigator", { sendBeacon: beacon, ...nav });
    vi.stubGlobal("window", { doNotTrack: undefined });
    const mod = await import("./track");
    return { ...mod, beacon, sent };
  }

  it("sends nothing unless enabled at build time", async () => {
    const { track, beacon } = await setup("false");
    track("example_loaded");
    expect(beacon).not.toHaveBeenCalled();
  });
  it("respects Global Privacy Control and Do Not Track", async () => {
    for (const nav of [{ globalPrivacyControl: true }, { doNotTrack: "1" }, { msDoNotTrack: "1" }]) {
      vi.resetModules();
      const { track, beacon } = await setup("true", nav);
      track("example_loaded");
      expect(beacon).not.toHaveBeenCalled();
    }
  });
  it("sends only the allowlisted payload", async () => {
    const { track, beacon, sent } = await setup("true");
    track("scan_run", { style: "placeholder", secret: "1-2", pii: "0", custom: "6+" });
    // Runtime guard even if types are bypassed:
    (track as (e: string, p?: object) => void)("copy_safe_output", { style: "placeholder", text: "jane@acme.io" });
    await new Promise((r) => setTimeout(r, 0));
    expect(beacon).toHaveBeenCalledTimes(1);
    expect(beacon.mock.calls[0][0]).toBe("/api/event");
    expect(JSON.parse(sent[0])).toEqual({ event: "scan_run", style: "placeholder", secret: "1-2", pii: "0", custom: "6+" });
    expect(sent.join()).not.toContain("jane@acme.io");
  });
});
