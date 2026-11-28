<!-- ARX:START -->
# Arx Engineering Constitution (`AGENTS.md`)

> Single source of truth for all coding agents working in this repository.
> Master product specification: [ARX_MASTER_SPEC.md](./ARX_MASTER_SPEC.md).

## 1. Mission & Current Scope

Arx is a 360-degree deterministic software quality, security, and production-readiness harness (`@arx-hq/*`, CLI `arx`).

- **Active Phase:** Wave 3 -> Wave 4 (`v0.3.0` / `v0.4.0-alpha`) — Pro Security/Telemetry Collectors, GitHub Action, Production Certificate, and Arx Studio Local (`arx ui`).
- **Completed:** Phase 0 + Wave 1 (`v0.1.0-alpha`) + Wave 2 (`v0.2.0-alpha`: `@arx-hq/mcp` + `@arx-hq/collectors-browser`).
- **Strictly Out of Scope (Wave 5 Cloud):** Hosted multi-tenant Arx Cloud sandboxes, billing webhooks, external LLM routing.

## 2. Immutable Naming Contract

| Item | Canonical Value |
| :--- | :--- |
| Brand / Product | `Arx` |
| Monorepo Scope | `@arx-hq/*` |
| CLI Binary | `arx` |
| System State Dir | `.arx/` (`manifest.json`, `scorecard.json`, `last-check.json`, `history.jsonl`, `workflows/`, `cache/`) |
| User Config File | `arx.config.ts` |
| Merged Block Markers | `<!-- ARX:START -->` / `<!-- ARX:END -->` |
| Inline Suppression | `// arx-ignore <METRIC-ID> --reason "<reason>"` |
| MCP Tool Prefix | `arx_*` |

## 3. Repository Map

- `packages/contracts/` — Shared Zod schemas, domain types, `CollectorPlugin`, `defineArxConfig()`.
- `packages/core/` — Scoring & Hard Gate engine, bounded repair tracker, SHA-256 manifest upgrader, tiered orchestrator.
- `packages/collectors-core/` — T1/T2 collectors (`CODE`, `ARCH`, `TEST`, `SEC`-Free, basic `OPS`).
- `packages/collectors-browser/` — Optional Wave 2 collectors (`DESIGN`, `UX_A11Y`, `PERF`, `SEO`).
- `packages/collectors-pro/` — Wave 3 deep security, license/migration ops, and telemetry collectors (`SEC-04/05/07/10`, `OPS-05/06`, `TEL-01..03`).
- `packages/adapters/` — Stack/agent detection and idempotent template generators (`AGENTS.md`, Claude, Cursor, Codex, CI).
- `packages/mcp/` — Local stdio MCP server (`arx_run_gate`, `arx_get_memory`, `arx_record_decision`, `arx_scorecard_summary`).
- `packages/github-action/` — GitHub PR quality gate, Traffic Light PR comment, and Verified by Arx badge.
- `packages/cli/` — Thin `arx` CLI (`init`, `check`, `audit`, `fix`, `report`, `doctor`, `update`, `mcp`, `ui`).
- `apps/studio/` — Wave 4 Arx Studio Local zero-jargon Traffic Light cockpit (`arx ui`).
- `docs/` — Living project memory (`PROJECT.md`, `ARCHITECTURE.md`, `DECISIONS.md`, `STATUS.md`).

## 4. Module Boundaries (Enforced)

- `contracts` has **zero** internal `@arx-hq/*` dependencies.
- `core`, `collectors-core`, `collectors-browser`, `collectors-pro`, and `adapters` may depend only on `@arx-hq/contracts`.
- `mcp` and `github-action` compose lower workspace packages cleanly (never `@arx-hq/cli`).
- `cli` is a thin presentation/composition shell importing workspace packages with zero circular dependencies.

## 5. Mandatory Verification Gate

Every logical step MUST pass all checks before advancing:

```text
pnpm check:docs && pnpm typecheck && pnpm lint && pnpm test && pnpm build
```

Plus documentation budgets:
- `AGENTS.md` <= 200 lines
- `docs/STATUS.md` <= 50 lines (must be updated after every verified step)
- Significant technical choices must be logged as an ADR in `docs/DECISIONS.md`.

## 6. Zero-Slop & Cross-Platform Rules

- **No `any`**, no empty `catch {}`, no silently swallowed errors, no commented-out dead code, no `// TODO` markers, no `test.skip` to hide failures.
- **Max 400 lines per source file**; extract pure, unit-testable modules.
- **Zero Bash dependencies:** All runtime and test code must work natively on Windows, macOS, and Linux using Node.js APIs (`node:fs/promises`, `node:path`, `node:crypto`, `execa`).
- **No hardcoded secrets** in source code; **local-first & deterministic** execution.

## 7. Bounded Self-Healing Protocol (Anti-Loop)

- Diagnose root cause before editing; maximum **3 repair attempts** for a failing check.
- If the **exact same error signature repeats twice in a row**, STOP immediately and escalate with root cause and options.
<!-- ARX:END -->
