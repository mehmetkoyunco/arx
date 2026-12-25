import {
  ARX_SCHEMA_VERSION,
  ARX_VERSION,
  type CollectorCoverage,
  EXIT_CODES,
  type ExitCode,
  MATURITY_THRESHOLDS,
  type MaturityMode,
  type MetricFinding,
  PILLARS,
  type Pillar,
  type PillarScores,
  type PillarStatus,
  type PillarSummary,
  PROFILE_WEIGHTS,
  type Profile,
  SCORED_PILLARS,
  type ScorecardSnapshot,
  ScorecardSnapshotSchema,
  type ScoredPillar,
  SEVERITIES,
  SEVERITY_PENALTIES,
  SEVERITY_RANK,
  type SeverityCounts,
  type TrafficLightStatus,
} from "@arx-hq/contracts";

function createEmptyCounts(): SeverityCounts {
  return {
    blocker: 0,
    critical: 0,
    high: 0,
    medium: 0,
    low: 0,
    info: 0,
  };
}

function roundTwoDecimals(value: number): number {
  return Math.round(value * 100) / 100;
}

export function normalizeProfileWeights(
  profile: Profile,
  activePillars: ReadonlySet<Pillar>,
): Record<ScoredPillar, number> {
  const baseWeights = PROFILE_WEIGHTS[profile];
  const result = Object.fromEntries(
    SCORED_PILLARS.map((pillar) => [pillar, 0]),
  ) as Record<ScoredPillar, number>;

  let activeWeightSum = 0;
  const activeScoredWithWeight: ScoredPillar[] = [];
  const activeScoredAll: ScoredPillar[] = [];

  for (const pillar of SCORED_PILLARS) {
    if (!activePillars.has(pillar)) {
      continue;
    }
    activeScoredAll.push(pillar);
    const weight = baseWeights[pillar] ?? 0;
    if (weight > 0) {
      activeWeightSum += weight;
      activeScoredWithWeight.push(pillar);
    }
  }

  if (activeWeightSum > 0) {
    for (const pillar of activeScoredWithWeight) {
      const weight = baseWeights[pillar] ?? 0;
      result[pillar] = weight / activeWeightSum;
    }
    return result;
  }

  if (activeScoredAll.length > 0) {
    const equalWeight = 1 / activeScoredAll.length;
    for (const pillar of activeScoredAll) {
      result[pillar] = equalWeight;
    }
  }

  return result;
}

export function computePillarScore(counts: SeverityCounts): number {
  let totalPenalty = 0;
  for (const severity of SEVERITIES) {
    const rule = SEVERITY_PENALTIES[severity];
    const penalty = Math.min(rule.cap, counts[severity] * rule.unit);
    totalPenalty += penalty;
  }
  return Math.max(0, 100 - totalPenalty);
}

function computePillarStatus(
  score: number,
  counts: SeverityCounts,
  mode: MaturityMode,
): PillarStatus {
  const threshold = MATURITY_THRESHOLDS[mode];
  if (counts.blocker > 0 || score < threshold.yellowMinScore) {
    return "red";
  }
  if (
    score < threshold.greenMinScore ||
    (!threshold.allowCriticalInGreen && counts.critical > 0)
  ) {
    return "yellow";
  }
  return "green";
}

export function buildRepairQueue(
  findings: readonly MetricFinding[],
): MetricFinding[] {
  return findings
    .filter((finding) => finding.severity !== "info")
    .slice()
    .sort((a, b) => {
      const severityDiff =
        SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
      if (severityDiff !== 0) {
        return severityDiff;
      }

      if (a.autoFixable !== b.autoFixable) {
        return a.autoFixable ? -1 : 1;
      }

      const idDiff = a.id.localeCompare(b.id);
      if (idDiff !== 0) {
        return idDiff;
      }

      const fileDiff = (a.evidence.file ?? "").localeCompare(
        b.evidence.file ?? "",
      );
      if (fileDiff !== 0) {
        return fileDiff;
      }

      const lineDiff = (a.evidence.line ?? 0) - (b.evidence.line ?? 0);
      if (lineDiff !== 0) {
        return lineDiff;
      }

      return a.fingerprint.localeCompare(b.fingerprint);
    });
}

export interface EvaluateScorecardInput {
  readonly profile: Profile;
  readonly mode: MaturityMode;
  readonly findings: readonly MetricFinding[];
  readonly activePillars: ReadonlySet<Pillar>;
  readonly collectorCoverage?: readonly CollectorCoverage[];
  readonly durationMs: number;
  readonly timestamp?: string;
  readonly gitCommit?: string;
  readonly arxVersion?: string;
}

export function evaluateScorecard(
  input: EvaluateScorecardInput,
): ScorecardSnapshot {
  const collectors = input.collectorCoverage ?? [];
  const unavailablePillars = new Set(
    collectors
      .filter((entry) => entry.status === "unavailable")
      .map((entry) => entry.pillar),
  );
  const normalizedWeights = normalizeProfileWeights(
    input.profile,
    new Set([...input.activePillars, ...unavailablePillars]),
  );

  const countsByPillar = Object.fromEntries(
    PILLARS.map((pillar) => [pillar, createEmptyCounts()]),
  ) as Record<Pillar, SeverityCounts>;

  let totalBlockers = 0;
  let totalCriticals = 0;

  for (const finding of input.findings) {
    const bucket = countsByPillar[finding.pillar];
    bucket[finding.severity] += 1;
    if (finding.severity === "blocker") {
      totalBlockers += 1;
    } else if (finding.severity === "critical") {
      totalCriticals += 1;
    }
  }

  const pillarScores = {} as Record<Pillar, PillarSummary>;
  let weightedSum = 0;
  let totalUsedWeight = 0;

  for (const pillar of PILLARS) {
    const counts = countsByPillar[pillar];
    const weight = pillar === "TELEMETRY" ? 0 : normalizedWeights[pillar];
    const unavailable = unavailablePillars.has(pillar);
    if (unavailable || !input.activePillars.has(pillar)) {
      pillarScores[pillar] = {
        score: 0,
        weight: roundTwoDecimals(weight),
        status: unavailable ? "unavailable" : "not_applicable",
        counts,
      };
      continue;
    }

    const score = pillar === "TELEMETRY" ? 100 : computePillarScore(counts);
    const status =
      pillar === "TELEMETRY"
        ? "green"
        : computePillarStatus(score, counts, input.mode);

    pillarScores[pillar] = {
      score,
      weight: roundTwoDecimals(weight),
      status,
      counts,
    };

    weightedSum += weight * score;
    totalUsedWeight += weight;
  }

  const incompleteReason =
    unavailablePillars.size > 0
      ? "One or more applicable checks could not complete."
      : totalUsedWeight === 0
        ? "No scored checks completed for this run."
        : undefined;
  const overallScore = Math.min(
    roundTwoDecimals(weightedSum),
    incompleteReason ? 99.99 : 100,
  );
  const measuredScore =
    totalUsedWeight > 0 ? roundTwoDecimals(weightedSum / totalUsedWeight) : 100;
  const blocked = totalBlockers > 0;
  const threshold = MATURITY_THRESHOLDS[input.mode];

  let status: TrafficLightStatus;
  if (blocked || measuredScore < threshold.yellowMinScore) {
    status = "red";
  } else if (
    incompleteReason ||
    measuredScore < threshold.greenMinScore ||
    (!threshold.allowCriticalInGreen && totalCriticals > 0)
  ) {
    status = "yellow";
  } else {
    status = "green";
  }

  const repairQueue = buildRepairQueue(input.findings);

  return ScorecardSnapshotSchema.parse({
    schemaVersion: ARX_SCHEMA_VERSION,
    arxVersion: input.arxVersion ?? ARX_VERSION,
    timestamp: input.timestamp ?? new Date().toISOString(),
    ...(input.gitCommit ? { gitCommit: input.gitCommit } : {}),
    profile: input.profile,
    mode: input.mode,
    status,
    blocked,
    overallScore,
    coverage: incompleteReason
      ? { status: "incomplete", reason: incompleteReason, collectors }
      : { status: "complete", collectors },
    pillarScores: pillarScores as PillarScores,
    findings: [...input.findings],
    repairQueue,
    durationMs: Math.max(0, Math.round(input.durationMs)),
  });
}

export function scorecardToExitCode(snapshot: ScorecardSnapshot): ExitCode {
  if (snapshot.blocked || snapshot.status === "red") {
    return EXIT_CODES.RED;
  }
  if (
    snapshot.status === "yellow" ||
    snapshot.coverage?.status === "incomplete"
  ) {
    return EXIT_CODES.YELLOW;
  }
  return EXIT_CODES.GREEN;
}
