// Content and operations layer shared by the customer site and the admin console.
// In this preview everything lives in the browser (localStorage), so a change published in the
// admin console appears on the customer site in the same browser. Production moves this to the API.
import {
  ADDONS,
  ANNOUNCEMENTS,
  AREA,
  BRAND,
  CATEGORIES,
  COUPONS,
  HOURS,
  LIMITS,
  LOYALTY,
  MENU,
  OFFERS,
  OPS,
  UPSELL,
} from '../content/data.js';

const P = 'ib2_';
// With the API connected, the admin console keeps its working copy in memory (never in storage).
let mem = null;
export const enableMemoryStore = () => (mem = new Map());
export const read = (k, d) => {
  if (mem) return mem.has(k) ? mem.get(k) : d;
  try {
    const v = localStorage.getItem(P + k);
    return v ? JSON.parse(v) : d;
  } catch {
    return d;
  }
};
export const write = (k, v) => {
  if (mem) return void mem.set(k, v);
  try {
    localStorage.setItem(P + k, JSON.stringify(v));
  } catch {
    /* storage full or unavailable */
  }
};

/* With the API connected, sold-out, stock left and timed availability come from the server. */
let serverAvail = null;
export const setServerAvailability = (a) => (serverAvail = a);

const clone = (o) => JSON.parse(JSON.stringify(o));
const pad = (n) => String(n).padStart(2, '0');
export const hhmm = ([h, m]) => `${pad(h)}:${pad(m)}`;
export const toHM = (s) => (s || '00:00').split(':').map(Number);
export const dayKey = (t = Date.now()) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

// Factory catalogue, taken from the built-in content before any language is applied.
const FACTORY = clone({
  menu: MENU.map((d, i) => ({ ...d, active: true, archived: false, order: i })),
  categories: CATEGORIES.filter((c) => c.id !== 'all').map((c, i) => ({ ...c, active: true, order: i })),
  coupons: Object.entries(COUPONS).map(([code, c]) => ({
    code,
    ...c,
    active: true,
    from: '',
    to: '',
    limit: 0,
    firstOrder: code === 'FIRSTDUM',
  })),
  offers: OFFERS.map((o) => ({ ...o, active: true })),
  announcements: ANNOUNCEMENTS.map((text) => ({ text, active: true })),
  addons: ADDONS.map((a) => ({ ...a, active: true })),
  settings: {
    minOrder: LIMITS.minOrder,
    deliveryFee: BRAND.deliveryFee,
    freeDeliveryAbove: BRAND.freeDeliveryAbove,
    packaging: BRAND.packaging,
    gstPct: Math.round(BRAND.gstRate * 100),
    open: hhmm(HOURS.open),
    close: hhmm(HOURS.close),
    pins: [...AREA.pins],
    phone: BRAND.phone,
    whatsapp: BRAND.whatsapp,
    address: BRAND.address,
    earnPct: LOYALTY.earnPct,
    redeemCapPct: LOYALTY.redeemCapPct,
    welcome: LOYALTY.welcome,
  },
});
export const factory = () => clone(FACTORY);

/** The published catalogue (what customers see), or the factory catalogue if nothing was published yet. */
export const liveCatalog = () => read('cms_live', null) || factory();
/** The working draft in the admin console; starts as a copy of the live catalogue. */
export const draftCatalog = () => read('cms_draft', null) || liveCatalog();

/** Units of each dish sold today, from today's orders that were not cancelled. */
export const soldToday = (orders = read('orders', [])) => {
  const today = dayKey();
  const out = {};
  orders
    .filter((o) => !o.cancelled && dayKey(o.at) === today)
    .forEach((o) => o.items.forEach((c) => (out[c.id] = (out[c.id] || 0) + c.qty)));
  return out;
};
/** Today's remaining stock for a dish, or null when the dish is not stock-tracked. */
export const remaining = (id, stock = read('stock', {}), sold = soldToday()) => {
  const s = stock[id];
  if (!s || s.open === '' || s.open === null || s.open === undefined) return null;
  if (s.openDay && s.openDay !== dayKey()) return null; // opening stock is set fresh each day
  const waste = s.wasteDay === dayKey() ? s.waste || 0 : 0;
  return Math.max(0, Number(s.open) - (sold[id] || 0) - waste);
};

const replace = (arr, items) => arr.splice(0, arr.length, ...items);

/**
 * Customer site: apply the published catalogue, settings, stock and operational switches to the
 * built-in content objects before the first render. `byId` keeps every dish, including inactive
 * and archived ones, so past orders and saved carts still resolve.
 */
export function applyCatalog(byId, fromServer = null) {
  const preview = fromServer ? fromServer.preview : /[?&]preview=1\b/.test(location.search);
  const cat = fromServer
    ? fromServer.catalog
    : preview
      ? read('cms_draft', null) || read('cms_live', null)
      : read('cms_live', null);
  const ops = serverAvail ? serverAvail.ops || {} : read('ops', {});
  if (cat) {
    const activeCats = new Set(cat.categories.filter((c) => c.active).map((c) => c.id));
    Object.keys(byId).forEach((k) => delete byId[k]);
    cat.menu.forEach((d) => (byId[d.id] = d));
    replace(
      MENU,
      cat.menu
        .filter((d) => d.active && !d.archived && activeCats.has(d.cat))
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    );
    replace(CATEGORIES, [
      { id: 'all', label: 'All' },
      ...cat.categories.filter((c) => c.active).sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    ]);
    const today = dayKey();
    Object.keys(COUPONS).forEach((k) => delete COUPONS[k]);
    cat.coupons
      .filter((c) => c.active && (!c.from || c.from <= today) && (!c.to || c.to >= today))
      .forEach((c) => (COUPONS[c.code] = c));
    replace(
      OFFERS,
      cat.offers.filter((o) => o.active && COUPONS[o.code]),
    );
    replace(
      ANNOUNCEMENTS,
      cat.announcements.filter((a) => a.active).map((a) => a.text),
    );
    if (!ANNOUNCEMENTS.length) ANNOUNCEMENTS.push(BRAND.motto);
    replace(
      ADDONS,
      cat.addons.filter((a) => a.active !== false),
    );
    const s = cat.settings;
    Object.assign(BRAND, {
      deliveryFee: Number(s.deliveryFee),
      freeDeliveryAbove: Number(s.freeDeliveryAbove),
      packaging: Number(s.packaging),
      gstRate: Number(s.gstPct) / 100,
      phone: s.phone,
      whatsapp: s.whatsapp,
      address: s.address,
    });
    HOURS.open = toHM(s.open);
    HOURS.close = toHM(s.close);
    AREA.pins = s.pins.length ? s.pins : AREA.pins;
    LIMITS.minOrder = Number(s.minOrder);
    const h12 = ([h, m]) => `${((h + 11) % 12) + 1}:${pad(m)} ${h < 12 ? 'AM' : 'PM'}`;
    BRAND.hours = `${h12(HOURS.open)} to ${h12(HOURS.close)}, all days`;
    BRAND.seoTitle = s.seo?.title || '';
    if (BRAND.seoTitle) document.title = BRAND.seoTitle;
    if (s.seo && s.seo.desc) document.querySelector('meta[name="description"]')?.setAttribute('content', s.seo.desc);
    Object.assign(LOYALTY, {
      earnPct: Number(s.earnPct),
      redeemCapPct: Number(s.redeemCapPct),
      welcome: Number(s.welcome),
    });
  }
  // drop saved cart lines whose dish or portion no longer exists
  const cart = read('cart', []);
  const okCart = cart.filter((c) => byId[c.id] && byId[c.id].portions[c.portion]);
  if (okCart.length !== cart.length) write('cart', okCart);
  // stock, schedules and manual sold-out switches apply immediately, without publishing
  refreshStock(read('orders', []));
  replace(
    UPSELL,
    UPSELL.filter((id) => MENU.some((d) => d.id === id && !d.soldOut)),
  );
  OPS.paused = !!ops.paused;
  OPS.note = ops.note || '';
  OPS.manualFlow = !!ops.manualFlow;
  return { preview };
}

/** Recompute sold-out flags and units left after orders change on this device. */
export function refreshStock(orders) {
  if (serverAvail) {
    MENU.forEach((d) => {
      const a = serverAvail.dishes?.[d.id];
      d.soldOut = !!a?.soldOut;
      d.left = a ? a.left : null;
      d.later = a?.later ? toHM(a.later) : null;
    });
    OPS.paused = !!serverAvail.ops?.paused;
    OPS.note = serverAvail.ops?.note || '';
    OPS.manualFlow = !!serverAvail.ops?.manualFlow;
    return;
  }
  const ops = read('ops', {});
  const stock = read('stock', {});
  const sold = soldToday(orders);
  const now = new Date();
  const mins = now.getHours() * 60 + now.getMinutes();
  const toMin = (t) => {
    const [h, m] = toHM(t);
    return h * 60 + m;
  };
  MENU.forEach((d) => {
    const left = remaining(d.id, stock, sold);
    const sch = d.sched && d.sched.from && d.sched.to ? d.sched : null;
    const outside = sch ? mins < toMin(sch.from) || mins >= toMin(sch.to) : false;
    d.later = outside ? toHM(sch.from) : null;
    d.soldOut = !!(ops.soldOut && ops.soldOut[d.id]) || left === 0 || outside;
    d.left = left;
  });
}

/** Why a coupon cannot be used by this customer, or '' when it can. */
export function couponIssue(code, user, orders = read('orders', [])) {
  const c = COUPONS[code];
  if (!c) return 'invalid';
  if (c.firstOrder && user && orders.some((o) => o.phone === user.phone && !o.cancelled)) return 'first';
  if (c.limit && orders.filter((o) => o.coupon === code && !o.cancelled).length >= Number(c.limit)) return 'limit';
  return '';
}
