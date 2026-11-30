import { detectEnvironment, generateAdapterArtifacts } from "@arx-hq/adapters";
import { MATURITY_MODES, PROFILES, type Profile } from "@arx-hq/contracts";
import {
  applySafeUpgrade,
  type DesiredFile,
  type UpgradeResult,
} from "@arx-hq/core";
import { z } from "zod";

export const InterviewAnswersSchema = z.object({
  productName: z.string().min(2).max(80),
  profile: z.enum(PROFILES),
  targetAudience: z.string().min(2).max(240),
  coreFlows: z.string().min(2).max(400),
  brandColor: z
    .string()
    .regex(
      /^#[0-9a-fA-F]{6}$/,
      "Brand color must be a 6-digit hex like #2563eb",
    )
    .default("#2563eb"),
  mode: z.enum(MATURITY_MODES).default("production"),
  appUrl: z.url().optional(),
});

export type InterviewAnswers = z.output<typeof InterviewAnswersSchema>;

function isWebProfile(profile: Profile): boolean {
  return profile === "saas-web" || profile === "landing";
}

export async function applyInterviewWizard(
  rootDir: string,
  rawInput: unknown,
): Promise<{
  readonly answers: InterviewAnswers;
  readonly upgrade: UpgradeResult;
}> {
  const answers = InterviewAnswersSchema.parse(rawInput);
  const env = await detectEnvironment(rootDir);
  const today = new Date().toISOString().slice(0, 10);

  const baseArtifacts = generateAdapterArtifacts(
    { ...env, projectName: answers.productName },
    {
      profile: answers.profile,
      mode: answers.mode,
      todayIsoDate: today,
    },
  );

  const enrichedProjectMd = [
    `# ${answers.productName} — Project Scope`,
    "",
    "## Product Brief (Generated via Arx Studio Interview)",
    `- **Profile:** \`${answers.profile}\` | **Maturity Mode:** \`${answers.mode}\``,
    `- **Target Audience:** ${answers.targetAudience}`,
    `- **Core User Flows:** ${answers.coreFlows}`,
    `- **Primary Brand Token:** \`${answers.brandColor}\``,
    ...(answers.appUrl ? [`- **Preview URL:** ${answers.appUrl}`] : []),
    "",
    "## Definition of Done",
    "- `arx check` passes with `0 Blocker` and GREEN status.",
    "- `docs/STATUS.md` remains <= 50 lines.",
    "",
  ].join("\n");

  const configContent = [
    'import { defineArxConfig } from "@arx-hq/contracts";',
    "",
    "export default defineArxConfig({",
    `  profile: "${answers.profile}",`,
    `  mode: "${answers.mode}",`,
    ...(answers.appUrl ? [`  appUrl: "${answers.appUrl}",`] : []),
    "  budgets: {",
    "    statusMaxLines: 50,",
    "    agentsMaxLines: 200,",
    "    maxFileLines: 400,",
    "  },",
    "  repair: {",
    "    maxAttempts: 3,",
    "    stopOnRepeatedFingerprint: true,",
    "    createCheckpointBranch: true,",
    "  },",
    '  ignorePaths: ["dist/**", "build/**", "out/**", ".next/**", ".test-dist/**", "coverage/**", ".arx/**", ".claude/worktrees/**", ".worktrees/**", "node_modules/**"],',
    "});",
    "",
  ].join("\n");

  const desiredFiles: DesiredFile[] = baseArtifacts.map((artifact) => {
    if (artifact.path === "docs/PROJECT.md") {
      return { ...artifact, content: enrichedProjectMd };
    }
    if (artifact.path === "arx.config.ts") {
      return { ...artifact, content: configContent };
    }
    return artifact;
  });

  if (isWebProfile(answers.profile)) {
    desiredFiles.push({
      path: "src/styles/tokens.css",
      ownership: "user-owned",
      content: [
        ":root {",
        `  --arx-color-brand: ${answers.brandColor};`,
        "  --arx-color-surface: #ffffff;",
        "  --arx-color-text: #0f172a;",
        "  --arx-radius-md: 10px;",
        "}",
        "",
      ].join("\n"),
    });
  }

  const upgrade = await applySafeUpgrade(rootDir, desiredFiles);
  return { answers, upgrade };
}
