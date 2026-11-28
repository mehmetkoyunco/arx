import { createHash } from "node:crypto";
import { z } from "zod";
import { PILLARS, SEVERITIES, TIERS } from "../constants.js";

export const PillarSchema = z.enum(PILLARS);
export const TierSchema = z.enum(TIERS);
export const SeveritySchema = z.enum(SEVERITIES);

export const MetricEvidenceSchema = z.object({
  file: z.string().min(1).optional(),
  line: z.number().int().positive().optional(),
  column: z.number().int().positive().optional(),
  url: z.url().optional(),
  viewport: z.string().min(1).optional(),
  snippet: z.string().optional(),
  screenshotPath: z.string().min(1).optional(),
});

export type MetricEvidence = z.infer<typeof MetricEvidenceSchema>;

export const MetricFindingSchema = z.object({
  id: z.string().regex(/^[A-Z]+-\d{2}$/, "Metric ID must match e.g. SEC-01"),
  fingerprint: z
    .string()
    .regex(/^[a-f0-9]{64}$/, "Fingerprint must be a lowercase SHA-256 hex"),
  pillar: PillarSchema,
  tier: TierSchema,
  severity: SeveritySchema,
  title: z.string().min(1),
  plainSummary: z.string().min(1),
  evidence: MetricEvidenceSchema,
  autoFixable: z.boolean(),
  repairHint: z.string().min(1),
  collector: z.string().min(1),
});

export type MetricFinding = z.infer<typeof MetricFindingSchema>;

export interface FingerprintInput {
  readonly id: string;
  readonly collector: string;
  readonly file?: string;
  readonly line?: number;
  readonly detail?: string;
}

export function createFindingFingerprint(input: FingerprintInput): string {
  const normalizedFile = input.file ? input.file.replace(/\\/g, "/") : "";
  const payload = [
    input.id,
    input.collector,
    normalizedFile,
    input.line !== undefined ? String(input.line) : "",
    input.detail ?? "",
  ].join("|");

  return createHash("sha256").update(payload).digest("hex");
}

export interface InlineIgnoreDirective {
  readonly metricId: string;
  readonly reason: string;
}

const INLINE_IGNORE_PATTERN =
  /\/\/\s*arx-ignore\s+([A-Z]+-\d{2})\s+--reason\s+"([^"]+)"/;

export function parseInlineIgnore(line: string): InlineIgnoreDirective | null {
  const match = INLINE_IGNORE_PATTERN.exec(line);
  if (!match) {
    return null;
  }

  const metricId = match[1];
  const reason = match[2]?.trim();
  if (!metricId || !reason) {
    return null;
  }

  return { metricId, reason };
}
