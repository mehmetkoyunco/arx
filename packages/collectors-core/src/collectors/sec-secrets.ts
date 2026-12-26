import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  type CollectorPlugin,
  createFindingFingerprint,
  type MetricFinding,
  noteNonProductionFinding,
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
  readonly prefixRegex: RegExp;
  readonly regex: RegExp;
}

const SECRET_PATTERNS: readonly SecretPattern[] = [
  {
    kind: "aws-access-key",
    label: "AWS Access Key ID",
    prefixRegex: /^AKIA/,
    regex: /\bAKIA[0-9A-Z]{16}\b/,
  },
  {
    kind: "github-pat",
    label: "GitHub Personal Access Token",
    prefixRegex: /^(?:ghp_|github_pat_)/,
    regex: /\b(?:ghp_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{22,})\b/,
  },
  {
    kind: "stripe-or-api-secret",
    label: "Live Secret API Key",
    prefixRegex: /^(?:sk_live_|rk_live_)/,
    regex: /\b(?:sk_live_|rk_live_)[A-Za-z0-9_-]{16,}\b/,
  },
  {
    kind: "openai-anthropic-key",
    label: "AI Provider Secret Key",
    prefixRegex: /^sk-(?:proj-|ant-)?/,
    regex: /\bsk-(?:proj-|ant-)?[A-Za-z0-9_-]{24,}\b/,
  },
  {
    kind: "slack-token",
    label: "Slack Token",
    prefixRegex: /^xox[baprs]-/,
    regex: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/,
  },
  {
    kind: "private-key",
    label: "Private Key Material",
    prefixRegex: /^-----BEGIN /,
    regex: /-----BEGIN (?:RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----/,
  },
];

const GENERIC_ASSIGNMENT_REGEX =
  /(?:api[_-]?key|secret[_-]?key|access[_-]?token|auth[_-]?token|client[_-]?secret|private[_-]?key|db[_-]?password)\s*[:=]\s*["']([^"'\s]{20,})["']/i;

const PLACEHOLDER_REGEX =
  /(?:example|placeholder|changeme|your[_-]|replace[_-]|xxxxx|00000000|dummy_placeholder)/i;

const EXPLICIT_PLACEHOLDER_WORDS = new Set([
  "placeholder",
  "example",
  "sample",
  "dummy",
  "fake",
  "mock",
  "value",
  "token",
  "secret",
  "key",
  "here",
  "redacted",
  "your",
  "replace",
  "changeme",
  "invalid",
  "not",
  "real",
  "test",
  "demo",
  "fixture",
  "api",
  "proj",
  "live",
  "me",
  "local",
  "dev",
  "docs",
  "doc",
  "xxx",
  "xxxx",
  "xxxxx",
]);

export function isExplicitPlaceholderToken(
  matchedToken: string,
  prefixRegex: RegExp,
): boolean {
  if (matchedToken.startsWith("-----BEGIN ")) {
    return false;
  }
  const suffix = matchedToken.replace(prefixRegex, "");
  if (suffix.length === 0) {
    return false;
  }

  const segments = suffix
    .split(/[-_.]+/)
    .map((segment) => segment.toLowerCase())
    .filter((segment) => segment.length > 0);

  if (segments.length < 2) {
    return false;
  }

  return segments.every(
    (segment) =>
      /^[a-z]+$/.test(segment) && EXPLICIT_PLACEHOLDER_WORDS.has(segment),
  );
}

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
        if (isExplicitPlaceholderToken(match[0], pattern.prefixRegex)) {
          break;
        }
        const suffix = match[0].replace(pattern.prefixRegex, "");
        const entropy = calculateShannonEntropy(suffix);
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
          plainSummary: `Observed: matched ${pattern.label} format (non-placeholder payload, entropy=${entropy.toFixed(2)}) at ${relFile}:${lineNum}. Impact: if live, credential leaks into source history. Verify before shipping.`,
          evidence: {
            file: relFile,
            line: lineNum,
            snippet: redactToken(match[0]),
          },
          autoFixable: false,
          repairHint: `If live, remove the key at ${relFile}:${lineNum}, rotate it immediately, and read from process.env. If intentionally synthetic, use explicit placeholder words or // arx-ignore SEC-01 --reason "...".`,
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
      const entropy = calculateShannonEntropy(candidate);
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
        plainSummary: `Observed: high-entropy secret literal (entropy=${entropy.toFixed(2)}) assigned at ${relFile}:${lineNum}. Impact: if live, exposes credentials in source history.`,
        evidence: {
          file: relFile,
          line: lineNum,
          snippet: redactToken(candidate),
        },
        autoFixable: false,
        repairHint: `Move the credential at ${relFile}:${lineNum} into process.env and document the variable name in .env.example (or mark synthetic fixtures with // arx-ignore SEC-01 --reason "...").`,
        collector: "sec-secrets",
      });
    }
  }

  return findings.map(noteNonProductionFinding);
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
