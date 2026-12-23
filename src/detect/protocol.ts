import type { DetectOptions, DetectResult } from "./types";

/** Options that can cross the worker boundary (no functions). */
export type WireOptions = Omit<DetectOptions, "now">;

export interface WorkerRequest {
  id: number;
  text: string;
  options: WireOptions;
}

export type WorkerResponse =
  | { id: number; ok: true; result: DetectResult }
  | { id: number; ok: false; error: "too_large"; bytes: number }
  | { id: number; ok: false; error: "failed" | "timeout" | "superseded" };
