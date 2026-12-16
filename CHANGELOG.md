# Changelog

## 1.1.0 (16 Dec 2026)

Simpler configuration and a production-readiness pass.

Setup and configuration:

- One validated configuration (`apps/api/src/env.ts`) for every runtime. Every problem is listed at once, and unsafe production setups are refused: mock payments, console SMS, test codes, short or placeholder secrets, missing gateway or SMS keys, Razorpay test keys, plain-http allowed origins.
- `pnpm setup:local` then `pnpm dev` runs everything locally; `pnpm start` serves the production build; `pnpm demo` runs the offline demo. Development works with no settings at all.
- `pnpm config:check` validates local, self-hosted (`--file`) and Cloudflare (`--production`) setups before anything is deployed.
- `pnpm cf:setup` does the one-time Cloudflare and database setup (Hyperdrive, photo bucket, secrets, migrations, owner) for production or `--staging`; `pnpm release` checks, builds and deploys.
- `docs/CONFIGURATION.md` describes every setting.

Fixes and hardening:

- Cloudflare: SMS no longer falls back silently to console logging when MSG91 keys are missing (guests would never have received codes).
- Cloudflare staging was missing its realtime and database bindings; both are now declared.
- Cloudflare: routes are built once per isolate instead of on every request (less CPU per request).
- Node server: uploaded photos are stored on disk (they were lost on restart); site security headers (CSP and others) are applied as on Cloudflare; migrations apply on start; graceful shutdown; client address taken from the connection, so rate limits cannot be dodged with forged headers.
- Rate limits on coupon checks, ratings and support tickets (orders, sign-in and bookings were already limited); request size limits (64 KB, 1 MB for menu drafts, 3 MB for photos).
- Photo uploads are checked by their content, not the declared type.
- `GET /api/health/ready` checks the database, the restaurant and the published menu. API docs are off in production unless `API_DOCS=true`.
- Owner PIN at seeding must not be repeated or sequential digits.
- CI runs the full browser suite on every push and the production configuration check before deploying.

## 1.0.1 (16 Dec 2026)

Verified end to end: `e2e/full_e2e.py` runs 73 checks across the customer site and all 11 console modules against the live API, on both the debug and the production build.

Fixes found by the full run:

- A dish with a translation for only some languages was rejected when saved (translation records are now partial).
- The search-listing page title set in the console was overwritten by the default title on load.
- Publishing or rolling back a menu that removed a dish crashed the open site when that dish was in the cart or favourites; both are now pruned when the catalogue changes.
- Past orders, invoices, tracking and the assistant no longer fail when an ordered dish has since been removed.

## 1.0.0

First production release: API (Hono on Cloudflare Workers, Neon Postgres, Drizzle), customer site and admin console with live mode.
