#!/usr/bin/env node
// One-time Cloudflare + database setup. Safe to re-run: each step skips what is already done.
//
//   DATABASE_URL=postgres://...  OWNER_NAME="Owner"  OWNER_PIN=4821  pnpm cf:setup [--media] [--dry-run]
//   DATABASE_URL=postgres://...  SEED_DEMO=true  pnpm cf:setup --staging      (staging, with demo PINs)
//
// Optional provider keys, read from the environment when present:
//   RAZORPAY_KEY_ID  RAZORPAY_KEY_SECRET  RAZORPAY_WEBHOOK_SECRET  MSG91_AUTH_KEY  MSG91_TEMPLATE_ID
//
// Steps: create the Hyperdrive connection and write its id into wrangler.jsonc; optionally create the
// R2 photo bucket; generate the three long-lived secrets (kept in apps/api/.prod.vars, git-ignored);
// upload all secrets to Cloudflare; apply database migrations; seed the restaurant and its owner;
// run the production configuration check.
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const API = join(ROOT, "apps/api");
const WRANGLER = join(API, "wrangler.jsonc");
const args = process.argv.slice(2);
const dry = args.includes("--dry-run");
const staging = args.includes("--staging");
const PROD_VARS = join(API, staging ? ".staging.vars" : ".prod.vars");
const PLACEHOLDER = staging
  ? "REPLACE_WITH_STAGING_HYPERDRIVE_ID"
  : "REPLACE_WITH_HYPERDRIVE_ID";
const ENV_ARGS = staging ? ["--env", "staging"] : [];
const env = process.env;

const step = (n, t) => console.log(`\n[${n}] ${t}`);
const fail = (m) => {
  console.error(`\n${m}`);
  process.exit(1);
};
function run(cmd, argv, opts = {}) {
  const shown = argv.map((a) =>
    a.replace(/(postgres(?:ql)?:\/\/[^:/@]+:)[^@]+@/, "$1***@"),
  );
  console.log(
    `  $ ${cmd} ${shown.map((a) => (/\s/.test(a) ? JSON.stringify(a) : a)).join(" ")}`,
  );
  if (dry) return "";
  return (
    execFileSync(cmd, argv, {
      cwd: opts.cwd ?? API,
      env: { ...env, ...opts.env },
      stdio: opts.capture ? ["ignore", "pipe", "pipe"] : "inherit",
    })?.toString() ?? ""
  );
}
const wrangler = (argv, opts) => run("npx", ["wrangler", ...argv], opts);

/* ------------------------------------------------------------------ checks */
if (dry)
  console.log("Dry run: commands are printed, nothing is created or changed.");
if (!env.DATABASE_URL)
  fail("Set DATABASE_URL to the Neon connection string (direct, not pooled).");
if (!/^postgres(ql)?:\/\//.test(env.DATABASE_URL))
  fail("DATABASE_URL must start with postgres://");
const pin = env.OWNER_PIN ?? "";
const demo = staging && env.SEED_DEMO === "true";
if (!demo && !/^\d{4}$/.test(pin))
  fail("Set OWNER_PIN to the owner's 4-digit console PIN (and OWNER_NAME).");
if (staging) console.log("Setting up the staging environment.");
step(1, "Cloudflare sign-in");
if (!dry)
  try {
    execFileSync("npx", ["wrangler", "whoami"], { cwd: API, stdio: "ignore" });
  } catch {
    fail(
      "Not signed in to Cloudflare. Run `npx wrangler login` (or set CLOUDFLARE_API_TOKEN) and try again.",
    );
  }
console.log("  signed in");

/* ------------------------------------------------------------------ hyperdrive */
step(2, "Database connection pool (Hyperdrive)");
let config = readFileSync(WRANGLER, "utf8");
const baseName = config.match(/"name":\s*"([^"]+)"/)?.[1] ?? "restaurantos";
const workerName = staging ? `${baseName}-staging` : baseName;
if (!config.includes(PLACEHOLDER))
  console.log("  already set in wrangler.jsonc");
else {
  const out = wrangler(
    [
      "hyperdrive",
      "create",
      `${workerName}-db`,
      `--connection-string=${env.DATABASE_URL}`,
    ],
    {
      capture: true,
    },
  );
  const id = dry ? "DRY_RUN_ID" : out.match(/\b[0-9a-f]{32}\b/)?.[0];
  if (!id)
    fail(
      `Could not read the Hyperdrive id from wrangler's output. If "${workerName}-db" already exists, copy its id ` +
        `(npx wrangler hyperdrive list) into wrangler.jsonc -> hyperdrive[0].id and run this again.\n${out}`,
    );
  config = config.replace(PLACEHOLDER, id);
  if (!dry) writeFileSync(WRANGLER, config);
  console.log(`  wrote id ${id} to wrangler.jsonc (commit this change)`);
}

/* ------------------------------------------------------------------ media */
if (args.includes("--media")) {
  step("2b", "Photo storage (R2)");
  const bucketLine = new RegExp(
    `//\\s*"r2_buckets":\\s*\\[\\{\\s*"binding":\\s*"MEDIA",\\s*"bucket_name":\\s*"${workerName}-media"\\s*\\}\\],`,
  );
  if (!bucketLine.test(config))
    console.log("  already enabled in wrangler.jsonc");
  else {
    try {
      wrangler(["r2", "bucket", "create", `${workerName}-media`], {
        capture: true,
      });
    } catch (e) {
      if (!String(e.stderr ?? e).includes("already exists")) throw e;
    }
    config = config.replace(
      bucketLine,
      `"r2_buckets": [{ "binding": "MEDIA", "bucket_name": "${workerName}-media" }],`,
    );
    if (!dry) writeFileSync(WRANGLER, config);
    console.log("  bucket created and enabled in wrangler.jsonc");
  }
}

/* ------------------------------------------------------------------ secrets */
step(3, "Secrets");
const vars = {};
if (existsSync(PROD_VARS))
  for (const line of readFileSync(PROD_VARS, "utf8").split("\n")) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) vars[m[1]] = m[2];
  }
let created = false;
for (const k of ["JWT_SECRET", "PIN_PEPPER", "APP_KEY"])
  if (!vars[k]) {
    vars[k] = randomBytes(48).toString("base64url");
    created = true;
  }
for (const k of [
  "RAZORPAY_KEY_ID",
  "RAZORPAY_KEY_SECRET",
  "RAZORPAY_WEBHOOK_SECRET",
  "MSG91_AUTH_KEY",
  "MSG91_TEMPLATE_ID",
])
  if (env[k]) vars[k] = env[k];
if (!dry && created) {
  writeFileSync(
    PROD_VARS,
    "# Production secrets. Keep a copy in your password manager; PIN_PEPPER and APP_KEY must never change.\n" +
      Object.entries(vars)
        .map(([k, v]) => `${k}=${v}`)
        .join("\n") +
      "\n",
    { mode: 0o600 },
  );
  console.log(
    `  generated JWT_SECRET, PIN_PEPPER, APP_KEY -> ${PROD_VARS.slice(ROOT.length)} (git-ignored)`,
  );
} else
  console.log(
    created
      ? "  would generate JWT_SECRET, PIN_PEPPER, APP_KEY"
      : `  using ${PROD_VARS.slice(ROOT.length)}`,
  );
const tmp = join(tmpdir(), `ros-secrets-${process.pid}.json`);
if (!dry) writeFileSync(tmp, JSON.stringify(vars), { mode: 0o600 });
try {
  wrangler(["secret", "bulk", tmp, ...ENV_ARGS]);
} finally {
  rmSync(tmp, { force: true });
}
const missing = [
  "RAZORPAY_KEY_ID",
  "RAZORPAY_KEY_SECRET",
  "RAZORPAY_WEBHOOK_SECRET",
  "MSG91_AUTH_KEY",
  "MSG91_TEMPLATE_ID",
].filter((k) => !vars[k]);
if (missing.length && !staging)
  console.log(`  not yet set (add them and run again): ${missing.join(", ")}`);

/* ------------------------------------------------------------------ database */
step(4, "Database migrations and first restaurant");
const dbEnv = {
  DATABASE_URL: env.DATABASE_URL,
  PIN_PEPPER: vars.PIN_PEPPER,
  APP_KEY: vars.APP_KEY,
};
run("pnpm", ["db:migrate"], { cwd: ROOT, env: dbEnv });
run("pnpm", ["db:seed"], {
  cwd: ROOT,
  env: demo
    ? { ...dbEnv, SEED_DEMO: "true" }
    : { ...dbEnv, OWNER_PIN: pin, OWNER_NAME: env.OWNER_NAME ?? "Owner" },
});

/* ------------------------------------------------------------------ check */
if (staging) {
  console.log(
    "\nDone. Deploy staging with: pnpm --filter @ros/web build:live && pnpm --filter @ros/api exec wrangler deploy --env staging",
  );
  process.exit(0);
}
step(5, "Production configuration check");
if (!dry)
  try {
    execFileSync("pnpm", ["-s", "config:check", "--production"], {
      cwd: ROOT,
      stdio: "inherit",
    });
  } catch {
    console.log(
      "\nSetup steps are done; fix the items above, then run `pnpm release`.",
    );
    process.exit(1);
  }
console.log("\nDone. Deploy with: pnpm release");
