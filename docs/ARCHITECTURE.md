# Arx — System Architecture & Module Boundaries

> This document describes the active Wave 1 architecture, package responsibilities, dependency direction, and execution flows.

## 1. High-Level Layering

```mermaid
flowchart TD
    CLI["@arx-hq/cli (bin: arx)"] --> CORE["@arx-hq/core"]
    CLI --> COLLECTORS["@arx-hq/collectors-core"]
    CLI --> ADAPTERS["@arx-hq/adapters"]
    CLI --> CONTRACTS["@arx-hq/contracts"]

    CORE --> CONTRACTS
    COLLECTORS --> CONTRACTS
    ADAPTERS --> CONTRACTS
```

## 2. Active Wave 1 Packages

| Package | Workspace Path | Responsibility | Allowed Internal Deps |
| :--- | :--- | :--- | :--- |
| `@arx-hq/contracts` | [packages/contracts](../packages/contracts) | Zod schemas, domain types, `CollectorPlugin`, `defineArxConfig()`, exit codes, profile weights, severity rules. | *(none)* |
| `@arx-hq/core` | [packages/core](../packages/core) | Capped-penalty scoring & Hard Gate engine, priority repair queue, bounded repair tracker, SHA-256 manifest upgrader, tiered orchestrator, `.arx/` state persistence. | `@arx-hq/contracts` |
| `@arx-hq/collectors-core` | [packages/collectors-core](../packages/collectors-core) | Deterministic T1/T2 collectors for `CODE`, `ARCH`, `TEST`, `SEC`-Free, and basic `OPS`. | `@arx-hq/contracts` |
| `@arx-hq/collectors-browser` | [packages/collectors-browser](../packages/collectors-browser) | Optional Wave 2 collectors for `DESIGN`, `UX_A11Y`, `PERF`, and `SEO` (static T2 + Playwright/Axe T3 probe). | `@arx-hq/contracts` |
| `@arx-hq/collectors-pro` | [packages/collectors-pro](../packages/collectors-pro) | Wave 3 deep security (`SEC-04/05/07/10`), ops (`OPS-05/06`), and `TELEMETRY` trend collectors. | `@arx-hq/contracts` |
| `@arx-hq/adapters` | [packages/adapters](../packages/adapters) | Stack, package-manager, and AI tool detection; idempotent template generators with `<!-- ARX:START/END -->` merged blocks. | `@arx-hq/contracts` |
| `@arx-hq/mcp` | [packages/mcp](../packages/mcp) | Local stdio JSON-RPC 2.0 MCP server (`arx_run_gate`, `arx_get_memory`, `arx_record_decision`, `arx_scorecard_summary`). | `@arx-hq/contracts`, `@arx-hq/core`, `@arx-hq/collectors-core`, `@arx-hq/adapters` |
| `@arx-hq/github-action` | [packages/github-action](../packages/github-action) | GitHub Actions PR quality gate, Traffic Light PR comment upsert, and Verified by Arx badge. | `@arx-hq/contracts`, `@arx-hq/core`, `@arx-hq/collectors-core`, `@arx-hq/collectors-browser`, `@arx-hq/collectors-pro`, `@arx-hq/adapters` |
| `@arx-hq/studio` | [apps/studio](../apps/studio) | Wave 4 Arx Studio Local zero-jargon Traffic Light cockpit (`arx ui`), 10-axis radar, 5-question interview wizard, and multi-device preview. | `@arx-hq/contracts`, `@arx-hq/core`, `@arx-hq/collectors-core`, `@arx-hq/collectors-browser`, `@arx-hq/collectors-pro`, `@arx-hq/adapters` |
| `@arx-hq/cli` | [packages/cli](../packages/cli) | Fast-startup thin CLI (`arx init/check/audit/fix/report/doctor/update/mcp`), flag parsing, Traffic Light output, and deterministic exit codes (`0\|1\|2\|3`). | `@arx-hq/contracts`, `@arx-hq/core`, `@arx-hq/collectors-core`, `@arx-hq/adapters`, `@arx-hq/mcp` |

## 3. Core Execution Flows

### 3.1 Verification Pipeline (`arx check` / `arx audit`)
1. Load `arx.config.ts` (or defaults) and validate via `@arx-hq/contracts`.
2. Build `ProjectContext` and select collectors matching the requested tier (`T1`, `T2`, `T3`), pillar filter, and active profile.
3. Run each applicable collector via `detect()` -> `run()`, respecting inline suppressions (`// arx-ignore <METRIC-ID> --reason "..."`) and `ignorePaths`.
4. Normalize active pillar weights so their sum equals `1.0` when optional/unimplemented pillars are `skipped`.
5. Compute capped per-pillar scores ($S_p$), overall PRI, Blocker Hard Gate veto, Traffic Light status (`green` / `yellow` / `red`), and priority-ordered `repairQueue`.
6. Update bounded repair state (`.arx/repair-state.json`), checking `maxAttempts` (default 3) and repeated finding fingerprints.
7. Persist `.arx/scorecard.json`, `.arx/last-check.json`, and append to `.arx/history.jsonl`.
8. Exit with `0` (green), `1` (yellow / below threshold), `2` (red / blocker), or `3` (config/runtime error).

### 3.2 Safe Initialization & Upgrade Flow (`arx init` / `arx update`)
1. Detect project stack, package manager, Git presence, and installed AI tooling via `@arx-hq/adapters`.
2. Render target artifacts tagged by ownership policy:
   - `user-owned`: `docs/*`, `arx.config.ts` — created only if absent, never overwritten.
   - `managed`: `.arx/workflows/*`, `.cursor/rules/arx-*.mdc`, `.claude/commands/arx-*` — compared against SHA-256 hashes in `.arx/manifest.json`; updated silently if unmodified, reported with diff warning if user-edited.
   - `merged`: `AGENTS.md`, `CLAUDE.md`, `.claude/settings.json`, `.github/workflows/ci.yml` — only Arx-delimited blocks or managed keys are updated, preserving user content.
   - `managed-state`: `.arx/manifest.json`, `.arx/scorecard.json`, `.arx/last-check.json`, `.arx/history.jsonl`.

## 4. Cross-Platform & Quality Invariants

- **Runtime:** Node.js `>= 20 LTS`, pure ESM (`"type": "module"`), TypeScript `strict: true`.
- **Zero Bash:** All filesystem, path, hashing, and subprocess operations use `node:fs/promises`, `node:path`, `node:crypto`, and `execa` (cross-platform on Windows, macOS, Linux).
- **CI Parity:** Local verification commands match [ci.yml](../.github/workflows/ci.yml) across Ubuntu, macOS, and Windows.
- **Future Waves (Not Yet Created):** Browser collectors, MCP server, Pro AST collectors, GitHub Action, and Arx Studio will plug into `@arx-hq/contracts` and `@arx-hq/core` without modifying core scoring invariants.

## 5. Living Documentation Links

- Project scope: [PROJECT.md](./PROJECT.md)
- Decision log: [DECISIONS.md](./DECISIONS.md)
- Live status: [STATUS.md](./STATUS.md)
- Master specification: [ARX_MASTER_SPEC.md](../ARX_MASTER_SPEC.md)
