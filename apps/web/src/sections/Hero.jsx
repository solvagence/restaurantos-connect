import { tx } from '../i18n/index.js';
import { useEffect, useRef } from 'react';
import { ArrowRight, Bot, Calendar, ChefHat, Coffee, Navigation, RotateCcw, Tag, Users, Wallet } from 'lucide-react';
import { Arch } from '../components/ui.jsx';
import { MENU } from '../content/data.js';
import { initials, lineName, reduce, scrollTo, tierOf } from '../lib/utils.js';
export function Hero({ t, onOrder, onReserve, user, lastOrder, onRepeat }) {
  const stage = useRef(null);
  useEffect(() => {
    const el = stage.current;
    if (!el || reduce() || window.matchMedia('(hover: none)').matches) return;
    const f = (e) => {
      const x = e.clientX / window.innerWidth - 0.5,
        y = e.clientY / window.innerHeight - 0.5;
      el.style.setProperty('--mx', x.toFixed(3));
      el.style.setProperty('--my', y.toFixed(3));
    };
    window.addEventListener('pointermove', f);
    return () => window.removeEventListener('pointermove', f);
  }, []);
  return (
    <section className="hero" id="top">
      <div className="hero-bg" aria-hidden="true" />
      <div className="hero-in">
        <div className="hero-copy">
          {user ? (
            <div className="welcome">
              <span className="w-av">{initials(user.name)}</span>
              <div>
                <b>{tx('Welcome back, {0}', user.name.split(' ')[0])}</b>
                <small>{tx('{0} member · {1} Crown Points', tierOf(user.points)[0], user.points)} </small>
              </div>
            </div>
          ) : (
            <p className="eyebrow light">{t('hero_kicker')}</p>
          )}
          <h1>
            <span>{t('hero_title_1')}</span> <em>{t('hero_title_2')}</em> <span>{t('hero_title_3')}</span>
          </h1>
          <p className="lede">{t('hero_sub')}</p>
          <div className="cta-row">
            <button className="btn ivory lg" onClick={onOrder}>
              {t('order_now')}
              <ArrowRight size={18} />
            </button>
            {lastOrder ? (
              <button className="btn line lg" onClick={onRepeat}>
                <RotateCcw size={17} /> {tx('Repeat last order')}{' '}
              </button>
            ) : (
              <button className="btn line lg" onClick={onReserve}>
                <Calendar size={17} />
                {t('book_table')}
              </button>
            )}
          </div>
          {lastOrder && (
            <p className="last-hint">
              {tx('Last time: {0}', lastOrder.items.map((c) => `${c.qty}× ${lineName(c)}`).join(tx(', ')))}{' '}
            </p>
          )}
          <dl className="hero-facts">
            <div>
              <dt>{t('stat_1')}</dt>
              <dd>3</dd>
            </div>
            <div>
              <dt>{t('stat_2')}</dt>
              <dd>6</dd>
            </div>
            <div>
              <dt>{t('stat_3')}</dt>
              <dd>{MENU.length}+</dd>
            </div>
          </dl>
        </div>
        <div className="hero-stage" ref={stage} aria-hidden="true">
          <div className="halo" />
          <Arch className="a-main layer">
            <img src="./img/ib-mandi-chicken-mandi-platter.webp" alt="" fetchPriority="high" />
          </Arch>
          <div className="arch-line l1 layer" />
          <div className="arch-line l2 layer" />
          <Arch className="a-side s1 layer">
            <img src="./img/ib-biryani-imperial-special-kebab-biryani.webp" alt="" />
          </Arch>
          <Arch className="a-side s2 layer">
            <img src="./img/ib-tandoor-imperial-mixed-grill-platter.webp" alt="" />
          </Arch>
          <div className="note layer">
            <ChefHat size={16} />
            <div>
              <b>{tx('Royal Chicken Mandi')}</b>
              <small>{tx('Charcoal-smoked · serves 4')}</small>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
export function Highlights({ onApply, onTrack, onBanquet, onAssistant }) {
  const H = [
    [Tag, 'IMPERIAL10', tx('10% off above ₹399'), () => onApply('IMPERIAL10'), tx('Apply')],
    [Navigation, tx('Live tracking'), tx('Kitchen to doorstep'), onTrack, tx('Track')],
    [Wallet, tx('UPI · Cards · COD'), tx('Secure checkout'), () => scrollTo('faq'), tx('Details')],
    [Users, tx('Banquet open'), tx('Weddings & walimas'), onBanquet, tx('Enquire')],
    [Coffee, tx('Rooftop Cafe'), tx('Evenings, now serving'), () => scrollTo('floors'), tx('Explore')],
    [Bot, tx('Chat with us'), tx('Imperial Assistant: order, book, track'), onAssistant, tx('Chat')],
  ];
  return (
    <section className="highlights" aria-label={tx('Highlights')}>
      {H.map(([I, h, s, fn, cta], i) => (
        <button
          key={h}
          className="hl"
          onClick={fn}
          style={{
            '--i': i,
          }}
        >
          <span className="hl-ic">
            <I size={18} />
          </span>
          <span className="hl-tx">
            <b>{h}</b>
            <small>{s}</small>
          </span>
          <span className="hl-cta">
            {cta}
            <ArrowRight size={13} />
          </span>
        </button>
      ))}
    </section>
  );
}
