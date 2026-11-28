import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  computeDistTag,
  isValidSemver,
  loadWorkspacePackages,
  resolveTopologicalOrder,
  type WorkspacePackageRecord,
} from "../../scripts/release-lib.mjs";
import { runReleasePreflight } from "../../scripts/release-preflight.mjs";

const REPO_ROOT = path.resolve(import.meta.dirname, "../..");

describe("npm release pipeline utilities", () => {
  it("validates semver and computes deterministic npm dist-tags", () => {
    expect(isValidSemver("0.4.0-alpha.1")).toBe(true);
    expect(isValidSemver("1.0.0")).toBe(true);
    expect(isValidSemver("v0.4.0")).toBe(false);

    expect(computeDistTag("0.4.0-alpha.0")).toBe("alpha");
    expect(computeDistTag("0.4.0-beta.2")).toBe("beta");
    expect(computeDistTag("1.0.0-rc.1")).toBe("next");
    expect(computeDistTag("1.0.0")).toBe("latest");
  });

  it("orders all 10 workspace packages topologically with @arx-hq/contracts first and @arx-hq/cli last", async () => {
    const packages = await loadWorkspacePackages(REPO_ROOT);
    const ordered = resolveTopologicalOrder(packages);
    const names = ordered.map((pkg) => pkg.name);

    expect(names).toHaveLength(10);
    expect(names[0]).toBe("@arx-hq/contracts");
    expect(names.indexOf("@arx-hq/core")).toBeGreaterThan(
      names.indexOf("@arx-hq/contracts"),
    );
    expect(names.indexOf("@arx-hq/cli")).toBeGreaterThan(
      names.indexOf("@arx-hq/core"),
    );
    expect(names.indexOf("@arx-hq/cli")).toBeGreaterThan(
      names.indexOf("@arx-hq/studio"),
    );
    expect(names.indexOf("@arx-hq/cli")).toBeGreaterThan(
      names.indexOf("@arx-hq/mcp"),
    );
  });

  it("rejects circular workspace dependencies during topological sort", () => {
    const cyclic: WorkspacePackageRecord[] = [
      {
        dir: "packages/a",
        absDir: "/a",
        pkgPath: "/a/package.json",
        name: "@arx-hq/a",
        version: "1.0.0",
        manifest: {
          name: "@arx-hq/a",
          version: "1.0.0",
          dependencies: { "@arx-hq/b": "workspace:*" },
        },
      },
      {
        dir: "packages/b",
        absDir: "/b",
        pkgPath: "/b/package.json",
        name: "@arx-hq/b",
        version: "1.0.0",
        manifest: {
          name: "@arx-hq/b",
          version: "1.0.0",
          dependencies: { "@arx-hq/a": "workspace:*" },
        },
      },
    ];

    expect(() => resolveTopologicalOrder(cyclic)).toThrow(
      /Circular workspace dependency/i,
    );
  });

  it("passes metadata, LICENSE, README, and version-sync release preflight across the monorepo", async () => {
    const result = await runReleasePreflight(REPO_ROOT, { skipPack: true });
    expect(result.errors).toEqual([]);
    expect(result.ok).toBe(true);
    expect(result.publishOrder).toHaveLength(10);
  });
});
