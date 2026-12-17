// Node runtime: the same API for self-hosting on a VM or container, and for local development.
//  - DATABASE_URL set: Postgres (Neon or any); pending migrations are applied on start.
//  - DATABASE_URL not set (development and staging only): an embedded PGlite database in DATA_DIR,
//    migrated and seeded with the demo restaurant.
// Uploaded photos are kept in DATA_DIR/media. The built site (apps/web/dist) is served with the
// same security headers as on Cloudflare (read from its _headers file).
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import { getConnInfo } from "@hono/node-server/conninfo";
import { serveStatic } from "@hono/node-server/serve-static";
import { createNodeWebSocket } from "@hono/node-ws";
import { Hono, type Context } from "hono";
import type { Db } from "@ros/db";
import { createApp } from "./app.js";
import { ConfigError, loadConfig, type Config, type Deps } from "./env.js";
import { runHousekeeping } from "./jobs/cron.js";
import { buildProviders } from "./providers/index.js";
import { FileMedia } from "./providers/media-file.js";
import { MemoryPublisher } from "./realtime/publisher.js";

const API_DIR = fileURLToPath(new URL("..", import.meta.url));

// Development convenience: read apps/api/.dev.vars when present (real environment variables win).
const devVars = join(API_DIR, ".dev.vars");
if (process.env.APP_ENV !== "production" && existsSync(devVars))
  for (const line of readFileSync(devVars, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && process.env[m[1]!] === undefined)
      process.env[m[1]!] = m[2]!.replace(/^(['"])(.*)\1$/, "$2");
  }

const env = process.env;
let config: Config;
try {
  config = loadConfig(env);
} catch (e) {
  console.error(e instanceof ConfigError ? e.message : e);
  process.exit(1);
}

if (config.env === "development" && !env.JWT_SECRET)
  console.warn(
    "Using built-in development secrets. Run `pnpm setup:local` to create apps/api/.dev.vars.",
  );

const port = Number(env.PORT ?? 8787);
const dataDir = resolve(env.DATA_DIR ?? join(API_DIR, ".data"));
const webDist = resolve(env.WEB_DIST ?? join(API_DIR, "../web/dist"));

let db: Db;
let closeDb: () => Promise<unknown>;
if (env.DATABASE_URL) {
  const { createPostgresDb, migratePostgres } =
    await import("@ros/db/postgres");
  if (env.MIGRATE_ON_START !== "false") {
    await migratePostgres(env.DATABASE_URL);
    console.log("Database migrations up to date");
  }
  ({ db, close: closeDb } = createPostgresDb(env.DATABASE_URL, {
    max: Math.max(config.dbMaxConnections, 10),
  }));
} else {
  if (config.env === "production") {
    console.error(
      "DATABASE_URL is required in production. The embedded database is for development only.",
    );
    process.exit(1);
  }
  const { createPgliteDb } = await import("@ros/db/pglite");
  const { seedRestaurant, DEMO_STAFF } = await import("@ros/db");
  // One folder per secret pair: PINs are hashed with PIN_PEPPER, so changing secrets starts a fresh demo.
  const tag = createHash("sha256")
    .update(`${config.pinPepper}:${config.appKey}`)
    .digest("hex")
    .slice(0, 8);
  const dir = env.PGLITE_DIR ?? join(dataDir, `db-${tag}`);
  mkdirSync(dirname(resolve(dir)), { recursive: true });
  const pg = await createPgliteDb(dir);
  db = pg.db;
  closeDb = pg.close;
  await seedRestaurant(db, {
    staff: DEMO_STAFF,
    pepper: config.pinPepper,
    appKey: config.appKey,
  });
  console.log(`Embedded database ready in ${dir} (demo restaurant)`);
}

/* ---------------------------------------------------------------- static site security headers */
type Rule = { re: RegExp; headers: [string, string][] };
function readHeaderRules(file: string): Rule[] {
  if (!existsSync(file)) return [];
  const rules: Rule[] = [];
  for (const line of readFileSync(file, "utf8").split("\n")) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    if (!/^\s/.test(line)) {
      const pattern = line
        .trim()
        .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
        .replace(/\*/g, ".*");
      rules.push({ re: new RegExp(`^${pattern}$`), headers: [] });
    } else {
      const i = line.indexOf(":");
      if (i > 0 && rules.length)
        rules
          .at(-1)!
          .headers.push([line.slice(0, i).trim(), line.slice(i + 1).trim()]);
    }
  }
  return rules;
}
const headerRules = readHeaderRules(join(webDist, "_headers"));
/** On plain http (local development) HTTPS-only directives would break the page, so they are dropped. */
const localHttp = config.env === "development";
function siteHeaders(path: string) {
  const out = new Map<string, string>();
  for (const r of headerRules)
    if (r.re.test(path))
      for (const [k, v] of r.headers) out.set(k.toLowerCase(), v);
  if (localHttp) {
    out.delete("strict-transport-security");
    const csp = out.get("content-security-policy");
    if (csp)
      out.set(
        "content-security-policy",
        csp.replace(/;\s*upgrade-insecure-requests/, ""),
      );
  }
  return out;
}

/* ---------------------------------------------------------------- dependencies */
const noop = () => {};
const hub = new MemoryPublisher();
const outer = new Hono();
const { injectWebSocket, upgradeWebSocket } = createNodeWebSocket({
  app: outer,
});
const pending = new Map<Request, { rid: string; topics: string[] }>();

const deps: Deps = {
  db,
  config,
  realtime: hub,
  ...buildProviders(config),
  media: new FileMedia(env.MEDIA_DIR ?? join(dataDir, "media")),
  now: () => Date.now(),
  realtimeUpgrade: (req, rid, topics) => {
    pending.set(req, { rid, topics });
    return new Response(null, {
      status: 200,
      headers: { "x-ros-upgrade": "1" },
    });
  },
};
const api = createApp(() => deps);

/**
 * The API reads the client address from cf-connecting-ip. Here it is set from the socket (or, with
 * TRUST_PROXY=true, from the first X-Forwarded-For entry), replacing anything the client sent, so
 * rate limits cannot be dodged with a forged header.
 */
function forward(c: Context) {
  const req = c.req.raw;
  const headers = new Headers(req.headers);
  const fwd = config.trustProxy
    ? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
    : undefined;
  let ip = fwd;
  if (!ip) {
    try {
      ip = getConnInfo(c).remote.address;
    } catch {
      ip = undefined;
    }
  }
  headers.set("cf-connecting-ip", ip || "unknown");
  if (!config.trustProxy) headers.delete("x-forwarded-for");
  const init: RequestInit & { duplex?: "half" } = {
    method: req.method,
    headers,
    body: req.body,
    signal: req.signal,
  };
  if (req.body) init.duplex = "half";
  return new Request(req.url, init);
}

// WebSocket: authorise through the API route first, then upgrade on the same request
outer.get(
  "/api/v1/realtime",
  async (c, next) => {
    const res = await api.fetch(c.req.raw);
    if (res.headers.get("x-ros-upgrade") !== "1") return res;
    await next();
  },
  upgradeWebSocket((c) => {
    const sub = pending.get(c.req.raw)!;
    pending.delete(c.req.raw);
    let off: () => void = noop;
    return {
      onOpen: (_e, ws) => {
        off = hub.subscribe(sub.rid, sub.topics, (m) => ws.send(m));
        ws.send(JSON.stringify({ type: "hello", topics: sub.topics }));
      },
      onMessage: (e, ws) => e.data === "ping" && ws.send("pong"),
      onClose: () => off(),
    };
  }),
);
outer.all("/api/*", (c) => api.fetch(forward(c)));
outer.all("/media/*", (c) => api.fetch(forward(c)));
outer.use("/*", async (c, next) => {
  await next();
  for (const [k, v] of siteHeaders(c.req.path)) c.header(k, v);
});
outer.use(
  "/*",
  serveStatic({
    root: webDist,
    rewriteRequestPath: (p) => (p === "/" ? "/index.html" : p),
  }),
);

const server = serve({ fetch: outer.fetch, port }, () =>
  console.log(
    `RestaurantOS (${config.env}) on http://localhost:${port}  site /  console /admin.html  API /api` +
      (config.apiDocs ? "  docs /api/docs" : ""),
  ),
);
injectWebSocket(server);
if (!existsSync(join(webDist, "index.html")))
  console.warn(
    `No built site in ${webDist}. Run \`pnpm --filter @ros/web build:live\` (the API still works).`,
  );

const timer = setInterval(
  () => runHousekeeping(deps).catch((e) => console.error("housekeeping", e)),
  15 * 60_000,
);

// Graceful shutdown: stop accepting requests, let in-flight ones finish, then close the database.
let stopping = false;
function shutdown(signal: string) {
  if (stopping) return;
  stopping = true;
  console.log(`${signal} received, shutting down`);
  clearInterval(timer);
  const force = setTimeout(() => process.exit(1), 10_000);
  force.unref();
  server.close(async () => {
    await closeDb().catch(() => {});
    process.exit(0);
  });
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
