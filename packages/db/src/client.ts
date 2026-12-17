import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "./schema.js";

export type Schema = typeof schema;
/** Any Drizzle Postgres database (postgres.js in production, PGlite in tests and local dev). */
export type Db = PgDatabase<PgQueryResultHKT, Schema>;
export { schema };
