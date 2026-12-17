import { Hono } from "hono";
import { and, eq } from "drizzle-orm";
import { orders } from "@ros/db";
import { safeEqual } from "@ros/db/crypto";
import type { AppEnv } from "../env.js";
import { AppError, forbidden } from "../lib/errors.js";
import { verifyAccess } from "../lib/tokens.js";

/**
 * WebSocket endpoint. Browsers cannot send headers on a WebSocket, so the access token travels as
 * a query parameter; it is short-lived and checked here before the upgrade.
 * Topics: public | staff | order:<id> (with t=<track token>) | customer:<id>
 */
export const realtimeRoutes = new Hono<AppEnv>().get("/", async (c) => {
  const { db, config, realtimeUpgrade } = c.var.deps;
  if (!realtimeUpgrade)
    throw new AppError(
      501,
      "no_realtime",
      "Live updates are not available on this runtime",
    );
  if (c.req.header("upgrade")?.toLowerCase() !== "websocket")
    throw new AppError(426, "upgrade_required", "Expected a WebSocket");
  const rid = c.var.restaurant.id;
  const want = (c.req.query("topics") ?? "public")
    .split(",")
    .filter(Boolean)
    .slice(0, 5);
  const token = c.req.query("token");
  const p = token ? await verifyAccess(config.jwtSecret, rid, token) : null;
  const ok: string[] = [];
  for (const t of want) {
    if (t === "public") ok.push(t);
    else if (t === "staff") {
      if (p?.kind !== "staff") throw forbidden("Staff sign-in required");
      ok.push(t);
    } else if (t.startsWith("customer:")) {
      if (p?.kind !== "customer" || t !== `customer:${p.id}`) throw forbidden();
      ok.push(t);
    } else if (t.startsWith("order:")) {
      const id = t.slice(6);
      const [o] = await db
        .select({ token: orders.trackToken, cid: orders.customerId })
        .from(orders)
        .where(and(eq(orders.id, id), eq(orders.restaurantId, rid)));
      const tt = c.req.query("t") ?? "";
      if (
        !o ||
        !(
          p?.kind === "staff" ||
          (p?.kind === "customer" && p.id === o.cid) ||
          (tt && safeEqual(tt, o.token))
        )
      )
        throw forbidden();
      ok.push(t);
    }
  }
  return realtimeUpgrade(c.req.raw, rid, ok);
});
