import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  loadWorkspacePackages,
  resolveTopologicalOrder,
  runPnpm,
  sha256Hex,
} from "./release-lib.mjs";

async function main() {
  const rootDir = process.cwd();
  const outDir = path.resolve(rootDir, process.argv[2] ?? "release-artifacts");
  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });

  const packages = resolveTopologicalOrder(
    await loadWorkspacePackages(rootDir),
  );

  for (const pkg of packages) {
    const result = runPnpm(["pack", "--pack-destination", outDir], {
      cwd: pkg.absDir,
    });
    if (result.status !== 0) {
      console.error(
        `[FAIL] pnpm pack failed for ${pkg.name}: ${result.stderr || result.stdout}`,
      );
      process.exitCode = 1;
      return;
    }
  }

  const tarballs = (await readdir(outDir))
    .filter((file) => file.endsWith(".tgz"))
    .sort();

  const checksumLines = [];
  for (const file of tarballs) {
    const data = await readFile(path.join(outDir, file));
    checksumLines.push(`${sha256Hex(data)}  ${file}`);
  }

  await writeFile(
    path.join(outDir, "SHA256SUMS.txt"),
    `${checksumLines.join("\n")}\n`,
    "utf8",
  );
  console.log(
    `[OK]   Packed ${tarballs.length} tarballs + SHA256SUMS.txt into ${path.relative(rootDir, outDir) || outDir}`,
  );
}

await main();
