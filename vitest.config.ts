import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: { alias: [{ find: /^@vastcr\/engine\/(.*)$/, replacement: path.resolve(__dirname, "packages/engine/src/$1/index.ts") }] },
  test: { include: ["tests/**/*.test.ts"], environment: "node" },
});
