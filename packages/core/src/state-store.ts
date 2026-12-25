import { mkdir, open, readFile } from "node:fs/promises";
import path from "node:path";
import {
  ARX_PATHS,
  type ScorecardSnapshot,
  ScorecardSnapshotSchema,
} from "@arx-hq/contracts";
import { writeFileAtomically } from "./atomic-write.js";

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
  await writeFileAtomically(scorecardPath, serialized);
  await writeFileAtomically(lastCheckPath, serialized);
  await appendHistorySnapshot(historyPath, validated);
}

async function appendHistorySnapshot(
  historyPath: string,
  snapshot: ScorecardSnapshot,
): Promise<void> {
  const file = await open(historyPath, "a+");
  try {
    const { size } = await file.stat();
    const lastByte = Buffer.alloc(1);
    const needsSeparator =
      size > 0 &&
      (await file.read(lastByte, 0, 1, size - 1)).bytesRead === 1 &&
      lastByte[0] !== 0x0a;
    await file.appendFile(
      `${needsSeparator ? "\n" : ""}${JSON.stringify(snapshot)}\n`,
      "utf8",
    );
  } finally {
    await file.close();
  }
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
  limit?: number,
): Promise<ScorecardSnapshot[]> {
  if (limit !== undefined && (!Number.isSafeInteger(limit) || limit < 0)) {
    throw new RangeError("History limit must be a nonnegative integer.");
  }
  if (limit === 0) {
    return [];
  }
  const historyPath = path.resolve(rootDir, ARX_PATHS.HISTORY);
  try {
    if (limit !== undefined) {
      return await readHistoryTail(historyPath, limit);
    }
    const raw = await readFile(historyPath, "utf8");
    return raw.split("\n").flatMap((line) => {
      const snapshot = parseHistoryLine(line);
      return snapshot ? [snapshot] : [];
    });
  } catch (error) {
    if (isFileNotFound(error)) {
      return [];
    }
    throw error;
  }
}

function parseHistoryLine(line: string): ScorecardSnapshot | undefined {
  const trimmed = line.trim();
  if (!trimmed) {
    return undefined;
  }
  let value: unknown;
  try {
    value = JSON.parse(trimmed);
  } catch (error) {
    if (error instanceof SyntaxError) {
      return undefined;
    }
    throw error;
  }
  const result = ScorecardSnapshotSchema.safeParse(value);
  return result.success ? result.data : undefined;
}

export async function readLatestCompleteScorecard(
  rootDir: string,
): Promise<ScorecardSnapshot | undefined> {
  try {
    const [snapshot] = await readHistoryTail(
      path.resolve(rootDir, ARX_PATHS.HISTORY),
      1,
      (entry) => entry.coverage?.status === "complete",
    );
    return snapshot;
  } catch (error) {
    if (isFileNotFound(error)) return undefined;
    throw error;
  }
}

async function readHistoryTail(
  historyPath: string,
  limit: number,
  include: (snapshot: ScorecardSnapshot) => boolean = () => true,
): Promise<ScorecardSnapshot[]> {
  const file = await open(historyPath, "r");
  const snapshots: ScorecardSnapshot[] = [];
  const fragments: Buffer[] = [];
  try {
    let position = (await file.stat()).size;
    while (position > 0) {
      const length = Math.min(position, 64 * 1024);
      position -= length;
      const chunk = Buffer.allocUnsafe(length);
      const { bytesRead } = await file.read(chunk, 0, length, position);
      let end = bytesRead;
      while (end > 0) {
        const newline = chunk.lastIndexOf(0x0a, end - 1);
        if (newline === -1) {
          fragments.push(chunk.subarray(0, end));
          break;
        }
        fragments.push(chunk.subarray(newline + 1, end));
        const snapshot = parseHistoryLine(
          Buffer.concat(fragments.reverse()).toString("utf8"),
        );
        fragments.length = 0;
        if (snapshot && include(snapshot)) {
          snapshots.push(snapshot);
          if (snapshots.length === limit) {
            return snapshots.reverse();
          }
        }
        end = newline;
      }
    }
    if (fragments.length > 0) {
      const snapshot = parseHistoryLine(
        Buffer.concat(fragments.reverse()).toString("utf8"),
      );
      if (snapshot && include(snapshot)) {
        snapshots.push(snapshot);
      }
    }
    return snapshots.reverse();
  } finally {
    await file.close();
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
