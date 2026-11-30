# Arx — Live Project Status

> **Hard Budget:** Strictly <= 50 lines. Last updated: `2026-11-30`.

## Current Phase & Step
- **Phase:** Live Stable OSS Release (`v0.4.2`) — `@arx-hq/*` on npm (`latest`) & GitHub
- **Active Step:** Evidence-calibrated finding precision (`ADR-014`: P1 `SEC-01`/`UX-02`, P2 `CODE-04`/`OPS-02`, P3 `CODE-05`/`ARCH-03`)
- **Overall Health:** 🟢 GREEN (`PRI: 100/100`, `0 Blocker`, `0 Findings`)

## Last Verified Quality Gate
- **Date:** `2026-11-30` (`v0.4.2`)
- `pnpm check:docs`: PASS (`AGENTS.md` 73/200, `docs/STATUS.md` <=50)
- `pnpm typecheck`: PASS (`0` errors)
- `pnpm lint`: PASS (`0` errors, `0` warnings)
- `pnpm test`: PASS (`30` files, `77` tests — incl. all Bağlam 1.0.6 P1–P3 acceptance tests)
- `pnpm build` & `pnpm release:check`: PASS (`10/10` `@arx-hq/*` packages, tarballs & `action.yml` pins verified)
- Self-Dogfooding (`arx check`): PASS 🟢 GREEN (`PRI 100/100`, `17` collectors, `exit 0`)
- Live Studio QA (`arx ui`): PASS (`0` console errors, `0` overflow, full TR/EN + PDF print)

## Completed Milestones
- [x] Waves 1–4 (`v0.1.0`..`v0.4.2`): 10 `@arx-hq/*` packages, 28 collectors, MCP, Composite GH Action, Certificate, Studio Local
- [x] OSS Launch Kit: 6/6 Node 24 CI matrix + self-dogfooding, Dependabot, Issue forms, flagship `README.md`
- [x] Field Precision (`ADR-013`/`ADR-014`): Unified `.gitignore`/worktree filter + P1–P3 evidence-calibrated findings

## Next Up
- [ ] Optional: migrate `@arx-hq/*` packages from `NPM_TOKEN` to passwordless npm OIDC Trusted Publishing (`NPM_TRUSTED_PUBLISHING=true`)

## Active Risks / Blockers
- Official npm scope migrated to `@arx-hq/*` (`ADR-011`); CLI binary remains `arx`.
