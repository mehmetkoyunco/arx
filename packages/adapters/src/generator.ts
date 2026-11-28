import { renderAgentsArtifacts } from "./templates/agents.js";
import { renderCiWorkflowArtifact } from "./templates/ci.js";
import {
  renderArxConfigArtifact,
  renderDocsArtifacts,
} from "./templates/docs.js";
import type {
  AdapterArtifact,
  AdapterGenerateOptions,
  DetectedEnvironment,
} from "./types.js";

export function generateAdapterArtifacts(
  env: DetectedEnvironment,
  options: AdapterGenerateOptions = {},
): AdapterArtifact[] {
  const profile = options.profile ?? env.suggestedProfile;
  const mode = options.mode ?? "production";
  const todayIsoDate =
    options.todayIsoDate ?? new Date().toISOString().slice(0, 10);

  return [
    renderArxConfigArtifact(profile, mode),
    ...renderDocsArtifacts(env, profile, mode, todayIsoDate),
    ...renderAgentsArtifacts(env, profile, mode),
    renderCiWorkflowArtifact(env),
  ];
}
