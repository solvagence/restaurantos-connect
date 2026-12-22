// Orders: server-priced checkout, payment confirmation, guest tracking, cancellation, rating,
// and the kitchen and front-desk actions used by the admin console.
import { Hono, type Context } from "hono";
import { and, desc, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import {
  ConfirmPaymentInput,
  CouponCheckInput,
  FLOW,
  PlaceOrderInput,
  PricingError,
  RateOrderInput,
  RefundInput,
  RejectInput,
  RiderInput,
  computeBill,
  couponIssue,
  dishAvailability,
  maxRedeem,
  openStatus,
  payable,
  pointsEarned,
  priceLines,
  serviceable,
  type Catalog,
  type Coupon,
} from "@ros/contracts";
import {
  addresses,
  customers,
  orderItems,
  orders,
  payments,
  pointsLedger,
  stock,
  type Db,
} from "@ros/db";
import { randomToken, safeEqual } from "@ros/db/crypto";
import type { AppEnv, Deps, RestaurantCtx } from "../env.js";
import { clientIp } from "../lib/request.js";
import { audit } from "../lib/audit.js";
import {
  AppError,
  badRequest,
  conflict,
  forbidden,
  notFound,
  unprocessable,
} from "../lib/errors.js";
import { orderId, uid } from "../lib/ids.js";
import { limit } from "../lib/ratelimit.js";
import { minuteNow, today } from "../lib/time.js";
import { readBody } from "../lib/validate.js";
import { need, requireStaff } from "../middleware/core.js";
import { getOps, soldToday, stockToday } from "./availability.js";
import { liveCatalog } from "./catalog.js";
import { movePoints } from "./customers.js";

type OrderRow = typeof orders.$inferSelect;
const PM_LABEL = {
  upi: "UPI",
  card: "Card",
  nb: "Net banking",
  wallet: "Wallet",
  cod: "Cash on delivery",
} as const;

/* ------------------------------------------------------------------ DTO */
export async function orderDtos(
  db: Db,
  rows: OrderRow[],
  opts: { withToken?: boolean } = {},
) {
  if (!rows.length) return [];
  const items = await db
    .select()
    .from(orderItems)
    .where(
      inArray(
        orderItems.orderId,
        rows.map((r) => r.id),
      ),
    )
    .orderBy(orderItems.line);
  const by = new Map<string, (typeof items)[number][]>();
  items.forEach((i) => by.set(i.orderId, [...(by.get(i.orderId) ?? []), i]));
  return rows.map((o) => ({
    id: o.id,
    at: o.createdAt.getTime(),
    items: (by.get(o.id) ?? []).map((i) => ({
      key: `${i.dishId}|${i.portion}|${i.addons.toSorted().join(",")}`,
      id: i.dishId,
      name: i.name,
      portion: i.portion,
      portionLabel: i.portionLabel,
      addons: i.addons,
      unit: i.unit,
      qty: i.qty,
    })),
    coupon: o.coupon,
    manual: true as const,
    stage: o.stage,
    times: o.times,
    name: o.name,
    phone: o.phone,
    addr: o.addr,
    landmark: o.landmark,
    pin: o.pin,
    slot: o.slot,
    note: o.note,
    wa: o.wa,
    mode: o.mode,
    pm: o.paymentLabel,
    payment: {
      method: o.paymentMethod,
      status: o.paymentStatus,
      ref: o.paymentRef,
    },
    bill: {
      sub: o.sub,
      disc: o.disc,
      del: o.del,
      pack: o.pack,
      gst: o.gst,
      total: o.billTotal,
    },
    tip: o.tip,
    redeemed: o.redeemed,
    earned: o.earned,
    total: o.total,
    cancelled: !!o.cancelledAt,
    cancelReason: o.cancelReason,
    refund: o.refund ?? null,
    rider: o.rider,
    rating: o.rating,
    feedback: o.feedback,
    prepMins: o.prepMins,
    demo: o.demo,
    ...(opts.withToken ? { trackToken: o.trackToken } : {}),
  }));
}
export const orderDto = async (
  db: Db,
  row: OrderRow,
  opts: { withToken?: boolean } = {},
) => (await orderDtos(db, [row], opts))[0]!;

const topicsFor = (o: Pick<OrderRow, "id" | "customerId">) => [
  "staff",
  `order:${o.id}`,
  ...(o.customerId ? [`customer:${o.customerId}`] : []),
];

async function findOrder(db: Db, rid: string, id: string) {
  const [o] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.id, id), eq(orders.restaurantId, rid)));
  if (!o) throw notFound("Order");
  return o;
}

/** Guests reach their order with the tracking token or by being signed in as its owner. */
function assertGuestAccess(c: Context<AppEnv>, o: OrderRow) {
  const p = c.var.principal;
  if (p?.kind === "staff") return;
  if (p?.kind === "customer" && o.customerId === p.id) return;
  const t = c.req.query("t") ?? c.req.header("x-track-token") ?? "";
  if (t && safeEqual(t, o.trackToken)) return;
  throw notFound("Order");
}

/* ------------------------------------------------------------------ quote and place */
interface QuoteCtx {
  catalog: Catalog;
  r: RestaurantCtx;
  now: number;
}

async function couponUsage(db: Db, rid: string, code: string) {
  const [u] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(orders)
    .where(
      and(
        eq(orders.restaurantId, rid),
        eq(orders.coupon, code),
        isNull(orders.cancelledAt),
      ),
    );
  return Number(u?.n ?? 0);
}
async function hasOrders(db: Db, rid: string, phone: string) {
  const [u] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(orders)
    .where(
      and(
        eq(orders.restaurantId, rid),
        eq(orders.phone, phone),
        isNull(orders.cancelledAt),
      ),
    );
  return Number(u?.n ?? 0) > 0;
}

/** Validates a coupon for a subtotal. Used by the cart before checkout. */
async function checkCoupon(
  db: Db,
  q: QuoteCtx,
  code: string,
  sub: number,
  phone?: string,
) {
  const c = q.catalog.coupons.find((x) => x.code === code.toUpperCase());
  const issue = couponIssue(c, {
    today: today(q.r, q.now),
    sub,
    usedTotal: c?.limit ? await couponUsage(db, q.r.id, c.code) : 0,
    customerHasOrders:
      c?.firstOrder && phone ? await hasOrders(db, q.r.id, phone) : false,
  });
  return { coupon: c, issue };
}

export async function placeOrder(
  c: Context<AppEnv>,
  input: PlaceOrderInput,
  idemKey: string | null,
) {
  const { db, payments: pay, realtime, now: clock } = c.var.deps;
  const r = c.var.restaurant;
  const now = clock();
  // stops scripted or accidental floods of orders (especially cash on delivery)
  await limit(db, `order:ip:${clientIp(c)}`, 30, 3600, now);
  await limit(db, `order:ph:${r.id}:${input.phone}`, 10, 3600, now);

  if (idemKey) {
    const [ex] = await db
      .select()
      .from(orders)
      .where(
        and(eq(orders.restaurantId, r.id), eq(orders.idempotencyKey, idemKey)),
      );
    if (ex) {
      const replayPayment =
        ex.paymentStatus === "pending" && ex.providerOrderId
          ? {
              provider: pay.name,
              orderId: ex.id,
              amount: ex.total,
              currency: "INR" as const,
              providerOrderId: ex.providerOrderId,
              keyId:
                c.var.deps.config.payments.provider === "razorpay"
                  ? c.var.deps.config.payments.keyId
                  : null,
            }
          : null;
      return {
        order: await orderDto(db, ex, { withToken: true }),
        payment: replayPayment,
        replay: true,
      };
    }
  }

  const { data: catalog } = await liveCatalog(db, r.id, r.liveVersion);
  const s = catalog.settings;
  const ops = await getOps(db, r.id);
  if (ops.paused)
    throw conflict("ordering_paused", "Online ordering is paused right now");
  const st = openStatus(s, false, now, r.timezone);
  if (!st.open && input.slot === "ASAP")
    throw conflict(
      "closed",
      "We are closed now. Choose a later slot to pre-order.",
    );
  if (input.mode === "delivery" && !serviceable(input.pin, s.pins))
    throw unprocessable(
      "not_serviceable",
      `We don’t deliver to ${input.pin} yet`,
    );

  let lines;
  try {
    lines = priceLines(catalog, input.lines);
  } catch (e) {
    if (e instanceof PricingError)
      throw unprocessable(e.code, e.message, e.detail);
    throw e;
  }
  const sub = lines.reduce((t, l) => t + l.unit * l.qty, 0);
  if (sub < s.minOrder)
    throw unprocessable("min_order", `Minimum order is ₹${s.minOrder}`);

  const p = c.var.principal;
  const [cust] =
    p?.kind === "customer"
      ? await db.select().from(customers).where(eq(customers.id, p.id))
      : await db
          .select()
          .from(customers)
          .where(
            and(
              eq(customers.restaurantId, r.id),
              eq(customers.phone, input.phone),
              isNull(customers.deletedAt),
            ),
          );
  if (cust?.blocked)
    throw forbidden(
      "This account is on hold. Please call the restaurant to order.",
    );
  const signedIn = p?.kind === "customer" && cust ? cust : null;

  let coupon: Coupon | null = null;
  if (input.coupon) {
    const chk = await checkCoupon(
      db,
      { catalog, r, now },
      input.coupon,
      sub,
      input.phone,
    );
    if (!chk.issue) coupon = chk.coupon!;
  }
  const bill = computeBill(s, sub, coupon, input.mode);
  const redeemed =
    input.usePoints && signedIn ? maxRedeem(s, bill, signedIn.points) : 0;
  const tip = input.mode === "delivery" ? input.tip : 0;
  const total = payable(bill, redeemed, tip, input.mode);
  // points are earned by signed-in guests; sign-in is what proves the number is theirs
  const earned = signedIn ? pointsEarned(s, total) : 0;
  if (input.expectedTotal !== undefined && input.expectedTotal !== total)
    throw conflict(
      "price_changed",
      "Prices or offers changed. Please review your order.",
      { total, bill, redeemed },
    );

  const day = today(r, now);
  const isCod = input.payment === "cod";
  const id = await uniqueOrderId(db, r.orderPrefix);
  const trackToken = randomToken(18);
  const auto = !ops.manualFlow;

  try {
    await db.transaction(async (tx) => {
      // stock: lock today's rows for these dishes, then re-check what is left
      const ids = [...new Set(lines.map((l) => l.id))];
      await tx
        .select({ id: stock.dishId })
        .from(stock)
        .where(
          and(
            eq(stock.restaurantId, r.id),
            eq(stock.day, day),
            inArray(stock.dishId, ids),
          ),
        )
        .for("update");
      const [stk, sold] = await Promise.all([
        stockToday(tx as unknown as Db, r.id, day),
        soldToday(tx as unknown as Db, r.id, day),
      ]);
      const ctx = {
        stock: stk,
        sold,
        manualSoldOut: ops.soldOut,
        today: day,
        minute: minuteNow(r, now),
      };
      const want = new Map<string, number>();
      lines.forEach((l) => want.set(l.id, (want.get(l.id) ?? 0) + l.qty));
      for (const [dish, qty] of want) {
        const d = catalog.menu.find((x) => x.id === dish)!;
        const a = dishAvailability(d, ctx);
        if (a.later)
          throw conflict(
            "not_yet_available",
            `${d.name} is available from ${a.later}`,
            { id: dish },
          );
        if (a.soldOut)
          throw conflict("sold_out", `${d.name} is sold out for today.`, {
            id: dish,
          });
        if (a.left !== null && qty > a.left)
          throw conflict(
            "insufficient_stock",
            `Only ${a.left} ${d.name} left today`,
            { id: dish, left: a.left },
          );
      }
      await tx.insert(orders).values({
        id,
        restaurantId: r.id,
        customerId: cust && !cust.deletedAt ? cust.id : null,
        name: input.name,
        phone: input.phone,
        mode: input.mode,
        addr: input.mode === "delivery" ? input.addr : "",
        landmark: input.mode === "delivery" ? input.landmark : "",
        pin: input.mode === "delivery" ? input.pin : "",
        slot: input.slot,
        note: input.note,
        wa: input.wa,
        coupon: coupon && bill.disc ? coupon.code : null,
        stage: 0,
        times: { 0: now },
        sub: bill.sub,
        disc: bill.disc,
        del: bill.del,
        pack: bill.pack,
        gst: bill.gst,
        billTotal: bill.total,
        tip,
        redeemed,
        earned,
        total,
        paymentMethod: input.payment,
        paymentLabel: (input.paymentLabel || PM_LABEL[input.payment]).replace(
          /\d{6,}/g,
          "••••",
        ),
        paymentStatus: isCod ? "cod" : "pending",
        trackToken,
        idempotencyKey: idemKey,
        day,
        createdAt: new Date(now),
      });
      await tx.insert(orderItems).values(
        lines.map((l, i) => ({
          orderId: id,
          line: i,
          dishId: l.id,
          name: l.name,
          category: catalog.menu.find((d) => d.id === l.id)!.cat,
          portion: l.portion,
          portionLabel: l.portionLabel,
          addons: l.addons,
          unit: l.unit,
          qty: l.qty,
        })),
      );
      if (redeemed && signedIn)
        await movePoints(
          tx as unknown as Db,
          signedIn.id,
          -redeemed,
          "Redeemed on order",
          { orderId: id },
        );
      if (signedIn && input.saveAddress && input.mode === "delivery") {
        await tx.insert(addresses).values({
          id: uid("adr"),
          customerId: signedIn.id,
          label: input.saveAddress.label,
          addr: input.addr,
          landmark: input.landmark,
          pin: input.pin,
          position: -1,
        });
      }
    });
  } catch (e) {
    if (idemKey) {
      const [concurrent] = await db
        .select()
        .from(orders)
        .where(
          and(
            eq(orders.restaurantId, r.id),
            eq(orders.idempotencyKey, idemKey),
          ),
        );
      if (concurrent) {
        const replayPayment =
          concurrent.paymentStatus === "pending" && concurrent.providerOrderId
            ? {
                provider: pay.name,
                orderId: concurrent.id,
                amount: concurrent.total,
                currency: "INR" as const,
                providerOrderId: concurrent.providerOrderId,
                keyId:
                  c.var.deps.config.payments.provider === "razorpay"
                    ? c.var.deps.config.payments.keyId
                    : null,
              }
            : null;
        return {
          order: await orderDto(db, concurrent, { withToken: true }),
          payment: replayPayment,
          replay: true,
        };
      }
    }
    throw e;
  }

  let intent = null;
  if (isCod) {
    await afterPaid(c.var.deps, r.id, id, auto);
  } else {
    try {
      const po = await pay.createOrder(total, id);
      await db
        .update(orders)
        .set({ providerOrderId: po.providerOrderId })
        .where(eq(orders.id, id));
      intent = {
        provider: pay.name,
        orderId: id,
        amount: total,
        currency: "INR" as const,
        providerOrderId: po.providerOrderId,
        keyId: po.keyId,
      };
    } catch (e) {
      console.error("payment order failed", e);
      await cancelOrder(c.var.deps, r.id, id, "Payment could not start", null);
      throw new AppError(
        502,
        "payment_unavailable",
        "Payment could not be started. Please try again or choose cash.",
      );
    }
  }
  await realtime.publish(r.id, ["public"], { type: "availability.updated" });
  const [row] = await db.select().from(orders).where(eq(orders.id, id));
  return {
    order: await orderDto(db, row!, { withToken: true }),
    payment: intent,
    replay: false,
  };
}

async function uniqueOrderId(db: Db, prefix: string) {
  for (let i = 0; i < 8; i++) {
    const id = orderId(prefix);
    const [ex] = await db
      .select({ id: orders.id })
      .from(orders)
      .where(eq(orders.id, id));
    if (!ex) return id;
  }
  return `${prefix}-${Date.now().toString(36).toUpperCase()}`;
}

/** Payment settled (or cash order placed): credit points, auto-accept if kitchen control is off, notify staff. */
async function afterPaid(
  deps: Deps,
  rid: string,
  id: string,
  autoAccept: boolean,
) {
  const { db, realtime, now } = deps;
  const [o] = await db.select().from(orders).where(eq(orders.id, id));
  if (!o) return;
  if (o.customerId && o.earned) {
    const [already] = await db
      .select({ id: pointsLedger.id })
      .from(pointsLedger)
      .where(
        and(
          eq(pointsLedger.orderId, id),
          eq(pointsLedger.reason, "Earned on order"),
        ),
      );
    if (!already)
      await movePoints(db, o.customerId, o.earned, "Earned on order", {
        orderId: id,
      });
  }
  if (autoAccept && o.stage === 0)
    await db
      .update(orders)
      .set({ stage: 1, times: { ...o.times, 1: now() }, updatedAt: new Date() })
      .where(eq(orders.id, id));
  await realtime.publish(rid, topicsFor(o), { type: "order.created", id });
}

/** Cancels an order, returns points and refunds a captured payment in full. */
export async function cancelOrder(
  deps: Deps,
  rid: string,
  id: string,
  reason: string,
  by: string | null,
) {
  const { db, payments: pay, realtime, now } = deps;
  const o = await findOrder(db, rid, id);
  if (o.cancelledAt) return o;
  let refund = o.refund ?? null;
  let status = o.paymentStatus;
  if (o.paymentStatus === "paid" && o.paymentRef) {
    const claimed = await db
      .update(orders)
      .set({ paymentStatus: "refund_pending", updatedAt: new Date() })
      .where(
        and(
          eq(orders.id, id),
          eq(orders.paymentStatus, "paid"),
          isNull(orders.cancelledAt),
        ),
      )
      .returning({ id: orders.id });
    if (!claimed.length) return o;
    const amount = o.total - (o.refund?.amount ?? 0);
    if (amount > 0) {
      let rf;
      try {
        rf = await pay.refund(o.paymentRef, amount, reason);
      } catch (e) {
        await db
          .update(orders)
          .set({ paymentStatus: "paid", updatedAt: new Date() })
          .where(eq(orders.id, id));
        throw e;
      }
      await db.insert(payments).values({
        id: uid("pay"),
        restaurantId: rid,
        orderId: id,
        kind: "refund",
        provider: pay.name,
        providerRef: rf.id,
        amount,
        status: rf.status,
      });
      refund = { amount: o.total, reason, at: now(), by: by ?? "System" };
      status = "refunded";
    } else {
      status = "refunded";
    }
  } else if (o.paymentStatus === "pending") status = "failed";
  await db.transaction(async (tx) => {
    await tx
      .update(orders)
      .set({
        cancelledAt: new Date(),
        cancelReason: reason,
        refund,
        paymentStatus: status,
        updatedAt: new Date(),
      })
      .where(eq(orders.id, id));
    if (o.customerId) {
      const earnedRows = await tx
        .select({ d: pointsLedger.delta })
        .from(pointsLedger)
        .where(
          and(
            eq(pointsLedger.orderId, id),
            eq(pointsLedger.reason, "Earned on order"),
          ),
        );
      const earned = earnedRows.reduce((s, x) => s + x.d, 0);
      if (o.redeemed)
        await movePoints(
          tx as unknown as Db,
          o.customerId,
          o.redeemed,
          "Points returned, order cancelled",
          {
            orderId: id,
          },
        );
      if (earned)
        await movePoints(
          tx as unknown as Db,
          o.customerId,
          -earned,
          "Points reversed, order cancelled",
          {
            orderId: id,
          },
        );
    }
  });
  await realtime.publish(rid, topicsFor(o), { type: "order.updated", id });
  await realtime.publish(rid, ["public"], { type: "availability.updated" });
  return { ...o, cancelledAt: new Date() };
}

/* ------------------------------------------------------------------ public routes */
export const orderRoutes = new Hono<AppEnv>()
  .post("/coupons/check", async (c) => {
    const { code, sub } = await readBody(c, CouponCheckInput);
    const { db, now } = c.var.deps;
    const r = c.var.restaurant;
    await limit(db, `coupon:ip:${clientIp(c)}`, 60, 600, now());
    const { data: catalog } = await liveCatalog(db, r.id, r.liveVersion);
    const p = c.var.principal;
    let phone: string | undefined;
    if (p?.kind === "customer") {
      const [u] = await db
        .select({ phone: customers.phone })
        .from(customers)
        .where(eq(customers.id, p.id));
      phone = u?.phone;
    }
    const { coupon, issue } = await checkCoupon(
      db,
      { catalog, r, now: now() },
      code,
      sub,
      phone,
    );
    return c.json({
      ok: !issue || issue === "min",
      issue,
      coupon: coupon ?? null,
    });
  })
  .post("/orders", async (c) => {
    const input = await readBody(c, PlaceOrderInput);
    const key = c.req.header("idempotency-key")?.slice(0, 80) ?? null;
    const out = await placeOrder(c, input, key);
    return c.json(
      { order: out.order, payment: out.payment },
      out.replay ? 200 : 201,
    );
  })
  .get("/orders/:id", async (c) => {
    const { db } = c.var.deps;
    const o = await findOrder(db, c.var.restaurant.id, c.req.param("id"));
    assertGuestAccess(c, o);
    return c.json({ order: await orderDto(db, o) });
  })
  .post("/orders/:id/payment/confirm", async (c) => {
    const body = await readBody(c, ConfirmPaymentInput);
    const deps = c.var.deps;
    const r = c.var.restaurant;
    const o = await findOrder(deps.db, r.id, c.req.param("id"));
    assertGuestAccess(c, o);
    if (o.paymentStatus === "paid")
      return c.json({ order: await orderDto(deps.db, o) });
    if (o.cancelledAt || o.paymentStatus !== "pending")
      throw conflict("not_payable", "This order can no longer be paid");
    if (o.providerOrderId !== body.providerOrderId)
      throw badRequest(
        "payment_mismatch",
        "Payment does not belong to this order",
      );
    if (
      !(await deps.payments.verifyPayment(
        body.providerOrderId,
        body.providerPaymentId,
        body.signature,
      ))
    )
      throw badRequest("payment_unverified", "Payment could not be verified");
    if (deps.payments.name === "razorpay") {
      const payment = await deps.payments.getPayment(body.providerPaymentId);
      if (
        !payment ||
        payment.status !== "captured" ||
        payment.orderId !== body.providerOrderId ||
        payment.currency !== "INR" ||
        payment.amount !== o.total * 100
      )
        throw badRequest(
          "payment_amount_mismatch",
          "Captured payment does not match this order",
        );
    }
    await markPaid(deps, r.id, o, body.providerPaymentId, body);
    const [n] = await deps.db.select().from(orders).where(eq(orders.id, o.id));
    return c.json({ order: await orderDto(deps.db, n!) });
  })
  .post("/orders/:id/cancel", async (c) => {
    const { db } = c.var.deps;
    const r = c.var.restaurant;
    const o = await findOrder(db, r.id, c.req.param("id"));
    assertGuestAccess(c, o);
    if (o.cancelledAt)
      throw conflict("already_cancelled", "This order is already cancelled");
    if (o.stage > 0)
      throw conflict(
        "too_late",
        "The kitchen has confirmed this order. Please call the restaurant.",
      );
    await cancelOrder(c.var.deps, r.id, o.id, "Cancelled by guest", null);
    const [n] = await db.select().from(orders).where(eq(orders.id, o.id));
    return c.json({ order: await orderDto(db, n!) });
  })
  .post("/orders/:id/rating", async (c) => {
    await limit(
      c.var.deps.db,
      `rate:ip:${clientIp(c)}`,
      30,
      3600,
      c.var.deps.now(),
    );
    const { rating, feedback } = await readBody(c, RateOrderInput);
    const { db, realtime } = c.var.deps;
    const r = c.var.restaurant;
    const o = await findOrder(db, r.id, c.req.param("id"));
    assertGuestAccess(c, o);
    if (o.cancelledAt || o.stage < 4)
      throw conflict(
        "not_delivered",
        "You can rate once the order is complete",
      );
    if (o.rating)
      throw conflict("already_rated", "Thanks, you already rated this order");
    const rated = await db
      .update(orders)
      .set({ rating, feedback })
      .where(and(eq(orders.id, o.id), isNull(orders.rating)))
      .returning({ id: orders.id });
    if (!rated.length)
      throw conflict("already_rated", "Thanks, you already rated this order");
    let bonus = 0;
    if (o.customerId) {
      bonus = 10;
      await movePoints(db, o.customerId, bonus, "Thanks for rating", {
        orderId: o.id,
      });
    }
    await realtime.publish(r.id, ["staff"], {
      type: "order.updated",
      id: o.id,
    });
    return c.json({ ok: true, bonus });
  });

async function markPaid(
  deps: Deps,
  rid: string,
  o: OrderRow,
  ref: string,
  raw: unknown,
) {
  const { db } = deps;
  let settled = false;
  await db.transaction(async (tx) => {
    const changed = await tx
      .update(orders)
      .set({ paymentStatus: "paid", paymentRef: ref, updatedAt: new Date() })
      .where(and(eq(orders.id, o.id), eq(orders.paymentStatus, "pending")))
      .returning({ id: orders.id });
    if (!changed.length) return;
    settled = true;
    await tx.insert(payments).values({
      id: uid("pay"),
      restaurantId: rid,
      orderId: o.id,
      kind: "charge",
      provider: deps.payments.name,
      providerRef: ref,
      amount: o.total,
      status: "captured",
      raw,
    });
    if (o.customerId && o.earned) {
      const [already] = await tx
        .select({ id: pointsLedger.id })
        .from(pointsLedger)
        .where(
          and(
            eq(pointsLedger.orderId, o.id),
            eq(pointsLedger.reason, "Earned on order"),
          ),
        );
      if (!already)
        await movePoints(
          tx as unknown as Db,
          o.customerId,
          o.earned,
          "Earned on order",
          { orderId: o.id },
        );
    }
    const ops = await getOps(tx as unknown as Db, rid);
    if (!ops.manualFlow && o.stage === 0)
      await tx
        .update(orders)
        .set({
          stage: 1,
          times: { ...o.times, 1: deps.now() },
          updatedAt: new Date(),
        })
        .where(eq(orders.id, o.id));
  });
  if (!settled) return;
  await deps.realtime.publish(rid, topicsFor(o), {
    type: "order.created",
    id: o.id,
  });
}

/** Razorpay webhook: payment.captured settles orders whose browser confirmation never arrived. */
export const webhookRoutes = new Hono<AppEnv>().post("/razorpay", async (c) => {
  const raw = await c.req.text();
  const sig = c.req.header("x-razorpay-signature") ?? "";
  const deps = c.var.deps;
  if (!(await deps.payments.verifyWebhook(raw, sig)))
    throw forbidden("Bad signature");
  const ev = JSON.parse(raw) as {
    event: string;
    payload?: {
      payment?: {
        entity?: {
          id: string;
          order_id: string;
          amount?: number;
          currency?: string;
        };
      };
    };
  };
  const pmt = ev.payload?.payment?.entity;
  if (ev.event === "payment.captured" && pmt) {
    const [o] = await deps.db
      .select()
      .from(orders)
      .where(eq(orders.providerOrderId, pmt.order_id));
    if (o) {
      if (pmt.currency !== "INR" || pmt.amount !== o.total * 100)
        throw badRequest(
          "payment_amount_mismatch",
          "Captured payment does not match this order",
        );
      await markPaid(deps, o.restaurantId, o, pmt.id, ev);
    }
  }
  return c.json({ ok: true });
});

/* ------------------------------------------------------------------ admin routes */
async function staffUpdate(
  c: Context<AppEnv>,
  id: string,
  fn: (o: OrderRow) => Partial<OrderRow>,
  action: string,
  detail = "",
) {
  const { db, realtime } = c.var.deps;
  const r = c.var.restaurant;
  const o = await findOrder(db, r.id, id);
  const set = fn(o);
  await db
    .update(orders)
    .set({ ...set, updatedAt: new Date() })
    .where(eq(orders.id, o.id));
  await audit(c, action, o.id, detail);
  await realtime.publish(r.id, topicsFor(o), {
    type: "order.updated",
    id: o.id,
  });
  const [n] = await db.select().from(orders).where(eq(orders.id, o.id));
  return c.json({ order: await orderDto(db, n!) });
}

export const adminOrderRoutes = new Hono<AppEnv>()
  .use(requireStaff("orders"))
  .get("/", async (c) => {
    const { db, now } = c.var.deps;
    const days = Math.min(400, Number(c.req.query("days") ?? 90) || 90);
    const rows = await db
      .select()
      .from(orders)
      .where(
        and(
          eq(orders.restaurantId, c.var.restaurant.id),
          gte(orders.createdAt, new Date(now() - days * 86400000)),
        ),
      )
      .orderBy(desc(orders.createdAt))
      .limit(Math.min(5000, Number(c.req.query("limit") ?? 2000) || 2000));
    return c.json({ orders: await orderDtos(db, rows) });
  })
  .post("/:id/advance", async (c) => {
    const o = await findOrder(
      c.var.deps.db,
      c.var.restaurant.id,
      c.req.param("id"),
    );
    if (o.cancelledAt) throw conflict("cancelled", "This order is cancelled");
    if (o.paymentStatus === "pending")
      throw conflict("unpaid", "Waiting for payment");
    if (o.stage >= 4)
      throw conflict("complete", "This order is already complete");
    const stage = o.stage + 1;
    const now = c.var.deps.now();
    return staffUpdate(
      c,
      o.id,
      () => ({
        stage,
        times: { ...o.times, [stage]: now },
        ...(stage === 4
          ? { prepMins: Math.round((now - o.createdAt.getTime()) / 60000) }
          : {}),
      }),
      stage === 1 ? "Accepted order" : `Moved to ${FLOW[o.mode][stage]}`,
    );
  })
  .post("/:id/reject", async (c) => {
    const { reason } = await readBody(c, RejectInput);
    const r = c.var.restaurant;
    const o = await findOrder(c.var.deps.db, r.id, c.req.param("id"));
    if (o.stage > 0)
      throw conflict(
        "too_late",
        "Only new orders can be rejected. Cancel it instead.",
      );
    await cancelOrder(
      c.var.deps,
      r.id,
      o.id,
      reason,
      c.var.principal!.name ?? "Staff",
    );
    await audit(c, "Rejected order", o.id, reason);
    const [n] = await c.var.deps.db
      .select()
      .from(orders)
      .where(eq(orders.id, o.id));
    return c.json({ order: await orderDto(c.var.deps.db, n!) });
  })
  .post("/:id/cancel", async (c) => {
    const { reason } = await readBody(c, RejectInput);
    const r = c.var.restaurant;
    const o = await findOrder(c.var.deps.db, r.id, c.req.param("id"));
    if (o.stage >= 4)
      throw conflict(
        "complete",
        "A completed order is refunded, not cancelled",
      );
    await cancelOrder(
      c.var.deps,
      r.id,
      o.id,
      reason || "Cancelled by restaurant",
      c.var.principal!.name ?? "Staff",
    );
    await audit(c, "Cancelled order", o.id, reason);
    const [n] = await c.var.deps.db
      .select()
      .from(orders)
      .where(eq(orders.id, o.id));
    return c.json({ order: await orderDto(c.var.deps.db, n!) });
  })
  .post("/:id/rider", async (c) => {
    const { rider } = await readBody(c, RiderInput);
    return staffUpdate(
      c,
      c.req.param("id"),
      (o) => {
        if (o.mode !== "delivery")
          throw badRequest("not_delivery", "Riders are for delivery orders");
        return { rider };
      },
      "Assigned rider",
      rider,
    );
  })
  .post("/:id/refund", async (c) => {
    need(c, "refund");
    const { amount, reason } = await readBody(c, RefundInput);
    const { db, payments: pay, realtime, now } = c.var.deps;
    const r = c.var.restaurant;
    const o = await findOrder(db, r.id, c.req.param("id"));
    if (o.cancelledAt)
      throw conflict(
        "cancelled",
        "Cancelled orders are refunded automatically",
      );
    if (o.refund)
      throw conflict("already_refunded", "This order already has a refund");
    if (amount > o.total)
      throw badRequest("too_much", "Refund cannot exceed the order total");
    if (o.paymentStatus === "paid") {
      const claimed = await db
        .update(orders)
        .set({ paymentStatus: "refund_pending", updatedAt: new Date() })
        .where(
          and(
            eq(orders.id, o.id),
            eq(orders.paymentStatus, "paid"),
            isNull(orders.cancelledAt),
          ),
        )
        .returning({ id: orders.id });
      if (!claimed.length)
        throw conflict(
          "refund_in_progress",
          "Refund is already being processed",
        );
    }
    let providerRef: string | null = null;
    if (o.paymentStatus === "paid" && o.paymentRef) {
      try {
        const rf = await pay.refund(o.paymentRef, amount, reason);
        providerRef = rf.id;
      } catch (e) {
        await db
          .update(orders)
          .set({ paymentStatus: "paid", updatedAt: new Date() })
          .where(eq(orders.id, o.id));
        throw e;
      }
    }
    const refund = {
      amount,
      reason,
      at: now(),
      by: c.var.principal!.name ?? "Staff",
    };
    try {
      await db.transaction(async (tx) => {
        await tx.insert(payments).values({
          id: uid("pay"),
          restaurantId: r.id,
          orderId: o.id,
          kind: "refund",
          provider: o.paymentStatus === "paid" ? pay.name : "cash",
          providerRef,
          amount,
          status: "processed",
        });
        await tx
          .update(orders)
          .set({
            refund,
            paymentStatus:
              o.paymentStatus === "paid"
                ? amount >= o.total
                  ? "refunded"
                  : "partially_refunded"
                : o.paymentStatus,
            updatedAt: new Date(),
          })
          .where(eq(orders.id, o.id));
      });
    } catch (e) {
      if (o.paymentStatus === "paid")
        await db
          .update(orders)
          .set({ paymentStatus: "paid", updatedAt: new Date() })
          .where(eq(orders.id, o.id));
      throw e;
    }
    await audit(c, "Refunded", o.id, `₹${amount} · ${reason}`);
    await realtime.publish(r.id, topicsFor(o), {
      type: "order.updated",
      id: o.id,
    });
    const [n] = await db.select().from(orders).where(eq(orders.id, o.id));
    return c.json({ order: await orderDto(db, n!) });
  })
  /** A clearly marked test order for training and checking the kitchen flow. */
  .post("/test", async (c) => {
    const { db, realtime, now: clock } = c.var.deps;
    const r = c.var.restaurant;
    const { data: catalog } = await liveCatalog(db, r.id, r.liveVersion);
    const ops = await getOps(db, r.id);
    const menu = catalog.menu.filter((d) => d.active && !d.archived);
    if (!menu.length) throw conflict("empty_menu", "No active dishes");
    const pick = () => menu[Math.floor(Math.random() * menu.length)]!;
    const lines = priceLines(
      catalog,
      Array.from({ length: 1 + Math.floor(Math.random() * 3) }, () => {
        const d = pick();
        return {
          id: d.id,
          portion: Math.floor(Math.random() * d.portions.length),
          qty: 1,
        };
      }),
    );
    const modes = ["delivery", "delivery", "takeaway", "dinein"] as const;
    const mode = modes[Math.floor(Math.random() * modes.length)]!;
    const sub = lines.reduce((t, l) => t + l.unit * l.qty, 0);
    const bill = computeBill(catalog.settings, sub, null, mode);
    const now = clock();
    const id = await uniqueOrderId(db, r.orderPrefix);
    await db.transaction(async (tx) => {
      await tx.insert(orders).values({
        id,
        restaurantId: r.id,
        name: "Test guest (test)",
        phone: "9000000000",
        mode,
        addr: mode === "delivery" ? "Test address, Kishanganj" : "",
        pin: mode === "delivery" ? "855107" : "",
        stage: ops.manualFlow ? 0 : 1,
        times: ops.manualFlow ? { 0: now } : { 0: now, 1: now },
        sub: bill.sub,
        disc: 0,
        del: bill.del,
        pack: bill.pack,
        gst: bill.gst,
        billTotal: bill.total,
        total: bill.total,
        paymentMethod: "upi",
        paymentLabel: "UPI · test",
        paymentStatus: "cod",
        demo: true,
        trackToken: randomToken(18),
        day: today(r, now),
        createdAt: new Date(now),
      });
      await tx.insert(orderItems).values(
        lines.map((l, i) => ({
          orderId: id,
          line: i,
          dishId: l.id,
          name: l.name,
          category: catalog.menu.find((d) => d.id === l.id)!.cat,
          portion: l.portion,
          portionLabel: l.portionLabel,
          addons: l.addons,
          unit: l.unit,
          qty: l.qty,
        })),
      );
    });
    await audit(c, "Created test order", id);
    await realtime.publish(r.id, ["staff"], { type: "order.created", id });
    const [n] = await db.select().from(orders).where(eq(orders.id, id));
    return c.json({ order: await orderDto(db, n!) }, 201);
  });

export const FLOW_LABELS = FLOW;
