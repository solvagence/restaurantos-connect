import { tx } from '../i18n/index.js';
import { CircleCheck, Copy, Sparkles } from 'lucide-react';
import { Arch } from '../components/ui.jsx';
import { OFFERS } from '../content/data.js';
export function Offers({ t, onApply, toast }) {
  const copy = async (c) => {
    try {
      await navigator.clipboard.writeText(c);
      toast(tx('{0} copied', c));
    } catch {
      toast(tx('Code: {0}', c));
    }
  };
  return (
    <section className="band ink" id="offers">
      <div className="sec">
        <div className="sec-head">
          <div>
            <p className="eyebrow light">{t('offers_kicker')}</p>
            <h2>{t('offers_title')}</h2>
            <p className="sub light">
              {tx(
                'Copy a code or apply it straight to your cart. Offers apply automatically once your order qualifies.',
              )}{' '}
            </p>
          </div>
        </div>
        <div className="tickets">
          {OFFERS.map((o) => (
            <div className="ticket" key={o.code}>
              <div className="t-main">
                <small>{tx('Royal offer')}</small>
                <h3>{o.title}</h3>
                <p>{o.sub}</p>
              </div>
              <div className="t-stub">
                <span className="t-code">{o.code}</span>
                <div className="row gap6">
                  <button className="mini" onClick={() => copy(o.code)} aria-label={tx('Copy {0}', o.code)}>
                    <Copy size={13} />
                  </button>
                  <button className="mini solid" onClick={() => onApply(o.code)}>
                    {tx('Apply')}{' '}
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
        <div className="feast">
          <Arch className="feast-img">
            <img
              src="./img/ib-mandi-chicken-mandi-platter.webp"
              alt={tx('Royal Chicken Mandi Platter')}
              loading="lazy"
            />
          </Arch>
          <div className="feast-copy">
            <p className="eyebrow light">{tx('Family feast')}</p>
            <h3>{tx('The Royal Mandi Table')}</h3>
            <p>
              {tx(
                'A whole charcoal-smoked chicken on saffron mandi rice, built for four. Add the Mixed Grill Platter and save ₹150 with FEAST150.',
              )}{' '}
            </p>
            <ul className="ticks">
              <li>
                <CircleCheck size={15} /> {tx('Serves 4 generously')}{' '}
              </li>
              <li>
                <CircleCheck size={15} /> {tx('Red and green house chutneys')}{' '}
              </li>
              <li>
                <CircleCheck size={15} /> {tx('Ready in about 35 minutes')}{' '}
              </li>
            </ul>
            <button className="btn ivory" onClick={() => onApply('FEAST150', 'mandi-chicken')}>
              <Sparkles size={16} /> {tx('Build my feast')}{' '}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
