export interface WorkspacePackageManifest {
  readonly name: string;
  readonly version: string;
  readonly dependencies?: Record<string, string>;
  readonly optionalDependencies?: Record<string, string>;
  readonly peerDependencies?: Record<string, string>;
}

export interface WorkspacePackageRecord {
  readonly dir: string;
  readonly absDir: string;
  readonly pkgPath: string;
  readonly name: string;
  readonly version: string;
  readonly manifest: WorkspacePackageManifest;
}

export declare const REPO_GIT_URL: string;
export declare const REPO_HOMEPAGE: string;
export declare const REPO_BUGS_URL: string;
export declare const WORKSPACE_PACKAGE_DIRS: readonly string[];

export declare function isValidSemver(version: string): boolean;
export declare function computeDistTag(version: string): string;
export declare function loadWorkspacePackages(
  rootDir: string,
): Promise<WorkspacePackageRecord[]>;
export declare function resolveTopologicalOrder(
  packages: readonly WorkspacePackageRecord[],
): WorkspacePackageRecord[];
export declare function readTarEntries(tgzBuffer: Buffer): Map<string, Buffer>;
export declare function sha256Hex(buffer: Buffer): string;
