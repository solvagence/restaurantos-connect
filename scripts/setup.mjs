#!/usr/bin/env node
// One-time local setup: checks Node, creates apps/api/.dev.vars with fresh random secrets.
// Safe to run again: an existing .dev.vars is never overwritten.
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const major = Number(process.versions.node.split(".")[0]);
if (major < 22) {
  console.error(
    `Node 22 or later is required (found ${process.versions.node}).`,
  );
  process.exit(1);
}
if (!existsSync(`${root}node_modules`)) {
  console.error("Install dependencies first: pnpm install");
  process.exit(1);
}

const target = `${root}apps/api/.dev.vars`;
if (existsSync(target))
  console.log("apps/api/.dev.vars already exists, left unchanged.");
else {
  const secret = () => randomBytes(36).toString("base64url");
  const text = readFileSync(`${root}apps/api/.dev.vars.example`, "utf8")
    .replace(/^JWT_SECRET=.*$/m, `JWT_SECRET=${secret()}`)
    .replace(/^PIN_PEPPER=.*$/m, `PIN_PEPPER=${secret()}`)
    .replace(/^APP_KEY=.*$/m, `APP_KEY=${secret()}`);
  writeFileSync(target, text, { mode: 0o600 });
  console.log("Created apps/api/.dev.vars with new development secrets.");
}
console.log(`
Ready. Next:
  pnpm dev     site + console with hot reload, API and a demo database   http://localhost:5173
  pnpm start   production build on one port                              http://localhost:8787
  pnpm demo    offline demo, no API                                      http://localhost:5173

Console demo PINs: owner 1111 (two-step code shown on screen), manager 2222, kitchen 3333,
cashier 4444, editor 5555. Guest OTP codes are shown on screen in development.`);
