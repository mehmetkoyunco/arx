# 60-Second "Vibe-Code Autopsy" Demo (`vibe-saas-demo`)

This example simulates a typical AI-generated SaaS app that **compiles cleanly** yet ships **critical security, database, design, UX, and operational defects**.

## Run the 60-Second Demo from Repo Root

```bash
# 1. Run Arx 360 Quality & Security Gate -> RED (BLOCKED, exit 2)
node packages/cli/dist/bin.js check --cwd examples/vibe-saas-demo

# 2. Apply deterministic safe auto-fixes (.env.example sync)
node packages/cli/dist/bin.js fix --safe --cwd examples/vibe-saas-demo

# 3. Generate a client-ready printable Production Certificate (SVG radar + SHA-256)
node packages/cli/dist/bin.js report --format certificate --out out/certificate.html --cwd examples/vibe-saas-demo

# 4. Launch Arx Studio Local zero-jargon Traffic Light Cockpit
node packages/cli/dist/bin.js ui --cwd examples/vibe-saas-demo
```

## Intentional Defects Embedded
- `SEC-04` (Blocker): Unauthenticated `POST` handler in `src/app/api/billing/route.ts`
- `SEC-05` (Critical): SQL table `subscriptions` missing Row Level Security in `supabase/migrations/001_billing.sql`
- `SEC-07` (Blocker): Unsigned Stripe webhook in `src/app/api/webhooks/stripe/route.ts`
- `SEC-10` (High): Logging user `password` in `src/app/api/billing/route.ts`
- `OPS-02` (Medium): Undocumented `process.env.STRIPE_SECRET_KEY` in `src/lib/env.ts`
- `OPS-06` (Critical): Destructive `DROP TABLE` migration in `supabase/migrations/001_billing.sql`
- `DES-01` (Medium): Hardcoded Tailwind hex/px in `src/components/PricingCard.tsx`
- `UX-02` / `UX-06`: Clickable `<div>` without keyboard support & async fetch missing loading/error states
