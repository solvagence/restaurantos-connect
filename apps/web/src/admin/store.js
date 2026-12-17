// Admin console data layer. Demo mode: the same browser storage as the customer site (lib/cms.js).
// Live mode (VITE_BACKEND=api): an in-memory working copy loaded from the API (see live.js); every
// change is sent to the API, which validates, audits and broadcasts it. Nothing here is a secret.
import { ACCESS, CAN, ROLES } from '@ros/contracts/rules';
import { dayKey, draftCatalog, factory, liveCatalog, read, remaining, soldToday, write } from '../lib/cms.js';
import { LIVE } from '../lib/live/client.js';
import * as live from './live.js';

export { dayKey, read, write, remaining, soldToday };

/* ------------------------------------------------------------------ roles and staff */
// One source of truth with the API, which enforces the same rules on every request.
export { ACCESS, CAN, ROLES };
export const can = (staff, what) => !!staff && (CAN[what] || ACCESS[what] || []).includes(staff.role);

// Demo PINs are shown on the sign-in screen on purpose: this is a preview, not a secured system.
const STAFF0 = [
  { id: 's1', name: 'Restaurant Owner', role: 'owner', pin: '1111', active: true, twofa: true },
  { id: 's2', name: 'Floor Manager', role: 'manager', pin: '2222', active: true, twofa: false },
  { id: 's3', name: 'Head Chef', role: 'kitchen', pin: '3333', active: true, twofa: false },
  { id: 's4', name: 'Front Desk', role: 'cashier', pin: '4444', active: true, twofa: false },
  { id: 's5', name: 'Content Editor', role: 'editor', pin: '5555', active: true, twofa: false },
];
export const getStaff = () => (LIVE ? read('staff', []) : read('staff', null) || STAFF0);
export const saveStaff = (list) => write('staff', list);

/* ------------------------------------------------------------------ audit trail */
export function audit(staff, action, target = '', detail = '') {
  if (LIVE) return; // the API writes the audit trail for every change it accepts
  const list = read('audit', []);
  list.unshift({
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
    at: Date.now(),
    who: staff ? staff.name : 'System',
    role: staff ? staff.role : '',
    action,
    target,
    detail,
  });
  write('audit', list.slice(0, 600));
}

/* ------------------------------------------------------------------ catalogue: draft, publish, versions */
export { draftCatalog, liveCatalog, factory };
export const saveDraft = (cat) => write('cms_draft', cat);
export const versions = () => read('cms_versions', []);

export function publish(staff, note) {
  const data = draftCatalog();
  const list = versions();
  const n = (list[0]?.n || 0) + 1;
  list.unshift({ n, at: Date.now(), who: staff.name, note: note || 'Published changes', data });
  write('cms_versions', list.slice(0, 12));
  write('cms_live', data);
  write('cms_draft', data);
  audit(staff, 'Published', `Version ${n}`, note || '');
  return n;
}
export function rollback(staff, v) {
  const list = versions();
  const n = (list[0]?.n || 0) + 1;
  list.unshift({ n, at: Date.now(), who: staff.name, note: `Rolled back to version ${v.n}`, data: v.data });
  write('cms_versions', list.slice(0, 12));
  write('cms_live', v.data);
  write('cms_draft', v.data);
  audit(staff, 'Rolled back', `Version ${v.n}`, `Live content restored as version ${n}`);
}
export function discardDraft(staff) {
  write('cms_draft', liveCatalog());
  audit(staff, 'Discarded draft');
}

/** Item-level differences between two catalogues, for the publishing screen. */
export function diff(a, b) {
  const out = [];
  const sect = (name, key, idKey, label) => {
    const A = Object.fromEntries((a[key] || []).map((x) => [x[idKey], x]));
    const B = Object.fromEntries((b[key] || []).map((x) => [x[idKey], x]));
    Object.keys(B).forEach((k) => {
      if (!A[k]) out.push({ sect: name, kind: 'Added', label: label(B[k]) });
      else if (JSON.stringify(A[k]) !== JSON.stringify(B[k])) {
        const fields = Object.keys({ ...A[k], ...B[k] }).filter(
          (f) => JSON.stringify(A[k][f]) !== JSON.stringify(B[k][f]),
        );
        out.push({ sect: name, kind: 'Changed', label: label(B[k]), fields });
      }
    });
    Object.keys(A).forEach((k) => !B[k] && out.push({ sect: name, kind: 'Removed', label: label(A[k]) }));
  };
  sect('Menu', 'menu', 'id', (x) => x.name);
  sect('Categories', 'categories', 'id', (x) => x.label);
  sect('Coupons', 'coupons', 'code', (x) => x.code);
  sect('Offer banners', 'offers', 'code', (x) => x.title);
  sect('Add-ons', 'addons', 'id', (x) => x.name);
  if (JSON.stringify(a.announcements) !== JSON.stringify(b.announcements))
    out.push({ sect: 'Announcements', kind: 'Changed', label: 'Announcement bar' });
  const sf = Object.keys({ ...a.settings, ...b.settings }).filter(
    (f) => JSON.stringify(a.settings[f]) !== JSON.stringify(b.settings[f]),
  );
  if (sf.length) out.push({ sect: 'Settings', kind: 'Changed', label: 'Store settings', fields: sf });
  return out;
}

/* ------------------------------------------------------------------ operations (apply immediately) */
export const getOps = () => read('ops', {});
export const setOps = (patch) => {
  write('ops', {
    ...getOps(),
    ...patch,
    ...(patch.soldOut ? { soldOut: { ...getOps().soldOut, ...patch.soldOut } } : {}),
  });
  if (LIVE) live.fire(live.setOps(patch));
};
export const getStock = () => read('stock', {});
export const saveStock = (s) => {
  write('stock', s);
  if (LIVE) live.fire(live.saveStock(s));
};
export const getOrders = () => read('orders', []);
export const saveOrders = (o) => write('orders', o);
export const getUsers = () => read('users', {});
export const saveUsers = (u) => write('users', u);

/* ------------------------------------------------------------------ order helpers */
export const FLOW = {
  delivery: ['Placed', 'Accepted', 'On the dum', 'Out for delivery', 'Delivered'],
  takeaway: ['Placed', 'Accepted', 'On the dum', 'Ready for pickup', 'Picked up'],
  dinein: ['Placed', 'Accepted', 'On the dum', 'Table being set', 'Served'],
};
export const STAGE_MS = 20000; // the customer site's demo clock
export const stageOf = (o, now = Date.now()) =>
  o.manual ? Math.min(4, o.stage || 0) : Math.min(4, Math.floor((now - o.at) / STAGE_MS));
export const statusOf = (o, now) => {
  if (o.cancelled) return 'Cancelled';
  return (FLOW[o.mode] || FLOW.delivery)[stageOf(o, now)];
};
export const payMethod = (pm = '') => {
  const p = pm.toLowerCase();
  if (p.includes('upi')) return 'UPI';
  if (p.includes('card')) return 'Card';
  if (p.includes('cash') || p.includes('cod') || p.includes('counter')) return 'Cash';
  if (p.includes('net')) return 'Netbanking';
  return pm.split(' ')[0] || 'Other';
};
export const MODE = { delivery: 'Delivery', takeaway: 'Takeaway', dinein: 'Dine-in' };
export const RIDERS = ['Arif', 'Sunil', 'Imran', 'Rakesh', 'Faisal'];

/* ------------------------------------------------------------------ sample history for analytics */
// Deterministic, clearly labelled sample orders so reports are meaningful before real trading data
// exists. Never written to storage and never shown as real orders.
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
const FIRST = [
  'Aman',
  'Sana',
  'Rahul',
  'Ayesha',
  'Vikram',
  'Nazia',
  'Rohit',
  'Farah',
  'Kunal',
  'Zoya',
  'Amit',
  'Mehak',
];
const LAST = ['Khan', 'Singh', 'Ansari', 'Gupta', 'Alam', 'Yadav', 'Hussain', 'Jha', 'Siddiqui', 'Paswan'];
let SAMPLE = null;
let SAMPLE_DAY = '';
export function sampleOrders(catalog) {
  const today = dayKey();
  if (SAMPLE && SAMPLE_DAY === today) return SAMPLE;
  const r = rng(20261216);
  const menu = catalog.menu.filter((d) => !d.archived);
  const weight = menu.map((d) => (d.tags.includes('Bestseller') ? 5 : d.tags.includes('Signature') ? 4 : 1 + r() * 2));
  const wsum = weight.reduce((a, b) => a + b, 0);
  const pick = () => {
    let x = r() * wsum;
    for (let i = 0; i < menu.length; i++) if ((x -= weight[i]) <= 0) return menu[i];
    return menu[0];
  };
  const people = Array.from({ length: 1400 }, (_, i) => ({
    name: `${FIRST[i % FIRST.length]} ${LAST[Math.floor(r() * LAST.length)]}`,
    phone: '9' + String(100000000 + Math.floor(r() * 899999999)),
  }));
  const hourW = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 5, 7, 5, 2, 1, 2, 3, 6, 9, 10, 7, 3];
  const out = [];
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  for (let day = 90; day >= 1; day--) {
    const base = start.getTime() - day * 86400000;
    const dow = new Date(base).getDay();
    const n = Math.round((dow === 0 || dow === 6 ? 34 : 24) * (0.8 + r() * 0.4) * (1 + (90 - day) / 300));
    for (let k = 0; k < n; k++) {
      let h = 11;
      let x = r() * 62;
      for (let j = 0; j < 24; j++)
        if ((x -= hourW[j]) <= 0) {
          h = j;
          break;
        }
      const at = base + h * 3600000 + Math.floor(r() * 3600000);
      const lines = 1 + Math.floor(r() * 3);
      const items = [];
      for (let l = 0; l < lines; l++) {
        const d = pick();
        const pi = Math.floor(r() * d.portions.length);
        items.push({
          key: d.id + '|' + pi,
          id: d.id,
          portion: pi,
          addons: [],
          unit: d.portions[pi][1],
          qty: r() < 0.75 ? 1 : 2,
        });
      }
      const sub = items.reduce((s, c) => s + c.unit * c.qty, 0);
      const cp = r() < 0.22 ? (sub >= 699 && r() < 0.4 ? 'FIRSTDUM' : sub >= 399 ? 'IMPERIAL10' : null) : null;
      const disc = cp === 'FIRSTDUM' ? 149 : cp === 'IMPERIAL10' ? Math.round(sub * 0.1) : 0;
      const modeR = r();
      const mode = modeR < 0.62 ? 'delivery' : modeR < 0.86 ? 'takeaway' : 'dinein';
      const net = sub - disc;
      const del = mode === 'delivery' && net < 499 ? 40 : 0;
      const pack = 20;
      const gst = Math.round(net * 0.05);
      const who = people[Math.floor(Math.pow(r(), 2.2) * people.length)];
      const pmR = r();
      out.push({
        id: 'S' + String(out.length + 1).padStart(5, '0'),
        sample: true,
        at,
        items,
        coupon: cp,
        name: who.name,
        phone: who.phone,
        mode,
        pm: pmR < 0.68 ? 'UPI' : pmR < 0.82 ? 'Card' : 'Cash',
        total: net + del + pack + gst,
        bill: { sub, disc, del, pack, gst, total: net + del + pack + gst },
        cancelled: r() < 0.03,
        prepMins: 14 + Math.round(r() * 16),
        rating: r() < 0.35 ? 3 + Math.round(r() * 2) : null,
      });
    }
  }
  SAMPLE = out;
  SAMPLE_DAY = today;
  return out;
}

/* ------------------------------------------------------------------ analytics */
export const inr = (n) => '₹' + Math.round(n || 0).toLocaleString('en-IN');
export const pct = (n) => (Number.isFinite(n) ? Math.round(n * 10) / 10 : 0) + '%';
export const billOf = (o) => o.bill || { sub: o.total || 0, disc: 0, del: 0, pack: 0, gst: 0, total: o.total || 0 };

export function analyse(orders, from, to, catalog) {
  const inRange = orders.filter((o) => o.at >= from && o.at < to);
  const ok = inRange.filter((o) => !o.cancelled);
  const revenue = ok.reduce((s, o) => s + (o.total || billOf(o).total), 0);
  const items = {};
  const cats = {};
  const byDay = {};
  const heat = Array.from({ length: 7 }, () => Array(24).fill(0));
  const modes = {};
  const pays = {};
  const coupons = {};
  const custs = {};
  let gross = 0;
  let disc = 0;
  let gst = 0;
  let del = 0;
  let pack = 0;
  const cat = Object.fromEntries((catalog?.menu || []).map((d) => [d.id, d.cat]));
  const nm = Object.fromEntries((catalog?.menu || []).map((d) => [d.id, d.name]));
  ok.forEach((o) => {
    const b = billOf(o);
    gross += b.sub;
    disc += b.disc;
    gst += b.gst;
    del += b.del;
    pack += b.pack;
    const k = dayKey(o.at);
    byDay[k] = byDay[k] || { rev: 0, n: 0 };
    byDay[k].rev += o.total || b.total;
    byDay[k].n += 1;
    const d = new Date(o.at);
    heat[d.getDay()][d.getHours()] += 1;
    modes[o.mode || 'delivery'] = (modes[o.mode || 'delivery'] || 0) + 1;
    const pm = payMethod(o.pm);
    pays[pm] = (pays[pm] || 0) + 1;
    if (o.coupon) {
      coupons[o.coupon] = coupons[o.coupon] || { n: 0, disc: 0, rev: 0 };
      coupons[o.coupon].n += 1;
      coupons[o.coupon].disc += b.disc;
      coupons[o.coupon].rev += o.total || b.total;
    }
    if (o.phone) {
      custs[o.phone] = custs[o.phone] || { n: 0, rev: 0, first: o.at, name: o.name };
      custs[o.phone].n += 1;
      custs[o.phone].rev += o.total || b.total;
      custs[o.phone].first = Math.min(custs[o.phone].first, o.at);
    }
    o.items.forEach((c) => {
      items[c.id] = items[c.id] || { id: c.id, name: nm[c.id] || c.id, qty: 0, rev: 0 };
      items[c.id].qty += c.qty;
      items[c.id].rev += c.unit * c.qty;
      const ct = cat[c.id] || 'other';
      cats[ct] = (cats[ct] || 0) + c.unit * c.qty;
    });
  });
  const n = ok.length;
  const repeat = Object.values(custs).filter((c) => c.n > 1).length;
  const prep = ok.filter((o) => o.prepMins);
  return {
    n,
    all: inRange.length,
    cancelled: inRange.length - n,
    revenue,
    aov: n ? revenue / n : 0,
    gross,
    disc,
    gst,
    del,
    pack,
    items: Object.values(items).sort((a, b) => b.rev - a.rev),
    cats,
    byDay,
    heat,
    modes,
    pays,
    coupons,
    custs,
    customers: Object.keys(custs).length,
    repeatRate: Object.keys(custs).length ? (repeat / Object.keys(custs).length) * 100 : 0,
    prepAvg: prep.length ? prep.reduce((s, o) => s + o.prepMins, 0) / prep.length : null,
    units: Object.values(items).reduce((s, i) => s + i.qty, 0),
  };
}

export const dayStart = (offset = 0) => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime() - offset * 86400000;
};
export const change = (a, b) => (b ? ((a - b) / b) * 100 : null);

/* ------------------------------------------------------------------ export */
export function toCSV(rows) {
  if (!rows.length) return '';
  const cols = Object.keys(rows[0]);
  const esc = (v) => {
    const s = v === null || v === undefined ? '' : String(v);
    // neutralise spreadsheet formula injection
    const safe = /^[=+\-@]/.test(s) ? "'" + s : s;
    return /[",\n]/.test(safe) ? '"' + safe.replace(/"/g, '""') + '"' : safe;
  };
  return [cols.join(','), ...rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\n');
}
export function download(name, text, type = 'text/csv') {
  const blob = new Blob([text], { type: type + ';charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 500);
}

/** A storage-backed value that follows changes from other tabs (the customer site, other staff). */
export const KEYS = ['cms_draft', 'cms_live', 'cms_versions', 'ops', 'stock', 'orders', 'users', 'audit', 'staff'];
