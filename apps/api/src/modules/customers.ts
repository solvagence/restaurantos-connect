// Guests: profile, addresses, favourites, points, privacy rights; admin guest management and campaigns.
import { Hono } from "hono";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import {
  CampaignInput,
  CustomerPatch,
  PointsAdjustInput,
  TicketInput,
  UpdateMeInput,
  type Booking,
} from "@ros/contracts";
import {
  addresses,
  bookings,
  campaigns,
  customers,
  orders,
  pointsLedger,
  sessions,
  tickets,
  type Db,
} from "@ros/db";
import type { AppEnv } from "../env.js";
import { limit } from "../lib/ratelimit.js";
import { audit } from "../lib/audit.js";
import { badRequest, notFound } from "../lib/errors.js";
import { ticketId, uid } from "../lib/ids.js";
import { readBody } from "../lib/validate.js";
import { need, requireCustomer, requireStaff } from "../middleware/core.js";
import { bookingDto } from "./bookings.js";
import { orderDtos } from "./orders.js";

type CustomerRow = typeof customers.$inferSelect;

export async function customerDto(db: Db, u: CustomerRow) {
  const [addr, bk, tk] = await Promise.all([
    db
      .select()
      .from(addresses)
      .where(eq(addresses.customerId, u.id))
      .orderBy(addresses.position),
    db
      .select()
      .from(bookings)
      .where(eq(bookings.customerId, u.id))
      .orderBy(desc(bookings.createdAt))
      .limit(20),
    db
      .select()
      .from(tickets)
      .where(eq(tickets.customerId, u.id))
      .orderBy(desc(tickets.createdAt))
      .limit(20),
  ]);
  return {
    id: u.id,
    name: u.name,
    phone: u.phone,
    email: u.email,
    points: u.points,
    addresses: addr.map((a) => ({
      id: a.id,
      label: a.label,
      addr: a.addr,
      landmark: a.landmark,
      pin: a.pin,
    })),
    bookings: bk.map(bookingDto),
    favs: u.favs,
    joined: u.createdAt.getTime(),
    blocked: u.blocked,
    tickets: tk.map((t) => ({
      id: t.id,
      text: t.text,
      orderId: t.orderId,
      at: t.createdAt.getTime(),
    })),
  };
}

/** Writes a points movement and the new balance together. */
export async function movePoints(
  tx: Db,
  customerId: string,
  delta: number,
  reason: string,
  extra: { orderId?: string; staffName?: string } = {},
) {
  if (!delta) return;
  await tx
    .update(customers)
    .set({ points: sql`greatest(0, ${customers.points} + ${delta})` })
    .where(eq(customers.id, customerId));
  await tx.insert(pointsLedger).values({
    customerId,
    delta,
    reason,
    orderId: extra.orderId ?? null,
    staffName: extra.staffName ?? null,
  });
}

/**
 * After a guest proves a number with an OTP, orders and bookings placed with that number before
 * sign-up are attached to the account.
 */
export async function linkGuestHistory(
  db: Db,
  rid: string,
  phone: string,
  customerId: string,
) {
  await db
    .update(orders)
    .set({ customerId })
    .where(
      and(
        eq(orders.restaurantId, rid),
        eq(orders.phone, phone),
        isNull(orders.customerId),
      ),
    );
  await db
    .update(bookings)
    .set({ customerId })
    .where(
      and(
        eq(bookings.restaurantId, rid),
        eq(bookings.phone, phone),
        isNull(bookings.customerId),
      ),
    );
}

async function me(db: Db, id: string) {
  const [u] = await db.select().from(customers).where(eq(customers.id, id));
  if (!u || u.deletedAt) throw notFound("Account");
  return u;
}

/* ------------------------------------------------------------------ guest self-service */
export const meRoutes = new Hono<AppEnv>()
  .use(requireCustomer)
  .get("/", async (c) =>
    c.json({
      customer: await customerDto(
        c.var.deps.db,
        await me(c.var.deps.db, c.var.principal!.id),
      ),
    }),
  )
  .patch("/", async (c) => {
    const body = await readBody(c, UpdateMeInput);
    const { db } = c.var.deps;
    const u = await me(db, c.var.principal!.id);
    await db.transaction(async (tx) => {
      const set: Partial<CustomerRow> = {};
      if (body.name !== undefined) set.name = body.name;
      if (body.email !== undefined) set.email = body.email;
      if (body.favs !== undefined) set.favs = [...new Set(body.favs)];
      if (body.marketing !== undefined) set.marketing = body.marketing;
      if (Object.keys(set).length)
        await tx.update(customers).set(set).where(eq(customers.id, u.id));
      if (body.addresses) {
        await tx.delete(addresses).where(eq(addresses.customerId, u.id));
        if (body.addresses.length)
          await tx.insert(addresses).values(
            body.addresses.map((a, i) => ({
              ...a,
              id: a.id.startsWith("adr_") ? a.id : uid("adr"),
              customerId: u.id,
              position: i,
            })),
          );
      }
    });
    return c.json({ customer: await customerDto(db, await me(db, u.id)) });
  })
  .get("/orders", async (c) => {
    const { db } = c.var.deps;
    const rows = await db
      .select()
      .from(orders)
      .where(eq(orders.customerId, c.var.principal!.id))
      .orderBy(desc(orders.createdAt))
      .limit(50);
    return c.json({ orders: await orderDtos(db, rows, { withToken: true }) });
  })
  .get("/points", async (c) => {
    const rows = await c.var.deps.db
      .select()
      .from(pointsLedger)
      .where(eq(pointsLedger.customerId, c.var.principal!.id))
      .orderBy(desc(pointsLedger.createdAt))
      .limit(100);
    return c.json({
      entries: rows.map((r) => ({
        at: r.createdAt.getTime(),
        d: r.delta,
        why: r.reason,
        orderId: r.orderId,
      })),
    });
  })
  /** Right of access (DPDP Act 2023): everything held about the signed-in guest. */
  .get("/export", async (c) => {
    const { db } = c.var.deps;
    const u = await me(db, c.var.principal!.id);
    const os = await db
      .select()
      .from(orders)
      .where(eq(orders.customerId, u.id))
      .orderBy(desc(orders.createdAt));
    const pts = await db
      .select()
      .from(pointsLedger)
      .where(eq(pointsLedger.customerId, u.id));
    c.header(
      "content-disposition",
      'attachment; filename="my-imperial-data.json"',
    );
    return c.json({
      exportedAt: new Date().toISOString(),
      profile: await customerDto(db, u),
      orders: await orderDtos(db, os),
      points: pts.map((p) => ({
        at: p.createdAt.toISOString(),
        delta: p.delta,
        reason: p.reason,
      })),
    });
  })
  /**
   * Right to erasure. Personal details are removed; order and tax records are kept without the
   * guest's name, number or address, as GST law requires invoices to be retained.
   */
  .delete("/", async (c) => {
    const { db } = c.var.deps;
    const u = await me(db, c.var.principal!.id);
    await db.transaction(async (tx) => {
      await tx.delete(addresses).where(eq(addresses.customerId, u.id));
      await tx
        .update(orders)
        .set({
          name: "Deleted guest",
          phone: "deleted",
          addr: "",
          landmark: "",
          note: "",
        })
        .where(eq(orders.customerId, u.id));
      await tx
        .update(bookings)
        .set({ name: "Deleted guest", phone: "deleted", note: "" })
        .where(eq(bookings.customerId, u.id));
      await tx
        .update(customers)
        .set({
          name: "Deleted guest",
          phone: `deleted:${u.id}`,
          email: null,
          favs: [],
          staffNote: null,
          points: 0,
          deletedAt: new Date(),
        })
        .where(eq(customers.id, u.id));
      await tx
        .update(sessions)
        .set({ revokedAt: new Date() })
        .where(and(eq(sessions.subjectId, u.id), isNull(sessions.revokedAt)));
    });
    return c.json({ deleted: true });
  })
  .post("/tickets", async (c) => {
    const body = await readBody(c, TicketInput);
    const { db, realtime } = c.var.deps;
    await limit(
      db,
      `ticket:${c.var.principal!.id}`,
      10,
      3600,
      c.var.deps.now(),
    );
    const id = ticketId();
    await db.insert(tickets).values({
      id,
      restaurantId: c.var.restaurant.id,
      customerId: c.var.principal!.id,
      orderId: body.orderId,
      text: body.text,
    });
    await realtime.publish(c.var.restaurant.id, ["staff"], {
      type: "customer.updated",
      id: c.var.principal!.id,
    });
    return c.json({ id }, 201);
  });

/* ------------------------------------------------------------------ admin */
/** Guests in a segment who can be messaged (account, not on hold, marketing consent). Same rules as the console. */
export async function segmentAudience(
  db: Db,
  rid: string,
  seg: string,
  now: number,
) {
  const rows = await db
    .select({
      id: customers.id,
      n: sql<number>`count(${orders.id}) filter (where ${orders.cancelledAt} is null)::int`,
      spend: sql<number>`coalesce(sum(${orders.total}) filter (where ${orders.cancelledAt} is null), 0)::int`,
      last: sql<string | null>`max(${orders.createdAt})`,
    })
    .from(customers)
    .leftJoin(orders, eq(orders.customerId, customers.id))
    .where(
      and(
        eq(customers.restaurantId, rid),
        isNull(customers.deletedAt),
        eq(customers.blocked, false),
        eq(customers.marketing, true),
      ),
    )
    .groupBy(customers.id);
  const spends = rows.map((r) => Number(r.spend)).toSorted((a, b) => b - a);
  const vipCut =
    spends[Math.max(0, Math.floor(spends.length * 0.1) - 1)] ?? Infinity;
  const segOf = (r: (typeof rows)[number]) => {
    const n = Number(r.n);
    const last = r.last ? new Date(r.last).getTime() : 0;
    if (n === 0) return "lead";
    if (n >= 2 && now - last > 30 * 86400000) return "risk";
    if (Number(r.spend) >= vipCut && n >= 3) return "vip";
    if (n >= 5) return "loyal";
    if (n >= 2) return "regular";
    return "new";
  };
  return rows.filter((r) => seg === "all" || segOf(r) === seg).length;
}

const groupBy = <T extends { customerId: string | null }>(xs: T[]) => {
  const m = new Map<string, T[]>();
  xs.forEach(
    (x) =>
      x.customerId && m.set(x.customerId, [...(m.get(x.customerId) ?? []), x]),
  );
  return m;
};

/** Guests in the shape the console keeps them: keyed by phone, with bookings and points history. */
export async function adminUsers(db: Db, rid: string, limitN = 2000) {
  const rows = await db
    .select()
    .from(customers)
    .where(and(eq(customers.restaurantId, rid), isNull(customers.deletedAt)))
    .orderBy(desc(customers.createdAt))
    .limit(limitN);
  const ids = rows.map((r) => r.id);
  if (!ids.length) return {};
  const [addr, bk, log] = await Promise.all([
    db.select().from(addresses).where(inArray(addresses.customerId, ids)),
    db
      .select()
      .from(bookings)
      .where(
        and(eq(bookings.restaurantId, rid), inArray(bookings.customerId, ids)),
      ),
    db
      .select()
      .from(pointsLedger)
      .where(
        and(
          inArray(pointsLedger.customerId, ids),
          sql`${pointsLedger.staffName} is not null`,
        ),
      ),
  ]);
  const A = groupBy(addr);
  const B = groupBy(bk);
  const L = groupBy(log);
  return Object.fromEntries(
    rows.map((u) => [
      u.phone,
      {
        id: u.id,
        name: u.name,
        phone: u.phone,
        points: u.points,
        blocked: u.blocked,
        staffNote: u.staffNote ?? "",
        joined: u.createdAt.getTime(),
        addresses: (A.get(u.id) ?? [])
          .toSorted((a, b) => a.position - b.position)
          .map((a) => ({
            id: a.id,
            label: a.label,
            addr: a.addr,
            landmark: a.landmark,
            pin: a.pin,
          })),
        bookings: (B.get(u.id) ?? [])
          .toSorted((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
          .map(bookingDto) as Booking[],
        pointsLog: (L.get(u.id) ?? [])
          .toSorted((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
          .slice(0, 30)
          .map((l) => ({
            at: l.createdAt.getTime(),
            d: l.delta,
            why: l.reason,
            by: l.staffName ?? "",
          })),
      },
    ]),
  );
}

export const adminCustomerRoutes = new Hono<AppEnv>()
  .use(requireStaff("customers"))
  .get("/", async (c) =>
    c.json({ users: await adminUsers(c.var.deps.db, c.var.restaurant.id) }),
  )
  .patch("/:id", async (c) => {
    const body = await readBody(c, CustomerPatch);
    if (body.blocked !== undefined) need(c, "block");
    const { db, realtime } = c.var.deps;
    const [u] = await db
      .select()
      .from(customers)
      .where(
        and(
          eq(customers.id, c.req.param("id")),
          eq(customers.restaurantId, c.var.restaurant.id),
        ),
      );
    if (!u) throw notFound("Guest");
    await db.update(customers).set(body).where(eq(customers.id, u.id));
    if (body.blocked !== undefined)
      await audit(
        c,
        body.blocked ? "Put account on hold" : "Released account hold",
        u.name,
      );
    if (body.staffNote !== undefined)
      await audit(c, "Saved guest note", u.name);
    await realtime.publish(c.var.restaurant.id, ["staff"], {
      type: "customer.updated",
      id: u.id,
    });
    return c.json({ ok: true });
  })
  .post("/:id/points", async (c) => {
    need(c, "points");
    const { delta, reason } = await readBody(c, PointsAdjustInput);
    const { db, realtime } = c.var.deps;
    const [u] = await db
      .select()
      .from(customers)
      .where(
        and(
          eq(customers.id, c.req.param("id")),
          eq(customers.restaurantId, c.var.restaurant.id),
        ),
      );
    if (!u) throw notFound("Guest");
    if (u.points + delta < 0)
      throw badRequest("negative_points", "Points cannot go below zero");
    await db.transaction((tx) =>
      movePoints(tx as unknown as Db, u.id, delta, reason, {
        staffName: c.var.principal!.name ?? "Staff",
      }),
    );
    await audit(
      c,
      "Adjusted points",
      u.name,
      `${delta > 0 ? "+" : ""}${delta} · ${reason}`,
    );
    await realtime.publish(c.var.restaurant.id, ["staff"], {
      type: "customer.updated",
      id: u.id,
    });
    return c.json({ points: u.points + delta });
  });

export const adminCampaignRoutes = new Hono<AppEnv>()
  .use(requireStaff("customers"))
  .get("/", async (c) => {
    const rows = await c.var.deps.db
      .select()
      .from(campaigns)
      .where(eq(campaigns.restaurantId, c.var.restaurant.id))
      .orderBy(desc(campaigns.createdAt))
      .limit(30);
    return c.json({
      campaigns: rows.map((r) => ({
        id: r.id,
        at: r.createdAt.getTime(),
        seg: r.segment,
        channel: r.channel,
        msg: r.message,
        n: r.audience,
        by: r.createdBy,
        status: r.status,
      })),
    });
  })
  /**
   * Queues a campaign for the messaging provider. The audience counts guests with accounts who are
   * not on hold and have not opted out. Delivery runs from the provider integration.
   */
  .post("/", async (c) => {
    const body = await readBody(c, CampaignInput);
    const n = await segmentAudience(
      c.var.deps.db,
      c.var.restaurant.id,
      body.seg,
      c.var.deps.now(),
    );
    const { db } = c.var.deps;
    const id = uid("cmp");
    await db.insert(campaigns).values({
      id,
      restaurantId: c.var.restaurant.id,
      segment: body.seg,
      channel: body.channel,
      message: body.msg,
      audience: n,
      createdBy: c.var.principal!.name ?? "Staff",
    });
    await audit(
      c,
      "Queued campaign",
      body.seg,
      `${body.channel} · ${n} guests`,
    );
    return c.json({ id }, 201);
  });
