/**
 * EXPERIMENTAL, LOW CONFIDENCE, OFF BY DEFAULT.
 *
 * Names, street addresses and dates of birth cannot be detected reliably with
 * patterns: these rules only catch the most obvious, keyword-led cases and will
 * miss most real ones. The UI says so wherever they can be turned on.
 */
import { ex } from "../examples";
import type { Rule } from "../types";

const MONTH = "(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]{0,6}";
const DATE = `(?:\\d{1,2}[/.-]\\d{1,2}[/.-](?:19|20)\\d{2}|(?:19|20)\\d{2}-\\d{2}-\\d{2}|\\d{1,2} ${MONTH},? (?:19|20)\\d{2}|${MONTH} \\d{1,2},? (?:19|20)\\d{2})`;

const NOT_NAMES = new Set(["Team", "All", "There", "Everyone", "Sir", "Madam", "Folks", "Guys", "Both", "Again", "Hiring", "Customer", "Support", "Claude", "Copilot", "ChatGPT"]);

export const experimentalRules: Rule[] = [
  {
    id: "date-of-birth",
    label: "Date of birth",
    description: "A date next to DOB / born / date of birth. Experimental.",
    category: "pii",
    group: "experimental",
    experimental: true,
    specificity: "keyword",
    pattern: new RegExp(`(?<!\\d)${DATE}(?!\\d)`, "i"),
    confidence: "low",
    keywords: ["dob", "d.o.b", "date of birth", "born", "birthday", "birth date", "birthdate"],
    requireKeyword: true,
    placeholder: "DOB",
    example: ex.dob,
    source: "original",
    validator: () => ({ confidence: "low", reason: "date next to a date-of-birth keyword (experimental)" }),
  },
  {
    id: "street-address",
    label: "Street address",
    description: "House number + capitalised words + street suffix. Experimental: misses most addresses.",
    category: "pii",
    group: "experimental",
    experimental: true,
    specificity: "heuristic",
    pattern:
      /\b\d{1,5}[A-Za-z]? [A-Z][A-Za-z' ]{1,60}? (?:Street|St|Avenue|Ave|Road|Rd|Lane|Ln|Drive|Dr|Boulevard|Blvd|Court|Ct|Way|Place|Pl|Close|Crescent|Terrace|Square|Sq|Gardens|Grove|Parkway|Pkwy)\b\.?/,
    confidence: "low",
    placeholder: "ADDRESS",
    example: ex.address,
    source: "original",
    validator: () => ({ confidence: "low", reason: "looks like a street address (experimental)" }),
  },
  {
    id: "person-name",
    label: "Person name",
    description: "Capitalised name after Dear / Hi / Name: / Regards. Experimental: names cannot be detected reliably.",
    category: "pii",
    group: "experimental",
    experimental: true,
    specificity: "heuristic",
    pattern:
      /(?:\b(?:Dear|Hi|Hello|Hey|Thanks|Regards|Cheers|Sincerely|Name|Contact|From|To|Customer|Patient|Employee)[,:]?[ \t]{1,3})([A-Z][a-z]{1,20}(?: [A-Z][a-z]{1,20})?(?: [A-Z][a-z]{1,20})?)\b/,
    valueGroup: 1,
    confidence: "low",
    placeholder: "NAME",
    example: ex.name,
    source: "original",
    validator: (m) => {
      const first = m[1].split(" ")[0];
      if (NOT_NAMES.has(first)) return null;
      return { confidence: "low", reason: "capitalised words after a greeting or Name: (experimental)" };
    },
  },
];
