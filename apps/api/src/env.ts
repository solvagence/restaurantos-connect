import type { Db } from "@ros/db";
import type { Publisher } from "./realtime/publisher.js";
import type { PaymentProvider } from "./providers/payments.js";
import type { SmsSender } from "./providers/sms.js";
import type { MediaStore } from "./providers/media.js";

/** Runtime configuration, validated once per isolate from Worker bindings or process.env. */
export interface Config {
  env: "development" | "staging" | "production";
  restaurantId: string;
  jwtSecret: string;
  pinPepper: string;
  appKey: string;
  /** Returns OTP and two-step codes in API responses. Development and staging only. */
  devCodes: boolean;
  allowedOrigins: string[];
  cookieSecure: boolean;
  publicBaseUrl: string;
  /** Serves the interactive API reference at /api/docs. Off in production unless API_DOCS=true. */
  apiDocs: boolean;
  /** Node only: take the client IP from X-Forwarded-For (set when running behind a proxy you control). */
  trustProxy: boolean;
  dbMaxConnections: number;
  payments:
    | { provider: "mock" }
    | {
        provider: "razorpay";
        keyId: string;
        keySecret: string;
        webhookSecret: string;
      };
  sms:
    | { provider: "console" }
    | { provider: "msg91"; authKey: string; templateId: string };
}

export interface Deps {
  db: Db;
  config: Config;
  realtime: Publisher;
  payments: PaymentProvider;
  sms: SmsSender;
  media: MediaStore | null;
  now: () => number;
  /** Upgrades an authorised request to a WebSocket subscribed to the given topics. */
  realtimeUpgrade:
    | ((
        req: Request,
        restaurantId: string,
        topics: string[],
      ) => Response | Promise<Response>)
    | null;
}

export interface Principal {
  kind: "staff" | "customer";
  id: string;
  sid: string;
  role?: "owner" | "manager" | "kitchen" | "cashier" | "editor";
  name?: string;
}

export interface RestaurantCtx {
  id: string;
  name: string;
  timezone: string;
  orderPrefix: string;
  liveVersion: number | null;
}

export type AppEnv = {
  Variables: {
    deps: Deps;
    requestId: string;
    restaurant: RestaurantCtx;
    principal: Principal | null;
  };
};

/** Every configuration problem found at start-up, reported together. */
export class ConfigError extends Error {
  constructor(readonly problems: string[]) {
    super(`Configuration is not valid:\n  - ${problems.join("\n  - ")}`);
    this.name = "ConfigError";
  }
}

/** Used only when APP_ENV=development and the secret is not set, so a fresh checkout runs with no setup. */
const DEV_SECRETS = {
  JWT_SECRET: "development-only-jwt-secret-not-for-production",
  PIN_PEPPER: "development-only-pin-pepper",
  APP_KEY: "development-only-app-key",
} as const;
const ENVS = ["development", "staging", "production"] as const;
const PLACEHOLDER = /change-me|replace|development-only/i;

/**
 * Reads and validates the whole configuration. The rules are strict in production: real payment
 * gateway and SMS provider with their keys, long secrets, no test codes. Throws a ConfigError listing
 * every problem at once.
 */
export function loadConfig(src: Record<string, unknown>): Config {
  const get = (k: string) => {
    const v = src[k];
    return typeof v === "string" && v.trim() !== "" ? v.trim() : undefined;
  };
  const problems: string[] = [];
  const rawEnv = get("APP_ENV") ?? "development";
  if (!ENVS.includes(rawEnv as Config["env"]))
    problems.push(
      `APP_ENV must be one of ${ENVS.join(", ")} (got "${rawEnv}")`,
    );
  const env = (
    ENVS.includes(rawEnv as Config["env"]) ? rawEnv : "development"
  ) as Config["env"];
  const prod = env === "production";

  const secret = (k: keyof typeof DEV_SECRETS) => {
    const v = get(k);
    if (!v) {
      if (env === "development") return DEV_SECRETS[k];
      problems.push(
        `${k} is required (generate one with: openssl rand -base64 48)`,
      );
      return "";
    }
    if (prod && v.length < 32)
      problems.push(`${k} must be at least 32 characters in production`);
    if (prod && PLACEHOLDER.test(v))
      problems.push(`${k} still holds a placeholder value`);
    return v;
  };
  const jwtSecret = secret("JWT_SECRET");
  const pinPepper = secret("PIN_PEPPER");
  const appKey = secret("APP_KEY");

  const rawDevCodes = get("AUTH_DEV_CODES");
  const devCodes =
    rawDevCodes === "true" ||
    (rawDevCodes === undefined && env === "development");
  if (prod && devCodes)
    problems.push("AUTH_DEV_CODES must be off in production");

  const payProvider = get("PAYMENTS") ?? (prod ? "razorpay" : "mock");
  let payments: Config["payments"] = { provider: "mock" };
  if (payProvider === "razorpay") {
    const keyId = get("RAZORPAY_KEY_ID");
    const keySecret = get("RAZORPAY_KEY_SECRET");
    const webhookSecret = get("RAZORPAY_WEBHOOK_SECRET");
    for (const [k, v] of [
      ["RAZORPAY_KEY_ID", keyId],
      ["RAZORPAY_KEY_SECRET", keySecret],
      ["RAZORPAY_WEBHOOK_SECRET", webhookSecret],
    ] as const)
      if (!v) problems.push(`${k} is required when PAYMENTS=razorpay`);
    if (prod && keyId?.startsWith("rzp_test_"))
      problems.push(
        "RAZORPAY_KEY_ID is a test key; use live keys in production",
      );
    payments = {
      provider: "razorpay",
      keyId: keyId ?? "",
      keySecret: keySecret ?? "",
      webhookSecret: webhookSecret ?? "",
    };
  } else if (payProvider !== "mock")
    problems.push(`PAYMENTS must be mock or razorpay (got "${payProvider}")`);
  else if (prod)
    problems.push(
      "PAYMENTS=mock is not allowed in production; set PAYMENTS=razorpay",
    );

  const smsProvider = get("SMS") ?? (prod ? "msg91" : "console");
  let sms: Config["sms"] = { provider: "console" };
  if (smsProvider === "msg91") {
    const authKey = get("MSG91_AUTH_KEY");
    const templateId = get("MSG91_TEMPLATE_ID");
    if (!authKey) problems.push("MSG91_AUTH_KEY is required when SMS=msg91");
    if (!templateId)
      problems.push("MSG91_TEMPLATE_ID is required when SMS=msg91");
    sms = {
      provider: "msg91",
      authKey: authKey ?? "",
      templateId: templateId ?? "",
    };
  } else if (smsProvider !== "console")
    problems.push(`SMS must be console or msg91 (got "${smsProvider}")`);
  else if (prod)
    problems.push(
      "SMS=console is not allowed in production (guests would never receive codes); set SMS=msg91",
    );

  const allowedOrigins = (get("ALLOWED_ORIGINS") ?? "")
    .split(",")
    .map((s) => s.trim().replace(/\/$/, ""))
    .filter(Boolean);
  for (const o of allowedOrigins)
    if (!/^https?:\/\/[^/]+$/.test(o))
      problems.push(
        `ALLOWED_ORIGINS entry "${o}" must look like https://example.com`,
      );
    else if (prod && o.startsWith("http:"))
      problems.push(
        `ALLOWED_ORIGINS entry "${o}" must use https in production`,
      );

  const dbMax = Number(get("DB_MAX_CONNECTIONS") ?? 5);
  if (!Number.isInteger(dbMax) || dbMax < 1 || dbMax > 50)
    problems.push("DB_MAX_CONNECTIONS must be a whole number from 1 to 50");

  if (problems.length) throw new ConfigError(problems);
  return {
    env,
    restaurantId: get("RESTAURANT_ID") ?? "r_imperial",
    jwtSecret,
    pinPepper,
    appKey,
    devCodes,
    allowedOrigins,
    cookieSecure: env !== "development",
    publicBaseUrl: get("PUBLIC_BASE_URL") ?? "",
    apiDocs: get("API_DOCS") ? get("API_DOCS") === "true" : !prod,
    trustProxy: get("TRUST_PROXY") === "true",
    dbMaxConnections: dbMax,
    payments,
    sms,
  };
}
