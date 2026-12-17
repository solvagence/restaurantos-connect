import { SignJWT, jwtVerify } from "jose";
import type { Principal } from "../env.js";

const ISSUER = "restaurantos";
const key = (secret: string) => new TextEncoder().encode(secret);

/** Short-lived access token (15 minutes). Refresh tokens are opaque and live in an httpOnly cookie. */
export async function signAccess(
  secret: string,
  rid: string,
  p: Principal,
  ttlSec = 900,
) {
  return new SignJWT({
    kind: p.kind,
    rid,
    sid: p.sid,
    ...(p.role ? { role: p.role, name: p.name } : {}),
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(p.id)
    .setIssuer(ISSUER)
    .setAudience(p.kind)
    .setIssuedAt()
    .setExpirationTime(`${ttlSec}s`)
    .sign(key(secret));
}
export async function verifyAccess(
  secret: string,
  rid: string,
  token: string,
): Promise<Principal | null> {
  try {
    const { payload } = await jwtVerify(token, key(secret), {
      issuer: ISSUER,
      algorithms: ["HS256"],
    });
    if (payload.rid !== rid || typeof payload.sub !== "string") return null;
    const kind =
      payload.kind === "staff"
        ? "staff"
        : payload.kind === "customer"
          ? "customer"
          : null;
    if (!kind || payload.aud !== kind) return null;
    return {
      kind,
      id: payload.sub,
      sid: String(payload.sid),
      role: payload.role as Principal["role"],
      name: payload.name as string | undefined,
    };
  } catch {
    return null;
  }
}

/** Signed short-lived tickets for multi-step flows (two-step login, new-guest registration). */
export async function signTicket(
  secret: string,
  purpose: string,
  data: Record<string, unknown>,
  ttlSec = 300,
) {
  return new SignJWT({ ...data, p: purpose })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(ISSUER)
    .setIssuedAt()
    .setExpirationTime(`${ttlSec}s`)
    .sign(key(secret));
}
export async function verifyTicket(
  secret: string,
  purpose: string,
  token: string,
) {
  try {
    const { payload } = await jwtVerify(token, key(secret), {
      issuer: ISSUER,
      algorithms: ["HS256"],
    });
    return payload.p === purpose ? payload : null;
  } catch {
    return null;
  }
}
