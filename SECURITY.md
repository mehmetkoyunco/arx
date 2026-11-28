# Security Policy

## Local-First Security Principles

- **Zero Telemetry / Zero Code Exfiltration:** Arx CLI, collectors, MCP server, and Arx Studio Local (`arx ui`) run 100% locally. Source code is never sent to external servers.
- **No Arbitrary Config Evaluation:** Static `arx.config.ts` literals are parsed via a pure zero-eval tokenizer.
- **Loopback Isolation:** `arx ui` binds strictly to `127.0.0.1` with defensive security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: no-referrer`).

## Supported Versions

| Version | Supported |
| :--- | :---: |
| `0.4.x-alpha` | Yes |
| `< 0.4.0` | Upgrade recommended |

## Reporting a Vulnerability

Please do **not** open public GitHub issues for security vulnerabilities.

Instead, report privately via GitHub Security Advisories for this repository with:
- Affected package (`@arx-hq/*`) and version
- Minimal reproduction steps or fixture
- Impact assessment

We aim to acknowledge reports within 48 hours and publish patched releases promptly.
