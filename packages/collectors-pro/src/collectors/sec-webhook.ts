import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  type CollectorPlugin,
  createFindingFingerprint,
  type MetricFinding,
  noteNonProductionFinding,
} from "@arx-hq/contracts";
import { isSuppressedAtLine, TS_JS_EXT, walkFiles } from "../utils/walk.js";

const WEBHOOK_FILE_REGEX = /(?:^|\/)webhooks?(?:\/|\.|[-_])/i;

const SIGNATURE_VERIFICATION_REGEX =
  /\b(?:constructEvent|verifyWebhook|validateEvent|verifySignature|createHmac|timingSafeEqual|Webhook)\b|stripe-signature|webhook-signature|x-signature|svix-signature|polar-signature/i;

export function scanWebhookSignature(
  relFile: string,
  content: string,
): MetricFinding[] {
  if (!WEBHOOK_FILE_REGEX.test(relFile)) {
    return [];
  }
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  if (isSuppressedAtLine(lines, 1, "SEC-07")) {
    return [];
  }
  if (SIGNATURE_VERIFICATION_REGEX.test(content)) {
    return [];
  }

  return [
    noteNonProductionFinding({
      id: "SEC-07",
      fingerprint: createFindingFingerprint({
        id: "SEC-07",
        collector: "sec-webhook",
        file: relFile,
        detail: "missing-webhook-signature",
      }),
      pillar: "SEC",
      tier: "T2",
      severity: "blocker",
      title: `Unsigned webhook handler in ${relFile}`,
      plainSummary: `Webhook endpoint ${relFile} does not verify cryptographic signatures, allowing forged payment or billing events.`,
      evidence: { file: relFile, line: 1 },
      autoFixable: false,
      repairHint: `Verify the raw request body signature (e.g. Stripe constructEvent, Polar validateEvent, or HMAC + timingSafeEqual) before processing events in ${relFile}.`,
      collector: "sec-webhook",
    }),
  ];
}

export function createSecWebhookCollector(): CollectorPlugin {
  return {
    name: "sec-webhook",
    pillar: "SEC",
    tier: "T2",
    supportedStacks: ["ts-node", "nextjs", "backend-api", "vite"],
    async detect(ctx) {
      const files = await walkFiles({
        rootDir: ctx.rootDir,
        ignorePaths: ctx.config.ignorePaths,
        extensions: TS_JS_EXT,
      });
      return files.some((f) => WEBHOOK_FILE_REGEX.test(f));
    },
    async run(ctx) {
      const files = (
        await walkFiles({
          rootDir: ctx.rootDir,
          ignorePaths: ctx.config.ignorePaths,
          extensions: TS_JS_EXT,
        })
      ).filter(
        (f) =>
          WEBHOOK_FILE_REGEX.test(f) &&
          !f.includes("/test/") &&
          !f.includes("/tests/") &&
          !/\.test\.[a-z]+$/.test(f),
      );

      const findings: MetricFinding[] = [];
      for (const relFile of files) {
        const content = await readFile(
          path.resolve(ctx.rootDir, relFile),
          "utf8",
        );
        findings.push(...scanWebhookSignature(relFile, content));
      }
      return findings;
    },
  };
}
