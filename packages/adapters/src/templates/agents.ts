import {
  ARX_MARKERS,
  type MaturityMode,
  type Profile,
} from "@arx-hq/contracts";
import type { AdapterArtifact, DetectedEnvironment } from "../types.js";

export function renderAgentsArtifacts(
  env: DetectedEnvironment,
  profile: Profile,
  mode: MaturityMode,
): AdapterArtifact[] {
  const agentsBody = [
    ARX_MARKERS.START,
    `# ${env.projectName} — Engineering Constitution (\`AGENTS.md\`)`,
    "",
    "## Active Harness Configuration",
    `- **Profile:** \`${profile}\` | **Mode:** \`${mode}\` | **Package Manager:** \`${env.packageManager}\``,
    "- **Living Memory:** `docs/PROJECT.md`, `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, `docs/STATUS.md` (<= 50 lines).",
    "",
    "## Mandatory Verification Gate",
    "- Run `npx arx check --tier T1` after edits and `npx arx check` before completing a task.",
    "- Keep `AGENTS.md` <= 200 lines and `docs/STATUS.md` <= 50 lines.",
    "- Log significant architectural choices in `docs/DECISIONS.md`.",
    "",
    "## Zero-Slop & Security Invariants",
    "- No explicit `any`, no empty `catch {}`, no unfinished `// TODO` markers, no files > 400 lines.",
    "- Never commit hardcoded secrets or `.env` files; document required keys in `.env.example`.",
    "- No circular imports and no OS-specific Bash dependencies in runtime or test code.",
    "",
    "## Bounded Self-Healing (Anti-Loop)",
    "- Diagnose root cause before editing; maximum 3 repair attempts.",
    "- If the exact same finding fingerprint repeats consecutively, STOP and escalate with root cause and options.",
    ARX_MARKERS.END,
    "",
  ].join("\n");

  const claudeMd = [ARX_MARKERS.START, "@AGENTS.md", ARX_MARKERS.END, ""].join(
    "\n",
  );

  const claudeSettings = `${JSON.stringify(
    {
      hooks: {
        PostToolUse: [
          {
            arxManaged: true,
            matcher: "Write|Edit|MultiEdit",
            hooks: [
              {
                type: "command",
                command: "npx arx check --tier T1 --quiet",
              },
            ],
          },
        ],
        Stop: [
          {
            arxManaged: true,
            matcher: "*",
            hooks: [
              {
                type: "command",
                command: "npx arx check --tier T2",
              },
            ],
          },
        ],
      },
    },
    null,
    2,
  )}\n`;

  const claudeCommands: AdapterArtifact[] = [
    {
      path: ".claude/commands/arx-plan.md",
      ownership: "managed",
      content: [
        "# /arx-plan",
        "",
        "Read `AGENTS.md`, `docs/PROJECT.md`, `docs/ARCHITECTURE.md`, and `docs/STATUS.md`.",
        "Lock task scope, identify impacted modules/contracts, and list verification tests before editing code.",
        "",
      ].join("\n"),
    },
    {
      path: ".claude/commands/arx-build.md",
      ownership: "managed",
      content: [
        "# /arx-build",
        "",
        "Implement the approved plan in atomic modules (<= 400 lines/file, zero `any`, zero empty `catch`, zero `// TODO`).",
        "After edits, run `npx arx check --tier T1` and resolve findings in priority order.",
        "",
      ].join("\n"),
    },
    {
      path: ".claude/commands/arx-check.md",
      ownership: "managed",
      content: [
        "# /arx-check",
        "",
        "Run `npx arx check` and inspect the Traffic Light summary and `repairQueue`.",
        "Follow bounded self-healing (max 3 attempts; stop immediately on repeated fingerprint).",
        "",
      ].join("\n"),
    },
    {
      path: ".claude/commands/arx-audit.md",
      ownership: "managed",
      content: [
        "# /arx-audit",
        "",
        "Run `npx arx audit` across all enabled pillars and summarize Blockers, Criticals, and PRI score.",
        "",
      ].join("\n"),
    },
    {
      path: ".claude/commands/arx-report.md",
      ownership: "managed",
      content: [
        "# /arx-report",
        "",
        "Run `npx arx report --format md` to generate a human-readable Production Readiness summary from `.arx/scorecard.json`.",
        "",
      ].join("\n"),
    },
  ];

  const cursorRules: AdapterArtifact[] = [
    {
      path: ".cursor/rules/arx-core.mdc",
      ownership: "managed",
      content: [
        "---",
        "description: Arx core engineering discipline, zero-slop rules, and bounded self-healing",
        'globs: ["**/*.ts", "**/*.tsx", "**/*.js", "**/*.jsx"]',
        "alwaysApply: true",
        "---",
        "",
        "- Follow `AGENTS.md` as the single source of truth.",
        "- No explicit `any`, no empty `catch {}`, no `// TODO`, and keep files <= 400 lines.",
        "- Run `npx arx check` after changes; stop and escalate after 3 failed attempts or repeated error fingerprints.",
        "",
      ].join("\n"),
    },
    {
      path: ".cursor/rules/arx-security.mdc",
      ownership: "managed",
      content: [
        "---",
        "description: Arx API & security boundary guardrails",
        'globs: ["src/app/api/**", "src/api/**", "src/server/**"]',
        "alwaysApply: false",
        "---",
        "",
        "- Validate all external request payloads with Zod before processing.",
        "- Never hardcode API keys/tokens, never use `eval()` or wildcard `CORS: *` on authenticated routes.",
        "- Document every required `process.env.*` key in `.env.example`.",
        "",
      ].join("\n"),
    },
    {
      path: ".cursor/rules/arx-ui.mdc",
      ownership: "managed",
      content: [
        "---",
        "description: Arx UI design token and accessibility guardrails",
        'globs: ["src/components/**", "src/app/**/*.tsx"]',
        "alwaysApply: false",
        "---",
        "",
        "- Never inject untrusted HTML with `dangerouslySetInnerHTML`.",
        "- Use semantic HTML landmarks, accessible labels, and design tokens instead of ad-hoc magic values.",
        "- Provide loading, empty, and error states for asynchronous views.",
        "",
      ].join("\n"),
    },
  ];

  const codexConfig: AdapterArtifact = {
    path: ".codex/config.toml",
    ownership: "managed",
    content: [
      "# Managed by Arx — OpenAI Codex harness configuration",
      'project_doc_fallback_filenames = ["AGENTS.md"]',
      'approval_policy = "on-request"',
      "",
      "[arx]",
      `profile = "${profile}"`,
      `mode = "${mode}"`,
      'verify_command = "npx arx check"',
      "",
    ].join("\n"),
  };

  const verifyWorkflow: AdapterArtifact = {
    path: ".arx/workflows/verify-loop.md",
    ownership: "managed",
    content: [
      "# Arx Bounded Verification Loop",
      "",
      "1. Run `npx arx check --tier T1` after edits.",
      "2. Run `npx arx check --tier T2` before finishing a task or opening a PR.",
      "3. Fix items strictly in `repairQueue` order (Blocker -> Critical -> High -> AutoFixable).",
      "4. Stop after 3 failed attempts or if the same finding fingerprint repeats consecutively.",
      "5. Update `docs/STATUS.md` (<= 50 lines) once GREEN.",
      "",
    ].join("\n"),
  };

  return [
    {
      path: "AGENTS.md",
      ownership: "merged",
      mergeStyle: "markdown",
      content: agentsBody,
    },
    {
      path: "CLAUDE.md",
      ownership: "merged",
      mergeStyle: "markdown",
      content: claudeMd,
    },
    {
      path: ".claude/settings.json",
      ownership: "merged",
      mergeStyle: "json-hooks",
      content: claudeSettings,
    },
    ...claudeCommands,
    ...cursorRules,
    codexConfig,
    verifyWorkflow,
  ];
}
