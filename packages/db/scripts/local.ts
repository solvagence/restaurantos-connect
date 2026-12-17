// Local Postgres for development without Docker: PGlite on a real Postgres socket (port 54329).
// Used by `wrangler dev` through the Hyperdrive localConnectionString.
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { DEMO_STAFF, seedRestaurant } from "../src/seed.js";
import * as schema from "../src/schema.js";
import type { Db } from "../src/client.js";

const dir =
  process.env.PGLITE_DIR ?? new URL("../.pglite", import.meta.url).pathname;
const port = Number(process.env.PGPORT ?? 54329);
const db = await PGlite.create(dir);
await migrate(drizzle(db), {
  migrationsFolder: new URL("../migrations", import.meta.url).pathname,
});
await seedRestaurant(drizzle(db, { schema }) as unknown as Db, {
  staff: DEMO_STAFF,
  pepper: process.env.PIN_PEPPER ?? "dev-pepper-change-me",
  appKey: process.env.APP_KEY ?? "dev-app-key-change-me",
});
// PGlite is a single database session, so it accepts one connection at a time and the API uses one
// connection per request locally (DB_MAX_CONNECTIONS=1 in .dev.vars). Good for local
// development; use a Neon branch or Docker Postgres to test heavy concurrency.
const server = new PGLiteSocketServer({
  db,
  port,
  host: "127.0.0.1",
  maxConnections: 1,
  idleTimeout: 30_000,
});
await server.start();
console.log(
  `Local Postgres ready: postgres://postgres:postgres@127.0.0.1:${port}/postgres`,
);
process.on("SIGINT", async () => {
  await server.stop();
  await db.close();
  process.exit(0);
});
