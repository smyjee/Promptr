/// <reference lib="webworker" />
/**
 * Detection Web Worker. Receives text, returns findings. It has no network
 * code, never logs, and keeps nothing between messages.
 */
import { detect, InputTooLargeError } from "./engine";
import type { WorkerRequest, WorkerResponse } from "./protocol";

const ctx = self as unknown as DedicatedWorkerGlobalScope;

ctx.onmessage = (e: MessageEvent<WorkerRequest>) => {
  const { id, text, options } = e.data;
  let res: WorkerResponse;
  try {
    res = { id, ok: true, result: detect(text, options) };
  } catch (err) {
    res =
      err instanceof InputTooLargeError
        ? { id, ok: false, error: "too_large", bytes: err.bytes }
        : { id, ok: false, error: "failed" }; // never echo the message: it could contain input
  }
  ctx.postMessage(res);
};
