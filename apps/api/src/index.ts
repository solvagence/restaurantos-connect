// Cloudflare Workers entry: API + static site (Workers static assets) + realtime Durable Object + cron.
import { createPostgresDb } from "@ros/db/postgres";
import { createApp } from "./app.js";
import { loadConfig, type Config, type Deps } from "./env.js";
import { runHousekeeping } from "./jobs/cron.js";
import { buildProviders } from "./providers/index.js";
import { R2Media } from "./providers/media.js";
import { DurablePublisher } from "./realtime/publisher.js";

export { RealtimeHub } from "./realtime/hub.js";

export interface Env {
  ASSETS: Fetcher;
  REALTIME: DurableObjectNamespace;
  HYPERDRIVE?: Hyperdrive;
  MEDIA?: R2Bucket;
  DATABASE_URL?: string;
  DB_MAX_CONNECTIONS?: string;
  APP_ENV?: string;
  RESTAURANT_ID?: string;
  JWT_SECRET: string;
  PIN_PEPPER: string;
  APP_KEY: string;
  AUTH_DEV_CODES?: string;
  ALLOWED_ORIGINS?: string;
  PAYMENTS?: "mock" | "razorpay";
  RAZORPAY_KEY_ID?: string;
  RAZORPAY_KEY_SECRET?: string;
  RAZORPAY_WEBHOOK_SECRET?: string;
  SMS?: "console" | "msg91";
  MSG91_AUTH_KEY?: string;
  MSG91_TEMPLATE_ID?: string;
  API_DOCS?: string;
  PUBLIC_BASE_URL?: string;
}

// Validated once per isolate; a configuration error fails every request with a clear log line.
let cfg: {
  config: Config;
  providers: ReturnType<typeof buildProviders>;
} | null = null;
function setup(env: Env) {
  if (!cfg) {
    const config = loadConfig(env as unknown as Record<string, unknown>);
    cfg = { config, providers: buildProviders(config) };
  }
  return cfg;
}

/** Per-request dependencies. The database client is per request (Hyperdrive pools the connections). */
function deps(env: Env): { deps: Deps; close: () => Promise<void> } {
  const { config: c, providers } = setup(env);
  const url = env.HYPERDRIVE?.connectionString ?? env.DATABASE_URL;
  if (!url)
    throw new Error(
      "No database: bind HYPERDRIVE in wrangler.jsonc or set the DATABASE_URL secret",
    );
  const { db, close } = createPostgresDb(url, { max: c.dbMaxConnections });
  const d: Deps = {
    db,
    config: c,
    realtime: new DurablePublisher(env.REALTIME),
    ...providers,
    media: env.MEDIA ? new R2Media(env.MEDIA) : null,
    now: () => Date.now(),
    realtimeUpgrade: (req, rid, topics) => {
      const stub = env.REALTIME.get(env.REALTIME.idFromName(rid));
      const u = new URL(req.url);
      u.pathname = "/connect";
      u.search = `?topics=${encodeURIComponent(topics.join(","))}`;
      return stub.fetch(new Request(u, req));
    },
  };
  return { deps: d, close };
}

// Routes are built once per isolate; each request carries its own dependencies in a copy of env.
type ReqEnv = Env & { ROS_DEPS: Deps };
const app = createApp((c) => (c.env as ReqEnv).ROS_DEPS);

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext) {
    const url = new URL(req.url);
    if (
      !url.pathname.startsWith("/api/") &&
      !url.pathname.startsWith("/media/")
    )
      return env.ASSETS.fetch(req);
    let built;
    try {
      built = deps(env);
    } catch (e) {
      console.error(JSON.stringify({ level: "fatal", message: String(e) }));
      return Response.json(
        {
          error: {
            code: "not_configured",
            message: "The service is not configured. See the server log.",
          },
        },
        { status: 503 },
      );
    }
    const { deps: d, close } = built;
    const res = await app.fetch(
      req,
      { ...env, ROS_DEPS: d } satisfies ReqEnv,
      ctx,
    );
    ctx.waitUntil(close());
    return res;
  },
  async scheduled(_ev: ScheduledController, env: Env, ctx: ExecutionContext) {
    const { deps: d, close } = deps(env);
    console.log(
      JSON.stringify({ job: "housekeeping", ...(await runHousekeeping(d)) }),
    );
    ctx.waitUntil(close());
  },
} satisfies ExportedHandler<Env>;
