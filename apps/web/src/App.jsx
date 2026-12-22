import { setLocale, tx, txDate, txn } from './i18n/index.js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, CircleCheck } from 'lucide-react';
import { Assistant } from './assistant/Assistant.jsx';
import { Consent, Footer, Header, ToTop } from './components/layout.jsx';
import { ADDONS, BRAND, COUPONS, LOYALTY, OPS, inr } from './content/data.js';
import { LANGS, tr } from './content/i18n.js';
import { LEGAL } from './content/legal.js';
import { useStatus } from './lib/hooks.js';
import { refreshStock } from './lib/cms.js';
import { LIVE } from './lib/live/client.js';
import * as live from './lib/live/site.js';
import { debounce, subscribe } from './lib/live/realtime.js';
import {
  byId,
  etaMins,
  readFlag,
  reduce,
  scrollTo,
  stageLabel,
  stageOf,
  store,
  validPhone,
  writeFlag,
} from './lib/utils.js';
import { Account } from './overlays/Account.jsx';
import { Auth } from './overlays/Auth.jsx';
import { CartDrawer } from './overlays/Cart.jsx';
import { Checkout } from './overlays/Checkout.jsx';
import { DishModal } from './overlays/DishModal.jsx';
import { Invoice, Legal } from './overlays/Legal.jsx';
import { Reserve } from './overlays/Reserve.jsx';
import { Track } from './overlays/Track.jsx';
import { Floors } from './sections/Floors.jsx';
import { Hero, Highlights } from './sections/Hero.jsx';
import { Faq, Loyalty, Promises } from './sections/Info.jsx';
import { MenuSection } from './sections/Menu.jsx';
import { Offers } from './sections/Offers.jsx';
import { Ritual } from './sections/Ritual.jsx';
import { Signatures } from './sections/Signatures.jsx';
import { friendly } from './lib/live/errors.js';
/** Remove the URL fragment without adding history; falls back where history cannot change the URL (embedded copies). */
const clearHash = () => {
  try {
    history.replaceState(null, '', location.pathname + location.search);
  } catch {
    location.hash = '';
  }
};
export default function App({ liveGuest = null, apiOffline = false }) {
  const [lang, setLangState] = useState(store.get('lang', 'en'));
  const setLang = useCallback((l) => {
    setLocale(l); // localise content synchronously, then re-render
    setLangState(l);
  }, []);
  const t = useMemo(() => tr(lang), [lang]);
  const status = useStatus();
  const [cart, setCart] = useState(store.get('cart', []));
  const [coupon, setCoupon] = useState(store.get('coupon', null));
  // with the API connected, orders and accounts come from the server and are not kept on the device
  const [orders, setOrders] = useState(LIVE ? [] : store.get('orders', []));
  // keep sold-out flags in step with today's orders
  const stockStamp = useMemo(() => {
    refreshStock(orders);
    return orders.length;
  }, [orders]);
  const [favs, setFavs] = useState(LIVE ? liveGuest?.favs || store.get('favs', []) : store.get('favs', []));
  // content revision: bumps when the published menu or availability changes on the server
  const [rev, setTick] = useState(0);
  // a publish or rollback can remove dishes: drop cart lines and favourites that no longer exist
  const bump = useCallback(() => {
    setTick((n) => n + 1);
    setCart((c) =>
      c.every((x) => byId[x.id]?.portions[x.portion]) ? c : c.filter((x) => byId[x.id]?.portions[x.portion]),
    );
    setFavs((f) => (f.every((id) => byId[id]) ? f : f.filter((id) => byId[id])));
  }, []);
  const [users, setUsers] = useState(
    LIVE ? (liveGuest ? { [liveGuest.phone]: liveGuest } : {}) : store.get('users', {}),
  );
  const [session, setSession] = useState(LIVE ? liveGuest?.phone || null : store.get('session', null));
  const [announce, setAnnounce] = useState(store.get('announce', true));
  const [mode, setMode] = useState('delivery');
  const [dish, setDish] = useState(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [coOpen, setCoOpen] = useState(false);
  const [track, setTrack] = useState(null);
  const [acct, setAcct] = useState(null);
  const [auth, setAuth] = useState(null);
  const [reserve, setReserve] = useState(null);
  const [chat, setChat] = useState(false);
  const [toastMsg, setToastMsg] = useState(null);
  const [legal, setLegal] = useState(null);
  const [invoice, setInvoice] = useState(null);
  const [consent, setConsent] = useState(store.get('consent', false));
  const toastTimer = useRef(0);
  // toast(message, action?) where action = { label, run } renders an inline button (e.g. "View cart")
  const toast = useCallback((m, action = null) => {
    setToastMsg({
      text: m,
      action,
    });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMsg(null), action ? 4500 : 3200);
  }, []);
  const user = session ? users[session] || null : null;
  useEffect(() => {
    if (!apiOffline) return undefined;
    const tm = setTimeout(
      () => toast(tx('We could not reach the ordering service. You can browse the menu; please try again shortly.')),
      600,
    );
    return () => clearTimeout(tm);
  }, [apiOffline, toast]);
  // live: never reveal another guest's details from a typed number; only the signed-in guest is known
  const findUser = useCallback(
    (p) => (LIVE ? (user && user.phone === p ? user : null) : users[p] || null),
    [users, user],
  );
  useEffect(() => {
    const L = LANGS.find((l) => l.id === lang);
    document.documentElement.lang = lang;
    document.documentElement.dir = L.dir;
    document.title = BRAND.seoTitle || tx('Imperial Biryani | Authentic Mughlai Cuisine, Order Online');
    store.set('lang', lang);
  }, [lang]);
  useEffect(() => store.set('cart', cart), [cart]);
  useEffect(() => store.set('coupon', coupon), [coupon]);
  useEffect(() => void (!LIVE && store.set('orders', orders)), [orders]);
  useEffect(() => store.set('favs', favs), [favs]);
  useEffect(() => void (!LIVE && store.set('users', users)), [users]);
  useEffect(() => void (!LIVE && store.set('session', session)), [session]);
  /* ---------------------------------------------------------------- live API: data and updates */
  const uid = user?.id;
  const reloadOrders = useCallback(() => {
    if (LIVE)
      live
        .loadOrders(!!uid)
        .then(setOrders)
        .catch(() => null);
  }, [uid]);
  const reloadMe = useCallback(() => {
    if (LIVE && uid)
      live
        .fetchMe()
        .then((u) => setUsers((us) => ({ ...us, [u.phone]: { ...(us[u.phone] || {}), ...u } })))
        .catch(() => null);
  }, [uid]);
  useEffect(() => reloadOrders(), [reloadOrders]);
  useEffect(() => {
    if (!LIVE) return undefined;
    const onEvent = (ev) => {
      if (ev.type === 'catalog.published')
        live.loadCatalog(byId).then(() => {
          setLocale(store.get('lang', 'en'));
          bump();
        });
      if (ev.type === 'availability.updated')
        live.loadAvailability().then(() => {
          refreshStock([]);
          bump();
        });
      if (ev.type.startsWith('order.')) reloadOrders();
      if (ev.type === 'booking.updated' || ev.type === 'customer.updated') reloadMe();
    };
    const topics = ['public', ...(uid ? [`customer:${uid}`] : [])];
    const stop = subscribe({
      topics,
      as: uid ? 'customer' : undefined,
      onEvent: debounce(onEvent, 250),
      onReconnect: reloadOrders,
    });
    return stop;
  }, [uid, bump, reloadOrders, reloadMe]);
  // a guest following an order without an account listens on that order's own channel
  const trackId = track?.id || orders.find((o) => !o.cancelled && o.stage < 4)?.id || null;
  useEffect(() => {
    if (!LIVE || uid || !trackId) return undefined;
    const token = live.trackToken(trackId);
    if (!token) return undefined;
    return subscribe({
      topics: [`order:${trackId}`],
      track: token,
      onEvent: debounce(reloadOrders, 250),
      onReconnect: reloadOrders,
    });
  }, [uid, trackId, reloadOrders]);
  // favourites follow the account
  const favSync = useRef(null);
  useEffect(() => {
    if (!LIVE || !uid) return;
    const key = JSON.stringify(favs);
    if (favSync.current === null) favSync.current = key;
    if (favSync.current === key) return;
    favSync.current = key;
    live.patchMe({ favs }).catch(() => null);
  }, [favs, uid]);
  useEffect(() => store.set('announce', announce), [announce]);
  // the admin console updates order stages, bookings and accounts; follow those changes live
  useEffect(() => {
    const h = (e) => {
      if (e.key === 'ib2_orders') setOrders(store.get('orders', []));
      if (e.key === 'ib2_users') setUsers(store.get('users', {}));
    };
    addEventListener('storage', h);
    return () => removeEventListener('storage', h);
  }, []);
  // returning visitor: greet once per browser session
  useEffect(() => {
    if (!user) return undefined;
    if (readFlag('greeted')) return undefined;
    const tm = setTimeout(() => {
      writeFlag('greeted');
      toast(tx('Welcome back, {0}. You have {1} Crown Points.', user.name.split(' ')[0], user.points));
    }, 900);
    return () => clearTimeout(tm);
  }, [user, toast]);
  useEffect(() => {
    const h = () => {
      const raw = location.hash.slice(1);
      const [k, query = ''] = raw.split('?', 2);
      const token = new URLSearchParams(query).get('t');
      if (k === 'track-order')
        setTrack({
          id: null,
        });
      const tm = k.match(/^track-ib-(\d{4,6})$/);
      if (tm) {
        const id = 'IB-' + tm[1];
        if (LIVE && token) live.rememberTrackToken(id, token);
        setTrack({
          id,
        });
      }
      if (k === 'menu') scrollTo('menu');
      if (LEGAL.some((l) => l.id === k)) setLegal(k);
    };
    h();
    window.addEventListener('hashchange', h);
    return () => window.removeEventListener('hashchange', h);
  }, []);
  const anyOverlay = dish || cartOpen || coOpen || track || reserve || acct || auth || legal || invoice;
  useEffect(() => store.set('consent', consent), [consent]);
  // scroll reveal (skipped for reduced motion)
  useEffect(() => {
    if (reduce() || !('IntersectionObserver' in window)) return;
    const els = document.querySelectorAll(
      '.sec-head, .m-grid, .tickets, .feast, .floors-media, .floors-copy, .promise > div, .faq-list, .loyalty, .rit, .highlights',
    );
    const io = new IntersectionObserver(
      (es) =>
        es.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add('in');
            io.unobserve(e.target);
          }
        }),
      {
        rootMargin: '0px 0px -8% 0px',
      },
    );
    els.forEach((el) => {
      if (el.getBoundingClientRect().top > window.innerHeight) {
        el.classList.add('rv');
        io.observe(el);
      }
    });
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    document.body.style.overflow = anyOverlay ? 'hidden' : '';
  }, [anyOverlay]);
  const saveUser = (u) =>
    setUsers((us) => ({
      ...us,
      [u.phone]: {
        ...(us[u.phone] || {}),
        ...u,
      },
    }));
  const updateUser = (patch) => {
    if (!user) return;
    saveUser({
      ...user,
      ...patch,
    });
    if (LIVE) {
      const body = {};
      if (patch.name) body.name = patch.name;
      if (patch.addresses) body.addresses = patch.addresses;
      if (patch.prefs) body.marketing = !!(patch.prefs.wa || patch.prefs.sms || patch.prefs.email);
      if (Object.keys(body).length)
        live
          .patchMe(body)
          .then((u) => saveUser({ ...u, prefs: patch.prefs || user.prefs }))
          .catch((e) => toast(friendly(e)));
    }
  };
  const login = (u, isNew) => {
    writeFlag('greeted');
    saveUser(u);
    setSession(u.phone);
    if (LIVE) {
      favSync.current = null;
      if (u.favs?.length || favs.length) setFavs([...new Set([...(u.favs || []), ...favs])]);
    }
    const cb = auth?.then;
    setAuth(null);
    toast(
      isNew
        ? tx('Welcome to the Crown Club, {0}. 50 points added.', u.name.split(' ')[0])
        : tx('Welcome back, {0}.', u.name.split(' ')[0]),
    );
    if (cb) setTimeout(cb, 200);
  };
  const logout = () => {
    if (LIVE) {
      live.signOut();
      setUsers({});
    }
    setSession(null);
    setAcct(null);
    try {
      sessionStorage.removeItem('ib2_greeted');
    } catch {
      /* ignore */
    }
    toast(tx('Signed out. Your cart is kept on this device.'));
  };
  const add = (d, portion = d && d.portions.length > 1 ? 1 : 0, addons = [], qty = 1, silent) => {
    // the admin console can pause ordering, deactivate a dish or mark it sold out
    if (OPS.paused) return toast(tx('Online ordering is paused right now'));
    if (!d || d.active === false || d.archived) return toast(tx('This dish is not available right now.'));
    if (d.soldOut) return toast(tx('{0} is sold out for today.', d.name));
    const key = `${d.id}|${portion}|${[...addons].sort().join(',')}`;
    const unit = d.portions[portion][1] + addons.reduce((s, a) => s + (ADDONS.find((x) => x.id === a)?.price || 0), 0);
    setCart((c) => {
      const ex = c.find((x) => x.key === key);
      return ex
        ? c.map((x) =>
            x.key === key
              ? {
                  ...x,
                  qty: x.qty + qty,
                }
              : x,
          )
        : [
            ...c,
            {
              key,
              id: d.id,
              portion,
              addons,
              unit,
              qty,
            },
          ];
    });
    if (!silent) {
      const inCart = cart.filter((x) => x.id === d.id).reduce((n, x) => n + x.qty, 0) + qty;
      toast(tx('{0} added · {1} in your cart', d.name, inCart), {
        label: tx('View cart'),
        run: () => setCartOpen(true),
      });
    }
  };
  const dec = (d) =>
    setCart((c) => {
      const i = c.map((x) => x.id).lastIndexOf(d.id);
      if (i < 0) return c;
      const x = c[i];
      return x.qty > 1
        ? c.map((y, j) =>
            j === i
              ? {
                  ...y,
                  qty: y.qty - 1,
                }
              : y,
          )
        : c.filter((_, j) => j !== i);
    });
  const setQty = (key, dlt) =>
    setCart((c) =>
      c.flatMap((x) =>
        x.key !== key
          ? [x]
          : x.qty + dlt <= 0
            ? []
            : [
                {
                  ...x,
                  qty: x.qty + dlt,
                },
              ],
      ),
    );
  const toggleFav = (id) =>
    setFavs((f) => {
      const on = f.includes(id);
      toast(on ? tx('Removed from favourites') : tx('Saved to favourites'));
      return on ? f.filter((x) => x !== id) : [...f, id];
    });
  const totals = useMemo(() => {
    const sub = cart.reduce((s, c) => s + c.unit * c.qty, 0);
    const cp = coupon && COUPONS[coupon];
    const disc = cp && sub >= cp.min ? (cp.type === 'pct' ? Math.round((sub * cp.value) / 100) : cp.value) : 0;
    const net = sub - disc;
    const del = sub === 0 || net >= BRAND.freeDeliveryAbove ? 0 : BRAND.deliveryFee;
    const pack = sub ? BRAND.packaging : 0;
    const gst = Math.round(net * BRAND.gstRate);
    return {
      sub,
      disc,
      del,
      pack,
      gst,
      total: net + del + pack + gst,
    };
  }, [cart, coupon]);
  const count = cart.reduce((s, c) => s + c.qty, 0);
  const myOrders = user ? orders.filter((o) => o.phone === user.phone) : orders;
  const lastOrder = myOrders[0] || null;
  const applyCoupon = (code, dishId) => {
    if (dishId) add(byId[dishId], 1, [], 1, true);
    setCoupon(code);
    toast(tx('{0} saved. It applies automatically once eligible.', code));
    setCartOpen(true);
  };
  const idem = useRef(null);
  const placedLive = async (info) => {
    idem.current ??= crypto.randomUUID();
    try {
      const o = await live.placeOrder(cart, coupon, info, idem.current);
      idem.current = null;
      setOrders((os) => [o, ...os.filter((x) => x.id !== o.id)]);
      if (user) reloadMe();
      setCart([]);
      setCoupon(null);
      setCoOpen(false);
      setCartOpen(false);
      setTrack({ id: o.id, fresh: true, earned: o.earned, isNew: false });
      return null;
    } catch (e) {
      // keep the same idempotency key while the guest retries this checkout, except after a price change
      if (e.code === 'price_changed' || e.code === 'payment_cancelled') idem.current = null;
      if (e.code === 'price_changed')
        live.loadCatalog(byId).then(() => {
          setLocale(store.get('lang', 'en'));
          bump();
        });
      return {
        error: e.code === 'payment_cancelled' ? tx('Payment was cancelled. Your order is not confirmed.') : e.message,
      };
    }
  };
  const placed = (info) => {
    if (LIVE) return placedLive(info);
    const id = 'IB-' + Math.floor(10000 + Math.random() * 89999);
    const o = {
      id,
      at: Date.now(),
      items: cart,
      coupon: coupon && totals.disc ? coupon : null,
      // with kitchen control on, the admin console moves the order through each stage
      ...(OPS.manualFlow ? { manual: true, stage: 0, times: { 0: Date.now() } } : {}),
      ...info,
      bill: {
        ...totals,
        del: info.mode === 'delivery' ? totals.del : 0,
      },
    };
    const earned = Math.floor((info.total * LOYALTY.earnPct) / 100);
    const existing = users[info.phone];
    const base = existing || {
      name: info.name,
      phone: info.phone,
      points: LOYALTY.welcome,
      addresses: [],
      bookings: [],
      joined: Date.now(),
    };
    const addresses = info.saveAddr ? [info.saveAddr, ...(base.addresses || [])].slice(0, 5) : base.addresses || [];
    saveUser({
      ...base,
      name: base.name || info.name,
      points: base.points - (info.redeemed || 0) + earned,
      addresses,
    });
    setSession(info.phone);
    setOrders((os) => [o, ...os].slice(0, 200));
    setCart([]);
    setCoupon(null);
    setCoOpen(false);
    setCartOpen(false);
    setTrack({
      id,
      fresh: true,
      earned,
      isNew: !existing,
    });
  };
  const onBookedLive = async (b) => {
    try {
      const bk = await live.book(b);
      if (user) reloadMe();
      setReserve(null);
      toast(
        bk.kind === 'banquet'
          ? tx('Enquiry {0} received. Our events team will call +91 {1} within 24 hours.', bk.id, bk.phone)
          : tx('Table for {0} requested. Ref {1}. We will confirm shortly.', bk.guests, bk.id),
      );
    } catch (e) {
      toast(friendly(e));
    }
  };
  const onBooked = (b) => {
    if (LIVE) return onBookedLive(b);
    const existing = users[b.phone];
    const base = existing || {
      name: b.name,
      phone: b.phone,
      points: LOYALTY.welcome,
      addresses: [],
      bookings: [],
      joined: Date.now(),
    };
    saveUser({
      ...base,
      bookings: [{ status: 'New', at: Date.now(), ...b }, ...(base.bookings || [])].slice(0, 20),
    });
    setSession(b.phone);
    setReserve(null);
    const when = txDate(b.date + 'T' + (b.time || '12:00'), {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      ...(b.kind === 'table'
        ? {
            hour: 'numeric',
            minute: '2-digit',
          }
        : {}),
    });
    toast(
      b.kind === 'banquet'
        ? tx(
            'Enquiry {0} for {1} received. Our events team will call +91 {2} within 24 hours (demo).',
            b.id,
            when,
            b.phone,
          )
        : tx('Table for {0} requested for {1}. Ref {2} (demo).', b.guests, when, b.id),
    );
  };
  const cancelOrder = (id) => {
    if (LIVE)
      return live
        .cancelOrder(id)
        .then(() => {
          reloadOrders();
          reloadMe();
          toast(tx('Order {0} cancelled.', id));
        })
        .catch((e) => toast(friendly(e)));
    setOrders((os) =>
      os.map((o) =>
        o.id === id
          ? {
              ...o,
              cancelled: true,
            }
          : o,
      ),
    );
    const o = orders.find((x) => x.id === id);
    if (o) {
      const u = users[o.phone];
      if (u)
        saveUser({
          ...u,
          points: Math.max(0, u.points - Math.floor((o.total * LOYALTY.earnPct) / 100) + (o.redeemed || 0)),
        });
    }
    toast(tx('Order {0} cancelled.', id));
  };
  const rateOrder = (id, rating, feedback) => {
    if (LIVE)
      return live
        .rateOrder(id, rating, feedback)
        .then((r) => {
          reloadOrders();
          reloadMe();
          toast(
            r.bonus && rating >= 4
              ? tx('Thank you! 10 Crown Points added.')
              : tx('Thank you. Our manager will review your feedback.'),
          );
        })
        .catch((e) => toast(friendly(e)));
    setOrders((os) =>
      os.map((o) =>
        o.id === id
          ? {
              ...o,
              rating,
              feedback,
            }
          : o,
      ),
    );
    if (user)
      updateUser({
        points: user.points + 10,
      });
    toast(
      rating >= 4 ? tx('Thank you! 10 Crown Points added.') : tx('Thank you. Our manager will review your feedback.'),
    );
  };
  const deleteAccount = () => {
    if (!user) return;
    if (LIVE)
      return live
        .deleteMe()
        .then(() => {
          live.signOut();
          setUsers({});
          setSession(null);
          setAcct(null);
          setFavs([]);
          setOrders([]);
          toast(tx('Your account and personal data were deleted.'));
        })
        .catch((e) => toast(friendly(e)));
    setUsers((us) => {
      const n = {
        ...us,
      };
      delete n[user.phone];
      return n;
    });
    setSession(null);
    setAcct(null);
    setFavs([]);
    toast(tx('Your account and personal data were deleted from this device.'));
  };
  const reorder = (o) => {
    o.items.forEach((c) => add(byId[c.id], c.portion, c.addons, c.qty, true));
    setAcct(null);
    setCartOpen(true);
    toast(tx('Your previous order is back in the cart'));
  };
  const agentAct = (a) => {
    if (a.type === 'book') {
      const b = {
        ...a.booking,
        id: 'BK-' + Math.floor(1000 + Math.random() * 8999),
        at: Date.now(),
      };
      onBooked(b);
    }
    if (a.type === 'banquet') {
      setChat(false);
      setReserve({
        kind: 'banquet',
        guests: a.guests,
        date: a.date,
      });
    }
    if (a.type === 'coupon') setCoupon(a.code);
    if (a.type === 'cancel') cancelOrder(a.id);
    if (a.type === 'invoice') {
      const o = orders.find((x) => x.id === a.id);
      if (o) setInvoice(o);
    }
    if (a.type === 'ticket') {
      if (LIVE && user) live.raiseTicket(a.text, a.orderId || null).catch(() => null);
      if (user)
        updateUser({
          tickets: [
            {
              id: a.id,
              text: a.text,
              orderId: a.orderId,
              at: Date.now(),
            },
            ...(user.tickets || []),
          ],
        });
    }
    if (a.type === 'handoff') toast(tx('Our team has been notified and will call you back (demo).'));
    if (a.type === 'add') a.items.forEach((it) => add(byId[it.id], it.portion, [], it.qty, true));
    if (a.type === 'remove') setCart((c) => c.filter((x) => !a.ids.includes(x.id)));
    if (a.type === 'clear') {
      setCart([]);
      setCoupon(null);
    }
    if (a.type === 'reorder' && lastOrder)
      lastOrder.items.forEach((c) => add(byId[c.id], c.portion, c.addons, c.qty, true));
    if (a.type === 'checkout') {
      setChat(false);
      setCoOpen(true);
    }
    if (a.type === 'track')
      setTimeout(
        () =>
          setTrack({
            id: a.id,
          }),
        500,
      );
    if (a.type === 'cart') setCartOpen(true);
    if (a.type === 'signin') setTimeout(() => setAuth({}), 600);
    if (a.type === 'reserve') setReserve('table');
  };
  const getCtx = () => {
    const nowTs = Date.now();
    return {
      cartCount: count,
      total: totals.total,
      sub: totals.sub,
      cart,
      user,
      status,
      now: nowTs,
      orders: myOrders.map((o) => {
        const s = stageOf(o, nowTs);
        return {
          ...o,
          stage: s,
          stageLabel: stageLabel(o, s),
          eta: etaMins(o, nowTs),
        };
      }),
    };
  };
  const openAccount = () => {
    if (!user) return setAuth({});
    if (LIVE) reloadMe();
    setAcct('orders');
  };
  return (
    <>
      {document.documentElement.dataset.preview === '1' && (
        <p className="preview-ribbon" role="status">
          {tx('Preview of unpublished changes from the admin console')}
        </p>
      )}
      <a
        className="skip"
        href="#menu"
        onClick={(e) => {
          e.preventDefault();
          const m = document.getElementById('menu');
          m?.scrollIntoView();
          m?.querySelector('button, a, input')?.focus();
        }}
      >
        {tx('Skip to menu')}{' '}
      </a>
      <Header
        t={t}
        lang={lang}
        setLang={setLang}
        count={count}
        status={status}
        user={user}
        openAccount={openAccount}
        openCart={() => setCartOpen(true)}
        openTrack={() =>
          setTrack({
            id: null,
          })
        }
        openReserve={() => setReserve('table')}
        announce={announce}
        closeAnnounce={() => setAnnounce(false)}
      />
      <main className={announce ? 'with-ann' : ''} data-orders={stockStamp}>
        <Hero
          t={t}
          user={user}
          lastOrder={lastOrder}
          onRepeat={() => reorder(lastOrder)}
          onOrder={() => scrollTo('menu')}
          onReserve={() => setReserve('table')}
        />
        <Highlights
          onApply={applyCoupon}
          onTrack={() =>
            setTrack({
              id: null,
            })
          }
          onBanquet={() => setReserve('banquet')}
          onAssistant={() => setChat(true)}
        />
        <Signatures t={t} cart={cart} onOpen={setDish} onAdd={(d) => add(d)} onDec={dec} />
        <MenuSection
          rev={rev}
          t={t}
          cart={cart}
          favs={favs}
          onFav={toggleFav}
          onOpen={setDish}
          onAdd={(d) => add(d)}
          onDec={dec}
        />
        <Ritual />
        <Offers t={t} onApply={applyCoupon} toast={toast} />
        <Floors t={t} onEnquire={setReserve} />
        <Promises />
        <Faq />
        <Loyalty
          t={t}
          user={user}
          onSignIn={() =>
            setAuth({
              reason:
                'Join free with your mobile number. Members are recognised automatically at checkout and when booking.',
            })
          }
        />
      </main>
      <Footer
        openLegal={setLegal}
        openTrack={() =>
          setTrack({
            id: null,
          })
        }
        openOrders={() => setAcct('orders')}
      />
      <ToTop />
      {!consent && <Consent onAccept={() => setConsent(true)} openLegal={setLegal} />}

      {count > 0 && !cartOpen && !coOpen && (
        <button className="mbar" onClick={() => setCartOpen(true)}>
          <span>
            <b>{txn(count, '{0} item', '{0} items')}</b> · {inr(totals.total)}
          </span>
          <span>
            {tx('View cart')} <ArrowRight size={16} />
          </span>
        </button>
      )}

      {dish && <DishModal key={dish.id} d={dish} t={t} onClose={() => setDish(null)} onAdd={add} onOpen={setDish} />}
      {cartOpen && (
        <CartDrawer
          t={t}
          cart={cart}
          totals={totals}
          coupon={coupon}
          setCoupon={setCoupon}
          onQty={setQty}
          onAdd={(d) => add(d)}
          onClose={() => setCartOpen(false)}
          onCheckout={() => {
            setCartOpen(false);
            setCoOpen(true);
          }}
          toast={toast}
          user={user}
        />
      )}
      {coOpen && (
        <Checkout
          openLegal={setLegal}
          key={session || 'guest'}
          totals={totals}
          cart={cart}
          mode={mode}
          setMode={setMode}
          user={user}
          findUser={findUser}
          status={status}
          onRecognise={(u) =>
            setAuth({
              reason: validPhone(u.phone || '')
                ? `Verify +91 ${u.phone} to use your points and saved addresses.`
                : tx('Sign in to earn Crown Points and use saved addresses.'),
              then: () => setCoOpen(true),
            })
          }
          onClose={() => setCoOpen(false)}
          onPlaced={placed}
        />
      )}
      {track && (
        <Track
          onCancel={cancelOrder}
          onRate={rateOrder}
          onInvoice={setInvoice}
          orders={orders}
          initialId={track.id}
          fresh={track.fresh}
          earned={track.earned}
          isNew={track.isNew}
          toast={toast}
          onReorder={reorder}
          onToggleUpdates={(id) => {
            setOrders((os) =>
              os.map((x) =>
                x.id === id
                  ? {
                      ...x,
                      wa: !x.wa,
                    }
                  : x,
              ),
            );
          }}
          onHelp={() => {
            setTrack(null);
            setChat(true);
          }}
          onClose={() => {
            setTrack(null);
            if (location.hash === '#track-order') clearHash();
          }}
        />
      )}
      {acct && (
        <Account
          onInvoice={setInvoice}
          onRate={rateOrder}
          onCancel={cancelOrder}
          onDelete={deleteAccount}
          openLegal={setLegal}
          toast={toast}
          user={user}
          orders={orders}
          initialTab={acct}
          onClose={() => setAcct(null)}
          onSignIn={() => {
            setAcct(null);
            setAuth({});
          }}
          onSignOut={logout}
          onUpdate={updateUser}
          onTrack={(id) => {
            setAcct(null);
            setTrack({
              id,
            });
          }}
          onReorder={reorder}
        />
      )}
      {auth && <Auth reason={auth.reason} findUser={findUser} onClose={() => setAuth(null)} onDone={login} />}
      {reserve && (
        <Reserve
          kind={reserve.kind || reserve}
          preset={typeof reserve === 'object' ? reserve : null}
          user={user}
          findUser={findUser}
          onClose={() => setReserve(null)}
          onBooked={onBooked}
        />
      )}
      <Assistant t={t} user={user} open={chat} setOpen={setChat} ctx={getCtx} actions={agentAct} />
      {legal && (
        <Legal
          id={legal}
          onClose={() => {
            setLegal(null);
            if (LEGAL.some((l) => '#' + l.id === location.hash)) clearHash();
          }}
        />
      )}
      {invoice && <Invoice o={orders.find((x) => x.id === invoice.id) || invoice} onClose={() => setInvoice(null)} />}
      <div className="toast-wrap" role="status" aria-live="polite">
        {toastMsg && (
          <div className={'toast' + (toastMsg.action ? ' has-action' : '')}>
            <CircleCheck size={15} aria-hidden="true" />
            <span>{toastMsg.text}</span>
            {toastMsg.action && (
              <button
                onClick={() => {
                  toastMsg.action.run();
                  setToastMsg(null);
                }}
              >
                {toastMsg.action.label}
              </button>
            )}
          </div>
        )}
      </div>
    </>
  );
}
