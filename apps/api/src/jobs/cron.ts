import { and, eq, isNotNull, isNull, lt, or } from "drizzle-orm";
import { orders, otpChallenges, rateLimits, sessions } from "@ros/db";
import type { Deps } from "../env.js";
import { cancelOrder } from "../modules/orders.js";

/**
 * Housekeeping, every 15 minutes:
 *  - cancels card/UPI orders whose payment never completed within 30 minutes (releases stock),
 *  - removes expired OTP challenges, sessions and rate-limit windows.
 */
export async function runHousekeeping(deps: Deps) {
  const { db, now } = deps;
  const t = now();
  const stale = await db
    .select({ id: orders.id, rid: orders.restaurantId })
    .from(orders)
    .where(
      and(
        eq(orders.paymentStatus, "pending"),
        isNull(orders.cancelledAt),
        lt(orders.createdAt, new Date(t - 30 * 60_000)),
      ),
    )
    .limit(200);
  for (const o of stale)
    await cancelOrder(deps, o.rid, o.id, "Payment not completed", null);
  await db
    .delete(otpChallenges)
    .where(lt(otpChallenges.expiresAt, new Date(t - 3600_000)));
  await db
    .delete(sessions)
    .where(
      or(
        lt(sessions.expiresAt, new Date(t)),
        and(
          isNotNull(sessions.revokedAt),
          lt(sessions.revokedAt, new Date(t - 7 * 86400_000)),
        ),
      ),
    );
  await db
    .delete(rateLimits)
    .where(lt(rateLimits.windowStart, new Date(t - 86400_000)));
  return { cancelledUnpaid: stale.length, at: new Date(t).toISOString() };
}
