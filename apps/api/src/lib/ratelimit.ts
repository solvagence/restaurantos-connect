import { sql } from "drizzle-orm";
import type { Db } from "@ros/db";
import { tooMany } from "./errors.js";

/**
 * Fixed-window limiter stored in Postgres, so it holds across Worker isolates and Node instances.
 * One upsert per check.
 */
export async function limit(
  db: Db,
  key: string,
  max: number,
  windowSec: number,
  now = Date.now(),
) {
  const start = new Date(Math.floor(now / 1000 / windowSec) * windowSec * 1000);
  const rows = await db.execute<{ count: number }>(sql`
    insert into rate_limits (key, window_start, count) values (${key}, ${start.toISOString()}, 1)
    on conflict (key) do update set
      count = case when rate_limits.window_start = excluded.window_start then rate_limits.count + 1 else 1 end,
      window_start = excluded.window_start
    returning count`);
  const list = Array.isArray(rows)
    ? rows
    : (rows as unknown as { rows: { count: number }[] }).rows;
  const count = Number(list[0]?.count ?? 0);
  if (count > max) throw tooMany();
}
