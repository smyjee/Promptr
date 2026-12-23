/**
 * Personal data: email, phone, payment cards, IBANs, IP and MAC addresses.
 * Each rule uses a validator (checksum, registry table or parser) to cut false
 * positives. Validator approach informed by Microsoft Presidio (MIT), no code copied.
 */
import { findPhoneNumbersInText, type CountryCode } from "libphonenumber-js/min";
import { ex } from "../examples";
import { ibanOk, luhn } from "../validators/checksums";
import { cardBrand, ipv4IsNonPublic, ipv6IsNonPublic, parseIpv4, parseIpv6 } from "../validators/structure";
import type { RawMatch, Rule, RuleContext } from "../types";

const RESERVED_DOMAIN = /(?:^|\.)(?:example\.(?:com|net|org)|example|test|invalid|localhost)$/i;
const FILE_EXT_TLD = /^(?:png|jpe?g|gif|svg|webp|ico|bmp|js|mjs|cjs|ts|tsx|jsx|css|scss|json|ya?ml|xml|html?|md|txt|pdf|zip|gz|tar|py|rb|go|rs|java|kt|swift|lock|log|map|woff2?|ttf)$/i;

function phoneScan(text: string, ctx: RuleContext): Iterable<RawMatch> {
  const out: RawMatch[] = [];
  const region = ctx.options.region.toUpperCase() as CountryCode;
  // Chunk long inputs so a single call never holds the worker for too long.
  const CHUNK = 64 * 1024;
  const OVERLAP = 64;
  for (let base = 0; base < text.length; base += CHUNK) {
    if (ctx.expired()) break;
    const slice = text.slice(base, base + CHUNK + OVERLAP);
    let found;
    try {
      found = findPhoneNumbersInText(slice, { defaultCountry: region });
    } catch {
      continue;
    }
    for (const f of found) {
      const start = base + f.startsAt;
      const end = base + f.endsAt;
      if (f.startsAt >= CHUNK) continue; // belongs to the next chunk
      const raw = text.slice(start, end);
      const digits = raw.replace(/\D/g, "");
      if (digits.length < 7 || /^(\d)\1+$/.test(digits)) continue;
      if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(raw)) continue; // IPv4
      if (/^\d{4}-\d{2}-\d{2}$/.test(raw) || /^\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}$/.test(raw)) continue; // dates
      const prev = text[start - 1] ?? "";
      const next = text[end] ?? "";
      const intlStart = raw.trimStart().startsWith("+");
      // Part of a token, URL, version or ID. "KEY=+1 …" / "tel:+44 …" are fine for international numbers.
      if ((intlStart ? /[\w./#-]/ : /[\w.:/#=-]/).test(prev) || /[\w/-]/.test(next)) continue;
      if (!f.number.isValid()) continue;
      const intl = raw.trim().startsWith("+");
      const kw = ctx.near(start, end, ["phone", "tel", "mobile", "cell", "call", "whatsapp", "sms", "contact", "fax"], 40);
      out.push({
        start,
        end,
        outcome: {
          confidence: intl || kw ? "high" : "medium",
          reason: `valid ${f.number.country ?? region} number (libphonenumber)${kw ? " next to a phone keyword" : ""}`,
        },
      });
    }
  }
  return out;
}

export const piiRules: Rule[] = [
  {
    id: "email",
    label: "Email address",
    description: "Email address (practical RFC 5322 subset). Reserved example domains are medium.",
    category: "pii",
    group: "email",
    specificity: "structural",
    pattern: /(?<![A-Za-z0-9._%+-])[A-Za-z0-9][A-Za-z0-9._%+-]{0,63}@[A-Za-z0-9][A-Za-z0-9.-]{0,252}\.[A-Za-z]{2,24}(?![A-Za-z0-9-])/,
    confidence: "high",
    placeholder: "EMAIL",
    example: ex.email,
    source: "original",
    validator: (m, ctx) => {
      const v = m[0];
      const at = v.indexOf("@");
      const local = v.slice(0, at);
      const domain = v.slice(at + 1);
      if (domain.includes("..") || /(?:^|\.)-|-(?:\.|$)/.test(domain) || local.endsWith(".")) return null;
      const labels = domain.split(".");
      const tld = labels[labels.length - 1];
      if (labels.length === 2 && FILE_EXT_TLD.test(tld)) return null; // icon@2x.png
      if (local === "git" && ctx.text[m.index + v.length] === ":") return null; // git@github.com:org/repo
      const prev = ctx.text[m.index - 1] ?? "";
      if (prev === ":" || prev === "/") return null; // userinfo in a URL (scheme://user:pass@host, DSNs), not an address
      if (RESERVED_DOMAIN.test(domain)) return { confidence: "medium", reason: "email address at a reserved example domain" };
      return { reason: "email address" };
    },
  },
  {
    id: "phone",
    label: "Phone number",
    description: "Phone number validated with libphonenumber-js for the chosen default region (international numbers always).",
    category: "pii",
    group: "phone",
    specificity: "structural",
    scan: phoneScan,
    confidence: "medium",
    placeholder: "PHONE",
    example: ex.phoneUs,
    source: "libphonenumber-js (MIT)",
  },
  {
    id: "payment-card",
    label: "Payment card number",
    description: "13–19 digit card number with optional spaces/dashes; Luhn checksum plus known IIN ranges.",
    category: "pii",
    group: "card",
    specificity: "structural",
    pattern: /(?<![\d-])\d(?:[ -]?\d){11,18}(?![\d-])/,
    confidence: "high",
    keywords: ["card", "visa", "mastercard", "amex", "cc", "credit", "debit", "payment", "pan"],
    placeholder: "CARD",
    example: ex.card,
    source: "original (ISO/IEC 7812 Luhn + public IIN ranges)",
    validator: (m, ctx) => {
      const raw = m[0];
      const digits = raw.replace(/\D/g, "");
      if (digits.length < 13 || digits.length > 19 || /^(\d)\1+$/.test(digits)) return null;
      if (!luhn(digits)) return null;
      const brand = cardBrand(digits);
      if (!brand) return null;
      const seps = raw.match(/[ -]/g) ?? [];
      if (seps.length > 0 && new Set(seps).size > 1) return null; // mixed separators: not a card
      const groups = raw.split(/[ -]/).map((g) => g.length).join("-");
      const grouped = seps.length === 0 || ["4-4-4-4", "4-6-5", "4-6-4", "4-4-4-4-3", "4-4-4-1", "4-4-5", "4-4-4-3"].includes(groups);
      if (!grouped) return null;
      const kw = ctx.near(m.index, m.index + raw.length, ["card", "visa", "mastercard", "amex", "cc", "credit", "debit", "payment", "pan"], 40);
      const strong = seps.length > 0 || kw;
      return {
        confidence: strong ? "high" : "medium",
        reason: `${brand} number, valid Luhn checksum${seps.length > 0 ? ", card-style grouping" : ""}`,
      };
    },
  },
  {
    id: "iban",
    label: "IBAN",
    description: "International bank account number: country-specific length plus ISO 7064 mod-97 check.",
    category: "pii",
    group: "iban",
    specificity: "structural",
    pattern: /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]){11,30}\b/,
    confidence: "high",
    placeholder: "IBAN",
    example: ex.iban,
    source: "original (ISO 13616 registry lengths, ISO 7064 mod 97-10)",
    validator: (m) => (ibanOk(m[0]) ? { reason: `${m[0].slice(0, 2)} IBAN, correct length and mod-97 check` } : null),
  },
];

export const networkRules: Rule[] = [
  {
    id: "ipv4",
    label: "IPv4 address",
    description: "IPv4 address with valid octets. Private, loopback and link-local ranges skipped by default.",
    category: "pii",
    group: "network",
    specificity: "structural",
    pattern: /(?<![\w.])\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}(?![\w]|\.\d)/,
    confidence: "high",
    placeholder: "IP",
    example: ex.ipv4,
    source: "original",
    validator: (m, ctx) => {
      const o = parseIpv4(m[0]);
      if (!o) return null;
      const s = m.index;
      if (/(?:version|ver|v|release|build)[ :=]{0,3}$/i.test(ctx.text.slice(Math.max(0, s - 12), s))) return null;
      if (ipv4IsNonPublic(o)) {
        if (ctx.options.skipPrivateIps) return null;
        return { confidence: "medium", reason: "private/reserved IPv4 address" };
      }
      return { reason: "public IPv4 address" };
    },
  },
  {
    id: "ipv6",
    label: "IPv6 address",
    description: "IPv6 address, validated by the URL parser. Private/loopback/link-local skipped by default.",
    category: "pii",
    group: "network",
    specificity: "structural",
    pattern: /(?<![\w:.])[0-9A-Fa-f]{0,4}:[0-9A-Fa-f:]{2,38}(?:\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})?(?![\w:])/,
    confidence: "high",
    placeholder: "IP",
    example: ex.ipv6,
    source: "original",
    validator: (m, ctx) => {
      const raw = m[0];
      const groups = raw.split(":").filter(Boolean).length;
      if (groups < 3 && !raw.includes("::")) return null;
      if (groups < 2) return null;
      if (/^\d{1,2}:\d{2}(?::\d{2})?$/.test(raw)) return null; // times
      const canon = parseIpv6(raw);
      if (!canon) return null;
      if (ipv6IsNonPublic(canon)) {
        if (ctx.options.skipPrivateIps) return null;
        return { confidence: "medium", reason: "private/loopback/link-local IPv6 address" };
      }
      return { reason: "IPv6 address" };
    },
  },
  {
    id: "mac-address",
    label: "MAC address",
    description: "MAC address (six hex pairs separated consistently by ':' or '-').",
    category: "pii",
    group: "network",
    specificity: "structural",
    pattern: /(?<![\w:-])[0-9A-Fa-f]{2}([:-])[0-9A-Fa-f]{2}\1[0-9A-Fa-f]{2}\1[0-9A-Fa-f]{2}\1[0-9A-Fa-f]{2}\1[0-9A-Fa-f]{2}(?![\w:-])/,
    confidence: "medium",
    keywords: ["mac", "ether", "hwaddr", "bssid", "device", "wifi", "wlan", "eth0"],
    placeholder: "MAC",
    example: ex.mac,
    source: "original",
    validator: (m) => {
      const hex = m[0].replace(/[:-]/g, "").toLowerCase();
      if (/^(?:0{12}|f{12})$/.test(hex)) return null;
      return { reason: "MAC address format" };
    },
  },
];
