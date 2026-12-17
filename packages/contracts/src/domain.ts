import { z } from "zod";
import {
  HHMM,
  ISODate,
  OrderMode,
  Phone,
  Pincode,
  Rupees,
  Stage,
} from "./common.js";

/* ================================================================== orders */
export const LineInput = z.object({
  id: z.string().min(1).max(60),
  portion: z.number().int().min(0).max(5),
  addons: z.array(z.string().max(60)).max(10).default([]),
  qty: z.number().int().min(1).max(50),
});

export const PaymentMethod = z.enum(["upi", "card", "nb", "wallet", "cod"]);
export type PaymentMethod = z.infer<typeof PaymentMethod>;

export const PlaceOrderInput = z
  .object({
    lines: z.array(LineInput).min(1).max(40),
    mode: OrderMode,
    name: z.string().trim().min(1).max(80),
    phone: Phone,
    addr: z.string().trim().max(240).default(""),
    landmark: z.string().trim().max(120).default(""),
    pin: Pincode.or(z.literal("")).default(""),
    slot: z.string().max(40).default("ASAP"),
    note: z.string().max(300).default(""),
    wa: z.boolean().default(true),
    coupon: z.string().max(16).nullable().default(null),
    tip: z
      .number()
      .int()
      .refine(
        (t) => [0, 20, 30, 50].includes(t),
        "Tip must be one of 0, 20, 30, 50",
      )
      .default(0),
    usePoints: z.boolean().default(false),
    payment: PaymentMethod,
    /** Label shown on the bill, for example "UPI · Google Pay". Never card numbers. */
    paymentLabel: z.string().max(60).optional(),
    saveAddress: z
      .object({ label: z.string().max(20).default("Home") })
      .nullable()
      .default(null),
    /** Price the guest saw; the order is rejected if the server total differs (prices changed). */
    expectedTotal: Rupees.optional(),
  })
  .superRefine((o, ctx) => {
    if (o.mode === "delivery") {
      if (o.addr.length < 8)
        ctx.addIssue({
          code: "custom",
          path: ["addr"],
          message: "Full delivery address needed",
        });
      if (!/^\d{6}$/.test(o.pin))
        ctx.addIssue({
          code: "custom",
          path: ["pin"],
          message: "6-digit pincode needed",
        });
    }
  });
export type PlaceOrderInput = z.infer<typeof PlaceOrderInput>;

export const OrderLine = z.object({
  key: z.string(),
  id: z.string(),
  name: z.string(),
  portion: z.number().int(),
  portionLabel: z.string(),
  addons: z.array(z.string()),
  unit: Rupees,
  qty: z.number().int(),
});

export const BillSchema = z.object({
  sub: Rupees,
  disc: Rupees,
  del: Rupees,
  pack: Rupees,
  gst: Rupees,
  total: Rupees,
});

export const PaymentStatus = z.enum([
  "pending",
  "paid",
  "cod",
  "failed",
  "refunded",
  "partially_refunded",
]);

/** Order as both apps read it (same field names as the existing frontend order objects). */
export const Order = z.object({
  id: z.string(),
  at: z.number(),
  items: z.array(OrderLine),
  coupon: z.string().nullable(),
  manual: z.literal(true),
  stage: Stage,
  times: z.record(z.string(), z.number()),
  name: z.string(),
  phone: z.string(),
  addr: z.string(),
  landmark: z.string(),
  pin: z.string(),
  slot: z.string(),
  note: z.string(),
  wa: z.boolean(),
  mode: OrderMode,
  pm: z.string(),
  payment: z.object({
    method: PaymentMethod,
    status: PaymentStatus,
    ref: z.string().nullable(),
  }),
  bill: BillSchema,
  tip: Rupees,
  redeemed: Rupees,
  earned: Rupees,
  total: Rupees,
  cancelled: z.boolean(),
  cancelReason: z.string().nullable(),
  refund: z
    .object({
      amount: Rupees,
      reason: z.string(),
      at: z.number(),
      by: z.string(),
    })
    .nullable(),
  rider: z.string().nullable(),
  rating: z.number().int().min(1).max(5).nullable(),
  feedback: z.string().nullable(),
  prepMins: z.number().int().nullable(),
  demo: z.boolean(),
  /** Guest tracking token for links that work without signing in. */
  trackToken: z.string().optional(),
});
export type Order = z.infer<typeof Order>;

export const RateOrderInput = z.object({
  rating: z.number().int().min(1).max(5),
  feedback: z.string().max(500).default(""),
});
export const CouponCheckInput = z.object({
  code: z.string().max(16),
  sub: Rupees,
});

/* ================================================================== payments */
export const PaymentIntent = z.object({
  provider: z.enum(["razorpay", "mock", "cod"]),
  orderId: z.string(),
  amount: Rupees,
  currency: z.literal("INR"),
  providerOrderId: z.string().nullable(),
  keyId: z.string().nullable(),
});
export const ConfirmPaymentInput = z.object({
  providerOrderId: z.string().max(80),
  providerPaymentId: z.string().max(80),
  signature: z.string().max(200),
});

/* ================================================================== guests */
export const Address = z.object({
  id: z.string().max(40),
  label: z.string().max(20).default("Home"),
  addr: z.string().min(8).max(240),
  landmark: z.string().max(120).default(""),
  pin: Pincode,
});
export type Address = z.infer<typeof Address>;

export const BookingStatus = z.enum([
  "New",
  "Contacted",
  "Quoted",
  "Confirmed",
  "Seated",
  "Completed",
  "No-show",
  "Cancelled",
  "Lost",
]);
export const BookingKind = z.enum(["table", "banquet"]);
export const Booking = z.object({
  id: z.string(),
  kind: BookingKind,
  name: z.string(),
  phone: z.string(),
  date: ISODate,
  time: HHMM.or(z.literal("")),
  guests: z.number().int(),
  type: z.string().nullable(),
  note: z.string(),
  status: BookingStatus,
  at: z.number(),
  quote: Rupees.nullable(),
  advance: Rupees.nullable(),
  staffNote: z.string().nullable(),
  source: z.string(),
});
export type Booking = z.infer<typeof Booking>;

export const CreateBookingInput = z
  .object({
    kind: BookingKind,
    name: z.string().trim().min(2).max(80),
    phone: Phone,
    date: ISODate,
    time: HHMM.or(z.literal("")).default(""),
    guests: z.coerce.number().int().min(1).max(2000),
    type: z.string().max(40).nullable().default(null),
    note: z.string().max(400).default(""),
  })
  .superRefine((b, ctx) => {
    if (b.kind === "table" && b.guests > 30)
      ctx.addIssue({
        code: "custom",
        path: ["guests"],
        message: "For more than 30 guests, use a banquet enquiry",
      });
    if (b.kind === "table" && !b.time)
      ctx.addIssue({ code: "custom", path: ["time"], message: "Time needed" });
  });

export const PointsEntry = z.object({
  at: z.number(),
  d: z.number().int(),
  why: z.string(),
  by: z.string(),
});

/** Guest profile in the shape the customer site keeps per user. */
export const Customer = z.object({
  id: z.string(),
  name: z.string(),
  phone: z.string(),
  email: z.string().nullable(),
  points: z.number().int(),
  addresses: z.array(Address),
  bookings: z.array(Booking),
  favs: z.array(z.string()),
  joined: z.number(),
  blocked: z.boolean(),
  tickets: z.array(
    z.object({
      id: z.string(),
      text: z.string(),
      orderId: z.string().nullable(),
      at: z.number(),
    }),
  ),
});
export type Customer = z.infer<typeof Customer>;

export const UpdateMeInput = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  email: z.email().max(120).nullable().optional(),
  addresses: z.array(Address).max(5).optional(),
  favs: z.array(z.string().max(60)).max(200).optional(),
  marketing: z.boolean().optional(),
});

export const OtpRequestInput = z.object({ phone: Phone });
export const OtpVerifyInput = z.object({
  phone: Phone,
  code: z.string().regex(/^\d{6}$/),
});
export const RegisterInput = z.object({
  ticket: z.string().min(10).max(600),
  name: z.string().trim().min(2).max(80),
});

export const TicketInput = z.object({
  text: z.string().trim().min(3).max(1000),
  orderId: z.string().max(20).nullable().default(null),
});

/* ================================================================== staff and access */
export const Role = z.enum([
  "owner",
  "manager",
  "kitchen",
  "cashier",
  "editor",
]);
export type Role = z.infer<typeof Role>;

export {
  ROLES,
  ACCESS,
  CAN,
  allowed,
  canOpen,
  type Permission,
} from "./rules.js";

export const StaffPublic = z.object({
  id: z.string(),
  name: z.string(),
  role: Role,
});
export const Staff = StaffPublic.extend({
  active: z.boolean(),
  twofa: z.boolean(),
});
export const StaffLoginInput = z.object({
  staffId: z.string().max(40),
  pin: z.string().regex(/^\d{4,6}$/),
});
export const StaffTwoFactorInput = z.object({
  challenge: z.string().min(10).max(600),
  code: z.string().regex(/^\d{6}$/),
});
export const UpsertStaffInput = z.object({
  name: z.string().trim().min(1).max(40),
  role: Role,
  pin: z
    .string()
    .regex(/^\d{4}$/)
    .optional(),
  active: z.boolean().default(true),
  twofa: z.boolean().default(false),
});

/* ================================================================== admin operations */
export const OpsPatch = z.object({
  paused: z.boolean().optional(),
  note: z.string().max(80).optional(),
  manualFlow: z.boolean().optional(),
  soldOut: z.record(z.string(), z.boolean()).optional(),
});
export const StockInput = z.object({
  items: z.record(
    z.string(),
    z.object({
      open: z.number().int().min(0).max(100_000).nullable(),
      low: z.number().int().min(0).max(100_000).default(5),
      waste: z.number().int().min(0).max(100_000).default(0),
    }),
  ),
});
export const RejectInput = z.object({
  reason: z.string().max(120).default("Rejected by restaurant"),
});
export const RiderInput = z.object({ rider: z.string().trim().min(1).max(40) });
export const RefundInput = z.object({
  amount: Rupees.min(1),
  reason: z.string().min(1).max(80),
});
export const PointsAdjustInput = z.object({
  delta: z
    .number()
    .int()
    .min(-100_000)
    .max(100_000)
    .refine((n) => n !== 0),
  reason: z.string().min(1).max(60),
});
export const CustomerPatch = z.object({
  blocked: z.boolean().optional(),
  staffNote: z.string().max(160).optional(),
});
export const BookingPatch = z.object({
  status: BookingStatus.optional(),
  quote: Rupees.nullable().optional(),
  advance: Rupees.nullable().optional(),
  staffNote: z.string().max(200).optional(),
});
export const StaffBookingInput = z.object({
  kind: BookingKind,
  name: z.string().trim().min(1).max(80),
  phone: Phone,
  date: ISODate,
  time: HHMM.or(z.literal("")).default(""),
  guests: z.coerce.number().int().min(1).max(2000),
  type: z.string().max(40).nullable().default(null),
  note: z.string().max(400).default(""),
});
export const Segment = z.enum([
  "all",
  "vip",
  "loyal",
  "regular",
  "new",
  "risk",
  "lead",
]);
export const CampaignInput = z.object({
  seg: Segment,
  channel: z.enum(["WhatsApp", "SMS"]),
  msg: z.string().trim().min(1).max(300),
});

/* ================================================================== realtime */
export const RealtimeEvent = z.discriminatedUnion("type", [
  z.object({ type: z.literal("order.created"), id: z.string() }),
  z.object({ type: z.literal("order.updated"), id: z.string() }),
  z.object({ type: z.literal("availability.updated") }),
  z.object({ type: z.literal("catalog.published"), n: z.number() }),
  z.object({ type: z.literal("booking.updated"), id: z.string() }),
  z.object({ type: z.literal("customer.updated"), id: z.string() }),
  z.object({ type: z.literal("staff.updated") }),
]);
export type RealtimeEvent = z.infer<typeof RealtimeEvent>;
