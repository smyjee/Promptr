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
  { ignores: ["dist", "coverage", "node_modules", "test-results", "playwright-report", ".wrangler"] },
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
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["**/*.test.{ts,tsx}"],
    rules: {
      "no-console": "error",
      "no-restricted-properties": [
        "error",
        { object: "Math", property: "random", message: "Not needed: examples and fakes are deterministic." },
        { object: "document", property: "cookie", message: "No cookies." },
        { object: "navigator", property: "sendBeacon", message: "No beacons: Promptr has no analytics or telemetry." },
      ],
    },
  },
  {
    files: ["src/detect/**/*.ts", "src/redact/**/*.ts", "src/state/**/*.ts"],
    ignores: ["**/*.test.ts"],
    rules: { "no-restricted-globals": ["error", ...NO_IO_GLOBALS] },
  },
  {
    files: ["scripts/**/*.{mjs,js}", "*.config.{js,ts}", "e2e/**/*.ts", "*.ts"],
    languageOptions: { globals: { ...globals.node } },
  },
);
