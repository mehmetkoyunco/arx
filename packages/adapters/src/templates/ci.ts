import { ARX_MARKERS } from "@arx-hq/contracts";
import type { AdapterArtifact, DetectedEnvironment } from "../types.js";

function ghExpr(expression: string): string {
  return ["$", "{{ ", expression, " }}"].join("");
}

function installStep(pm: DetectedEnvironment["packageManager"]): string[] {
  const nodeExpr = ghExpr("matrix.node");

  if (pm === "pnpm") {
    return [
      "      - name: Setup pnpm",
      "        uses: pnpm/action-setup@v4",
      `      - name: Setup Node.js ${nodeExpr}`,
      "        uses: actions/setup-node@v4",
      "        with:",
      `          node-version: ${nodeExpr}`,
      "          cache: pnpm",
      "      - name: Install dependencies",
      "        run: pnpm install --frozen-lockfile",
    ];
  }
  if (pm === "yarn") {
    return [
      `      - name: Setup Node.js ${nodeExpr}`,
      "        uses: actions/setup-node@v4",
      "        with:",
      `          node-version: ${nodeExpr}`,
      "          cache: yarn",
      "      - name: Install dependencies",
      "        run: yarn install --frozen-lockfile",
    ];
  }
  return [
    `      - name: Setup Node.js ${nodeExpr}`,
    "        uses: actions/setup-node@v4",
    "        with:",
    `          node-version: ${nodeExpr}`,
    "          cache: npm",
    "      - name: Install dependencies",
    "        run: npm ci",
  ];
}

export function renderCiWorkflowArtifact(
  env: DetectedEnvironment,
): AdapterArtifact {
  const arxCmd =
    env.packageManager === "pnpm"
      ? "pnpm exec arx check --ci"
      : "npx arx check --ci";
  const osExpr = ghExpr("matrix.os");
  const nodeExpr = ghExpr("matrix.node");

  const content = [
    ARX_MARKERS.YAML_START,
    "name: Arx Quality Gate",
    "",
    "on:",
    "  push:",
    "    branches: [main]",
    "  pull_request:",
    "    branches: [main]",
    "",
    "permissions:",
    "  contents: read",
    "",
    "jobs:",
    "  arx-gate:",
    `    name: Arx Gate (${osExpr} / Node ${nodeExpr})`,
    `    runs-on: ${osExpr}`,
    "    strategy:",
    "      fail-fast: false",
    "      matrix:",
    "        os: [ubuntu-latest, macos-latest, windows-latest]",
    "        node: [20, 22]",
    "    steps:",
    "      - name: Checkout repository",
    "        uses: actions/checkout@v4",
    ...installStep(env.packageManager),
    "      - name: Run Arx Quality Gate",
    `        run: ${arxCmd}`,
    ARX_MARKERS.YAML_END,
    "",
  ].join("\n");

  return {
    path: ".github/workflows/ci.yml",
    ownership: "merged",
    mergeStyle: "yaml",
    content,
  };
}
