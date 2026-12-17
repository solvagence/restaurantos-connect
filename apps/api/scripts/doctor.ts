// Configuration check. Lists every problem with the fix, so a deploy never fails half way.
//   pnpm config:check                       local settings (.dev.vars + environment)
//   pnpm config:check --file .prod.vars     a self-hosted (Node) production settings file
//   pnpm config:check --production          the Cloudflare production setup (wrangler.jsonc + secrets)
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ConfigError, loadConfig } from "../src/env.js";

const API = fileURLToPath(new URL("..", import.meta.url));
const WEB = join(API, "../web");
const args = process.argv.slice(2);
const errors: string[] = [];
const warnings: string[] = [];
const ok: string[] = [];

export function readVars(file: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of readFileSync(file, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m) out[m[1]!] = m[2]!.replace(/^(['"])(.*)\1$/, "$2");
  }
  return out;
}

/** JSON with comments: drops // and /* *\/ comments outside strings, and trailing commas. */
export function parseJsonc(text: string): any {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (ch === '"') {
      let j = i + 1;
      while (j < text.length && text[j] !== '"') j += text[j] === "\\" ? 2 : 1;
      out += text.slice(i, j + 1);
      i = j;
    } else if (ch === "/" && text[i + 1] === "/")
      while (i < text.length && text[i] !== "\n") i++;
    else if (ch === "/" && text[i + 1] === "*") {
      i = text.indexOf("*/", i + 2) + 1;
    } else out += ch;
  }
  return JSON.parse(out.replace(/,(\s*[}\]])/g, "$1"));
}

function validate(vars: Record<string, string>, label: string) {
  try {
    const c = loadConfig(vars);
    ok.push(
      `${label}: ${c.env}, payments ${c.payments.provider}, SMS ${c.sms.provider}, ` +
        `test codes ${c.devCodes ? "on" : "off"}, API docs ${c.apiDocs ? "on" : "off"}`,
    );
    return c;
  } catch (e) {
    if (e instanceof ConfigError)
      errors.push(...e.problems.map((p) => `${label}: ${p}`));
    else throw e;
    return null;
  }
}

function checkSiteBuild(production: boolean) {
  const html = join(WEB, "index.html");
  if (
    production &&
    readFileSync(html, "utf8").includes('name="robots" content="noindex')
  )
    warnings.push(
      'apps/web/index.html still has <meta name="robots" content="noindex">: remove it at launch',
    );
}

if (args.includes("--production")) {
  // Cloudflare: plain settings live in wrangler.jsonc, secrets in Cloudflare.
  const wrangler = parseJsonc(
    readFileSync(join(API, "wrangler.jsonc"), "utf8"),
  );
  const vars: Record<string, string> = { ...wrangler.vars };
  const hd = wrangler.hyperdrive?.[0]?.id as string | undefined;
  if (!hd || /REPLACE/.test(hd))
    errors.push(
      "wrangler.jsonc: hyperdrive id is a placeholder; run `pnpm cf:setup`",
    );
  else ok.push(`Hyperdrive ${hd}`);
  let names: string[] | null = null;
  try {
    const raw = execFileSync(
      "npx",
      ["wrangler", "secret", "list", "--format", "json"],
      {
        cwd: API,
        stdio: ["ignore", "pipe", "ignore"],
        timeout: 60_000,
      },
    ).toString();
    names = (JSON.parse(raw) as { name: string }[]).map((s) => s.name);
  } catch {
    warnings.push(
      "Could not list Cloudflare secrets (run `npx wrangler login`); secret names were not checked",
    );
  }
  // Secret values are never readable, so stand in a valid-looking value for each one that exists.
  const SECRETS = [
    "JWT_SECRET",
    "PIN_PEPPER",
    "APP_KEY",
    "RAZORPAY_KEY_ID",
    "RAZORPAY_KEY_SECRET",
    "RAZORPAY_WEBHOOK_SECRET",
    "MSG91_AUTH_KEY",
    "MSG91_TEMPLATE_ID",
  ];
  for (const k of SECRETS)
    if (!names || names.includes(k))
      vars[k] ??=
        k === "RAZORPAY_KEY_ID"
          ? "rzp_live_set"
          : "set-in-cloudflare-".repeat(3);
  validate(vars, "Cloudflare production");
  if (vars.AUTH_DEV_CODES)
    errors.push(
      "wrangler.jsonc: remove AUTH_DEV_CODES from the production vars",
    );
  checkSiteBuild(true);
} else {
  const file = args.includes("--file")
    ? args[args.indexOf("--file") + 1]
    : join(API, ".dev.vars");
  const fromFile = file && existsSync(file) ? readVars(file) : {};
  if (args.includes("--file") && !existsSync(file!))
    errors.push(`${file} does not exist`);
  if (!args.includes("--file") && !existsSync(file!))
    warnings.push(
      "apps/api/.dev.vars not found: built-in development secrets will be used (run `pnpm setup:local`)",
    );
  const vars = { ...fromFile } as Record<string, string>;
  for (const [k, v] of Object.entries(process.env))
    if (/^[A-Z0-9_]+$/.test(k) && v) vars[k] = v;
  const c = validate(vars, args.includes("--file") ? file! : "Local");
  if (c?.env === "production" && !vars.DATABASE_URL)
    errors.push("DATABASE_URL is required in production");
  if (!existsSync(join(WEB, "dist/index.html")))
    warnings.push(
      "No site build yet: `pnpm start` builds it, or `pnpm --filter @ros/web build:live`",
    );
  checkSiteBuild(c?.env === "production");
}

for (const m of ok) console.log(`  ok    ${m}`);
for (const m of warnings) console.log(`  warn  ${m}`);
for (const m of errors) console.log(`  FIX   ${m}`);
console.log(
  errors.length
    ? `\n${errors.length} problem(s) to fix.`
    : "\nConfiguration looks good.",
);
process.exit(errors.length ? 1 : 0);
