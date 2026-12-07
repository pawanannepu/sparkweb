import path from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./vitest.setup.ts"],
    include: ["**/*.test.{ts,tsx}"],
    exclude: ["**/node_modules/**", "**/dist/**", "**/.next/**", "**/e2e/**"],
  },
  resolve: {
    // Exact matches, so package subpaths such as "@spark/db/auto-migrate" resolve through
    // each package's exports map instead of being appended to index.ts.
    alias: [
      { find: /^@\//, replacement: `${path.resolve(import.meta.dirname, "./apps/web/src")}/` },
      {
        find: /^@spark\/db$/,
        replacement: path.resolve(import.meta.dirname, "./packages/db/src/index.ts"),
      },
      {
        find: /^@spark\/sandbox$/,
        replacement: path.resolve(import.meta.dirname, "./packages/sandbox/src/index.ts"),
      },
      {
        find: /^@spark\/shared$/,
        replacement: path.resolve(import.meta.dirname, "./packages/shared/src/index.ts"),
      },
    ],
  },
});
