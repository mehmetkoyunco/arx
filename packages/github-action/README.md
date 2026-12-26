# @arx-hq/github-action

> Part of the [Arx](https://github.com/mehmetkoyunco/arx) 360-degree deterministic software quality, security, and production-readiness harness.

GitHub Actions PR quality gate (`action.yml`) with idempotent Traffic Light PR comment upsert (`<!-- ARX:PR-COMMENT -->`), `GITHUB_OUTPUT`, step summary, and Verified by Arx badge.

## GitHub Workflow Usage

```yaml
- uses: mehmetkoyunco/arx@v0.4.4
  with:
    profile: saas-web
    mode: production
    comment-pr: "true"
    github-token: ${{ secrets.GITHUB_TOKEN }}
```

## Programmatic Usage

```ts
import { runGithubAction, runGithubActionFromEnv } from "@arx-hq/github-action";
```

Run these entry points in a dedicated Action process. They remove the ambient
GitHub comment token variables before loading project configuration or running
collectors; only the PR comment request receives the captured token.

## License

MIT © Arx Contributors
