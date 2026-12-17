import type { Context } from "hono";
import type { z } from "zod";
import { badRequest } from "./errors.js";

const issues = (e: z.ZodError) =>
  e.issues.map((i) => ({ path: i.path.join("."), message: i.message }));

export async function readBody<T extends z.ZodType>(
  c: Context,
  schema: T,
): Promise<z.infer<T>> {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    throw badRequest("invalid_json", "Request body must be JSON");
  }
  const r = schema.safeParse(raw);
  if (!r.success)
    throw badRequest(
      "validation_failed",
      "Some fields are not valid",
      issues(r.error),
    );
  return r.data;
}
export function readQuery<T extends z.ZodType>(
  c: Context,
  schema: T,
): z.infer<T> {
  const r = schema.safeParse(c.req.query());
  if (!r.success)
    throw badRequest(
      "validation_failed",
      "Some query parameters are not valid",
      issues(r.error),
    );
  return r.data;
}
