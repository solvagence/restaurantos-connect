import { tx } from '../i18n/index.js';
import { createPortal } from 'react-dom';
import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Clock,
  Cookie,
  FileText,
  Globe,
  MapPin,
  Menu as MenuIcon,
  Pause,
  Phone,
  Play,
  Scale,
  ShieldCheck,
  ShoppingBag,
  User,
  X,
} from 'lucide-react';
import { ANNOUNCEMENTS, BRAND } from '../content/data.js';
import { LANGS } from '../content/i18n.js';
import { LEGAL, MERCHANT } from '../content/legal.js';
import { initials, LOGO_BADGE, LOGO_H, NAV, reduce, scrollTo, YEAR } from '../lib/utils.js';
export function Announce({ onClose, status }) {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(reduce());
  const [hover, setHover] = useState(false);
  useEffect(() => {
    if (paused || hover) return;
    const t = setInterval(() => setI((x) => (x + 1) % ANNOUNCEMENTS.length), 5000);
    return () => clearInterval(t);
  }, [paused, hover]);
  return (
    <div
      className="announce"
      role="region"
      aria-label={tx('Announcements')}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onFocus={() => setHover(true)}
      onBlur={() => setHover(false)}
    >
      <span className={'status ' + (status.open ? (status.closingSoon ? 'soon' : 'open') : 'closed')}>
        <i aria-hidden="true" />
        {tx(status.label)}
      </span>
      <div className="ann-msg">
        <button
          className="ann-nav"
          onClick={() => setI((i - 1 + ANNOUNCEMENTS.length) % ANNOUNCEMENTS.length)}
          aria-label={tx('Previous announcement')}
        >
          <ChevronLeft size={14} />
        </button>
        <p key={i}>{ANNOUNCEMENTS[i]}</p>
        <button
          className="ann-nav"
          onClick={() => setI((i + 1) % ANNOUNCEMENTS.length)}
          aria-label={tx('Next announcement')}
        >
          <ChevronRight size={14} />
        </button>
        <button
          className="ann-nav"
          onClick={() => setPaused(!paused)}
          aria-label={paused ? tx('Play announcements') : tx('Pause announcements')}
          aria-pressed={paused}
        >
          {paused ? <Play size={12} /> : <Pause size={12} />}
        </button>
      </div>
      <button className="ann-x" onClick={onClose} aria-label={tx('Dismiss announcements')}>
        <X size={14} />
      </button>
    </div>
  );
}
export function Header({
  t,
  lang,
  setLang,
  count,
  openCart,
  openTrack,
  openReserve,
  openAccount,
  user,
  announce,
  closeAnnounce,
  status,
}) {
  const [solid, setSolid] = useState(false);
  const [open, setOpen] = useState(false);
  const [lo, setLo] = useState(false);
  const [active, setActive] = useState('');
  const hdrRef = useRef(null);
  // expose the live header height so sticky bars sit flush beneath it (announcement bar can be dismissed)
  useEffect(() => {
    const el = hdrRef.current;
    if (!el || !('ResizeObserver' in window)) return undefined;
    const ro = new ResizeObserver(() => document.documentElement.style.setProperty('--hdr-h', `${el.offsetHeight}px`));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const f = () => setSolid(window.scrollY > 30);
    f();
    window.addEventListener('scroll', f, {
      passive: true,
    });
    const io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && setActive(e.target.id)), {
      rootMargin: '-45% 0px -50% 0px',
    });
    NAV.forEach(([id]) => {
      const el = document.getElementById(id);
      if (el) io.observe(el);
    });
    return () => {
      window.removeEventListener('scroll', f);
      io.disconnect();
    };
  }, []);
  useEffect(() => {
    if (!lo) return;
    const c = (e) => {
      if (!e.target.closest('.lang')) setLo(false);
    };
    document.addEventListener('pointerdown', c);
    return () => document.removeEventListener('pointerdown', c);
  }, [lo]);
  const go = (id) => {
    setOpen(false);
    scrollTo(id);
  };
  return (
    <header ref={hdrRef} className={'hdr' + (solid ? ' solid' : '') + (open ? ' menu-open' : '')}>
      {announce && <Announce onClose={closeAnnounce} status={status} />}
      <div className="hdr-in">
        <button
          className="logo"
          onClick={() =>
            window.scrollTo({
              top: 0,
              behavior: 'smooth',
            })
          }
          aria-label={tx('Imperial Biryani, back to top')}
        >
          <img src={LOGO_H} alt={tx('Imperial Biryani')} width="180" height="40" />
        </button>
        <nav className="nav" aria-label={tx('Primary')}>
          {NAV.map(([id, k]) => (
            <button key={id} className={active === id ? 'on' : ''} onClick={() => go(id)}>
              {t(k)}
            </button>
          ))}
          <button onClick={openTrack}>{t('nav_track')}</button>
        </nav>
        <div className="hdr-act">
          <div className="lang">
            <button className="icon-btn" onClick={() => setLo(!lo)} aria-expanded={lo} aria-haspopup="true">
              <Globe size={18} aria-hidden="true" />
              <span className="sr">{tx('Change language, current:')} </span>
              <span>{LANGS.find((l) => l.id === lang).short}</span>
            </button>
            {lo && (
              <div className="pop" role="menu">
                {LANGS.map((l) => (
                  <button
                    key={l.id}
                    role="menuitem"
                    className={l.id === lang ? 'on' : ''}
                    onClick={() => {
                      setLang(l.id);
                      setLo(false);
                    }}
                  >
                    {l.label}
                  </button>
                ))}
              </div>
            )}
          </div>
          {user ? (
            <button className="avatar" onClick={openAccount}>
              <span aria-hidden="true">{initials(user.name)}</span>
              <em className="hide-sm">{user.name.split(' ')[0]}</em>
              <i className="sr">{tx('My account, {0}', user.name)}</i>
            </button>
          ) : (
            <button className="btn line sm signin" onClick={openAccount} aria-label={tx('Sign in')}>
              <User size={15} />
              <span className="hide-xs">{tx('Sign in')}</span>
            </button>
          )}
          <button className="btn line sm hide-sm" onClick={openReserve}>
            {t('nav_reserve')}
          </button>
          <button className="cart-btn" onClick={openCart} aria-label={tx('Cart, {0} items', count)}>
            <ShoppingBag size={18} />
            {count > 0 && <b key={count}>{count}</b>}
          </button>
          <button className="icon-btn burger" onClick={() => setOpen(true)} aria-label={tx('Open menu')}>
            <MenuIcon size={22} />
          </button>
        </div>
      </div>
      {open &&
        createPortal(
          <div className="sheet-nav" onClick={() => setOpen(false)}>
            <div className="sheet-nav-in" onClick={(e) => e.stopPropagation()}>
              <div className="row between">
                <span className="eyebrow light">
                  {user ? tx('Welcome back, {0}', user.name.split(' ')[0]) : tx('Navigate')}
                </span>
                <button className="icon-btn" onClick={() => setOpen(false)} aria-label={tx('Close')}>
                  <X />
                </button>
              </div>
              {NAV.map(([id, k]) => (
                <button key={id} onClick={() => go(id)}>
                  {t(k)}
                  <ArrowRight size={16} />
                </button>
              ))}
              <button
                onClick={() => {
                  setOpen(false);
                  openTrack();
                }}
              >
                {t('nav_track')}
                <ArrowRight size={16} />
              </button>
              <button
                onClick={() => {
                  setOpen(false);
                  openAccount();
                }}
              >
                {user ? tx('My account') : tx('Sign in or register')}
                <ArrowRight size={16} />
              </button>
              <button
                onClick={() => {
                  setOpen(false);
                  openReserve();
                }}
              >
                {t('nav_reserve')}
                <ArrowRight size={16} />
              </button>
              <p className={'sheet-status ' + (status.open ? 'open' : 'closed')}>
                <i />
                {tx(status.label)}
              </p>
              <div className="sheet-langs">
                {LANGS.map((l) => (
                  <button key={l.id} className={l.id === lang ? 'on' : ''} onClick={() => setLang(l.id)}>
                    {l.label}
                  </button>
                ))}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </header>
  );
}
export function Footer({ openTrack, openOrders, openLegal }) {
  return (
    <footer className="ftr">
      <div className="ftr-in">
        <div className="ftr-brand">
          <img
            src={LOGO_BADGE}
            alt={tx('Imperial Biryani, Authentic Mughlai Cuisine, Food for the Soul')}
            width="128"
            height="128"
            loading="lazy"
          />
          <p>
            {tx(
              'Mughlai, Indian, Tandoor, Mandi, Chinese and Rolls, with a Banquet and a rooftop Cafe under one roof.',
            )}
          </p>
        </div>
        <div>
          <h2 className="f-h">{tx('Visit')}</h2>
          <p>
            <MapPin size={14} />
            {BRAND.address}
          </p>
          <p>
            <Clock size={14} />
            {BRAND.hours}
          </p>
          <p>
            <Phone size={14} />
            {BRAND.phone}
          </p>
        </div>
        <div>
          <h2 className="f-h">{tx('Order')}</h2>
          <button onClick={() => scrollTo('menu')}>{tx('Full menu')}</button>
          <button onClick={openTrack}>{tx('Track order')}</button>
          <button onClick={openOrders}>{tx('My account')}</button>
          <button onClick={() => scrollTo('offers')}>{tx('Offers')}</button>
          <button onClick={() => scrollTo('faq')}>{tx('FAQ')}</button>
        </div>
        <div>
          <h2 className="f-h">{tx('Policies')}</h2>
          {LEGAL.map((l) => (
            <button key={l.id} onClick={() => openLegal(l.id)}>
              {l.title}
            </button>
          ))}
        </div>
      </div>
      <div className="ftr-legal">
        <p>
          <Scale size={14} />
          <span>
            <b>{MERCHANT.legalName}</b> · {MERCHANT.address}
          </span>
        </p>
        <p>
          <FileText size={14} />
          <span>{tx('GSTIN {0} · FSSAI Lic. {1}', MERCHANT.gstin, MERCHANT.fssai)} </span>
        </p>
        <p>
          <ShieldCheck size={14} />
          <span>
            {tx('Grievance Officer: {0} · {1} ·', MERCHANT.grievance.name, MERCHANT.grievance.email)}{' '}
            <button className="link light" onClick={() => openLegal('grievance')}>
              {tx('Details')}{' '}
            </button>
          </span>
        </p>
      </div>
      <div className="ftr-base">
        <span>{tx('© {0} Imperial Biryani. All rights reserved. Prices in INR; GST shown at checkout.', YEAR)}</span>
        <span className="credit">
          {tx('Website & Imperial Assistant crafted by')} <b>{tx('Solvagence')}</b>
        </span>
      </div>
    </footer>
  );
}
export function Consent({ onAccept, openLegal }) {
  return (
    <div className="consent" role="region" aria-label={tx('Storage notice')}>
      <Cookie size={18} />
      <p>
        {tx('We use essential browser storage only, to keep your cart, language and sign-in. No advertising cookies.')}{' '}
        <button className="link" onClick={() => openLegal('cookies')}>
          {tx('Learn more')}{' '}
        </button>
      </p>
      <button className="btn emerald sm" onClick={onAccept}>
        {tx('Got it')}{' '}
      </button>
    </div>
  );
}
export function ToTop() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const f = () => setShow(window.scrollY > 1400);
    window.addEventListener('scroll', f, {
      passive: true,
    });
    return () => window.removeEventListener('scroll', f);
  }, []);
  return (
    <button
      className={'totop' + (show ? ' show' : '')}
      onClick={() =>
        window.scrollTo({
          top: 0,
          behavior: reduce() ? 'auto' : 'smooth',
        })
      }
      aria-label={tx('Back to top')}
      tabIndex={show ? 0 : -1}
    >
      <ArrowUp size={18} />
    </button>
  );
}
