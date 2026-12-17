import { z } from "zod";
import { HHMM, ISODate, Rupees, Slug } from "./common.js";

/** Per-language overrides typed in the admin console. Empty means the built-in translation is used. */
const Tr = <T extends z.ZodRawShape>(shape: T) =>
  z
    .partialRecord(z.enum(["hi", "bn", "ur"]), z.object(shape).partial())
    .optional();

export const Portion = z.tuple([z.string().min(1).max(40), Rupees.min(1)]);

export const Dish = z.object({
  id: Slug,
  cat: Slug,
  name: z.string().min(1).max(80),
  desc: z.string().max(240).default(""),
  image: z.string().max(300).nullable().default(null),
  portions: z.array(Portion).min(1).max(6),
  veg: z.boolean(),
  spice: z.number().int().min(0).max(3).default(0),
  tags: z.array(z.string().max(30)).max(8).default([]),
  rating: z.number().min(0).max(5).nullable().optional(),
  time: z.number().int().min(1).max(240).nullable().optional(),
  serves: z.string().max(12).nullable().optional(),
  active: z.boolean().default(true),
  archived: z.boolean().default(false),
  order: z.number().int().default(0),
  tr: Tr({ name: z.string().max(120), desc: z.string().max(400) }),
  sched: z
    .object({ from: HHMM.or(z.literal("")), to: HHMM.or(z.literal("")) })
    .nullable()
    .optional(),
  /** True when the dish shows a labelled illustration instead of a photograph. */
  illustrated: z.boolean().optional(),
});
export type Dish = z.infer<typeof Dish>;

export const Category = z.object({
  id: Slug,
  label: z.string().min(1).max(40),
  active: z.boolean().default(true),
  order: z.number().int().default(0),
  tr: Tr({ label: z.string().max(60) }),
});
export type Category = z.infer<typeof Category>;

export const Coupon = z
  .object({
    code: z.string().regex(/^[A-Z0-9]{4,16}$/),
    label: z.string().min(1).max(80),
    type: z.enum(["pct", "flat"]),
    value: Rupees.min(1),
    min: Rupees.default(0),
    active: z.boolean().default(true),
    from: ISODate.or(z.literal("")).default(""),
    to: ISODate.or(z.literal("")).default(""),
    limit: z.number().int().min(0).default(0),
    firstOrder: z.boolean().default(false),
  })
  .refine((c) => c.type === "flat" || c.value <= 60, {
    message: "Percentage coupons are capped at 60%",
  })
  .refine((c) => !c.from || !c.to || c.from <= c.to, {
    message: "End date is before start date",
  });
export type Coupon = z.infer<typeof Coupon>;

export const Offer = z.object({
  code: z.string(),
  title: z.string().min(1).max(40),
  sub: z.string().max(70).default(""),
  active: z.boolean().default(true),
  tr: Tr({ title: z.string().max(80), sub: z.string().max(140) }),
});

export const Announcement = z.object({
  text: z.string().min(1).max(110),
  active: z.boolean().default(true),
});

export const Addon = z.object({
  id: z.string().min(1).max(60),
  name: z.string().min(1).max(60),
  price: Rupees,
  veg: z.boolean().default(true),
  active: z.boolean().default(true),
});

export const Settings = z
  .object({
    minOrder: Rupees,
    deliveryFee: Rupees,
    freeDeliveryAbove: Rupees,
    packaging: Rupees,
    gstPct: z.number().min(0).max(28),
    open: HHMM,
    close: HHMM,
    pins: z.array(z.string().regex(/^\d{3,6}$/)).min(1),
    phone: z.string().max(30),
    whatsapp: z.string().max(30),
    address: z.string().max(200),
    earnPct: z.number().min(0).max(50),
    redeemCapPct: z.number().min(0).max(100),
    welcome: z.number().int().min(0).max(5000),
    seo: z
      .object({ title: z.string().max(80), desc: z.string().max(200) })
      .optional(),
  })
  .refine((s) => s.open < s.close, {
    message: "Closing time must be after opening time",
  });
export type Settings = z.infer<typeof Settings>;

/** The whole published content document: exactly what the admin console edits and publishes. */
export const Catalog = z
  .object({
    menu: z.array(Dish).max(500),
    categories: z.array(Category).max(60),
    coupons: z.array(Coupon).max(200),
    offers: z.array(Offer).max(20),
    announcements: z.array(Announcement).max(20),
    addons: z.array(Addon).max(100),
    settings: Settings,
  })
  .superRefine((c, ctx) => {
    const dup = (xs: string[], what: string) => {
      const seen = new Set<string>();
      xs.forEach((x) => {
        if (seen.has(x))
          ctx.addIssue({ code: "custom", message: `Duplicate ${what}: ${x}` });
        seen.add(x);
      });
    };
    dup(
      c.menu.map((d) => d.id),
      "dish id",
    );
    dup(
      c.categories.map((x) => x.id),
      "category id",
    );
    dup(
      c.coupons.map((x) => x.code),
      "coupon code",
    );
    const cats = new Set(c.categories.map((x) => x.id));
    c.menu.forEach((d) => {
      if (!cats.has(d.cat))
        ctx.addIssue({
          code: "custom",
          message: `Dish ${d.id} uses unknown category ${d.cat}`,
        });
    });
    const codes = new Set(c.coupons.map((x) => x.code));
    c.offers.forEach((o) => {
      if (!codes.has(o.code))
        ctx.addIssue({
          code: "custom",
          message: `Offer banner uses unknown coupon ${o.code}`,
        });
    });
  });
export type Catalog = z.infer<typeof Catalog>;

export const SaveDraftInput = z.object({
  data: Catalog,
  baseEtag: z.string().optional(),
  /** What the editor did, for the audit trail (for example "Edited dish", "Mutton Biryani"). */
  audit: z
    .object({
      action: z.string().max(60),
      target: z.string().max(80).default(""),
      detail: z.string().max(200).default(""),
    })
    .optional(),
});
export const PublishInput = z.object({ note: z.string().max(120).default("") });
export const RollbackInput = z.object({ n: z.number().int().min(1) });

export const VersionMeta = z.object({
  n: z.number().int(),
  at: z.number(),
  who: z.string(),
  note: z.string(),
});
