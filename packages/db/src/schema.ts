// RestaurantOS database schema. Every business table carries restaurant_id so one database serves
// many restaurants. Content is stored as versioned documents (draft + published versions);
// operational data (orders, stock, guests, bookings) is relational for reporting and integrity.
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

const ts = (name: string) =>
  timestamp(name, { withTimezone: true, mode: "date" });
const created = () => ts("created_at").notNull().defaultNow();

/* ------------------------------------------------------------------ tenants */
export const restaurants = pgTable("restaurants", {
  id: text("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  timezone: text("timezone").notNull().default("Asia/Kolkata"),
  orderPrefix: text("order_prefix").notNull().default("IB"),
  /** Number of the published catalogue version currently live. */
  liveVersion: integer("live_version"),
  createdAt: created(),
});

/* ------------------------------------------------------------------ content: draft and versions */
export const catalogDrafts = pgTable("catalog_drafts", {
  restaurantId: text("restaurant_id")
    .primaryKey()
    .references(() => restaurants.id, { onDelete: "cascade" }),
  data: jsonb("data").notNull(),
  etag: text("etag").notNull(),
  updatedBy: text("updated_by"),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const catalogVersions = pgTable(
  "catalog_versions",
  {
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    n: integer("n").notNull(),
    data: jsonb("data").notNull(),
    note: text("note").notNull().default(""),
    publishedBy: text("published_by").notNull(),
    publishedAt: ts("published_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.restaurantId, t.n] })],
);

/* ------------------------------------------------------------------ operations */
export const restaurantOps = pgTable("restaurant_ops", {
  restaurantId: text("restaurant_id")
    .primaryKey()
    .references(() => restaurants.id, { onDelete: "cascade" }),
  paused: boolean("paused").notNull().default(false),
  note: text("note").notNull().default(""),
  manualFlow: boolean("manual_flow").notNull().default(true),
  soldOut: jsonb("sold_out")
    .$type<Record<string, boolean>>()
    .notNull()
    .default({}),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

/** Daily stock per dish; one row per dish per local day. */
export const stock = pgTable(
  "stock",
  {
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    dishId: text("dish_id").notNull(),
    day: date("day", { mode: "string" }).notNull(),
    opening: integer("opening"),
    low: integer("low").notNull().default(5),
    wastage: integer("wastage").notNull().default(0),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.restaurantId, t.day, t.dishId] })],
);

/* ------------------------------------------------------------------ staff and sessions */
export const staff = pgTable(
  "staff",
  {
    id: text("id").primaryKey(),
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    role: text("role", {
      enum: ["owner", "manager", "kitchen", "cashier", "editor"],
    }).notNull(),
    pinHash: text("pin_hash").notNull(),
    active: boolean("active").notNull().default(true),
    twofa: boolean("twofa").notNull().default(false),
    /** TOTP secret, encrypted with the server key (AES-GCM). */
    totpSecretEnc: text("totp_secret_enc"),
    failedAttempts: smallint("failed_attempts").notNull().default(0),
    lockedUntil: ts("locked_until"),
    createdAt: created(),
  },
  (t) => [index("staff_restaurant_idx").on(t.restaurantId)],
);

export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    restaurantId: text("restaurant_id").notNull(),
    kind: text("kind", { enum: ["staff", "customer"] }).notNull(),
    subjectId: text("subject_id").notNull(),
    refreshHash: text("refresh_hash").notNull().unique(),
    userAgent: text("user_agent"),
    expiresAt: ts("expires_at").notNull(),
    revokedAt: ts("revoked_at"),
    createdAt: created(),
  },
  (t) => [index("sessions_subject_idx").on(t.kind, t.subjectId)],
);

/* ------------------------------------------------------------------ guests */
export const customers = pgTable(
  "customers",
  {
    id: text("id").primaryKey(),
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    phone: text("phone").notNull(),
    name: text("name").notNull(),
    email: text("email"),
    points: integer("points").notNull().default(0),
    blocked: boolean("blocked").notNull().default(false),
    staffNote: text("staff_note"),
    favs: jsonb("favs").$type<string[]>().notNull().default([]),
    marketing: boolean("marketing").notNull().default(true),
    deletedAt: ts("deleted_at"),
    createdAt: created(),
  },
  (t) => [uniqueIndex("customers_phone_uq").on(t.restaurantId, t.phone)],
);

export const addresses = pgTable(
  "addresses",
  {
    id: text("id").primaryKey(),
    customerId: text("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    label: text("label").notNull().default("Home"),
    addr: text("addr").notNull(),
    landmark: text("landmark").notNull().default(""),
    pin: text("pin").notNull(),
    position: smallint("position").notNull().default(0),
  },
  (t) => [index("addresses_customer_idx").on(t.customerId)],
);

export const pointsLedger = pgTable(
  "points_ledger",
  {
    id: bigint("id", { mode: "number" })
      .primaryKey()
      .generatedAlwaysAsIdentity(),
    customerId: text("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    delta: integer("delta").notNull(),
    reason: text("reason").notNull(),
    orderId: text("order_id"),
    staffName: text("staff_name"),
    createdAt: created(),
  },
  (t) => [index("points_customer_idx").on(t.customerId, t.createdAt)],
);

export const otpChallenges = pgTable(
  "otp_challenges",
  {
    id: text("id").primaryKey(),
    restaurantId: text("restaurant_id").notNull(),
    phone: text("phone").notNull(),
    codeHash: text("code_hash").notNull(),
    attempts: smallint("attempts").notNull().default(0),
    expiresAt: ts("expires_at").notNull(),
    consumedAt: ts("consumed_at"),
    createdAt: created(),
  },
  (t) => [index("otp_phone_idx").on(t.restaurantId, t.phone, t.createdAt)],
);

/* ------------------------------------------------------------------ orders */
export const orders = pgTable(
  "orders",
  {
    id: text("id").primaryKey(),
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    customerId: text("customer_id").references(() => customers.id, {
      onDelete: "set null",
    }),
    name: text("name").notNull(),
    phone: text("phone").notNull(),
    mode: text("mode", { enum: ["delivery", "takeaway", "dinein"] }).notNull(),
    addr: text("addr").notNull().default(""),
    landmark: text("landmark").notNull().default(""),
    pin: text("pin").notNull().default(""),
    slot: text("slot").notNull().default("ASAP"),
    note: text("note").notNull().default(""),
    wa: boolean("wa").notNull().default(true),
    coupon: text("coupon"),
    stage: smallint("stage").notNull().default(0),
    times: jsonb("times").$type<Record<string, number>>().notNull().default({}),
    sub: integer("sub").notNull(),
    disc: integer("disc").notNull(),
    del: integer("del").notNull(),
    pack: integer("pack").notNull(),
    gst: integer("gst").notNull(),
    billTotal: integer("bill_total").notNull(),
    tip: integer("tip").notNull().default(0),
    redeemed: integer("redeemed").notNull().default(0),
    earned: integer("earned").notNull().default(0),
    total: integer("total").notNull(),
    paymentMethod: text("payment_method", {
      enum: ["upi", "card", "nb", "wallet", "cod"],
    }).notNull(),
    paymentLabel: text("payment_label").notNull(),
    paymentStatus: text("payment_status", {
      enum: [
        "pending",
        "paid",
        "cod",
        "failed",
        "refunded",
        "partially_refunded",
        "refund_pending",
      ],
    }).notNull(),
    paymentRef: text("payment_ref"),
    providerOrderId: text("provider_order_id"),
    cancelledAt: ts("cancelled_at"),
    cancelReason: text("cancel_reason"),
    refund: jsonb("refund").$type<{
      amount: number;
      reason: string;
      at: number;
      by: string;
    } | null>(),
    rider: text("rider"),
    rating: smallint("rating"),
    feedback: text("feedback"),
    prepMins: integer("prep_mins"),
    demo: boolean("demo").notNull().default(false),
    trackToken: text("track_token").notNull(),
    idempotencyKey: text("idempotency_key"),
    /** Local calendar day of the order, used by stock and daily reports. */
    day: date("day", { mode: "string" }).notNull(),
    createdAt: created(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("orders_restaurant_created_idx").on(t.restaurantId, t.createdAt),
    index("orders_restaurant_day_idx").on(t.restaurantId, t.day),
    index("orders_customer_idx").on(t.customerId),
    index("orders_phone_idx").on(t.restaurantId, t.phone),
    uniqueIndex("orders_idem_uq")
      .on(t.restaurantId, t.idempotencyKey)
      .where(sql`${t.idempotencyKey} is not null`),
    index("orders_provider_idx").on(t.providerOrderId),
  ],
);

export const orderItems = pgTable(
  "order_items",
  {
    orderId: text("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    line: smallint("line").notNull(),
    dishId: text("dish_id").notNull(),
    name: text("name").notNull(),
    category: text("category").notNull(),
    portion: smallint("portion").notNull(),
    portionLabel: text("portion_label").notNull(),
    addons: jsonb("addons").$type<string[]>().notNull().default([]),
    unit: integer("unit").notNull(),
    qty: smallint("qty").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.orderId, t.line] }),
    index("order_items_dish_idx").on(t.dishId),
  ],
);

export const payments = pgTable(
  "payments",
  {
    id: text("id").primaryKey(),
    restaurantId: text("restaurant_id").notNull(),
    orderId: text("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: ["charge", "refund"] }).notNull(),
    provider: text("provider").notNull(),
    providerRef: text("provider_ref"),
    amount: integer("amount").notNull(),
    status: text("status").notNull(),
    raw: jsonb("raw"),
    createdAt: created(),
  },
  (t) => [index("payments_order_idx").on(t.orderId)],
);

/* ------------------------------------------------------------------ bookings, tickets, campaigns */
export const bookings = pgTable(
  "bookings",
  {
    id: text("id").primaryKey(),
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    customerId: text("customer_id").references(() => customers.id, {
      onDelete: "set null",
    }),
    kind: text("kind", { enum: ["table", "banquet"] }).notNull(),
    name: text("name").notNull(),
    phone: text("phone").notNull(),
    date: date("date", { mode: "string" }).notNull(),
    time: text("time").notNull().default(""),
    guests: integer("guests").notNull(),
    type: text("type"),
    note: text("note").notNull().default(""),
    status: text("status").notNull().default("New"),
    quote: integer("quote"),
    advance: integer("advance"),
    staffNote: text("staff_note"),
    source: text("source").notNull().default("Website"),
    createdAt: created(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("bookings_restaurant_date_idx").on(t.restaurantId, t.date),
    index("bookings_customer_idx").on(t.customerId),
  ],
);

export const tickets = pgTable("support_tickets", {
  id: text("id").primaryKey(),
  restaurantId: text("restaurant_id").notNull(),
  customerId: text("customer_id").references(() => customers.id, {
    onDelete: "set null",
  }),
  orderId: text("order_id"),
  text: text("text").notNull(),
  status: text("status").notNull().default("open"),
  createdAt: created(),
});

export const campaigns = pgTable("campaigns", {
  id: text("id").primaryKey(),
  restaurantId: text("restaurant_id").notNull(),
  segment: text("segment").notNull(),
  channel: text("channel").notNull(),
  message: text("message").notNull(),
  audience: integer("audience").notNull(),
  status: text("status").notNull().default("queued"),
  createdBy: text("created_by").notNull(),
  createdAt: created(),
});

/* ------------------------------------------------------------------ audit and rate limits */
export const auditLog = pgTable(
  "audit_log",
  {
    id: bigint("id", { mode: "number" })
      .primaryKey()
      .generatedAlwaysAsIdentity(),
    restaurantId: text("restaurant_id").notNull(),
    staffId: text("staff_id"),
    who: text("who").notNull(),
    role: text("role"),
    action: text("action").notNull(),
    target: text("target").notNull().default(""),
    detail: text("detail").notNull().default(""),
    ip: text("ip"),
    createdAt: created(),
  },
  (t) => [index("audit_restaurant_idx").on(t.restaurantId, t.createdAt)],
);

export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  windowStart: ts("window_start").notNull(),
  count: integer("count").notNull(),
});
