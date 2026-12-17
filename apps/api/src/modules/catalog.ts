// Content: published catalogue, draft, publishing and version history.
import { Hono } from "hono";
import { and, desc, eq, sql } from "drizzle-orm";
import {
  Catalog,
  PublishInput,
  RollbackInput,
  SaveDraftInput,
  canOpen,
  type Catalog as CatalogT,
} from "@ros/contracts";
import { catalogDrafts, catalogVersions, restaurants, type Db } from "@ros/db";
import { sha256 } from "@ros/db/crypto";
import type { AppEnv } from "../env.js";
import { audit } from "../lib/audit.js";
import { conflict, forbidden, notFound } from "../lib/errors.js";
import { readBody } from "../lib/validate.js";
import {
  invalidateRestaurant,
  need,
  requireStaff,
} from "../middleware/core.js";
import { availability } from "./availability.js";

/* ------------------------------------------------------------------ service */
const liveCache = new Map<string, { n: number; data: CatalogT }>();

export async function liveCatalog(
  db: Db,
  rid: string,
  liveVersion: number | null,
): Promise<{ n: number; data: CatalogT }> {
  if (liveVersion === null) throw notFound("Published menu");
  const hit = liveCache.get(rid);
  if (hit && hit.n === liveVersion) return hit;
  const [v] = await db
    .select()
    .from(catalogVersions)
    .where(
      and(
        eq(catalogVersions.restaurantId, rid),
        eq(catalogVersions.n, liveVersion),
      ),
    );
  if (!v) throw notFound("Published menu");
  const out = { n: v.n, data: v.data as CatalogT };
  liveCache.set(rid, out);
  return out;
}

export async function draftCatalog(db: Db, rid: string) {
  const [d] = await db
    .select()
    .from(catalogDrafts)
    .where(eq(catalogDrafts.restaurantId, rid));
  if (!d) throw notFound("Draft");
  return {
    data: d.data as CatalogT,
    etag: d.etag,
    updatedAt: d.updatedAt.getTime(),
    updatedBy: d.updatedBy,
  };
}

export async function versionList(db: Db, rid: string, limit = 12) {
  const rows = await db
    .select({
      n: catalogVersions.n,
      at: catalogVersions.publishedAt,
      who: catalogVersions.publishedBy,
      note: catalogVersions.note,
    })
    .from(catalogVersions)
    .where(eq(catalogVersions.restaurantId, rid))
    .orderBy(desc(catalogVersions.n))
    .limit(limit);
  return rows.map((r) => ({ ...r, at: r.at.getTime() }));
}

async function newVersion(
  db: Db,
  rid: string,
  data: CatalogT,
  who: string,
  note: string,
) {
  return db.transaction(async (tx) => {
    // serialise publishes per restaurant
    await tx.execute(
      sql`select id from restaurants where id = ${rid} for update`,
    );
    const [last] = await tx
      .select({ n: catalogVersions.n })
      .from(catalogVersions)
      .where(eq(catalogVersions.restaurantId, rid))
      .orderBy(desc(catalogVersions.n))
      .limit(1);
    const n = (last?.n ?? 0) + 1;
    await tx
      .insert(catalogVersions)
      .values({ restaurantId: rid, n, data, note, publishedBy: who });
    await tx
      .update(restaurants)
      .set({ liveVersion: n })
      .where(eq(restaurants.id, rid));
    const etag = await sha256(JSON.stringify(data));
    await tx
      .insert(catalogDrafts)
      .values({ restaurantId: rid, data, etag, updatedBy: who })
      .onConflictDoUpdate({
        target: catalogDrafts.restaurantId,
        set: { data, etag, updatedBy: who, updatedAt: new Date() },
      });
    return n;
  });
}

/* ------------------------------------------------------------------ routes */
export const catalogRoutes = new Hono<AppEnv>()
  /** Published menu, settings, offers. `?preview=1` with a staff token returns the draft. */
  .get("/catalog", async (c) => {
    const { db } = c.var.deps;
    const r = c.var.restaurant;
    if (c.req.query("preview") === "1") {
      const p = c.var.principal;
      if (p?.kind !== "staff" || !canOpen(p.role!, "publish"))
        throw forbidden("Preview needs a staff sign-in");
      const d = await draftCatalog(db, r.id);
      return c.json({
        version: null,
        preview: true,
        etag: d.etag,
        catalog: d.data,
      });
    }
    const live = await liveCatalog(db, r.id, r.liveVersion);
    const etag = `"v${live.n}"`;
    if (c.req.header("if-none-match") === etag) return c.body(null, 304);
    c.header("etag", etag);
    c.header("cache-control", "public, max-age=15, stale-while-revalidate=60");
    return c.json({
      version: live.n,
      preview: false,
      catalog: live.data,
      timezone: r.timezone,
    });
  })
  .get("/availability", async (c) => {
    c.header("cache-control", "public, max-age=5");
    return c.json(await availability(c));
  });

export const adminCatalogRoutes = new Hono<AppEnv>()
  .use(requireStaff())
  .use(async (c, next) => {
    const role = c.var.principal!.role!;
    if (
      !(["menu", "offers", "settings", "publish"] as const).some((a) =>
        canOpen(role, a),
      )
    )
      throw forbidden();
    await next();
  })
  .get("/draft", async (c) => {
    const d = await draftCatalog(c.var.deps.db, c.var.restaurant.id);
    c.header("etag", d.etag);
    return c.json(d);
  })
  /** Replaces the whole draft. Send the etag you edited from; a newer draft returns 409. */
  .put("/draft", async (c) => {
    const { db } = c.var.deps;
    const rid = c.var.restaurant.id;
    const body = await readBody(c, SaveDraftInput);
    const cur = await draftCatalog(db, rid);
    if (body.baseEtag && body.baseEtag !== cur.etag)
      throw conflict(
        "draft_changed",
        "Someone else changed the draft. Reload to see their changes.",
        {
          etag: cur.etag,
        },
      );
    const etag = await sha256(JSON.stringify(body.data));
    await db
      .update(catalogDrafts)
      .set({
        data: body.data,
        etag,
        updatedBy: c.var.principal!.name ?? "",
        updatedAt: new Date(),
      })
      .where(eq(catalogDrafts.restaurantId, rid));
    await audit(
      c,
      body.audit?.action ?? "Edited draft",
      body.audit?.target ?? "",
      body.audit?.detail ?? "",
    );
    await c.var.deps.realtime.publish(rid, ["staff"], {
      type: "staff.updated",
    });
    return c.json({ etag });
  })
  .post("/publish", async (c) => {
    need(c, "publish");
    const p = c.var.principal!;
    const { note } = await readBody(c, PublishInput);
    const { db, realtime } = c.var.deps;
    const rid = c.var.restaurant.id;
    const d = await draftCatalog(db, rid);
    Catalog.parse(d.data);
    const n = await newVersion(
      db,
      rid,
      d.data,
      p.name ?? "Staff",
      note || "Published changes",
    );
    invalidateRestaurant(rid);
    await audit(c, "Published", `Version ${n}`, note);
    await realtime.publish(rid, ["public", "staff"], {
      type: "catalog.published",
      n,
    });
    return c.json({ n });
  })
  .post("/discard", async (c) => {
    const { db } = c.var.deps;
    const r = c.var.restaurant;
    const live = await liveCatalog(db, r.id, r.liveVersion);
    const etag = await sha256(JSON.stringify(live.data));
    await db
      .update(catalogDrafts)
      .set({ data: live.data, etag, updatedAt: new Date() })
      .where(eq(catalogDrafts.restaurantId, r.id));
    await audit(c, "Discarded draft");
    return c.json({ etag });
  })
  .get("/versions", async (c) =>
    c.json({ versions: await versionList(c.var.deps.db, c.var.restaurant.id) }),
  )
  .post("/rollback", async (c) => {
    need(c, "publish");
    const p = c.var.principal!;
    const { n } = await readBody(c, RollbackInput);
    const { db, realtime } = c.var.deps;
    const rid = c.var.restaurant.id;
    const [v] = await db
      .select()
      .from(catalogVersions)
      .where(
        and(eq(catalogVersions.restaurantId, rid), eq(catalogVersions.n, n)),
      );
    if (!v) throw notFound("Version");
    const m = await newVersion(
      db,
      rid,
      v.data as CatalogT,
      p.name ?? "Staff",
      `Rolled back to version ${n}`,
    );
    invalidateRestaurant(rid);
    await audit(
      c,
      "Rolled back",
      `Version ${n}`,
      `Live content restored as version ${m}`,
    );
    await realtime.publish(rid, ["public", "staff"], {
      type: "catalog.published",
      n: m,
    });
    return c.json({ n: m });
  });
