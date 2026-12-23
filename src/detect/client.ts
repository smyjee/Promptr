/**
 * Main-thread client for the detection worker.
 *
 * - One request in flight at a time; a newer scan supersedes an older one
 *   (stale results are discarded by id).
 * - Hard timeout: if the worker doesn't answer in HARD_TIMEOUT_MS it is
 *   terminated and recreated, so a pathological input can never freeze the tab.
 * - The worker script URL goes through the app's Trusted Types policy
 *   (src/trusted-types.ts), which only accepts our own same-origin scripts.
 */
import workerUrl from "./worker.ts?worker&url";
import { trustedScriptUrl } from "../trusted-types";
import type { WireOptions, WorkerRequest, WorkerResponse } from "./protocol";

export const HARD_TIMEOUT_MS = 15_000;

export type ScanOutcome = WorkerResponse extends infer R ? (R extends { id: number } ? Omit<R, "id"> : never) : never;

export type WorkerFactory = () => Worker;

const defaultFactory: WorkerFactory = () => new Worker(trustedScriptUrl(workerUrl), { type: "module", name: "detector" });

export class DetectorClient {
  private worker: Worker | null = null;
  private nextId = 1;
  private pending: { id: number; resolve: (r: ScanOutcome) => void; timer: ReturnType<typeof setTimeout> } | null = null;

  constructor(private readonly factory: WorkerFactory = defaultFactory) {}

  private ensure(): Worker {
    if (this.worker) return this.worker;
    const w = this.factory();
    w.onmessage = (e: MessageEvent<WorkerResponse>) => {
      const p = this.pending;
      if (!p || e.data.id !== p.id) return; // stale
      clearTimeout(p.timer);
      this.pending = null;
      const { id: _id, ...rest } = e.data;
      p.resolve(rest as ScanOutcome);
    };
    w.onerror = () => this.fail("failed");
    this.worker = w;
    return w;
  }

  private fail(error: "failed" | "timeout") {
    const p = this.pending;
    this.reset();
    if (p) {
      clearTimeout(p.timer);
      p.resolve({ ok: false, error });
    }
  }

  /** Scan text. Resolves with the outcome; never rejects. */
  scan(text: string, options: WireOptions): Promise<ScanOutcome> {
    // Supersede any in-flight scan: restart the worker so the old one stops burning CPU.
    if (this.pending) {
      const old = this.pending;
      clearTimeout(old.timer);
      this.pending = null;
      this.reset();
      old.resolve({ ok: false, error: "superseded" });
    }
    const id = this.nextId++;
    return new Promise<ScanOutcome>((resolve) => {
      const timer = setTimeout(() => this.fail("timeout"), HARD_TIMEOUT_MS);
      this.pending = { id, resolve, timer };
      const req: WorkerRequest = { id, text, options };
      try {
        this.ensure().postMessage(req);
      } catch {
        this.fail("failed");
      }
    });
  }

  /** Terminate the worker (drops any text it held). */
  reset(): void {
    this.worker?.terminate();
    this.worker = null;
  }
}
