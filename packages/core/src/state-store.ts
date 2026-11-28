import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  ARX_PATHS,
  type ScorecardSnapshot,
  ScorecardSnapshotSchema,
} from "@arx-hq/contracts";

export async function writeScorecardState(
  rootDir: string,
  snapshot: ScorecardSnapshot,
): Promise<void> {
  const validated = ScorecardSnapshotSchema.parse(snapshot);
  const serialized = `${JSON.stringify(validated, null, 2)}\n`;

  const stateDir = path.resolve(rootDir, ARX_PATHS.STATE_DIR);
  const scorecardPath = path.resolve(rootDir, ARX_PATHS.SCORECARD);
  const lastCheckPath = path.resolve(rootDir, ARX_PATHS.LAST_CHECK);
  const historyPath = path.resolve(rootDir, ARX_PATHS.HISTORY);

  await mkdir(stateDir, { recursive: true });
  await Promise.all([
    writeFile(scorecardPath, serialized, "utf8"),
    writeFile(lastCheckPath, serialized, "utf8"),
    appendFile(historyPath, `${JSON.stringify(validated)}\n`, "utf8"),
  ]);
}

export async function readLatestScorecard(
  rootDir: string,
): Promise<ScorecardSnapshot | null> {
  const scorecardPath = path.resolve(rootDir, ARX_PATHS.SCORECARD);
  try {
    const raw = await readFile(scorecardPath, "utf8");
    return ScorecardSnapshotSchema.parse(JSON.parse(raw));
  } catch (error) {
    if (isFileNotFound(error)) {
      return null;
    }
    throw error;
  }
}

export async function readScorecardHistory(
  rootDir: string,
): Promise<ScorecardSnapshot[]> {
  const historyPath = path.resolve(rootDir, ARX_PATHS.HISTORY);
  try {
    const raw = await readFile(historyPath, "utf8");
    return raw
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0)
      .map((line) => ScorecardSnapshotSchema.parse(JSON.parse(line)));
  } catch (error) {
    if (isFileNotFound(error)) {
      return [];
    }
    throw error;
  }
}

export async function detectGitCommit(
  rootDir: string,
): Promise<string | undefined> {
  const gitDir = path.resolve(rootDir, ".git");
  try {
    const headRaw = (await readFile(path.join(gitDir, "HEAD"), "utf8")).trim();
    if (!headRaw) {
      return undefined;
    }
    if (!headRaw.startsWith("ref:")) {
      return isValidGitHash(headRaw) ? headRaw : undefined;
    }

    const refRel = headRaw.slice("ref:".length).trim();
    try {
      const refHash = (
        await readFile(path.join(gitDir, refRel), "utf8")
      ).trim();
      return isValidGitHash(refHash) ? refHash : undefined;
    } catch (refError) {
      if (!isFileNotFound(refError)) {
        throw refError;
      }
      return await lookupPackedRef(gitDir, refRel);
    }
  } catch (error) {
    if (isFileNotFound(error)) {
      return undefined;
    }
    return undefined;
  }
}

async function lookupPackedRef(
  gitDir: string,
  refName: string,
): Promise<string | undefined> {
  try {
    const packed = await readFile(path.join(gitDir, "packed-refs"), "utf8");
    for (const line of packed.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#") || trimmed.startsWith("^")) {
        continue;
      }
      const [hash, name] = trimmed.split(/\s+/);
      if (name === refName && hash && isValidGitHash(hash)) {
        return hash;
      }
    }
    return undefined;
  } catch (error) {
    if (isFileNotFound(error)) {
      return undefined;
    }
    return undefined;
  }
}

function isValidGitHash(value: string): boolean {
  return /^[0-9a-f]{7,64}$/i.test(value);
}

function isFileNotFound(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "ENOENT"
  );
}
