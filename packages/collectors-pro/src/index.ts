import { ARX_SCHEMA_VERSION, type CollectorPlugin } from "@arx-hq/contracts";
import { createOpsLicenseCollector } from "./collectors/ops-license.js";
import { createOpsMigrationSafetyCollector } from "./collectors/ops-migration-safety.js";
import { createSecPiiLogCollector } from "./collectors/sec-pii-log.js";
import { createSecRlsSqlCollector } from "./collectors/sec-rls-sql.js";
import { createSecVibeAuthCollector } from "./collectors/sec-vibe-auth.js";
import { createSecWebhookCollector } from "./collectors/sec-webhook.js";
import { createTelemetryTrendCollector } from "./collectors/telemetry-trends.js";

export const COLLECTORS_PRO_SCHEMA_VERSION = ARX_SCHEMA_VERSION;

export * from "./collectors/ops-license.js";
export * from "./collectors/ops-migration-safety.js";
export * from "./collectors/sec-pii-log.js";
export * from "./collectors/sec-rls-sql.js";
export * from "./collectors/sec-vibe-auth.js";
export * from "./collectors/sec-webhook.js";
export * from "./collectors/telemetry-trends.js";

export function createProCollectors(): CollectorPlugin[] {
  return [
    createSecVibeAuthCollector(),
    createSecRlsSqlCollector(),
    createSecWebhookCollector(),
    createSecPiiLogCollector(),
    createOpsLicenseCollector(),
    createOpsMigrationSafetyCollector(),
    createTelemetryTrendCollector(),
  ];
}
