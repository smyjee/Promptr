import { describe, expect, it, vi } from "vitest";
import { handleEvent, toDataPoint } from "./event";
import type { Env } from "./types";

const ORIGIN = "https://promptr.example";
function req(body: unknown, init: { method?: string; headers?: Record<string, string>; raw?: string } = {}) {
  return new Request(`${ORIGIN}/api/event`, {
    method: init.method ?? "POST",
    headers: { "Content-Type": "application/json", Origin: ORIGIN, "Sec-Fetch-Site": "same-origin", ...init.headers },
    body: (init.method ?? "POST") === "POST" ? (init.raw ?? JSON.stringify(body)) : undefined,
  });
}
const env = () => {
  const writeDataPoint = vi.fn();
  return { env: { EVENTS: { writeDataPoint } } as Env, writeDataPoint };
};

describe("POST /api/event", () => {
  it("writes one data point for an allowlisted event and returns an empty 204", async () => {
    const { env: e, writeDataPoint } = env();
    const res = await handleEvent(req({ event: "scan_run", style: "fake", secret: "3-5", pii: "0", custom: "1-2" }), e);
    expect(res.status).toBe(204);
    expect(await res.text()).toBe("");
    expect(writeDataPoint).toHaveBeenCalledWith({ blobs: ["scan_run", "fake", "3-5", "0", "1-2"], doubles: [1], indexes: ["scan_run"] });
  });
  it.each([
    ["GET", req(null, { method: "GET" }), 405],
    ["cross-origin", req({ event: "example_loaded" }, { headers: { Origin: "https://evil.example", "Sec-Fetch-Site": "cross-site" } }), 403],
    ["null origin cross-site", req({ event: "example_loaded" }, { headers: { Origin: "null", "Sec-Fetch-Site": "cross-site" } }), 403],
    ["wrong content type", req({ event: "example_loaded" }, { headers: { "Content-Type": "text/plain" } }), 415],
    ["too large", req(null, { raw: JSON.stringify({ event: "example_loaded", pad: "x".repeat(2000) }) }), 413],
    ["bad JSON", req(null, { raw: "{nope" }), 400],
    ["content smuggled in", req({ event: "copy_safe_output", style: "placeholder", text: "jane@acme.io" }), 400],
  ])("rejects %s", async (_n, r, status) => {
    const { env: e, writeDataPoint } = env();
    const res = await handleEvent(r, e);
    expect(res.status).toBe(status);
    expect(await res.text()).toBe("");
    expect(writeDataPoint).not.toHaveBeenCalled();
  });
  it("accepts Origin: null when Sec-Fetch-Site is same-origin", async () => {
    const { env: e } = env();
    expect((await handleEvent(req({ event: "example_loaded" }, { headers: { Origin: "null" } }), e)).status).toBe(204);
  });
  it("drops silently without a binding", async () => {
    expect((await handleEvent(req({ event: "example_loaded" }), {})).status).toBe(204);
  });
  it("data points contain only enum values", () => {
    const p = toDataPoint({ event: "restore_used", style: "placeholder" });
    expect(p.blobs).toEqual(["restore_used", "placeholder", "", "", ""]);
  });
});
