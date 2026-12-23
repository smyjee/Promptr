/**
 * The app's single Trusted Types policy. With the CSP directive
 * `require-trusted-types-for 'script'`, script URLs passed to `new Worker()`
 * and `navigator.serviceWorker.register()` must be TrustedScriptURL values.
 * This policy creates them only for our own same-origin scripts:
 *   /assets/<hashed>.js (the detection worker), /sw.js (the service worker),
 *   and, in the Vite dev server only, /src/detect/worker.ts.
 * It has no createHTML or createScript: HTML and script strings stay blocked.
 */
export const TT_POLICY_NAME = "promptr";

interface Policy {
  createScriptURL(input: string): unknown;
}
interface TrustedTypesLike {
  createPolicy(name: string, rules: { createScriptURL: (input: string) => string }): Policy;
}

export function isAllowedScriptUrl(input: string, origin: string, dev: boolean): boolean {
  let u: URL;
  try {
    u = new URL(input, origin);
  } catch {
    return false;
  }
  if (u.origin !== origin || u.username || u.password || u.hash) return false;
  if (u.pathname === "/sw.js" && !u.search) return true;
  if (/^\/assets\/[A-Za-z0-9._-]{1,120}\.js$/.test(u.pathname) && !u.search) return true;
  return dev && u.pathname === "/src/detect/worker.ts";
}

let policy: Policy | null | undefined;

/** Returns a TrustedScriptURL where Trusted Types exist, otherwise the checked string. Throws for anything else. */
export function trustedScriptUrl(url: string): string {
  const origin = location.origin;
  const dev = import.meta.env.DEV;
  const tt = (globalThis as { trustedTypes?: TrustedTypesLike }).trustedTypes;
  if (!tt) {
    if (!isAllowedScriptUrl(url, origin, dev)) throw new TypeError("Blocked script URL");
    return url;
  }
  if (policy === undefined) {
    policy = tt.createPolicy(TT_POLICY_NAME, {
      createScriptURL: (input) => {
        if (!isAllowedScriptUrl(input, origin, dev)) throw new TypeError("Blocked script URL");
        return input;
      },
    });
  }
  return policy!.createScriptURL(url) as string;
}
