# Arx — Live Project Status

> **Hard Budget:** Strictly <= 50 lines. Last updated: `2026-11-28`.

## Current Phase & Step
- **Phase:** Wave 2 (`v0.2.0-alpha`) — COMPLETE
- **Active Step:** `@arx/mcp` + `@arx/collectors-browser` Verified & Self-Dogfooded
- **Overall Health:** 🟢 GREEN (`PRI: 100/100`, `0 Blocker`, `0 Findings`)

## Last Verified Quality Gate
- **Date:** `2026-11-28` (Wave 2 Completion)
- `pnpm check:docs`: PASS (`AGENTS.md` 71/200, `docs/STATUS.md` <=50)
- `pnpm typecheck`: PASS (`0` errors)
- `pnpm lint`: PASS (`114` files, `0` errors, `0` warnings)
- `pnpm test`: PASS (`22` files, `55` tests — core, MCP, browser, Wave 1 & Wave 2 fixtures)
- `pnpm build`: PASS (`7/7` `@arx/*` packages + `arx` CLI + `arx mcp`)
- Self-Dogfooding (`arx check`): PASS 🟢 GREEN (`PRI 100/100`, `14/14` collectors, `exit 0`)

## Completed
- [x] Wave 1 (`v0.1.0-alpha`): Contracts, core, 13 core collectors, adapters, CLI (`init/check/audit/fix/report/doctor/update`), MIT/README, fixtures, Self-Dogfooding
- [x] Wave 2 (`v0.2.0-alpha`): `@arx/mcp` (`arx mcp` stdio server) + `@arx/collectors-browser` (`DESIGN`, `UX_A11Y`, `PERF`, `SEO`, Playwright/Axe probe) + web integration tests

## Next Up (Wave 3 — Out of Scope Until Approved)
- [ ] `@arx/collectors-pro` (Auth/RLS/Webhook AST, PII log scanner), `@arx/github-action`, PDF certificate, Polar.sh

## Active Risks / Blockers
- None.
