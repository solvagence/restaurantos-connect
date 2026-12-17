import { dayKey, minuteOfDay } from "@ros/contracts";
import type { RestaurantCtx } from "../env.js";

export const today = (r: RestaurantCtx, now: number) => dayKey(now, r.timezone);
export const minuteNow = (r: RestaurantCtx, now: number) =>
  minuteOfDay(now, r.timezone);
/** UTC instant of local midnight for a YYYY-MM-DD day in the restaurant's time zone. */
export function dayStartUtc(day: string, tz: string) {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  const guess = Date.UTC(y, m - 1, d);
  // offset = local wall clock minus UTC at that instant
  const f = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
  });
  const p = Object.fromEntries(
    f.formatToParts(new Date(guess)).map((x) => [x.type, x.value]),
  );
  const local = Date.UTC(
    Number(p.year),
    Number(p.month) - 1,
    Number(p.day),
    Number(p.hour),
    Number(p.minute),
  );
  return guess - (local - guess);
}
