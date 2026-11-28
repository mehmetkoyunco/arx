# Releasing Arx to npm & GitHub

This document describes the deterministic, provenance-backed release workflow for all 10 `@arx/*` workspace packages.

## 1. One-Time npm Setup

1. Sign in to [npmjs.com](https://www.npmjs.com/) and create the free public organization **`arx`** (`https://www.npmjs.com/org/create`) so your account can publish under `@arx/*`.
   - *(Fallback per `ADR-009`: if the `@arx` organization name is unavailable on npm, document the decision in `docs/DECISIONS.md` before changing the published scope.)*
2. Choose one authentication method for `.github/workflows/release.yml`:
   - **Recommended for First Publish (Granular Access Token):**
     1. In npmjs.com → **Access Tokens** → **Generate New Token (Granular Access Token)**.
     2. Grant **Read and write** access to the `@arx` organization packages and enable **Bypass two-factor authentication (2FA)** for automation.
     3. In GitHub → **Settings → Secrets and variables → Actions → New repository secret**, add **`NPM_TOKEN`**.
   - **Optional Passwordless Upgrade (npm OIDC Trusted Publishing):**
     1. After the initial packages exist on npm, configure Trusted Publishing on each package for `MehmetKoyun0/arx` and workflow `release.yml`.
     2. Set GitHub Actions repository variable `NPM_TRUSTED_PUBLISHING=true` and remove `NPM_TOKEN`.

## 2. Cutting a New Release

```bash
# 1. Bump root package.json, all 10 workspace packages, and ARX_VERSION atomically
pnpm release:version 0.4.0-alpha.1

# 2. Add the matching "## [0.4.0-alpha.1]" section in CHANGELOG.md and update docs/STATUS.md

# 3. Run the full quality gate, tarball inspection preflight, and npm publish dry-run
pnpm verify
pnpm release:check
pnpm release:dry-run

# 4. Commit, create an annotated tag, and push (triggers automated npm provenance + GitHub Release)
git add -A
git commit -m "chore(release): v0.4.0-alpha.1"
git tag -a v0.4.0-alpha.1 -m "Arx v0.4.0-alpha.1"
git push origin main v0.4.0-alpha.1
```

## 3. What Happens Automatically in CI (`.github/workflows/release.yml`)

1. Runs `pnpm verify` (`check:docs`, `typecheck`, `lint`, `test`, `build`) and Arx self-dogfooding (`node packages/cli/dist/bin.js check --ci`).
2. Runs `scripts/release-preflight.mjs --expected-tag <tag>` to verify version alignment, `repository` metadata, `README.md`, `LICENSE`, zero `workspace:*` leaks, zero `@arx/source` export leaks, and CLI shebang (`#!/usr/bin/env node`).
3. Packs all 10 `.tgz` tarballs plus `SHA256SUMS.txt` (`scripts/pack-release.mjs`).
4. Publishes all 10 packages in topological dependency order (`scripts/publish-npm.mjs --provenance`) with automatic dist-tag routing (`alpha`, `beta`, `next`, `latest`), idempotent already-published skipping, Sigstore SLSA provenance attestation, and post-publish registry verification.
5. Publishes the GitHub Release attaching all 10 `.tgz` packages and `SHA256SUMS.txt`.
