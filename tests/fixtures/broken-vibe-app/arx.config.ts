import { defineArxConfig } from "@arx-hq/contracts";

export default defineArxConfig({
  profile: "cli",
  mode: "production",
  budgets: {
    statusMaxLines: 50,
    agentsMaxLines: 200,
    maxFileLines: 400,
  },
  ignorePaths: ["dist/**", "node_modules/**", ".arx/**"],
});
