# @arx-hq/cli (`arx`)

> **360-degree deterministic software quality, security, and production-readiness harness for AI-assisted and human engineering teams.**

`@arx-hq/cli` ships the cross-platform `arx` command-line harness (`Node.js >= 20 LTS`, zero Bash dependencies) combining static analysis, architecture boundaries, tests, Vibe-Code AST security, Design/UX/Perf/SEO auditing, MCP stdio tooling, and the Arx Studio Local Traffic Light cockpit.

## Quick Start

```bash
# Run directly with npx (no global install required)
npx @arx-hq/cli init --profile saas-web
npx @arx-hq/cli check

# Or install globally for the `arx` binary
npm install -g @arx-hq/cli
arx init --profile saas-web
arx check
```

## Core Commands

| Command | Description |
| :--- | :--- |
| `arx init` | Detect stack and install living docs, agent rules (`AGENTS.md`, Claude, Cursor, Codex), hooks, and CI |
| `arx check` | Run tiered quality gate (`T1 + T2`) with Blocker Hard Gate veto and prioritized repair queue |
| `arx audit` | Run deep audit across all enabled pillars (`DESIGN`, `UX_A11Y`, `PERF`, `SEO`, `SEC`, `OPS`, `TELEMETRY`) |
| `arx fix --safe` | Apply deterministic safe fixes (formatter, `.gitignore` `.env` guard, `.env.example` sync) |
| `arx report --format certificate` | Generate Markdown, JSON, HTML, or printable A4 Production Quality & Security Certificate |
| `arx doctor` | Diagnose Node/pnpm environment, docs line budgets, hooks, and manifest integrity |
| `arx update` | SHA-256 hash-protected rule update (never overwrites user-owned `docs/*` or `arx.config.ts`) |
| `arx mcp` | Launch local stdio MCP server (`arx_run_gate`, `arx_get_memory`, `arx_record_decision`, `arx_scorecard_summary`) |
| `arx ui` | Launch Arx Studio Local zero-jargon Traffic Light cockpit (`127.0.0.1`) |

## Deterministic Exit Codes

| Exit Code | Status | Meaning |
| :---: | :--- | :--- |
| `0` | 🟢 **GREEN** | `0 Blocker`, threshold met — safe to merge/ship |
| `1` | 🟡 **YELLOW** | `0 Blocker`, below green threshold or non-blocking warnings |
| `2` | 🔴 **RED** | `>= 1 Blocker` Hard Gate veto or score below red floor |
| `3` | ⚙️ **ERROR** | Configuration or CLI usage error |

## Links

- GitHub Repository: https://github.com/mehmetkoyunco/arx
- Releases: https://github.com/mehmetkoyunco/arx/releases
- Security Policy: https://github.com/mehmetkoyunco/arx/blob/main/SECURITY.md

## License

MIT © Arx Contributors
