# Arx

[![npm version](https://img.shields.io/npm/v/@arx-hq/cli?label=%40arx-hq%2Fcli&color=16a34a)](https://www.npmjs.com/package/@arx-hq/cli)
[![CI](https://github.com/mehmetkoyunco/arx/actions/workflows/ci.yml/badge.svg)](https://github.com/mehmetkoyunco/arx/actions/workflows/ci.yml)
[![Release](https://github.com/mehmetkoyunco/arx/actions/workflows/release.yml/badge.svg)](https://github.com/mehmetkoyunco/arx/actions/workflows/release.yml)
[![Node.js >= 20 LTS](https://img.shields.io/badge/node-%3E%3D20%20LTS-339933.svg)](https://nodejs.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

> **360-degree deterministic software quality, security, and production-readiness harness for AI-assisted and human engineering teams.**

Arx eliminates the *"code compiles, product is broken"* failure mode by unifying static analysis, architecture boundaries, tests, Vibe-Code AST security, design/UX, performance, SEO, and operational readiness under a single deterministic scoring engine with **Blocker Hard Gates**, **Bounded Self-Healing**, **Local MCP**, **GitHub PR Quality Gate**, and **Arx Studio Local**.

---

## Quick Start (60 Seconds)

```bash
# 1. Initialize living docs, AI agent adapters, hooks, and CI
npx @arx-hq/cli init --profile saas-web

# 2. Run the tiered quality gate (T1 + T2) and inspect the prioritized repair queue
npx @arx-hq/cli check

# 3. Apply safe, deterministic auto-fixes (formatter, .gitignore .env guard, .env.example sync)
npx @arx-hq/cli fix --safe

# 4. Generate a client-ready printable Production Certificate (SVG radar + SHA-256 integrity)
npx @arx-hq/cli report --format certificate --out arx-certificate.html

# 5. Launch Arx Studio Local zero-jargon Traffic Light cockpit (127.0.0.1)
npx @arx-hq/cli ui
```

Or install globally for the short `arx` binary:

```bash
npm install -g @arx-hq/cli
arx doctor && arx check
```

---

## 60-Second "Vibe-Code Autopsy" Demo

Run Arx against the bundled SaaS demo (`examples/vibe-saas-demo`) — a project that **compiles cleanly** while shipping unauthenticated API routes, unsigned Stripe webhooks, missing SQL RLS, destructive migrations, PII logging, and broken accessibility:

```bash
npx @arx-hq/cli check --cwd examples/vibe-saas-demo
```

```text
🔴 RED (BLOCKED) | PRI: 75.21/100 | profile=saas-web mode=production | 1629ms

Pillars:
  CODE       🟢 GREEN    score= 98/100 weight= 13% (B:0 C:0 H:0 M:0 L:2)
  ARCH       🟢 GREEN    score=100/100 weight= 10% (B:0 C:0 H:0 M:0 L:0)
  TEST       🟢 GREEN    score=100/100 weight= 16% (B:0 C:0 H:0 M:0 L:0)
  SEC        🔴 RED      score=  0/100 weight= 21% (B:2 C:1 H:1 M:0 L:0)
  DESIGN     🟢 GREEN    score= 96/100 weight= 13% (B:0 C:0 H:0 M:1 L:0)
  UX_A11Y    🟢 GREEN    score= 86/100 weight= 10% (B:0 C:0 H:1 M:1 L:0)
  PERF       🟢 GREEN    score=100/100 weight= 10% (B:0 C:0 H:0 M:0 L:0)
  OPS        🟡 YELLOW   score= 76/100 weight=  7% (B:0 C:1 H:0 M:1 L:0)

Repair Queue (11 prioritized finding(s)):
  [BLOCKER]  SEC-04 (src/app/api/billing/route.ts:1)      Unauthenticated API Route "POST"
  [BLOCKER]  SEC-07 (src/app/api/webhooks/stripe/route.ts) Unsigned webhook handler
  [CRITICAL] OPS-06 (supabase/migrations/001_billing.sql)  Destructive SQL migration (DROP TABLE)
  [CRITICAL] SEC-05 (supabase/migrations/001_billing.sql)  Missing Row Level Security (RLS)
  [HIGH]     SEC-10 (src/app/api/billing/route.ts:3)      Sensitive field "password" logged
  [HIGH]     UX-02  (src/components/PricingCard.tsx:4)    Clickable <div> without keyboard support
```

---

## Use with AI Coding Agents (MCP Server)

Connect Arx directly to **Claude Code, Claude Desktop, Cursor, Codex, or Antigravity** via stdio MCP (`arx_run_gate`, `arx_get_memory`, `arx_record_decision`, `arx_scorecard_summary`):

```json
{
  "mcpServers": {
    "arx": {
      "command": "npx",
      "args": ["-y", "@arx-hq/cli", "mcp"]
    }
  }
}
```

---

## Use in GitHub Actions (PR Traffic Light Gate)

Drop Arx into any repository to enforce Blocker Hard Gates and post idempotent Traffic Light PR comments (`<!-- ARX:PR-COMMENT -->`):

```yaml
name: Arx Quality Gate
on: [pull_request]

permissions:
  contents: read
  pull-requests: write

jobs:
  arx:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: 22
      - uses: mehmetkoyunco/arx@v0.4.1
        with:
          profile: saas-web
          mode: production
          comment-pr: "true"
          github-token: ${{ secrets.GITHUB_TOKEN }}
```

---

## Key Engineering Guarantees

- **Noise-Resistant PRI Scoring & Hard Gates:** Capped per-severity penalties ensure 50 minor style warnings never outweigh a single security or build blocker.
- **Bounded Self-Healing (Anti-Loop):** Tracks error fingerprints in `.arx/repair-state.json`, capping repair loops at 3 attempts and stopping immediately if the exact same error repeats consecutively.
- **Zero-Data-Loss File Ownership:** Four-tier SHA-256 manifest protocol (`user-owned`, `managed`, `merged`, `managed-state`) guarantees `arx update` never overwrites `docs/*` or `arx.config.ts`.
- **100% Local-First & Cross-Platform:** Pure Node.js (`>= 20 LTS`), ESM TypeScript, zero Bash dependencies — verified in CI across Ubuntu, macOS, and Windows (Node 20 & 22).

## Deterministic Exit Codes

| Exit Code | Status | Meaning |
| :---: | :--- | :--- |
| `0` | 🟢 **GREEN** | `0 Blocker`, threshold met — safe to merge/ship |
| `1` | 🟡 **YELLOW** | `0 Blocker`, below green threshold or non-blocking warnings |
| `2` | 🔴 **RED** | `>= 1 Blocker` Hard Gate veto or score below red floor |
| `3` | ⚙️ **ERROR** | Configuration or CLI usage error |

## Published `@arx-hq/*` Packages (Sigstore Provenance Verified)

| Package | Description |
| :--- | :--- |
| [`@arx-hq/cli`](https://www.npmjs.com/package/@arx-hq/cli) | Thin `arx` CLI (`init`, `check`, `audit`, `fix`, `report`, `doctor`, `update`, `mcp`, `ui`) |
| [`@arx-hq/contracts`](https://www.npmjs.com/package/@arx-hq/contracts) | Shared Zod schemas, domain contracts, `CollectorPlugin`, `defineArxConfig()` |
| [`@arx-hq/core`](https://www.npmjs.com/package/@arx-hq/core) | Capped-penalty scoring, Hard Gate, repair tracker, SHA-256 upgrader, orchestrator |
| [`@arx-hq/collectors-core`](https://www.npmjs.com/package/@arx-hq/collectors-core) | Wave 1 T1/T2 collectors (`CODE`, `ARCH`, `TEST`, `SEC`-Free, `OPS`) |
| [`@arx-hq/collectors-browser`](https://www.npmjs.com/package/@arx-hq/collectors-browser) | Optional Wave 2 collectors (`DESIGN`, `UX_A11Y`, `PERF`, `SEO`) with Playwright/Axe probe |
| [`@arx-hq/collectors-pro`](https://www.npmjs.com/package/@arx-hq/collectors-pro) | Wave 3 Vibe-Code AST security (`SEC-04/05/07/10`), ops (`OPS-05/06`), `TELEMETRY` |
| [`@arx-hq/adapters`](https://www.npmjs.com/package/@arx-hq/adapters) | Stack/agent detection and idempotent rule/hook/CI generators |
| [`@arx-hq/mcp`](https://www.npmjs.com/package/@arx-hq/mcp) | Zero-bloat JSON-RPC 2.0 local stdio MCP server (`arx_*`) |
| [`@arx-hq/github-action`](https://www.npmjs.com/package/@arx-hq/github-action) | GitHub PR quality gate, Traffic Light PR comment upsert, Verified by Arx badge |
| [`@arx-hq/studio`](https://www.npmjs.com/package/@arx-hq/studio) | Arx Studio Local zero-jargon Traffic Light cockpit (`arx ui`) |

## Development & Releasing

```bash
pnpm install
pnpm verify          # check:docs && typecheck && lint && test && build
pnpm release:check   # tarball inspection, version sync, topological DAG check
```

See [CONTRIBUTING.md](./CONTRIBUTING.md), [docs/RELEASING.md](./docs/RELEASING.md), and [SECURITY.md](./SECURITY.md).

## License

[MIT](./LICENSE)
