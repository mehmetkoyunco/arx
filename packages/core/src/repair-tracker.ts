import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import {
  ARX_PATHS,
  ARX_SCHEMA_VERSION,
  type MetricFinding,
  type RepairConfig,
  type RepairState,
  RepairStateSchema,
} from "@arx-hq/contracts";
import { writeFileAtomically } from "./atomic-write.js";

export interface RepairEvaluation {
  readonly state: RepairState;
  readonly canRetry: boolean;
  readonly shouldEscalate: boolean;
  readonly reason?: string;
}

export function evaluateRepairAttempt(
  previousState: RepairState | null,
  findings: readonly MetricFinding[],
  config: RepairConfig,
  nowIso: string = new Date().toISOString(),
): RepairEvaluation {
  const actionableFingerprints = Array.from(
    new Set(
      findings
        .filter((finding) => finding.severity !== "info")
        .map((finding) => finding.fingerprint),
    ),
  ).sort();

  if (actionableFingerprints.length === 0) {
    const cleanState = RepairStateSchema.parse({
      schemaVersion: ARX_SCHEMA_VERSION,
      attempts: 0,
      maxAttempts: config.maxAttempts,
      lastFingerprints: [],
      repeatedFingerprints: [],
      escalated: false,
      updatedAt: nowIso,
    });
    return {
      state: cleanState,
      canRetry: true,
      shouldEscalate: false,
    };
  }

  const prevSet = new Set(previousState?.lastFingerprints ?? []);
  const repeatedFingerprints = actionableFingerprints.filter((fp) =>
    prevSet.has(fp),
  );
  const attempts = (previousState?.attempts ?? 0) + 1;

  let shouldEscalate = false;
  let reason: string | undefined;

  if (config.stopOnRepeatedFingerprint && repeatedFingerprints.length > 0) {
    shouldEscalate = true;
    reason = `Repeated finding fingerprint detected (${repeatedFingerprints.length} recurring issue(s)); stopping to avoid repair loop.`;
  } else if (attempts > config.maxAttempts) {
    shouldEscalate = true;
    reason = `Maximum repair attempts (${config.maxAttempts}) exceeded (attempt ${attempts}).`;
  }

  const state = RepairStateSchema.parse({
    schemaVersion: ARX_SCHEMA_VERSION,
    attempts,
    maxAttempts: config.maxAttempts,
    lastFingerprints: actionableFingerprints,
    repeatedFingerprints,
    escalated: shouldEscalate,
    ...(reason ? { escalationReason: reason } : {}),
    updatedAt: nowIso,
  });

  return {
    state,
    canRetry: !shouldEscalate,
    shouldEscalate,
    ...(reason ? { reason } : {}),
  };
}

export async function loadRepairState(
  rootDir: string,
): Promise<RepairState | null> {
  const statePath = path.resolve(rootDir, ARX_PATHS.REPAIR_STATE);
  try {
    const raw = await readFile(statePath, "utf8");
    return RepairStateSchema.parse(JSON.parse(raw));
  } catch (error) {
    if (isFileNotFound(error)) {
      return null;
    }
    throw error;
  }
}

export async function saveRepairState(
  rootDir: string,
  state: RepairState,
): Promise<void> {
  const statePath = path.resolve(rootDir, ARX_PATHS.REPAIR_STATE);
  await mkdir(path.dirname(statePath), { recursive: true });
  await writeFileAtomically(statePath, `${JSON.stringify(state, null, 2)}\n`);
}

export async function recordRepairCheck(
  rootDir: string,
  findings: readonly MetricFinding[],
  config: RepairConfig,
  nowIso?: string,
): Promise<RepairEvaluation> {
  const previous = await loadRepairState(rootDir);
  const evaluation = evaluateRepairAttempt(previous, findings, config, nowIso);
  await saveRepairState(rootDir, evaluation.state);
  return evaluation;
}

function isFileNotFound(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "ENOENT"
  );
}
