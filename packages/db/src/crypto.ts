// Small Web Crypto toolkit that runs the same on Cloudflare Workers, Node and browsers.
const enc = new TextEncoder();

export const b64url = (buf: ArrayBuffer | Uint8Array) => {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = "";
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
export const fromB64url = (s: string): Uint8Array<ArrayBuffer> => {
  const b = atob(
    s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4),
  );
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
};
export const randomBytes = (n: number): Uint8Array<ArrayBuffer> =>
  crypto.getRandomValues(new Uint8Array(n));
export const randomToken = (n = 32) => b64url(randomBytes(n));
/** Uniform random integer in [min, max]. */
export const randomInt = (min: number, max: number) => {
  const range = max - min + 1;
  const limit = Math.floor(0xffffffff / range) * range;
  let x: number;
  do x = crypto.getRandomValues(new Uint32Array(1))[0]!;
  while (x >= limit);
  return min + (x % range);
};

export async function sha256(s: string) {
  return b64url(await crypto.subtle.digest("SHA-256", enc.encode(s)));
}
async function hmacKey(
  secret: string,
  hash: "SHA-256" | "SHA-1" = "SHA-256",
  raw?: Uint8Array<ArrayBuffer>,
) {
  return crypto.subtle.importKey(
    "raw",
    raw ?? enc.encode(secret),
    { name: "HMAC", hash },
    false,
    ["sign", "verify"],
  );
}
export async function hmac(secret: string, msg: string) {
  return b64url(
    await crypto.subtle.sign("HMAC", await hmacKey(secret), enc.encode(msg)),
  );
}
export async function hmacHex(secret: string, msg: string) {
  const b = new Uint8Array(
    await crypto.subtle.sign("HMAC", await hmacKey(secret), enc.encode(msg)),
  );
  return [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
}
/** Constant-time comparison of two strings. */
export function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

/**
 * Short secrets (staff PINs, OTP codes) are hashed with HMAC-SHA-256 keyed by a server-side pepper
 * and bound to their subject. A leaked database alone cannot be brute-forced without the pepper;
 * online guessing is stopped by attempt limits and lockouts.
 */
export const hashSecret = (pepper: string, subject: string, secret: string) =>
  hmac(pepper, `${subject}:${secret}`);
export async function verifySecret(
  pepper: string,
  subject: string,
  secret: string,
  hash: string,
) {
  return safeEqual(await hashSecret(pepper, subject, secret), hash);
}

/* ------------------------------------------------------------------ AES-GCM for secrets at rest */
async function aesKey(secret: string) {
  const k = await crypto.subtle.digest("SHA-256", enc.encode("aes:" + secret));
  return crypto.subtle.importKey("raw", k, "AES-GCM", false, [
    "encrypt",
    "decrypt",
  ]);
}
export async function encrypt(secret: string, plain: string) {
  const iv = randomBytes(12);
  const ct = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    await aesKey(secret),
    enc.encode(plain),
  );
  return `${b64url(iv)}.${b64url(ct)}`;
}
export async function decrypt(secret: string, box: string) {
  const [iv, ct] = box.split(".");
  const pt = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: fromB64url(iv!) },
    await aesKey(secret),
    fromB64url(ct!),
  );
  return new TextDecoder().decode(pt);
}

/* ------------------------------------------------------------------ TOTP (RFC 6238) for staff two-step */
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export const base32 = (b: Uint8Array) => {
  let bits = 0;
  let val = 0;
  let out = "";
  for (const x of b) {
    val = (val << 8) | x;
    bits += 8;
    while (bits >= 5) {
      out += B32[(val >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(val << (5 - bits)) & 31];
  return out;
};
const unbase32 = (s: string): Uint8Array<ArrayBuffer> => {
  let bits = 0;
  let val = 0;
  const out: number[] = [];
  for (const c of s.replace(/=+$/, "").toUpperCase()) {
    val = (val << 5) | B32.indexOf(c);
    bits += 5;
    if (bits >= 8) {
      out.push((val >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
};
export const newTotpSecret = () => base32(randomBytes(20));
export async function totp(secretB32: string, at = Date.now(), step = 30) {
  const counter = Math.floor(at / 1000 / step);
  const msg = new Uint8Array(8);
  new DataView(msg.buffer).setUint32(4, counter);
  new DataView(msg.buffer).setUint32(0, Math.floor(counter / 2 ** 32));
  const key = await hmacKey("", "SHA-1", unbase32(secretB32));
  const h = new Uint8Array(await crypto.subtle.sign("HMAC", key, msg));
  const o = h[h.length - 1]! & 15;
  const code =
    ((h[o]! & 127) << 24) | (h[o + 1]! << 16) | (h[o + 2]! << 8) | h[o + 3]!;
  return String(code % 1_000_000).padStart(6, "0");
}
/** Accepts the current code and one step either side for clock drift. */
export async function verifyTotp(
  secretB32: string,
  code: string,
  at = Date.now(),
) {
  for (const d of [-1, 0, 1])
    if (safeEqual(await totp(secretB32, at + d * 30_000), code)) return true;
  return false;
}
