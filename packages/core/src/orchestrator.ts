import {
  type CollectorCoverage,
  type CollectorPlugin,
  CollectorUnavailableError,
  createFindingFingerprint,
  type ExecutionContext,
  type ExitCode,
  type MetricFinding,
  type Pillar,
  type ProjectContext,
  type ScorecardSnapshot,
  type Tier,
} from "@arx-hq/contracts";
import { type RepairEvaluation, recordRepairCheck } from "./repair-tracker.js";
import { evaluateScorecard, scorecardToExitCode } from "./scoring.js";
import { detectGitCommit, writeScorecardState } from "./state-store.js";

export function resolveTiersToRun(tier: Tier): Tier[] {
  if (tier === "T1") {
    return ["T1"];
  }
  if (tier === "T2") {
    return ["T1", "T2"];
  }
  return ["T1", "T2", "T3"];
}

export interface OrchestratorOptions {
  readonly project: ProjectContext;
  readonly collectors: readonly CollectorPlugin[];
  readonly tier: Tier;
  readonly pillars?: readonly Pillar[];
  readonly changedFiles?: readonly string[];
  readonly ci?: boolean;
  readonly persistState?: boolean;
  readonly trackRepair?: boolean;
  readonly nowIso?: string;
}

export interface OrchestratorResult {
  readonly scorecard: ScorecardSnapshot;
  readonly exitCode: ExitCode;
  readonly executedCollectors: readonly string[];
  readonly skippedCollectors: readonly string[];
  readonly repairEvaluation?: RepairEvaluation;
}

function matchesStack(
  collector: CollectorPlugin,
  projectStacks: readonly string[],
): boolean {
  if (collector.supportedStacks.includes("*")) {
    return true;
  }
  return collector.supportedStacks.some((stack) =>
    projectStacks.includes(stack),
  );
}

export async function runOrchestrator(
  options: OrchestratorOptions,
): Promise<OrchestratorResult> {
  const startedAt = Date.now();
  const tiersToRun = resolveTiersToRun(options.tier);
  const tierSet = new Set<Tier>(tiersToRun);
  const pillarFilter = options.pillars
    ? new Set<Pillar>(options.pillars)
    : null;

  const execCtx: ExecutionContext = {
    ...options.project,
    tier: options.tier,
    tiersToRun,
    ...(options.pillars ? { pillars: options.pillars } : {}),
    ...(options.changedFiles ? { changedFiles: options.changedFiles } : {}),
    ci: options.ci ?? false,
  };

  const activePillars = new Set<Pillar>();
  const collectorCoverage: CollectorCoverage[] = [];
  const findings: MetricFinding[] = [];

  for (const collector of options.collectors) {
    const entry = { name: collector.name, pillar: collector.pillar };
    if (
      !tierSet.has(collector.tier) ||
      (pillarFilter && !pillarFilter.has(collector.pillar)) ||
      !matchesStack(collector, options.project.stacks)
    ) {
      collectorCoverage.push({ ...entry, status: "not_applicable" });
      continue;
    }

    let phase: "detect" | "run" = "detect";
    try {
      if (!(await collector.detect(options.project))) {
        collectorCoverage.push({ ...entry, status: "not_applicable" });
        continue;
      }
      phase = "run";
      findings.push(...(await collector.run(execCtx)));
      activePillars.add(collector.pillar);
      collectorCoverage.push({ ...entry, status: "passed" });
    } catch (error) {
      const unavailable = error instanceof CollectorUnavailableError;
      findings.push(
        ...(unavailable
          ? error.findings
          : [makeCollectorErrorFinding(collector, phase, error)]),
      );
      collectorCoverage.push({
        ...entry,
        status: "unavailable",
        reason: unavailable
          ? error.message
          : `The collector failed during ${phase}; see its finding.`,
      });
    }
  }

  const gitCommit = options.project.hasGit
    ? await detectGitCommit(options.project.rootDir)
    : undefined;

  const durationMs = Date.now() - startedAt;
  const scorecard = evaluateScorecard({
    profile: options.project.config.profile,
    mode: options.project.config.mode,
    findings,
    activePillars,
    collectorCoverage,
    durationMs,
    ...(options.nowIso ? { timestamp: options.nowIso } : {}),
    ...(gitCommit ? { gitCommit } : {}),
  });

  if (options.persistState ?? true) {
    await writeScorecardState(options.project.rootDir, scorecard);
  }

  let repairEvaluation: RepairEvaluation | undefined;
  if (options.trackRepair ?? false) {
    repairEvaluation = await recordRepairCheck(
      options.project.rootDir,
      scorecard.findings,
      options.project.config.repair,
      options.nowIso,
    );
  }

  return {
    scorecard,
    exitCode: scorecardToExitCode(scorecard),
    executedCollectors: collectorCoverage
      .filter((collector) => collector.status === "passed")
      .map((collector) => collector.name),
    skippedCollectors: collectorCoverage
      .filter((collector) => collector.status === "not_applicable")
      .map((collector) => collector.name),
    ...(repairEvaluation ? { repairEvaluation } : {}),
  };
}

function makeCollectorErrorFinding(
  collector: CollectorPlugin,
  phase: "detect" | "run",
  error: unknown,
): MetricFinding {
  const message = error instanceof Error ? error.message : String(error);
  return {
    id: "OPS-01",
    fingerprint: createFindingFingerprint({
      id: "OPS-01",
      collector: collector.name,
      detail: `${phase}:${message}`,
    }),
    pillar: collector.pillar,
    tier: collector.tier,
    severity: "high",
    title: `Collector ${collector.name} failed during ${phase}`,
    plainSummary: `The ${collector.name} quality check encountered an unexpected error and could not complete.`,
    evidence: { snippet: message.slice(0, 300) },
    autoFixable: false,
    repairHint: `Inspect collector "${collector.name}" error and verify local tooling: ${message}`,
    collector: collector.name,
  };
}
