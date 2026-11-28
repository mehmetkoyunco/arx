# Arx — Live Project Status

> **Hard Budget:** Strictly <= 50 lines. Last updated: `2026-11-28`.

## Current Phase & Step
- **Phase:** Release Ready (`v0.4.0-alpha.0`) — Tagged & Live-Verified
- **Active Step:** All Waves 1–4, OSS Release Kit, Demo & Live Studio QA Complete
- **Overall Health:** 🟢 GREEN (`PRI: 100/100`, `0 Blocker`, `0 Findings`)

## Last Verified Quality Gate
- **Date:** `2026-11-28` (`v0.4.0-alpha.0`)
- `pnpm check:docs`: PASS (`AGENTS.md` 73/200, `docs/STATUS.md` <=50)
- `pnpm typecheck`: PASS (`0` errors)
- `pnpm lint`: PASS (`147` files, `0` errors, `0` warnings)
- `pnpm test`: PASS (`26` files, `64` tests — unit + Wave 1–3 + Studio API)
- `pnpm build` & `pnpm pack`: PASS (`10/10` packages built & tarball-verified)
- Self-Dogfooding (`arx check`): PASS 🟢 GREEN (`PRI 100/100`, `17` collectors, `exit 0`)
- Live Studio QA (`arx ui`): PASS (`0` console errors, `0` overflow, full TR/EN + PDF print)

## Completed Milestones
- [x] Waves 1–4 (`v0.1.0`..`v0.4.0-alpha.0`): 10 packages, 28 collectors, MCP, GH Action, Certificate, Studio Local
- [x] OSS Release Kit: `LICENSE`, `README`, `CHANGELOG`, `CONTRIBUTING`, `SECURITY`, `release.yml`, `examples/vibe-saas-demo`

## Next Up
- [ ] Push `main` & tag `v0.4.0-alpha.0` to GitHub remote + publish npm release

## Active Risks / Blockers
- Unscoped `arx` is taken on npm (`ADR-009`); publish under `@arx/*` (or `@arx-hq/*`).
