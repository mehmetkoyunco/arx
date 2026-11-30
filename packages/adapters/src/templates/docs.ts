import { ARX_PATHS, type MaturityMode, type Profile } from "@arx-hq/contracts";
import type { AdapterArtifact, DetectedEnvironment } from "../types.js";

export function renderArxConfigArtifact(
  profile: Profile,
  mode: MaturityMode,
): AdapterArtifact {
  const content = [
    'import { defineArxConfig } from "@arx-hq/contracts";',
    "",
    "export default defineArxConfig({",
    `  profile: "${profile}",`,
    `  mode: "${mode}",`,
    "  budgets: {",
    "    statusMaxLines: 50,",
    "    agentsMaxLines: 200,",
    "    maxFileLines: 400,",
    "  },",
    "  repair: {",
    "    maxAttempts: 3,",
    "    stopOnRepeatedFingerprint: true,",
    "    createCheckpointBranch: true,",
    "  },",
    '  ignorePaths: ["dist/**", "build/**", "out/**", ".next/**", ".test-dist/**", "coverage/**", ".arx/**", ".claude/worktrees/**", ".worktrees/**", "node_modules/**"],',
    "});",
    "",
  ].join("\n");

  return {
    path: ARX_PATHS.CONFIG_FILE,
    ownership: "user-owned",
    content,
  };
}

export function renderDocsArtifacts(
  env: DetectedEnvironment,
  profile: Profile,
  mode: MaturityMode,
  todayIsoDate: string,
): AdapterArtifact[] {
  const projectMd = [
    `# ${env.projectName} — Project Scope`,
    "",
    "## Vision & Goals",
    `- **Profile:** \`${profile}\``,
    `- **Maturity Mode:** \`${mode}\``,
    `- **Detected Stack:** ${env.stacks.join(", ")}`,
    `- **Package Manager:** \`${env.packageManager}\``,
    "",
    "## Definition of Done",
    "- `arx check` passes with `0 Blocker` and GREEN status.",
    "- Typecheck, lint, tests, and production build are clean.",
    "- `docs/STATUS.md` remains <= 50 lines and reflects the latest verified state.",
    "",
  ].join("\n");

  const architectureMd = [
    `# ${env.projectName} — System Architecture`,
    "",
    "## Living Documentation",
    "- Project Scope: [PROJECT.md](./PROJECT.md)",
    "- Decision Log: [DECISIONS.md](./DECISIONS.md)",
    "- Live Status: [STATUS.md](./STATUS.md)",
    "",
    "## Module Boundaries",
    "- Keep domain logic pure, small (<= 400 lines/file), and free of circular imports.",
    "- Validate external input at system boundaries.",
    "",
  ].join("\n");

  const decisionsMd = [
    `# ${env.projectName} — Architectural Decision Records (ADR)`,
    "",
    "## ADR-001: Adopt Arx Deterministic Verification Harness",
    `- **Date:** ${todayIsoDate}`,
    "- **Status:** Accepted",
    "- **Context:** Ensure consistent code quality, security, and architectural integrity across AI coding agents and CI.",
    `- **Decision:** Configure Arx (\`profile: ${profile}\`, \`mode: ${mode}\`) with bounded self-healing (max 3 attempts) and SHA-256 safe upgrades.`,
    "- **Consequences:** All changes pass deterministic quality gates locally and in CI.",
    "",
  ].join("\n");

  const statusMd = [
    `# ${env.projectName} — Live Project Status`,
    "",
    `> **Hard Budget:** Strictly <= 50 lines. Last updated: \`${todayIsoDate}\`.`,
    "",
    "## Current Status",
    `- **Profile / Mode:** \`${profile}\` / \`${mode}\``,
    "- **Health:** 🟢 Initialized with Arx harness",
    "",
    "## Completed",
    "- [x] Initialized Arx memory docs and verification config",
    "",
    "## Next Up",
    "- [ ] Run `npx arx check` to establish baseline scorecard",
    "",
    "## Active Risks / Blockers",
    "- None.",
    "",
  ].join("\n");

  return [
    { path: "docs/PROJECT.md", ownership: "user-owned", content: projectMd },
    {
      path: "docs/ARCHITECTURE.md",
      ownership: "user-owned",
      content: architectureMd,
    },
    {
      path: "docs/DECISIONS.md",
      ownership: "user-owned",
      content: decisionsMd,
    },
    { path: "docs/STATUS.md", ownership: "user-owned", content: statusMd },
  ];
}
