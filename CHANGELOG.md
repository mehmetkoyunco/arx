# Changelog

All notable changes to **Arx** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and [Semantic Versioning](https://semver.org/).

## [0.4.4] — 2026-11-30

### Improved (Repair Queue Prioritization & Signal Density — `ADR-015`)
- **`ARCH-03` / `ARCH-04` Configurable Doc Budget Severity:** Defaulted `docs/STATUS.md` and `AGENTS.md` line-budget findings to `low` via new `budgets.docBudgetSeverity` (`"low" | "medium" | "high"`, default `"low"`) so documentation length budgets do not outrank runtime bugs unless explicitly elevated in `arx.config.ts`.
- **`CODE-04` Diagnostic Log vs Database/UI Data Catch Calibration:** Distinguished empty `catch` on diagnostic/log sink writes (`medium`: `empty-catch-log-sink`) from database, store, polling, and state-freshness paths (`high`: `empty-catch-critical-path`).
- **`DES-01` File-Level Repair Queue Grouping:** Grouped repeated hardcoded design token warnings into one Repair Queue entry per file showing the total occurrence count and preview lines while preserving the complete line-by-line detail in `plainSummary` and `evidence.snippet`.

## [0.4.3] — 2026-11-30

### Fixed (Release Integrity)
- **Tarball Blob Verification & Publish Pacing (`scripts/publish-npm.mjs`):** Added 2-second inter-package publish pacing and post-publish `dist.tarball` HTTP 200 verification to recover `latest` cleanly from a transient npm registry blob 404 affecting `@arx-hq/collectors-browser@0.4.2`. Includes all `v0.4.2` P1–P3 evidence-calibrated precision fixes (`ADR-014`).

## [0.4.2] — 2026-11-30

### Fixed & Improved (Evidence-Calibrated Precision — `ADR-014`)
- **P1 `SEC-01` Placeholder Precision:** Distinguished wholly-placeholder provider-formatted strings (`sk-proj-placeholder-example-value`) from suspicious non-placeholder credentials without exempting `test/` directories or partial-word real keys; findings now state observed pattern, signal, entropy, and masked value.
- **P1 `UX-02` Event-Barrier & Complete Keyboard A11y:** Ignored `stopPropagation()`/`preventDefault()`-only containers so Arx never recommends nested `<button>`s; required all three (`role`, `tabIndex`, and `onKeyDown`/`onKeyUp`/`onKeyPress`) so incomplete `role="button"` fixes no longer silence `UX-02`; guarded interactive descendants from nested-button hints.
- **P2 `CODE-04` Severity Calibration:** Distinguished best-effort fallback/cleanup/launch empty `catch` blocks (`medium`) from critical state/persistence/false-success write paths (`high`), and separated test-helper explicit `any` (`medium`) from production `any` (`high`).
- **P2 `OPS-02` Honest Scope & OS Env Filtering:** Excluded standard OS/XDG/Windows/CI variables (`APPDATA`, `XDG_CONFIG_HOME`, etc.) and top-level `test/` paths; inspected `README*.md` and `docs/*.md` to report exact missing location (`low` if documented in README/docs, `medium` if missing from both `.env.example` and docs).
- **P3 `CODE-05` & `ARCH-03`:** Added `**/package.json` (`scripts`, `main`, `module`, `bin`, `exports`) file reachability to dead-code detection (`site/scripts/check.mjs`) and added stale published-version detection for explicit release declarations in `docs/STATUS.md`.

## [0.4.1] — 2026-11-30

### Fixed & Improved (Real-World Worktree & `.gitignore` Noise Elimination)
- **Unified Ignore & `.gitignore` Engine (`ADR-013`):** Centralized `ALWAYS_IGNORED_DIRS`, `ALWAYS_IGNORED_PREFIXES`, `parseGitignoreRules()`, and `createPathIgnoreMatcher()` in `@arx-hq/contracts` and wired all three collector walkers (`@arx-hq/collectors-core`, `@arx-hq/collectors-browser`, `@arx-hq/collectors-pro`) to respect `<rootDir>/.gitignore` automatically (including negation rules `!pattern`).
- **AI Agent Worktree & Build Artifact Exclusions:** Added `.claude/worktrees/**`, `.worktrees/**`, `.test-dist/**`, `build/**`, `out/**`, `.nuxt/**`, `.svelte-kit/**`, `.turbo/**`, `.vercel/**`, and `.cache/**` to default ignore rules so duplicate worktrees and compiled test outputs never inflate findings.
- **Root-Anchored `.env` Guard:** Extended `SEC-02` `.gitignore` detection to recognize root-anchored `/.env` entries alongside `.env`, `.env*`, and `.env.*`.
- **Architecture Cleanup:** Removed barrel circular import between `packages/github-action/src/index.ts` and `env-runner.ts` via extracted `runner.ts` (`ARCH-02` `100/100`).

## [0.4.0] — 2026-11-28

### Added & Improved (First Stable Release — Waves 1–4 Complete)
- **Zero-Build Composite GitHub Action (`action.yml` + `@arx-hq/github-action` bin):** Added runnable `arx-github-action` CLI binary (`runGithubActionFromEnv`) and root `action.yml` pinned to the exact release version so any repository can run `uses: mehmetkoyunco/arx@v0.4.0` out of the box without committed `dist/` artifacts (`ADR-012`).
- **Node 24 GitHub Actions & OSS Community Hygiene:** Upgraded CI and Release workflows to `actions/checkout@v7`, `actions/setup-node@v7`, `pnpm/action-setup@v6`, and `softprops/action-gh-release@v3` (zero Node 20 deprecation warnings); added Arx self-dogfooding + `pnpm release:check` into `ci.yml`, weekly `.github/dependabot.yml`, and structured GitHub Issue forms.
- **Flagship OSS Documentation:** Expanded root `README.md` with live npm/CI badges, real 60-second Vibe-Code Autopsy output, copy-paste MCP server config, and GitHub Action PR Gate snippet.

## [0.4.0-alpha.1] — 2026-11-28

### Added & Changed (Official `@arx-hq/*` npm Release & Provenance Pipeline)
- **Official npm Scope (`ADR-011`):** Migrated all 10 monorepo packages to **`@arx-hq/*`** (`@arx-hq/cli`, `@arx-hq/core`, `@arx-hq/contracts`, `@arx-hq/adapters`, `@arx-hq/collectors-core`, `@arx-hq/collectors-browser`, `@arx-hq/collectors-pro`, `@arx-hq/mcp`, `@arx-hq/github-action`, `@arx-hq/studio`) while preserving the `arx` CLI binary, `arx.config.ts`, and `.arx/`.
- **Deterministic npm Release Pipeline (`ADR-010`):** Added pure Node.js release tooling (`scripts/release-preflight.mjs`, `scripts/bump-version.mjs`, `scripts/pack-release.mjs`, `scripts/publish-npm.mjs`) with tarball-level inspection, Kahn topological publishing, automatic dist-tag routing (`alpha`/`beta`/`next`/`latest`), idempotent retries, `SHA256SUMS.txt`, and Sigstore `--provenance`.
- **Package Publishing Metadata:** Added per-package `README.md`, `LICENSE`, `repository` (`mehmetkoyunco/arx`), `homepage`, `bugs`, and clean `publishConfig.exports` across all 10 packages.
- **Collector Polish:** Recognized standard `GITHUB_ACTIONS` CI environment variable in `OPS-02`.

## [0.4.0-alpha.0] — 2026-11-28

### Added (Wave 4 — Arx Studio Local & Release Readiness)
- **`@arx/studio` (`apps/studio`) & `arx ui`:** Local-first loopback cockpit (`127.0.0.1`) with zero-jargon TR/EN Traffic Light verdict banner, 4 executive gauges, 10-axis SVG health radar, 5-question interview wizard (`POST /api/interview`), multi-device live preview switcher (`375px` / `768px` / `1440px`), one-click safe auto-fix (`POST /api/fix`), and printable certificate view (`/api/certificate`).
- **Release & OSS Infrastructure:** `CHANGELOG.md`, `CONTRIBUTING.md`, `SECURITY.md`, GitHub PR template, automated `release.yml` workflow, and 60-second Vibe-Code Autopsy demo (`examples/vibe-saas-demo`).

## [0.3.0-alpha.0] — 2026-11-28

### Added (Wave 3 — Pro AST Security, GitHub Action & Agency Certificate)
- **`@arx/collectors-pro`:** `SEC-04` (unauthenticated API routes & `"use server"` Server Actions Blocker), `SEC-05` (Postgres/Supabase SQL RLS migration scanner), `SEC-07` (Stripe/Polar/Svix webhook signature Blocker), `SEC-10` (PII/KVKK credential logging AST scanner), `OPS-05` (dependency copyleft license check), `OPS-06` (destructive SQL migration guard), and `TEL-01/02` (PRI delta & regression telemetry).
- **`@arx/github-action`:** Node 20 GitHub Action (`action.yml`) with idempotent Traffic Light PR comment upsert (`<!-- ARX:PR-COMMENT -->`), `GITHUB_OUTPUT`, step summary, and Shields.io `Verified by Arx` badge.
- **Production Certificate (`arx report --format certificate`):** Print-to-PDF-ready branded HTML certificate with pure-SVG 10-pillar health radar and SHA-256 scorecard integrity digest.

## [0.2.0-alpha.0] — 2026-11-28

### Added (Wave 2 — Local MCP Server & Browser/Design/UX/Perf/SEO Collectors)
- **`@arx/mcp` (`arx mcp`):** Zero-bloat JSON-RPC 2.0 stdio MCP server exposing `arx_run_gate`, `arx_get_memory`, `arx_record_decision`, and `arx_scorecard_summary`.
- **`@arx/collectors-browser`:** Modular Wave 2 pillars (`DESIGN`, `UX_A11Y`, `PERF`, `SEO`) covering `DES-01/02/03/06`, `UX-01..06`, `PERF-01..05`, `SEO-01..04` with optional `playwright` / `@axe-core/playwright` peer integration.

## [0.1.0-alpha.0] — 2026-11-28

### Added (Phase 0 & Wave 1 — Core Harness)
- **`@arx/contracts`:** Canonical Zod schemas (`MetricFinding`, `ScorecardSnapshot`, `ArxConfig`, `Manifest`, `RepairState`), `CollectorPlugin`, `defineArxConfig()`, and inline ignore parser.
- **`@arx/core`:** Capped-penalty PRI scoring engine, Blocker Hard Gate veto, bounded self-healing repair tracker (`maxAttempts = 3` + repeated fingerprint stop), SHA-256 four-tier file ownership upgrader, zero-eval static config loader, and tiered orchestrator.
- **`@arx/collectors-core`:** 13 deterministic T1/T2 collectors across `CODE`, `ARCH`, `TEST`, `SEC`-Free, and `OPS`.
- **`@arx/adapters`:** Stack/package-manager/AI-tool detection and idempotent `<!-- ARX:START/END -->` generators for `AGENTS.md`, Claude Code, Cursor, Codex, `docs/*`, and GitHub Actions CI.
- **`@arx/cli` (`arx`):** Thin cross-platform CLI (`init`, `check`, `audit`, `fix --safe`, `report`, `doctor`, `update`) with deterministic exit codes `0|1|2|3`.
