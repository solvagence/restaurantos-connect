// Admin console: one bootstrap call, staff and access, audit trail, media uploads.
import { Hono } from "hono";
import { and, desc, eq, gte, isNull } from "drizzle-orm";
import { UpsertStaffInput, canOpen } from "@ros/contracts";
import {
  auditLog,
  bookings,
  campaigns,
  catalogVersions,
  orders,
  staff,
} from "@ros/db";
import {
  base32,
  encrypt,
  hashSecret,
  newTotpSecret,
  randomBytes,
} from "@ros/db/crypto";
import type { AppEnv } from "../env.js";
import { audit } from "../lib/audit.js";
import { badRequest, conflict, notFound } from "../lib/errors.js";
import { uid } from "../lib/ids.js";
import { readBody } from "../lib/validate.js";
import { requireStaff } from "../middleware/core.js";
import { availability } from "./availability.js";
import { draftCatalog, liveCatalog, versionList } from "./catalog.js";
import { adminUsers } from "./customers.js";
import { bookingDto } from "./bookings.js";
import { orderDtos } from "./orders.js";

const staffDto = (s: typeof staff.$inferSelect) => ({
  id: s.id,
  name: s.name,
  role: s.role,
  active: s.active,
  twofa: s.twofa,
});

export const adminRoutes = new Hono<AppEnv>()
  .use(requireStaff())
  /**
   * Everything the console needs after sign-in, filtered by role. Mirrors the keys the console
   * reads: draft, live, ops, stock, orders, users, staff, audit, versions, campaigns.
   */
  .get("/bootstrap", async (c) => {
    const { db, now } = c.var.deps;
    const r = c.var.restaurant;
    const role = c.var.principal!.role!;
    const days = Math.min(400, Number(c.req.query("days") ?? 90) || 90);
    const contentRole = (
      ["menu", "offers", "settings", "publish"] as const
    ).some((a) => canOpen(role, a));
    const [live, draft, avail, versions] = await Promise.all([
      liveCatalog(db, r.id, r.liveVersion),
      contentRole ? draftCatalog(db, r.id) : Promise.resolve(null),
      availability(c),
      versionList(db, r.id),
    ]);
    const orderRows =
      canOpen(role, "orders") || canOpen(role, "reports") || role === "editor"
        ? await db
            .select()
            .from(orders)
            .where(
              and(
                eq(orders.restaurantId, r.id),
                gte(orders.createdAt, new Date(now() - days * 86400000)),
              ),
            )
            .orderBy(desc(orders.createdAt))
            .limit(5000)
        : [];
    const users =
      canOpen(role, "customers") || canOpen(role, "bookings")
        ? await adminUsers(db, r.id)
        : {};
    // bookings from guests without an account are listed too
    const guestBookings = canOpen(role, "bookings")
      ? (
          await db
            .select()
            .from(bookings)
            .where(
              and(eq(bookings.restaurantId, r.id), isNull(bookings.customerId)),
            )
            .orderBy(desc(bookings.createdAt))
            .limit(1000)
        ).map(bookingDto)
      : [];
    const team = canOpen(role, "staff")
      ? (await db.select().from(staff).where(eq(staff.restaurantId, r.id))).map(
          staffDto,
        )
      : [];
    const trail = canOpen(role, "staff")
      ? (
          await db
            .select()
            .from(auditLog)
            .where(eq(auditLog.restaurantId, r.id))
            .orderBy(desc(auditLog.createdAt))
            .limit(600)
        ).map((a) => ({
          id: String(a.id),
          at: a.createdAt.getTime(),
          who: a.who,
          role: a.role ?? "",
          action: a.action,
          target: a.target,
          detail: a.detail,
        }))
      : [];
    const camps = canOpen(role, "customers")
      ? (
          await db
            .select()
            .from(campaigns)
            .where(eq(campaigns.restaurantId, r.id))
            .orderBy(desc(campaigns.createdAt))
            .limit(30)
        ).map((x) => ({
          id: x.id,
          at: x.createdAt.getTime(),
          seg: x.segment,
          channel: x.channel,
          msg: x.message,
          n: x.audience,
          by: x.createdBy,
        }))
      : [];
    return c.json({
      restaurant: { name: r.name, timezone: r.timezone },
      me: { id: c.var.principal!.id, name: c.var.principal!.name, role },
      live: live.data,
      liveVersion: live.n,
      draft: draft?.data ?? live.data,
      draftEtag: draft?.etag ?? null,
      versions: versions.map((v) => ({ ...v, data: undefined })),
      ops: avail.ops,
      stock: avail.stock,
      day: avail.day,
      orders: await orderDtos(db, orderRows),
      users,
      guestBookings,
      staff: team,
      audit: trail,
      campaigns: camps,
    });
  })
  .get("/versions/:n", async (c) => {
    const [v] = await c.var.deps.db
      .select()
      .from(catalogVersions)
      .where(
        and(
          eq(catalogVersions.restaurantId, c.var.restaurant.id),
          eq(catalogVersions.n, Number(c.req.param("n"))),
        ),
      );
    if (!v) throw notFound("Version");
    return c.json({ n: v.n, data: v.data });
  });

export const staffRoutes = new Hono<AppEnv>()
  .use(requireStaff("staff"))
  .get("/", async (c) => {
    const rows = await c.var.deps.db
      .select()
      .from(staff)
      .where(eq(staff.restaurantId, c.var.restaurant.id));
    return c.json({ staff: rows.map(staffDto) });
  })
  .post("/", async (c) => {
    const body = await readBody(c, UpsertStaffInput);
    if (!body.pin) throw badRequest("pin_required", "Set a 4-digit PIN");
    const { db, config, realtime } = c.var.deps;
    const rid = c.var.restaurant.id;
    const id = uid("stf");
    const enrol = body.twofa ? newTotpSecret() : null;
    await db.insert(staff).values({
      id,
      restaurantId: rid,
      name: body.name,
      role: body.role,
      active: body.active,
      twofa: body.twofa,
      pinHash: await hashSecret(config.pinPepper, `staff:${id}`, body.pin),
      totpSecretEnc: enrol ? await encrypt(config.appKey, enrol) : null,
    });
    await audit(c, "Added staff profile", body.name);
    await realtime.publish(rid, ["staff"], { type: "staff.updated" });
    return c.json(
      {
        id,
        ...(enrol
          ? { totp: otpauth(c.var.restaurant.name, body.name, enrol) }
          : {}),
      },
      201,
    );
  })
  .patch("/:id", async (c) => {
    const body = await readBody(c, UpsertStaffInput);
    const { db, config, realtime } = c.var.deps;
    const rid = c.var.restaurant.id;
    const me = c.var.principal!;
    const [cur] = await db
      .select()
      .from(staff)
      .where(and(eq(staff.id, c.req.param("id")), eq(staff.restaurantId, rid)));
    if (!cur) throw notFound("Staff profile");
    if (cur.id === me.id && !body.active)
      throw conflict("self", "You cannot deactivate yourself.");
    if (cur.role === "owner" && (body.role !== "owner" || !body.active)) {
      const owners = (
        await db
          .select()
          .from(staff)
          .where(
            and(
              eq(staff.restaurantId, rid),
              eq(staff.role, "owner"),
              eq(staff.active, true),
            ),
          )
      ).length;
      if (owners < 2)
        throw conflict("last_owner", "Keep at least one active owner.");
    }
    let enrol: string | null = null;
    if (body.twofa && !cur.twofa) enrol = newTotpSecret();
    await db
      .update(staff)
      .set({
        name: body.name,
        role: body.role,
        active: body.active,
        twofa: body.twofa,
        ...(body.pin
          ? {
              pinHash: await hashSecret(
                config.pinPepper,
                `staff:${cur.id}`,
                body.pin,
              ),
              failedAttempts: 0,
              lockedUntil: null,
            }
          : {}),
        ...(enrol
          ? { totpSecretEnc: await encrypt(config.appKey, enrol) }
          : {}),
        ...(!body.twofa ? { totpSecretEnc: null } : {}),
      })
      .where(eq(staff.id, cur.id));
    await audit(
      c,
      "Edited staff profile",
      body.name,
      body.pin ? "PIN reset" : "",
    );
    await realtime.publish(rid, ["staff"], { type: "staff.updated" });
    return c.json({
      ok: true,
      ...(enrol
        ? { totp: otpauth(c.var.restaurant.name, body.name, enrol) }
        : {}),
    });
  })
  .get("/audit", async (c) => {
    const rows = await c.var.deps.db
      .select()
      .from(auditLog)
      .where(eq(auditLog.restaurantId, c.var.restaurant.id))
      .orderBy(desc(auditLog.createdAt))
      .limit(Math.min(2000, Number(c.req.query("limit") ?? 600)));
    return c.json({
      audit: rows.map((a) => ({
        id: String(a.id),
        at: a.createdAt.getTime(),
        who: a.who,
        role: a.role ?? "",
        action: a.action,
        target: a.target,
        detail: a.detail,
      })),
    });
  });

const otpauth = (issuer: string, name: string, secret: string) => ({
  secret,
  uri: `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(name)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`,
});

/* ------------------------------------------------------------------ media */
const TYPES: Record<string, string> = {
  "image/webp": "webp",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/avif": "avif",
};

/** Identifies an image by its first bytes, so a renamed file of another kind is refused. */
export function sniffImage(b: Uint8Array): string | null {
  const ascii = (from: number, to: number) =>
    String.fromCharCode(...b.slice(from, to));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (b[0] === 0x89 && ascii(1, 4) === "PNG") return "png";
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "webp";
  if (ascii(4, 8) === "ftyp" && /^avi[fs]$/.test(ascii(8, 12))) return "avif";
  return null;
}

export const mediaAdminRoutes = new Hono<AppEnv>()
  .use(requireStaff("menu"))
  .post("/", async (c) => {
    const media = c.var.deps.media;
    if (!media) throw conflict("no_storage", "Media storage is not configured");
    const type = c.req.header("content-type") ?? "";
    const ext = TYPES[type];
    if (!ext) throw badRequest("bad_type", "Upload WebP, JPEG, PNG or AVIF");
    const body = await c.req.arrayBuffer();
    if (body.byteLength > 3 * 1024 * 1024)
      throw badRequest("too_large", "Images must be under 3 MB");
    if (
      sniffImage(new Uint8Array(body, 0, Math.min(16, body.byteLength))) !== ext
    )
      throw badRequest(
        "bad_type",
        "The file is not a valid WebP, JPEG, PNG or AVIF image",
      );
    const key = `${c.var.restaurant.id}/${base32(randomBytes(10)).toLowerCase()}.${ext}`;
    await media.put(key, body, type);
    await audit(c, "Uploaded photo", key);
    return c.json({ key, url: `/media/${key}` }, 201);
  });

export const mediaPublicRoutes = new Hono<AppEnv>().get("/*", async (c) => {
  const media = c.var.deps.media;
  const key = c.req.path.replace(/^\/media\//, "");
  if (!media || !/^[\w-]+\/[a-z0-9]+\.(webp|jpg|png|avif)$/.test(key))
    throw notFound("Image");
  const o = await media.get(key);
  if (!o) throw notFound("Image");
  return c.body(o.body, 200, {
    "content-type": o.contentType,
    etag: o.etag,
    "cache-control": "public, max-age=31536000, immutable",
  });
});
