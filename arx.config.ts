import { defineArxConfig } from "@arx-hq/contracts";

export default defineArxConfig({
  profile: "cli",
  mode: "production",
  budgets: {
    statusMaxLines: 50,
    agentsMaxLines: 200,
    maxFileLines: 400,
  },
  repair: {
    maxAttempts: 3,
    stopOnRepeatedFingerprint: true,
    createCheckpointBranch: true,
  },
  ignorePaths: [
    "dist/**",
    ".next/**",
    "coverage/**",
    ".arx/**",
    "node_modules/**",
    "tests/fixtures/**",
    "examples/**",
  ],
});
