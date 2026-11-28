# Arx — Live Project Status

> **Hard Budget:** Strictly <= 50 lines. Last updated: `2026-11-28`.

## Current Phase & Step
- **Phase:** Wave 3 (`v0.3.0-alpha`) — Verifying Pro Collectors, GitHub Action & Certificate
- **Active Step:** Running Wave 3 quality gate & Self-Dogfooding -> Next: Wave 4 (`apps/studio`)
- **Overall Health:** 🟢 GREEN

## Last Verified Quality Gate
- **Date:** `2026-11-28` (Wave 3)
- `pnpm check:docs`: PASS (`AGENTS.md` <=200, `docs/STATUS.md` <=50)
- `pnpm typecheck` / `lint` / `test` / `build`: Running Wave 3 verification across 9 packages
- Self-Dogfooding (`arx check`): Verifying 100/100 GREEN with Core + Browser + Pro + Telemetry

## Completed
- [x] Wave 1 (`v0.1.0-alpha`): Contracts, core, 13 core collectors, adapters, CLI, fixtures
- [x] Wave 2 (`v0.2.0-alpha`): `@arx/mcp` (`arx mcp`) + `@arx/collectors-browser` (`DESIGN/UX/PERF/SEO`)
- [x] Wave 3 (`v0.3.0-alpha`): `@arx/collectors-pro` (`SEC-04/05/07/10`, `OPS-05/06`, `TEL-01..02`), `@arx/github-action`, Agency SVG/PDF Certificate (`arx report --format certificate`)

## Next Up
- [ ] Wave 4 (`v0.4.0-alpha`): `apps/studio` Arx Studio Local (`arx ui`)

## Active Risks / Blockers
- None.
