// Seeds the first restaurant. Production: set OWNER_NAME and OWNER_PIN; demo PINs are for demos only.
import { createPostgresDb } from "../src/postgres.js";
import { DEMO_STAFF, seedRestaurant } from "../src/seed.js";

const { DATABASE_URL, PIN_PEPPER, APP_KEY, SEED_DEMO, OWNER_PIN, OWNER_NAME } =
  process.env;
const fail = (m: string) => {
  console.error(m);
  process.exit(1);
};
if (!DATABASE_URL || !PIN_PEPPER || !APP_KEY)
  fail(
    "Set DATABASE_URL, PIN_PEPPER and APP_KEY (the same PIN_PEPPER and APP_KEY the API runs with).",
  );
/** Rejects PINs that are guessed first: one repeated digit, or a straight run such as 1234 or 9876. */
const weak = (p: string) =>
  /^(\d)\1{3}$/.test(p) || "0123456789".includes(p) || "9876543210".includes(p);
let staff;
if (SEED_DEMO === "true") staff = DEMO_STAFF;
else {
  const pin = OWNER_PIN ?? "";
  if (!/^\d{4}$/.test(pin))
    fail(
      "Set OWNER_PIN to 4 digits, or SEED_DEMO=true for a demo with known PINs.",
    );
  if (weak(pin))
    fail(
      "OWNER_PIN is too easy to guess (repeated or sequential digits). Choose another.",
    );
  staff = [
    { id: "s1", name: OWNER_NAME || "Owner", role: "owner" as const, pin },
  ];
}
const { db, close } = createPostgresDb(DATABASE_URL!, { max: 1 });
const r = await seedRestaurant(db, {
  staff,
  pepper: PIN_PEPPER!,
  appKey: APP_KEY!,
});
console.log(
  r.created ? `Seeded ${r.id}` : `${r.id} already exists, nothing changed`,
);
await close();
