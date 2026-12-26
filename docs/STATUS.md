# Arx — Live Project Status

> **Hard Budget:** Strictly <= 50 lines. Last updated: `2026-12-25`.

## Current Phase & Step
- **Phase:** Live Stable OSS Release (`v0.4.4`) — `@arx-hq/*` on npm (`latest`) & GitHub
- **Active Step:** Real-world collector accuracy (`ADR-024`)
- **Overall Health:** 🟢 GREEN (`PRI: 100/100`, `0 Blocker`, `0 actionable findings`)

## Last Verified Quality Gate
- **Date:** `2026-12-25` (real-world collector accuracy on `v0.4.4`)
- `pnpm check:docs`: PASS (`AGENTS.md` 73/200, `docs/STATUS.md` <=50)
- `pnpm typecheck`: PASS (`0` errors)
- `pnpm lint`: PASS (`0` errors, `0` warnings)
- `pnpm test`: PASS (`39` files, `152` tests — incl. command prerequisites and field accuracy)
- `pnpm build`: PASS (`10/10` `@arx-hq/*` packages)
- Dependency remediation baseline: `pnpm release:check` passed (tarballs & `action.yml` pins verified).
- Dependency remediation baseline (pnpm `12.30.1`, cross-spawn `7.1.2`): `pnpm audit --json` passed with `0` advisories.
- Dependency remediation baseline (T2 self-check): PASS 🟢 GREEN (`PRI 100/100`, `17` collectors, no `SEC-03`, `exit 0`).

## Completed Milestones
- [x] Real-world collector accuracy: command prerequisites, non-production severity, CommonJS/runtime graph edges, Python and case-insensitive doctor detection (`ADR-024`).
- [x] Waves 1–4 (`v0.1.0`..`v0.4.3`): 10 `@arx-hq/*` packages, 28 collectors, MCP, Composite GH Action, Certificate, Studio Local
- [x] OSS Launch Kit: 6/6 Node 24 CI matrix + self-dogfooding, Dependabot, Issue forms, flagship `README.md`
- [x] Field Precision (`ADR-013`/`ADR-014`): Unified `.gitignore`/worktree filter + P1–P3 evidence-calibrated findings

## Next Up
- [ ] Optional: migrate `@arx-hq/*` packages from `NPM_TOKEN` to passwordless npm OIDC Trusted Publishing (`NPM_TRUSTED_PUBLISHING=true`)

## Active Risks / Blockers
- Official npm scope migrated to `@arx-hq/*` (`ADR-011`); CLI binary remains `arx`.
