# Arx — Project Scope & Delivery Plan

> Single source of truth for full product & engineering specification: [ARX_MASTER_SPEC.md](../ARX_MASTER_SPEC.md).

## 1. Vision & Problem Statement

AI coding agents accelerate code generation dramatically, but verification, architectural discipline, and security gates lag behind — causing the **"code compiles, product is broken"** failure mode.

**Arx** is a 360-degree deterministic software quality, security, and production-readiness harness that:
1. Unifies quality metrics across 10 pillars (`CODE`, `ARCH`, `TEST`, `SEC`, `DESIGN`, `UX_A11Y`, `PERF`, `SEO`, `OPS`, `TELEMETRY`).
2. Computes a noise-resistant **Production Readiness Index (PRI)** with **Blocker Hard Gates**.
3. Enforces physical verification gates across AI coding tools (Claude Code, Cursor, Codex, Git/CI).
4. Guides agents through **bounded self-healing loops** (max 3 attempts + repeated fingerprint stop).

## 2. Active Milestone: Phase 0 -> Wave 1 (`v0.1.0-alpha`)

### Target Vertical Wedge
`TypeScript + Node.js` projects (`pnpm` / `npm` / `yarn` / `bun`, Git, GitHub Actions), running identically on **Windows, macOS, and Linux** with zero Bash dependencies.

### Sequential Delivery Steps
- **Step 0 — Constitution & Memory:** Establish `AGENTS.md`, `CLAUDE.md`, and `docs/*` before writing source code.
- **Step 1 — Monorepo & CI Skeleton:** `pnpm` workspace, strict ESM TypeScript, Biome, Vitest, tsup, 5 Wave 1 packages, 3-OS GitHub Actions CI matrix.
- **Step 2 — `@arx-hq/contracts`:** Shared Zod schemas (`MetricFinding`, `ScorecardSnapshot`, `ArxConfig`, `Manifest`), `CollectorPlugin` contract, and `defineArxConfig()`.
- **Step 3 — `@arx-hq/core`:** Capped-penalty scoring & Hard Gate engine, bounded repair state tracker, SHA-256 manifest upgrader, tiered orchestrator, and `.arx/` state persistence.
- **Step 4 — `@arx-hq/collectors-core`:** Wave 1 T1/T2 collectors for `CODE`, `ARCH`, `TEST`, `SEC`-Free, and basic `OPS`.
- **Step 5 — `@arx-hq/adapters`:** Stack/tool detector and idempotent generators for `AGENTS.md`, `CLAUDE.md`, `.claude/*`, `.cursor/rules/*`, `.codex/config.toml`, `docs/*`, and `.github/workflows/ci.yml`.
- **Step 6 — `@arx-hq/cli`:** Thin `arx` CLI (`init`, `check`, `audit`, `report`, `doctor`, `update`) with deterministic exit codes (`0`, `1`, `2`, `3`) and Traffic Light terminal output.
- **Step 7 — Fixtures & Bootstrap Self-Dogfooding:** Integration tests on clean & intentionally broken fixtures, safe `arx update` verification, and running `arx check` on this repository root with `0 Blocker` GREEN status.

## 3. Explicit Wave 1 Non-Goals

Do **not** implement any of the following during Wave 1:
- Browser-based collectors (Playwright, Lighthouse, Axe — Wave 2 `@arx-hq/collectors-browser`)
- Local stdio MCP server (Wave 2 `@arx-hq/mcp`)
- Pro AST security pack, Polar.sh licensing, or PDF certification (Wave 3 `@arx-hq/collectors-pro`)
- Arx Studio UI, Tauri desktop app, or Arx Cloud sandbox (Waves 4–5)
- Python, Go, or Flutter collector implementations (only the stack-agnostic `CollectorPlugin` contract is defined now)

## 4. Wave 1 Definition of Done

- `pnpm typecheck` exits with 0 errors.
- `pnpm lint` exits with 0 errors.
- `pnpm test` passes 100% across unit and fixture integration suites.
- `pnpm build` produces clean ESM bundles and type declarations in every package's `dist/`.
- `docs/STATUS.md` <= 50 lines and current; `AGENTS.md` <= 200 lines; `docs/DECISIONS.md` records all key ADRs.
- Running the compiled `arx check` against this repository root completes with `0 Blocker` and **GREEN** status.
