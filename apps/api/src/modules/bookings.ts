// Table reservations and banquet enquiries.
import { Hono } from "hono";
import { and, desc, eq, gte, isNull } from "drizzle-orm";
import {
  BookingPatch,
  CreateBookingInput,
  StaffBookingInput,
} from "@ros/contracts";
import { bookings, customers, type Db } from "@ros/db";
import type { AppEnv } from "../env.js";
import { audit } from "../lib/audit.js";
import { badRequest, notFound } from "../lib/errors.js";
import { bookingId } from "../lib/ids.js";
import { limit } from "../lib/ratelimit.js";
import { today } from "../lib/time.js";
import { readBody } from "../lib/validate.js";
import { requireStaff } from "../middleware/core.js";

type Row = typeof bookings.$inferSelect;
export const bookingDto = (b: Row) => ({
  id: b.id,
  kind: b.kind,
  name: b.name,
  phone: b.phone,
  date: b.date,
  time: b.time,
  guests: b.guests,
  type: b.type,
  note: b.note,
  status: b.status as "New",
  at: b.createdAt.getTime(),
  quote: b.quote,
  advance: b.advance,
  staffNote: b.staffNote,
  source: b.source,
});

async function customerFor(db: Db, rid: string, phone: string) {
  const [u] = await db
    .select({ id: customers.id })
    .from(customers)
    .where(
      and(
        eq(customers.restaurantId, rid),
        eq(customers.phone, phone),
        isNull(customers.deletedAt),
      ),
    );
  return u?.id ?? null;
}

export const bookingRoutes = new Hono<AppEnv>().post("/", async (c) => {
  const b = await readBody(c, CreateBookingInput);
  const { db, realtime, now } = c.var.deps;
  const r = c.var.restaurant;
  await limit(db, `book:${r.id}:${b.phone}`, 5, 3600, now());
  if (b.date < today(r, now()))
    throw badRequest("past_date", "Choose today or a later date");
  const p = c.var.principal;
  const customerId =
    p?.kind === "customer" ? p.id : await customerFor(db, r.id, b.phone);
  const id = bookingId();
  const [row] = await db
    .insert(bookings)
    .values({
      id,
      restaurantId: r.id,
      customerId,
      ...b,
      status: "New",
      source: "Website",
    })
    .returning();
  await realtime.publish(r.id, ["staff"], { type: "booking.updated", id });
  return c.json({ booking: bookingDto(row!) }, 201);
});

export const adminBookingRoutes = new Hono<AppEnv>()
  .use(requireStaff("bookings"))
  .get("/", async (c) => {
    const from = c.req.query("from") ?? "1970-01-01";
    const rows = await c.var.deps.db
      .select()
      .from(bookings)
      .where(
        and(
          eq(bookings.restaurantId, c.var.restaurant.id),
          gte(bookings.date, from),
        ),
      )
      .orderBy(desc(bookings.date))
      .limit(1000);
    return c.json({ bookings: rows.map(bookingDto) });
  })
  .post("/", async (c) => {
    const b = await readBody(c, StaffBookingInput);
    const { db, realtime } = c.var.deps;
    const r = c.var.restaurant;
    const id = bookingId();
    const [row] = await db
      .insert(bookings)
      .values({
        id,
        restaurantId: r.id,
        customerId: await customerFor(db, r.id, b.phone),
        ...b,
        status: "Confirmed",
        source: "Phone",
      })
      .returning();
    await audit(c, "Added booking", id, `${b.kind} · ${b.date}`);
    await realtime.publish(r.id, ["staff"], { type: "booking.updated", id });
    return c.json({ booking: bookingDto(row!) }, 201);
  })
  .patch("/:id", async (c) => {
    const patch = await readBody(c, BookingPatch);
    const { db, realtime } = c.var.deps;
    const r = c.var.restaurant;
    const [row] = await db
      .update(bookings)
      .set({ ...patch, updatedAt: new Date() })
      .where(
        and(
          eq(bookings.id, c.req.param("id")),
          eq(bookings.restaurantId, r.id),
        ),
      )
      .returning();
    if (!row) throw notFound("Booking");
    const what = patch.status
      ? `Booking ${patch.status.toLowerCase()}`
      : patch.quote !== undefined
        ? "Updated banquet quote"
        : "Saved booking note";
    await audit(
      c,
      what,
      row.id,
      Object.values(patch)
        .filter((v) => v !== null && v !== undefined)
        .join(" · "),
    );
    await realtime.publish(r.id, ["staff"], {
      type: "booking.updated",
      id: row.id,
    });
    if (row.customerId)
      await realtime.publish(r.id, [`customer:${row.customerId}`], {
        type: "booking.updated",
        id: row.id,
      });
    return c.json({ booking: bookingDto(row) });
  });
