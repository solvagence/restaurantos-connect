// Business rules shared by the API (authoritative) and the browser (display).
// The server always recomputes with these functions; the browser uses them so what a guest sees
// is exactly what they are charged.
import type { Catalog, Coupon, Dish, Settings } from "./catalog.js";
import type { OrderMode } from "./common.js";

export const DEFAULT_TZ = "Asia/Kolkata";

/* ------------------------------------------------------------------ restaurant-local time */
const fmtCache = new Map<string, Intl.DateTimeFormat>();
function parts(ms: number, tz: string) {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    fmtCache.set(tz, f);
  }
  const o: Record<string, string> = {};
  for (const p of f.formatToParts(new Date(ms))) o[p.type] = p.value;
  return o;
}
/** Calendar day (YYYY-MM-DD) in the restaurant's time zone. */
export const dayKey = (ms: number = Date.now(), tz: string = DEFAULT_TZ) => {
  const p = parts(ms, tz);
  return `${p.year}-${p.month}-${p.day}`;
};
/** Minutes since local midnight in the restaurant's time zone. */
export const minuteOfDay = (
  ms: number = Date.now(),
  tz: string = DEFAULT_TZ,
) => {
  const p = parts(ms, tz);
  return Number(p.hour) * 60 + Number(p.minute);
};
export const toMin = (hhmm: string) => {
  const [h = 0, m = 0] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

/* ------------------------------------------------------------------ opening hours and area */
export function openStatus(
  settings: Pick<Settings, "open" | "close">,
  paused: boolean,
  ms = Date.now(),
  tz = DEFAULT_TZ,
) {
  const m = minuteOfDay(ms, tz);
  const o = toMin(settings.open);
  const c = toMin(settings.close);
  const open = m >= o && m < c;
  return {
    open: open && !paused,
    paused,
    closingSoon: open && !paused && c - m <= 45,
  };
}
export const serviceable = (pin: string, pins: string[]) =>
  /^\d{6}$/.test(pin) && pins.some((p) => pin.startsWith(p));

/* ------------------------------------------------------------------ stock and availability */
export interface StockEntry {
  open: number | "" | null;
  low?: number;
  waste?: number;
  openDay?: string;
  wasteDay?: string;
}
export type StockMap = Record<string, StockEntry>;
export type SoldMap = Record<string, number>;

/** Portions left today, or null when the dish is not stock-tracked today. */
export function remaining(
  id: string,
  stock: StockMap,
  sold: SoldMap,
  today: string,
): number | null {
  const s = stock[id];
  if (!s || s.open === "" || s.open === null || s.open === undefined)
    return null;
  if (s.openDay && s.openDay !== today) return null;
  const waste = s.wasteDay === today ? s.waste || 0 : 0;
  return Math.max(0, Number(s.open) - (sold[id] || 0) - waste);
}

export interface Availability {
  soldOut: boolean;
  left: number | null;
  /** HH:MM when a timed dish becomes available, if it is outside its window now. */
  later: string | null;
}
export function dishAvailability(
  d: Pick<Dish, "id" | "sched">,
  ctx: {
    stock: StockMap;
    sold: SoldMap;
    manualSoldOut: Record<string, boolean>;
    today: string;
    minute: number;
  },
): Availability {
  const left = remaining(d.id, ctx.stock, ctx.sold, ctx.today);
  const sch = d.sched && d.sched.from && d.sched.to ? d.sched : null;
  const outside = sch
    ? ctx.minute < toMin(sch.from) || ctx.minute >= toMin(sch.to)
    : false;
  return {
    left,
    later: outside && sch ? sch.from : null,
    soldOut: !!ctx.manualSoldOut[d.id] || left === 0 || outside,
  };
}

/* ------------------------------------------------------------------ coupons */
export type CouponIssue =
  | "invalid"
  | "inactive"
  | "not_started"
  | "expired"
  | "first"
  | "limit"
  | "min";
export function couponIssue(
  c: Coupon | undefined,
  ctx: {
    today: string;
    sub: number;
    usedTotal: number;
    customerHasOrders: boolean;
  },
): CouponIssue | null {
  if (!c) return "invalid";
  if (!c.active) return "inactive";
  if (c.from && c.from > ctx.today) return "not_started";
  if (c.to && c.to < ctx.today) return "expired";
  if (c.firstOrder && ctx.customerHasOrders) return "first";
  if (c.limit && ctx.usedTotal >= c.limit) return "limit";
  if (ctx.sub < c.min) return "min";
  return null;
}
export const couponDiscount = (c: Coupon, sub: number) =>
  sub >= c.min
    ? c.type === "pct"
      ? Math.round((sub * c.value) / 100)
      : Math.min(c.value, sub)
    : 0;

/* ------------------------------------------------------------------ pricing */
export interface CartLine {
  id: string;
  portion: number;
  addons?: string[];
  qty: number;
}
export interface PricedLine {
  key: string;
  id: string;
  name: string;
  portion: number;
  portionLabel: string;
  addons: string[];
  unit: number;
  qty: number;
}
export interface Bill {
  sub: number;
  disc: number;
  del: number;
  pack: number;
  gst: number;
  /** Food after discount + delivery (delivery orders only) + packaging + GST. */
  total: number;
}
export class PricingError extends Error {
  constructor(
    public code: string,
    message: string,
    public detail?: unknown,
  ) {
    super(message);
  }
}

export const lineKey = (l: CartLine) =>
  `${l.id}|${l.portion}|${[...(l.addons || [])].sort().join(",")}`;

/** Price cart lines against the published catalogue. Throws PricingError on unknown or invalid lines. */
export function priceLines(catalog: Catalog, lines: CartLine[]): PricedLine[] {
  const dishes = new Map(catalog.menu.map((d) => [d.id, d]));
  const cats = new Map(catalog.categories.map((c) => [c.id, c]));
  const addons = new Map(
    catalog.addons.filter((a) => a.active !== false).map((a) => [a.id, a]),
  );
  const merged = new Map<string, CartLine>();
  for (const l of lines) {
    const k = lineKey(l);
    const ex = merged.get(k);
    merged.set(
      k,
      ex
        ? { ...ex, qty: ex.qty + l.qty }
        : { ...l, addons: [...(l.addons || [])].sort() },
    );
  }
  return [...merged.values()].map((l) => {
    const d = dishes.get(l.id);
    if (!d || !d.active || d.archived || !cats.get(d.cat)?.active)
      throw new PricingError(
        "dish_unavailable",
        `Dish ${l.id} is not available`,
        { id: l.id },
      );
    const p = d.portions[l.portion];
    if (!p)
      throw new PricingError(
        "bad_portion",
        `Portion ${l.portion} does not exist for ${d.name}`,
        { id: l.id },
      );
    if (!Number.isInteger(l.qty) || l.qty < 1 || l.qty > 50)
      throw new PricingError(
        "bad_quantity",
        "Quantity must be between 1 and 50",
        { id: l.id },
      );
    const ad = (l.addons || []).map((a) => {
      const x = addons.get(a);
      if (!x)
        throw new PricingError(
          "addon_unavailable",
          `Add-on ${a} is not available`,
          { id: a },
        );
      return x;
    });
    return {
      key: lineKey(l),
      id: d.id,
      name: d.name,
      portion: l.portion,
      portionLabel: p[0],
      addons: ad.map((a) => a.id),
      unit: p[1] + ad.reduce((s, a) => s + a.price, 0),
      qty: l.qty,
    };
  });
}

/** The bill. Same arithmetic as the cart and checkout screens. */
export function computeBill(
  settings: Settings,
  sub: number,
  coupon: Coupon | null,
  mode: OrderMode,
): Bill {
  const disc = coupon ? couponDiscount(coupon, sub) : 0;
  const net = sub - disc;
  const delAny =
    sub === 0 || net >= settings.freeDeliveryAbove ? 0 : settings.deliveryFee;
  const del = mode === "delivery" ? delAny : 0;
  const pack = sub ? settings.packaging : 0;
  const gst = Math.round((net * settings.gstPct) / 100);
  return { sub, disc, del, pack, gst, total: net + del + pack + gst };
}

/** Most Crown Points a guest may use on this bill. */
export const maxRedeem = (settings: Settings, bill: Bill, points: number) =>
  Math.max(
    0,
    Math.min(
      points,
      Math.floor(((bill.sub - bill.disc) * settings.redeemCapPct) / 100),
    ),
  );

/** Amount payable: bill total less points used, plus a rider tip on delivery. */
export const payable = (
  bill: Bill,
  redeemed: number,
  tip: number,
  mode: OrderMode,
) => bill.total - redeemed + (mode === "delivery" ? tip : 0);

export const pointsEarned = (settings: Settings, total: number) =>
  Math.floor((total * settings.earnPct) / 100);

export const TIP_OPTIONS = [0, 20, 30, 50] as const;
