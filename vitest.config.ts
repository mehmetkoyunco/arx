import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const rootDir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@arx/contracts": path.resolve(
        rootDir,
        "packages/contracts/src/index.ts",
      ),
      "@arx/core": path.resolve(rootDir, "packages/core/src/index.ts"),
      "@arx/collectors-core": path.resolve(
        rootDir,
        "packages/collectors-core/src/index.ts",
      ),
      "@arx/collectors-browser": path.resolve(
        rootDir,
        "packages/collectors-browser/src/index.ts",
      ),
      "@arx/collectors-pro": path.resolve(
        rootDir,
        "packages/collectors-pro/src/index.ts",
      ),
      "@arx/adapters": path.resolve(rootDir, "packages/adapters/src/index.ts"),
      "@arx/mcp": path.resolve(rootDir, "packages/mcp/src/index.ts"),
      "@arx/github-action": path.resolve(
        rootDir,
        "packages/github-action/src/index.ts",
      ),
      "@arx/studio": path.resolve(rootDir, "apps/studio/src/index.ts"),
      "@arx/cli": path.resolve(rootDir, "packages/cli/src/index.ts"),
    },
  },
  test: {
    environment: "node",
    testTimeout: 30_000,
    include: [
      "packages/*/test/**/*.test.ts",
      "apps/*/test/**/*.test.ts",
      "tests/integration/**/*.test.ts",
    ],
    exclude: ["node_modules", "**/dist/**", "tests/fixtures/**", "examples/**"],
    passWithNoTests: false,
  },
});
