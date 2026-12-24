import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { contentSecurityPolicy, headersFile, securityHeaders } from "./security-headers";

const directives = (csp: string) => new Map(csp.split(";").map((d) => d.trim().split(/\s+/)).map(([k, ...v]) => [k, v]));

describe("Content-Security-Policy", () => {
  const strict = contentSecurityPolicy();

  it("is exactly the strict baseline plus the documented additions, in order", () => {
    expect([...directives(strict).keys()]).toEqual([
      "default-src", "script-src", "style-src", "img-src", "font-src", "connect-src", "worker-src", "manifest-src",
      "object-src", "base-uri", "form-action", "frame-ancestors", "require-trusted-types-for", "trusted-types", "upgrade-insecure-requests",
    ]);
    const d = directives(strict);
    expect(d.get("default-src")).toEqual(["'none'"]);
    expect(d.get("script-src")).toEqual(["'self'"]);
    expect(d.get("style-src")).toEqual(["'self'"]);
    expect(d.get("img-src")).toEqual(["'self'", "data:"]);
    expect(d.get("font-src")).toEqual(["'self'"]);
    expect(d.get("connect-src")).toEqual(["'self'"]);
    expect(d.get("worker-src")).toEqual(["'self'"]);
    expect(d.get("manifest-src")).toEqual(["'self'"]);
    expect(d.get("base-uri")).toEqual(["'none'"]);
    expect(d.get("form-action")).toEqual(["'none'"]);
    expect(d.get("frame-ancestors")).toEqual(["'none'"]);
    expect(d.get("require-trusted-types-for")).toEqual(["'script'"]);
    expect(d.get("object-src")).toEqual(["'none'"]);
    expect(d.get("trusted-types")).toEqual(["promptr"]);
    expect(d.get("upgrade-insecure-requests")).toEqual([]);
  });

  it("has no unsafe keywords, wildcards or third-party hosts", () => {
    expect(strict).not.toMatch(/unsafe-inline|unsafe-eval|unsafe-hashes|wasm-unsafe-eval|\*|'allow-duplicates'/);
    expect(strict).not.toMatch(/https?:|cloudflareinsights/);
  });
});

describe("other headers", () => {
  const h = securityHeaders();
  it("sets the hardening headers", () => {
    expect(h["Referrer-Policy"]).toBe("no-referrer");
    expect(h["X-Content-Type-Options"]).toBe("nosniff");
    expect(h["Cross-Origin-Opener-Policy"]).toBe("same-origin");
    expect(h["Strict-Transport-Security"]).toMatch(/^max-age=\d{8,}; includeSubDomains$/);
    for (const f of ["camera", "microphone", "geolocation", "clipboard-read", "usb", "payment"]) {
      expect(h["Permissions-Policy"]).toContain(`${f}=()`);
    }
  });
  it("_headers never caches HTML or the service worker", () => {
    const file = headersFile();
    expect(file).toMatch(/\n\/\n {2}Cache-Control: no-store/);
    expect(file).toMatch(/\n\/index\.html\n {2}Cache-Control: no-store/);
    expect(file).toMatch(/\n\/sw\.js\n {2}Cache-Control: no-store/);
  });
});

describe("built output (if present)", () => {
  it.skipIf(!existsSync("dist/_headers"))("dist/_headers was generated from security-headers.ts", () => {
    const built = readFileSync("dist/_headers", "utf8");
    expect(built).toBe(headersFile());
  });
  it.skipIf(!existsSync("dist/index.html"))("index.html has no inline script, style or CSP meta tag", () => {
    const html = readFileSync("dist/index.html", "utf8");
    expect(html).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/i);
    expect(html).not.toMatch(/<style|style="/i);
    expect(html).not.toMatch(/http-equiv="Content-Security-Policy"/i);
  });
  it.skipIf(!existsSync("dist/sw.js"))("service worker ignores non-GET and cross-origin, caches only listed static files", () => {
    const sw = readFileSync("dist/sw.js", "utf8");
    expect(sw).toContain('if (req.method !== "GET") return;');
    expect(sw).toContain("if (url.origin !== self.location.origin) return;");
    expect(sw).toMatch(/const CACHE = "promptr-static-v2-/);
    expect(sw).not.toMatch(/cache\.put|\.put\(/);
  });
});
