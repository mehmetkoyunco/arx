export const ARX_SCHEMA_VERSION = "1.0.0" as const;
export const ARX_VERSION = "0.4.4" as const;

export const PILLARS = [
  "CODE",
  "ARCH",
  "TEST",
  "SEC",
  "DESIGN",
  "UX_A11Y",
  "PERF",
  "SEO",
  "OPS",
  "TELEMETRY",
] as const;

export type Pillar = (typeof PILLARS)[number];

export const SCORED_PILLARS = [
  "CODE",
  "ARCH",
  "TEST",
  "SEC",
  "DESIGN",
  "UX_A11Y",
  "PERF",
  "SEO",
  "OPS",
] as const;

export type ScoredPillar = (typeof SCORED_PILLARS)[number];

export const TIERS = ["T1", "T2", "T3"] as const;
export type Tier = (typeof TIERS)[number];

export const SEVERITIES = [
  "blocker",
  "critical",
  "high",
  "medium",
  "low",
  "info",
] as const;
export type Severity = (typeof SEVERITIES)[number];

export const PROFILES = [
  "saas-web",
  "landing",
  "backend-api",
  "mobile",
  "cli",
] as const;
export type Profile = (typeof PROFILES)[number];

export const MATURITY_MODES = ["prototype", "production", "strict"] as const;
export type MaturityMode = (typeof MATURITY_MODES)[number];

export const TRAFFIC_LIGHT_STATUSES = ["green", "yellow", "red"] as const;
export type TrafficLightStatus = (typeof TRAFFIC_LIGHT_STATUSES)[number];

export const PILLAR_STATUSES = [
  ...TRAFFIC_LIGHT_STATUSES,
  "not_applicable",
  "unavailable",
  "skipped",
] as const;
export type PillarStatus = (typeof PILLAR_STATUSES)[number];

export function hasPillarScore(
  status: PillarStatus,
): status is TrafficLightStatus {
  return status === "green" || status === "yellow" || status === "red";
}

export function pillarStatusLabel(status: PillarStatus): string {
  return status === "skipped" || status === "not_applicable"
    ? "NOT APPLICABLE"
    : status.toUpperCase();
}

export const FILE_OWNERSHIP_MODES = [
  "user-owned",
  "managed",
  "merged",
  "managed-state",
] as const;
export type FileOwnershipMode = (typeof FILE_OWNERSHIP_MODES)[number];

export const EXIT_CODES = {
  GREEN: 0,
  YELLOW: 1,
  RED: 2,
  CONFIG_ERROR: 3,
} as const;

export type ExitCode = (typeof EXIT_CODES)[keyof typeof EXIT_CODES];

export const ARX_MARKERS = {
  START: "<!-- ARX:START -->",
  END: "<!-- ARX:END -->",
  YAML_START: "# ARX:START",
  YAML_END: "# ARX:END",
} as const;

export const ARX_PATHS = {
  STATE_DIR: ".arx",
  MANIFEST: ".arx/manifest.json",
  SCORECARD: ".arx/scorecard.json",
  LAST_CHECK: ".arx/last-check.json",
  HISTORY: ".arx/history.jsonl",
  REPAIR_STATE: ".arx/repair-state.json",
  WORKFLOWS_DIR: ".arx/workflows",
  CACHE_DIR: ".arx/cache",
  CONFIG_FILE: "arx.config.ts",
} as const;

export interface SeverityPenaltyRule {
  readonly unit: number;
  readonly cap: number;
}

export const SEVERITY_PENALTIES: Record<Severity, SeverityPenaltyRule> = {
  blocker: { unit: 40, cap: 100 },
  critical: { unit: 20, cap: 60 },
  high: { unit: 10, cap: 40 },
  medium: { unit: 4, cap: 20 },
  low: { unit: 1, cap: 10 },
  info: { unit: 0, cap: 0 },
};

export const SEVERITY_RANK: Record<Severity, number> = {
  blocker: 0,
  critical: 1,
  high: 2,
  medium: 3,
  low: 4,
  info: 5,
};

export const PROFILE_WEIGHTS: Record<
  Profile,
  Partial<Record<ScoredPillar, number>>
> = {
  "saas-web": {
    CODE: 0.12,
    ARCH: 0.1,
    TEST: 0.15,
    SEC: 0.2,
    DESIGN: 0.12,
    UX_A11Y: 0.1,
    PERF: 0.1,
    SEO: 0.04,
    OPS: 0.07,
  },
  landing: {
    CODE: 0.08,
    ARCH: 0.05,
    TEST: 0.08,
    SEC: 0.1,
    DESIGN: 0.2,
    UX_A11Y: 0.18,
    PERF: 0.15,
    SEO: 0.12,
    OPS: 0.04,
  },
  "backend-api": {
    CODE: 0.18,
    ARCH: 0.15,
    TEST: 0.22,
    SEC: 0.25,
    PERF: 0.1,
    OPS: 0.1,
  },
  mobile: {
    CODE: 0.15,
    ARCH: 0.12,
    TEST: 0.15,
    SEC: 0.18,
    DESIGN: 0.15,
    UX_A11Y: 0.12,
    PERF: 0.08,
    OPS: 0.05,
  },
  cli: {
    CODE: 0.25,
    ARCH: 0.2,
    TEST: 0.25,
    SEC: 0.15,
    PERF: 0.05,
    OPS: 0.1,
  },
};

export interface MaturityThreshold {
  readonly greenMinScore: number;
  readonly yellowMinScore: number;
  readonly allowCriticalInGreen: boolean;
}

export const MATURITY_THRESHOLDS: Record<MaturityMode, MaturityThreshold> = {
  prototype: {
    greenMinScore: 60,
    yellowMinScore: 40,
    allowCriticalInGreen: true,
  },
  production: {
    greenMinScore: 80,
    yellowMinScore: 65,
    allowCriticalInGreen: false,
  },
  strict: {
    greenMinScore: 90,
    yellowMinScore: 75,
    allowCriticalInGreen: false,
  },
};
