import { eq } from "drizzle-orm";
import type { Db } from "./client.js";
import {
  catalogDrafts,
  catalogVersions,
  restaurantOps,
  restaurants,
  staff,
} from "./schema.js";
import {
  encrypt,
  hashSecret,
  newTotpSecret,
  randomToken,
  sha256,
} from "./crypto.js";
import catalog from "../seed/catalog.json" with { type: "json" };

export interface SeedStaff {
  id: string;
  name: string;
  role: "owner" | "manager" | "kitchen" | "cashier" | "editor";
  pin: string;
  twofa?: boolean;
}
/** Demo profiles, matching the admin console preview. Never use these PINs in production. */
export const DEMO_STAFF: SeedStaff[] = [
  {
    id: "s1",
    name: "Restaurant Owner",
    role: "owner",
    pin: "1111",
    twofa: true,
  },
  { id: "s2", name: "Floor Manager", role: "manager", pin: "2222" },
  { id: "s3", name: "Head Chef", role: "kitchen", pin: "3333" },
  { id: "s4", name: "Front Desk", role: "cashier", pin: "4444" },
  { id: "s5", name: "Content Editor", role: "editor", pin: "5555" },
];

export interface SeedOptions {
  id?: string;
  slug?: string;
  name?: string;
  timezone?: string;
  orderPrefix?: string;
  staff: SeedStaff[];
  pepper: string;
  appKey: string;
}

/** Creates a restaurant with its launch catalogue (published as version 1), operations row and staff. Idempotent. */
export async function seedRestaurant(db: Db, o: SeedOptions) {
  const id = o.id ?? "r_imperial";
  const existing = await db
    .select({ id: restaurants.id })
    .from(restaurants)
    .where(eq(restaurants.id, id));
  if (existing.length) return { id, created: false };
  await db.transaction(async (tx) => {
    await tx.insert(restaurants).values({
      id,
      slug: o.slug ?? "imperial-biryani",
      name: o.name ?? "Imperial Biryani",
      timezone: o.timezone ?? "Asia/Kolkata",
      orderPrefix: o.orderPrefix ?? "IB",
      liveVersion: 1,
    });
    await tx.insert(catalogVersions).values({
      restaurantId: id,
      n: 1,
      data: catalog,
      note: "Launch content",
      publishedBy: "System",
    });
    await tx.insert(catalogDrafts).values({
      restaurantId: id,
      data: catalog,
      etag: await sha256(JSON.stringify(catalog)),
    });
    await tx.insert(restaurantOps).values({ restaurantId: id });
    for (const s of o.staff) {
      await tx.insert(staff).values({
        id: s.id,
        restaurantId: id,
        name: s.name,
        role: s.role,
        pinHash: await hashSecret(o.pepper, `staff:${s.id}`, s.pin),
        twofa: !!s.twofa,
        totpSecretEnc: s.twofa
          ? await encrypt(o.appKey, newTotpSecret())
          : null,
      });
    }
  });
  return { id, created: true };
}

export const newPin = () =>
  String(
    1000 +
      (parseInt(randomToken(4).replace(/\D/g, "").slice(0, 4) || "0", 10) %
        9000),
  );
