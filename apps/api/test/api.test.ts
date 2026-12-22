import { afterEach, describe, expect, it } from "vitest";
import { computeBill, payable } from "@ros/contracts";
import catalog from "../../../packages/db/seed/catalog.json" with { type: "json" };
import { DELIVERY, setup } from "./helpers.js";

type S = Awaited<ReturnType<typeof setup>>;
let s: S;
afterEach(async () => s?.close());

const biryani = catalog.menu.find((d) => d.portions.length > 1)! as unknown as {
  id: string;
  portions: [string, number][];
};
const line = (qty = 1, portion = 1) => ({
  id: biryani.id,
  portion,
  qty,
  addons: [],
});

describe("system", () => {
  it("health, docs and catalogue with ETag", async () => {
    s = await setup();
    expect((await s.req("GET", "/api/health")).json.ok).toBe(true);
    const doc = await s.req("GET", "/api/openapi.json");
    expect(Object.keys(doc.json.paths).length).toBeGreaterThan(40);
    const cat = await s.req("GET", "/api/v1/catalog");
    expect(cat.status).toBe(200);
    expect(cat.json.version).toBe(1);
    expect(cat.json.catalog.menu).toHaveLength(catalog.menu.length);
    const again = await s.req("GET", "/api/v1/catalog", undefined, {
      "if-none-match": cat.headers.get("etag")!,
    });
    expect(again.status).toBe(304);
    const av = await s.req("GET", "/api/v1/availability");
    expect(av.json.ops.paused).toBe(false);
    expect(av.json.dishes[biryani.id].soldOut).toBe(false);
    expect((await s.req("GET", "/api/v1/nope")).status).toBe(404);
  });
});

describe("guest account", () => {
  it("OTP sign-up, profile, addresses, favourites, export, erasure", async () => {
    s = await setup();
    const bad = await s.req("POST", "/api/v1/auth/otp/request", {
      phone: "12345",
    });
    expect(bad.status).toBe(400);
    const r = await s.req("POST", "/api/v1/auth/otp/request", {
      phone: "9876543210",
    });
    expect(r.json.devCode).toMatch(/^\d{6}$/);
    expect(
      (
        await s.req("POST", "/api/v1/auth/otp/verify", {
          phone: "9876543210",
          code: "000000" === r.json.devCode ? "111111" : "000000",
        })
      ).status,
    ).toBe(400);
    const v = await s.req("POST", "/api/v1/auth/otp/verify", {
      phone: "9876543210",
      code: r.json.devCode,
    });
    expect(v.json.status).toBe("needs_name");
    const reg = await s.req("POST", "/api/v1/auth/register", {
      ticket: v.json.ticket,
      name: "Aman Khan",
    });
    expect(reg.json.customer.points).toBe(50);
    const tok = reg.json.accessToken;
    const me = await s.req(
      "PATCH",
      "/api/v1/me",
      {
        addresses: [
          {
            id: "new1",
            label: "Home",
            addr: "House 12, Line Bazar Road",
            landmark: "",
            pin: "855107",
          },
        ],
        favs: [biryani.id],
      },
      s.auth(tok),
    );
    expect(me.json.customer.addresses).toHaveLength(1);
    expect(me.json.customer.favs).toEqual([biryani.id]);
    const ref = await s.req("POST", "/api/v1/auth/refresh");
    expect(ref.json.accessToken).toBeTruthy();
    const ex = await s.req("GET", "/api/v1/me/export", undefined, s.auth(tok));
    expect(ex.json.profile.phone).toBe("9876543210");
    expect(
      (await s.req("DELETE", "/api/v1/me", undefined, s.auth(tok))).json
        .deleted,
    ).toBe(true);
    expect(
      (await s.req("GET", "/api/v1/me", undefined, s.auth(tok))).status,
    ).toBe(404);
    expect((await s.req("POST", "/api/v1/auth/refresh")).status).toBe(401);
  });
  it("limits OTP requests per number", async () => {
    s = await setup();
    for (let i = 0; i < 3; i++)
      expect(
        (
          await s.req("POST", "/api/v1/auth/otp/request", {
            phone: "9123456780",
          })
        ).status,
      ).toBe(200);
    expect(
      (await s.req("POST", "/api/v1/auth/otp/request", { phone: "9123456780" }))
        .status,
    ).toBe(429);
  });
});

describe("orders", () => {
  it("prices on the server exactly like the checkout screen", async () => {
    s = await setup();
    const res = await s.req("POST", "/api/v1/orders", {
      ...DELIVERY,
      lines: [line(2)],
      coupon: "IMPERIAL10",
      tip: 30,
    });
    expect(res.status).toBe(201);
    const o = res.json.order;
    const sub = Number(biryani.portions[1]![1]) * 2;
    const cp = catalog.coupons.find((c) => c.code === "IMPERIAL10")!;
    const bill = computeBill(
      catalog.settings as any,
      sub,
      cp as any,
      "delivery",
    );
    expect(o.bill).toEqual(bill);
    expect(o.total).toBe(payable(bill, 0, 30, "delivery"));
    expect(o.coupon).toBe(sub >= cp.min ? "IMPERIAL10" : null);
    expect(o.payment.status).toBe("cod");
    expect(o.trackToken).toBeTruthy();
    expect(
      s.realtime.events.some((e) => e.event.type === "order.created"),
    ).toBe(true);
    // tracking: token required for guests
    expect((await s.req("GET", `/api/v1/orders/${o.id}`)).status).toBe(404);
    expect(
      (await s.req("GET", `/api/v1/orders/${o.id}?t=${o.trackToken}`)).json
        .order.id,
    ).toBe(o.id);
  });
  it("rejects stale prices, closed slots, paused ordering, areas and minimum order", async () => {
    s = await setup();
    const p1 = await s.req("POST", "/api/v1/orders", {
      ...DELIVERY,
      lines: [line()],
      expectedTotal: 1,
    });
    expect(p1.status).toBe(409);
    expect(p1.json.error.code).toBe("price_changed");
    expect(
      (
        await s.req("POST", "/api/v1/orders", {
          ...DELIVERY,
          pin: "800001",
          lines: [line()],
        })
      ).json.error.code,
    ).toBe("not_serviceable");
    const cheap = catalog.menu.find((d) => Number(d.portions[0]![1]) < 100)!;
    expect(
      (
        await s.req("POST", "/api/v1/orders", {
          ...DELIVERY,
          lines: [{ id: cheap.id, portion: 0, qty: 1 }],
        })
      ).json.error.code,
    ).toBe("min_order");
    expect(
      (
        await s.req("POST", "/api/v1/orders", {
          ...DELIVERY,
          lines: [{ id: "nope", portion: 0, qty: 1 }],
        })
      ).json.error.code,
    ).toBe("dish_unavailable");
    s.clock.t = Date.UTC(2026, 11, 16, 20, 0); // 1:30 AM IST
    expect(
      (await s.req("POST", "/api/v1/orders", { ...DELIVERY, lines: [line()] }))
        .json.error.code,
    ).toBe("closed");
    expect(
      (
        await s.req("POST", "/api/v1/orders", {
          ...DELIVERY,
          slot: "Tomorrow 1:00 PM",
          lines: [line()],
        })
      ).status,
    ).toBe(201);
    s.clock.t = Date.UTC(2026, 11, 16, 8, 0);
    const mgr = await s.staffLogin("s2", "2222");
    await s.req(
      "PATCH",
      "/api/v1/admin/operations/ops",
      { paused: true },
      s.auth(mgr),
    );
    expect(
      (await s.req("POST", "/api/v1/orders", { ...DELIVERY, lines: [line()] }))
        .json.error.code,
    ).toBe("ordering_paused");
  });
  it("idempotency key returns the same order", async () => {
    s = await setup();
    const a = await s.req(
      "POST",
      "/api/v1/orders",
      { ...DELIVERY, lines: [line()] },
      { "idempotency-key": "k1" },
    );
    const b = await s.req(
      "POST",
      "/api/v1/orders",
      { ...DELIVERY, lines: [line()] },
      { "idempotency-key": "k1" },
    );
    expect(b.status).toBe(200);
    expect(b.json.order.id).toBe(a.json.order.id);
  });
  it("idempotent replay resumes a pending card intent", async () => {
    s = await setup();
    const first = await s.req(
      "POST",
      "/api/v1/orders",
      { ...DELIVERY, payment: "upi", lines: [line()] },
      { "idempotency-key": "card-k1" },
    );
    expect(first.status).toBe(201);
    expect(first.json.payment.providerOrderId).toBeTruthy();
    const replay = await s.req(
      "POST",
      "/api/v1/orders",
      { ...DELIVERY, payment: "upi", lines: [line()] },
      { "idempotency-key": "card-k1" },
    );
    expect(replay.status).toBe(200);
    expect(replay.json.order.id).toBe(first.json.order.id);
    expect(replay.json.payment.providerOrderId).toBe(
      first.json.payment.providerOrderId,
    );
  });
  it("stock, sold-out switches and the kitchen flow", async () => {
    s = await setup();
    const chef = await s.staffLogin("s3", "3333");
    await s.req(
      "PUT",
      "/api/v1/admin/operations/stock",
      { items: { [biryani.id]: { open: 3, low: 1, waste: 0 } } },
      s.auth(chef),
    );
    const o = (
      await s.req("POST", "/api/v1/orders", { ...DELIVERY, lines: [line(2)] })
    ).json.order;
    const over = await s.req("POST", "/api/v1/orders", {
      ...DELIVERY,
      lines: [line(2)],
    });
    expect(over.json.error.code).toBe("insufficient_stock");
    expect(
      (await s.req("GET", "/api/v1/availability")).json.dishes[biryani.id].left,
    ).toBe(1);
    // kitchen accepts and moves the order through every stage
    for (let i = 0; i < 4; i++)
      expect(
        (
          await s.req(
            "POST",
            `/api/v1/admin/orders/${o.id}/advance`,
            {},
            s.auth(chef),
          )
        ).status,
      ).toBe(200);
    const done = (
      await s.req("GET", `/api/v1/orders/${o.id}?t=${o.trackToken}`)
    ).json.order;
    expect(done.stage).toBe(4);
    expect(Object.keys(done.times)).toHaveLength(5);
    expect(
      s.realtime.events.some(
        (e) =>
          e.topics.includes(`order:${o.id}`) &&
          e.event.type === "order.updated",
      ),
    ).toBe(true);
    // manual sold-out
    await s.req(
      "PATCH",
      "/api/v1/admin/operations/ops",
      { soldOut: { [biryani.id]: true } },
      s.auth(chef),
    );
    expect(
      (await s.req("POST", "/api/v1/orders", { ...DELIVERY, lines: [line(1)] }))
        .json.error.code,
    ).toBe("sold_out");
    // kitchen cannot pause ordering or publish
    expect(
      (
        await s.req(
          "PATCH",
          "/api/v1/admin/operations/ops",
          { paused: true },
          s.auth(chef),
        )
      ).status,
    ).toBe(403);
    expect(
      (await s.req("POST", "/api/v1/admin/catalog/publish", {}, s.auth(chef)))
        .status,
    ).toBe(403);
  });
  it("card payment: pending until confirmed, points earned, cancelled with refund and reversal", async () => {
    s = await setup();
    const tok = await s.guestLogin("9876543210");
    const res = await s.req(
      "POST",
      "/api/v1/orders",
      {
        ...DELIVERY,
        lines: [line(2)],
        payment: "upi",
        paymentLabel: "UPI · Google Pay",
        usePoints: true,
      },
      s.auth(tok),
    );
    const o = res.json.order;
    expect(o.payment.status).toBe("pending");
    expect(o.redeemed).toBeGreaterThan(0);
    expect(res.json.payment.providerOrderId).toBe(`mock_${o.id}`);
    expect(
      (
        await s.req(
          "POST",
          `/api/v1/admin/orders/${o.id}/advance`,
          {},
          s.auth(await s.staffLogin("s3", "3333")),
        )
      ).json.error.code,
    ).toBe("unpaid");
    const bad = await s.req(
      "POST",
      `/api/v1/orders/${o.id}/payment/confirm`,
      {
        providerOrderId: `mock_${o.id}`,
        providerPaymentId: "pay_1",
        signature: "forged",
      },
      s.auth(tok),
    );
    expect(bad.status).toBe(400);
    const ok = await s.req(
      "POST",
      `/api/v1/orders/${o.id}/payment/confirm`,
      {
        providerOrderId: `mock_${o.id}`,
        providerPaymentId: "pay_1",
        signature: "mock_ok",
      },
      s.auth(tok),
    );
    expect(ok.json.order.payment.status).toBe("paid");
    const me = (await s.req("GET", "/api/v1/me", undefined, s.auth(tok))).json
      .customer;
    expect(me.points).toBe(50 - o.redeemed + o.earned);
    const cancel = await s.req(
      "POST",
      `/api/v1/orders/${o.id}/cancel`,
      {},
      s.auth(tok),
    );
    expect(cancel.json.order.cancelled).toBe(true);
    expect(cancel.json.order.payment.status).toBe("refunded");
    expect(
      (await s.req("GET", "/api/v1/me", undefined, s.auth(tok))).json.customer
        .points,
    ).toBe(50);
  });
  it("coupons: first order only and usage limits", async () => {
    s = await setup();
    const first = catalog.coupons.find((c) => c.firstOrder)!;
    const big = { ...DELIVERY, lines: [line(4)] };
    const a = await s.req("POST", "/api/v1/orders", {
      ...big,
      coupon: first.code,
    });
    expect(a.json.order.coupon).toBe(first.code);
    const chk = await s.req("POST", "/api/v1/coupons/check", {
      code: first.code,
      sub: 1000,
    });
    expect(chk.json.ok).toBe(true);
    const b = await s.req("POST", "/api/v1/orders", {
      ...big,
      coupon: first.code,
    });
    expect(b.json.order.coupon).toBeNull();
    expect(b.json.order.bill.disc).toBe(0);
  });
  it("blocked accounts cannot order; staff refund and rider", async () => {
    s = await setup();
    const tok = await s.guestLogin("9876543210");
    const mgr = await s.staffLogin("s2", "2222");
    const o = (
      await s.req(
        "POST",
        "/api/v1/orders",
        { ...DELIVERY, lines: [line()] },
        s.auth(tok),
      )
    ).json.order;
    expect(
      (
        await s.req(
          "POST",
          `/api/v1/admin/orders/${o.id}/rider`,
          { rider: "Arif" },
          s.auth(mgr),
        )
      ).json.order.rider,
    ).toBe("Arif");
    const rf = await s.req(
      "POST",
      `/api/v1/admin/orders/${o.id}/refund`,
      { amount: 50, reason: "Late delivery" },
      s.auth(mgr),
    );
    expect(rf.json.order.refund.amount).toBe(50);
    const users = (
      await s.req("GET", "/api/v1/admin/customers", undefined, s.auth(mgr))
    ).json.users;
    const id = users["9876543210"].id;
    await s.req(
      "PATCH",
      `/api/v1/admin/customers/${id}`,
      { blocked: true },
      s.auth(mgr),
    );
    const blocked = await s.req("POST", "/api/v1/orders", {
      ...DELIVERY,
      lines: [line()],
    });
    expect(blocked.status).toBe(403);
    const pts = await s.req(
      "POST",
      `/api/v1/admin/customers/${id}/points`,
      { delta: 25, reason: "Goodwill" },
      s.auth(mgr),
    );
    expect(pts.status).toBe(200);
  });
  it("rating after completion adds points once", async () => {
    s = await setup();
    const tok = await s.guestLogin("9876543210");
    const chef = await s.staffLogin("s3", "3333");
    const o = (
      await s.req(
        "POST",
        "/api/v1/orders",
        { ...DELIVERY, lines: [line()] },
        s.auth(tok),
      )
    ).json.order;
    expect(
      (
        await s.req(
          "POST",
          `/api/v1/orders/${o.id}/rating`,
          { rating: 5 },
          s.auth(tok),
        )
      ).status,
    ).toBe(409);
    for (let i = 0; i < 4; i++)
      await s.req(
        "POST",
        `/api/v1/admin/orders/${o.id}/advance`,
        {},
        s.auth(chef),
      );
    expect(
      (
        await s.req(
          "POST",
          `/api/v1/orders/${o.id}/rating`,
          { rating: 5, feedback: "Superb" },
          s.auth(tok),
        )
      ).json.bonus,
    ).toBe(10);
    expect(
      (
        await s.req(
          "POST",
          `/api/v1/orders/${o.id}/rating`,
          { rating: 5 },
          s.auth(tok),
        )
      ).status,
    ).toBe(409);
  });
});

describe("staff and content", () => {
  it("PIN lockout and two-step sign-in", async () => {
    s = await setup();
    for (let i = 0; i < 5; i++)
      expect(
        (
          await s.req("POST", "/api/v1/admin/auth/login", {
            staffId: "s2",
            pin: "9999",
          })
        ).status,
      ).toBe(401);
    expect(
      (
        await s.req("POST", "/api/v1/admin/auth/login", {
          staffId: "s2",
          pin: "2222",
        })
      ).status,
    ).toBe(423);
    const step = await s.req("POST", "/api/v1/admin/auth/login", {
      staffId: "s1",
      pin: "1111",
    });
    expect(step.json.status).toBe("2fa");
    expect(
      (
        await s.req("POST", "/api/v1/admin/auth/2fa", {
          challenge: step.json.challenge,
          code: "000000",
        })
      ).status,
    ).toBe(401);
    const ok = await s.req("POST", "/api/v1/admin/auth/2fa", {
      challenge: step.json.challenge,
      code: step.json.devCode,
    });
    expect(ok.json.staff.role).toBe("owner");
    const dir = await s.req("GET", "/api/v1/admin/auth/directory");
    expect(dir.json.staff[0]).not.toHaveProperty("pinHash");
  });
  it("draft, optimistic concurrency, publish, rollback and role rules", async () => {
    s = await setup();
    const editor = await s.staffLogin("s5", "5555");
    const mgr = await s.staffLogin("s2", "2222");
    const d = (
      await s.req(
        "GET",
        "/api/v1/admin/catalog/draft",
        undefined,
        s.auth(editor),
      )
    ).json;
    const next = structuredClone(d.data);
    next.menu[0].portions[0][1] = 999;
    const saved = await s.req(
      "PUT",
      "/api/v1/admin/catalog/draft",
      {
        data: next,
        baseEtag: d.etag,
        audit: { action: "Edited dish", target: next.menu[0].name },
      },
      s.auth(editor),
    );
    expect(saved.status).toBe(200);
    const stale = await s.req(
      "PUT",
      "/api/v1/admin/catalog/draft",
      { data: next, baseEtag: d.etag },
      s.auth(mgr),
    );
    expect(stale.status).toBe(409);
    const invalid = structuredClone(next);
    invalid.menu[0].cat = "missing";
    expect(
      (
        await s.req(
          "PUT",
          "/api/v1/admin/catalog/draft",
          { data: invalid },
          s.auth(editor),
        )
      ).status,
    ).toBe(400);
    expect(
      (await s.req("POST", "/api/v1/admin/catalog/publish", {}, s.auth(editor)))
        .status,
    ).toBe(403);
    expect(
      (
        await s.req(
          "GET",
          "/api/v1/catalog?preview=1",
          undefined,
          s.auth(editor),
        )
      ).json.catalog.menu[0].portions[0][1],
    ).toBe(999);
    expect(
      (await s.req("GET", "/api/v1/catalog")).json.catalog.menu[0]
        .portions[0][1],
    ).not.toBe(999);
    const pub = await s.req(
      "POST",
      "/api/v1/admin/catalog/publish",
      { note: "Price update" },
      s.auth(mgr),
    );
    expect(pub.json.n).toBe(2);
    expect(
      (await s.req("GET", "/api/v1/catalog")).json.catalog.menu[0]
        .portions[0][1],
    ).toBe(999);
    expect(
      s.realtime.events.some(
        (e) =>
          e.event.type === "catalog.published" && e.topics.includes("public"),
      ),
    ).toBe(true);
    const rb = await s.req(
      "POST",
      "/api/v1/admin/catalog/rollback",
      { n: 1 },
      s.auth(mgr),
    );
    expect(rb.json.n).toBe(3);
    expect(
      (await s.req("GET", "/api/v1/catalog")).json.catalog.menu[0]
        .portions[0][1],
    ).not.toBe(999);
    const owner = await s.staffLogin("s1", "1111");
    const audit = (
      await s.req("GET", "/api/v1/admin/staff/audit", undefined, s.auth(owner))
    ).json.audit;
    expect(audit.map((a: any) => a.action)).toEqual(
      expect.arrayContaining([
        "Edited dish",
        "Published",
        "Rolled back",
        "Signed in",
      ]),
    );
  });
  it("bootstrap is filtered by role; staff management protects the last owner", async () => {
    s = await setup();
    const chef = await s.staffLogin("s3", "3333");
    const b = (
      await s.req(
        "GET",
        "/api/v1/admin/console/bootstrap",
        undefined,
        s.auth(chef),
      )
    ).json;
    expect(b.staff).toEqual([]);
    expect(b.users).toEqual({});
    const owner = await s.staffLogin("s1", "1111");
    const ob = (
      await s.req(
        "GET",
        "/api/v1/admin/console/bootstrap",
        undefined,
        s.auth(owner),
      )
    ).json;
    expect(ob.staff).toHaveLength(5);
    expect(
      (
        await s.req(
          "PATCH",
          "/api/v1/admin/staff/s1",
          { name: "Owner", role: "manager", active: true, twofa: true },
          s.auth(owner),
        )
      ).status,
    ).toBe(409);
    const add = await s.req(
      "POST",
      "/api/v1/admin/staff",
      { name: "New Cashier", role: "cashier", pin: "6060", twofa: true },
      s.auth(owner),
    );
    expect(add.json.totp.uri).toMatch(/^otpauth:\/\/totp\//);
    expect(
      (
        await s.req(
          "POST",
          "/api/v1/admin/staff",
          { name: "X", role: "cashier", pin: "6061" },
          s.auth(chef),
        )
      ).status,
    ).toBe(403);
  });
});

describe("bookings, reports, campaigns, realtime", () => {
  it("bookings flow from guest to staff and back", async () => {
    s = await setup();
    const b = await s.req("POST", "/api/v1/bookings", {
      kind: "table",
      name: "Aman Khan",
      phone: "9876543210",
      date: "2026-12-20",
      time: "20:00",
      guests: 4,
    });
    expect(b.status).toBe(201);
    expect(
      (
        await s.req("POST", "/api/v1/bookings", {
          kind: "table",
          name: "A B",
          phone: "9876543210",
          date: "2026-12-01",
          time: "20:00",
          guests: 4,
        })
      ).status,
    ).toBe(400);
    const desk = await s.staffLogin("s4", "4444");
    const p = await s.req(
      "PATCH",
      `/api/v1/admin/bookings/${b.json.booking.id}`,
      { status: "Confirmed" },
      s.auth(desk),
    );
    expect(p.json.booking.status).toBe("Confirmed");
    const tok = await s.guestLogin("9876543210");
    const me = (await s.req("GET", "/api/v1/me", undefined, s.auth(tok))).json
      .customer;
    expect(me.bookings[0].status).toBe("Confirmed");
    expect(me.bookings[0].id).toBe(b.json.booking.id);
  });
  it("reports match the orders and export CSV safely", async () => {
    s = await setup();
    await s.req("POST", "/api/v1/orders", {
      ...DELIVERY,
      name: '=HYPERLINK("x")',
      lines: [line(2)],
    });
    await s.req("POST", "/api/v1/orders", {
      ...DELIVERY,
      mode: "takeaway",
      addr: "",
      pin: "",
      lines: [line(1)],
    });
    const mgr = await s.staffLogin("s2", "2222");
    const r = (
      await s.req(
        "GET",
        "/api/v1/admin/reports/summary?from=2026-12-16&to=2026-12-16",
        undefined,
        s.auth(mgr),
      )
    ).json;
    expect(r.n).toBe(2);
    expect(r.items[0].qty).toBe(3);
    expect(r.modes).toEqual({ delivery: 1, takeaway: 1 });
    expect(r.heat[3][13]).toBe(2); // Wednesday, 1 PM local
    const csv = await s.req(
      "GET",
      "/api/v1/admin/reports/export/orders?from=2026-12-16&to=2026-12-16",
      undefined,
      s.auth(mgr),
    );
    expect(String(csv.json)).toContain("'=HYPERLINK");
    const chef = await s.staffLogin("s3", "3333");
    expect(
      (
        await s.req(
          "GET",
          "/api/v1/admin/reports/summary?from=2026-12-16&to=2026-12-16",
          undefined,
          s.auth(chef),
        )
      ).status,
    ).toBe(403);
  });
  it("campaign audiences count only consenting guests", async () => {
    s = await setup();
    await s.guestLogin("9876543210");
    const mgr = await s.staffLogin("s2", "2222");
    const c = await s.req(
      "POST",
      "/api/v1/admin/campaigns",
      { seg: "lead", channel: "WhatsApp", msg: "Hello {name}" },
      s.auth(mgr),
    );
    expect(c.status).toBe(201);
    const list = (
      await s.req("GET", "/api/v1/admin/campaigns", undefined, s.auth(mgr))
    ).json.campaigns;
    expect(list[0].n).toBe(1);
  });
  it("realtime topics require the right credentials", async () => {
    s = await setup();
    expect((await s.req("GET", "/api/v1/realtime?topics=public")).status).toBe(
      426,
    );
    expect(
      (
        await s.req("GET", "/api/v1/realtime?topics=staff", undefined, {
          upgrade: "websocket",
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await s.req("GET", "/api/v1/realtime?topics=public", undefined, {
          upgrade: "websocket",
        })
      ).status,
    ).toBe(200);
    const o = (
      await s.req("POST", "/api/v1/orders", { ...DELIVERY, lines: [line()] })
    ).json.order;
    expect(
      (
        await s.req("GET", `/api/v1/realtime?topics=order:${o.id}`, undefined, {
          upgrade: "websocket",
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await s.req(
          "GET",
          `/api/v1/realtime?topics=order:${o.id}&t=${o.trackToken}`,
          undefined,
          {
            upgrade: "websocket",
          },
        )
      ).status,
    ).toBe(200);
  });
  it("blocks cross-site writes", async () => {
    s = await setup();
    const r = await s.req(
      "POST",
      "/api/v1/auth/otp/request",
      { phone: "9876543210" },
      { origin: "https://evil.example" },
    );
    expect(r.status).toBe(403);
  });
});
