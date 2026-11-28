# Arx — Architectural Decision Records (ADR)

All significant architectural, tooling, schema, and trade-off decisions are recorded here chronologically.

---

## ADR-001: Monorepo Architecture, Naming Contract, and Toolchain

- **Date:** 2026-11-27
- **Status:** Accepted
- **Context:** Arx needs a lightweight, strictly typed, cross-platform (Windows/macOS/Linux) foundation supporting modular packages from Wave 1 (CLI + core collectors) through Wave 5 (Studio/Cloud) without bloating the core CLI or coupling to Unix-only shell tools.
- **Decision:**
  - Use a `pnpm` monorepo with strict ESM TypeScript (`Node.js >= 20 LTS`, `strict: true`, `noUncheckedIndexedAccess: true`).
  - Lock package scope to `@arx/*`, CLI binary to `arx`, state directory to `.arx/`, and user config to `arx.config.ts`.
  - Standardize on **Zod** for runtime-validated data contracts, **Biome** for linting and formatting, **Vitest** for unit and integration testing, and **tsup** for clean ESM builds with `.d.ts` generation.
  - Enforce zero Bash dependencies in all runtime and test code (`node:fs/promises`, `node:path`, `node:crypto`, and `execa`).
- **Consequences:**
  - Single cohesive toolchain with fast startup and identical behavior across Windows, macOS, and Linux.
  - Strict separation of `@arx/contracts` keeps all downstream packages decoupled and prevents circular dependencies.

---

## ADR-002: Capped-Penalty Scoring, Blocker Hard Gate, and Bounded Self-Healing

- **Date:** 2026-11-27
- **Status:** Accepted
- **Context:** Naive linear scoring allows dozens of low-severity style warnings to outweigh a critical security vulnerability, while unbounded agent repair loops waste tokens and corrupt working code.
- **Decision:**
  - Score each active pillar starting at `100` using capped per-severity penalties: `blocker` (`40`, cap `100`), `critical` (`20`, cap `60`), `high` (`10`, cap `40`), `medium` (`4`, cap `20`), `low` (`1`, cap `10`), `info` (`0`, cap `0`).
  - Normalize weights across active (non-skipped) pillars so active weights always sum to `1.0` when computing PRI.
  - Enforce an absolute **Hard Gate veto**: any `blocker` finding forces `blocked: true` and `status: "red"` regardless of PRI.
  - Enforce bounded self-healing in `.arx/repair-state.json`: stop and escalate when `attempts >= maxAttempts` (default `3`) or when the same finding fingerprint repeats consecutively.
- **Consequences:**
  - High-severity security/build defects can never be masked by high scores elsewhere.
  - Wave 1 works cleanly with partial pillar coverage (`CODE`, `ARCH`, `TEST`, `SEC`, `OPS`) while seamlessly absorbing Wave 2–3 pillars later.

---

## ADR-003: Four-Tier File Ownership and SHA-256 Safe Upgrade Model

- **Date:** 2026-11-27
- **Status:** Accepted
- **Context:** Users lose trust immediately if `arx init` or `arx update` overwrites hand-edited project documentation, custom agent rules, or CI workflows.
- **Decision:**
  - Classify every file touched by Arx into one of four ownership modes:
    1. `user-owned` (`docs/*`, `arx.config.ts`): Created only when missing; never overwritten by `arx update`.
    2. `managed` (`.arx/workflows/*`, `.cursor/rules/arx-*.mdc`, `.claude/commands/arx-*`): Tracked via SHA-256 in `.arx/manifest.json`; updated only if unmodified, otherwise preserved with a `.diff` warning.
    3. `merged` (`AGENTS.md`, `CLAUDE.md`, `.claude/settings.json`, `.github/workflows/ci.yml`): Only content inside `<!-- ARX:START -->` / `<!-- ARX:END -->` (or managed JSON hook keys) is updated.
    4. `managed-state` (`.arx/manifest.json`, `.arx/scorecard.json`, `.arx/last-check.json`, `.arx/history.jsonl`): Owned and updated by Arx runtime.
- **Consequences:**
  - Safe, repeatable upgrades (`arx update`) with zero accidental user data loss and full idempotency.

---

## ADR-004: Node >= 20 LTS Toolchain Pinning & Source-First Workspace Resolution

- **Date:** 2026-11-27
- **Status:** Accepted
- **Context:** Newer major versions of `tsup` (9.x), `vitest` (5.x), and `execa` (10.x) drop Node 20 support (`>= 22`), whereas Arx specifies `Node.js >= 20 LTS`. In addition, the verification gate runs `pnpm typecheck` and `pnpm test` before `pnpm build`, requiring cross-package imports (`@arx/*`) to resolve prior to emitting `dist/`.
- **Decision:**
  - Pin Node >= 20 compatible, CVE-patched lines: `typescript@^5.9.0`, `tsup@^8.5.0`, `vitest@^4.1.12` (patches `tinypool` / `@vitest/mocker` advisories), `execa@^9.6.0`, `zod@^4.6.7`, `@biomejs/biome@^2.6.9`, `@types/node@^22.15.0`, with `esbuild >= 0.28.1` and `tinypool >= 2.1.2` workspace overrides.
  - Expose `"@arx/source": "./src/index.ts"` in workspace `package.json` `exports`, enable `customConditions: ["@arx/source"]` in `tsconfig.base.json`, configure workspace `resolve.alias` in `vitest.config.ts`, and clear `customConditions: []` during `tsup` `.d.ts` generation so published bundles reference built `./dist/index.d.ts`.
- **Consequences:**
  - Full CI compatibility across Node 20, Node 22, and Node 24 on Ubuntu, macOS, and Windows.
  - `pnpm typecheck && pnpm lint && pnpm test && pnpm build` succeeds deterministically from a clean checkout.

---

## ADR-005: Safe Static Config Parsing & TypeScript Compiler API for AST Collectors

- **Date:** 2026-11-28
- **Status:** Accepted
- **Context:** Loading `arx.config.ts` from untrusted or standalone repos (without `@arx/contracts` in local `node_modules`) must not rely on unsafe `eval`/`new Function`. Similarly, regex-based scanning for AI slop (`any`, empty `catch`), circular imports, unsafe patterns (`eval`, `dangerouslySetInnerHTML`, `CORS: *`), and `process.env.*` creates false positives on string literals and comments.
- **Decision:**
  - Parse static `defineArxConfig({...})` literals via a pure zero-eval tokenizer in `@arx/core`, falling back to native ESM `import()` only for dynamic configs.
  - Use the official `typescript` compiler API (`ts.createSourceFile`) directly in `@arx/collectors-core` for all TS/JS/JSX AST analysis (pure JS, zero native bindings, exact line/column locations).
- **Consequences:**
  - Zero code-execution risk when loading standard `arx.config.ts` files on Node 20/22/24.
  - High-precision AST findings with zero string-literal false positives during self-dogfooding.


