import { defineArxConfig } from "@arx-hq/contracts";

export default defineArxConfig({
  profile: "saas-web",
  mode: "production",
  budgets: {
    statusMaxLines: 50,
    agentsMaxLines: 200,
    maxFileLines: 400,
  },
  ignorePaths: ["dist/**", ".next/**", "node_modules/**", ".arx/**", "out/**"],
});
