import path from "node:path";
import {
  type CollectorPlugin,
  createFindingFingerprint,
  type MetricFinding,
} from "@arx-hq/contracts";
import {
  requireCommandPrerequisites,
  resolveToolCommand,
  runExternalCommand,
} from "../utils/exec.js";
import { pathExists, toPosixPath } from "../utils/files.js";

const ESLINT_CONFIG_FILES = [
  "eslint.config.js",
  "eslint.config.mjs",
  "eslint.config.cjs",
  "eslint.config.ts",
  ".eslintrc.json",
  ".eslintrc.js",
  ".eslintrc.cjs",
];

async function detectLinterKind(
  rootDir: string,
): Promise<"biome" | "eslint" | null> {
  if (
    (await pathExists(path.resolve(rootDir, "biome.json"))) ||
    (await pathExists(path.resolve(rootDir, "biome.jsonc")))
  ) {
    return "biome";
  }
  for (const file of ESLINT_CONFIG_FILES) {
    if (await pathExists(path.resolve(rootDir, file))) {
      return "eslint";
    }
  }
  return null;
}

interface EslintFileResult {
  readonly filePath?: string;
  readonly messages?: readonly {
    readonly ruleId?: string | null;
    readonly severity?: number;
    readonly message?: string;
    readonly line?: number;
    readonly column?: number;
    readonly fix?: unknown;
  }[];
}

export function parseEslintJsonOutput(
  stdout: string,
  rootDir: string,
): MetricFinding[] {
  const findings: MetricFinding[] = [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) {
    return [];
  }

  for (const item of parsed as EslintFileResult[]) {
    const relFile = item.filePath
      ? toPosixPath(path.relative(rootDir, item.filePath))
      : undefined;
    for (const msg of item.messages ?? []) {
      const ruleId = msg.ruleId ?? "eslint";
      const text = msg.message ?? "Lint issue";
      const severity = msg.severity === 2 ? "high" : "low";
      findings.push({
        id: "CODE-02",
        fingerprint: createFindingFingerprint({
          id: "CODE-02",
          collector: "code-lint",
          ...(relFile ? { file: relFile } : {}),
          ...(msg.line ? { line: msg.line } : {}),
          detail: `${ruleId}:${text}`,
        }),
        pillar: "CODE",
        tier: "T1",
        severity,
        title: `ESLint ${ruleId}`,
        plainSummary: `Code style or lint issue (${ruleId}): ${text}`,
        evidence: {
          ...(relFile ? { file: relFile } : {}),
          ...(msg.line ? { line: msg.line } : {}),
          ...(msg.column ? { column: msg.column } : {}),
          snippet: text,
        },
        autoFixable: Boolean(msg.fix),
        repairHint: `Resolve ESLint rule "${ruleId}"${relFile ? ` in ${relFile}` : ""}: ${text}`,
        collector: "code-lint",
      });
    }
  }
  return findings;
}

const BIOME_HEADER_REGEX = /^([^\s:]+):(\d+):(\d+)\s+([a-zA-Z0-9/_-]+)\s+/;

export function parseBiomeTextOutput(
  output: string,
  rootDir: string,
): MetricFinding[] {
  const findings: MetricFinding[] = [];
  const seen = new Set<string>();

  for (const rawLine of output.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    const match = BIOME_HEADER_REGEX.exec(trimmed);
    if (!match) {
      continue;
    }
    const rawFile = match[1];
    const lineNum = Number(match[2]);
    const colNum = Number(match[3]);
    const rule = match[4];
    if (!rawFile || !rule) {
      continue;
    }

    const relFile = toPosixPath(
      path.isAbsolute(rawFile) ? path.relative(rootDir, rawFile) : rawFile,
    );
    const fingerprint = createFindingFingerprint({
      id: "CODE-02",
      collector: "code-lint",
      file: relFile,
      line: lineNum,
      detail: `${rule}:${colNum}`,
    });
    if (seen.has(fingerprint)) {
      continue;
    }
    seen.add(fingerprint);

    findings.push({
      id: "CODE-02",
      fingerprint,
      pillar: "CODE",
      tier: "T1",
      severity: "high",
      title: `Biome ${rule} in ${relFile}:${lineNum}`,
      plainSummary: `Code formatting or lint violation (${rule}) in ${relFile} at line ${lineNum}.`,
      evidence: {
        file: relFile,
        line: lineNum,
        column: colNum,
        snippet: trimmed.slice(0, 200),
      },
      autoFixable: true,
      repairHint: `Run biome check --write or fix "${rule}" at ${relFile}:${lineNum}.`,
      collector: "code-lint",
    });
  }

  return findings;
}

export function createCodeLintCollector(): CollectorPlugin {
  return {
    name: "code-lint",
    pillar: "CODE",
    tier: "T1",
    supportedStacks: ["ts-node", "nextjs", "vite", "*"],
    async detect(ctx) {
      return (await detectLinterKind(ctx.rootDir)) !== null;
    },
    async run(ctx) {
      const kind = await detectLinterKind(ctx.rootDir);
      if (kind === null) {
        return [];
      }

      if (kind === "biome") {
        const biomeBin = await resolveToolCommand(ctx.rootDir, "biome");
        const result = await runExternalCommand(
          biomeBin,
          ["check", "--colors=off", "."],
          { cwd: ctx.rootDir },
        );
        requireCommandPrerequisites(result, biomeBin);
        if (result.exitCode === 0) {
          return [];
        }
        const combined = `${result.stdout}\n${result.stderr}`;
        const parsed = parseBiomeTextOutput(combined, ctx.rootDir);
        if (parsed.length > 0) {
          return parsed;
        }
        return [
          {
            id: "CODE-02",
            fingerprint: createFindingFingerprint({
              id: "CODE-02",
              collector: "code-lint",
              detail: combined.slice(0, 200),
            }),
            pillar: "CODE",
            tier: "T1",
            severity: "high",
            title: "Biome check failed",
            plainSummary: "Code lint or formatting checks failed.",
            evidence: { snippet: combined.slice(0, 300) },
            autoFixable: true,
            repairHint:
              "Run `biome check --write .` and resolve remaining lint errors.",
            collector: "code-lint",
          },
        ];
      }

      const eslintBin = await resolveToolCommand(ctx.rootDir, "eslint");
      const result = await runExternalCommand(
        eslintBin,
        ["--format", "json", "."],
        { cwd: ctx.rootDir },
      );
      requireCommandPrerequisites(result, eslintBin);
      if (result.exitCode === 0) {
        return [];
      }
      const parsed = parseEslintJsonOutput(result.stdout, ctx.rootDir);
      if (parsed.length > 0) {
        return parsed;
      }
      const combined = `${result.stdout}\n${result.stderr}`.trim();
      return [
        {
          id: "CODE-02",
          fingerprint: createFindingFingerprint({
            id: "CODE-02",
            collector: "code-lint",
            detail: combined.slice(0, 200),
          }),
          pillar: "CODE",
          tier: "T1",
          severity: "high",
          title: "ESLint check failed",
          plainSummary: "ESLint reported code quality errors.",
          evidence: { snippet: combined.slice(0, 300) },
          autoFixable: true,
          repairHint: "Run `eslint --fix .` and resolve remaining errors.",
          collector: "code-lint",
        },
      ];
    },
  };
}
