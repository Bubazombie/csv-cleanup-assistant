import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const thresholds = { lines: 85, branches: 85, functions: 85, statements: 85 };
const coreThresholds = {
  lines: 95,
  branches: 95,
  functions: 95,
  statements: 95,
};

export default defineConfig({
  plugins: [react()],
  resolve: {
    tsconfigPaths: true,
    alias: {
      // Next.js resolves server-only to an empty module on the server; tests run server code too.
      "server-only": fileURLToPath(
        new URL("./node_modules/server-only/empty.js", import.meta.url),
      ),
    },
  },
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{ts,tsx}"],
    setupFiles: ["./vitest.setup.ts"],
    coverage: {
      provider: "v8",
      // src/app is covered by the end-to-end tests.
      include: [
        "src/core/**/*.{ts,tsx}",
        "src/server/**/*.{ts,tsx}",
        "src/features/**/*.{ts,tsx}",
        "src/components/**/*.{ts,tsx}",
        "src/lib/**/*.{ts,tsx}",
      ],
      exclude: ["**/*.test.{ts,tsx}", "src/**/testing/**"],
      thresholds: {
        ...thresholds,
        "src/core/**": coreThresholds,
      },
    },
  },
});
