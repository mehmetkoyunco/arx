import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  type CollectorPlugin,
  createFindingFingerprint,
} from "@arx-hq/contracts";
import { TS_JS_EXTENSIONS, walkFiles } from "../utils/files.js";
import { extractRelativeSpecifiers, resolveLocalImport } from "./code-dead.js";

export function detectCyclesInGraph(
  graph: ReadonlyMap<string, readonly string[]>,
): string[][] {
  const visited = new Set<string>();
  const stack: string[] = [];
  const inStack = new Set<string>();
  const uniqueCycles = new Map<string, string[]>();

  function dfs(node: string): void {
    visited.add(node);
    inStack.add(node);
    stack.push(node);

    const neighbors = graph.get(node) ?? [];
    for (const next of neighbors) {
      if (!visited.has(next)) {
        dfs(next);
      } else if (inStack.has(next)) {
        const startIdx = stack.indexOf(next);
        if (startIdx !== -1) {
          const cycleNodes = stack.slice(startIdx);
          const canonicalKey = canonicalizeCycle(cycleNodes);
          if (!uniqueCycles.has(canonicalKey)) {
            uniqueCycles.set(canonicalKey, [...cycleNodes, next]);
          }
        }
      }
    }

    stack.pop();
    inStack.delete(node);
  }

  const sortedNodes = Array.from(graph.keys()).sort();
  for (const node of sortedNodes) {
    if (!visited.has(node)) {
      dfs(node);
    }
  }

  return Array.from(uniqueCycles.values());
}

function canonicalizeCycle(nodes: readonly string[]): string {
  if (nodes.length === 0) {
    return "";
  }
  let minIdx = 0;
  for (let i = 1; i < nodes.length; i += 1) {
    const cur = nodes[i] ?? "";
    const best = nodes[minIdx] ?? "";
    if (cur.localeCompare(best) < 0) {
      minIdx = i;
    }
  }
  const rotated = [...nodes.slice(minIdx), ...nodes.slice(0, minIdx)];
  return rotated.join(" -> ");
}

export function createArchCircularCollector(): CollectorPlugin {
  return {
    name: "arch-circular-deps",
    pillar: "ARCH",
    tier: "T2",
    supportedStacks: ["ts-node", "nextjs", "vite", "*"],
    async detect(ctx) {
      const files = await walkFiles({
        rootDir: ctx.rootDir,
        ignorePaths: ctx.config.ignorePaths,
        extensions: TS_JS_EXTENSIONS,
      });
      return files.length > 0;
    },
    async run(ctx) {
      const files = await walkFiles({
        rootDir: ctx.rootDir,
        ignorePaths: ctx.config.ignorePaths,
        extensions: TS_JS_EXTENSIONS,
      });
      const allSet = new Set(files);
      const graph = new Map<string, string[]>();

      for (const relFile of files) {
        const content = await readFile(
          path.resolve(ctx.rootDir, relFile),
          "utf8",
        );
        const deps: string[] = [];
        for (const specifier of extractRelativeSpecifiers(
          relFile,
          content,
          true,
        )) {
          const resolved = resolveLocalImport(relFile, specifier, allSet);
          if (resolved && resolved !== relFile) {
            deps.push(resolved);
          }
        }
        graph.set(relFile, deps);
      }

      const cycles = detectCyclesInGraph(graph);
      return cycles.map((cycle) => {
        const chain = cycle.join(" -> ");
        const firstFile = cycle[0];
        return {
          id: "ARCH-02",
          fingerprint: createFindingFingerprint({
            id: "ARCH-02",
            collector: "arch-circular-deps",
            detail: chain,
          }),
          pillar: "ARCH",
          tier: "T2",
          severity: "high",
          title: `Circular import detected: ${chain}`,
          plainSummary: `Modules depend on each other in a cycle (${chain}), causing fragile initialization order.`,
          evidence: {
            ...(firstFile ? { file: firstFile } : {}),
            snippet: chain,
          },
          autoFixable: false,
          repairHint: `Break circular dependency (${chain}) by extracting shared types/logic into a lower-level module.`,
          collector: "arch-circular-deps",
        };
      });
    },
  };
}
