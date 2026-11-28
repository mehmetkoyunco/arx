# Arx — Live Project Status

> **Hard Budget:** Strictly <= 50 lines. Last updated: `2026-11-28`.

## Current Phase & Step
- **Phase:** Wave 1 (`v0.1.0-alpha`) — COMPLETE
- **Active Step:** All Steps 0–7 Completed & Self-Dogfooding Verified
- **Overall Health:** 🟢 GREEN (`PRI: 100/100`, `0 Blocker`, `0 Findings`)

## Last Verified Quality Gate
- **Date:** `2026-11-28` (Step 7 / Wave 1 DoD)
- `pnpm check:docs`: PASS (`AGENTS.md` 78/200, `docs/STATUS.md` <=50)
- `pnpm typecheck`: PASS (`0` errors)
- `pnpm lint`: PASS (`87` files, `0` errors, `0` warnings)
- `pnpm test`: PASS (`17` files, `44` tests — unit + fixture integration)
- `pnpm build`: PASS (`5/5` `@arx/*` packages + `arx` CLI binary)
- Self-Dogfooding (`arx check`): PASS 🟢 GREEN (`PRI 100/100`, `13/13` collectors, `exit 0`)

## Completed (Wave 1)
- [x] Step 0–1: Constitution/memory docs, monorepo, 5 `@arx/*` packages, 3-OS CI
- [x] Step 2–3: `@arx/contracts` Zod schemas & `@arx/core` scoring/Hard Gate/repair/upgrader
- [x] Step 4–6: `@arx/collectors-core` (13 collectors), `@arx/adapters`, `@arx/cli`
- [x] Step 7: `clean-ts-app` / `broken-vibe-app` fixtures, `update` test, Self-Dogfooding GREEN

## Next Up (Wave 2 — Out of Scope Until Approved)
- [ ] `@arx/collectors-browser` (Playwright/Axe/Lighthouse), `@arx/mcp`, OSS npm release

## Active Risks / Blockers
- None.
