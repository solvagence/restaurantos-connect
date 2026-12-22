import { StrictMode, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  BadgeCheck,
  BarChart3,
  Bell,
  BookOpenCheck,
  CalendarDays,
  ClipboardList,
  ExternalLink,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu as MenuIcon,
  Package,
  Search,
  Settings as SettingsIcon,
  ShieldCheck,
  Tag,
  UploadCloud,
  Users,
  UtensilsCrossed,
} from 'lucide-react';
import './admin.css';
import * as liveApi from './live.js';
import { store } from '../lib/utils.js';
import {
  ACCESS,
  KEYS,
  ROLES,
  audit,
  dayKey,
  draftCatalog,
  getOps,
  getOrders,
  getStaff,
  getStock,
  getUsers,
  liveCatalog,
  read,
  sampleOrders,
  saveDraft,
  stageOf,
  write,
} from './store.js';
import { Dashboard } from './pages/Dashboard.jsx';
import { Orders } from './pages/Orders.jsx';
import { MenuPage } from './pages/Menu.jsx';
import { Inventory } from './pages/Inventory.jsx';
import { Offers } from './pages/Offers.jsx';
import { Customers } from './pages/Customers.jsx';
import { Bookings } from './pages/Bookings.jsx';
import { Reports } from './pages/Reports.jsx';
import { Publishing } from './pages/Publishing.jsx';
import { Settings } from './pages/Settings.jsx';
import { Staff } from './pages/Staff.jsx';

const Ctx = createContext(null);
export const useAdmin = () => useContext(Ctx);

const PAGES = [
  ['Overview', [['dashboard', 'Dashboard', LayoutDashboard]]],
  [
    'Service',
    [
      ['orders', 'Orders', ClipboardList],
      ['inventory', 'Inventory', Package],
      ['bookings', 'Bookings', CalendarDays],
      ['customers', 'Guests', Users],
    ],
  ],
  [
    'Content',
    [
      ['menu', 'Menu', UtensilsCrossed],
      ['offers', 'Offers & content', Tag],
      ['publish', 'Publishing', UploadCloud],
    ],
  ],
  [
    'Business',
    [
      ['reports', 'Reports', BarChart3],
      ['settings', 'Settings', SettingsIcon],
      ['staff', 'Staff & access', ShieldCheck],
    ],
  ],
];
const COMPONENT = {
  dashboard: Dashboard,
  orders: Orders,
  menu: MenuPage,
  inventory: Inventory,
  offers: Offers,
  customers: Customers,
  bookings: Bookings,
  reports: Reports,
  publish: Publishing,
  settings: Settings,
  staff: Staff,
};
const SKINS = [
  ['redfort', 'Red Fort'],
  ['durbar', 'Durbar emerald'],
  ['kohl', 'Kohl and rose gold'],
];
const THEME_COLOR = { durbar: '#061512', redfort: '#2a0910', kohl: '#0c0a0b' };
const applySkin = (s) => {
  const k = THEME_COLOR[s] ? s : 'redfort';
  document.documentElement.dataset.skin = k;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLOR[k]);
  return k;
};
const initials = (n = '') =>
  n
    .split(' ')
    .map((x) => x[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

/** Everything the console shows, read from storage in one pass. */
function load() {
  const draft = draftCatalog();
  const liveCatalogValue = liveCatalog();
  return {
    draft,
    live: liveCatalogValue,
    orders: getOrders(),
    ops: getOps(),
    stock: getStock(),
    users: getUsers(),
    dirty: JSON.stringify(draft) !== JSON.stringify(liveCatalogValue),
  };
}

/* ------------------------------------------------------------------ sign-in */
const makeCode = () => String(Math.floor(100000 + Math.random() * 900000));
function Login({ onIn }) {
  const [dir, setDir] = useState([]);
  const staff = liveApi.LIVE ? dir : getStaff().filter((s) => s.active);
  const [pick, setWho] = useState(null);
  const who = pick ?? staff[0]?.id;
  const [pin, setPin] = useState('');
  const [otp, setOtp] = useState(null);
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const fails = useRef(0);
  const me = staff.find((s) => s.id === who);
  useEffect(() => {
    if (liveApi.LIVE)
      liveApi
        .directory()
        .then(setDir)
        .catch((e) => setErr(e.message));
  }, []);
  const submitLive = async () => {
    setBusy(true);
    try {
      if (!otp) {
        const r = await liveApi.login(who, pin);
        if (r.status === '2fa') return setOtp({ challenge: r.challenge, dev: r.devCode || null });
        return onIn(r.staff);
      }
      const r = await liveApi.twoStep(otp.challenge, code);
      onIn(r.staff);
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  };
  const submit = (e) => {
    e.preventDefault();
    setErr('');
    if (liveApi.LIVE) return submitLive();
    if (fails.current >= 5) return setErr('Too many attempts. Wait a minute and try again.');
    if (!me || pin !== me.pin) {
      fails.current += 1;
      if (fails.current >= 5) setTimeout(() => (fails.current = 0), 60000);
      return setErr('That PIN does not match.');
    }
    if (me.twofa && !otp) {
      setOtp(makeCode());
      return;
    }
    if (me.twofa && code !== otp) return setErr('That verification code does not match.');
    onIn(me);
  };
  return (
    <div className="a-login">
      <div className="a-login-art">
        <div className="a-row">
          <img src="./brand/ib-logo-badge.svg" alt="" width="54" height="54" />
          <div>
            <b style={{ fontFamily: 'var(--serif)', fontSize: 24 }}>Imperial Biryani</b>
            <div style={{ color: 'var(--champ-l)', letterSpacing: '.24em', fontSize: 10, fontWeight: 800 }}>
              ADMIN CONSOLE
            </div>
          </div>
        </div>
        <div>
          <h1>
            Run the house.
            <br />
            <em>Serve the soul.</em>
          </h1>
          <ul>
            {[
              'Live order queue with prep timers, KOT and invoices',
              'Menu, prices, photos and stock in one place',
              'Draft, preview and publish with full version history',
              'Sales, GST and guest insight, exportable to CSV',
            ].map((t) => (
              <li key={t}>
                <BadgeCheck size={16} /> {t}
              </li>
            ))}
          </ul>
        </div>
        <small style={{ color: 'var(--tl2)' }}>
          {liveApi.LIVE
            ? 'Live API build. Sign in with a staff account.'
            : 'Preview build. Data stays in this browser.'}
        </small>
      </div>
      <div className="a-login-form">
        <div>
          <p className="a-eyebrow">Staff sign-in</p>
          <h2>{otp ? 'Verify it is you' : 'Welcome back'}</h2>
          <form onSubmit={submit}>
            {!otp ? (
              <>
                <div className="a-who" role="group" aria-label="Choose your profile">
                  {staff.map((s) => (
                    <button
                      type="button"
                      key={s.id}
                      aria-pressed={who === s.id}
                      onClick={() => {
                        setWho(s.id);
                        setErr('');
                      }}
                    >
                      <span className="a-av">{initials(s.name)}</span>
                      <span>
                        <b>{s.name}</b>
                        <small>{ROLES[s.role].label}</small>
                      </span>
                      {!liveApi.LIVE && <code title="Demo PIN">PIN {s.pin}</code>}
                    </button>
                  ))}
                </div>
                <div className="a-field">
                  <label htmlFor="pin">4-digit PIN</label>
                  <input
                    id="pin"
                    className="a-pin"
                    inputMode="numeric"
                    autoComplete="off"
                    maxLength={4}
                    value={pin}
                    onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                  />
                </div>
              </>
            ) : (
              <div className="a-field" style={{ marginTop: 18 }}>
                <label htmlFor="otp">6-digit code sent to the registered mobile</label>
                <input
                  id="otp"
                  className="a-pin"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                />
                <small>
                  {liveApi.LIVE ? (
                    otp.dev ? (
                      <>
                        Test environment: the current code is <b>{otp.dev}</b>
                      </>
                    ) : (
                      'Enter the 6-digit code from your authenticator app.'
                    )
                  ) : (
                    <>
                      Two-step verification is on for this profile. In this preview the code is shown here: <b>{otp}</b>
                    </>
                  )}
                </small>
              </div>
            )}
            {err && (
              <p className="a-err" role="alert">
                {err}
              </p>
            )}
            <button className="a-btn gold" style={{ width: '100%', marginTop: 16, minHeight: 46 }} disabled={busy}>
              <KeyRound size={16} /> {otp ? 'Verify and continue' : 'Sign in'}
            </button>
            {otp && (
              <button
                type="button"
                className="a-btn ghost"
                style={{ width: '100%', marginTop: 8 }}
                onClick={() => {
                  setOtp(null);
                  setCode('');
                }}
              >
                Back
              </button>
            )}
          </form>
          <p className="muted" style={{ fontSize: 12, marginTop: 18 }}>
            {liveApi.LIVE
              ? 'Each person signs in with their own PIN. Five wrong attempts lock the profile for five minutes.'
              : 'Demo PINs are shown for the preview. Production uses individual staff accounts with server-side authentication, SMS or authenticator two-step verification and session expiry.'}
          </p>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ app shell */
function Admin() {
  const [session, setSession] = useState(() => {
    if (liveApi.LIVE) return null;
    const s = read('admin_session', null);
    // sessions expire after 12 hours
    if (!s || Date.now() - s.at > 12 * 3600000) return null;
    return getStaff().find((x) => x.id === s.id && x.active) || null;
  });
  const [data, setData] = useState(load);
  const refresh = useCallback(() => setData(load()), []);
  const [ready, setReady] = useState(!liveApi.LIVE);
  // live: resume from the refresh cookie, load the working copy, then follow changes
  useEffect(() => {
    if (!liveApi.LIVE) return;
    liveApi
      .resume()
      .then(async (s) => {
        if (s) {
          await liveApi.sync();
          setSession(s);
          refresh();
        }
      })
      .catch(() => null)
      .finally(() => setReady(true));
  }, [refresh]);
  useEffect(() => (liveApi.LIVE && session ? liveApi.follow(refresh) : undefined), [session, refresh]);
  const [page, setPage] = useState(() => (location.hash.slice(1) in COMPONENT ? location.hash.slice(1) : 'dashboard'));
  const [navOpen, setNavOpen] = useState(false);
  const [skin, setSkin] = useState(() => applySkin(store.get('admin_skin', store.get('theme', 'redfort'))));
  const [toasts, setToasts] = useState([]);
  const [q, setQ] = useState('');
  const [printDoc, setPrintDoc] = useState(null);
  const [sampleOn, setSampleOn] = useState(() => store.get('admin_sample', !liveApi.LIVE));
  const seen = useRef(null);

  // other tabs (the customer site, other staff) write to the same storage
  useEffect(() => {
    const h = (e) => {
      // the showcase theme switcher drives the console theme too
      if (e.key === 'ib2_theme') {
        store.set('admin_skin', store.get('theme', 'redfort'));
        setSkin(applySkin(store.get('theme', 'redfort')));
      }
      if (KEYS.some((k) => e.key === 'ib2_' + k)) refresh();
    };
    addEventListener('storage', h);
    return () => removeEventListener('storage', h);
  }, [refresh]);
  useEffect(() => {
    const h = () => setPage(location.hash.slice(1) in COMPONENT ? location.hash.slice(1) : 'dashboard');
    addEventListener('hashchange', h);
    return () => removeEventListener('hashchange', h);
  }, []);

  const toast = useCallback((text) => {
    const id = Math.random();
    setToasts((t) => [...t, { id, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3200);
  }, []);
  useEffect(() => void liveApi.attachUi({ toast, refresh }), [toast, refresh]);

  const hist = useMemo(
    () => (sampleOn ? [...data.orders.filter((o) => !o.sample), ...sampleOrders(data.live)] : data.orders),
    [sampleOn, data],
  );

  // a chime and a toast when a new order lands from the customer site
  useEffect(() => {
    const ids = new Set(data.orders.map((o) => o.id));
    if (seen.current) {
      const fresh = data.orders.filter((o) => !seen.current.has(o.id));
      if (fresh.length && session) {
        toast(`New order ${fresh[0].id} from ${fresh[0].name || 'a guest'}`);
        try {
          const ac = new AudioContext();
          const o = ac.createOscillator();
          const g = ac.createGain();
          o.frequency.value = 880;
          g.gain.setValueAtTime(0.08, ac.currentTime);
          g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + 0.6);
          o.connect(g).connect(ac.destination);
          o.start();
          o.stop(ac.currentTime + 0.6);
        } catch {
          /* audio blocked until the first interaction */
        }
      }
    }
    seen.current = ids;
  }, [data.orders, session, toast]);

  if (!ready) return <div className="a-login-form" aria-busy="true" />;
  if (!session)
    return (
      <Login
        onIn={async (s) => {
          if (liveApi.LIVE) {
            await liveApi.sync();
            refresh();
          } else write('admin_session', { id: s.id, at: Date.now() });
          audit(s, 'Signed in');
          setSession(s);
          const first = Object.keys(COMPONENT).find((k) => ACCESS[k].includes(s.role));
          if (!ACCESS[page].includes(s.role)) setPage(first);
        }}
      />
    );

  const allowed = (k) => ACCESS[k].includes(session.role);
  const go = (k) => {
    if (!allowed(k)) return;
    try {
      window.history.replaceState(null, '', '#' + k);
    } catch {
      /* sandboxed frames */
    }
    setPage(k);
    setNavOpen(false);
    window.scrollTo(0, 0);
  };
  const setDraft = (next, action, target, detail) => {
    saveDraft(next);
    if (action) audit(session, action, target, detail);
    refresh();
    if (liveApi.LIVE)
      liveApi
        .saveDraft(next, action ? { action, target: target || '', detail: detail || '' } : undefined)
        .catch((e) => {
          toast(e.code === 'draft_changed' ? 'Someone else changed the draft. Their version is loaded.' : e.message);
          refresh();
        });
  };
  /** Runs a live API action, then reloads the console; shows the API's message on failure. */
  const run = async (fn, ok) => {
    try {
      await fn();
      refresh();
      if (ok) toast(ok);
      return true;
    } catch (e) {
      toast(e.message);
      refresh();
      return false;
    }
  };
  const today = dayKey();
  const active = data.orders.filter((o) => !o.cancelled && !o.sample && stageOf(o) < 4);
  const waiting = active.filter((o) => o.manual && (o.stage || 0) === 0).length;
  const newBookings = Object.values(data.users)
    .flatMap((u) => u.bookings || [])
    .filter((b) => (b.status || 'New') === 'New').length;
  const counts = { orders: active.length, bookings: newBookings, publish: data.dirty ? '•' : 0 };
  const ctx = {
    staff: session,
    ...data,
    history: hist,
    sampleOn,
    setSampleOn: (v) => {
      store.set('admin_sample', v);
      setSampleOn(v);
    },
    setDraft,
    refresh,
    toast,
    go,
    allowed,
    q,
    setQ,
    print: setPrintDoc,
    run,
    isLive: liveApi.LIVE,
    today,
  };
  const Page = COMPONENT[allowed(page) ? page : 'dashboard'];
  return (
    <Ctx.Provider value={ctx}>
      <div className="a-shell">
        <aside className={'a-side' + (navOpen ? ' open' : '')} aria-label="Admin navigation">
          <div className="a-brand">
            <img src="./brand/ib-logo-badge.svg" alt="" />
            <div>
              <b>Imperial Biryani</b>
              <small>Admin console</small>
            </div>
          </div>
          <nav className="a-nav">
            {PAGES.map(([g, items]) => {
              const vis = items.filter(([k]) => allowed(k));
              if (!vis.length) return null;
              return (
                <div key={g}>
                  <p className="a-nav-g">{g}</p>
                  {vis.map(([k, l, Icon]) => (
                    <button
                      key={k}
                      className={page === k ? 'on' : ''}
                      aria-current={page === k ? 'page' : undefined}
                      onClick={() => go(k)}
                    >
                      <Icon size={17} aria-hidden="true" />
                      {l}
                      {!!counts[k] && <i aria-label={`${counts[k]} need attention`}>{counts[k]}</i>}
                    </button>
                  ))}
                </div>
              );
            })}
          </nav>
          <div className="a-side-foot">
            <div className="a-me">
              <span className="a-av">{initials(session.name)}</span>
              <div>
                <b>{session.name}</b>
                {ROLES[session.role].label}
              </div>
            </div>
            <div className="a-row">
              <a className="a-btn ghost sm a-grow" href="./index.html" target="_blank" rel="noopener">
                <ExternalLink size={14} /> Live site
              </a>
              <button
                className="a-btn ghost sm"
                onClick={() => {
                  audit(session, 'Signed out');
                  if (liveApi.LIVE) liveApi.logout();
                  else write('admin_session', null);
                  setSession(null);
                }}
                aria-label="Sign out"
              >
                <LogOut size={14} />
              </button>
            </div>
          </div>
        </aside>
        <div className="a-main">
          <header className="a-top">
            <button
              className="a-icon a-menu-btn"
              onClick={() => setNavOpen((v) => !v)}
              aria-label="Open navigation"
              aria-expanded={navOpen}
            >
              <MenuIcon size={20} />
            </button>
            <label className="a-search">
              <Search size={16} aria-hidden="true" />
              <span className="sr">Search</span>
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search orders, dishes, guests…"
                onKeyDown={(e) => {
                  if (e.key !== 'Enter' || !q.trim()) return;
                  const s = q.trim().toLowerCase();
                  if (/^ib|^\d{4,}/i.test(s) && allowed('orders')) go('orders');
                  else if (data.draft.menu.some((d) => d.name.toLowerCase().includes(s)) && allowed('menu')) go('menu');
                  else if (allowed('customers')) go('customers');
                }}
              />
            </label>
            <span className={'a-status' + (data.ops.paused ? ' paused' : '')}>
              {data.ops.paused ? 'Ordering paused' : 'Taking orders'}
            </span>
            <div className="a-skins" role="group" aria-label="Console theme">
              {SKINS.map(([k, l]) => (
                <button
                  key={k}
                  className={'sk-' + k}
                  aria-pressed={skin === k}
                  title={l}
                  aria-label={l}
                  onClick={() => {
                    store.set('admin_skin', k);
                    setSkin(applySkin(k));
                  }}
                />
              ))}
            </div>
            <button className="a-icon" aria-label={`Live orders: ${active.length}`} onClick={() => go('orders')}>
              <Bell size={19} />
              {waiting > 0 && <span className="dot" />}
            </button>
            <a className="a-btn sm dark" href="./index.html?preview=1" target="_blank" rel="noopener">
              <BookOpenCheck size={14} /> Preview site
            </a>
          </header>
          <main className="a-content" id="main">
            {sampleOn && ['dashboard', 'reports', 'customers'].includes(page) && (
              <div className="a-sample-note" role="note">
                <span>
                  Analytics include 90 days of labelled sample history so the reports read meaningfully before real
                  trading data exists. Real orders from the site are always included.
                </span>
                <button className="a-btn xs" onClick={() => ctx.setSampleOn(false)}>
                  Show real data only
                </button>
              </div>
            )}
            <Page key={page} />
          </main>
        </div>
      </div>
      {printDoc && <PrintDoc doc={printDoc} onDone={() => setPrintDoc(null)} />}
      <div className="a-toasts" aria-live="polite">
        {toasts.map((t) => (
          <div className="a-toast" key={t.id}>
            {t.text}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

/* ------------------------------------------------------------------ KOT and invoice printing */
function PrintDoc({ doc, onDone }) {
  const { o, kind, menu, settings } = doc;
  useEffect(() => {
    const t = setTimeout(() => {
      window.print();
      onDone();
    }, 60);
    return () => clearTimeout(t);
  }, [onDone]);
  const byId = Object.fromEntries(menu.map((d) => [d.id, d]));
  const b = o.bill || {};
  const rupee = (n) => '₹' + Math.round(n || 0).toLocaleString('en-IN');
  return (
    <div className="a-print">
      <h1>{kind === 'kot' ? 'KITCHEN ORDER TICKET' : 'Imperial Biryani'}</h1>
      {kind !== 'kot' && (
        <p className="c">
          {settings.address}
          <br />
          Tax invoice · GSTIN to be added
        </p>
      )}
      <hr />
      <p>
        Order {o.id} · {new Date(o.at).toLocaleString('en-IN')}
        <br />
        {(o.mode || 'delivery').toUpperCase()} · {o.name}
        {kind !== 'kot' && o.phone ? ' · ' + o.phone : ''}
      </p>
      <hr />
      <table>
        <tbody>
          {o.items.map((c) => {
            const d = byId[c.id];
            return (
              <tr key={c.key || c.id}>
                <td>
                  {c.qty} × {d ? d.name : c.id}
                  {d && d.portions[c.portion] ? ` (${d.portions[c.portion][0]})` : ''}
                </td>
                {kind !== 'kot' && <td className="r">{rupee(c.unit * c.qty)}</td>}
              </tr>
            );
          })}
        </tbody>
      </table>
      {o.note && <p>Note: {o.note}</p>}
      {kind !== 'kot' && (
        <>
          <hr />
          <table>
            <tbody>
              <tr>
                <td>Subtotal</td>
                <td className="r">{rupee(b.sub)}</td>
              </tr>
              {!!b.disc && (
                <tr>
                  <td>Discount {o.coupon || ''}</td>
                  <td className="r">−{rupee(b.disc)}</td>
                </tr>
              )}
              <tr>
                <td>CGST {(settings.gstPct || 5) / 2}%</td>
                <td className="r">{rupee((b.gst || 0) / 2)}</td>
              </tr>
              <tr>
                <td>SGST {(settings.gstPct || 5) / 2}%</td>
                <td className="r">{rupee((b.gst || 0) / 2)}</td>
              </tr>
              {!!b.del && (
                <tr>
                  <td>Delivery</td>
                  <td className="r">{rupee(b.del)}</td>
                </tr>
              )}
              {!!b.pack && (
                <tr>
                  <td>Packaging</td>
                  <td className="r">{rupee(b.pack)}</td>
                </tr>
              )}
              <tr>
                <td>
                  <b>Total</b>
                </td>
                <td className="r">
                  <b>{rupee(o.total)}</b>
                </td>
              </tr>
            </tbody>
          </table>
          <p>Paid by {o.pm || 'n/a'}</p>
          <hr />
          <p className="c">Thank you. Food for the Soul.</p>
        </>
      )}
    </div>
  );
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Admin />
  </StrictMode>,
);
