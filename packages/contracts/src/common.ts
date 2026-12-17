import { z } from "zod";

/** Indian mobile number, 10 digits starting 6 to 9 (matches the site's validPhone). */
export const Phone = z
  .string()
  .regex(/^[6-9]\d{9}$/, "A valid 10-digit Indian mobile number");
/** Whole rupees. The menu is priced in whole rupees and every total is rounded to the rupee. */
export const Rupees = z.number().int().min(0).max(10_000_000);
export const Pincode = z.string().regex(/^\d{6}$/);
export const HHMM = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Time as HH:MM");
export const ISODate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date as YYYY-MM-DD");
export const Slug = z
  .string()
  .min(1)
  .max(60)
  .regex(/^[a-z0-9][a-z0-9-]*$/, "Lowercase letters, numbers and hyphens");
export const Lang = z.enum(["hi", "bn", "ur"]);
export type Lang = z.infer<typeof Lang>;

export const OrderMode = z.enum(["delivery", "takeaway", "dinein"]);
export type OrderMode = z.infer<typeof OrderMode>;

/** Stage index 0 to 4 for every channel; labels per channel live in the clients. */
export const Stage = z.number().int().min(0).max(4);

export const FLOW: Record<OrderMode, readonly string[]> = {
  delivery: [
    "Placed",
    "Accepted",
    "On the dum",
    "Out for delivery",
    "Delivered",
  ],
  takeaway: [
    "Placed",
    "Accepted",
    "On the dum",
    "Ready for pickup",
    "Picked up",
  ],
  dinein: ["Placed", "Accepted", "On the dum", "Table being set", "Served"],
};

/** Error body returned by every failing API call. */
export const ApiError = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.unknown().optional(),
    requestId: z.string().optional(),
  }),
});
export type ApiError = z.infer<typeof ApiError>;

export const Paging = z.object({
  limit: z.coerce.number().int().min(1).max(500).default(100),
  cursor: z.string().optional(),
});
