# Development

## Prerequisites

Node 22 and pnpm (`corepack enable`). No Docker or cloud account needed.

## Run locally

```bash
pnpm install
pnpm setup:local   # once: creates apps/api/.dev.vars with fresh development secrets
pnpm dev           # API + demo database + site and console with hot reload
```

| Command                              | What runs                                                                                                   | Open                                                           |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `pnpm dev`                           | API on 8787 with an embedded database (seeded demo restaurant), Vite on 5173 proxying `/api`                | `http://localhost:5173` and `http://localhost:5173/admin.html` |
| `pnpm start`                         | Production build of site and console, served by the API on one port                                         | `http://localhost:8787` and `http://localhost:8787/admin.html` |
| `pnpm demo`                          | Offline demo: browser storage only, no API                                                                  | `http://localhost:5173`                                        |
| `pnpm --filter @ros/api dev:workers` | The real Workers runtime (`wrangler dev`) against `DATABASE_URL` in `.dev.vars` (a Neon development branch) | `http://localhost:8787`                                        |

Demo console PINs: owner 1111 (two-step code shown on screen), manager 2222, kitchen 3333, cashier 4444, content editor 5555. Guest OTP codes are shown on screen in development.

The embedded database lives in `apps/api/.data`. Delete that folder for a fresh demo. It is tied to the secrets in `.dev.vars`; new secrets start a new demo database automatically.

`pnpm config:check` shows what the API will run with and flags problems. Every setting is described in `docs/CONFIGURATION.md`.

## Tests

| Suite        | Command                                     | What                                                                                                                                                                                                        |
| ------------ | ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit and API | `pnpm test`                                 | Contracts (pricing, coupons, schemas), database (migrations, seed, crypto), 27 API integration tests on a real Postgres engine (PGlite), including configuration rules, rate and size limits, upload checks |
| Everything   | `pnpm check`                                | Typecheck, lint, tests and formatting for all packages                                                                                                                                                      |
| End to end   | `pnpm start`, then `python e2e/full_e2e.py` | 73 browser checks across the customer site and all 11 console modules; see `e2e/README.md`                                                                                                                  |

## Conventions

- Business rules live in `packages/contracts`; the API and the browser both import them.
- Request and document shapes are Zod schemas in `packages/contracts`; the OpenAPI file is generated from them (`pnpm --filter @ros/api openapi`).
- A schema change is `pnpm db:generate`, review the SQL in `packages/db/migrations`, commit both.
- New admin routes declare their permission with `requireStaff('<area>')` or `need(c, '<action>')`.
- Every state change in the console publishes a realtime event and writes an audit entry.
- Money is whole rupees; times are UTC instants; "today" is computed in the restaurant's time zone.
- New settings go through `loadConfig` in `apps/api/src/env.ts` (with a rule for production) and a row in `docs/CONFIGURATION.md`.
