/** Public API of the detection engine. Framework-free and pure. */
export { detect, customTermRule, InputTooLargeError, utf8Bytes, KEYWORD_WINDOW, MAX_CUSTOM_TERMS } from "./engine";
export { allRules } from "./registry";
export { nationalIdRegions, registerNationalIdRule } from "./rules/national-ids";
export * from "./types";
