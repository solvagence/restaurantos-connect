// Applies SQL migrations to DATABASE_URL (Neon or any Postgres).
import { migratePostgres } from "../src/postgres.js";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error(
    "Set DATABASE_URL to the Postgres connection string (Neon: use the direct, non-pooled one).",
  );
  process.exit(1);
}
await migratePostgres(url);
console.log("Migrations applied");
