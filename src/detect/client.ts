/**
 * Main-thread client for the detection worker.
 *
 * - One request in flight at a time; a newer scan supersedes an older one
 *   (stale results are discarded by id).
 * - Hard timeout: if the worker doesn't answer in HARD_TIMEOUT_MS it is
 *   terminated and recreated, so a pathological input can never freeze the tab.
 * - The worker script URL goes through a Trusted Types policy that only
 *   accepts our own same-origin script (CSP: require-trusted-types-for 'script').
 */
import workerUrl from "./worker.ts?worker&url";
import type { WireOptions, WorkerRequest, WorkerResponse } from "./protocol";

export const HARD_TIMEOUT_MS = 15_000;
export const TT_POLICY_NAME = "promptr-worker";

interface TrustedTypePolicyLike {
  createScriptURL(input: string): unknown;
}
interface TrustedTypesLike {
  createPolicy(name: string, rules: { createScriptURL: (input: string) => string }): TrustedTypePolicyLike;
}

let policy: TrustedTypePolicyLike | null | undefined;

/** Only our own bundled worker may be loaded: same origin, under /assets/ (or Vite's /src/ in dev). */
export function isAllowedWorkerUrl(input: string, origin: string, dev: boolean): boolean {
  let u: URL;
  try {
    u = new URL(input, origin);
  } catch {
    return false;
  }
  if (u.origin !== origin || u.username || u.password) return false;
  if (/^\/assets\/[A-Za-z0-9._-]{1,120}\.js$/.test(u.pathname) && !u.search) return true;
  return dev && u.pathname.startsWith("/src/detect/worker.ts");
}

export function workerScriptUrl(): string | unknown {
  const tt = (globalThis as { trustedTypes?: TrustedTypesLike }).trustedTypes;
  if (!tt) return workerUrl;
  if (policy === undefined) {
    policy = tt.createPolicy(TT_POLICY_NAME, {
      createScriptURL: (input) => {
        if (!isAllowedWorkerUrl(input, location.origin, import.meta.env.DEV)) throw new TypeError("Blocked script URL");
        return input;
      },
    });
  }
  return policy!.createScriptURL(workerUrl);
}

export type ScanOutcome = WorkerResponse extends infer R ? (R extends { id: number } ? Omit<R, "id"> : never) : never;

export type WorkerFactory = () => Worker;

const defaultFactory: WorkerFactory = () => new Worker(workerScriptUrl() as string, { type: "module", name: "detector" });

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
