import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { eq, sql } from "drizzle-orm";
import { restaurants } from "@ros/db";
import { ZodError } from "zod";
import type { AppEnv, Deps } from "./env.js";
import { AppError } from "./lib/errors.js";
import {
  cors,
  originCheck,
  principal,
  requestId,
  restaurant,
  secureHeaders,
} from "./middleware/core.js";
import {
  adminRoutes,
  mediaAdminRoutes,
  mediaPublicRoutes,
  staffRoutes,
} from "./modules/admin.js";
import { authRoutes, staffAuthRoutes } from "./modules/auth.js";
import { adminOpsRoutes } from "./modules/availability.js";
import { adminBookingRoutes, bookingRoutes } from "./modules/bookings.js";
import { adminCatalogRoutes, catalogRoutes } from "./modules/catalog.js";
import {
  adminCampaignRoutes,
  adminCustomerRoutes,
  meRoutes,
} from "./modules/customers.js";
import {
  adminOrderRoutes,
  orderRoutes,
  webhookRoutes,
} from "./modules/orders.js";
import { reportRoutes } from "./modules/reports.js";
import { realtimeRoutes } from "./realtime/route.js";
import { openapi } from "./openapi.js";

const tooLarge = () => {
  throw new AppError(413, "too_large", "The request is too large");
};

/**
 * Builds the HTTP application. Runtime specifics (database, realtime, payments) arrive through
 * `deps`, so the same app runs on Cloudflare Workers, Node and in tests.
 */
export function createApp(
  getDeps: (c: { env: unknown }) => Deps | Promise<Deps>,
) {
  const app = new Hono<AppEnv>();

  app.use("*", async (c, next) => {
    c.set("deps", await getDeps(c as unknown as { env: unknown }));
    await next();
  });
  app.use("*", requestId, secureHeaders);

  app.onError((err, c) => {
    const rid = c.get("requestId");
    if (err instanceof AppError)
      return c.json(
        {
          error: {
            code: err.code,
            message: err.message,
            details: err.details,
            requestId: rid,
          },
        },
        err.status,
      );
    if (err instanceof ZodError)
      return c.json(
        {
          error: {
            code: "validation_failed",
            message: "Some fields are not valid",
            details: err.issues,
            requestId: rid,
          },
        },
        400,
      );
    console.error(
      JSON.stringify({
        level: "error",
        requestId: rid,
        path: c.req.path,
        message: String(err),
        cause: String((err as Error).cause ?? ""),
        stack: (err as Error).stack,
      }),
    );
    return c.json(
      {
        error: {
          code: "internal",
          message: "Something went wrong. Please try again.",
          requestId: rid,
        },
      },
      500,
    );
  });
  app.notFound((c) =>
    c.json({ error: { code: "not_found", message: "No such endpoint" } }, 404),
  );

  // Liveness: the process answers. Readiness: the database answers and the restaurant is set up.
  app.get("/api/health", (c) =>
    c.json({
      ok: true,
      service: "restaurantos-api",
      time: new Date().toISOString(),
    }),
  );
  app.get("/api/health/ready", async (c) => {
    const { db, config } = c.var.deps;
    const t0 = Date.now();
    try {
      await db.execute(sql`select 1`);
      const [r] = await db
        .select({ id: restaurants.id, live: restaurants.liveVersion })
        .from(restaurants)
        .where(eq(restaurants.id, config.restaurantId));
      const checks = {
        database: true,
        restaurant: !!r,
        publishedMenu: !!r?.live,
      };
      const ok = checks.restaurant && checks.publishedMenu;
      return c.json(
        { ok, env: config.env, checks, dbMs: Date.now() - t0 },
        ok ? 200 : 503,
      );
    } catch {
      return c.json(
        { ok: false, env: config.env, checks: { database: false } },
        503,
      );
    }
  });
  app.get("/api/openapi.json", (c) =>
    c.var.deps.config.apiDocs ? c.json(openapi()) : c.notFound(),
  );
  app.get("/api/docs", (c) =>
    !c.var.deps.config.apiDocs
      ? c.notFound()
      : c.html(`<!doctype html><html><head><title>RestaurantOS API</title><meta charset="utf-8"/></head><body>
<script id="api-reference" data-url="/api/openapi.json"></script>
<script src="https://cdn.jsdelivr.net/npm/@scalar/api-reference"></script></body></html>`),
  );

  const v1 = new Hono<AppEnv>();
  // Request size caps: menu drafts are the largest JSON documents; photos have their own 3 MB check.
  v1.use(
    "/admin/media/*",
    bodyLimit({ maxSize: 3 * 1024 * 1024 + 1024, onError: tooLarge }),
  );
  v1.use(
    "/admin/catalog/*",
    bodyLimit({ maxSize: 1024 * 1024, onError: tooLarge }),
  );
  v1.use("*", async (c, next) => {
    if (
      c.req.path.includes("/admin/media") ||
      c.req.path.includes("/admin/catalog")
    )
      return next();
    return bodyLimit({ maxSize: 64 * 1024, onError: tooLarge })(c, next);
  });
  v1.use("*", cors, originCheck, restaurant, principal);
  v1.route("/", catalogRoutes);
  v1.route("/", orderRoutes);
  v1.route("/auth", authRoutes);
  v1.route("/me", meRoutes);
  v1.route("/bookings", bookingRoutes);
  v1.route("/realtime", realtimeRoutes);
  v1.route("/webhooks", webhookRoutes);
  v1.route("/admin/auth", staffAuthRoutes);
  v1.route("/admin/console", adminRoutes);
  v1.route("/admin/catalog", adminCatalogRoutes);
  v1.route("/admin/operations", adminOpsRoutes);
  v1.route("/admin/orders", adminOrderRoutes);
  v1.route("/admin/customers", adminCustomerRoutes);
  v1.route("/admin/campaigns", adminCampaignRoutes);
  v1.route("/admin/bookings", adminBookingRoutes);
  v1.route("/admin/reports", reportRoutes);
  v1.route("/admin/staff", staffRoutes);
  v1.route("/admin/media", mediaAdminRoutes);
  app.route("/api/v1", v1);

  const media = new Hono<AppEnv>();
  media.use("*", restaurant);
  media.route("/", mediaPublicRoutes);
  app.route("/media", media);
  return app;
}
