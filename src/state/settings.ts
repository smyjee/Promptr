/**
 * User settings and the ONLY code that touches localStorage.
 *
 * Saved only when the user ticks "Remember my settings on this device", and
 * then only the non-sensitive fields in PersistedSettings. Custom terms and the
 * allowlist are never saved: the terms themselves can be sensitive. Input
 * text, findings, outputs and the restore mapping are never saved.
 */
import type { RuleGroup } from "../detect/types";
import type { RedactionStyle } from "../redact/session";

export type Theme = "light" | "dark";

export const TOGGLE_GROUPS: { id: RuleGroup; label: string; hint: string }[] = [
  { id: "cloud", label: "Cloud & AI keys", hint: "AWS, Google, Azure, OpenAI, Anthropic, Hugging Face" },
  { id: "devplatform", label: "Developer platforms", hint: "GitHub, GitLab, npm, PyPI, Slack, Stripe, Twilio, SendGrid, Discord" },
  { id: "generic", label: "Generic secrets", hint: "JWTs, private keys, passwords in URLs, password= / token: values" },
  { id: "entropy", label: "Random-looking strings", hint: "High-entropy strings near words like secret or key" },
  { id: "email", label: "Email addresses", hint: "" },
  { id: "phone", label: "Phone numbers", hint: "Validated for the region below" },
  { id: "card", label: "Payment cards", hint: "Luhn checksum + card ranges" },
  { id: "iban", label: "IBANs", hint: "Country length + mod-97 check" },
  { id: "national_id", label: "National ID numbers", hint: "Regions below" },
  { id: "network", label: "IP and MAC addresses", hint: "" },
  { id: "custom", label: "Your custom terms", hint: "" },
  { id: "experimental", label: "Experimental: names, street addresses, dates of birth", hint: "Low confidence: misses most real names and addresses" },
];

export const PHONE_REGIONS: { code: string; name: string }[] = [
  { code: "US", name: "United States / Canada (+1)" },
  { code: "GB", name: "United Kingdom (+44)" },
  { code: "IE", name: "Ireland (+353)" },
  { code: "IN", name: "India (+91)" },
  { code: "AU", name: "Australia (+61)" },
  { code: "NZ", name: "New Zealand (+64)" },
  { code: "DE", name: "Germany (+49)" },
  { code: "FR", name: "France (+33)" },
  { code: "ES", name: "Spain (+34)" },
  { code: "IT", name: "Italy (+39)" },
  { code: "NL", name: "Netherlands (+31)" },
  { code: "SE", name: "Sweden (+46)" },
  { code: "CH", name: "Switzerland (+41)" },
  { code: "SG", name: "Singapore (+65)" },
  { code: "ZA", name: "South Africa (+27)" },
  { code: "BR", name: "Brazil (+55)" },
  { code: "MX", name: "Mexico (+52)" },
  { code: "JP", name: "Japan (+81)" },
  { code: "AE", name: "United Arab Emirates (+971)" },
];

export const ID_REGIONS: { code: string; name: string }[] = [
  { code: "US", name: "US Social Security number" },
  { code: "GB", name: "UK National Insurance number" },
];

export const IDLE_OPTIONS = [0, 5, 15, 30, 60] as const;
export type IdleMinutes = (typeof IDLE_OPTIONS)[number];

export interface Settings {
  groups: RuleGroup[];
  region: string;
  idRegions: string[];
  skipPrivateIps: boolean;
  includeLow: boolean;
  style: RedactionStyle;
  idleMinutes: IdleMinutes;
  theme: Theme | null;
  remember: boolean;
  /** In memory only. Never persisted. */
  customTerms: string[];
  /** In memory only. Never persisted. */
  allowlist: string[];
}

export type PersistedSettings = Omit<Settings, "customTerms" | "allowlist" | "remember">;

export const STORAGE_KEY = "promptr.settings.v1";

export const DEFAULT_SETTINGS: Settings = {
  groups: ["cloud", "devplatform", "generic", "entropy", "email", "phone", "card", "iban", "national_id", "network", "custom"],
  region: "US",
  idRegions: ["US", "GB"],
  skipPrivateIps: true,
  includeLow: false,
  style: "placeholder",
  idleMinutes: 30,
  theme: null,
  remember: false,
  customTerms: [],
  allowlist: [],
};

const STYLES: RedactionStyle[] = ["placeholder", "mask", "fake"];
const ALL_GROUPS = TOGGLE_GROUPS.map((g) => g.id);

/** Strict parse: anything unexpected falls back to the default for that field. */
export function parsePersisted(raw: unknown): Partial<PersistedSettings> {
  if (typeof raw !== "object" || raw === null) return {};
  const o = raw as Record<string, unknown>;
  const out: Partial<PersistedSettings> = {};
  if (Array.isArray(o.groups)) out.groups = o.groups.filter((g): g is RuleGroup => ALL_GROUPS.includes(g as RuleGroup));
  if (typeof o.region === "string" && PHONE_REGIONS.some((r) => r.code === o.region)) out.region = o.region;
  if (Array.isArray(o.idRegions)) out.idRegions = o.idRegions.filter((r): r is string => ID_REGIONS.some((x) => x.code === r));
  if (typeof o.skipPrivateIps === "boolean") out.skipPrivateIps = o.skipPrivateIps;
  if (typeof o.includeLow === "boolean") out.includeLow = o.includeLow;
  if (STYLES.includes(o.style as RedactionStyle)) out.style = o.style as RedactionStyle;
  if (IDLE_OPTIONS.includes(o.idleMinutes as IdleMinutes)) out.idleMinutes = o.idleMinutes as IdleMinutes;
  if (o.theme === "light" || o.theme === "dark") out.theme = o.theme;
  return out;
}

export function loadSettings(storage: Pick<Storage, "getItem"> | null = safeStorage()): Settings {
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...parsePersisted(JSON.parse(raw)), remember: true };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

/** Saves only the non-sensitive subset, and only if remember is on; otherwise removes anything saved. */
export function saveSettings(s: Settings, storage: Pick<Storage, "setItem" | "removeItem"> | null = safeStorage()): void {
  try {
    if (!storage) return;
    if (!s.remember) {
      storage.removeItem(STORAGE_KEY);
      return;
    }
    const persisted: PersistedSettings = {
      groups: s.groups,
      region: s.region,
      idRegions: s.idRegions,
      skipPrivateIps: s.skipPrivateIps,
      includeLow: s.includeLow,
      style: s.style,
      idleMinutes: s.idleMinutes,
      theme: s.theme,
    };
    storage.setItem(STORAGE_KEY, JSON.stringify(persisted));
  } catch {
    /* storage blocked or full: settings simply aren't remembered */
  }
}

function safeStorage(): Storage | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}
