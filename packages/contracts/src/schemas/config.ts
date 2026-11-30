import { z } from "zod";
import { MaturityModeSchema, ProfileSchema } from "./scorecard.js";

export const ViewportSchema = z.object({
  name: z.string().min(1),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
});

export type ViewportConfig = z.infer<typeof ViewportSchema>;

export const DEFAULT_VIEWPORTS: ViewportConfig[] = [
  { name: "mobile", width: 375, height: 812 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "desktop", width: 1440, height: 900 },
];

export const DEFAULT_IGNORE_PATHS: string[] = [
  "dist/**",
  "build/**",
  "out/**",
  ".next/**",
  ".nuxt/**",
  ".svelte-kit/**",
  ".turbo/**",
  ".vercel/**",
  ".cache/**",
  ".test-dist/**",
  "coverage/**",
  ".arx/**",
  ".claude/worktrees/**",
  ".worktrees/**",
  "node_modules/**",
];

export const BudgetsSchema = z.object({
  statusMaxLines: z.number().int().positive().default(50),
  agentsMaxLines: z.number().int().positive().default(200),
  docBudgetSeverity: z.enum(["low", "medium", "high"]).default("low"),
  maxFileLines: z.number().int().positive().default(400),
  initialJsKb: z.number().positive().default(250),
  lcpMs: z.number().positive().default(2500),
  cls: z.number().min(0).max(1).default(0.1),
});

export type BudgetsConfig = z.infer<typeof BudgetsSchema>;

export const RepairConfigSchema = z.object({
  maxAttempts: z.number().int().min(1).max(10).default(3),
  stopOnRepeatedFingerprint: z.boolean().default(true),
  createCheckpointBranch: z.boolean().default(true),
});

export type RepairConfig = z.infer<typeof RepairConfigSchema>;

export const ArxConfigSchema = z.object({
  profile: ProfileSchema.default("saas-web"),
  mode: MaturityModeSchema.default("production"),
  appUrl: z.url().optional(),
  viewports: z
    .array(ViewportSchema)
    .min(1)
    .default(() => [...DEFAULT_VIEWPORTS]),
  budgets: BudgetsSchema.default(() => BudgetsSchema.parse({})),
  repair: RepairConfigSchema.default(() => RepairConfigSchema.parse({})),
  ignorePaths: z
    .array(z.string().min(1))
    .default(() => [...DEFAULT_IGNORE_PATHS]),
});

export type ArxConfigInput = z.input<typeof ArxConfigSchema>;
export type ArxConfig = z.output<typeof ArxConfigSchema>;

export function defineArxConfig(config: ArxConfigInput = {}): ArxConfig {
  return ArxConfigSchema.parse(config);
}
