/**
 * Registers the offline service worker in production. It caches only the
 * app's static files (see vite.config.ts, promptr:sw) and never sees content:
 * the app makes no requests that contain content.
 */
import { trustedScriptUrl } from "./trusted-types";

export function registerServiceWorker(): void {
  if (import.meta.env.DEV || !("serviceWorker" in navigator)) return;
  window.addEventListener("load", () => {
    navigator.serviceWorker.register(trustedScriptUrl("/sw.js"), { scope: "/" }).catch(() => {
      /* offline support is optional */
    });
  });
}
