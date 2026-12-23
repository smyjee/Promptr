import { afterEach, describe, expect, it, vi } from "vitest";
import { DetectorClient } from "./client";
import { isAllowedScriptUrl as isAllowedWorkerUrl } from "../trusted-types";
import { detect } from "./engine";
import type { WorkerRequest } from "./protocol";

vi.mock("./worker.ts?worker&url", () => ({ default: "/assets/worker-abc123.js" }));

/** In-process fake Worker that runs detect() asynchronously. */
class FakeWorker {
  onmessage: ((e: MessageEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  terminated = false;
  constructor(private delay = 0, private silent = false) {}
  postMessage(req: WorkerRequest) {
    if (this.silent) return;
    setTimeout(() => {
      if (this.terminated) return;
      this.onmessage?.({ data: { id: req.id, ok: true, result: detect(req.text, req.options) } } as MessageEvent);
    }, this.delay);
  }
  terminate() {
    this.terminated = true;
  }
}

afterEach(() => vi.useRealTimers());

describe("DetectorClient", () => {
  it("returns findings from the worker", async () => {
    const c = new DetectorClient(() => new FakeWorker() as unknown as Worker);
    const out = await c.scan("mail jane@acme.io", {});
    expect(out.ok && out.result.findings[0].type).toBe("email");
  });
  it("supersedes an in-flight scan", async () => {
    const c = new DetectorClient(() => new FakeWorker(20) as unknown as Worker);
    const first = c.scan("a@acme.io", {});
    const second = c.scan("b@acme.io", {});
    expect(await first).toEqual({ ok: false, error: "superseded" });
    const s = await second;
    expect(s.ok && s.result.findings[0].value).toBe("b@acme.io");
  });
  it("terminates a hung worker after the hard timeout", async () => {
    vi.useFakeTimers();
    const workers: FakeWorker[] = [];
    const c = new DetectorClient(() => {
      const w = new FakeWorker(0, true);
      workers.push(w);
      return w as unknown as Worker;
    });
    const p = c.scan("x", {});
    vi.advanceTimersByTime(16_000);
    expect(await p).toEqual({ ok: false, error: "timeout" });
    expect(workers[0].terminated).toBe(true);
  });
});

describe("Trusted Types worker URL check", () => {
  const o = "https://promptr.example";
  it("allows only our own bundled worker", () => {
    expect(isAllowedWorkerUrl("/assets/worker-abc123.js", o, false)).toBe(true);
    expect(isAllowedWorkerUrl("https://evil.example/assets/x.js", o, false)).toBe(false);
    expect(isAllowedWorkerUrl("data:text/javascript,alert(1)", o, false)).toBe(false);
    expect(isAllowedWorkerUrl("javascript:alert(1)", o, false)).toBe(false);
    expect(isAllowedWorkerUrl("/assets/x.js?y=1", o, false)).toBe(false);
    expect(isAllowedWorkerUrl("/src/detect/worker.ts", o, false)).toBe(false);
    expect(isAllowedWorkerUrl("/src/detect/worker.ts", o, true)).toBe(true);
    expect(isAllowedWorkerUrl("/sw.js", o, false)).toBe(true);
    expect(isAllowedWorkerUrl("/sw.js?x", o, false)).toBe(false);
    expect(isAllowedWorkerUrl("//evil.example/sw.js", o, false)).toBe(false);
  });
});
