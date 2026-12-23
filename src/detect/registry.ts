/**
 * The rule registry: every detector, in one ordered, declarative list.
 * Order matters only as the final tie-breaker in overlap resolution.
 *
 * Add a rule: put it in the right rules/*.ts file with id, label, description,
 * category, group, specificity, pattern (or scan), validator, confidence,
 * placeholder, example() and source. Then add tests (see README "Add a detector")
 * and run `npm run docs:detectors` to refresh docs/DETECTORS.md.
 */
import { experimentalRules } from "./rules/experimental";
import { entropyRules, genericRules } from "./rules/generic";
import { NATIONAL_ID_RULES } from "./rules/national-ids";
import { networkRules, piiRules } from "./rules/pii";
import { cloudRules, devPlatformRules } from "./rules/providers";
import type { Rule } from "./types";

export function allRules(): Rule[] {
  return [
    ...cloudRules,
    ...devPlatformRules,
    ...genericRules,
    ...piiRules,
    ...NATIONAL_ID_RULES,
    ...networkRules,
    ...entropyRules,
    ...experimentalRules,
  ];
}

export const CUSTOM_RULE_ID = "custom-term";
