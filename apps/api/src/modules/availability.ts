// Operational state: pause switch, kitchen control, sold-out switches and today's stock.
import { Hono, type Context } from "hono";
import { and, eq, isNull, sql } from "drizzle-orm";
import {
  OpsPatch,
  StockInput,
  dishAvailability,
  type StockMap,
} from "@ros/contracts";
import { orderItems, orders, restaurantOps, stock, type Db } from "@ros/db";
import type { AppEnv } from "../env.js";
import { audit } from "../lib/audit.js";
import { readBody } from "../lib/validate.js";
import { minuteNow, today } from "../lib/time.js";
import { need, requireStaff } from "../middleware/core.js";
import { liveCatalog } from "./catalog.js";

export async function getOps(db: Db, rid: string) {
  const [o] = await db
    .select()
    .from(restaurantOps)
    .where(eq(restaurantOps.restaurantId, rid));
  return (
    o ?? {
      restaurantId: rid,
      paused: false,
      note: "",
      manualFlow: true,
      soldOut: {},
      updatedAt: new Date(),
    }
  );
}

/** Portions of each dish sold today (orders not cancelled). */
export async function soldToday(db: Db, rid: string, day: string) {
  const rows = await db
    .select({
      id: orderItems.dishId,
      n: sql<number>`sum(${orderItems.qty})::int`,
    })
    .from(orderItems)
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .where(
      and(
        eq(orders.restaurantId, rid),
        eq(orders.day, day),
        isNull(orders.cancelledAt),
      ),
    )
    .groupBy(orderItems.dishId);
  return Object.fromEntries(rows.map((r) => [r.id, Number(r.n)]));
}

/** Today's stock in the shape the apps use: { dishId: { open, low, waste, openDay, wasteDay } }. */
export async function stockToday(
  db: Db,
  rid: string,
  day: string,
): Promise<StockMap> {
  const rows = await db
    .select()
    .from(stock)
    .where(and(eq(stock.restaurantId, rid), eq(stock.day, day)));
  return Object.fromEntries(
    rows.map((s) => [
      s.dishId,
      {
        open: s.opening ?? "",
        low: s.low,
        waste: s.wastage,
        openDay: day,
        wasteDay: day,
      },
    ]),
  );
}

export async function availability(c: Context<AppEnv>) {
  const { db, now } = c.var.deps;
  const r = c.var.restaurant;
  const t = now();
  const day = today(r, t);
  const [ops, st, sold, live] = await Promise.all([
    getOps(db, r.id),
    stockToday(db, r.id, day),
    soldToday(db, r.id, day),
    liveCatalog(db, r.id, r.liveVersion),
  ]);
  const ctx = {
    stock: st,
    sold,
    manualSoldOut: ops.soldOut,
    today: day,
    minute: minuteNow(r, t),
  };
  const dishes = Object.fromEntries(
    live.data.menu.map((d) => [d.id, dishAvailability(d, ctx)]),
  );
  return {
    day,
    ops: {
      paused: ops.paused,
      note: ops.note,
      manualFlow: ops.manualFlow,
      soldOut: ops.soldOut,
    },
    stock: st,
    sold,
    dishes,
  };
}

export const adminOpsRoutes = new Hono<AppEnv>()
  .use(requireStaff())
  .get("/ops", async (c) => c.json(await availability(c)))
  .patch("/ops", async (c) => {
    const patch = await readBody(c, OpsPatch);
    if (patch.paused !== undefined) need(c, "pause");
    if (patch.soldOut !== undefined) need(c, "inventory");
    if (patch.manualFlow !== undefined) need(c, "orders");
    const { db, realtime } = c.var.deps;
    const rid = c.var.restaurant.id;
    const cur = await getOps(db, rid);
    const next = {
      paused: patch.paused ?? cur.paused,
      note: patch.note ?? cur.note,
      manualFlow: patch.manualFlow ?? cur.manualFlow,
      soldOut: patch.soldOut
        ? { ...cur.soldOut, ...patch.soldOut }
        : cur.soldOut,
      updatedAt: new Date(),
    };
    await db
      .insert(restaurantOps)
      .values({ restaurantId: rid, ...next })
      .onConflictDoUpdate({ target: restaurantOps.restaurantId, set: next });
    if (patch.paused !== undefined && patch.paused !== cur.paused)
      await audit(
        c,
        patch.paused ? "Paused online ordering" : "Resumed online ordering",
        "",
        next.note,
      );
    if (patch.manualFlow !== undefined && patch.manualFlow !== cur.manualFlow)
      await audit(
        c,
        patch.manualFlow
          ? "Turned on kitchen control"
          : "Turned off kitchen control",
      );
    for (const [id, v] of Object.entries(patch.soldOut ?? {}))
      if (!!cur.soldOut[id] !== v)
        await audit(c, v ? "Marked sold out" : "Back in stock", id);
    await realtime.publish(rid, ["public", "staff"], {
      type: "availability.updated",
    });
    return c.json(await availability(c));
  })
  .put("/stock", async (c) => {
    need(c, "inventory");
    const { items } = await readBody(c, StockInput);
    const { db, realtime, now } = c.var.deps;
    const r = c.var.restaurant;
    const day = today(r, now());
    await db.transaction(async (tx) => {
      for (const [dishId, s] of Object.entries(items)) {
        const v = {
          opening: s.open,
          low: s.low,
          wastage: s.waste,
          updatedAt: new Date(),
        };
        await tx
          .insert(stock)
          .values({ restaurantId: r.id, dishId, day, ...v })
          .onConflictDoUpdate({
            target: [stock.restaurantId, stock.day, stock.dishId],
            set: v,
          });
      }
    });
    const tracked = Object.values(items).filter((s) => s.open !== null).length;
    await audit(c, "Updated stock", "", `${tracked} dishes tracked`);
    await realtime.publish(r.id, ["public", "staff"], {
      type: "availability.updated",
    });
    return c.json(await availability(c));
  });
