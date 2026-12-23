/** Structural validators: decoding, entropy, network ranges, national IDs. */

/** Decode base64 or base64url to a binary string, or null if invalid. Never throws. */
export function b64decode(s: string): string | null {
  let t = s.replace(/-/g, "+").replace(/_/g, "/");
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(t)) return null;
  t = t.replace(/=+$/, "");
  if (t.length % 4 === 1) return null;
  t += "=".repeat((4 - (t.length % 4)) % 4);
  try {
    return atob(t);
  } catch {
    return null;
  }
}

/** JWT header check: base64url JSON object with a string "alg". */
export function jwtHeaderOk(segment: string): boolean {
  const raw = b64decode(segment);
  if (raw === null) return false;
  try {
    const obj: unknown = JSON.parse(raw);
    return typeof obj === "object" && obj !== null && typeof (obj as { alg?: unknown }).alg === "string";
  } catch {
    return false;
  }
}

/** Shannon entropy in bits per character. */
export function shannon(s: string): number {
  if (s.length === 0) return 0;
  const counts = new Map<string, number>();
  for (const ch of s) counts.set(ch, (counts.get(ch) ?? 0) + 1);
  let h = 0;
  for (const c of counts.values()) {
    const p = c / s.length;
    h -= p * Math.log2(p);
  }
  return h;
}

/** Character classes present (lower, upper, digit, symbol). */
export function charClasses(s: string): number {
  let n = 0;
  if (/[a-z]/.test(s)) n++;
  if (/[A-Z]/.test(s)) n++;
  if (/\d/.test(s)) n++;
  if (/[^A-Za-z0-9]/.test(s)) n++;
  return n;
}

export function parseIpv4(s: string): number[] | null {
  const parts = s.split(".");
  if (parts.length !== 4) return null;
  const out: number[] = [];
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p) || (p.length > 1 && p[0] === "0")) return null;
    const n = Number(p);
    if (n > 255) return null;
    out.push(n);
  }
  return out;
}

/**
 * Private (RFC 1918), loopback, link-local, CGNAT, unspecified, multicast or reserved.
 * Documentation ranges (TEST-NET) are deliberately treated as public, so examples
 * and fake values built from them are still detected.
 */
export function ipv4IsNonPublic(o: number[]): boolean {
  const [a, b] = o;
  return (
    a === 10 ||
    a === 127 ||
    a === 0 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127) ||
    a >= 224
  );
}

/** Validate IPv6 using the URL parser (no regex). Returns the canonical form or null. */
export function parseIpv6(s: string): string | null {
  if (!s.includes(":") || s.length > 45) return null;
  try {
    const host = new URL(`http://[${s}]/`).hostname;
    return host.slice(1, -1);
  } catch {
    return null;
  }
}

export function ipv6IsNonPublic(canonical: string): boolean {
  const c = canonical.toLowerCase();
  return (
    c === "::1" ||
    c === "::" ||
    c.startsWith("fe8") || c.startsWith("fe9") || c.startsWith("fea") || c.startsWith("feb") ||
    c.startsWith("fc") || c.startsWith("fd") ||
    c.startsWith("::ffff:")
  );
}

/** US SSN validity rules (SSA): area not 000/666/9xx, group not 00, serial not 0000; plus well-known invalids. */
export function ssnOk(digits: string): boolean {
  if (!/^\d{9}$/.test(digits)) return false;
  const area = digits.slice(0, 3);
  const group = digits.slice(3, 5);
  const serial = digits.slice(5);
  if (area === "000" || area === "666" || area[0] === "9") return false;
  if (group === "00" || serial === "0000") return false;
  // Advertising/specimen numbers the SSA has publicly voided.
  if (digits === "078051120" || digits === "219099999" || digits === "123456789") return false;
  return true;
}

/** UK National Insurance number (HMRC NIM39110). */
export function ninoOk(raw: string): boolean {
  const s = raw.replace(/ /g, "").toUpperCase();
  if (!/^[A-Z]{2}\d{6}[A-D]$/.test(s)) return false;
  const p = s.slice(0, 2);
  if (/[DFIQUV]/.test(p[0]) || /[DFIQUVO]/.test(p[1])) return false;
  if (["BG", "GB", "NK", "KN", "TN", "NT", "ZZ"].includes(p)) return false;
  return true;
}

/** IIN ranges for the major networks. Returns the brand or null. */
export function cardBrand(d: string): string | null {
  const n = d.length;
  const p2 = Number(d.slice(0, 2));
  const p3 = Number(d.slice(0, 3));
  const p4 = Number(d.slice(0, 4));
  const p6 = Number(d.slice(0, 6));
  if (d[0] === "4" && (n === 13 || n === 16 || n === 19)) return "Visa";
  if (((p2 >= 51 && p2 <= 55) || (p4 >= 2221 && p4 <= 2720)) && n === 16) return "Mastercard";
  if ((p2 === 34 || p2 === 37) && n === 15) return "American Express";
  if ((p4 === 6011 || p2 === 65 || (p3 >= 644 && p3 <= 649) || (p6 >= 622126 && p6 <= 622925)) && n >= 16 && n <= 19)
    return "Discover";
  if (p4 >= 3528 && p4 <= 3589 && n >= 16 && n <= 19) return "JCB";
  if ((p2 === 36 || p2 === 38 || p2 === 39 || (p3 >= 300 && p3 <= 305)) && n >= 14 && n <= 19) return "Diners Club";
  if (p2 === 62 && n >= 16 && n <= 19) return "UnionPay";
  if ((p4 === 5018 || p4 === 5020 || p4 === 5038 || p4 === 6304 || p4 === 6759 || p4 === 6761 || p4 === 6763) && n >= 12 && n <= 19)
    return "Maestro";
  return null;
}
