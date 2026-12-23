/** Checksum validators. All pure, no allocation of the input beyond small slices. */

/** Luhn (mod 10) over a digit string. */
export function luhn(digits: string): boolean {
  if (!/^\d{2,19}$/.test(digits)) return false;
  let sum = 0;
  let dbl = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48;
    if (dbl) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    dbl = !dbl;
  }
  return sum % 10 === 0;
}

let crcTable: Uint32Array | null = null;
function table(): Uint32Array {
  if (crcTable) return crcTable;
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  crcTable = t;
  return t;
}

/** CRC32 (IEEE) of an ASCII string. */
export function crc32(s: string): number {
  const t = table();
  let c = 0xffffffff;
  for (let i = 0; i < s.length; i++) c = t[(c ^ s.charCodeAt(i)) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const B62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

/** Base62-encode a number, left-padded with "0" to `width`. */
export function base62(n: number, width: number): string {
  let out = "";
  let v = n;
  while (v > 0) {
    out = B62[v % 62] + out;
    v = Math.floor(v / 62);
  }
  return out.padStart(width, "0");
}

/**
 * GitHub (and npm) token checksum: the last 6 chars are base62(CRC32(body))
 * where body is the 30 random chars after the prefix.
 * Format published by GitHub: "Behind GitHub's new authentication token formats" (2021).
 */
export function githubChecksumOk(token: string): boolean {
  const us = token.indexOf("_");
  if (us < 0) return false;
  const rest = token.slice(us + 1);
  if (rest.length !== 36) return false;
  const body = rest.slice(0, 30);
  const check = rest.slice(30);
  return base62(crc32(body), 6) === check;
}

/** Country → IBAN length (ISO 13616 registry, SWIFT). */
export const IBAN_LENGTHS: Readonly<Record<string, number>> = {
  AD: 24, AE: 23, AL: 28, AT: 20, AZ: 28, BA: 20, BE: 16, BG: 22, BH: 22, BI: 27, BR: 29, BY: 28,
  CH: 21, CR: 22, CY: 28, CZ: 24, DE: 22, DJ: 27, DK: 18, DO: 28, EE: 20, EG: 29, ES: 24, FI: 18,
  FK: 18, FO: 18, FR: 27, GB: 22, GE: 22, GI: 23, GL: 18, GR: 27, GT: 28, HR: 21, HU: 28, IE: 22,
  IL: 23, IQ: 23, IS: 26, IT: 27, JO: 30, KW: 30, KZ: 20, LB: 28, LC: 32, LI: 21, LT: 20, LU: 20,
  LV: 21, LY: 25, MC: 27, MD: 24, ME: 22, MK: 19, MN: 20, MR: 27, MT: 31, MU: 30, NI: 28, NL: 18,
  NO: 15, OM: 23, PK: 24, PL: 28, PS: 29, PT: 25, QA: 29, RO: 24, RS: 22, RU: 33, SA: 24, SC: 31,
  SD: 18, SE: 24, SI: 19, SK: 24, SM: 27, SO: 23, ST: 25, SV: 28, TL: 23, TN: 24, TR: 26, UA: 29,
  VA: 22, VG: 24, XK: 20, YE: 30,
};

/** ISO 7064 mod 97-10 check for an IBAN (spaces removed, upper-case). */
export function ibanOk(raw: string): boolean {
  const iban = raw.replace(/ /g, "").toUpperCase();
  const len = IBAN_LENGTHS[iban.slice(0, 2)];
  if (!len || iban.length !== len || !/^[A-Z]{2}\d{2}[A-Z0-9]+$/.test(iban)) return false;
  const rearranged = iban.slice(4) + iban.slice(0, 4);
  let rem = 0;
  for (let i = 0; i < rearranged.length; i++) {
    const code = rearranged.charCodeAt(i);
    const val = code >= 65 ? String(code - 55) : rearranged[i];
    for (let j = 0; j < val.length; j++) rem = (rem * 10 + (val.charCodeAt(j) - 48)) % 97;
  }
  return rem === 1;
}

/** Compute IBAN check digits for a country + BBAN (used to build test fixtures and fakes). */
export function ibanWithCheck(country: string, bban: string): string {
  const base = bban + country + "00";
  let rem = 0;
  for (let i = 0; i < base.length; i++) {
    const code = base.charCodeAt(i);
    const val = code >= 65 ? String(code - 55) : base[i];
    for (let j = 0; j < val.length; j++) rem = (rem * 10 + (val.charCodeAt(j) - 48)) % 97;
  }
  const check = String(98 - rem).padStart(2, "0");
  return country + check + bban;
}

/** Make a digit string pass Luhn by choosing the final digit. */
export function withLuhnDigit(prefixDigits: string): string {
  for (let d = 0; d <= 9; d++) {
    if (luhn(prefixDigits + d)) return prefixDigits + d;
  }
  return prefixDigits + "0";
}
