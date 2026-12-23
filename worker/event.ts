/**
 * POST /api/event: write-only sink for privacy-safe interaction events.
 *
 * - Accepts only POST, same-origin, application/json, at most MAX_BODY_BYTES,
 *   and only payloads that match the allowlist in src/analytics/schema.ts.
 * - Writes one Analytics Engine data point: the event name, redaction style
 *   and count buckets. No IP, user agent, country, cookie or identifier.
 * - Never returns data: every response has an empty body and fixed headers.
 * - Never logs (wrangler.jsonc also turns observability off).
 */
import { MAX_BODY_BYTES, validateEvent, type EventPayload } from "../src/analytics/schema";
import type { Env } from "./types";

const BASE_HEADERS = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
  "Cross-Origin-Resource-Policy": "same-origin",
} as const;

export function empty(status: number, extra: Record<string, string> = {}): Response {
  return new Response(null, { status, headers: { ...BASE_HEADERS, ...extra } });
}

/**
 * Same-origin check. With Referrer-Policy: no-referrer browsers may send
 * "Origin: null" on same-origin POSTs (sendBeacon included); then the
 * browser-set Sec-Fetch-Site must say same-origin. Scripts can forge headers,
 * which is why every value is allowlisted too.
 */
export function isSameOrigin(request: Request, env: Env): boolean {
  const own = new URL(request.url).origin;
  const allowed = new Set([own, ...(env.ALLOWED_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean)]);
  const origin = request.headers.get("Origin");
  const site = request.headers.get("Sec-Fetch-Site");
  if (origin && origin !== "null") return allowed.has(origin) && (site === null || site === "same-origin");
  return site === "same-origin";
}

async function readLimited(request: Request): Promise<string | null> {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let off = 0;
  for (const c of chunks) {
    all.set(c, off);
    off += c.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: true }).decode(all);
}

/** Fixed blob positions (scripts/analytics-report.mjs relies on them):
 *  blob1 event, blob2 style, blob3 secret bucket, blob4 pii bucket, blob5 custom bucket. */
export function toDataPoint(p: EventPayload) {
  const get = (k: string) => {
    const v = (p as unknown as Record<string, unknown>)[k];
    return v === undefined ? "" : String(v);
  };
  return {
    blobs: [p.event, get("style"), get("secret"), get("pii"), get("custom")],
    doubles: [1],
    indexes: [p.event],
  };
}

export async function handleEvent(request: Request, env: Env): Promise<Response> {
  if (request.method !== "POST") return empty(405, { Allow: "POST" });
  if (!isSameOrigin(request, env)) return empty(403);
  const type = (request.headers.get("Content-Type") ?? "").split(";")[0].trim().toLowerCase();
  if (type !== "application/json") return empty(415);
  const declared = Number(request.headers.get("Content-Length") ?? "0");
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) return empty(413);

  let text: string | null;
  try {
    text = await readLimited(request);
  } catch {
    return empty(400);
  }
  if (text === null) return empty(413);
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return empty(400);
  }
  const payload = validateEvent(parsed);
  if (!payload) return empty(400);
  if (!env.EVENTS) return empty(204); // binding not configured: accept and drop
  try {
    env.EVENTS.writeDataPoint(toDataPoint(payload));
  } catch {
    /* never leak internals */
  }
  return empty(204);
}
