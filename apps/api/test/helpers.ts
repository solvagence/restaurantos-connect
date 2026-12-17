import { createPgliteDb } from "@ros/db/pglite";
import { DEMO_STAFF, seedRestaurant } from "@ros/db";
import { createApp } from "../src/app.js";
import { loadConfig, type Deps } from "../src/env.js";
import { MemoryMedia } from "../src/providers/media.js";
import { MockPayments } from "../src/providers/payments.js";
import { MemoryPublisher } from "../src/realtime/publisher.js";

/** 1 PM in Kishanganj on 16 Dec 2026: inside opening hours. */
export const NOON_IST = Date.UTC(2026, 11, 16, 7, 30);

const auth = (token: string) => ({ authorization: `Bearer ${token}` });

export async function setup(opts: { now?: number } = {}) {
  const { db, close } = await createPgliteDb();
  const config = loadConfig({
    JWT_SECRET: "test-jwt-secret-test-jwt-secret-1234",
    PIN_PEPPER: "pep",
    APP_KEY: "key",
    AUTH_DEV_CODES: "true",
  });
  await seedRestaurant(db, {
    staff: DEMO_STAFF,
    pepper: config.pinPepper,
    appKey: config.appKey,
  });
  const clock = { t: opts.now ?? NOON_IST };
  const realtime = new MemoryPublisher();
  const sent: { phone: string; code: string }[] = [];
  const deps: Deps = {
    db,
    config,
    realtime,
    payments: new MockPayments(),
    sms: {
      name: "test",
      sendOtp: async (phone, code) => void sent.push({ phone, code }),
    },
    media: new MemoryMedia(),
    now: () => clock.t,
    realtimeUpgrade: () => new Response("upgraded", { status: 200 }),
  };
  const app = createApp(() => deps);
  const cookies = new Map<string, string>();
  async function req(
    method: string,
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ) {
    const h: Record<string, string> = { ...headers };
    if (body !== undefined) h["content-type"] = "application/json";
    if (cookies.size)
      h.cookie = [...cookies].map(([k, v]) => `${k}=${v}`).join("; ");
    const res = await app.request(path, {
      method,
      headers: h,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    for (const sc of (
      res.headers as unknown as { getSetCookie(): string[] }
    ).getSetCookie()) {
      const [kv] = sc.split(";");
      const [k, v] = kv!.split("=");
      if (v) cookies.set(k!, v);
      else cookies.delete(k!);
    }
    const text = await res.text();
    let json: any = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = text;
    }
    return { status: res.status, json, headers: res.headers };
  }
  async function staffLogin(id: string, pin: string) {
    const r = await req("POST", "/api/v1/admin/auth/login", {
      staffId: id,
      pin,
    });
    if (r.json.status === "2fa") {
      const r2 = await req("POST", "/api/v1/admin/auth/2fa", {
        challenge: r.json.challenge,
        code: r.json.devCode,
      });
      return r2.json.accessToken as string;
    }
    return r.json.accessToken as string;
  }
  async function guestLogin(phone: string, name = "Aman Khan") {
    await req("POST", "/api/v1/auth/otp/request", { phone });
    const code = sent.at(-1)!.code;
    const v = await req("POST", "/api/v1/auth/otp/verify", { phone, code });
    if (v.json.status === "ok") return v.json.accessToken as string;
    const r = await req("POST", "/api/v1/auth/register", {
      ticket: v.json.ticket,
      name,
    });
    return r.json.accessToken as string;
  }
  return {
    app,
    db,
    deps,
    realtime,
    clock,
    sent,
    req,
    auth,
    staffLogin,
    guestLogin,
    close,
    cookies,
  };
}

export const DELIVERY = {
  mode: "delivery" as const,
  name: "Aman Khan",
  phone: "9876543210",
  addr: "House 12, Line Bazar Road",
  landmark: "Near clock tower",
  pin: "855107",
  payment: "cod" as const,
};
