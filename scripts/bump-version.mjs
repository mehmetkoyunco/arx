import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  computeDistTag,
  isValidSemver,
  loadWorkspacePackages,
} from "./release-lib.mjs";

async function main() {
  const nextVersion = process.argv[2]?.trim();
  if (!nextVersion || !isValidSemver(nextVersion)) {
    console.error(
      "Usage: pnpm release:version <semver> (e.g. 0.4.0-alpha.1 or 0.4.0)",
    );
    process.exitCode = 1;
    return;
  }

  const rootDir = process.cwd();
  const rootPkgPath = path.join(rootDir, "package.json");
  const rootPkg = JSON.parse(await readFile(rootPkgPath, "utf8"));
  const previousVersion = rootPkg.version;
  rootPkg.version = nextVersion;
  await writeFile(rootPkgPath, `${JSON.stringify(rootPkg, null, 2)}\n`, "utf8");

  const packages = await loadWorkspacePackages(rootDir);
  for (const pkg of packages) {
    pkg.manifest.version = nextVersion;
    await writeFile(
      pkg.pkgPath,
      `${JSON.stringify(pkg.manifest, null, 2)}\n`,
      "utf8",
    );
  }

  const constantsPath = path.join(
    rootDir,
    "packages/contracts/src/constants.ts",
  );
  const constantsRaw = await readFile(constantsPath, "utf8");
  const updatedConstants = constantsRaw.replace(
    /export const ARX_VERSION = "[^"]+" as const;/,
    `export const ARX_VERSION = "${nextVersion}" as const;`,
  );
  if (updatedConstants === constantsRaw && previousVersion !== nextVersion) {
    console.error(
      "[FAIL] Could not update ARX_VERSION in packages/contracts/src/constants.ts",
    );
    process.exitCode = 1;
    return;
  }
  await writeFile(constantsPath, updatedConstants, "utf8");

  for (const actionRel of ["action.yml", "packages/github-action/action.yml"]) {
    const actionPath = path.join(rootDir, actionRel);
    const actionRaw = await readFile(actionPath, "utf8");
    const updatedAction = actionRaw.replace(
      /@arx-hq\/github-action@[^\s"']+/g,
      `@arx-hq/github-action@${nextVersion}`,
    );
    await writeFile(actionPath, updatedAction, "utf8");
  }

  const changelog = await readFile(path.join(rootDir, "CHANGELOG.md"), "utf8");
  const distTag = computeDistTag(nextVersion);

  console.log(
    `[OK]   Bumped ${packages.length + 1} manifests + ARX_VERSION: ${previousVersion} -> ${nextVersion} (npm dist-tag: "${distTag}")`,
  );
  if (!changelog.includes(`## [${nextVersion}]`)) {
    console.log(
      `[WARN] Add a "## [${nextVersion}]" section to CHANGELOG.md before running pnpm release:check.`,
    );
  }
  console.log("Next steps:");
  console.log("  1. Update CHANGELOG.md and docs/STATUS.md");
  console.log("  2. pnpm verify && pnpm release:check");
  console.log(
    `  3. git commit -am "chore(release): v${nextVersion}" && git tag -a v${nextVersion} -m "Arx v${nextVersion}" && git push origin main v${nextVersion}`,
  );
}

await main();
