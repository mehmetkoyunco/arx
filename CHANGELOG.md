# Changelog

All notable changes to **Arx** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and [Semantic Versioning](https://semver.org/).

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
