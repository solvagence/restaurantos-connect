import { describe, expect, it } from "vitest";
import { Catalog } from "@ros/contracts";
import { createPgliteDb } from "../src/pglite.js";
import { DEMO_STAFF, seedRestaurant } from "../src/seed.js";
import { restaurants, staff } from "../src/schema.js";
import {
  totp,
  verifyTotp,
  newTotpSecret,
  encrypt,
  decrypt,
  hashSecret,
  verifySecret,
} from "../src/crypto.js";
import catalog from "../seed/catalog.json" with { type: "json" };

describe("db", () => {
  it("the launch catalogue satisfies the contract", () => {
    const r = Catalog.safeParse(catalog);
    if (!r.success) console.error(r.error.issues.slice(0, 5));
    expect(r.success).toBe(true);
    // nothing in the launch content is silently dropped by the contract
    expect(r.data).toMatchObject(catalog);
  });
  it("migrates and seeds idempotently", async () => {
    const { db, close } = await createPgliteDb();
    const o = { staff: DEMO_STAFF, pepper: "p", appKey: "k" };
    expect((await seedRestaurant(db, o)).created).toBe(true);
    expect((await seedRestaurant(db, o)).created).toBe(false);
    expect(await db.select().from(restaurants)).toHaveLength(1);
    expect(await db.select().from(staff)).toHaveLength(5);
    await close();
  });
  it("crypto helpers", async () => {
    const s = newTotpSecret();
    expect(await verifyTotp(s, await totp(s))).toBe(true);
    expect(await verifyTotp(s, "000000", 0)).toBe(false);
    expect(await decrypt("k", await encrypt("k", "hello"))).toBe("hello");
    const h = await hashSecret("pep", "staff:s1", "1111");
    expect(await verifySecret("pep", "staff:s1", "1111", h)).toBe(true);
    expect(await verifySecret("pep", "staff:s2", "1111", h)).toBe(false);
  });
  it("TOTP matches the RFC 6238 test vector", async () => {
    // RFC 6238 SHA-1 secret "12345678901234567890" at T=59s -> 94287082 (8 digits) -> 287082 (6 digits)
    const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
    expect(await totp(secret, 59_000)).toBe("287082");
  });
});
