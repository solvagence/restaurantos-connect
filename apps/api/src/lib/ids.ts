import { randomInt, randomToken } from "@ros/db/crypto";

export const orderId = (prefix: string) =>
  `${prefix}-${randomInt(10000, 99999)}`;
export const bookingId = () => `BK-${randomInt(1000, 9999)}`;
export const ticketId = () => `TK-${randomInt(1000, 9999)}`;
export const uid = (prefix: string) => `${prefix}_${randomToken(12)}`;
export const otpCode = () => String(randomInt(0, 999999)).padStart(6, "0");
