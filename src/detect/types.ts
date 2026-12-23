/**
 * Public types for the detection engine. The engine is pure: no DOM, no
 * network, no storage. Matched values live only in memory inside Finding
 * objects and must never be logged, persisted or sent anywhere.
 */

export type Category = "secret" | "pii" | "custom";
export type Confidence = "high" | "medium" | "low";

/** Groups shown as toggles in Settings. Each rule belongs to exactly one. */
export type RuleGroup =
  | "cloud"
  | "devplatform"
  | "generic"
  | "entropy"
  | "email"
  | "phone"
  | "card"
  | "iban"
  | "national_id"
  | "network"
  | "experimental"
  | "custom";

/** How specific a rule is. Used to break ties between overlapping findings. */
export type Specificity = "provider" | "structural" | "keyword" | "heuristic";

export interface Finding {
  /** Rule id, e.g. "github-pat". */
  type: string;
  /** Short human label, e.g. "GitHub token". */
  label: string;
  category: Category;
  group: RuleGroup;
  /** UTF-16 offsets into the scanned text: text.slice(start, end) === value. */
  start: number;
  end: number;
  /** The matched value. In memory only. */
  value: string;
  confidence: Confidence;
  /** Plain-language reason it was flagged, e.g. "GitHub prefix + valid CRC32 checksum". */
  reason: string;
  /** Placeholder stem, e.g. "GITHUB_TOKEN" → "[GITHUB_TOKEN_1]". */
  placeholder: string;
}

export interface DetectOptions {
  /** Rule groups to run. Defaults to DEFAULT_GROUPS. */
  groups?: readonly RuleGroup[];
  /** ISO 3166-1 alpha-2 region for phone parsing, e.g. "US", "GB". */
  region?: string;
  /** National-ID regions to run, e.g. ["US", "GB"]. */
  idRegions?: readonly string[];
  /** Skip private, loopback and link-local IPs. Default true. */
  skipPrivateIps?: boolean;
  /** Include low-confidence findings (entropy without keyword etc.). Default false. */
  includeLow?: boolean;
  /** User's own sensitive terms. */
  customTerms?: readonly string[];
  /** Values never to flag (exact, case-insensitive). */
  allowlist?: readonly string[];
  /** Total time budget for one scan, in ms. Default 3000. */
  timeBudgetMs?: number;
  /** Injected clock, for tests. */
  now?: () => number;
}

export interface DetectResult {
  findings: Finding[];
  /** True when some rules were skipped because the time budget ran out. */
  partial: boolean;
  /** Ids of rules skipped because of the time budget. */
  skippedRules: string[];
}

/** Context passed to validators. */
export interface RuleContext {
  text: string;
  options: Required<Pick<DetectOptions, "region" | "skipPrivateIps">> & DetectOptions;
  /** True if any keyword appears (case-insensitive) on the same line within `window` chars of [start, end). */
  near(start: number, end: number, keywords: readonly string[], window?: number): boolean;
  /** True once the scan's time budget has run out. Scanners should check it in long loops. */
  expired(): boolean;
}

/** A validator returns null to reject, or an outcome that can adjust the finding. */
export interface ValidationOutcome {
  confidence?: Confidence;
  reason?: string;
  /** Narrow the finding to a sub-range of the match (offsets relative to match start). */
  start?: number;
  end?: number;
}

export type Validator = (match: RegExpExecArray, ctx: RuleContext) => ValidationOutcome | null | false;

/**
 * A declarative detection rule. See docs/DETECTORS.md (generated from these).
 *
 * Patterns MUST be ReDoS-safe: bounded quantifiers, no nested quantifiers,
 * no ambiguous alternation under a repeat. They are compiled with the "g"
 * flag (plus any flags given). src/detect/redos.test.ts checks every pattern.
 */
export interface Rule {
  id: string;
  label: string;
  description: string;
  category: Category;
  group: RuleGroup;
  specificity: Specificity;
  /** Regex source, or a custom scanner for things regex can't do linearly (e.g. PEM blocks). */
  pattern?: RegExp;
  scan?: (text: string, ctx: RuleContext) => Iterable<RawMatch>;
  /** Index of the capture group holding the secret, if not the whole match. */
  valueGroup?: number;
  validator?: Validator;
  /** Base confidence when the validator doesn't override it. */
  confidence: Confidence;
  /** Keywords that raise confidence one step when found within KEYWORD_WINDOW chars. */
  keywords?: readonly string[];
  /** If set, the rule only fires when one of `keywords` is nearby. */
  requireKeyword?: boolean;
  /** Keyword search window in chars (default KEYWORD_WINDOW = 40). */
  keywordWindow?: number;
  /** Off unless the user turns it on (experimental rules). */
  experimental?: boolean;
  /** Placeholder stem. */
  placeholder: string;
  /** Builds a fake-but-matching example at runtime (keeps literal tokens out of the repo). */
  example: () => string;
  /** Where the pattern comes from, e.g. "gitleaks:github-pat (MIT)" or "original". */
  source: string;
  /** For national IDs: the region it applies to. */
  region?: string;
}

/** A match produced by a custom scanner. */
export interface RawMatch {
  start: number;
  end: number;
  outcome?: ValidationOutcome;
}

export const DEFAULT_GROUPS: readonly RuleGroup[] = [
  "cloud",
  "devplatform",
  "generic",
  "entropy",
  "email",
  "phone",
  "card",
  "iban",
  "national_id",
  "network",
  "custom",
];

export const MAX_INPUT_BYTES = 500 * 1024;
