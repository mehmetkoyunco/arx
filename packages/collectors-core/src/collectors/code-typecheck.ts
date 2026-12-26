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

const TSC_ERROR_REGEX = /^(.+)\((\d+),(\d+)\):\s+error\s+(TS\d+):\s+(.+)$/;

export function parseTscDiagnostics(
  output: string,
  rootDir: string,
): MetricFinding[] {
  const findings: MetricFinding[] = [];
  const lines = output.split(/\r?\n/);

  for (const rawLine of lines) {
    const match = TSC_ERROR_REGEX.exec(rawLine.trim());
    if (!match) {
      continue;
    }
    const rawFile = match[1];
    const lineNum = Number(match[2]);
    const colNum = Number(match[3]);
    const tsCode = match[4];
    const message = match[5];
    if (!rawFile || !tsCode || !message) {
      continue;
    }

    const relFile = toPosixPath(
      path.isAbsolute(rawFile) ? path.relative(rootDir, rawFile) : rawFile,
    );

    findings.push({
      id: "CODE-01",
      fingerprint: createFindingFingerprint({
        id: "CODE-01",
        collector: "code-typecheck",
        file: relFile,
        line: lineNum,
        detail: `${tsCode}:${message}`,
      }),
      pillar: "CODE",
      tier: "T1",
      severity: "critical",
      title: `TypeScript ${tsCode} in ${relFile}:${lineNum}`,
      plainSummary: `Type error found in ${relFile} on line ${lineNum}: ${message}`,
      evidence: {
        file: relFile,
        line: lineNum,
        column: colNum,
        snippet: `${tsCode}: ${message}`,
      },
      autoFixable: false,
      repairHint: `Fix TypeScript error ${tsCode} at ${relFile}:${lineNum}:${colNum} — ${message}`,
      collector: "code-typecheck",
    });
  }

  return findings;
}

export function createCodeTypecheckCollector(): CollectorPlugin {
  return {
    name: "code-typecheck",
    pillar: "CODE",
    tier: "T1",
    supportedStacks: ["ts-node", "nextjs", "vite", "*"],
    async detect(ctx) {
      return pathExists(path.resolve(ctx.rootDir, "tsconfig.json"));
    },
    async run(ctx) {
      const tscBin = await resolveToolCommand(ctx.rootDir, "tsc");
      const result = await runExternalCommand(
        tscBin,
        ["--noEmit", "--pretty", "false"],
        { cwd: ctx.rootDir },
      );

      requireCommandPrerequisites(result, tscBin);
      if (result.exitCode === 0) {
        return [];
      }

      const combined = `${result.stdout}\n${result.stderr}`.trim();
      const parsed = parseTscDiagnostics(combined, ctx.rootDir);
      if (parsed.length > 0) {
        return parsed;
      }

      return [
        {
          id: "CODE-01",
          fingerprint: createFindingFingerprint({
            id: "CODE-01",
            collector: "code-typecheck",
            detail: combined.slice(0, 200),
          }),
          pillar: "CODE",
          tier: "T1",
          severity: "critical",
          title: "TypeScript compilation failed",
          plainSummary: "TypeScript typechecking failed for this project.",
          evidence: { snippet: combined.slice(0, 300) },
          autoFixable: false,
          repairHint:
            "Run `tsc --noEmit` locally and fix all reported TypeScript diagnostics.",
          collector: "code-typecheck",
        },
      ];
    },
  };
}
