// Runtime translation layer.
// Source strings are written in English in the components and wrapped in tx(); dictionaries map
// the English source text to Hindi, Bangla and Urdu. Placeholders {0}, {1}… keep word order
// flexible per language. Data content (menu, offers, policies…) is localised in place on switch.
import hi from './hi.json' with { type: 'json' };
import bn from './bn.json' with { type: 'json' };
import ur from './ur.json' with { type: 'json' };
import {
  ADDONS,
  ANNOUNCEMENTS,
  BRAND,
  CATEGORIES,
  COUPONS,
  FAQ,
  FLOORS,
  MENU,
  OFFERS,
  ORDER_FLOWS,
  RITUAL,
} from '../content/data.js';
import { LEGAL, MERCHANT } from '../content/legal.js';

const DICTS = { hi, bn, ur };
// Latin digits everywhere: consistent prices, order IDs and times across languages
const LOCALE_TAG = { en: 'en-IN', hi: 'hi-IN-u-nu-latn', bn: 'bn-IN-u-nu-latn', ur: 'ur-IN-u-nu-latn' };
let current = 'en';

/** Translate an English source string; {0},{1}… are replaced with the extra arguments. */
export function tx(s, ...args) {
  if (s === null || s === undefined || s === '') return s;
  let out = current === 'en' ? s : (DICTS[current][s] ?? s);
  args.forEach((a, i) => {
    out = out.split(`{${i}}`).join(a ?? '');
  });
  return out;
}
export const getLocale = () => current;
/** Marks a string for extraction without translating it yet (for module-level constants). */
export const mark = (s) => s;
/** Localised clock time, e.g. "8:30 PM" → "8:30 अपराह्न". */
export const txTime = (ms, opts = { hour: 'numeric', minute: '2-digit' }) =>
  new Date(ms)
    .toLocaleTimeString('en-IN', opts)
    .replace(/\s?am$/i, ' ' + tx('AM'))
    .replace(/\s?pm$/i, ' ' + tx('PM'));
/** Localised date (and optional time) with translated AM/PM. */
export const txDate = (ms, opts) =>
  new Date(ms)
    .toLocaleString(LOCALE_TAG[current], opts)
    .replace(/\b(am|AM)\b/, tx('AM'))
    .replace(/\b(pm|PM)\b/, tx('PM'))
    .replace(/ बजे$/, '');
/** Plural-aware translation: tx(one) when n === 1, otherwise tx(many); {0} is n. */
export const txn = (n, one, many) => tx(n === 1 ? one : many, n);
/** Translate a stored payment label such as "UPI · Google Pay" or "Card •••• 1111" (brand names stay as-is). */
export const txPay = (pm = '') =>
  pm
    .replace(/^Card/, tx('Card'))
    .replace('Cash on delivery', tx('Cash on delivery'))
    .replace('Net banking', tx('Net banking'))
    .replace(/^Wallet$/, tx('Wallet'));
export const localeTag = () => LOCALE_TAG[current];

// remember English originals once, then swap visible fields on every locale change
const ORIGINAL = new WeakMap();
/** English original of a localised data object (the assistant matches user input against these). */
export const english = (o) => ORIGINAL.get(o) || o;
const snap = (o, keys) => {
  if (!ORIGINAL.has(o)) ORIGINAL.set(o, Object.fromEntries(keys.map((k) => [k, o[k]])));
  const en = ORIGINAL.get(o);
  // admin-entered translations (o.tr.hi.name and so on) win over the dictionary
  const own = o.tr && o.tr[current];
  keys.forEach((k) => {
    o[k] = (own && own[k]) || tx(en[k]);
  });
};
const snapList = (arr) => {
  if (!ORIGINAL.has(arr)) ORIGINAL.set(arr, [...arr]);
  ORIGINAL.get(arr).forEach((v, i) => {
    arr[i] = typeof v === 'string' ? tx(v) : v;
  });
};

export function setLocale(lang) {
  current = DICTS[lang] || lang === 'en' ? lang : 'en';
  MENU.forEach((d) => snap(d, ['name', 'desc']));
  CATEGORIES.forEach((c) => snap(c, ['label']));
  OFFERS.forEach((o) => snap(o, ['title', 'sub']));
  FLOORS.forEach((f) => snap(f, ['name', 'floor', 'desc']));
  ADDONS.forEach((a) => snap(a, ['name']));
  RITUAL.forEach((r) => snapList(r));
  FAQ.forEach((q) => snapList(q));
  snapList(ANNOUNCEMENTS);
  Object.values(ORDER_FLOWS).forEach(snapList);
  Object.values(COUPONS).forEach((c) => snap(c, ['label']));
  snap(BRAND, ['hours', 'address']);
  snap(MERCHANT, ['updated', 'legalName', 'address', 'gstin', 'fssai', 'email']);
  snap(MERCHANT.grievance, ['name', 'designation', 'hours', 'email']);
  LEGAL.forEach((l) => {
    snap(l, ['title']);
    l.body.forEach(snapList);
  });
}

/** Slot marker for templates whose placeholders are rendered as elements. */
export const SLOT = '\u0001';
/** Translate a template and split it around SLOT arguments, so word order follows the language. */
export const txParts = (s, ...args) => tx(s, ...args).split(SLOT);
