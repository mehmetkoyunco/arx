# Arx — Live Project Status

> **Hard Budget:** Strictly <= 50 lines. Last updated: `2026-11-28`.

## Current Phase & Step
- **Phase:** Wave 4 (`v0.4.0-alpha`) — COMPLETE (Phases 0 -> 1A -> 1B -> 1C -> 2A Delivered)
- **Active Step:** All 10 Workspace Packages Verified & Self-Dogfooded
- **Overall Health:** 🟢 GREEN (`PRI: 100/100`, `0 Blocker`, `0 Actionable Findings`)

## Last Verified Quality Gate
- **Date:** `2026-11-28` (Wave 4 / `v0.4.0-alpha`)
- `pnpm check:docs`: PASS (`AGENTS.md` <=200, `docs/STATUS.md` <=50)
- `pnpm typecheck`: PASS (`0` errors across `packages/*` and `apps/*`)
- `pnpm lint`: PASS (`0` errors, `0` warnings)
- `pnpm test`: PASS (`26` test files — Core, MCP, Browser, Pro, GitHub Action, Studio, Wave 1–3 fixtures)
- `pnpm build`: PASS (`10/10` `@arx/*` workspace packages + `arx` CLI)
- Self-Dogfooding (`arx check`): PASS 🟢 GREEN (`PRI 100/100`, `exit 0`)

## Completed Milestones
- [x] Wave 1 (`v0.1.0-alpha`): `@arx/contracts`, `@arx/core`, `@arx/collectors-core`, `@arx/adapters`, `@arx/cli`
- [x] Wave 2 (`v0.2.0-alpha`): `@arx/mcp` (`arx mcp`) + `@arx/collectors-browser` (`DESIGN/UX/PERF/SEO`)
- [x] Wave 3 (`v0.3.0-alpha`): `@arx/collectors-pro` (`SEC-04/05/07/10`, `OPS-05/06`, `TEL`), `@arx/github-action`, Certificate
- [x] Wave 4 (`v0.4.0-alpha`): `apps/studio` (`@arx/studio` / `arx ui`) zero-jargon Traffic Light cockpit

## Next Up (Wave 5 — Out of Scope Until Approved)
- [ ] Arx Cloud hosted sandboxes, multi-tenant auth, Polar.sh live billing webhooks, Tauri packaging

## Active Risks / Blockers
- None.
