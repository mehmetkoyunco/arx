# Arx

[![CI](https://github.com/mehmetkoyunco/arx/actions/workflows/ci.yml/badge.svg)](https://github.com/mehmetkoyunco/arx/actions/workflows/ci.yml)
[![Release](https://github.com/mehmetkoyunco/arx/actions/workflows/release.yml/badge.svg)](https://github.com/mehmetkoyunco/arx/actions/workflows/release.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)

> **360-degree deterministic software quality, security, and production-readiness harness for AI-assisted and human engineering teams.**

Arx eliminates the *"code compiles, product is broken"* failure mode by unifying static analysis, architecture boundaries, tests, security, design/UX, performance, SEO, and operational readiness under a single deterministic scoring engine with **Blocker Hard Gates** and **Bounded Self-Healing**.

## Key Capabilities

- **Noise-Resistant PRI Scoring & Hard Gates:** Capped per-severity penalties ensure 50 minor style warnings never outweigh a single security or build blocker.
- **Bounded Self-Healing (Anti-Loop):** Tracks error fingerprints in `.arx/repair-state.json`, capping repair loops at 3 attempts and stopping immediately if the exact same error repeats consecutively.
- **Zero-Data-Loss File Ownership:** Four-tier SHA-256 manifest protocol (`user-owned`, `managed`, `merged`, `managed-state`) guarantees `arx update` never overwrites `docs/*` or `arx.config.ts`.
- **Multi-Agent Adapters:** Generates idempotent rules and hooks for `AGENTS.md`, Claude Code (`CLAUDE.md`, `.claude/settings.json`, commands), Cursor (`.cursor/rules/arx-*.mdc`), Codex (`.codex/config.toml`), and GitHub Actions CI.
- **100% Local-First & Cross-Platform:** Pure Node.js (`>= 20 LTS`), ESM TypeScript, zero Bash dependencies — identical behavior on Windows, macOS, and Linux.

## Quick Start

```bash
# 1. Initialize memory docs, agent adapters, hooks, and CI
npx @arx-hq/cli init --profile saas-web

# 2. Run the tiered quality gate (T1 + T2) and inspect the prioritized repair queue
npx @arx-hq/cli check

# 3. Apply safe, deterministic auto-fixes (format, .gitignore .env guard, .env.example sync)
npx @arx-hq/cli fix --safe

# 4. Generate a shareable report or printable Production Certificate
npx @arx-hq/cli report --format certificate --out arx-certificate.html

# 5. Diagnose harness health, safely upgrade rules, start MCP server, or launch Arx Studio Local
npx @arx-hq/cli doctor
npx @arx-hq/cli update
npx @arx-hq/cli mcp
npx @arx-hq/cli ui
```

Or install globally for the short `arx` binary:

```bash
npm install -g @arx-hq/cli
arx check
```

## CLI Exit Codes

| Exit Code | Status | Meaning |
| :---: | :--- | :--- |
| `0` | 🟢 **GREEN** | `0 Blocker`, threshold met — ready to merge/ship |
| `1` | 🟡 **YELLOW** | `0 Blocker`, below green threshold or non-blocking warnings |
| `2` | 🔴 **RED** | `>= 1 Blocker` Hard Gate veto or score below red floor |
| `3` | ⚙️ **ERROR** | Configuration or CLI usage error |

## Monorepo Architecture

| Package | Description |
| :--- | :--- |
| `@arx-hq/contracts` | Shared Zod schemas, domain contracts, `CollectorPlugin`, `defineArxConfig()` |
| `@arx-hq/core` | Capped-penalty scoring, Hard Gate, repair tracker, SHA-256 upgrader, orchestrator |
| `@arx-hq/collectors-core` | T1/T2 collectors (`CODE`, `ARCH`, `TEST`, `SEC`-Free, `OPS`) |
| `@arx-hq/collectors-browser` | Optional Wave 2 collectors (`DESIGN`, `UX_A11Y`, `PERF`, `SEO`) with Playwright/Axe probe |
| `@arx-hq/collectors-pro` | Wave 3 deep security (`SEC-04/05/07/10`), ops (`OPS-05/06`), and `TELEMETRY` trend collectors |
| `@arx-hq/adapters` | Stack/agent detection and idempotent template generators |
| `@arx-hq/mcp` | Local stdio MCP server (`arx_run_gate`, `arx_get_memory`, `arx_record_decision`, `arx_scorecard_summary`) |
| `@arx-hq/github-action` | GitHub PR quality gate, Traffic Light PR comment upsert, and Verified by Arx badge |
| `@arx-hq/studio` (`apps/studio`) | Wave 4 Arx Studio Local zero-jargon Traffic Light cockpit (`arx ui`) |
| `@arx-hq/cli` | Thin `arx` CLI (`init`, `check`, `audit`, `fix`, `report`, `doctor`, `update`, `mcp`, `ui`) |

## Development Verification

```bash
pnpm install
pnpm verify
```

## License

[MIT](./LICENSE)
