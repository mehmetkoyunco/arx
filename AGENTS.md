<!-- ARX:START -->
# Arx Engineering Constitution (`AGENTS.md`)

> Single source of truth for all coding agents working in this repository.
> Master product specification: [ARX_MASTER_SPEC.md](./ARX_MASTER_SPEC.md).

## 1. Mission & Current Scope

Arx is a 360-degree deterministic software quality, security, and production-readiness harness (`@arx/*`, CLI `arx`).

- **Active Phase:** Phase 0 -> Wave 1 (`v0.1.0-alpha`) — TypeScript + Node.js vertical wedge.
- **In Scope (Wave 1):** `@arx/contracts`, `@arx/core`, `@arx/collectors-core`, `@arx/adapters`, `@arx/cli`, fixtures, and self-dogfooding.
- **Strictly Out of Scope (Do Not Start in Wave 1):** `@arx/collectors-browser` (Playwright/Lighthouse/Axe), `@arx/mcp`, `@arx/collectors-pro`, Polar.sh licensing, PDF certificates, `apps/studio`, Tauri/Cloud, Python/Go/Flutter collectors.

## 2. Immutable Naming Contract

| Item | Canonical Value |
| :--- | :--- |
| Brand / Product | `Arx` |
| Monorepo Scope | `@arx/*` |
| CLI Binary | `arx` |
| System State Dir | `.arx/` (`manifest.json`, `scorecard.json`, `last-check.json`, `history.jsonl`, `workflows/`, `cache/`) |
| User Config File | `arx.config.ts` |
| Merged Block Markers | `<!-- ARX:START -->` / `<!-- ARX:END -->` |
| Inline Suppression | `// arx-ignore <METRIC-ID> --reason "<reason>"` |

## 3. Repository Map

- `packages/contracts/` — Shared Zod schemas, domain types, `CollectorPlugin`, `defineArxConfig()`.
- `packages/core/` — Scoring & Hard Gate engine, bounded repair tracker, SHA-256 manifest upgrader, tiered orchestrator.
- `packages/collectors-core/` — Wave 1 T1/T2 collectors (`CODE`, `ARCH`, `TEST`, `SEC`-Free, basic `OPS`).
- `packages/adapters/` — Stack/agent detection and idempotent template generators (`AGENTS.md`, Claude, Cursor, Codex, CI).
- `packages/cli/` — Thin `arx` CLI (`init`, `check`, `audit`, `report`, `doctor`, `update`) with exit codes `0|1|2|3`.
- `docs/` — Living project memory (`PROJECT.md`, `ARCHITECTURE.md`, `DECISIONS.md`, `STATUS.md`).

## 4. Module Boundaries (Enforced)

- `contracts` has **zero** internal `@arx/*` dependencies.
- `core`, `collectors-core`, and `adapters` may depend only on `@arx/contracts` (never on `@arx/cli` or each other cyclically).
- `cli` is a thin presentation/composition shell importing `@arx/contracts`, `@arx/core`, `@arx/collectors-core`, and `@arx/adapters`.
- No circular dependencies anywhere in the workspace.

## 5. Mandatory Verification Gate

Every logical step MUST pass all checks before advancing:

```text
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

Plus documentation budgets:
- `AGENTS.md` <= 200 lines
- `docs/STATUS.md` <= 50 lines (must be updated after every verified step)
- Significant technical choices must be logged as an ADR in `docs/DECISIONS.md`.

## 6. Zero-Slop & Cross-Platform Rules

- **No `any`**, no empty `catch {}`, no silently swallowed errors, no commented-out dead code, no `// TODO` markers, no `test.skip` to hide failures.
- **Max 400 lines per source file**; extract pure, unit-testable modules.
- **Zero Bash dependencies:** All runtime and test code must work natively on Windows, macOS, and Linux using Node.js APIs (`node:fs/promises`, `node:path`, `node:crypto`, `execa`). Never rely on `sh`, `grep`, `sed`, or `chmod`.
- **No hardcoded secrets** in source code (synthetic test fixtures must use clearly fake, non-live dummy tokens).
- **Local-first & deterministic:** Zero external network calls or LLM server dependencies in scoring, hard gates, or core collectors.

## 7. Bounded Self-Healing Protocol (Anti-Loop)

- Diagnose root cause before editing; never blindly retry.
- Maximum **3 repair attempts** for a failing check.
- If the **exact same error signature repeats twice in a row**, STOP immediately and report root cause, attempted fixes, and clear options to the user.

## 8. File Ownership Rules

- **User-owned (`docs/*`, `arx.config.ts`):** Never overwritten automatically by tooling.
- **Managed (`.arx/workflows/*`, `.cursor/rules/arx-*.mdc`, `.claude/commands/arx-*`):** Protected by SHA-256 manifest hashes.
- **Merged (`AGENTS.md`, `CLAUDE.md`, `.claude/settings.json`, `.github/workflows/ci.yml`):** Only Arx-marked sections may be updated automatically.
<!-- ARX:END -->
