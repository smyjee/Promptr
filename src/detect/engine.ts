/**
 * detect(text, options) → findings. Pure and synchronous: no DOM, network,
 * storage or logging. Runs inside a Web Worker in the app (see worker.ts),
 * and directly in unit tests.
 */
import { resolveOverlaps, type Ranked } from "./overlap";
import { allRules, CUSTOM_RULE_ID } from "./registry";
import {
  DEFAULT_GROUPS,
  MAX_INPUT_BYTES,
  type Confidence,
  type DetectOptions,
  type DetectResult,
  type Finding,
  type RawMatch,
  type Rule,
  type RuleContext,
} from "./types";

export const KEYWORD_WINDOW = 40;
export const DEFAULT_TIME_BUDGET_MS = 3000;
/** Upper bound on matches one rule may produce, to bound memory. */
export const MAX_MATCHES_PER_RULE = 20000;
export const MAX_CUSTOM_TERMS = 200;
export const MAX_TERM_LENGTH = 200;

export class InputTooLargeError extends Error {
  constructor(public readonly bytes: number) {
    super(`Input is ${bytes} bytes; the limit is ${MAX_INPUT_BYTES}.`);
    this.name = "InputTooLargeError";
  }
}

export function utf8Bytes(text: string): number {
  // Avoids allocating a full encoded copy of a large input.
  let n = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xd800 && c <= 0xdbff) {
      n += 4;
      i++;
    } else n += 3;
  }
  return n;
}

const compiled = new WeakMap<Rule, RegExp>();
function regexFor(rule: Rule): RegExp {
  let re = compiled.get(rule);
  if (!re) {
    const p = rule.pattern!;
    const flags = new Set((p.flags + "gd").split(""));
    flags.delete("y");
    re = new RegExp(p.source, [...flags].join(""));
    compiled.set(rule, re);
  }
  re.lastIndex = 0;
  return re;
}

const BUMP: Record<Confidence, Confidence> = { low: "medium", medium: "high", high: "high" };

export function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
}

/** Builds the custom-term rule from the user's terms (literal, case-insensitive, Unicode word boundaries). */
export function customTermRule(terms: readonly string[]): Rule | null {
  const clean = [...new Set(terms.map((t) => t.trim()).filter((t) => t.length >= 2 && t.length <= MAX_TERM_LENGTH))]
    .slice(0, MAX_CUSTOM_TERMS)
    .sort((a, b) => b.length - a.length); // longest first, so "Acme Corp" beats "Acme"
  if (clean.length === 0) return null;
  // A single alternation of escaped literals: linear, no nested quantifiers.
  const body = clean.map(escapeRegExp).join("|");
  return {
    id: CUSTOM_RULE_ID,
    label: "Custom term",
    description: "One of your own sensitive terms (case-insensitive, whole words).",
    category: "custom",
    group: "custom",
    specificity: "structural",
    pattern: new RegExp(`(?<![\\p{L}\\p{N}_])(?:${body})(?![\\p{L}\\p{N}_])`, "iu"),
    confidence: "high",
    placeholder: "TERM",
    example: () => "Project Bluebird",
    source: "your settings",
    validator: () => ({ reason: "matches one of your custom terms" }),
  };
}

function makeContext(text: string, options: DetectOptions, deadline: number, now: () => number): RuleContext {
  return {
    text,
    options: { region: "US", skipPrivateIps: true, ...options },
    expired: () => now() > deadline,
    near(start, end, keywords, window = KEYWORD_WINDOW) {
      const lineStart = text.lastIndexOf("\n", start - 1) + 1;
      let lineEnd = text.indexOf("\n", end);
      if (lineEnd < 0) lineEnd = text.length;
      const lo = Math.max(lineStart, start - window);
      const hi = Math.min(lineEnd, end + window);
      const around = (text.slice(lo, start) + " " + text.slice(end, hi)).toLowerCase();
      return keywords.some((k) => around.includes(k.toLowerCase()));
    },
  };
}

function* regexMatches(rule: Rule, text: string, ctx: RuleContext): Generator<RawMatch> {
  const re = regexFor(rule);
  let m: RegExpExecArray | null;
  let count = 0;
  while ((m = re.exec(text)) !== null) {
    if (m[0].length === 0) {
      re.lastIndex++;
      continue;
    }
    if ((++count & 255) === 0 && ctx.expired()) return;
    let start = m.index;
    let end = m.index + m[0].length;
    if (rule.valueGroup !== undefined) {
      const span = m.indices?.[rule.valueGroup];
      if (!span) continue;
      [start, end] = span;
    }
    const window = rule.keywordWindow ?? KEYWORD_WINDOW;
    const hasKw = rule.keywords ? ctx.near(start, end, rule.keywords, window) : false;
    if (rule.requireKeyword && !hasKw) continue;
    const outcome = rule.validator ? rule.validator(m, ctx) : {};
    if (!outcome) continue;
    let confidence = outcome.confidence ?? rule.confidence;
    if (hasKw && !rule.requireKeyword && outcome.confidence === undefined) confidence = BUMP[confidence];
    const s = outcome.start !== undefined ? m.index + outcome.start : start;
    const e = outcome.end !== undefined ? m.index + outcome.end : end;
    yield { start: s, end: e, outcome: { ...outcome, confidence } };
  }
}

export function selectRules(options: DetectOptions): Rule[] {
  const groups = new Set(options.groups ?? DEFAULT_GROUPS);
  const regions = options.idRegions ? new Set(options.idRegions) : null;
  const rules = allRules().filter((r) => {
    if (!groups.has(r.group)) return false;
    if (r.group === "national_id" && regions && !regions.has(r.region!)) return false;
    return true;
  });
  if (groups.has("custom")) {
    const custom = customTermRule(options.customTerms ?? []);
    if (custom) rules.push(custom);
  }
  return rules;
}

export function detect(text: string, options: DetectOptions = {}): DetectResult {
  const bytes = utf8Bytes(text);
  if (bytes > MAX_INPUT_BYTES) throw new InputTooLargeError(bytes);
  const now = options.now ?? (() => performance.now());
  const deadline = now() + (options.timeBudgetMs ?? DEFAULT_TIME_BUDGET_MS);
  const ctx = makeContext(text, options, deadline, now);
  const allow = new Set((options.allowlist ?? []).map((v) => v.trim().toLowerCase()).filter(Boolean));
  const includeLow = options.includeLow ?? false;

  const candidates: Ranked[] = [];
  const skippedRules: string[] = [];
  const rules = selectRules(options);

  rules.forEach((rule, order) => {
    if (ctx.expired()) {
      skippedRules.push(rule.id);
      return;
    }
    const source = rule.scan ? rule.scan(text, ctx) : regexMatches(rule, text, ctx);
    let n = 0;
    for (const raw of source) {
      if (++n > MAX_MATCHES_PER_RULE) break;
      const confidence = raw.outcome?.confidence ?? rule.confidence;
      if (confidence === "low" && !includeLow) continue;
      if (raw.end <= raw.start) continue;
      const value = text.slice(raw.start, raw.end);
      if (allow.has(value.trim().toLowerCase())) continue;
      candidates.push({
        type: rule.id,
        label: rule.label,
        category: rule.category,
        group: rule.group,
        start: raw.start,
        end: raw.end,
        value,
        confidence,
        reason: raw.outcome?.reason ?? rule.description,
        placeholder: rule.placeholder,
        specificity: rule.specificity,
        order,
      });
    }
    if (ctx.expired()) skippedRules.push(rule.id);
  });

  const findings: Finding[] = resolveOverlaps(candidates).map(
    ({ specificity: _s, order: _o, ...f }) => f,
  );
  return { findings, partial: skippedRules.length > 0, skippedRules: [...new Set(skippedRules)] };
}
