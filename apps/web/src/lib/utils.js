import { tx, txTime } from '../i18n/index.js';
import { MENU, ORDER_FLOWS } from '../content/data.js';

export const store = {
  get(k, d) {
    try {
      const v = localStorage.getItem('ib2_' + k);
      return v ? JSON.parse(v) : d;
    } catch {
      return d;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem('ib2_' + k, JSON.stringify(v));
    } catch {
      /* storage unavailable */
    }
  },
};

export const byId = Object.fromEntries(MENU.map((d) => [d.id, d]));

export const STAGE_MS = 20000;

export const LOGO_H = './brand/ib-logo-horizontal-on-dark.svg';

export const LOGO_BADGE = './brand/ib-logo-badge.svg';

export const reduce = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export const scrollTo = (id) => document.getElementById(id)?.scrollIntoView({ behavior: reduce() ? 'auto' : 'smooth' });

export const initials = (n = '') =>
  n
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('') || 'IB';

export const tierOf = (pts) =>
  pts >= 1500 ? [tx('Imperial'), null] : pts >= 500 ? [tx('Gold'), 1500] : [tx('Silver'), 500];

export const validPhone = (p) => /^[6-9]\d{9}$/.test(p);

/** Current stage 0-4: set by the kitchen in the admin console, otherwise the demo clock. */
export const stageOf = (o, now) =>
  o.manual ? Math.min(4, o.stage || 0) : Math.min(4, Math.floor((now - o.at) / STAGE_MS));

export const NAV = [
  ['menu', 'nav_menu'],
  ['signatures', 'nav_signature'],
  ['offers', 'nav_offers'],
  ['floors', 'nav_floors'],
];
export const YEAR = new Date().getFullYear();

/** Human label for an order's current stage, aware of delivery / takeaway / dine-in. */
export const stageLabel = (o, s) => (o.cancelled ? tx('Cancelled') : (ORDER_FLOWS[o.mode] || ORDER_FLOWS.delivery)[s]);
/** Minutes until the order completes on the demo clock (8 real minutes per stage). */
export const etaMins = (o, now) =>
  o.manual
    ? Math.max(0, (4 - Math.min(4, o.stage || 0)) * 8)
    : Math.max(0, Math.ceil(((4 * STAGE_MS - (now - o.at)) / STAGE_MS) * 8));
/** Stable 4-digit handover code derived from the order ID. */
export const handoverCode = (id) => String([...id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 9000, 7) + 1000);

/** Per-tab flags (sessionStorage); safe when storage is unavailable. */
export const readFlag = (k) => {
  try {
    return sessionStorage.getItem('ib2_' + k) === '1';
  } catch {
    return false;
  }
};
export const writeFlag = (k) => {
  try {
    sessionStorage.setItem('ib2_' + k, '1');
  } catch {
    /* storage unavailable */
  }
};

/** Label for a dish that cannot be ordered right now: a timed dish shows when it starts. */
export const soldLabel = (d) =>
  d.later
    ? tx('Available from {0}', txTime(new Date(2000, 0, 1, d.later[0], d.later[1]).getTime()))
    : tx('Sold out today');

/** Name and portion for an order line, even if the dish has since left the menu. */
export const lineName = (c) => byId[c.id]?.name ?? c.name ?? c.id;
export const linePortion = (c) => byId[c.id]?.portions[c.portion]?.[0] ?? c.portionLabel ?? '';
