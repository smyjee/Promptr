/**
 * Single source of truth for response headers. vite.config.ts writes
 * dist/_headers from this at build time (Cloudflare Workers static assets
 * serve it natively), worker/event.ts reuses the API headers, and
 * security-headers.test.ts checks the build output against it.
 *
 * CSP, as requested, with these deliberate, minimal additions:
 *  - object-src 'none': already implied by default-src 'none', listed so scanners see it.
 *  - trusted-types promptr: the one policy (src/trusted-types.ts) needed because
 *    `new Worker(url)` and `serviceWorker.register(url)` are Trusted Types sinks under
 *    require-trusted-types-for 'script'. It only mints URLs for our own scripts.
 *  - upgrade-insecure-requests: defence in depth; no effect on a pure-HTTPS site.
 * With analytics enabled (VITE_CF_BEACON_TOKEN set) the build adds exactly the
 * Cloudflare Web Analytics hosts: the beacon script and its reporting endpoint.
 * Never 'unsafe-inline', 'unsafe-eval' or wildcards (a test enforces this).
 */
export const BEACON_SCRIPT_HOST = "https://static.cloudflareinsights.com";
export const BEACON_CONNECT_HOST = "https://cloudflareinsights.com";

export function contentSecurityPolicy({ beacon }: { beacon: boolean }): string {
  return [
    "default-src 'none'",
    `script-src 'self'${beacon ? ` ${BEACON_SCRIPT_HOST}` : ""}`,
    "style-src 'self'",
    "img-src 'self' data:",
    "font-src 'self'",
    `connect-src 'self'${beacon ? ` ${BEACON_CONNECT_HOST}` : ""}`,
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
    "require-trusted-types-for 'script'",
    "trusted-types promptr",
    "upgrade-insecure-requests",
  ].join("; ");
}

export const PERMISSIONS_POLICY = [
  "accelerometer=()",
  "autoplay=()",
  "bluetooth=()",
  "camera=()",
  "clipboard-read=()",
  "clipboard-write=(self)",
  "display-capture=()",
  "encrypted-media=()",
  "geolocation=()",
  "gyroscope=()",
  "hid=()",
  "idle-detection=()",
  "magnetometer=()",
  "microphone=()",
  "midi=()",
  "payment=()",
  "publickey-credentials-get=()",
  "screen-wake-lock=()",
  "serial=()",
  "usb=()",
  "xr-spatial-tracking=()",
].join(", ");

export function securityHeaders({ beacon }: { beacon: boolean }): Record<string, string> {
  return {
    "Content-Security-Policy": contentSecurityPolicy({ beacon }),
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Permissions-Policy": PERMISSIONS_POLICY,
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Strict-Transport-Security": "max-age=63072000; includeSubDomains",
    "X-Robots-Tag": "noai, noimageai",
  };
}

/** Builds the Cloudflare _headers file. */
export function headersFile({ beacon }: { beacon: boolean }): string {
  const lines = [
    "# Generated from security-headers.ts at build time. Do not edit by hand.",
    "/*",
    ...Object.entries(securityHeaders({ beacon })).map(([k, v]) => `  ${k}: ${v}`),
    "",
    "# Never cache HTML or the service worker (also keeps pages out of the back/forward cache).",
    "/",
    "  Cache-Control: no-store",
    "/index.html",
    "  Cache-Control: no-store",
    "/sw.js",
    "  Cache-Control: no-store",
    "  Service-Worker-Allowed: /",
    "/assets/*",
    "  Cache-Control: public, max-age=31536000, immutable",
    "",
  ];
  return lines.join("\n");
}
