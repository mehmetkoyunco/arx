import { ARX_MARKERS, ARX_VERSION } from "@arx-hq/contracts";
import type { AdapterArtifact, DetectedEnvironment } from "../types.js";

function ghExpr(expression: string): string {
  return ["$", "{{ ", expression, " }}"].join("");
}

function packageManagerSteps(
  pm: DetectedEnvironment["packageManager"],
): string[] {
  const nodeExpr = ghExpr("matrix.node");
  const cli = `@arx-hq/cli@${ARX_VERSION}`;
  const setupNode = [
    `      - name: Setup Node.js ${nodeExpr}`,
    "        uses: actions/setup-node@v4",
    "        with:",
    `          node-version: ${nodeExpr}`,
  ];
  const npxCheck = `npx --yes ${cli} check --ci`;
  let setup: string[];
  let install: string;
  let check: string;

  switch (pm) {
    case "pnpm":
      setup = [
        ...setupNode,
        "      - name: Select pnpm fallback version",
        "        id: pnpm-version",
        '        shell: node "{0}"',
        "        run: |",
        '          const fs = require("node:fs");',
        '          const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));',
        "          const manager = pkg.devEngines?.packageManager;",
        '          const pinned = typeof pkg.packageManager === "string" && pkg.packageManager.startsWith("pnpm@");',
        '          if (!pinned && !(manager?.name === "pnpm" && manager.version)) {',
        '            fs.appendFileSync(process.env.GITHUB_OUTPUT, "fallback=10\\n");',
        "          }",
        "      - name: Setup pnpm",
        "        uses: pnpm/action-setup@v6",
        "        with:",
        `          version: ${ghExpr("steps.pnpm-version.outputs.fallback")}`,
        "          cache: true",
      ];
      install = "pnpm install --frozen-lockfile";
      check = `pnpm dlx ${cli} check --ci`;
      break;
    case "yarn":
      setup = [
        ...setupNode,
        "      - name: Enable Yarn via Corepack",
        "        run: corepack enable yarn",
      ];
      install = "yarn install --frozen-lockfile";
      check = npxCheck;
      break;
    case "bun":
      setup = [
        ...setupNode,
        "      - name: Setup Bun",
        "        uses: oven-sh/setup-bun@v2",
      ];
      install = "bun install --frozen-lockfile";
      check = `bunx ${cli} check --ci`;
      break;
    default:
      setup = [...setupNode, "          cache: npm"];
      install = "npm ci";
      check = npxCheck;
  }

  return [
    ...setup,
    "      - name: Install dependencies",
    `        run: ${install}`,
    "      - name: Run Arx Quality Gate",
    `        run: ${check}`,
  ];
}

export function renderCiWorkflowArtifact(
  env: DetectedEnvironment,
): AdapterArtifact {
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
    ...packageManagerSteps(env.packageManager),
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
