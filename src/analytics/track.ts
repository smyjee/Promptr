/**
 * The only place in the app that sends analytics. It only sends: it never
 * reads, stores or displays analytics data, and nothing about it is shown in
 * the UI.
 *
 * - Off unless the build sets VITE_ANALYTICS_ENABLED=true (forks and dev: off).
 * - Off when the browser signals Global Privacy Control or Do Not Track.
 * - The typed API accepts only allowlisted enums and buckets, and every payload
 *   is validated against schema.ts again before sending. This module imports no
 *   content module (enforced by ESLint and a test), so it can't see any text.
 * - Fire and forget: failures are silent and never affect the tool.
 */
import { validateEvent, type EventName, type EventProps } from "./schema";

export const EVENT_ENDPOINT = "/api/event";

export function analyticsEnabled(): boolean {
  if (import.meta.env.VITE_ANALYTICS_ENABLED !== "true") return false;
  if (typeof navigator === "undefined") return false;
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean; msDoNotTrack?: string };
  if (nav.globalPrivacyControl === true) return false;
  const win = typeof window !== "undefined" ? (window as Window & { doNotTrack?: string }) : undefined;
  if ([nav.doNotTrack, win?.doNotTrack, nav.msDoNotTrack].some((v) => v === "1" || v === "yes")) return false;
  return true;
}

/** Strips utm_* parameters from the address bar (they are never sent). */
export function initAnalytics(): void {
  if (typeof window === "undefined") return;
  try {
    const url = new URL(window.location.href);
    const utm = [...url.searchParams.keys()].filter((k) => k.toLowerCase().startsWith("utm_"));
    if (utm.length === 0) return;
    utm.forEach((k) => url.searchParams.delete(k));
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
  } catch {
    /* never affect the page */
  }
}

type PropsArg<E extends EventName> = keyof EventProps[E] extends never ? [] : [props: EventProps[E]];

export function track<E extends EventName>(event: E, ...args: PropsArg<E>): void {
  try {
    if (!analyticsEnabled()) return;
    const payload = validateEvent({ event, ...(args[0] ?? {}) });
    if (!payload) return;
    const body = JSON.stringify(payload);
    let queued = false;
    if (typeof navigator.sendBeacon === "function") {
      try {
        queued = navigator.sendBeacon(EVENT_ENDPOINT, new Blob([body], { type: "application/json" }));
      } catch {
        queued = false;
      }
    }
    if (!queued && typeof fetch === "function") {
      fetch(EVENT_ENDPOINT, {
        method: "POST",
        body,
        headers: { "Content-Type": "application/json" },
        keepalive: true,
        credentials: "omit",
        cache: "no-store",
        referrerPolicy: "no-referrer",
      }).catch(() => {});
    }
  } catch {
    /* analytics must never break the tool */
  }
}
