import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  computeDistTag,
  isValidSemver,
  loadWorkspacePackages,
  REPO_BUGS_URL,
  REPO_GIT_URL,
  REPO_HOMEPAGE,
  readTarEntries,
  resolveTopologicalOrder,
  runPnpm,
} from "./release-lib.mjs";

function parseArgs(argv) {
  let expectedTag = "";
  let skipPack = false;
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--skip-pack") {
      skipPack = true;
    } else if (token === "--expected-tag" && argv[i + 1]) {
      expectedTag = argv[i + 1];
      i += 1;
    }
  }
  return { expectedTag, skipPack };
}

function collectDependencyErrors(pkgName, manifest) {
  const errors = [];
  const fields = ["dependencies", "optionalDependencies", "peerDependencies"];
  for (const field of fields) {
    const deps = manifest[field];
    if (!deps || typeof deps !== "object") {
      continue;
    }
    for (const [dep, range] of Object.entries(deps)) {
      if (typeof range === "string" && range.startsWith("workspace:")) {
        errors.push(
          `${pkgName}: packed ${field}.${dep} leaked "${range}" protocol`,
        );
      }
    }
  }
  return errors;
}

async function inspectPackedTarballs(orderedPackages) {
  const errors = [];
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "arx-preflight-"));

  try {
    for (const pkg of orderedPackages) {
      const packRes = runPnpm(["pack", "--pack-destination", tempDir], {
        cwd: pkg.absDir,
      });
      if (packRes.status !== 0) {
        errors.push(
          `${pkg.name}: pnpm pack failed (${packRes.stderr || packRes.stdout})`,
        );
      }
    }

    const files = (await readdir(tempDir)).filter((f) => f.endsWith(".tgz"));
    if (files.length !== orderedPackages.length) {
      errors.push(
        `Expected ${orderedPackages.length} packed tarballs, found ${files.length}`,
      );
      return errors;
    }

    for (const file of files) {
      const buffer = await readFile(path.join(tempDir, file));
      const entries = readTarEntries(buffer);
      const pkgJsonRaw = entries.get("package/package.json");
      if (!pkgJsonRaw) {
        errors.push(`${file}: missing package/package.json inside tarball`);
        continue;
      }

      const packedPkg = JSON.parse(pkgJsonRaw.toString("utf8"));
      errors.push(...collectDependencyErrors(packedPkg.name, packedPkg));

      const dotExport = packedPkg.exports?.["."];
      if (
        dotExport &&
        typeof dotExport === "object" &&
        "@arx-hq/source" in dotExport
      ) {
        errors.push(
          `${packedPkg.name}: packed exports["."] leaked internal "@arx-hq/source" condition`,
        );
      }

      const requiredFiles = [
        "package/README.md",
        "package/LICENSE",
        "package/dist/index.js",
        "package/dist/index.d.ts",
      ];
      if (packedPkg.name === "@arx-hq/cli") {
        requiredFiles.push("package/dist/bin.js");
      }
      if (packedPkg.name === "@arx-hq/github-action") {
        requiredFiles.push("package/action.yml", "package/dist/bin.js");
      }

      for (const required of requiredFiles) {
        if (!entries.has(required)) {
          errors.push(`${packedPkg.name}: tarball missing ${required}`);
        }
      }

      if (
        packedPkg.name === "@arx-hq/cli" ||
        packedPkg.name === "@arx-hq/github-action"
      ) {
        const binContent = entries.get("package/dist/bin.js")?.toString("utf8");
        if (binContent && !binContent.startsWith("#!/usr/bin/env node")) {
          errors.push(
            `${packedPkg.name}: package/dist/bin.js must start with #!/usr/bin/env node`,
          );
        }
      }
    }
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }

  return errors;
}

export async function runReleasePreflight(rootDir, options = {}) {
  const errors = [];
  const rootPkg = JSON.parse(
    await readFile(path.join(rootDir, "package.json"), "utf8"),
  );
  const rootLicense = await readFile(path.join(rootDir, "LICENSE"), "utf8");
  const changelog = await readFile(path.join(rootDir, "CHANGELOG.md"), "utf8");
  const constantsRaw = await readFile(
    path.join(rootDir, "packages/contracts/src/constants.ts"),
    "utf8",
  );

  const version = rootPkg.version;
  if (!isValidSemver(version)) {
    errors.push(`Root package.json version "${version}" is not valid semver`);
  }

  if (options.expectedTag) {
    const expectedVersion = options.expectedTag.replace(/^v/, "");
    if (expectedVersion !== version) {
      errors.push(
        `Git tag "${options.expectedTag}" does not match package.json version "${version}"`,
      );
    }
  }

  const versionMatch = /ARX_VERSION\s*=\s*"([^"]+)"/.exec(constantsRaw);
  if (!versionMatch || versionMatch[1] !== version) {
    errors.push(
      `packages/contracts/src/constants.ts ARX_VERSION ("${versionMatch?.[1] ?? "missing"}") != "${version}"`,
    );
  }

  if (!changelog.includes(`## [${version}]`)) {
    errors.push(`CHANGELOG.md is missing section heading "## [${version}]"`);
  }

  for (const actionRel of ["action.yml", "packages/github-action/action.yml"]) {
    const actionRaw = await readFile(path.join(rootDir, actionRel), "utf8");
    const expectedPin = `@arx-hq/github-action@${version}`;
    if (!actionRaw.includes(expectedPin)) {
      errors.push(`${actionRel}: expected pinned "${expectedPin}"`);
    }
  }

  const packages = await loadWorkspacePackages(rootDir);
  for (const pkg of packages) {
    const m = pkg.manifest;
    if (m.version !== version) {
      errors.push(`${pkg.name}: version "${m.version}" != root "${version}"`);
    }
    if (m.license !== "MIT") {
      errors.push(`${pkg.name}: license must be "MIT"`);
    }
    if (!m.author) {
      errors.push(`${pkg.name}: missing author field`);
    }
    if (m.homepage !== REPO_HOMEPAGE) {
      errors.push(`${pkg.name}: homepage must equal "${REPO_HOMEPAGE}"`);
    }
    if (m.bugs?.url !== REPO_BUGS_URL) {
      errors.push(`${pkg.name}: bugs.url must equal "${REPO_BUGS_URL}"`);
    }
    if (
      m.repository?.type !== "git" ||
      m.repository?.url !== REPO_GIT_URL ||
      m.repository?.directory !== pkg.dir
    ) {
      errors.push(
        `${pkg.name}: repository must point to ${REPO_GIT_URL} (directory: ${pkg.dir})`,
      );
    }
    if (m.publishConfig?.access !== "public") {
      errors.push(`${pkg.name}: publishConfig.access must be "public"`);
    }
    if (!m.publishConfig?.exports?.["."]?.import) {
      errors.push(`${pkg.name}: publishConfig.exports["."].import missing`);
    }

    try {
      const pkgLicense = await readFile(
        path.join(pkg.absDir, "LICENSE"),
        "utf8",
      );
      if (
        pkgLicense.replace(/\r\n/g, "\n") !== rootLicense.replace(/\r\n/g, "\n")
      ) {
        errors.push(`${pkg.name}: LICENSE differs from root LICENSE`);
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      errors.push(`${pkg.name}: missing LICENSE (${msg})`);
    }

    try {
      const pkgReadme = await readFile(
        path.join(pkg.absDir, "README.md"),
        "utf8",
      );
      if (pkgReadme.trim().length < 40) {
        errors.push(`${pkg.name}: README.md is too short`);
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      errors.push(`${pkg.name}: missing README.md (${msg})`);
    }
  }

  let ordered = [];
  try {
    ordered = resolveTopologicalOrder(packages);
  } catch (error) {
    errors.push(error instanceof Error ? error.message : String(error));
  }

  if (!options.skipPack && ordered.length > 0) {
    errors.push(...(await inspectPackedTarballs(ordered)));
  }

  return {
    ok: errors.length === 0,
    version,
    distTag: isValidSemver(version) ? computeDistTag(version) : "invalid",
    publishOrder: ordered.map((pkg) => pkg.name),
    errors,
  };
}

const isDirectExecution =
  process.argv[1] &&
  path.resolve(process.argv[1]) ===
    path.resolve(
      new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"),
    );

if (isDirectExecution) {
  const args = parseArgs(process.argv.slice(2));
  const result = await runReleasePreflight(process.cwd(), args);

  if (!result.ok) {
    console.error("[FAIL] Arx release preflight failed:");
    for (const err of result.errors) {
      console.error(`  - ${err}`);
    }
    process.exitCode = 1;
  } else {
    console.log(
      `[OK]   Arx release preflight passed for v${result.version} (npm dist-tag: "${result.distTag}")`,
    );
    console.log(
      `[OK]   Publish order (${result.publishOrder.length} packages):`,
    );
    for (const [idx, pkgName] of result.publishOrder.entries()) {
      console.log(`       ${idx + 1}. ${pkgName}`);
    }
  }
}
