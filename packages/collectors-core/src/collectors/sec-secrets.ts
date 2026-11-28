import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  type CollectorPlugin,
  createFindingFingerprint,
  type MetricFinding,
} from "@arx-hq/contracts";
import { isSuppressedAtLine, walkFiles } from "../utils/files.js";

const SCAN_EXTENSIONS = new Set([
  ".ts",
  ".tsx",
  ".mts",
  ".cts",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".json",
  ".yml",
  ".yaml",
  ".toml",
  ".env",
  ".txt",
]);

const SKIP_FILENAMES = new Set([
  "pnpm-lock.yaml",
  "package-lock.json",
  "yarn.lock",
  "bun.lockb",
  ".env.example",
  ".env.sample",
  ".env.template",
]);

interface SecretPattern {
  readonly kind: string;
  readonly label: string;
  readonly regex: RegExp;
}

const SECRET_PATTERNS: readonly SecretPattern[] = [
  {
    kind: "aws-access-key",
    label: "AWS Access Key ID",
    regex: /\bAKIA[0-9A-Z]{16}\b/,
  },
  {
    kind: "github-pat",
    label: "GitHub Personal Access Token",
    regex: /\b(?:ghp_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{22,})\b/,
  },
  {
    kind: "stripe-or-api-secret",
    label: "Live Secret API Key",
    regex: /\b(?:sk_live_|rk_live_)[A-Za-z0-9]{16,}\b/,
  },
  {
    kind: "openai-anthropic-key",
    label: "AI Provider Secret Key",
    regex: /\bsk-(?:proj-|ant-)?[A-Za-z0-9_-]{24,}\b/,
  },
  {
    kind: "slack-token",
    label: "Slack Token",
    regex: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/,
  },
  {
    kind: "private-key",
    label: "Private Key Material",
    regex: /-----BEGIN (?:RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----/,
  },
];

const GENERIC_ASSIGNMENT_REGEX =
  /(?:api[_-]?key|secret[_-]?key|access[_-]?token|auth[_-]?token|client[_-]?secret|private[_-]?key|db[_-]?password)\s*[:=]\s*["']([^"'\s]{20,})["']/i;

const PLACEHOLDER_REGEX =
  /(?:example|placeholder|changeme|your[_-]|replace[_-]|xxxxx|00000000|dummy_placeholder)/i;

export function calculateShannonEntropy(value: string): number {
  if (value.length === 0) {
    return 0;
  }
  const counts = new Map<string, number>();
  for (const ch of value) {
    counts.set(ch, (counts.get(ch) ?? 0) + 1);
  }
  let entropy = 0;
  for (const count of counts.values()) {
    const p = count / value.length;
    entropy -= p * Math.log2(p);
  }
  return entropy;
}

function redactToken(raw: string): string {
  if (raw.length <= 8) {
    return "***";
  }
  return `${raw.slice(0, 4)}...${raw.slice(-4)}`;
}

export function scanContentForSecrets(
  relFile: string,
  content: string,
): MetricFinding[] {
  const findings: MetricFinding[] = [];
  const lines = content.replace(/\r\n/g, "\n").split("\n");

  for (let idx = 0; idx < lines.length; idx += 1) {
    const lineNum = idx + 1;
    const line = lines[idx] ?? "";
    if (!line.trim() || isSuppressedAtLine(lines, lineNum, "SEC-01")) {
      continue;
    }

    let matchedRule = false;
    for (const pattern of SECRET_PATTERNS) {
      const match = pattern.regex.exec(line);
      if (match?.[0]) {
        matchedRule = true;
        findings.push({
          id: "SEC-01",
          fingerprint: createFindingFingerprint({
            id: "SEC-01",
            collector: "sec-secrets",
            file: relFile,
            line: lineNum,
            detail: pattern.kind,
          }),
          pillar: "SEC",
          tier: "T1",
          severity: "blocker",
          title: `Hardcoded ${pattern.label} in ${relFile}:${lineNum}`,
          plainSummary: `A secret key (${pattern.label}) appears hardcoded in ${relFile} on line ${lineNum}.`,
          evidence: {
            file: relFile,
            line: lineNum,
            snippet: redactToken(match[0]),
          },
          autoFixable: false,
          repairHint: `Remove the hardcoded secret at ${relFile}:${lineNum}, rotate the credential if live, and read it from process.env.`,
          collector: "sec-secrets",
        });
        break;
      }
    }

    if (matchedRule) {
      continue;
    }

    const genericMatch = GENERIC_ASSIGNMENT_REGEX.exec(line);
    const candidate = genericMatch?.[1];
    if (
      candidate &&
      !PLACEHOLDER_REGEX.test(candidate) &&
      calculateShannonEntropy(candidate) >= 3.8
    ) {
      findings.push({
        id: "SEC-01",
        fingerprint: createFindingFingerprint({
          id: "SEC-01",
          collector: "sec-secrets",
          file: relFile,
          line: lineNum,
          detail: "high-entropy-secret",
        }),
        pillar: "SEC",
        tier: "T1",
        severity: "blocker",
        title: `High-entropy hardcoded secret in ${relFile}:${lineNum}`,
        plainSummary: `A high-entropy credential appears hardcoded in ${relFile} on line ${lineNum}.`,
        evidence: {
          file: relFile,
          line: lineNum,
          snippet: redactToken(candidate),
        },
        autoFixable: false,
        repairHint: `Move the secret assigned at ${relFile}:${lineNum} into environment variables and document the key name in .env.example.`,
        collector: "sec-secrets",
      });
    }
  }

  return findings;
}

export function createSecSecretsCollector(): CollectorPlugin {
  return {
    name: "sec-secrets",
    pillar: "SEC",
    tier: "T1",
    supportedStacks: ["*"],
    async detect() {
      return true;
    },
    async run(ctx) {
      const files = await walkFiles({
        rootDir: ctx.rootDir,
        ignorePaths: ctx.config.ignorePaths,
        extensions: SCAN_EXTENSIONS,
      });

      const findings: MetricFinding[] = [];
      for (const relFile of files) {
        const base = path.posix.basename(relFile);
        if (SKIP_FILENAMES.has(base) || relFile.endsWith(".d.ts")) {
          continue;
        }
        const content = await readFile(
          path.resolve(ctx.rootDir, relFile),
          "utf8",
        );
        findings.push(...scanContentForSecrets(relFile, content));
      }

      return findings;
    },
  };
}
