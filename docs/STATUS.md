# Arx — Live Project Status

> **Hard Budget:** Strictly <= 50 lines. Last updated: `2026-11-28`.

## Current Phase & Step
- **Phase:** Live OSS Release (`v0.4.0-alpha.0`) on `github.com/MehmetKoyun0/arx`
- **Active Step:** All Waves 1–4 Published; 6/6 Cross-Platform CI Matrix Passing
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
- [x] GitHub Publish & CI: `MehmetKoyun0/arx` live, 6/6 OS×Node CI matrix GREEN, `v0.4.0-alpha.0` Release published
- [x] npm Release Pipeline (`ADR-010`): metadata/README/LICENSE, tarball preflight, topological idempotent publish & provenance

## Next Up
- [ ] Claim `@arx` npm org, add `NPM_TOKEN` (or OIDC) to GitHub Secrets, and cut `v0.4.0-alpha.1` live npm release

## Active Risks / Blockers
- Unscoped `arx` is taken on npm (`ADR-009`); publish under `@arx/*` (or `@arx-hq/*`).
