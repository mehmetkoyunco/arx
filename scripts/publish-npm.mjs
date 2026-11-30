import path from "node:path";
import {
  computeDistTag,
  loadWorkspacePackages,
  resolveTopologicalOrder,
  runPnpm,
} from "./release-lib.mjs";

function parseArgs(argv) {
  let dryRun = false;
  let provenance = process.env.GITHUB_ACTIONS === "true";
  let explicitTag = "";
  let skipVerifyRegistry = false;

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--dry-run") {
      dryRun = true;
    } else if (token === "--provenance") {
      provenance = true;
    } else if (token === "--no-provenance") {
      provenance = false;
    } else if (token === "--skip-verify-registry") {
      skipVerifyRegistry = true;
    } else if (token === "--tag" && argv[i + 1]) {
      explicitTag = argv[i + 1];
      i += 1;
    }
  }

  return { dryRun, provenance, explicitTag, skipVerifyRegistry };
}

async function isVersionPublished(pkgName, version) {
  const url = `https://registry.npmjs.org/${encodeURIComponent(pkgName)}/${encodeURIComponent(version)}`;
  try {
    const response = await fetch(url, {
      headers: { Accept: "application/json" },
    });
    return response.status === 200;
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.warn(
      `[WARN] Could not query npm registry for ${pkgName}@${version} (${msg}); proceeding.`,
    );
    return false;
  }
}

async function waitForRegistryVisibility(pkgName, version) {
  const maxAttempts = 5;
  const metaUrl = `https://registry.npmjs.org/${encodeURIComponent(pkgName)}/${encodeURIComponent(version)}`;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      // arx-ignore PERF-04 --reason "Sequential retry backoff polling until npm packument propagates"
      const res = await fetch(`${metaUrl}?t=${Date.now()}`, {
        headers: { Accept: "application/json" },
      });
      if (res.status === 200) {
        const data = await res.json();
        const tarballUrl = data?.dist?.tarball;
        if (typeof tarballUrl === "string") {
          // arx-ignore PERF-04 --reason "Sequential retry backoff polling until npm tarball blob propagates"
          const tRes = await fetch(`${tarballUrl}?t=${Date.now()}`, {
            method: "HEAD",
          });
          if (tRes.status === 200) {
            return true;
          }
        }
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      console.warn(
        `[WARN] Visibility check error for ${pkgName}@${version}: ${msg}`,
      );
    }
    if (attempt < maxAttempts) {
      await new Promise((resolve) => setTimeout(resolve, 3000));
    }
  }
  return false;
}

export async function publishWorkspacePackages(rootDir, options = {}) {
  const packages = await loadWorkspacePackages(rootDir);
  const ordered = resolveTopologicalOrder(packages);
  const version = ordered[0]?.version ?? "";
  const distTag = options.explicitTag || computeDistTag(version);
  const dryRun = Boolean(options.dryRun);
  const provenance = Boolean(options.provenance) && !dryRun;

  console.log(
    `[INFO] Publishing ${ordered.length} packages for v${version} (tag: "${distTag}", dryRun: ${dryRun}, provenance: ${provenance})`,
  );

  const published = [];
  const skipped = [];

  for (const pkg of ordered) {
    const alreadyLive =
      !dryRun && (await isVersionPublished(pkg.name, pkg.version));
    if (alreadyLive) {
      console.log(
        `[SKIP] ${pkg.name}@${pkg.version} is already published on npm`,
      );
      skipped.push(pkg.name);
      continue;
    }

    const args = [
      "publish",
      "--access",
      "public",
      "--no-git-checks",
      "--tag",
      distTag,
    ];
    if (provenance) {
      args.push("--provenance");
    }
    if (dryRun) {
      args.push("--dry-run");
    }

    console.log(`[RUN]  ${pkg.name}@${pkg.version} -> pnpm ${args.join(" ")}`);
    const result = runPnpm(args, { cwd: pkg.absDir, stdio: "inherit" });
    if (result.status !== 0) {
      throw new Error(
        `Failed to publish ${pkg.name}@${pkg.version} (exit code ${result.status ?? "unknown"})`,
      );
    }
    published.push(pkg.name);
    if (!dryRun) {
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
  }

  if (!dryRun && !options.skipVerifyRegistry && published.length > 0) {
    console.log("[INFO] Verifying published versions on registry.npmjs.org...");
    for (const pkgName of published) {
      const visible = await waitForRegistryVisibility(pkgName, version);
      if (!visible) {
        console.warn(
          `[WARN] ${pkgName}@${version} published cleanly but registry propagation is still pending.`,
        );
      } else {
        console.log(`[OK]   Verified live on npm: ${pkgName}@${version}`);
      }
    }
  }

  return { version, distTag, published, skipped };
}

const isDirectExecution =
  process.argv[1] &&
  path.resolve(process.argv[1]) ===
    path.resolve(
      new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"),
    );

if (isDirectExecution) {
  const args = parseArgs(process.argv.slice(2));
  try {
    const summary = await publishWorkspacePackages(process.cwd(), args);
    console.log(
      `[OK]   Completed npm ${args.dryRun ? "dry-run" : "publish"}: ${summary.published.length} published, ${summary.skipped.length} skipped.`,
    );
  } catch (error) {
    console.error(
      `[FAIL] ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exitCode = 1;
  }
}
