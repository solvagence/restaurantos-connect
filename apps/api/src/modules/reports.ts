// Reports computed in Postgres: same figures as the console's report screens, plus CSV exports.
import { Hono, type Context } from "hono";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { ISODate } from "@ros/contracts";
import type { AppEnv } from "../env.js";
import { audit } from "../lib/audit.js";
import { toCSV } from "../lib/csv.js";
import { badRequest } from "../lib/errors.js";
import { today } from "../lib/time.js";
import { readQuery } from "../lib/validate.js";
import { requireStaff } from "../middleware/core.js";

const Range = z
  .object({ from: ISODate, to: ISODate })
  .refine((r) => r.from <= r.to, "from must be before to");

type Rows<T> = T[];
const rows = <T>(r: unknown): Rows<T> =>
  Array.isArray(r) ? (r as T[]) : ((r as { rows: T[] }).rows ?? []);

const payGroup = sql`case
  when lower(payment_label) like '%upi%' then 'UPI'
  when lower(payment_label) like '%card%' then 'Card'
  when lower(payment_label) like '%cash%' or payment_method = 'cod' then 'Cash'
  when lower(payment_label) like '%net%' then 'Netbanking'
  else 'Other' end`;

export async function summary(c: Context<AppEnv>, from: string, to: string) {
  const { db } = c.var.deps;
  const r = c.var.restaurant;
  const tz = r.timezone;
  const base = sql`restaurant_id = ${r.id} and day between ${from} and ${to} and payment_status <> 'pending' and payment_status <> 'failed'`;
  const ok = sql`${base} and cancelled_at is null`;
  const [tot] = rows<Record<string, number | null>>(
    await db.execute(sql`select
      count(*) filter (where cancelled_at is null)::int as n,
      count(*)::int as "all",
      coalesce(sum(total) filter (where cancelled_at is null), 0)::int as revenue,
      coalesce(sum(sub) filter (where cancelled_at is null), 0)::int as gross,
      coalesce(sum(disc) filter (where cancelled_at is null), 0)::int as disc,
      coalesce(sum(gst) filter (where cancelled_at is null), 0)::int as gst,
      coalesce(sum(del) filter (where cancelled_at is null), 0)::int as del,
      coalesce(sum(pack) filter (where cancelled_at is null), 0)::int as pack,
      avg(prep_mins) filter (where cancelled_at is null and prep_mins is not null)::float as "prepAvg",
      count(distinct phone) filter (where cancelled_at is null)::int as customers
      from orders where ${base}`),
  );
  const [rep] = rows<{ repeat: number }>(
    await db.execute(
      sql`select count(*)::int as repeat from (select phone from orders where ${ok} group by phone having count(*) > 1) x`,
    ),
  );
  const items = rows<{ id: string; name: string; qty: number; rev: number }>(
    await db.execute(sql`select i.dish_id as id, max(i.name) as name, sum(i.qty)::int as qty, sum(i.qty * i.unit)::int as rev
      from order_items i join orders o on o.id = i.order_id where o.restaurant_id = ${r.id}
      and o.day between ${from} and ${to} and o.cancelled_at is null and o.payment_status not in ('pending','failed')
      group by i.dish_id order by rev desc`),
  );
  const cats = rows<{ cat: string; rev: number }>(
    await db.execute(sql`select i.category as cat, sum(i.qty * i.unit)::int as rev from order_items i join orders o on o.id = i.order_id
      where o.restaurant_id = ${r.id} and o.day between ${from} and ${to} and o.cancelled_at is null and o.payment_status not in ('pending','failed')
      group by i.category`),
  );
  const byDay = rows<{ day: string; rev: number; n: number }>(
    await db.execute(
      sql`select day::text as day, sum(total)::int as rev, count(*)::int as n from orders where ${ok} group by day`,
    ),
  );
  const heat = rows<{ dow: number; h: number; n: number }>(
    await db.execute(sql`select extract(dow from created_at at time zone ${tz})::int as dow, extract(hour from created_at at time zone ${tz})::int as h, count(*)::int as n
      from orders where ${ok} group by 1, 2`),
  );
  const modes = rows<{ k: string; n: number }>(
    await db.execute(
      sql`select mode as k, count(*)::int as n from orders where ${ok} group by mode`,
    ),
  );
  const pays = rows<{ k: string; n: number }>(
    await db.execute(
      sql`select ${payGroup} as k, count(*)::int as n from orders where ${ok} group by 1`,
    ),
  );
  const coupons = rows<{ k: string; n: number; disc: number; rev: number }>(
    await db.execute(
      sql`select coupon as k, count(*)::int as n, sum(disc)::int as disc, sum(total)::int as rev from orders where ${ok} and coupon is not null group by coupon`,
    ),
  );
  const t = tot ?? {};
  const n = Number(t.n ?? 0);
  const grid = Array.from({ length: 7 }, () => Array<number>(24).fill(0));
  heat.forEach((x) => (grid[x.dow]![x.h] = Number(x.n)));
  return {
    from,
    to,
    n,
    all: Number(t.all ?? 0),
    cancelled: Number(t.all ?? 0) - n,
    revenue: Number(t.revenue ?? 0),
    aov: n ? Number(t.revenue) / n : 0,
    gross: Number(t.gross ?? 0),
    disc: Number(t.disc ?? 0),
    gst: Number(t.gst ?? 0),
    del: Number(t.del ?? 0),
    pack: Number(t.pack ?? 0),
    items,
    cats: Object.fromEntries(cats.map((x) => [x.cat, Number(x.rev)])),
    byDay: Object.fromEntries(
      byDay.map((x) => [x.day, { rev: Number(x.rev), n: Number(x.n) }]),
    ),
    heat: grid,
    modes: Object.fromEntries(modes.map((x) => [x.k, Number(x.n)])),
    pays: Object.fromEntries(pays.map((x) => [x.k, Number(x.n)])),
    coupons: Object.fromEntries(
      coupons.map((x) => [
        x.k,
        { n: Number(x.n), disc: Number(x.disc), rev: Number(x.rev) },
      ]),
    ),
    customers: Number(t.customers ?? 0),
    repeatRate: Number(t.customers)
      ? (Number(rep?.repeat ?? 0) / Number(t.customers)) * 100
      : 0,
    prepAvg:
      t.prepAvg === null || t.prepAvg === undefined ? null : Number(t.prepAvg),
    units: items.reduce((s, i) => s + Number(i.qty), 0),
  };
}

export const reportRoutes = new Hono<AppEnv>()
  .use(requireStaff("reports"))
  .get("/summary", async (c) => {
    const { from, to } = readQuery(c, Range);
    return c.json(await summary(c, from, to));
  })
  /** CSV exports: orders, items, gst (daily GST summary for the accountant). */
  .get("/export/:kind", async (c) => {
    const { from, to } = readQuery(c, Range);
    const kind = c.req.param("kind");
    const { db } = c.var.deps;
    const r = c.var.restaurant;
    const ok = sql`restaurant_id = ${r.id} and day between ${from} and ${to} and payment_status not in ('pending','failed')`;
    let data: Record<string, unknown>[];
    if (kind === "orders")
      data = rows(
        await db.execute(sql`select id as "order", created_at as placed, day, name as guest, phone, mode as channel,
          case when cancelled_at is null then 'ok' else 'cancelled' end as status, sub as subtotal, disc as discount, del as delivery,
          pack as packaging, gst, tip, redeemed as points_used, total, payment_label as payment, coupon, rider, rating
          from orders where ${ok} order by created_at`),
      );
    else if (kind === "items")
      data = rows(
        await db.execute(sql`select i.dish_id as dish_id, max(i.name) as dish, max(i.category) as category, sum(i.qty)::int as units,
          sum(i.qty * i.unit)::int as food_sales from order_items i join orders o on o.id = i.order_id
          where o.restaurant_id = ${r.id} and o.day between ${from} and ${to} and o.cancelled_at is null
          and o.payment_status not in ('pending','failed') group by i.dish_id order by food_sales desc`),
      );
    else if (kind === "gst")
      data = rows(
        await db.execute(sql`select day::text as date, count(*)::int as invoices, sum(sub - disc)::int as taxable_value,
          round(sum(gst) / 2.0, 2) as cgst, round(sum(gst) / 2.0, 2) as sgst, sum(gst)::int as total_tax
          from orders where ${ok} and cancelled_at is null group by day order by day`),
      );
    else throw badRequest("unknown_report", "Use orders, items or gst");
    await audit(c, "Exported report", kind, `${data.length} rows`);
    c.header("content-type", "text/csv; charset=utf-8");
    c.header(
      "content-disposition",
      `attachment; filename="imperial-${kind}-${from}-to-${to}.csv"`,
    );
    return c.body(toCSV(data));
  })
  .get("/today", async (c) => {
    const d = today(c.var.restaurant, c.var.deps.now());
    return c.json(await summary(c, d, d));
  });
