import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

// Integrationstests gegen die lokale Supabase-Instanz (`pnpm db:start`).
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    include: ["tests/integration/**/*.test.ts"],
    environment: "node",
    testTimeout: 20000,
    fileParallelism: false,
  },
});
