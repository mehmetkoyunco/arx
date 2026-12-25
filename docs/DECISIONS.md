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

---

## ADR-006: Zero-Dependency Stdio MCP Server (`@arx/mcp`) and Optional Browser Collector Engine (`@arx/collectors-browser`)

- **Date:** 2026-11-28
- **Status:** Accepted
- **Context:** Wave 2 adds structured AI agent access over MCP (`arx mcp`) and four UI/web pillars (`DESIGN`, `UX_A11Y`, `PERF`, `SEO`). Installing heavy MCP SDK transitive trees or forcing mandatory Playwright Chromium downloads into the core CLI would bloat install size, slow CLI startup, and expand CVE surface.
- **Decision:**
  - Implement `@arx/mcp` directly on Node.js streams + Zod implementing the MCP JSON-RPC 2.0 stdio protocol (`initialize`, `notifications/initialized`, `ping`, `tools/list`, `tools/call`) with the 4 canonical tools (`arx_run_gate`, `arx_get_memory`, `arx_record_decision`, `arx_scorecard_summary`).
  - Keep `@arx/collectors-browser` strictly modular: static T2 collectors (`DES-01`, `PERF-02/03/04/05`, `UX-06`, static `SEO-01..04`) run locally with zero browser binary dependency, while T3 live multi-viewport checks (`DES-02/03/06`, `UX-01..05`, `PERF-01`) load `playwright` / `@axe-core/playwright` dynamically as optional peer dependencies behind a testable `BrowserProbe` interface.
- **Consequences:**
  - `< 20ms` MCP server startup with zero third-party CVE exposure and full cross-platform stdio reliability.
  - Core `arx init`/`check` remains fast and lightweight while full browser auditing activates seamlessly when `appUrl` and Playwright are available.

---

## ADR-007: Deterministic Wave 3 Pro AST Security, Zero-Bloat GitHub Action & Pure-SVG Production Certificate

- **Date:** 2026-11-28
- **Status:** Accepted
- **Context:** Wave 3 adds high-impact Vibe-Code security analysis (`SEC-04` Auth/RBAC, `SEC-05` SQL RLS, `SEC-07` Webhook signature verification, `SEC-10` PII logging), operational safety (`OPS-05` license compliance, `OPS-06` destructive SQL migrations), `TELEMETRY` trend analysis, `@arx/github-action`, and client-ready Production Quality & Security Certificates.
- **Decision:**
  - Implement `@arx/collectors-pro` purely on `@arx/contracts` + `typescript` AST + SQL/package.json inspection with zero external network calls or CVE-heavy dependencies.
  - Implement `@arx/github-action` with Node 20 built-in `fetch` for idempotent GitHub PR comment upserts (`<!-- ARX:PR-COMMENT -->`), Traffic Light tables, and Shields.io Verified badges.
  - Render Production Certificates (`arx report --format certificate`) as self-contained, print-to-PDF-ready HTML with deterministic pure-SVG 10-pillar health radar charts and SHA-256 scorecard integrity digests.
- **Consequences:**
  - Zero external runtime bloat, offline-deterministic security gating, and instant print/PDF agency certificates across all platforms.

---

## ADR-008: Zero-Dependency Local Loopback Architecture for Arx Studio Local (`apps/studio`)

- **Date:** 2026-11-28
- **Status:** Accepted
- **Context:** Wave 4 (`Arx Studio Local` via `arx ui`) must present a zero-jargon Traffic Light cockpit, 4 executive gauges, 10-axis health radar, 5-question interview wizard, multi-device preview, and release certificate powered directly by `@arx/core` with zero server hosting cost and zero duplication of business logic.
- **Decision:**
  - Build `@arx/studio` (`apps/studio`) as a lightweight Node.js loopback HTTP server (`127.0.0.1` only) serving an offline self-contained interactive cockpit UI + typed JSON endpoints (`/api/state`, `/api/check`, `/api/interview`, `/api/certificate`).
  - Re-use `@arx/core`, `@arx/adapters`, and all collectors directly without duplicating scoring or file-ownership logic.
- **Consequences:**
  - Instant startup (`< 100ms`), zero external CDN or frontend framework bloat, strict local-first security (`127.0.0.1` binding + security headers), and straightforward future wrapping in Tauri or Arx Cloud.

---

## ADR-009: npm Package Scope Verification & Public Release Metadata (`v0.4.0-alpha.0`)

- **Date:** 2026-11-28
- **Status:** Accepted
- **Context:** Before publishing OSS packages to npm, registry availability must be verified per Master Spec Section 5.2.
- **Decision:**
  - Live registry check confirmed unscoped `arx` and `arx-cli` are taken (HTTP 200), while `@arx/cli`, `@arx/core`, and fallback `@arx-hq/cli` return HTTP 404.
  - Keep internal workspace scope `@arx/*` and CLI binary name `arx` locked to the Immutable Naming Contract; add `publishConfig: { access: "public" }` and release metadata across all workspace packages, reserving `@arx-hq/*` solely as a publish-time scope fallback if the `@arx` npm organization is unavailable.
- **Consequences:**
  - Clean `pnpm pack` tarballs and automated GitHub Release / npm provenance publishing via `.github/workflows/release.yml`.

---

## ADR-010: Deterministic Monorepo npm Release Pipeline (Preflight, Topological Idempotent Publish & Provenance)

- **Date:** 2026-11-28
- **Status:** Accepted
- **Context:** Publishing a 10-package TypeScript monorepo to npm with Sigstore `--provenance` fails or degrades UX if packages omit `repository` metadata, leak `workspace:*` or internal `@arx/source` export conditions, publish prereleases without an explicit `--tag`, omit per-package `README.md`/`LICENSE`, or fail halfway through a batch without idempotent retries.
- **Decision:**
  - Standardize `author`, `homepage`, `bugs`, `repository` (with exact monorepo `directory`), `README.md`, `LICENSE`, and `publishConfig.exports` across all 10 publishable packages.
  - Implement pure Node.js release tooling (`scripts/release-lib.mjs`, `scripts/release-preflight.mjs`, `scripts/bump-version.mjs`, `scripts/pack-release.mjs`, `scripts/publish-npm.mjs`) with zero Bash dependencies:
    - Tarball-level preflight inspection via built-in `node:zlib` + USTAR tar reader verifying zero `workspace:*` or `@arx/source` leaks and CLI `#!/usr/bin/env node` shebang.
    - Kahn topological sort publishing `@arx/contracts` first through `@arx/cli` last, automatic dist-tag mapping (`alpha`/`beta`/`next`/`latest`), idempotent registry skip if a version is already live, `--provenance` support (both `NPM_TOKEN` and OIDC `NPM_TRUSTED_PUBLISHING`), and `SHA256SUMS.txt` generation.
- **Consequences:**
  - Reproducible, cross-platform one-command releases (`pnpm release:version` -> `pnpm release:check` -> `git tag && git push`) with Sigstore provenance badges and zero partial-publish recovery headaches.

---

## ADR-011: Official npm Organization Scope Adoption (`@arx-hq/*`)

- **Date:** 2026-11-28
- **Status:** Accepted
- **Context:** When registering the npm organization for live publishing, the `@arx` organization name was unavailable on npmjs.com, whereas our pre-planned `ADR-009` fallback organization **`@arx-hq`** was successfully registered and claimed.
- **Decision:**
  - Migrate all 10 monorepo package scopes and internal workspace imports from `@arx/*` to **`@arx-hq/*`** (`@arx-hq/cli`, `@arx-hq/core`, `@arx-hq/contracts`, etc.), including the internal TypeScript condition `@arx-hq/source`.
  - Keep the user-facing CLI binary name (`arx`), config filename (`arx.config.ts`), state directory (`.arx/`), merged block markers (`<!-- ARX:START/END -->`), inline ignore directive (`// arx-ignore`), and MCP tool prefix (`arx_*`) completely unchanged.
- **Consequences:**
  - Zero npm scope collision; `npx @arx-hq/cli check` and `npm i -g @arx-hq/cli && arx check` work cleanly out of the box with Sigstore provenance under the official `@arx-hq` organization.

---

## ADR-012: Composite Self-Contained GitHub Action Distribution & Node 24 CI Runtime

- **Date:** 2026-11-28
- **Status:** Accepted
- **Context:** A `using: node20` action pointing at gitignored `dist/index.js` fails when external repositories consume `uses: mehmetkoyunco/arx@v0.4.0`, and GitHub Actions now emits Node 20 deprecation warnings for older action major versions (`checkout@v4`, `setup-node@v4`, `pnpm@v4`).
- **Decision:**
  - Expose an executable `arx-github-action` binary (`dist/bin.js`) backed by pure, unit-tested `runGithubActionFromEnv()` in `@arx-hq/github-action`.
  - Publish a root composite `action.yml` (and matching `packages/github-action/action.yml`) executing `npx --yes @arx-hq/github-action@<exact-version>`, automatically version-pinned by `scripts/bump-version.mjs` and asserted by `scripts/release-preflight.mjs`.
  - Upgrade `.github/workflows/ci.yml` and `.github/workflows/release.yml` to Node 24 native actions (`checkout@v7`, `setup-node@v7`, `pnpm/action-setup@v6`, `softprops/action-gh-release@v3`) and run Arx self-dogfooding + release preflight on every CI run.
- **Consequences:**
  - External users can adopt `uses: mehmetkoyunco/arx@v0.4.0` in 3 lines with zero committed build bloat in git and zero Node 20 runner deprecation warnings.

---

## ADR-013: Unified `.gitignore` & AI Agent Worktree Filtering Across All Collector Walkers (`v0.4.1`)

- **Date:** 2026-11-30
- **Status:** Accepted
- **Context:** Real-world dogfooding of `@arx-hq/cli@0.4.0` on repositories using Claude Code worktrees (`.claude/worktrees/*`) and compiled test output folders (`.test-dist/`) caused duplicate findings across temporary worktrees and gitignored build artifacts, while the three collector packages (`collectors-core`, `collectors-browser`, `collectors-pro`) duplicated ignore glob logic.
- **Decision:**
  - Centralize `ALWAYS_IGNORED_DIRS`, `ALWAYS_IGNORED_PREFIXES` (`.claude/worktrees`), `parseGitignoreRules()`, and `createPathIgnoreMatcher()` in `@arx-hq/contracts/src/ignore.ts` (zero external dependencies, pure ESM).
  - Expand `DEFAULT_IGNORE_PATHS` with `.claude/worktrees/**`, `.worktrees/**`, `.test-dist/**`, `build/**`, `out/**`, `.nuxt/**`, `.svelte-kit/**`, `.turbo/**`, `.vercel/**`, and `.cache/**`.
  - Wire all three collector walkers (`collectors-core`, `collectors-browser`, `collectors-pro`) to respect `<rootDir>/.gitignore` automatically (preserving `includeBuildDirs: true` for bundle-size analysis in `perf-bundle.ts` and direct `.env` git-protection checks in `sec-env-git.ts`).
- **Consequences:**
  - Zero duplicate worktree/build-artifact noise across real-world repos, smaller DRY walker implementations, and full `.gitignore` parity across Windows, macOS, and Linux.

---

## ADR-014: Evidence-Calibrated Severity & Actionable Repair Precision (`v0.4.2`)

- **Date:** 2026-11-30
- **Status:** Accepted
- **Context:** Real-world controlled auditing on `Bağlam 1.0.6` (`commit a6b5822`) showed that while Arx `0.4.1` is deterministic, several collectors conflated pattern matching with release-blocking impact or emitted unsafe repair advice:
  1. `SEC-01` blocked on wholly-placeholder provider strings (`sk-proj-placeholder-example-value`), making release pass/fail depend on literal vs concatenated syntax.
  2. `UX-02` suggested turning event-barrier containers (`onClick={(ev) => ev.stopPropagation()}` wrapping `<button>`s) into `<button>` (producing invalid nested buttons), while simultaneously allowing incomplete `role="button"` (without `tabIndex` or keyboard handler) to silence the check.
  3. `CODE-04` assigned uniform `high` severity to best-effort fallback/cleanup catches, silent DB write failures, and test-helper `any`.
  4. `OPS-02` flagged OS variables (`APPDATA`, `XDG_CONFIG_HOME`) and claimed variables documented in `README*` were "undocumented".
  5. `CODE-05` ignored sub-package `package.json#scripts` references (`site/scripts/check.mjs`), and `ARCH-03` did not surface stale explicit published-version claims in `docs/STATUS.md`.
- **Decision:**
  - `SEC-01`: Require non-placeholder payload evidence before blocking (wholly-placeholder separator-delimited dictionary words do not block; partial placeholder words combined with random tokens still block; `test/` is never blanket-exempted).
  - `UX-02`: Ignore `stopPropagation()`/`preventDefault()`-only containers; require all three (`role`, `tabIndex`, and `onKeyDown`/`onKeyUp`/`onKeyPress`) on real action non-interactive tags; never suggest wrapping interactive descendants in `<button>`.
  - `CODE-04`: Calibrate empty `catch` on best-effort probe/cleanup/launch fallbacks and test-helper `any` to `medium`, keeping persistence/write/false-success empty catches and production `any` at `high`.
  - `OPS-02`: Exclude standard OS/XDG/Windows/CI runtime env vars and top-level `test/` paths; inspect `README*.md` and `docs/*.md` to downgrade doc-covered `.env.example` gaps to `low` with honest titles.
  - `CODE-05` & `ARCH-03`: Include all `**/package.json` `scripts`/`main`/`module`/`bin`/`exports` file references in dead-code reachability, and flag explicit stale published-version claims in `docs/STATUS.md`.
- **Consequences:**
  - Higher signal-to-noise ratio, safer a11y suggestions, transparent observation vs impact wording, and direct regression coverage for every acceptance criterion.

---

## ADR-015: Repair Queue Prioritization Calibration (`ARCH-03`, `CODE-04` Log-Sink, `DES-01` File Grouping — `v0.4.4`)

- **Date:** 2026-11-30
- **Status:** Accepted
- **Context:** Re-auditing `Bağlam 1.0.6` with Arx `0.4.3` reached 🟢 `PRI: 90.58/100` (`SEC 100`, `UX_A11Y 100`), revealing three remaining queue-prioritization polish points:
  1. `ARCH-03` (`docs/STATUS.md` line budget) defaulted to `high`, placing a documentation length preference ahead of runtime error-handling findings.
  2. `CODE-04` assigned the same `high` severity to diagnostic log writes (`src/hook.ts:52`, where primary execution continues) and database/UI polling catches (`src/ui/server.ts:98`, where failures can hide stale UI data).
  3. `DES-01` emitted 71 separate line-level entries across 4 files, crowding the Repair Queue and obscuring distinct findings.
- **Decision:**
  - Add `budgets.docBudgetSeverity` (`"low" | "medium" | "high"`, default `"low"`) to `BudgetsSchema` and wire `ARCH-03`/`ARCH-04` line-budget findings to it so teams can elevate documentation line budgets explicitly when enforced.
  - Distinguish diagnostic/log sink writes (`appendFile*`/`writeFile*` targeting log/trace/telemetry sinks without DB/state/false-success impact) as `medium` (`empty-catch-log-sink`), reserving `high` (`empty-catch-critical-path`) for database, store, polling, state, network, and false-success paths.
  - Group `DES-01` findings per file with repeat counts in the Repair Queue title while preserving the full line list and token samples in `plainSummary` and `evidence.snippet` (retaining raw occurrence count for the 3% non-strict leak-ratio threshold).
- **Consequences:**
  - Dramatically cleaner, scannable Repair Queue where real runtime/data-freshness risks surface at the top without losing line-level design token traceability.

## ADR-016: Explicit Collector Coverage
- **Context:** An empty run or missing tool could yield a green score with no evidence that the requested checks completed.
- **Decision:** Persist collector coverage as `passed` (executed, with or without findings), `not_applicable` (outside the run scope or not detected), or `unavailable` (applicable but failed to complete, with a reason). Keep prior snapshots readable.
- **Consequences:** No scored checks or an unavailable check makes coverage incomplete and prevents a green gate. Not-applicable pillars have no weight; unavailable pillars withhold their contribution to the provisional PRI. Observed blockers still veto release, and incomplete scores are not used as regressions in quality trends.

## ADR-017: Pin Arx in Generated CI
- **Decision:** Generated workflows invoke the scoped CLI pinned to `ARX_VERSION` instead of assuming an installed binary. They use the detected package manager for locked installations. Yarn uses Corepack for setup and scoped `npx` for the gate because Yarn Classic has no `dlx`.
- **Consequences:** Fresh projects do not have to add Arx as a dependency. They must commit the detected package manager's lockfile. pnpm uses the project's declared version or falls back to major version 10.

## ADR-018: Local Request Boundaries and State Writes
- **Decision:** Studio accepts only loopback authorities on its listening port, rejects cross-origin mutations, bounds request bodies, and queues mutations inside the server process. The Action removes the ambient comment credentials before loading project code.
- **Consequences:** Individual state files are atomically replaced, while scorecard history remains append-only. Readers skip invalid rows and can request a bounded recent history without parsing older runs.

## ADR-019: Shared Safe Fix and Studio Feedback
- **Decision:** CLI and Studio call the same safe-fix entry point in collectors-core, which owns the lint and environment-file helpers. Studio localizes its controls and feedback, keeping original diagnostic text separately expandable.
- **Consequences:** Studio renders recent coverage and repair escalation without changing gate policy or inventing coverage for legacy snapshots.

## ADR-020: MCP Protocol Version Negotiation
- **Decision:** The stdio server echoes a supported client version (`2025-11-25`, `2025-06-18`, `2025-03-26`, or `2024-11-05`) at initialization. If the version is absent or unsupported, the server offers its latest version, `2025-11-25`.
- **Consequences:** Older supported clients retain their requested version, and clients asking for newer revisions can decide whether they support the server's offer.

## ADR-021: Studio Theme and PRI Trends
- **Decision:** Keep Studio self-contained: serve theme tokens and interaction code inline, remember the cockpit theme in local storage, and generate localized SVG from the latest 12 persisted runs.
- **Consequences:** Trend points preserve the actual gate status. The current run compares with the most recent earlier run known to have complete coverage; comparisons with a provisional current score are marked as such.

## ADR-022: Local Findings and Commands in Studio
- **Decision:** Filter the current scorecard in the browser and generate defensive repair prompts on demand. Use a native modal dialog for commands that dispatch to existing controls.
- **Consequences:** No external AI service receives project data. Prompts use collector summaries and file locations as evidence instead of copying raw source snippets.

## ADR-023: Readiness Certificate and SARIF
- **Decision:** Keep the Studio certificate printable and self-contained. Hash the scorecard with recursively sorted object keys and preserve array order. Copy a Markdown image link without loading it in Studio.
- **Consequences:** The digest is an integrity reference, not a signature. SARIF exports local artifact URIs and normalized web paths; CLI PRI comparisons use the last complete historical run and leave machine-readable check output unchanged.

## ADR-024: Field Accuracy for Local Checks
- **Decision:** Treat missing command prerequisites as unavailable coverage. Keep file-backed fixture findings visible without using them to block the production gate; keep type-only references in file reachability but not in the runtime cycle graph.
- **Consequences:** External projects can report provisional scores until tools are installed. Python project detection describes the stack, not Python-specific analysis coverage.
