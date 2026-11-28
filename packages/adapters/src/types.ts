import type {
  FileOwnershipMode,
  MaturityMode,
  PackageManager,
  Profile,
} from "@arx-hq/contracts";

export type SupportedAgentTool = "claude" | "cursor" | "codex";

export type AdapterMergeStyle = "markdown" | "yaml" | "json-hooks";

export interface DetectedEnvironment {
  readonly rootDir: string;
  readonly projectName: string;
  readonly stacks: readonly string[];
  readonly packageManager: PackageManager;
  readonly hasGit: boolean;
  readonly hasTypeScript: boolean;
  readonly hasBiome: boolean;
  readonly hasEslint: boolean;
  readonly suggestedProfile: Profile;
  readonly detectedAgents: readonly SupportedAgentTool[];
}

export interface AdapterArtifact {
  readonly path: string;
  readonly ownership: FileOwnershipMode;
  readonly content: string;
  readonly mergeStyle?: AdapterMergeStyle;
}

export interface AdapterGenerateOptions {
  readonly profile?: Profile;
  readonly mode?: MaturityMode;
  readonly todayIsoDate?: string;
}
