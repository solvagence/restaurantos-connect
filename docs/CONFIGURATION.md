# Configuration

Every setting in one place. The API validates all of them when it starts and lists every problem at once; `pnpm config:check` runs the same check without starting anything.

## Where settings live

| Runtime                          | Plain settings                                 | Secrets                                             | Set up with                       |
| -------------------------------- | ---------------------------------------------- | --------------------------------------------------- | --------------------------------- |
| Local development                | `apps/api/.dev.vars` (git-ignored)             | same file, development values only                  | `pnpm setup:local`                |
| Cloudflare production            | `apps/api/wrangler.jsonc` → `vars`             | Cloudflare secrets (`wrangler secret`)              | `pnpm cf:setup`                   |
| Cloudflare staging               | `apps/api/wrangler.jsonc` → `env.staging.vars` | Cloudflare secrets for `--env staging`              | `pnpm cf:setup --staging`         |
| Node self-hosting (VM/container) | environment variables                          | environment variables from your host's secret store | `pnpm config:check --file <file>` |

`pnpm cf:setup` writes the generated secrets to `apps/api/.prod.vars` (or `.staging.vars`), git-ignored and readable only by you. Copy them into a password manager: `PIN_PEPPER` and `APP_KEY` must stay the same for the life of the database.

## API settings

| Variable                  | Required                 | Default                                    | Purpose                                                                                              |
| ------------------------- | ------------------------ | ------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| `APP_ENV`                 | no                       | `development`                              | `development`, `staging` or `production`. Production applies every strict rule below                 |
| `JWT_SECRET`              | staging, production      | built-in value in development only         | Signs 15-minute access tokens. 32+ characters in production. Safe to rotate                          |
| `PIN_PEPPER`              | staging, production      | built-in value in development only         | Keys staff PIN and OTP hashes. 32+ characters in production. **Never change** after go-live          |
| `APP_KEY`                 | staging, production      | built-in value in development only         | Encrypts two-step secrets at rest. 32+ characters in production. **Never change** after go-live      |
| `RESTAURANT_ID`           | no                       | `r_imperial`                               | The restaurant this deployment serves                                                                |
| `PAYMENTS`                | no                       | `razorpay` in production, `mock` otherwise | `mock` is refused in production                                                                      |
| `RAZORPAY_KEY_ID`         | when `PAYMENTS=razorpay` |                                            | Secret. Test keys (`rzp_test_`) are refused in production                                            |
| `RAZORPAY_KEY_SECRET`     | when `PAYMENTS=razorpay` |                                            | Secret                                                                                               |
| `RAZORPAY_WEBHOOK_SECRET` | when `PAYMENTS=razorpay` |                                            | Secret; the same value as on the Razorpay webhook                                                    |
| `SMS`                     | no                       | `msg91` in production, `console` otherwise | `console` only logs, so it is refused in production (guests would never get codes)                   |
| `MSG91_AUTH_KEY`          | when `SMS=msg91`         |                                            | Secret                                                                                               |
| `MSG91_TEMPLATE_ID`       | when `SMS=msg91`         |                                            | DLT-approved OTP template                                                                            |
| `AUTH_DEV_CODES`          | no                       | off                                        | `true` shows OTP and two-step codes on screen. Refused in production                                 |
| `ALLOWED_ORIGINS`         | no                       | none                                       | Comma-separated origins allowed to call the API from another site. Same-origin deployments need none |
| `API_DOCS`                | no                       | on, except in production                   | Serves `/api/docs` and `/api/openapi.json`                                                           |
| `DB_MAX_CONNECTIONS`      | no                       | `5`                                        | Connections per Worker request or Node process (Node uses at least 10)                               |
| `PUBLIC_BASE_URL`         | no                       |                                            | Public address, used in links the API generates                                                      |

## Node runtime only

| Variable           | Default                | Purpose                                                                                              |
| ------------------ | ---------------------- | ---------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`     | embedded demo database | Postgres connection string. Required in production; without it development uses an embedded database |
| `MIGRATE_ON_START` | `true`                 | Applies pending migrations to `DATABASE_URL` on start                                                |
| `PORT`             | `8787`                 | HTTP port                                                                                            |
| `DATA_DIR`         | `apps/api/.data`       | Embedded database and uploaded photos                                                                |
| `MEDIA_DIR`        | `DATA_DIR/media`       | Where uploaded dish photos are stored                                                                |
| `WEB_DIST`         | `apps/web/dist`        | Built site and console to serve                                                                      |
| `TRUST_PROXY`      | `false`                | `true` only behind a proxy you control: the client address is then read from `X-Forwarded-For`       |

## Cloudflare bindings (`wrangler.jsonc`)

| Binding      | What                                 | Filled in by                  |
| ------------ | ------------------------------------ | ----------------------------- |
| `HYPERDRIVE` | Pooled connection to Neon            | `pnpm cf:setup` writes the id |
| `REALTIME`   | Durable Object for live updates      | already configured            |
| `MEDIA`      | R2 bucket for dish photos (optional) | `pnpm cf:setup --media`       |
| `ASSETS`     | The built site and console           | `pnpm release` builds them    |

## Frontend build

| File                 | Setting            | Meaning                                                        |
| -------------------- | ------------------ | -------------------------------------------------------------- |
| `apps/web/.env.live` | `VITE_BACKEND=api` | `build:live` and `pnpm dev` talk to the API                    |
| (none)               |                    | `pnpm --filter @ros/web build` makes the offline demo (no API) |

The site and console call the API on the same origin, so there is no API address to configure.

## Health checks

| Endpoint                | Answers                                                                                    |
| ----------------------- | ------------------------------------------------------------------------------------------ |
| `GET /api/health`       | The service is running (for uptime monitors)                                               |
| `GET /api/health/ready` | 200 when the database answers and the restaurant and a published menu exist; 503 otherwise |
