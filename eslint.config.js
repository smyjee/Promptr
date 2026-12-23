import js from "@eslint/js";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";

/** HTML sinks: user text must only ever reach the DOM as text. */
const NO_HTML_SINKS = [
  { selector: "AssignmentExpression[left.property.name=/^(innerHTML|outerHTML|srcdoc)$/]", message: "Never write HTML from strings. Render text through React." },
  { selector: "CallExpression[callee.property.name=/^(insertAdjacentHTML|write|writeln|createContextualFragment|parseFromString|setHTMLUnsafe)$/]", message: "No HTML-string DOM APIs." },
  { selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']", message: "dangerouslySetInnerHTML is banned in this project." },
  { selector: "CallExpression[callee.object.property.name='clipboard'][callee.property.name=/^(read|readText)$/]", message: "Never read the clipboard." },
  { selector: "CallExpression[callee.name='eval'], NewExpression[callee.name='Function']", message: "No dynamic code." },
];

/** Content modules (detection, redaction, state) must not touch the network or storage. */
const NO_IO_GLOBALS = [
  { name: "fetch", message: "Content code never uses the network." },
  { name: "XMLHttpRequest", message: "Content code never uses the network." },
  { name: "WebSocket", message: "Content code never uses the network." },
  { name: "EventSource", message: "Content code never uses the network." },
  { name: "localStorage", message: "Content is never persisted." },
  { name: "sessionStorage", message: "Content is never persisted." },
  { name: "indexedDB", message: "Content is never persisted." },
  { name: "caches", message: "Content is never persisted." },
];

export default tseslint.config(
  { ignores: ["dist", "dist-analytics", "coverage", "node_modules", "test-results", "playwright-report", ".wrangler"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.{ts,tsx}"],
    languageOptions: { globals: { ...globals.browser } },
    plugins: { "react-hooks": reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", destructuredArrayIgnorePattern: "^_" }],
      "no-restricted-syntax": ["error", ...NO_HTML_SINKS],
    },
  },
  {
    files: ["src/**/*.{ts,tsx}", "worker/**/*.ts"],
    ignores: ["**/*.test.{ts,tsx}"],
    rules: {
      "no-console": "error",
      "no-restricted-properties": [
        "error",
        { object: "Math", property: "random", message: "Not needed: examples and fakes are deterministic." },
        { object: "document", property: "cookie", message: "No cookies." },
        { object: "navigator", property: "sendBeacon", message: "Only src/analytics/track.ts may send beacons." },
      ],
    },
  },
  {
    files: ["src/detect/**/*.ts", "src/redact/**/*.ts", "src/state/**/*.ts"],
    ignores: ["**/*.test.ts"],
    rules: { "no-restricted-globals": ["error", ...NO_IO_GLOBALS] },
  },
  {
    // The analytics module must be unable to reach content: no imports of content modules.
    files: ["src/analytics/**/*.ts"],
    ignores: ["**/*.test.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        { patterns: [{ group: ["**/detect", "**/detect/**", "**/redact", "**/redact/**", "**/state", "**/state/**", "**/ui", "**/ui/**", "@/detect*", "@/redact*", "@/state*", "@/ui*"], message: "Analytics must not import content modules." }] },
      ],
    },
  },
  {
    files: ["src/analytics/track.ts"],
    rules: { "no-restricted-properties": ["error", { object: "Math", property: "random" }] },
  },
  {
    files: ["scripts/**/*.{mjs,js}", "*.config.{js,ts}", "e2e/**/*.ts", "worker/**/*.ts", "*.ts"],
    languageOptions: { globals: { ...globals.node } },
  },
);
