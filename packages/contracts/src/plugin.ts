import type { Pillar, Tier } from "./constants.js";
import type { ArxConfig } from "./schemas/config.js";
import type { MetricFinding } from "./schemas/finding.js";

export type PackageManager = "pnpm" | "npm" | "yarn" | "bun" | "unknown";

export interface ProjectContext {
  readonly rootDir: string;
  readonly config: ArxConfig;
  readonly stacks: readonly string[];
  readonly packageManager: PackageManager;
  readonly hasGit: boolean;
}

export interface ExecutionContext extends ProjectContext {
  readonly tier: Tier;
  readonly tiersToRun: readonly Tier[];
  readonly pillars?: readonly Pillar[];
  readonly changedFiles?: readonly string[];
  readonly ci: boolean;
}

export interface FixResult {
  readonly fixedCount: number;
  readonly modifiedFiles: readonly string[];
  readonly messages: readonly string[];
}

export class CollectorUnavailableError extends Error {
  constructor(
    reason: string,
    readonly findings: readonly MetricFinding[] = [],
  ) {
    super(reason);
    this.name = "CollectorUnavailableError";
  }
}

export interface CollectorPlugin {
  readonly name: string;
  readonly pillar: Pillar;
  readonly tier: Tier;
  readonly supportedStacks: readonly string[];
  detect(ctx: ProjectContext): Promise<boolean>;
  run(ctx: ExecutionContext): Promise<MetricFinding[]>;
  autoFix?(
    ctx: ExecutionContext,
    findings: readonly MetricFinding[],
  ): Promise<FixResult>;
}
