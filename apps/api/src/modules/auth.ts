// Sign-in for guests (phone OTP) and staff (PIN with optional TOTP two-step), sessions and refresh.
import { Hono, type Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { and, desc, eq, gt, isNull } from "drizzle-orm";
import {
  OtpRequestInput,
  OtpVerifyInput,
  RegisterInput,
  StaffLoginInput,
  StaffTwoFactorInput,
} from "@ros/contracts";
import {
  customers,
  otpChallenges,
  pointsLedger,
  sessions,
  staff,
} from "@ros/db";
import {
  decrypt,
  hashSecret,
  randomToken,
  sha256,
  totp,
  verifySecret,
  verifyTotp,
} from "@ros/db/crypto";
import type { AppEnv, Principal } from "../env.js";
import { clientIp } from "../lib/request.js";
import { audit } from "../lib/audit.js";
import { AppError, badRequest, unauthorized } from "../lib/errors.js";
import { otpCode, uid } from "../lib/ids.js";
import { limit } from "../lib/ratelimit.js";
import { signAccess, signTicket, verifyTicket } from "../lib/tokens.js";
import { readBody } from "../lib/validate.js";
import { liveCatalog } from "./catalog.js";
import { customerDto, linkGuestHistory } from "./customers.js";

const COOKIE = { customer: "ros_rt", staff: "ros_srt" } as const;
const PATH = { customer: "/api/v1/auth", staff: "/api/v1/admin/auth" } as const;
const TTL = { customer: 30 * 86400, staff: 12 * 3600 } as const;
const ip = clientIp;

async function openSession(c: Context<AppEnv>, p: Omit<Principal, "sid">) {
  const { db, config, now } = c.var.deps;
  const rid = c.var.restaurant.id;
  const refresh = randomToken(32);
  const sid = uid("ses");
  await db.insert(sessions).values({
    id: sid,
    restaurantId: rid,
    kind: p.kind,
    subjectId: p.id,
    refreshHash: await sha256(refresh),
    userAgent: c.req.header("user-agent")?.slice(0, 200) ?? null,
    expiresAt: new Date(now() + TTL[p.kind] * 1000),
  });
  setCookie(c, COOKIE[p.kind], refresh, {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: "Lax",
    path: PATH[p.kind],
    maxAge: TTL[p.kind],
  });
  return signAccess(config.jwtSecret, rid, { ...p, sid });
}

/** Rotates the refresh cookie and returns a fresh access token. */
async function rotate(c: Context<AppEnv>, kind: "customer" | "staff") {
  const { db, config, now } = c.var.deps;
  const token = getCookie(c, COOKIE[kind]);
  if (!token) throw unauthorized("Session expired");
  const [s] = await db
    .select()
    .from(sessions)
    .where(
      and(
        eq(sessions.refreshHash, await sha256(token)),
        eq(sessions.kind, kind),
        isNull(sessions.revokedAt),
      ),
    );
  if (
    !s ||
    s.expiresAt.getTime() < now() ||
    s.restaurantId !== c.var.restaurant.id
  ) {
    deleteCookie(c, COOKIE[kind], { path: PATH[kind] });
    throw unauthorized("Session expired");
  }
  let p: Omit<Principal, "sid">;
  if (kind === "staff") {
    const [m] = await db.select().from(staff).where(eq(staff.id, s.subjectId));
    if (!m || !m.active) throw unauthorized("Profile is inactive");
    p = { kind, id: m.id, role: m.role, name: m.name };
  } else {
    const [u] = await db
      .select()
      .from(customers)
      .where(eq(customers.id, s.subjectId));
    if (!u || u.deletedAt) throw unauthorized("Account not found");
    p = { kind, id: u.id };
  }
  const next = randomToken(32);
  await db
    .update(sessions)
    .set({ refreshHash: await sha256(next) })
    .where(eq(sessions.id, s.id));
  setCookie(c, COOKIE[kind], next, {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: "Lax",
    path: PATH[kind],
    maxAge: Math.max(60, Math.floor((s.expiresAt.getTime() - now()) / 1000)),
  });
  return {
    accessToken: await signAccess(config.jwtSecret, c.var.restaurant.id, {
      ...p,
      sid: s.id,
    }),
    principal: p,
  };
}

async function logout(c: Context<AppEnv>, kind: "customer" | "staff") {
  const token = getCookie(c, COOKIE[kind]);
  if (token)
    await c.var.deps.db
      .update(sessions)
      .set({ revokedAt: new Date() })
      .where(eq(sessions.refreshHash, await sha256(token)));
  deleteCookie(c, COOKIE[kind], { path: PATH[kind] });
}

/* ------------------------------------------------------------------ guests */
export const authRoutes = new Hono<AppEnv>()
  .post("/otp/request", async (c) => {
    const { phone } = await readBody(c, OtpRequestInput);
    const { db, sms, config, now } = c.var.deps;
    const rid = c.var.restaurant.id;
    await limit(db, `otp:ip:${ip(c)}`, 20, 3600, now());
    await limit(db, `otp:ph:${rid}:${phone}`, 3, 600, now());
    const code = otpCode();
    await db.insert(otpChallenges).values({
      id: uid("otp"),
      restaurantId: rid,
      phone,
      codeHash: await hashSecret(config.pinPepper, `otp:${phone}`, code),
      expiresAt: new Date(now() + 5 * 60_000),
    });
    await sms.sendOtp(phone, code);
    return c.json({
      sent: true,
      expiresIn: 300,
      ...(config.devCodes ? { devCode: code } : {}),
    });
  })
  .post("/otp/verify", async (c) => {
    const { phone, code } = await readBody(c, OtpVerifyInput);
    const { db, config, now } = c.var.deps;
    const rid = c.var.restaurant.id;
    await limit(db, `otpv:ip:${ip(c)}`, 30, 3600, now());
    const [ch] = await db
      .select()
      .from(otpChallenges)
      .where(
        and(
          eq(otpChallenges.restaurantId, rid),
          eq(otpChallenges.phone, phone),
          isNull(otpChallenges.consumedAt),
          gt(otpChallenges.expiresAt, new Date(now())),
        ),
      )
      .orderBy(desc(otpChallenges.createdAt))
      .limit(1);
    if (!ch || ch.attempts >= 5)
      throw badRequest(
        "otp_expired",
        "That code has expired. Request a new one.",
      );
    const ok = await verifySecret(
      config.pinPepper,
      `otp:${phone}`,
      code,
      ch.codeHash,
    );
    if (!ok) {
      await db
        .update(otpChallenges)
        .set({ attempts: ch.attempts + 1 })
        .where(eq(otpChallenges.id, ch.id));
      throw badRequest("otp_wrong", "That code doesn’t match.");
    }
    await db
      .update(otpChallenges)
      .set({ consumedAt: new Date() })
      .where(eq(otpChallenges.id, ch.id));
    const [u] = await db
      .select()
      .from(customers)
      .where(and(eq(customers.restaurantId, rid), eq(customers.phone, phone)));
    if (!u || u.deletedAt) {
      const ticket = await signTicket(
        config.jwtSecret,
        "register",
        { phone, rid },
        900,
      );
      return c.json({ status: "needs_name" as const, ticket });
    }
    await linkGuestHistory(db, rid, phone, u.id);
    const accessToken = await openSession(c, { kind: "customer", id: u.id });
    return c.json({
      status: "ok" as const,
      accessToken,
      customer: await customerDto(db, u),
      isNew: false,
    });
  })
  .post("/register", async (c) => {
    const { ticket, name } = await readBody(c, RegisterInput);
    const { db, config } = c.var.deps;
    const r = c.var.restaurant;
    const t = await verifyTicket(config.jwtSecret, "register", ticket);
    if (!t || t.rid !== r.id)
      throw badRequest("ticket_expired", "Please verify your number again.");
    const phone = String(t.phone);
    const live = await liveCatalog(db, r.id, r.liveVersion);
    const welcome = live.data.settings.welcome;
    const u = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(customers)
        .where(
          and(eq(customers.restaurantId, r.id), eq(customers.phone, phone)),
        );
      if (existing && !existing.deletedAt) return existing;
      const id = existing?.id ?? uid("cus");
      const row = {
        id,
        restaurantId: r.id,
        phone,
        name,
        points: welcome,
        deletedAt: null,
        blocked: false,
        favs: [],
      };
      if (existing)
        await tx.update(customers).set(row).where(eq(customers.id, id));
      else await tx.insert(customers).values(row);
      if (welcome)
        await tx
          .insert(pointsLedger)
          .values({ customerId: id, delta: welcome, reason: "Welcome points" });
      const [n] = await tx.select().from(customers).where(eq(customers.id, id));
      return n!;
    });
    await linkGuestHistory(db, r.id, phone, u.id);
    const accessToken = await openSession(c, { kind: "customer", id: u.id });
    return c.json({
      status: "ok" as const,
      accessToken,
      customer: await customerDto(db, u),
      isNew: true,
    });
  })
  .post("/refresh", async (c) => {
    const { accessToken, principal: p } = await rotate(c, "customer");
    const [u] = await c.var.deps.db
      .select()
      .from(customers)
      .where(eq(customers.id, p.id));
    return c.json({
      accessToken,
      customer: await customerDto(c.var.deps.db, u!),
    });
  })
  .post("/logout", async (c) => {
    await logout(c, "customer");
    return c.json({ ok: true });
  });

/* ------------------------------------------------------------------ staff */
const LOCK_AFTER = 5;
const LOCK_MS = 5 * 60_000;

export const staffAuthRoutes = new Hono<AppEnv>()
  /** Profiles for the sign-in picker. Names and roles only. */
  .get("/directory", async (c) => {
    const rows = await c.var.deps.db
      .select({
        id: staff.id,
        name: staff.name,
        role: staff.role,
        twofa: staff.twofa,
      })
      .from(staff)
      .where(
        and(
          eq(staff.restaurantId, c.var.restaurant.id),
          eq(staff.active, true),
        ),
      );
    return c.json({ staff: rows });
  })
  .post("/login", async (c) => {
    const { staffId, pin } = await readBody(c, StaffLoginInput);
    const { db, config, now } = c.var.deps;
    await limit(db, `staff:ip:${ip(c)}`, 30, 600, now());
    const [m] = await db
      .select()
      .from(staff)
      .where(
        and(eq(staff.id, staffId), eq(staff.restaurantId, c.var.restaurant.id)),
      );
    if (!m || !m.active) throw unauthorized("That PIN does not match.");
    if (m.lockedUntil && m.lockedUntil.getTime() > now())
      throw new AppError(
        423,
        "locked",
        "Too many attempts. Wait a few minutes and try again.",
      );
    const ok = await verifySecret(
      config.pinPepper,
      `staff:${m.id}`,
      pin,
      m.pinHash,
    );
    if (!ok) {
      const n = m.failedAttempts + 1;
      await db
        .update(staff)
        .set({
          failedAttempts: n >= LOCK_AFTER ? 0 : n,
          lockedUntil: n >= LOCK_AFTER ? new Date(now() + LOCK_MS) : null,
        })
        .where(eq(staff.id, m.id));
      throw unauthorized("That PIN does not match.");
    }
    await db
      .update(staff)
      .set({ failedAttempts: 0, lockedUntil: null })
      .where(eq(staff.id, m.id));
    if (m.twofa && m.totpSecretEnc) {
      const challenge = await signTicket(
        config.jwtSecret,
        "staff2fa",
        { sid: m.id },
        300,
      );
      const devCode = config.devCodes
        ? await totp(await decrypt(config.appKey, m.totpSecretEnc), now())
        : undefined;
      return c.json({
        status: "2fa" as const,
        challenge,
        ...(devCode ? { devCode } : {}),
      });
    }
    return c.json(await staffSignedIn(c, m));
  })
  .post("/2fa", async (c) => {
    const { challenge, code } = await readBody(c, StaffTwoFactorInput);
    const { db, config, now } = c.var.deps;
    await limit(db, `staff2fa:ip:${ip(c)}`, 20, 600, now());
    const t = await verifyTicket(config.jwtSecret, "staff2fa", challenge);
    if (!t) throw unauthorized("Sign in again.");
    const [m] = await db
      .select()
      .from(staff)
      .where(eq(staff.id, String(t.sid)));
    if (!m || !m.active || !m.totpSecretEnc)
      throw unauthorized("Sign in again.");
    if (
      !(await verifyTotp(
        await decrypt(config.appKey, m.totpSecretEnc),
        code,
        now(),
      ))
    )
      throw unauthorized("That verification code does not match.");
    return c.json(await staffSignedIn(c, m));
  })
  .post("/refresh", async (c) => {
    const { accessToken, principal: p } = await rotate(c, "staff");
    return c.json({
      accessToken,
      staff: { id: p.id, name: p.name, role: p.role },
    });
  })
  .post("/logout", async (c) => {
    await logout(c, "staff");
    return c.json({ ok: true });
  });

async function staffSignedIn(c: Context<AppEnv>, m: typeof staff.$inferSelect) {
  const accessToken = await openSession(c, {
    kind: "staff",
    id: m.id,
    role: m.role,
    name: m.name,
  });
  c.set("principal", {
    kind: "staff",
    id: m.id,
    role: m.role,
    name: m.name,
    sid: "",
  });
  await audit(c, "Signed in");
  return {
    status: "ok" as const,
    accessToken,
    staff: { id: m.id, name: m.name, role: m.role },
  };
}
