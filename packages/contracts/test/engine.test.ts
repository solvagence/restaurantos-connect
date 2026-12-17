import { describe, expect, it } from "vitest";
import {
  computeBill,
  couponIssue,
  dayKey,
  dishAvailability,
  maxRedeem,
  minuteOfDay,
  openStatus,
  payable,
  priceLines,
  pointsEarned,
  serviceable,
} from "../src/index.js";
import type { Catalog, Settings } from "../src/index.js";

const settings: Settings = {
  minOrder: 199,
  deliveryFee: 40,
  freeDeliveryAbove: 499,
  packaging: 20,
  gstPct: 5,
  open: "11:00",
  close: "23:30",
  pins: ["8551"],
  phone: "",
  whatsapp: "",
  address: "",
  earnPct: 5,
  redeemCapPct: 20,
  welcome: 50,
};
const catalog = {
  menu: [
    {
      id: "a",
      cat: "c",
      name: "A",
      desc: "",
      image: null,
      portions: [
        ["Half", 200],
        ["Full", 350],
      ],
      veg: false,
      spice: 1,
      tags: [],
      active: true,
      archived: false,
      order: 0,
    },
    {
      id: "b",
      cat: "c",
      name: "B",
      desc: "",
      image: null,
      portions: [["One", 100]],
      veg: true,
      spice: 0,
      tags: [],
      active: false,
      archived: false,
      order: 1,
    },
  ],
  categories: [{ id: "c", label: "C", active: true, order: 0 }],
  coupons: [],
  offers: [],
  announcements: [],
  addons: [{ id: "raita", name: "Raita", price: 30, veg: true, active: true }],
  settings,
} as unknown as Catalog;

describe("pricing", () => {
  it("prices lines with add-ons and merges duplicates", () => {
    const l = priceLines(catalog, [
      { id: "a", portion: 1, addons: ["raita"], qty: 1 },
      { id: "a", portion: 1, addons: ["raita"], qty: 2 },
    ]);
    expect(l).toHaveLength(1);
    expect(l[0]!.unit).toBe(380);
    expect(l[0]!.qty).toBe(3);
  });
  it("rejects inactive dishes, bad portions and add-ons", () => {
    expect(() =>
      priceLines(catalog, [{ id: "b", portion: 0, qty: 1 }]),
    ).toThrow(/not available/);
    expect(() =>
      priceLines(catalog, [{ id: "a", portion: 5, qty: 1 }]),
    ).toThrow(/Portion/);
    expect(() =>
      priceLines(catalog, [{ id: "a", portion: 0, addons: ["x"], qty: 1 }]),
    ).toThrow(/Add-on/);
  });
  it("matches the checkout arithmetic", () => {
    const pct = {
      code: "IMPERIAL10",
      label: "",
      type: "pct" as const,
      value: 10,
      min: 399,
      active: true,
      from: "",
      to: "",
      limit: 0,
      firstOrder: false,
    };
    const b = computeBill(settings, 400, pct, "delivery");
    expect(b).toEqual({
      sub: 400,
      disc: 40,
      del: 40,
      pack: 20,
      gst: 18,
      total: 438,
    });
    const t = computeBill(settings, 400, pct, "takeaway");
    expect(t.del).toBe(0);
    expect(t.total).toBe(398);
    expect(computeBill(settings, 600, null, "delivery").del).toBe(0);
    expect(maxRedeem(settings, b, 1000)).toBe(72);
    expect(payable(b, 72, 30, "delivery")).toBe(396);
    expect(payable(t, 0, 30, "takeaway")).toBe(398);
    expect(pointsEarned(settings, 396)).toBe(19);
  });
});

describe("rules", () => {
  it("coupons", () => {
    const c = {
      code: "X",
      label: "",
      type: "flat" as const,
      value: 100,
      min: 300,
      active: true,
      from: "2026-01-01",
      to: "2026-12-31",
      limit: 2,
      firstOrder: true,
    };
    const base = {
      today: "2026-06-01",
      sub: 500,
      usedTotal: 0,
      customerHasOrders: false,
    };
    expect(couponIssue(c, base)).toBeNull();
    expect(couponIssue(c, { ...base, today: "2027-01-01" })).toBe("expired");
    expect(couponIssue(c, { ...base, customerHasOrders: true })).toBe("first");
    expect(couponIssue(c, { ...base, usedTotal: 2 })).toBe("limit");
    expect(couponIssue(c, { ...base, sub: 200 })).toBe("min");
    expect(couponIssue(undefined, base)).toBe("invalid");
  });
  it("time zone, hours, area and stock", () => {
    const t = Date.UTC(2026, 11, 16, 20, 0); // 01:30 IST next day
    expect(dayKey(t, "Asia/Kolkata")).toBe("2026-12-17");
    expect(minuteOfDay(t, "Asia/Kolkata")).toBe(90);
    expect(openStatus(settings, false, t, "Asia/Kolkata").open).toBe(false);
    expect(
      openStatus(settings, false, Date.UTC(2026, 11, 16, 7, 0), "Asia/Kolkata")
        .open,
    ).toBe(true);
    expect(serviceable("855107", ["8551"])).toBe(true);
    expect(serviceable("800001", ["8551"])).toBe(false);
    const ctx = {
      stock: { a: { open: 5, openDay: "2026-12-17" } },
      sold: { a: 5 },
      manualSoldOut: {},
      today: "2026-12-17",
      minute: 600,
    };
    expect(dishAvailability({ id: "a" }, ctx)).toEqual({
      left: 0,
      later: null,
      soldOut: true,
    });
    expect(
      dishAvailability(
        { id: "a", sched: { from: "18:00", to: "23:00" } },
        { ...ctx, sold: {} },
      ).later,
    ).toBe("18:00");
  });
});
