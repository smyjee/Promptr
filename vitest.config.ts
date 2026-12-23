import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  test: {
    include: ["src/**/*.test.{ts,tsx}", "worker/**/*.test.ts", "test/**/*.test.ts", "*.test.ts"],
    environment: "node",
    testTimeout: 30000,
  },
});
