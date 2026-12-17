// Admin console on the live API. The console keeps a working copy in memory (never in browser
// storage); every change goes to the API, which validates, audits and broadcasts it.
import { enableMemoryStore, write } from '../lib/cms.js';
import { LIVE, api, getToken, markSession, restore, setToken } from '../lib/live/client.js';
import { debounce, subscribe } from '../lib/live/realtime.js';

export { LIVE };
if (LIVE) enableMemoryStore();

const as = { as: 'staff' };

// The console registers how to show results; store functions report through it.
let ui = { toast: () => {}, refresh: () => {} };
export const attachUi = (u) => (ui = u);
/** Runs an API call started from a synchronous console action and reports the outcome. */
export const fire = (p, ok) =>
  p
    .then(() => {
      ui.refresh();
      if (ok) ui.toast(ok);
    })
    .catch((e) => {
      ui.toast(e.message);
      sync()
        .then(ui.refresh)
        .catch(() => null);
    });
let etag = null;

/** Loads everything the console shows for this role into the working copy. */
export async function sync() {
  const b = await api('GET', '/admin/console/bootstrap', undefined, as);
  etag = b.draftEtag;
  write('cms_live', b.live);
  write('cms_draft', b.draft);
  write('cms_versions', b.versions);
  write('ops', b.ops);
  write('stock', b.stock);
  write('orders', b.orders);
  // bookings from guests without an account appear under their number, marked as not an account
  const users = { ...b.users };
  for (const bk of b.guestBookings || []) {
    users[bk.phone] ??= { id: null, name: bk.name, phone: bk.phone, points: 0, bookings: [], guestOnly: true };
    users[bk.phone].bookings = [...(users[bk.phone].bookings || []), bk];
  }
  write('users', users);
  write('staff', b.staff);
  write('audit', b.audit);
  write('campaigns', b.campaigns);
  return b;
}

/* ------------------------------------------------------------------ sign-in */
export const directory = async () => (await api('GET', '/admin/auth/directory')).staff;
export async function login(staffId, pin) {
  const r = await api('POST', '/admin/auth/login', { staffId, pin });
  if (r.status === 'ok') setToken('staff', r.accessToken);
  return r;
}
export async function twoStep(challenge, code) {
  const r = await api('POST', '/admin/auth/2fa', { challenge, code });
  setToken('staff', r.accessToken);
  return r;
}
export async function resume() {
  const r = await restore('staff');
  return r?.staff || null;
}
export async function logout() {
  await api('POST', '/admin/auth/logout').catch(() => null);
  setToken('staff', null);
  markSession('staff', false);
}
export const hasSession = () => !!getToken('staff');

/** Live updates for the console; any change re-syncs the working copy. */
export function follow(onChange) {
  const go = debounce(
    () =>
      sync()
        .then(onChange)
        .catch(() => null),
    400,
  );
  return subscribe({ topics: ['staff'], as: 'staff', onEvent: go, onReconnect: go });
}

/* ------------------------------------------------------------------ content */
export async function saveDraft(data, audit) {
  try {
    const r = await api('PUT', '/admin/catalog/draft', { data, baseEtag: etag, audit }, as);
    etag = r.etag;
  } catch (e) {
    await sync();
    throw e;
  }
}
export const publish = async (note) => {
  const r = await api('POST', '/admin/catalog/publish', { note }, as);
  await sync();
  return r.n;
};
export const rollback = async (n) => {
  const r = await api('POST', '/admin/catalog/rollback', { n }, as);
  await sync();
  return r.n;
};
export const discard = async () => {
  await api('POST', '/admin/catalog/discard', {}, as);
  await sync();
};
export async function uploadPhoto(file) {
  const r = await api('POST', '/admin/media', file, as);
  return r.url;
}

/* ------------------------------------------------------------------ operations */
export const setOps = async (patch) => {
  const a = await api('PATCH', '/admin/operations/ops', patch, as);
  write('ops', a.ops);
  write('stock', a.stock);
};
export async function saveStock(stock) {
  const items = Object.fromEntries(
    Object.entries(stock).map(([id, s]) => [
      id,
      {
        open: s.open === '' || s.open === null ? null : Number(s.open),
        low: Number(s.low ?? 5),
        waste: Number(s.waste || 0),
      },
    ]),
  );
  const a = await api('PUT', '/admin/operations/stock', { items }, as);
  write('stock', a.stock);
}

/* ------------------------------------------------------------------ orders */
const ORDER_OPS = { advance: 'advance', reject: 'reject', cancel: 'cancel', rider: 'rider', refund: 'refund' };
export async function orderAction(id, op, body = {}) {
  await api('POST', `/admin/orders/${id}/${ORDER_OPS[op]}`, body, as);
  await sync();
}
export async function testOrder() {
  await api('POST', '/admin/orders/test', {}, as);
  await sync();
}

/* ------------------------------------------------------------------ guests, bookings, campaigns, staff */
export async function patchGuest(id, patch) {
  await api('PATCH', `/admin/customers/${id}`, patch, as);
  await sync();
}
export async function points(id, delta, reason) {
  await api('POST', `/admin/customers/${id}/points`, { delta, reason }, as);
  await sync();
}
export async function patchBooking(id, patch) {
  await api('PATCH', `/admin/bookings/${id}`, patch, as);
  await sync();
}
export async function addBooking(b) {
  await api('POST', '/admin/bookings', b, as);
  await sync();
}
export async function campaign(c) {
  await api('POST', '/admin/campaigns', c, as);
  await sync();
}
/** Creates or updates a staff profile. Returns TOTP enrolment details when two-step was just turned on. */
export async function saveStaffMember(s) {
  const body = { name: s.name, role: s.role, active: s.active, twofa: s.twofa, ...(s.pin ? { pin: s.pin } : {}) };
  const r = s.isNew
    ? await api('POST', '/admin/staff', body, as)
    : await api('PATCH', `/admin/staff/${s.id}`, body, as);
  await sync();
  return r.totp || null;
}
