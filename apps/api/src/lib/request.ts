import type { Context } from "hono";
import type { AppEnv } from "../env.js";

/**
 * Client address for rate limits. Cloudflare sets cf-connecting-ip; the Node server sets it from the
 * socket (replacing anything the client sent), so it is the only header trusted here.
 */
export const clientIp = (c: Context<AppEnv>) =>
  c.req.header("cf-connecting-ip") ?? "unknown";
