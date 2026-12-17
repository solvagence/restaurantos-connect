import type { Context, MiddlewareHandler } from "hono";
import { eq } from "drizzle-orm";
import { restaurants } from "@ros/db";
import { allowed, type Permission } from "@ros/contracts";
import type { AppEnv, RestaurantCtx } from "../env.js";
import { AppError, forbidden, unauthorized } from "../lib/errors.js";
import { verifyAccess } from "../lib/tokens.js";
import { randomToken } from "@ros/db/crypto";

export const requestId: MiddlewareHandler<AppEnv> = async (c, next) => {
  const id = c.req.header("cf-ray") ?? randomToken(9);
  c.set("requestId", id);
  await next();
  c.header("x-request-id", id);
};

/** Security headers for every API response (the static site has its own in deploy/security-headers). */
export const secureHeaders: MiddlewareHandler<AppEnv> = async (c, next) => {
  await next();
  c.header("x-content-type-options", "nosniff");
  c.header("referrer-policy", "strict-origin-when-cross-origin");
  c.header("x-frame-options", "DENY");
  if (!c.res.headers.has("cache-control"))
    c.header("cache-control", "no-store");
  if (c.var.deps?.config.cookieSecure)
    c.header(
      "strict-transport-security",
      "max-age=31536000; includeSubDomains",
    );
};

/** CORS only for origins listed in ALLOWED_ORIGINS; same-origin deployments need none. */
export const cors: MiddlewareHandler<AppEnv> = async (c, next) => {
  const origin = c.req.header("origin");
  const ok = !!origin && c.var.deps.config.allowedOrigins.includes(origin);
  if (c.req.method === "OPTIONS") {
    if (!ok) return c.body(null, 204);
    return c.body(null, 204, {
      "access-control-allow-origin": origin!,
      "access-control-allow-credentials": "true",
      "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE",
      "access-control-allow-headers":
        "content-type,authorization,idempotency-key,if-match",
      "access-control-max-age": "600",
      vary: "origin",
    });
  }
  await next();
  if (ok) {
    c.header("access-control-allow-origin", origin!);
    c.header("access-control-allow-credentials", "true");
    c.header("vary", "origin");
  }
};

/** Same-origin check for cookie-authenticated state changes (CSRF defence in depth). */
export const originCheck: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (["POST", "PUT", "PATCH", "DELETE"].includes(c.req.method)) {
    const origin = c.req.header("origin");
    if (origin) {
      const self = new URL(c.req.url).origin;
      if (origin !== self && !c.var.deps.config.allowedOrigins.includes(origin))
        throw new AppError(403, "bad_origin", "Request origin not allowed");
    }
  }
  await next();
};

const cache = new Map<string, { at: number; r: RestaurantCtx }>();
export const invalidateRestaurant = (id: string) => cache.delete(id);

/** Loads the restaurant this deployment serves (cached for 10 s per isolate). */
export const restaurant: MiddlewareHandler<AppEnv> = async (c, next) => {
  const { db, config, now } = c.var.deps;
  const id = config.restaurantId;
  const hit = cache.get(id);
  if (hit && now() - hit.at < 10_000) c.set("restaurant", hit.r);
  else {
    const [r] = await db
      .select()
      .from(restaurants)
      .where(eq(restaurants.id, id));
    if (!r)
      throw new AppError(
        503,
        "not_configured",
        "Restaurant is not set up. Run the database seed.",
      );
    const ctx = {
      id: r.id,
      name: r.name,
      timezone: r.timezone,
      orderPrefix: r.orderPrefix,
      liveVersion: r.liveVersion,
    };
    cache.set(id, { at: now(), r: ctx });
    c.set("restaurant", ctx);
  }
  await next();
};

/** Reads a Bearer access token if present. Guards below decide whether one is required. */
export const principal: MiddlewareHandler<AppEnv> = async (c, next) => {
  const h = c.req.header("authorization");
  const token = h?.startsWith("Bearer ") ? h.slice(7) : null;
  c.set(
    "principal",
    token
      ? await verifyAccess(
          c.var.deps.config.jwtSecret,
          c.var.restaurant.id,
          token,
        )
      : null,
  );
  await next();
};

export const requireCustomer: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (c.var.principal?.kind !== "customer") throw unauthorized();
  await next();
};

export const requireStaff =
  (perm?: Permission): MiddlewareHandler<AppEnv> =>
  async (c, next) => {
    const p = c.var.principal;
    if (p?.kind !== "staff" || !p.role)
      throw unauthorized("Staff sign-in required");
    if (perm && !allowed(p.role, perm)) throw forbidden();
    await next();
  };

/** Throws unless the signed-in staff member holds the permission. */
export function need(c: Context<AppEnv>, perm: Permission) {
  const p = c.var.principal;
  if (p?.kind !== "staff" || !p.role || !allowed(p.role, perm))
    throw forbidden();
}
