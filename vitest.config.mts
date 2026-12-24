import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  // The first import of a provider's library can take a while on a busy computer.
  test: { testTimeout: 30_000, include: ["tests/**/*.test.ts", "tests/**/*.test.tsx"] },
});
