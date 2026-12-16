# Architecture

## Overview

```
 Guest browser                     Staff browser
  index.html (customer site)        admin.html (console)
        |  HTTPS + WebSocket              |
        v                                 v
 +--------------------------------------------------------------+
 | Cloudflare Worker "imperial-biryani"                          |
 |  /            static site and console (Workers static assets) |
 |  /api/*       Hono app: modules below                         |
 |  /media/*     dish photographs from R2 (optional)             |
 |  cron 15 min  housekeeping                                    |
 +--------------------------------------------------------------+
        |                     |                       |
   Hyperdrive            Durable Object           Razorpay, MSG91
   (pooled TCP)          RealtimeHub (1 per       (outbound HTTPS)
        |                restaurant)
        v
   Neon Postgres
```

The site, console and API share one origin, so refresh cookies are first-party and no CORS is needed. `ALLOWED_ORIGINS` exists for split deployments.

## Packages

| Package          | Responsibility                                                                                                                               |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `@ros/contracts` | Zod schemas for every request and document; `engine.ts` pricing, coupons, stock, opening hours, time zones; `rules.ts` roles and permissions |
| `@ros/db`        | Drizzle schema, migrations, seed, Web Crypto helpers (HMAC, AES-GCM, TOTP), clients for postgres.js and PGlite                               |
| `@ros/api`       | HTTP app (`app.ts`), modules, middleware, providers (payments, SMS, media), realtime, cron, runtime entries for Workers and Node             |
| `@ros/web`       | Customer site and admin console. `src/lib/live/*` and `src/admin/live.js` connect them to the API when built with `VITE_BACKEND=api`         |

The browser imports `@ros/contracts/engine` and `@ros/contracts/rules` (no Zod), so the totals a guest sees and the permissions the console shows are computed by the same code the API enforces.

## API modules

| Module         | Routes                                                       | Notes                                                                                                                                                                                                                               |
| -------------- | ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `catalog`      | `GET /catalog`, `/admin/catalog/*`                           | Published content is a versioned JSON document validated by `Catalog`. Draft saves use optimistic concurrency (ETag). Publish creates version N and switches `restaurants.live_version`; rollback republishes an old version as N+1 |
| `availability` | `GET /availability`, `/admin/operations/*`                   | Pause switch, kitchen control, sold-out switches, daily stock per dish in the restaurant's time zone                                                                                                                                |
| `orders`       | `/orders`, `/admin/orders/*`, `/webhooks/razorpay`           | Server pricing, coupon rules, stock locking, idempotency keys, payment confirmation, cancellations with refund and points reversal, kitchen stages, riders, refunds, test orders                                                    |
| `auth`         | `/auth/*`, `/admin/auth/*`                                   | OTP with attempt limits, registration tickets, staff PIN lockout, TOTP two-step, rotating refresh sessions                                                                                                                          |
| `customers`    | `/me/*`, `/admin/customers/*`, `/admin/campaigns`            | Profile, addresses, favourites, points ledger, DPDP export and erasure, holds, segments, campaign queue                                                                                                                             |
| `bookings`     | `/bookings`, `/admin/bookings/*`                             | Tables and banquet pipeline; guest bookings attach to the account after OTP                                                                                                                                                         |
| `reports`      | `/admin/reports/*`                                           | SQL aggregates (sales, items, categories, heatmap in local time, channels, payments, coupons, GST) and CSV exports                                                                                                                  |
| `admin`        | `/admin/console/bootstrap`, `/admin/staff/*`, `/admin/media` | One role-filtered load for the console; staff management with last-owner protection; photo uploads                                                                                                                                  |

## Data model

Operational data is relational; content is a versioned document.

| Table                                                       | Purpose                                                                         |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `restaurants`                                               | Tenant, time zone, order prefix, live content version                           |
| `catalog_versions`, `catalog_drafts`                        | Published versions and the working draft                                        |
| `restaurant_ops`, `stock`                                   | Switches and daily stock                                                        |
| `orders`, `order_items`, `payments`                         | Orders with the full bill, lines with category and portion, charges and refunds |
| `customers`, `addresses`, `points_ledger`, `otp_challenges` | Guests and loyalty                                                              |
| `bookings`, `support_tickets`, `campaigns`                  | Front of house                                                                  |
| `staff`, `sessions`, `audit_log`, `rate_limits`             | Access and accountability                                                       |

Every business table has `restaurant_id`. Money is whole rupees (integers), matching the menu.

## Key flows

**Placing an order**: the site sends cart lines (dish, portion, add-ons, quantity), mode, details, coupon, tip, whether to use points, payment method and the total the guest saw. The API rate-limits, checks idempotency, loads the published catalogue, checks pause, hours, delivery area and minimum order, prices every line, applies coupon rules (dates, limit, first order), locks today's stock rows and re-checks what is left, then writes the order. A different total returns `409 price_changed` with the new figures. Cash orders are confirmed immediately; card and UPI orders create a Razorpay order and are confirmed by a verified signature (or the webhook). Unpaid orders are cancelled after 30 minutes by the cron, releasing stock.

**Live updates**: every change publishes an event to topics on the restaurant's Durable Object: `staff` (console), `public` (menu and availability), `order:<id>` (one guest's tracking, authorised by its tracking token) and `customer:<id>`. Clients refetch what changed; events never carry personal data.

**Publishing**: editors save drafts; an owner or manager publishes. Guests' sites receive `catalog.published` and reload the menu in place.

## Runtimes

| Runtime | Entry             | Database                                     | Realtime                     |
| ------- | ----------------- | -------------------------------------------- | ---------------------------- |
| Workers | `src/index.ts`    | Hyperdrive to Neon                           | Durable Object `RealtimeHub` |
| Node    | `src/node.ts`     | `DATABASE_URL`, or embedded PGlite for demos | In-process hub               |
| Tests   | `test/helpers.ts` | PGlite in memory                             | Recording publisher          |

The HTTP app, modules and rules are identical in all three; only adapters differ.
