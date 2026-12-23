/**
 * Generic secret shapes: JWTs, PEM private keys, credentials in URLs,
 * key/value assignments, Authorization headers and high-entropy strings.
 *
 * Keyword and entropy ideas follow Yelp detect-secrets (Apache-2.0, ideas
 * only, no code copied) and gitleaks' generic-api-key rule (MIT).
 */
import { ex } from "../examples";
import { b64decode, charClasses, jwtHeaderOk, shannon } from "../validators/structure";
import type { RawMatch, Rule, RuleContext } from "../types";

/** Values that are obviously placeholders, not secrets. */
const PLACEHOLDER =
  /^(?:\*{1,64}|x{1,64}|X{1,64}|\.{3}|changeme|change_me|changeit|password|passwd|secret|redacted|hidden|null|nil|none|true|false|undefined|example|sample|test|dummy|placeholder|todo|tbd|your[_-][a-z_-]{0,40}|<[^>]{0,80}>|\[[^\]]{0,80}\]|\$\{[^}]{0,80}\}|\$[A-Z_][A-Z0-9_]{0,60}|%\([a-z_]{0,40}\)s|\{\{[^}]{0,80}\}\}|%[A-Z_]{1,40}%)$/i;

export function isPlaceholder(v: string): boolean {
  if (PLACEHOLDER.test(v)) return true;
  if (/^(.)\1{0,200}$/.test(v)) return true; // one repeated char
  if (/^example-secret-\d{1,6}$/.test(v) || /EXAMPLE\d{4}NOTREAL/.test(v)) return true; // Promptr's own fake values
  if (/^(?:process\.env|os\.environ|env\(|getenv|config\.|settings\.|import\.meta\.env|\$\{|\{\{|<%|#\{)/i.test(v)) return true;
  return false;
}

/** Key names that hold secrets. */
const SECRET_NAME =
  /(?:^|[_.-])(?:pass|pwd|pw)(?:$|[_.-])|password|passwd|passphrase|secret|api[_-]?key|apikey|token|credential|private[_-]?key|access[_-]?key|auth[_-]?key|signing[_-]?key|encryption[_-]?key|client[_-]?secret|connection[_-]?string|conn[_-]?str/i;
/** Key names that contain a secret word but are not secrets. */
const NOT_SECRET_NAME =
  /(?:max|min|num|count|type|limit|length|len|size|url|uri|endpoint|path|file|dir|expir|expires|ttl|name|_id$|^id$|usage|header|prefix|field|policy|reset|hint|placeholder|label|required|enabled|rotation|format|regex|pattern|kind|mode|version|i[sz]ed$|i[sz]ation$|i[sz]er$)/i;

/** name, optional closing quote, separator, then a quoted or bare value. Exported for the ReDoS test. */
export const KV_PATTERN =
  /(?<![A-Za-z0-9_.-])([A-Za-z_][A-Za-z0-9_.-]{1,60})["']?[ \t]{0,40}(?::=|=>|=|:)[ \t]{0,5}(?:(["'`])([^"'`\r\n]{1,300})\2|([^\s"'`,;)}\]]{1,300}))/;

/** PEM private-key header. Exported for the ReDoS test. */
export const PEM_HEADER = /-----BEGIN ((?:RSA |EC |DSA |OPENSSH |ENCRYPTED |PGP |SSH2 ENCRYPTED )?PRIVATE KEY(?: BLOCK)?)-----/;

function kvScan(text: string, ctx: RuleContext): Iterable<RawMatch> {
  const re = new RegExp(KV_PATTERN.source, "dg");
  const out: RawMatch[] = [];
  let m: RegExpExecArray | null;
  let n = 0;
  while ((m = re.exec(text)) !== null) {
    if (++n % 256 === 0 && ctx.expired()) break;
    const name = m[1];
    if (!SECRET_NAME.test(name) || NOT_SECRET_NAME.test(name)) continue;
    const g = m[3] !== undefined ? 3 : 4;
    const value = m[g];
    const [vs, ve] = m.indices![g]!;
    const quoted = g === 3;
    const v = value.trim();
    if (v.length < 6 || isPlaceholder(v)) continue;
    // Bare values that look like code references (getPassword(), self.secret, $var) are not secrets.
    if (!quoted && /^(?:[A-Za-z_$][\w$]{0,60}\.)+[\w$]{1,60}$|\($|^[a-z][a-zA-Z]{1,40}$/.test(v)) continue;
    const strong = v.length >= 12 && charClasses(v) >= 3;
    out.push({
      start: vs,
      end: ve,
      outcome: {
        confidence: strong ? "high" : "medium",
        reason: `value assigned to "${name.length > 30 ? name.slice(0, 30) + "…" : name}"${strong ? " (long, mixed characters)" : ""}`,
      },
    });
  }
  return out;
}

/** PEM private-key blocks, found with indexOf (no regex spans the body). */
function pemScan(text: string): Iterable<RawMatch> {
  const out: RawMatch[] = [];
  const header = new RegExp(PEM_HEADER.source, "g");
  let m: RegExpExecArray | null;
  while ((m = header.exec(text)) !== null) {
    const label = m[1];
    const endMarker = `-----END ${label}-----`;
    const endIdx = text.indexOf(endMarker, m.index + m[0].length);
    if (endIdx >= 0 && endIdx - m.index < 64 * 1024) {
      out.push({ start: m.index, end: endIdx + endMarker.length, outcome: { reason: `PEM "${label}" block with matching END line` } });
      header.lastIndex = endIdx + endMarker.length;
    } else {
      // Truncated key: redact until the first blank line (or 16 KB).
      let stop = text.indexOf("\n\n", m.index);
      if (stop < 0 || stop - m.index > 16 * 1024) stop = Math.min(text.length, m.index + 16 * 1024);
      out.push({ start: m.index, end: stop, outcome: { confidence: "high", reason: `PEM "${label}" header (END line missing)` } });
    }
  }
  return out;
}

export const genericRules: Rule[] = [
  {
    id: "jwt",
    label: "JSON Web Token",
    description: "JWT: three base64url segments; the header must decode to JSON with \"alg\".",
    category: "secret",
    group: "generic",
    specificity: "structural",
    pattern: /\beyJ[A-Za-z0-9_-]{8,2000}\.eyJ[A-Za-z0-9_-]{2,8000}\.[A-Za-z0-9_-]{0,1000}/,
    confidence: "high",
    placeholder: "JWT",
    example: ex.jwt,
    source: "original (RFC 7519 structure)",
    validator: (m) => (jwtHeaderOk(m[0].split(".")[0]) ? { reason: "header decodes to JSON with \"alg\"" } : null),
  },
  {
    id: "private-key",
    label: "Private key",
    description: "PEM private key block (RSA, EC, DSA, OpenSSH, PKCS#8, encrypted, PGP).",
    category: "secret",
    group: "generic",
    specificity: "structural",
    scan: (text) => pemScan(text),
    confidence: "high",
    placeholder: "PRIVATE_KEY",
    example: ex.pem,
    source: GITLEAKS_PK(),
  },
  {
    id: "url-credentials",
    label: "Password in URL",
    description: "Password in scheme://user:password@host (database URLs, git remotes, proxies).",
    category: "secret",
    group: "generic",
    specificity: "structural",
    pattern: /\b[A-Za-z][A-Za-z0-9+.-]{1,20}:\/\/[^\s:@/]{1,128}:([^\s@/]{1,256})@[A-Za-z0-9[]/,
    valueGroup: 1,
    confidence: "high",
    placeholder: "PASSWORD",
    example: ex.dbUrl,
    source: "original",
    validator: (m) => {
      const pass = m[1];
      if (isPlaceholder(pass) || pass.length < 3) return null;
      return { reason: "password between ':' and '@' in a URL" };
    },
  },
  {
    id: "auth-header",
    label: "Authorization credential",
    description: "Bearer or Basic credential in an Authorization header.",
    category: "secret",
    group: "generic",
    specificity: "structural",
    pattern: /(?<![A-Za-z])(?:Bearer|Basic)[ \t]{1,3}([A-Za-z0-9._~+/-]{12,4000}={0,2})/,
    valueGroup: 1,
    confidence: "medium",
    keywords: ["authorization", "auth", "header", "curl", "-h "],
    keywordWindow: 60,
    placeholder: "TOKEN",
    example: ex.bearer,
    source: "original",
    validator: (m) => {
      const v = m[1];
      if (isPlaceholder(v)) return null;
      if (m[0].startsWith("Basic")) {
        const dec = b64decode(v);
        return dec && dec.includes(":") ? { reason: "Basic credential decodes to user:password" } : null;
      }
      return shannon(v) >= 3 ? { reason: "Bearer token" } : null;
    },
  },
  {
    id: "secret-assignment",
    label: "Secret value",
    description: "Value assigned to a secret-like key (password=, api_key:, \"token\": …) in .env, JSON, YAML, INI or code.",
    category: "secret",
    group: "generic",
    specificity: "keyword",
    scan: kvScan,
    confidence: "medium",
    placeholder: "SECRET",
    example: ex.kvPassword,
    source: "original; keyword list informed by detect-secrets KeywordDetector (Apache-2.0) and gitleaks generic-api-key (MIT)",
  },
];

function GITLEAKS_PK() {
  return "gitleaks:private-key (MIT), reimplemented as a linear scanner";
}

const ENTROPY_KEYWORDS = ["secret", "key", "token", "passw", "pwd", "api", "auth", "credential", "private", "signature", "sig", "bearer", "salt", "seed", "session", "cookie"];
const HASH_CONTEXT = ["integrity", "sha1", "sha256", "sha512", "sha384", "md5", "checksum", "digest", "commit", "hash", "etag", "resolved", "revision", "rev ", "sha:", "\"sha\"", "fingerprint", "uuid", "guid"];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const entropyRules: Rule[] = [
  {
    id: "high-entropy-base64",
    label: "High-entropy string",
    description: "Random-looking base64/base64url string (20–500 chars). Medium near a secret keyword, otherwise low.",
    category: "secret",
    group: "entropy",
    specificity: "heuristic",
    pattern: /(?<![A-Za-z0-9+/_-])[A-Za-z0-9+/_-]{20,500}={0,2}(?![A-Za-z0-9+/=_-])/,
    confidence: "low",
    placeholder: "SECRET",
    example: ex.entropyNearKeyword,
    source: "original; thresholds informed by detect-secrets Base64HighEntropyString (Apache-2.0)",
    validator: (m, ctx) => {
      const v = m[0];
      const s = m.index;
      if (UUID.test(v) || /^[0-9a-fA-F-]+$/.test(v)) return null; // UUIDs and hex: handled elsewhere
      if (charClasses(v.replace(/[^A-Za-z0-9]/g, "")) < 3) return null; // needs upper, lower and digits
      if (/^[a-z]+(?:[A-Z][a-z]+){2,}\d{0,3}$/.test(v)) return null; // camelCase identifiers
      if (/[/-]/.test(v) && v.split(/[/-]/).every((seg) => /^[A-Za-z]{0,20}\d{0,4}$/.test(seg))) return null; // paths, slugs
      const before = ctx.text.slice(Math.max(0, s - 32), s).toLowerCase();
      if (/base64,\s{0,2}$/.test(before) || /data:[a-z]{1,20}\/[a-z0-9.+-]{1,40};/.test(before)) return null; // data: URIs
      if (/sha(?:1|256|384|512)-$/.test(before)) return null; // SRI / lockfile integrity
      if (ctx.near(s, s + v.length, HASH_CONTEXT, 40)) return null;
      const len = v.replace(/=+$/, "").length;
      const threshold = Math.min(4.5, 0.85 * Math.log2(len));
      const h = shannon(v);
      if (h < threshold) return null;
      if (ctx.near(s, s + v.length, ENTROPY_KEYWORDS, 40)) {
        return { confidence: "medium", reason: `random-looking (entropy ${h.toFixed(1)} bits/char) next to a secret keyword` };
      }
      return { confidence: "low", reason: `random-looking (entropy ${h.toFixed(1)} bits/char), no keyword nearby` };
    },
  },
  {
    id: "high-entropy-hex",
    label: "High-entropy hex string",
    description: "32–128 hex chars. Medium near a secret keyword; git SHAs, hashes and lockfile digests are skipped.",
    category: "secret",
    group: "entropy",
    specificity: "heuristic",
    pattern: /(?<![A-Za-z0-9_-])[0-9a-fA-F]{32,128}(?![A-Za-z0-9_-])/,
    confidence: "low",
    placeholder: "SECRET",
    example: () => "client_secret = " + "9f86d081884c7d659a2feaa0c55ad015",
    source: "original; thresholds informed by detect-secrets HexHighEntropyString (Apache-2.0)",
    validator: (m, ctx) => {
      const v = m[0];
      const s = m.index;
      if (!/[a-f]/i.test(v) || !/\d/.test(v)) return null;
      if (ctx.near(s, s + v.length, HASH_CONTEXT, 40)) return null;
      const h = shannon(v.toLowerCase());
      if (h < 3.0) return null;
      if (ctx.near(s, s + v.length, ENTROPY_KEYWORDS, 40)) return { confidence: "medium", reason: "hex string next to a secret keyword" };
      // 40/64 hex without a keyword is almost always a git SHA or a SHA-256: not worth even a low flag.
      if (v.length === 40 || v.length === 64) return null;
      return { confidence: "low", reason: "long hex string, no keyword nearby" };
    },
  },
];
