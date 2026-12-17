import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema.js";
import type { Db } from "./client.js";

/**
 * Production client. On Workers pass the Hyperdrive connection string; elsewhere DATABASE_URL.
 * `max` stays small because Hyperdrive (or the provider's pooler) does the pooling.
 */
export function createPostgresDb(url: string, opts: { max?: number } = {}) {
  const sql = postgres(url, {
    max: opts.max ?? 5,
    prepare: false,
    fetch_types: false,
    idle_timeout: 20,
  });
  return {
    db: drizzle(sql, { schema }) as unknown as Db,
    close: () => sql.end({ timeout: 2 }),
  };
}

/** Applies pending SQL migrations (idempotent; tracked by Drizzle in drizzle.__drizzle_migrations). */
export async function migratePostgres(url: string) {
  const { migrate } = await import("drizzle-orm/postgres-js/migrator");
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    await migrate(drizzle(sql), {
      migrationsFolder: new URL("../migrations", import.meta.url).pathname,
    });
  } finally {
    await sql.end({ timeout: 2 });
  }
}
