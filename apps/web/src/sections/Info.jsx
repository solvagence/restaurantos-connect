import { SLOT, tx, txParts } from '../i18n/index.js';
import { useState } from 'react';
import { ArrowRight, Award, BadgeCheck, ChefHat, ChevronDown, ShieldCheck, Sparkles, Truck } from 'lucide-react';
import { Ornament } from '../components/ui.jsx';
import { FAQ, inr } from '../content/data.js';
import { tierOf } from '../lib/utils.js';
export function Promises() {
  const P = [
    [
      ChefHat,
      tx('Cooked to order'),
      tx('Biryani is sealed and slow-cooked on dum; kebabs go into the tandoor only when you order.'),
    ],
    [
      Truck,
      tx('Hot to your door'),
      tx('Sealed, insulated packaging and live tracking from our kitchen to your doorstep.'),
    ],
    [
      ShieldCheck,
      tx('Secure payments'),
      tx('UPI, cards and net banking through a PCI-DSS compliant gateway, or pay cash.'),
    ],
    [
      BadgeCheck,
      tx('Recognised, always'),
      tx('Sign in once. We remember your address, favourites and points across orders and bookings.'),
    ],
  ];
  return (
    <section className="band paper">
      <div className="sec promise">
        {P.map(([I, h, p]) => (
          <div key={h}>
            <span className="p-ic">
              <I size={22} />
            </span>
            <h3>{h}</h3>
            <p>{p}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
export function Faq() {
  const [o, setO] = useState(0);
  return (
    <section className="band paper" id="faq">
      <div className="sec faq">
        <div>
          <p className="eyebrow">{tx('Good to know')}</p>
          <h2>
            {tx('Questions,')} <em>{tx('answered')}</em>
          </h2>
          <Ornament />
          <p className="sub">{tx('Can’t find what you need? The Imperial Assistant replies instantly, any time.')}</p>
        </div>
        <div className="faq-list">
          {FAQ.map(([q, a], i) => (
            <div key={q} className={'qa' + (o === i ? ' on' : '')}>
              <button onClick={() => setO(o === i ? -1 : i)} aria-expanded={o === i}>
                {q}
                <ChevronDown size={18} />
              </button>
              <div className="qa-a" hidden={o !== i}>
                <p>{a}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
export function Loyalty({ t, user, onSignIn }) {
  if (user) {
    const [tier, next] = tierOf(user.points);
    const memberParts = txParts('{0}, you’re a {1} member.', user.name.split(' ')[0], SLOT);
    return (
      <section className="band paper">
        <div className="sec">
          <div className="loyalty member">
            <div className="loy-copy">
              <p className="eyebrow light">{tx('Imperial Crown Club')}</p>
              <h2>
                {memberParts[0]}
                <em>{tier}</em>
                {memberParts[1]}
              </h2>
              <p>{tx('Earn 5% back on every order and redeem up to 20% of any bill at checkout.')}</p>
            </div>
            <div className="loy-card">
              <small>{tx('Crown Points')}</small>
              <b>{user.points}</b>
              <span>{tx('worth {0}', inr(user.points))}</span>
              {next && (
                <>
                  <div className="loy-bar">
                    <i
                      style={{
                        width: `${Math.min(100, (user.points / next) * 100)}%`,
                      }}
                    />
                  </div>
                  <em>{tx('{0} points to {1}', next - user.points, next === 500 ? tx('Gold') : tx('Imperial'))}</em>
                </>
              )}
            </div>
          </div>
        </div>
      </section>
    );
  }
  return (
    <section className="band paper">
      <div className="sec">
        <div className="loyalty">
          <div className="loy-copy">
            <p className="eyebrow light">{tx('Membership')}</p>
            <h2>{t('loyalty_title')}</h2>
            <p>{tx('{0} Members are recognised automatically at checkout and when booking.', t('loyalty_sub'))}</p>
          </div>
          <div className="loy-perks">
            <span>
              <Award size={16} /> {tx('5% back as points')}{' '}
            </span>
            <span>
              <GiftIcon /> {tx('Birthday treat')}{' '}
            </span>
            <span>
              <BadgeCheck size={16} /> {tx('Faster checkout')}{' '}
            </span>
            <button className="btn ivory" onClick={onSignIn}>
              {t('join')}
              <ArrowRight size={16} />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
export function GiftIcon() {
  return <Sparkles size={16} />;
}
