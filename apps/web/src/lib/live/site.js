// Customer site on the live API: boot, session, orders, payments, bookings, account.
import { applyCatalog, setServerAvailability } from '../cms.js';
import { api, getToken, markSession, restore, setToken } from './client.js';

const TRACKED = 'ib2_tracked';

/** Server guest profile in the shape the site keeps per user. */
export const toUser = (c) =>
  c && {
    id: c.id,
    name: c.name,
    phone: c.phone,
    email: c.email,
    points: c.points,
    addresses: c.addresses,
    bookings: c.bookings,
    favs: c.favs,
    tickets: c.tickets,
    blocked: c.blocked,
    joined: c.joined,
  };

export async function loadCatalog(byId) {
  const preview = /[?&]preview=1\b/.test(location.search);
  if (preview && !getToken('staff')) await restore('staff');
  const [cat, avail] = await Promise.all([
    api('GET', '/catalog' + (preview ? '?preview=1' : ''), undefined, { as: preview ? 'staff' : undefined }),
    api('GET', '/availability'),
  ]);
  setServerAvailability(avail);
  return applyCatalog(byId, { catalog: cat.catalog, preview });
}

export async function loadAvailability() {
  setServerAvailability(await api('GET', '/availability'));
}

/** Restores a signed-in guest from the refresh cookie. */
export async function restoreGuest() {
  const r = await restore('customer');
  return r ? toUser(r.customer) : null;
}

/* ------------------------------------------------------------------ sign-in */
export const requestOtp = (phone) => api('POST', '/auth/otp/request', { phone });
export async function verifyOtp(phone, code) {
  const r = await api('POST', '/auth/otp/verify', { phone, code });
  if (r.status === 'ok') setToken('customer', r.accessToken);
  return r;
}
export async function register(ticket, name) {
  const r = await api('POST', '/auth/register', { ticket, name });
  setToken('customer', r.accessToken);
  return r;
}
export async function signOut() {
  await api('POST', '/auth/logout').catch(() => null);
  setToken('customer', null);
  markSession('customer', false);
}

/* ------------------------------------------------------------------ account */
export const fetchMe = async () => toUser((await api('GET', '/me', undefined, { as: 'customer' })).customer);
export const patchMe = async (patch) => toUser((await api('PATCH', '/me', patch, { as: 'customer' })).customer);
export const exportMe = () => api('GET', '/me/export', undefined, { as: 'customer' });
export const deleteMe = () => api('DELETE', '/me', undefined, { as: 'customer' });
export const raiseTicket = (text, orderId) => api('POST', '/me/tickets', { text, orderId }, { as: 'customer' });

/* ------------------------------------------------------------------ orders */
const tracked = () => {
  try {
    return JSON.parse(localStorage.getItem(TRACKED) || '[]');
  } catch {
    return [];
  }
};
const remember = (o) => {
  const list = [{ id: o.id, t: o.trackToken }, ...tracked().filter((x) => x.id !== o.id)].slice(0, 10);
  try {
    localStorage.setItem(TRACKED, JSON.stringify(list));
  } catch {
    /* storage unavailable */
  }
};
export const rememberTrackToken = (id, token) => {
  if (!id || !token) return;
  remember({ id, trackToken: token });
};
export const trackToken = (id) => tracked().find((x) => x.id === id)?.t;

/** Orders for this visitor: the signed-in guest's history plus guest orders placed on this device. */
export async function loadOrders(signedIn) {
  const mine = signedIn ? (await api('GET', '/me/orders', undefined, { as: 'customer' })).orders : [];
  const have = new Set(mine.map((o) => o.id));
  const guest = await Promise.all(
    tracked()
      .filter((x) => !have.has(x.id))
      .map((x) =>
        api('GET', `/orders/${x.id}?t=${encodeURIComponent(x.t)}`)
          .then((r) => ({ ...r.order, trackToken: x.t }))
          .catch(() => null),
      ),
  );
  return [...mine, ...guest.filter(Boolean)].toSorted((a, b) => b.at - a.at);
}
export async function loadOrder(id) {
  const t = trackToken(id);
  const r = await api('GET', `/orders/${id}${t ? `?t=${encodeURIComponent(t)}` : ''}`, undefined, {
    as: getToken('customer') ? 'customer' : undefined,
  });
  return { ...r.order, ...(t ? { trackToken: t } : {}) };
}

const loadScript = (src) =>
  new Promise((res, rej) => {
    if (document.querySelector(`script[src="${src}"]`)) return res();
    const s = document.createElement('script');
    s.src = src;
    s.onload = res;
    s.onerror = () => rej(new Error('Payment page could not load'));
    document.head.appendChild(s);
  });

/** Opens the payment gateway and resolves with the verified order, or rejects if the guest cancels. */
async function collectPayment(order, intent) {
  const confirm = (p) =>
    api('POST', `/orders/${order.id}/payment/confirm?t=${encodeURIComponent(order.trackToken)}`, p, {
      as: getToken('customer') ? 'customer' : undefined,
    });
  if (intent.provider === 'mock') {
    // development gateway: the API accepts this fixed signature only when PAYMENTS=mock
    return (
      await confirm({
        providerOrderId: intent.providerOrderId,
        providerPaymentId: `pay_mock_${order.id}`,
        signature: 'mock_ok',
      })
    ).order;
  }
  await loadScript('https://checkout.razorpay.com/v1/checkout.js');
  return new Promise((resolve, reject) => {
    const rzp = new window.Razorpay({
      key: intent.keyId,
      order_id: intent.providerOrderId,
      amount: intent.amount * 100,
      currency: 'INR',
      name: 'Imperial Biryani',
      description: `Order ${order.id}`,
      prefill: { name: order.name, contact: '+91' + order.phone },
      theme: { color: '#0f2e27' },
      handler: (r) =>
        confirm({
          providerOrderId: r.razorpay_order_id,
          providerPaymentId: r.razorpay_payment_id,
          signature: r.razorpay_signature,
        })
          .then((x) => resolve(x.order))
          .catch(reject),
      modal: {
        ondismiss: () => reject(Object.assign(new Error('Payment was cancelled'), { code: 'payment_cancelled' })),
      },
    });
    rzp.open();
  });
}

const PM_KEYS = { upi: 'upi', card: 'card', nb: 'nb', wallet: 'wallet', cod: 'cod' };

/** Places an order. The server prices it; `info.total` is what the guest saw and is checked. */
export async function placeOrder(cart, coupon, info, idem) {
  const body = {
    lines: cart.map((c) => ({ id: c.id, portion: c.portion, addons: c.addons || [], qty: c.qty })),
    mode: info.mode,
    name: info.name,
    phone: info.phone,
    addr: info.addr || '',
    landmark: info.landmark || '',
    pin: info.mode === 'delivery' ? info.pin : '',
    slot: info.slot,
    note: info.note || '',
    wa: !!info.wa,
    coupon: coupon || null,
    tip: info.tip || 0,
    usePoints: (info.redeemed || 0) > 0,
    payment: PM_KEYS[info.pmKey] || 'upi',
    paymentLabel: info.pm,
    saveAddress: info.saveAddr ? { label: info.saveAddr.label || 'Home' } : null,
    expectedTotal: info.total,
  };
  const r = await api('POST', '/orders', body, { as: getToken('customer') ? 'customer' : undefined, idem });
  remember(r.order);
  if (!r.payment) return r.order;
  const paid = await collectPayment(r.order, r.payment);
  return { ...paid, trackToken: r.order.trackToken };
}

export async function cancelOrder(id) {
  const t = trackToken(id);
  return (
    await api(
      'POST',
      `/orders/${id}/cancel${t ? `?t=${encodeURIComponent(t)}` : ''}`,
      {},
      { as: getToken('customer') ? 'customer' : undefined },
    )
  ).order;
}
export async function rateOrder(id, rating, feedback) {
  const t = trackToken(id);
  return api(
    'POST',
    `/orders/${id}/rating${t ? `?t=${encodeURIComponent(t)}` : ''}`,
    { rating, feedback: feedback || '' },
    { as: getToken('customer') ? 'customer' : undefined },
  );
}
export const checkCoupon = (code, sub) =>
  api('POST', '/coupons/check', { code, sub }, { as: getToken('customer') ? 'customer' : undefined });
export const book = async (b) =>
  (
    await api(
      'POST',
      '/bookings',
      {
        kind: b.kind,
        name: b.name,
        phone: b.phone,
        date: b.date,
        time: b.time || '',
        guests: +b.guests,
        type: b.type || null,
        note: b.note || '',
      },
      { as: getToken('customer') ? 'customer' : undefined },
    )
  ).booking;
