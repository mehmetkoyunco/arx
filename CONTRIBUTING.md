# Contributing to Arx

Thank you for contributing to **Arx**! Because Arx is a deterministic engineering quality harness, our repository enforces the exact discipline we ship to users.

## Local Setup

Requirements: **Node.js `>= 20 LTS`** and **`pnpm` `>= 9`**.

```bash
pnpm install
pnpm verify
```

## Mandatory Quality Gate

Every pull request must pass all checks with zero errors and zero warnings:

```bash
pnpm verify
node packages/cli/dist/bin.js check
```

Specifically:
1. `pnpm check:docs` — `AGENTS.md <= 200` lines and `docs/STATUS.md <= 50` lines.
2. `pnpm typecheck` — strict TypeScript (`strict: true`, `noUncheckedIndexedAccess: true`).
3. `pnpm lint` — Biome formatting and lint (`0` errors, `0` warnings).
4. `pnpm test` — 100% passing unit and integration tests on Windows, macOS, and Linux.
5. `pnpm build` — clean ESM + `.d.ts` bundles for every workspace package.

## Engineering Rules

- **Zero Slop:** No explicit `any`, no empty `catch {}`, no `// TODO`, no files over 400 lines.
- **Zero Bash Dependencies:** Use pure Node.js APIs (`node:fs/promises`, `node:path`, `node:crypto`, `execa`) so everything runs natively on Windows, macOS, and Linux.
- **Module Boundaries:** Respect package layering in [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md). Never introduce circular imports.
- **ADRs:** Log significant architectural choices in [docs/DECISIONS.md](./docs/DECISIONS.md).
