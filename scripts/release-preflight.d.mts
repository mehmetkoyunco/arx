export interface ReleasePreflightOptions {
  readonly expectedTag?: string;
  readonly skipPack?: boolean;
}

export interface ReleasePreflightResult {
  readonly ok: boolean;
  readonly version: string;
  readonly distTag: string;
  readonly publishOrder: readonly string[];
  readonly errors: readonly string[];
}

export declare function runReleasePreflight(
  rootDir: string,
  options?: ReleasePreflightOptions,
): Promise<ReleasePreflightResult>;
