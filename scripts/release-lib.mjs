import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { gunzipSync } from "node:zlib";

export const REPO_GIT_URL = "git+https://github.com/mehmetkoyunco/arx.git";
export const REPO_HOMEPAGE = "https://github.com/mehmetkoyunco/arx#readme";
export const REPO_BUGS_URL = "https://github.com/mehmetkoyunco/arx/issues";

export const WORKSPACE_PACKAGE_DIRS = [
  "packages/contracts",
  "packages/core",
  "packages/collectors-core",
  "packages/collectors-browser",
  "packages/collectors-pro",
  "packages/adapters",
  "packages/mcp",
  "packages/github-action",
  "apps/studio",
  "packages/cli",
];

const SEMVER_REGEX =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*))?$/;

export function isValidSemver(version) {
  return typeof version === "string" && SEMVER_REGEX.test(version);
}

export function computeDistTag(version) {
  const match = SEMVER_REGEX.exec(version);
  if (!match) {
    throw new Error(`Invalid semantic version: "${version}"`);
  }
  const prerelease = match[4];
  if (!prerelease) {
    return "latest";
  }
  const channel = prerelease.split(".")[0]?.toLowerCase() ?? "";
  if (channel === "alpha") {
    return "alpha";
  }
  if (channel === "beta") {
    return "beta";
  }
  return "next";
}

export async function loadWorkspacePackages(rootDir) {
  const results = [];
  for (const dir of WORKSPACE_PACKAGE_DIRS) {
    const absDir = path.resolve(rootDir, dir);
    const pkgPath = path.join(absDir, "package.json");
    const raw = await readFile(pkgPath, "utf8");
    const manifest = JSON.parse(raw);
    results.push({
      dir,
      absDir,
      pkgPath,
      name: manifest.name,
      version: manifest.version,
      manifest,
    });
  }
  return results;
}

export function resolveTopologicalOrder(packages) {
  const byName = new Map(packages.map((pkg) => [pkg.name, pkg]));
  const inDegree = new Map(packages.map((pkg) => [pkg.name, 0]));
  const dependents = new Map(packages.map((pkg) => [pkg.name, []]));

  for (const pkg of packages) {
    const depMaps = [
      pkg.manifest.dependencies,
      pkg.manifest.optionalDependencies,
      pkg.manifest.peerDependencies,
    ];
    const seenDeps = new Set();
    for (const depMap of depMaps) {
      if (!depMap || typeof depMap !== "object") {
        continue;
      }
      for (const depName of Object.keys(depMap)) {
        if (
          !byName.has(depName) ||
          depName === pkg.name ||
          seenDeps.has(depName)
        ) {
          continue;
        }
        seenDeps.add(depName);
        inDegree.set(pkg.name, (inDegree.get(pkg.name) ?? 0) + 1);
        dependents.get(depName)?.push(pkg.name);
      }
    }
  }

  const ready = [...inDegree.entries()]
    .filter(([, degree]) => degree === 0)
    .map(([name]) => name)
    .sort();

  const ordered = [];
  while (ready.length > 0) {
    const current = ready.shift();
    if (!current) {
      break;
    }
    const pkg = byName.get(current);
    if (pkg) {
      ordered.push(pkg);
    }
    for (const next of dependents.get(current) ?? []) {
      const nextDegree = (inDegree.get(next) ?? 0) - 1;
      inDegree.set(next, nextDegree);
      if (nextDegree === 0) {
        ready.push(next);
        ready.sort();
      }
    }
  }

  if (ordered.length !== packages.length) {
    const unresolved = packages
      .filter((pkg) => !ordered.some((item) => item.name === pkg.name))
      .map((pkg) => pkg.name);
    throw new Error(
      `Circular workspace dependency detected among: ${unresolved.join(", ")}`,
    );
  }

  return ordered;
}

function readNullTerminatedAscii(buffer, start, length) {
  const slice = buffer.subarray(start, start + length);
  const zeroIdx = slice.indexOf(0);
  const clean = zeroIdx === -1 ? slice : slice.subarray(0, zeroIdx);
  return clean.toString("utf8");
}

export function readTarEntries(tgzBuffer) {
  const tarBuffer = gunzipSync(tgzBuffer);
  const entries = new Map();
  let offset = 0;

  while (offset + 512 <= tarBuffer.length) {
    const header = tarBuffer.subarray(offset, offset + 512);
    const isEmptyHeader = header.every((byte) => byte === 0);
    if (isEmptyHeader) {
      break;
    }

    const namePart = readNullTerminatedAscii(header, 0, 100);
    const prefixPart = readNullTerminatedAscii(header, 345, 155);
    const fullName = prefixPart ? `${prefixPart}/${namePart}` : namePart;
    const sizeOctal = readNullTerminatedAscii(header, 124, 12).trim();
    const size = sizeOctal ? Number.parseInt(sizeOctal, 8) : 0;
    const typeFlag = readNullTerminatedAscii(header, 156, 1);

    offset += 512;
    const content = Buffer.from(tarBuffer.subarray(offset, offset + size));
    if (typeFlag === "0" || typeFlag === "") {
      entries.set(fullName.replace(/^\.\//, ""), content);
    }

    const paddedSize = Math.ceil(size / 512) * 512;
    offset += paddedSize;
  }

  return entries;
}

export function sha256Hex(buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

export function runPnpm(args, options = {}) {
  const isWin = process.platform === "win32";
  const command = isWin ? "cmd.exe" : "pnpm";
  const finalArgs = isWin ? ["/d", "/s", "/c", "pnpm", ...args] : args;
  const result = spawnSync(command, finalArgs, {
    cwd: options.cwd ?? process.cwd(),
    env: options.env ?? process.env,
    encoding: "utf8",
    shell: false,
    stdio: options.stdio ?? "pipe",
  });
  if (result.error) {
    throw result.error;
  }
  return result;
}
