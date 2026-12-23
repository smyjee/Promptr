/**
 * The analytics allowlist, shared by the browser (track.ts) and the Worker
 * (worker/event.ts). An event is accepted only if its name and every property
 * are listed here with an exact, fixed value. There is no string field that
 * could carry text: properties are enums and count buckets only. Never values,
 * match text, custom terms, input length or any content.
 */
export const DATASET = "promptr_events";
export const MAX_BODY_BYTES = 512;

export const EVENTS = ["scan_run", "example_loaded", "copy_safe_output", "restore_used", "settings_changed"] as const;
export type EventName = (typeof EVENTS)[number];

export const STYLES = ["placeholder", "mask", "fake"] as const;
export type Style = (typeof STYLES)[number];

/** Coarse count buckets: 0, 1–2, 3–5, 6+. */
export const BUCKETS = ["0", "1-2", "3-5", "6+"] as const;
export type Bucket = (typeof BUCKETS)[number];

type NoProps = Record<never, never>;

export interface EventProps {
  scan_run: { style: Style; secret: Bucket; pii: Bucket; custom: Bucket };
  example_loaded: NoProps;
  copy_safe_output: { style: Style };
  restore_used: { style: Style };
  settings_changed: NoProps;
}

export type EventPayload = { [E in EventName]: { event: E } & EventProps[E] }[EventName];

const isOneOf = <T>(list: readonly T[], v: unknown): v is T => list.includes(v as T);
const style = (v: unknown) => isOneOf(STYLES, v);
const bucket = (v: unknown) => isOneOf(BUCKETS, v);

const PROP_RULES: { [E in EventName]: Record<keyof EventProps[E] & string, (v: unknown) => boolean> } = {
  scan_run: { style, secret: bucket, pii: bucket, custom: bucket },
  example_loaded: {},
  copy_safe_output: { style },
  restore_used: { style },
  settings_changed: {},
};

/** Returns the payload if it is exactly an allowlisted event (no missing, extra or out-of-set values), else null. */
export function validateEvent(input: unknown): EventPayload | null {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return null;
  if (Object.getPrototypeOf(input) !== Object.prototype) return null;
  const obj = input as Record<string, unknown>;
  if (!isOneOf(EVENTS, obj.event)) return null;
  const rules = PROP_RULES[obj.event] as Record<string, (v: unknown) => boolean>;
  const allowed = new Set(["event", ...Object.keys(rules)]);
  if (Object.keys(obj).some((k) => !allowed.has(k))) return null;
  for (const [key, ok] of Object.entries(rules)) if (!(key in obj) || !ok(obj[key])) return null;
  return { ...obj } as EventPayload;
}
