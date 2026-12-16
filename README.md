# RestaurantOS

Ordering, kitchen operations and restaurant management on one API. First restaurant: **Imperial Biryani**, Kishanganj.

| App           | What it is                                                                                                                     | Path                 |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------ | -------------------- |
| Customer site | Menu, cart, checkout with Razorpay, live order tracking, Crown Points, bookings, four languages (English, Hindi, Bangla, Urdu) | `apps/web`           |
| Admin console | Orders board, menu and prices, stock, offers, guests, bookings, reports with GST, draft and publish, staff and audit           | `apps/web`           |
| API           | Hono on Cloudflare Workers (also runs on Node), Postgres through Drizzle, realtime over WebSockets                             | `apps/api`           |
| Contracts     | Zod schemas, pricing and availability rules, roles. Shared by the API and both apps                                            | `packages/contracts` |
| Database      | Drizzle schema, SQL migrations, seed, Postgres and PGlite clients                                                              | `packages/db`        |

## Stack

| Layer      | Choice                                                                                                 |
| ---------- | ------------------------------------------------------------------------------------------------------ |
| Monorepo   | pnpm workspaces, Turborepo                                                                             |
| Language   | TypeScript 5.9 (strict) for API and packages; React 19 JSX for the frontends                           |
| API        | Hono 4 on Cloudflare Workers; same app on Node 22 (`src/node.ts`)                                      |
| Database   | Postgres (Neon in production) through Hyperdrive; Drizzle ORM; PGlite for tests                        |
| Realtime   | One Durable Object per restaurant, WebSocket hibernation                                               |
| Validation | Zod 4, OpenAPI 3.1 generated from the same schemas (`/api/docs`)                                       |
| Auth       | Guests: phone OTP. Staff: PIN plus TOTP two-step. JWT access tokens, rotating httpOnly refresh cookies |
| Payments   | Razorpay Orders and Checkout, signature-verified confirmations and webhooks                            |
| Frontend   | React 19, Vite, lucide-react; build hardened and obfuscated                                            |
| Quality    | oxlint, Prettier, Vitest (API integration tests on a real Postgres engine), Playwright end to end      |
| CI/CD      | GitHub Actions: checks on every push, migrate and deploy from `main`                                   |

## Quick start (no accounts, no Docker)

```bash
corepack enable
pnpm install
pnpm setup:local   # once
pnpm dev           # site http://localhost:5173, console http://localhost:5173/admin.html
```

Demo console PINs: owner 1111 (two-step code shown on screen), manager 2222, kitchen 3333, cashier 4444, content editor 5555. Guest OTP codes are shown on screen in development.

## Everyday commands

| Command             | Does                                                                         |
| ------------------- | ---------------------------------------------------------------------------- |
| `pnpm dev`          | API, demo database, site and console with hot reload                         |
| `pnpm start`        | Production build served by the API on `http://localhost:8787`                |
| `pnpm demo`         | Offline demo (browser storage, no API)                                       |
| `pnpm check`        | Typecheck, lint, test and format check, all packages                         |
| `pnpm config:check` | Validate settings (`--production` for Cloudflare, `--file` for self-hosting) |
| `pnpm db:generate`  | New SQL migration from schema changes                                        |
| `pnpm cf:setup`     | One-time Cloudflare and database setup (see `docs/DEPLOYMENT.md`)            |
| `pnpm release`      | Check, build and deploy to Cloudflare                                        |

## Documentation

- `docs/ARCHITECTURE.md`: how the pieces fit, data model, request flows
- `docs/DEPLOYMENT.md`: free-tier production setup on Cloudflare and Neon, step by step
- `docs/SECURITY.md`: threat model and controls
- `docs/CONFIGURATION.md`: every setting, where it lives and its production rule
- `docs/DEVELOPMENT.md`: local setup, tests, conventions
- `docs/OPERATIONS.md`: runbook for the restaurant team and support
- `docs/openapi.json`: API description (also served at `/api/docs`)
