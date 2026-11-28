import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { gzipSync } from "node:zlib";
import {
  type CollectorPlugin,
  createFindingFingerprint,
  type MetricFinding,
} from "@arx-hq/contracts";
import { pathExists, walkProjectFiles } from "../utils/walk.js";

const BUNDLE_DIRS = ["dist/assets", ".next/static/chunks", "build/assets"];
const MEDIA_DIRS = ["public", "assets", "src/assets"];
const IMAGE_EXTENSIONS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".bmp",
  ".gif",
  ".tiff",
]);
const MAX_UNOPTIMIZED_IMAGE_BYTES = 500 * 1024;

export function createPerfBundleCollector(): CollectorPlugin {
  return {
    name: "perf-bundle-media",
    pillar: "PERF",
    tier: "T2",
    supportedStacks: ["nextjs", "vite", "react", "web"],
    async detect(ctx) {
      for (const relDir of [...BUNDLE_DIRS, ...MEDIA_DIRS]) {
        if (await pathExists(path.resolve(ctx.rootDir, relDir))) {
          return true;
        }
      }
      return false;
    },
    async run(ctx) {
      const findings: MetricFinding[] = [];
      let totalJsGzipBytes = 0;

      for (const relDir of BUNDLE_DIRS) {
        const absDir = path.resolve(ctx.rootDir, relDir);
        if (!(await pathExists(absDir))) {
          continue;
        }
        const jsFiles = await walkProjectFiles({
          rootDir: absDir,
          ignorePaths: [],
          extensions: new Set([".js", ".mjs"]),
          includeBuildDirs: true,
        });
        for (const relJs of jsFiles) {
          const buf = await readFile(path.join(absDir, relJs));
          totalJsGzipBytes += gzipSync(buf).byteLength;
        }
      }

      const gzipKb = Math.round((totalJsGzipBytes / 1024) * 10) / 10;
      if (gzipKb > ctx.config.budgets.initialJsKb) {
        findings.push({
          id: "PERF-02",
          fingerprint: createFindingFingerprint({
            id: "PERF-02",
            collector: "perf-bundle-media",
            detail: "initial-js-budget",
          }),
          pillar: "PERF",
          tier: "T2",
          severity: "high",
          title: `JS bundle gzip size (${gzipKb}KB) exceeds ${ctx.config.budgets.initialJsKb}KB budget`,
          plainSummary: `JavaScript bundle is ${gzipKb}KB gzipped, exceeding the ${ctx.config.budgets.initialJsKb}KB performance budget.`,
          evidence: {
            snippet: `gzip=${gzipKb}KB > budget=${ctx.config.budgets.initialJsKb}KB`,
          },
          autoFixable: false,
          repairHint:
            "Code-split heavy dependencies via dynamic import() and remove unused libraries.",
          collector: "perf-bundle-media",
        });
      }

      for (const relDir of MEDIA_DIRS) {
        const absDir = path.resolve(ctx.rootDir, relDir);
        if (!(await pathExists(absDir))) {
          continue;
        }
        const mediaFiles = await walkProjectFiles({
          rootDir: absDir,
          ignorePaths: [],
          extensions: IMAGE_EXTENSIONS,
          includeBuildDirs: true,
        });
        for (const relMedia of mediaFiles) {
          const absMedia = path.join(absDir, relMedia);
          const info = await stat(absMedia);
          if (info.size > MAX_UNOPTIMIZED_IMAGE_BYTES) {
            const kb = Math.round(info.size / 1024);
            const displayRel = `${relDir}/${relMedia}`;
            findings.push({
              id: "PERF-03",
              fingerprint: createFindingFingerprint({
                id: "PERF-03",
                collector: "perf-bundle-media",
                file: displayRel,
                detail: "oversized-image",
              }),
              pillar: "PERF",
              tier: "T2",
              severity: "medium",
              title: `Unoptimized image > 500KB (${kb}KB): ${displayRel}`,
              plainSummary: `Image "${displayRel}" is ${kb}KB and will slow down page loads.`,
              evidence: { file: displayRel, snippet: `${kb}KB` },
              autoFixable: false,
              repairHint: `Convert ${displayRel} to compressed WebP/AVIF under 500KB and enable lazy loading.`,
              collector: "perf-bundle-media",
            });
          }
        }
      }

      return findings;
    },
  };
}
