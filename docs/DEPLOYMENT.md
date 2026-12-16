# Deployment (free tiers)

Production runs as one Cloudflare Worker (site, console, API, realtime, cron) on Neon Postgres. Everything below starts on free plans. Limits were checked on 16 December 2026; confirm them on the providers' pricing pages before launch.

| Service            | Used for                    | Free plan, as checked                                                                          |
| ------------------ | --------------------------- | ---------------------------------------------------------------------------------------------- |
| Cloudflare Workers | API, site, console, cron    | 100,000 requests a day, 10 ms CPU per request; static asset requests free and unlimited        |
| Durable Objects    | Live updates                | SQLite-backed objects on the free plan; 100,000 requests and 13,000 GB-s a day                 |
| Hyperdrive         | Postgres connection pooling | Included in the Workers free plan (limited usage)                                              |
| Neon               | Postgres                    | 1 GB storage and 100 CU-hours compute per project a month; scales to zero after 5 minutes idle |
| R2 (optional)      | Dish photograph uploads     | Free allowance; no egress fees                                                                 |
| GitHub Actions     | CI and deploys              | Free minutes for private repositories                                                          |

Not free: SMS (MSG91 or similar, per message, India DLT registration needed), Razorpay (fee per live transaction), a custom domain.

**Where the free plan runs out:** above 100,000 API requests a day, or when a request needs more than 10 ms of CPU. Saving and publishing a large menu validates the whole document and is the heaviest request; if it starts failing with CPU-limit errors, move to Workers Paid (from $5 a month). The move needs no code change.

## 1. Accounts

Cloudflare, Neon, GitHub; Razorpay (test keys immediately, live keys after KYC); MSG91 with an approved DLT OTP template.

## 2. One-time setup

1. Create a Neon project in the region closest to India. Copy the **direct** (not pooled) connection string.
2. Sign in to Cloudflare once: `npx wrangler login`.
3. Run the setup with the owner's name and a 4-digit console PIN (not repeated or sequential digits). Add the Razorpay and MSG91 keys when you have them; you can run it again later to add them.

   ```bash
   export DATABASE_URL="postgres://..."
   export OWNER_NAME="Owner name" OWNER_PIN=4821
   export RAZORPAY_KEY_ID=rzp_live_... RAZORPAY_KEY_SECRET=... RAZORPAY_WEBHOOK_SECRET=...
   export MSG91_AUTH_KEY=... MSG91_TEMPLATE_ID=...
   pnpm cf:setup --media          # --media also creates photo storage; --dry-run prints the steps only
   ```

   It creates the Hyperdrive connection and writes its id into `wrangler.jsonc` (commit that change), creates the R2 bucket, generates `JWT_SECRET`, `PIN_PEPPER` and `APP_KEY` into `apps/api/.prod.vars` (git-ignored; copy them to a password manager), uploads every secret to Cloudflare, applies the database migrations, creates the restaurant and the owner, and runs the production configuration check. Each step skips what is already done.

4. Deploy:

   ```bash
   pnpm release     # configuration check, production build, deploy
   ```

5. Add the custom domain under Workers > imperial-biryani > Settings > Domains. Point an uptime monitor at `https://<domain>/api/health/ready`.

The owner signs in to the console, adds the team (each with their own PIN) and turns on two-step for themselves (scan the key in an authenticator app).

**Staging:** `DATABASE_URL=<staging branch> SEED_DEMO=true pnpm cf:setup --staging`, then `pnpm --filter @ros/web build:live && pnpm --filter @ros/api exec wrangler deploy --env staging`. Staging runs with the mock gateway, console SMS, test codes on screen and its own database branch and Hyperdrive.

## 3. Self-hosting on Node instead (VM or container)

```bash
pnpm install --frozen-lockfile && pnpm --filter @ros/web build:live
pnpm config:check --file /path/to/production.env      # same rules as the server
APP_ENV=production DATABASE_URL=... JWT_SECRET=... (all settings) pnpm --filter @ros/api start
```

Migrations apply on start. Photos are stored in `DATA_DIR/media` (keep it on a persistent volume). Put a TLS-terminating proxy in front and set `TRUST_PROXY=true` there. Seed the restaurant once with `pnpm db:seed` (same `PIN_PEPPER` and `APP_KEY`).

## 4. Razorpay

Dashboard > Webhooks: URL `https://<domain>/api/v1/webhooks/razorpay`, event `payment.captured`, secret = `RAZORPAY_WEBHOOK_SECRET`. Test with test keys first, including a refund from the console.

## 5. GitHub Actions

Repository secrets: `CLOUDFLARE_API_TOKEN` (Workers edit permission), `CLOUDFLARE_ACCOUNT_ID`, `DATABASE_URL` (direct, not pooled, for migrations). Every push runs all checks and the full browser test suite; pushes to `main` then apply migrations and deploy.

## 6. Go-live checklist

| Item                                                                       | Where                                                                                                |
| -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `pnpm config:check --production` passes                                    | Checks settings, secrets and bindings; the API also refuses to start with an unsafe production setup |
| Real prices, hours, delivery PIN codes, phone, address, GSTIN, FSSAI       | Admin console > Settings and Menu, then Publish; legal pages in `apps/web/src/content/legal.js`      |
| Remove `<meta name="robots" content="noindex">` from `apps/web/index.html` | before the launch build                                                                              |
| Owner two-step enrolled; demo PINs never used                              | Console > Staff & access                                                                             |
| A real order end to end on live keys, then a refund                        | Site and console                                                                                     |
| Native-speaker review of Hindi, Bangla and Urdu                            | `apps/web/src/i18n/*.json`                                                                           |
| Neon backups and restore window checked for your plan                      | Neon console                                                                                         |
