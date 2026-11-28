## Summary

- What changed and why?

## Arx Verification Checklist

- [ ] `pnpm verify` (`check:docs`, `typecheck`, `lint`, `test`, `build`) passed with 0 errors
- [ ] `node packages/cli/dist/bin.js check` passed with `0 Blocker` and 🟢 GREEN status
- [ ] `docs/STATUS.md` updated (`<= 50` lines)
- [ ] Significant technical decisions logged in `docs/DECISIONS.md`
- [ ] Zero Bash dependencies (tested/compatible across Windows, macOS, Linux)
