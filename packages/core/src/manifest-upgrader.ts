import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  ARX_PATHS,
  ARX_SCHEMA_VERSION,
  ARX_VERSION,
  type FileOwnershipMode,
  type Manifest,
  type ManifestEntry,
  ManifestSchema,
} from "@arx-hq/contracts";
import { writeFileAtomically } from "./atomic-write.js";
import {
  createSimpleDiffPreview,
  type MergeStyle,
  mergeJsonHooksContent,
  mergeMarkedBlock,
  wrapMarkedBlock,
} from "./manifest-merge.js";

export {
  createSimpleDiffPreview,
  type MergeStyle,
  mergeJsonHooksContent,
  mergeMarkedBlock,
  wrapMarkedBlock,
} from "./manifest-merge.js";

export interface DesiredFile {
  readonly path: string;
  readonly ownership: FileOwnershipMode;
  readonly content: string;
  readonly mergeStyle?: MergeStyle;
}

export type UpgradeActionType =
  | "create"
  | "update"
  | "merge"
  | "unchanged"
  | "preserve"
  | "conflict";

export interface UpgradeAction {
  readonly path: string;
  readonly ownership: FileOwnershipMode;
  readonly action: UpgradeActionType;
  readonly reason: string;
  readonly diffPreview?: string;
}

export interface UpgradeResult {
  readonly dryRun: boolean;
  readonly actions: readonly UpgradeAction[];
  readonly conflicts: readonly UpgradeAction[];
  readonly manifest: Manifest;
}

export interface UpgradeOptions {
  readonly dryRun?: boolean;
  readonly nowIso?: string;
  readonly arxVersion?: string;
}

export function computeSha256(content: string): string {
  return createHash("sha256").update(content, "utf8").digest("hex");
}

function normalizePosixPath(relPath: string): string {
  return relPath.replace(/\\/g, "/").replace(/^\.\//, "");
}

export async function loadManifest(rootDir: string): Promise<Manifest | null> {
  const manifestPath = path.resolve(rootDir, ARX_PATHS.MANIFEST);
  try {
    const raw = await readFile(manifestPath, "utf8");
    return ManifestSchema.parse(JSON.parse(raw));
  } catch (error) {
    if (isFileNotFound(error)) {
      return null;
    }
    throw error;
  }
}

export async function applySafeUpgrade(
  rootDir: string,
  desiredFiles: readonly DesiredFile[],
  options: UpgradeOptions = {},
): Promise<UpgradeResult> {
  const dryRun = options.dryRun ?? false;
  const nowIso = options.nowIso ?? new Date().toISOString();
  const arxVersion = options.arxVersion ?? ARX_VERSION;
  const existingManifest = await loadManifest(rootDir);

  const nextFiles: Record<string, ManifestEntry> = existingManifest
    ? { ...existingManifest.files }
    : {};
  const actions: UpgradeAction[] = [];

  for (const desired of desiredFiles) {
    const relPath = normalizePosixPath(desired.path);
    const absPath = path.resolve(rootDir, relPath);
    const existingContent = await readTextIfExists(absPath);

    if (desired.ownership === "user-owned") {
      if (existingContent === null) {
        if (!dryRun) {
          await writeTextFile(absPath, desired.content);
        }
        nextFiles[relPath] = {
          path: relPath,
          ownership: "user-owned",
          sha256: computeSha256(desired.content),
          updatedAt: nowIso,
        };
        actions.push({
          path: relPath,
          ownership: "user-owned",
          action: "create",
          reason: "Created initial user-owned file.",
        });
      } else {
        actions.push({
          path: relPath,
          ownership: "user-owned",
          action: "preserve",
          reason: "User-owned file exists; never overwritten automatically.",
        });
      }
      continue;
    }

    if (desired.ownership === "merged") {
      const style: MergeStyle = desired.mergeStyle ?? "markdown";
      if (existingContent === null) {
        const initialContent =
          style === "json-hooks"
            ? desired.content
            : `${wrapMarkedBlock(desired.content, style)}\n`;
        if (!dryRun) {
          await writeTextFile(absPath, initialContent);
        }
        nextFiles[relPath] = {
          path: relPath,
          ownership: "merged",
          sha256: computeSha256(initialContent),
          updatedAt: nowIso,
        };
        actions.push({
          path: relPath,
          ownership: "merged",
          action: "create",
          reason: "Created merged file with Arx markers.",
        });
        continue;
      }

      const mergedContent =
        style === "json-hooks"
          ? mergeJsonHooksContent(existingContent, desired.content)
          : mergeMarkedBlock(existingContent, desired.content, style);

      if (mergedContent === existingContent) {
        nextFiles[relPath] = {
          path: relPath,
          ownership: "merged",
          sha256: computeSha256(existingContent),
          updatedAt: nowIso,
        };
        actions.push({
          path: relPath,
          ownership: "merged",
          action: "unchanged",
          reason: "Arx-managed section already up to date.",
        });
      } else {
        if (!dryRun) {
          await writeTextFile(absPath, mergedContent);
        }
        nextFiles[relPath] = {
          path: relPath,
          ownership: "merged",
          sha256: computeSha256(mergedContent),
          updatedAt: nowIso,
        };
        actions.push({
          path: relPath,
          ownership: "merged",
          action: "merge",
          reason: "Updated Arx-managed section while preserving user content.",
        });
      }
      continue;
    }

    const desiredHash = computeSha256(desired.content);
    if (existingContent === null) {
      if (!dryRun) {
        await writeTextFile(absPath, desired.content);
      }
      nextFiles[relPath] = {
        path: relPath,
        ownership: desired.ownership,
        sha256: desiredHash,
        updatedAt: nowIso,
      };
      actions.push({
        path: relPath,
        ownership: desired.ownership,
        action: "create",
        reason: "Created managed Arx file.",
      });
      continue;
    }

    const currentHash = computeSha256(existingContent);
    if (currentHash === desiredHash) {
      nextFiles[relPath] = {
        path: relPath,
        ownership: desired.ownership,
        sha256: desiredHash,
        updatedAt: nowIso,
      };
      actions.push({
        path: relPath,
        ownership: desired.ownership,
        action: "unchanged",
        reason: "Managed file already matches latest version.",
      });
      continue;
    }

    const previousEntry = existingManifest?.files[relPath];
    if (
      desired.ownership === "managed-state" ||
      (previousEntry && previousEntry.sha256 === currentHash)
    ) {
      if (!dryRun) {
        await writeTextFile(absPath, desired.content);
      }
      nextFiles[relPath] = {
        path: relPath,
        ownership: desired.ownership,
        sha256: desiredHash,
        updatedAt: nowIso,
      };
      actions.push({
        path: relPath,
        ownership: desired.ownership,
        action: "update",
        reason: "Updated unmodified managed file safely.",
      });
      continue;
    }

    actions.push({
      path: relPath,
      ownership: desired.ownership,
      action: "conflict",
      reason:
        "Managed file was modified locally; preserved existing file and generated .diff preview.",
      diffPreview: createSimpleDiffPreview(
        relPath,
        existingContent,
        desired.content,
      ),
    });
  }

  const manifest = ManifestSchema.parse({
    schemaVersion: ARX_SCHEMA_VERSION,
    arxVersion,
    createdAt: existingManifest?.createdAt ?? nowIso,
    updatedAt: nowIso,
    files: nextFiles,
  });

  if (!dryRun) {
    const manifestPath = path.resolve(rootDir, ARX_PATHS.MANIFEST);
    await mkdir(path.dirname(manifestPath), { recursive: true });
    await writeFileAtomically(
      manifestPath,
      `${JSON.stringify(manifest, null, 2)}\n`,
    );
  }

  const conflicts = actions.filter((action) => action.action === "conflict");
  return { dryRun, actions, conflicts, manifest };
}

async function readTextIfExists(absPath: string): Promise<string | null> {
  try {
    return await readFile(absPath, "utf8");
  } catch (error) {
    if (isFileNotFound(error)) {
      return null;
    }
    throw error;
  }
}

async function writeTextFile(absPath: string, content: string): Promise<void> {
  await mkdir(path.dirname(absPath), { recursive: true });
  await writeFile(absPath, content, "utf8");
}

function isFileNotFound(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "ENOENT"
  );
}
