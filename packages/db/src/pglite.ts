import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { fileURLToPath } from "node:url";
import * as schema from "./schema.js";
import type { Db } from "./client.js";

export const MIGRATIONS = fileURLToPath(
  new URL("../migrations", import.meta.url),
);

/** In-process Postgres for tests and offline development. Pass a directory to persist. */
export async function createPgliteDb(dataDir?: string) {
  const client = new PGlite(dataDir);
  const db = drizzle(client, { schema }) as unknown as Db;
  await migrate(drizzle(client), { migrationsFolder: MIGRATIONS });
  return { db, client, close: () => client.close() };
}
