# Arx — Live Project Status

> **Hard Budget:** Strictly <= 50 lines. Last updated: `2026-11-28`.

## Current Phase & Step
- **Phase:** Live npm & GitHub OSS Release (`v0.4.0-alpha.1`) — `@arx-hq/*`
- **Active Step:** All 10 `@arx-hq/*` packages live on npm with Sigstore provenance & GitHub Release
- **Overall Health:** 🟢 GREEN (`PRI: 100/100`, `0 Blocker`, `0 Findings`)

## Last Verified Quality Gate
- **Date:** `2026-11-28` (`v0.4.0-alpha.1`)
- `pnpm check:docs`: PASS (`AGENTS.md` 73/200, `docs/STATUS.md` <=50)
- `pnpm typecheck`: PASS (`0` errors)
- `pnpm lint`: PASS (`155` files, `0` errors, `0` warnings)
- `pnpm test`: PASS (`27` files, `68` tests — unit + Wave 1–3 + Studio + release pipeline)
- `pnpm build` & `pnpm release:check`: PASS (`10/10` `@arx-hq/*` packages & tarballs verified)
- Self-Dogfooding (`arx check`): PASS 🟢 GREEN (`PRI 100/100`, `17` collectors, `exit 0`)
- Live Studio QA (`arx ui`): PASS (`0` console errors, `0` overflow, full TR/EN + PDF print)

## Completed Milestones
- [x] Waves 1–4 (`v0.1.0`..`v0.4.0-alpha.1`): 10 `@arx-hq/*` packages, 28 collectors, MCP, GH Action, Certificate, Studio Local
- [x] GitHub Publish & CI: `mehmetkoyunco/arx` live, 6/6 OS×Node CI matrix GREEN, `v0.4.0-alpha.1` Release (`13` assets)
- [x] Live npm Registry (`ADR-010`/`ADR-011`): `10/10` `@arx-hq/*@0.4.0-alpha.1` published with Sigstore provenance

## Next Up
- [ ] Optional: switch `@arx-hq/*` packages from `NPM_TOKEN` to passwordless npm OIDC Trusted Publishing (`NPM_TRUSTED_PUBLISHING=true`)

## Active Risks / Blockers
- Official npm scope migrated to `@arx-hq/*` (`ADR-011`); CLI binary remains `arx`.
