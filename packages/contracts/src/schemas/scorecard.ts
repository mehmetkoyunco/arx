import { z } from "zod";
import {
  ARX_SCHEMA_VERSION,
  MATURITY_MODES,
  PILLAR_STATUSES,
  PILLARS,
  PROFILES,
  TRAFFIC_LIGHT_STATUSES,
} from "../constants.js";
import { MetricFindingSchema } from "./finding.js";

export const ProfileSchema = z.enum(PROFILES);
export const MaturityModeSchema = z.enum(MATURITY_MODES);
export const TrafficLightStatusSchema = z.enum(TRAFFIC_LIGHT_STATUSES);
export const PillarStatusSchema = z.enum(PILLAR_STATUSES);

export const SeverityCountsSchema = z.object({
  blocker: z.number().int().min(0),
  critical: z.number().int().min(0),
  high: z.number().int().min(0),
  medium: z.number().int().min(0),
  low: z.number().int().min(0),
  info: z.number().int().min(0),
});

export type SeverityCounts = z.infer<typeof SeverityCountsSchema>;

export const PillarSummarySchema = z.object({
  score: z.number().min(0).max(100),
  weight: z.number().min(0).max(1),
  status: PillarStatusSchema,
  counts: SeverityCountsSchema,
});

export type PillarSummary = z.infer<typeof PillarSummarySchema>;

export const PillarScoresSchema = z.object({
  CODE: PillarSummarySchema,
  ARCH: PillarSummarySchema,
  TEST: PillarSummarySchema,
  SEC: PillarSummarySchema,
  DESIGN: PillarSummarySchema,
  UX_A11Y: PillarSummarySchema,
  PERF: PillarSummarySchema,
  SEO: PillarSummarySchema,
  OPS: PillarSummarySchema,
  TELEMETRY: PillarSummarySchema,
});

export type PillarScores = z.infer<typeof PillarScoresSchema>;

const CollectorCoverageBaseSchema = z.object({
  name: z.string().min(1),
  pillar: z.enum(PILLARS),
});

export const CollectorCoverageSchema = z.discriminatedUnion("status", [
  CollectorCoverageBaseSchema.extend({ status: z.literal("passed") }),
  CollectorCoverageBaseSchema.extend({ status: z.literal("not_applicable") }),
  CollectorCoverageBaseSchema.extend({
    status: z.literal("unavailable"),
    reason: z.string().min(1),
  }),
]);
export type CollectorCoverage = z.infer<typeof CollectorCoverageSchema>;

export const ScorecardCoverageSchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("complete"),
    collectors: z.array(CollectorCoverageSchema),
  }),
  z.object({
    status: z.literal("incomplete"),
    reason: z.string().min(1),
    collectors: z.array(CollectorCoverageSchema),
  }),
]);

export const ScorecardSnapshotSchema = z.object({
  schemaVersion: z.literal(ARX_SCHEMA_VERSION),
  arxVersion: z.string().min(1),
  timestamp: z.iso.datetime(),
  gitCommit: z.string().min(7).max(64).optional(),
  profile: ProfileSchema,
  mode: MaturityModeSchema,
  status: TrafficLightStatusSchema,
  blocked: z.boolean(),
  overallScore: z.number().min(0).max(100),
  coverage: ScorecardCoverageSchema.optional(),
  pillarScores: PillarScoresSchema,
  findings: z.array(MetricFindingSchema),
  repairQueue: z.array(MetricFindingSchema),
  durationMs: z.number().min(0),
});

export type ScorecardSnapshot = z.infer<typeof ScorecardSnapshotSchema>;
