import { afterEach, describe, expect, it } from "vitest";
import catalog from "../../../packages/db/seed/catalog.json" with { type: "json" };
import { ConfigError, loadConfig } from "../src/env.js";
import { sniffImage } from "../src/modules/admin.js";
import { DELIVERY, setup } from "./helpers.js";

type S = Awaited<ReturnType<typeof setup>>;
let s: S | undefined;
afterEach(async () => {
  await s?.close();
  s = undefined;
});

const LONG = "x".repeat(40);
const PROD = {
  APP_ENV: "production",
  JWT_SECRET: "a" + LONG,
  PIN_PEPPER: "b" + LONG,
  APP_KEY: "c" + LONG,
  RAZORPAY_KEY_ID: "rzp_live_abc",
  RAZORPAY_KEY_SECRET: "secret",
  RAZORPAY_WEBHOOK_SECRET: "whsec",
  MSG91_AUTH_KEY: "key",
  MSG91_TEMPLATE_ID: "tpl",
};
const problems = (src: Record<string, string>) => {
  try {
    loadConfig(src);
    return [];
  } catch (e) {
    expect(e).toBeInstanceOf(ConfigError);
    return (e as ConfigError).problems;
  }
};

describe("configuration", () => {
  it("runs a fresh checkout in development with no settings", () => {
    const c = loadConfig({});
    expect(c.env).toBe("development");
    expect(c.payments.provider).toBe("mock");
    expect(c.sms.provider).toBe("console");
    expect(c.apiDocs).toBe(true);
    expect(c.devCodes).toBe(true);
  });

  it("allows development test codes to be explicitly disabled", () => {
    expect(loadConfig({ AUTH_DEV_CODES: "false" }).devCodes).toBe(false);
  });

  it("accepts a complete production configuration and defaults to the real providers", () => {
    const c = loadConfig(PROD);
    expect(c.payments.provider).toBe("razorpay");
    expect(c.sms.provider).toBe("msg91");
    expect(c.apiDocs).toBe(false);
    expect(c.cookieSecure).toBe(true);
  });

  it("lists every production problem at once", () => {
    const p = problems({
      APP_ENV: "production",
      JWT_SECRET: "short",
      APP_KEY: "development-only-app-key-padding-padding",
      AUTH_DEV_CODES: "true",
      PAYMENTS: "mock",
      SMS: "console",
      ALLOWED_ORIGINS: "http://shop.example.com",
    });
    expect(p).toEqual(
      expect.arrayContaining([
        "JWT_SECRET must be at least 32 characters in production",
        expect.stringContaining("PIN_PEPPER is required"),
        "APP_KEY still holds a placeholder value",
        "AUTH_DEV_CODES must be off in production",
        expect.stringContaining("PAYMENTS=mock is not allowed"),
        expect.stringContaining("SMS=console is not allowed"),
        expect.stringContaining("must use https"),
      ]),
    );
  });

  it("refuses a half-configured gateway or SMS provider and test keys in production", () => {
    expect(problems({ ...PROD, RAZORPAY_WEBHOOK_SECRET: "" })).toContain(
      "RAZORPAY_WEBHOOK_SECRET is required when PAYMENTS=razorpay",
    );
    expect(problems({ ...PROD, MSG91_TEMPLATE_ID: "" })).toContain(
      "MSG91_TEMPLATE_ID is required when SMS=msg91",
    );
    expect(problems({ ...PROD, RAZORPAY_KEY_ID: "rzp_test_1" })[0]).toMatch(
      /test key/,
    );
    expect(problems({ APP_ENV: "prod" })[0]).toMatch(/APP_ENV must be one of/);
    expect(problems({ APP_ENV: "staging" })).toHaveLength(3);
  });
});

describe("hardening", () => {
  it("readiness checks the database and the published menu; docs follow the setting", async () => {
    s = await setup();
    const ready = await s.req("GET", "/api/health/ready");
    expect(ready.status).toBe(200);
    expect(ready.json.checks).toEqual({
      database: true,
      restaurant: true,
      publishedMenu: true,
    });
    expect((await s.req("GET", "/api/docs")).status).toBe(200);
    s.deps.config.apiDocs = false;
    expect((await s.req("GET", "/api/docs")).status).toBe(404);
    expect((await s.req("GET", "/api/openapi.json")).status).toBe(404);
  });

  it("caps request sizes", async () => {
    s = await setup();
    const big = { ...DELIVERY, lines: [], note: "x".repeat(70 * 1024) };
    const r = await s.req("POST", "/api/v1/orders", big);
    expect(r.status).toBe(413);
    expect(r.json.error.code).toBe("too_large");
  });

  it("limits orders per phone number", async () => {
    s = await setup();
    const dish = catalog.menu[0]!;
    const body = {
      ...DELIVERY,
      payment: "cod",
      lines: [{ id: dish.id, portion: 0, qty: 1 }],
    };
    const codes: number[] = [];
    for (let i = 0; i < 11; i++)
      codes.push((await s.req("POST", "/api/v1/orders", body)).status);
    expect(codes.slice(0, 10)).not.toContain(429);
    expect(codes[10]).toBe(429);
  });

  it("identifies images by their content, not their declared type", async () => {
    const png = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ]);
    const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
    const webp = new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 ");
    const avif = new TextEncoder().encode("\0\0\0\x1cftypavif");
    const html = new TextEncoder().encode("<svg onload=alert(1)>");
    expect([png, jpg, webp, avif, html].map(sniffImage)).toEqual([
      "png",
      "jpg",
      "webp",
      "avif",
      null,
    ]);

    s = await setup();
    const tok = await s.staffLogin("s1", "1111");
    const upload = (body: Uint8Array) =>
      s!.app.request("/api/v1/admin/media", {
        method: "POST",
        headers: {
          "content-type": "image/png",
          authorization: `Bearer ${tok}`,
        },
        body,
      });
    expect((await upload(html)).status).toBe(400);
    const ok = await upload(png);
    expect(ok.status).toBe(201);
  });
});
