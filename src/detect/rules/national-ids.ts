/**
 * National identifiers, tagged by region so users can toggle them.
 *
 * To add a region: append a Rule with `group: "national_id"` and `region: "<ISO code>"`
 * to NATIONAL_ID_RULES (or call registerNationalIdRule at start-up), give it a
 * validator, an example builder and tests. NATIONAL_ID_REGIONS updates itself,
 * and the Settings panel lists it automatically.
 */
import { ex } from "../examples";
import { ninoOk, ssnOk } from "../validators/structure";
import type { Rule } from "../types";

const SSN_KW = ["ssn", "social security", "soc sec", "ss#", "ss #", "taxpayer", "tin"];
const NINO_KW = ["national insurance", "ni number", "ni no", "nino", "nin:", "ni:"];

export const NATIONAL_ID_RULES: Rule[] = [
  {
    id: "us-ssn",
    label: "US Social Security number",
    description: "US SSN. Rejects invalid ranges (000, 666, 9xx area; 00 group; 0000 serial). Bare 9 digits need a keyword.",
    category: "pii",
    group: "national_id",
    region: "US",
    specificity: "structural",
    pattern: /(?<![\d-])(\d{3})([- ]?)(\d{2})\2(\d{4})(?![\d-])/,
    confidence: "medium",
    placeholder: "SSN",
    example: ex.ssn,
    source: "original (SSA SSN randomization rules)",
    validator: (m, ctx) => {
      const digits = m[1] + m[3] + m[4];
      if (!ssnOk(digits)) return null;
      const kw = ctx.near(m.index, m.index + m[0].length, SSN_KW, 40);
      if (kw) return { confidence: "high", reason: "valid SSN ranges, next to an SSN keyword" };
      if (m[2] === "-") return { confidence: "medium", reason: "valid SSN ranges in NNN-NN-NNNN form" };
      return null; // bare digits or spaces without a keyword: too many false positives
    },
  },
  {
    id: "uk-nino",
    label: "UK National Insurance number",
    description: "UK NINO: valid prefix letters (HMRC rules), 6 digits, suffix A–D.",
    category: "pii",
    group: "national_id",
    region: "GB",
    specificity: "structural",
    pattern: /\b[A-CEGHJ-PR-TW-Z][A-CEGHJ-NPR-TW-Z] ?\d{2} ?\d{2} ?\d{2} ?[A-D]\b/,
    confidence: "medium",
    placeholder: "NINO",
    example: ex.nino,
    source: "original (HMRC NIM39110)",
    validator: (m, ctx) => {
      if (!ninoOk(m[0])) return null;
      const kw = ctx.near(m.index, m.index + m[0].length, NINO_KW, 40);
      return kw ? { confidence: "high", reason: "valid NINO format, next to a keyword" } : { reason: "valid NINO format" };
    },
  },
];

export function registerNationalIdRule(rule: Rule): void {
  if (rule.group !== "national_id" || !rule.region) throw new Error("National ID rules need group 'national_id' and a region");
  if (NATIONAL_ID_RULES.some((r) => r.id === rule.id)) throw new Error(`Duplicate rule id ${rule.id}`);
  NATIONAL_ID_RULES.push(rule);
}

export function nationalIdRegions(): string[] {
  return [...new Set(NATIONAL_ID_RULES.map((r) => r.region!))];
}
