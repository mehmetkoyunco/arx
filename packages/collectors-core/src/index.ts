import { ARX_SCHEMA_VERSION, type CollectorPlugin } from "@arx-hq/contracts";
import { createArchCircularCollector } from "./collectors/arch-circular.js";
import { createArchDocLintCollector } from "./collectors/arch-doc-lint.js";
import { createCodeDeadCollector } from "./collectors/code-dead.js";
import { createCodeLintCollector } from "./collectors/code-lint.js";
import { createCodeSlopCollector } from "./collectors/code-slop.js";
import { createCodeTypecheckCollector } from "./collectors/code-typecheck.js";
import { createOpsBuildCollector } from "./collectors/ops-build.js";
import { createOpsEnvExampleCollector } from "./collectors/ops-env-example.js";
import { createSecAuditCollector } from "./collectors/sec-audit.js";
import { createSecEnvGitCollector } from "./collectors/sec-env-git.js";
import { createSecSecretsCollector } from "./collectors/sec-secrets.js";
import { createSecUnsafeAstCollector } from "./collectors/sec-unsafe-ast.js";
import { createTestRunnerCollector } from "./collectors/test-runner.js";

export const COLLECTORS_CORE_SCHEMA_VERSION = ARX_SCHEMA_VERSION;

export * from "./collectors/arch-circular.js";
export * from "./collectors/arch-doc-lint.js";
export * from "./collectors/code-dead.js";
export * from "./collectors/code-lint.js";
export * from "./collectors/code-slop.js";
export * from "./collectors/code-typecheck.js";
export * from "./collectors/ops-build.js";
export * from "./collectors/ops-env-example.js";
export * from "./collectors/sec-audit.js";
export * from "./collectors/sec-env-git.js";
export * from "./collectors/sec-secrets.js";
export * from "./collectors/sec-unsafe-ast.js";
export * from "./collectors/test-runner.js";
export * from "./safe-fix.js";
export * from "./utils/exec.js";
export * from "./utils/files.js";

export function createCoreCollectors(): CollectorPlugin[] {
  return [
    createCodeTypecheckCollector(),
    createCodeLintCollector(),
    createCodeSlopCollector(),
    createCodeDeadCollector(),
    createArchDocLintCollector(),
    createArchCircularCollector(),
    createTestRunnerCollector(),
    createSecSecretsCollector(),
    createSecEnvGitCollector(),
    createSecAuditCollector(),
    createSecUnsafeAstCollector(),
    createOpsBuildCollector(),
    createOpsEnvExampleCollector(),
  ];
}
