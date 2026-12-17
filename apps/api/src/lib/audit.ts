import { auditLog } from "@ros/db";
import type { Context } from "hono";
import type { AppEnv } from "../env.js";

/** Records an admin action. Never throws: auditing must not break the action it records. */
export async function audit(
  c: Context<AppEnv>,
  action: string,
  target = "",
  detail = "",
) {
  const { db } = c.var.deps;
  const p = c.var.principal;
  try {
    await db.insert(auditLog).values({
      restaurantId: c.var.restaurant.id,
      staffId: p?.kind === "staff" ? p.id : null,
      who: p?.kind === "staff" ? (p.name ?? "Staff") : "System",
      role: p?.role ?? null,
      action,
      target,
      detail: detail.slice(0, 300),
      ip: c.req.header("cf-connecting-ip") ?? null,
    });
  } catch (e) {
    console.error("audit failed", e);
  }
}
