import { tx } from '../i18n/index.js';
import { soldLabel } from '../lib/utils.js';
import { useRef } from 'react';
import { ChevronLeft, ChevronRight, Minus, Plus, ShoppingBag } from 'lucide-react';
import { Arch, DishImg } from '../components/ui.jsx';
import { inr, MENU } from '../content/data.js';
import { useTilt } from '../lib/hooks.js';
export function SigCard({ d, onOpen, onAdd, onDec, qty, t, idx }) {
  const ref = useTilt();
  return (
    <article className={'sig-card' + (qty > 0 ? ' in-cart' : '') + (d.soldOut ? ' sold' : '')} ref={ref}>
      <span className="sig-no">{String(idx + 1).padStart(2, '0')}</span>
      {qty > 0 && (
        <span className="sig-incart" key={qty}>
          <ShoppingBag size={13} aria-hidden="true" /> {tx('{0} in cart', qty)}{' '}
        </span>
      )}
      <Arch className="sig-img">
        <DishImg d={d} />
      </Arch>
      <div className="sig-body">
        <p className="eyebrow light">{tx(d.tags[0])}</p>
        <h3>{d.name}</h3>
        <p className="sig-desc">{d.desc}</p>
        <div className="sig-foot">
          <span className="price-light">
            {inr(d.portions[0][1])}
            {d.portions.length > 1 && <small>{tx('onwards')}</small>}
          </span>
          <div className="row gap8">
            <button className="btn line sm" onClick={() => onOpen(d)}>
              {t('customise')}
            </button>
            {d.soldOut ? (
              <span className="sold-pill">{soldLabel(d)}</span>
            ) : qty > 0 ? (
              <div className="stepper ivory" role="group" aria-label={tx('{0} quantity', d.name)}>
                <button onClick={() => onDec(d)} aria-label={tx('Remove one {0}', d.name)}>
                  <Minus size={14} />
                </button>
                <b aria-live="polite">{qty}</b>
                <button onClick={() => onAdd(d)} aria-label={tx('Add one more {0}', d.name)}>
                  <Plus size={14} />
                </button>
              </div>
            ) : (
              <button className="btn ivory sm" onClick={() => onAdd(d)} aria-label={tx('Add {0}', d.name)}>
                <Plus size={14} />
                {t('add')}
              </button>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}
export function Signatures({ t, cart, onOpen, onAdd, onDec }) {
  const qtyOf = (id) => cart.filter((c) => c.id === id).reduce((a, c) => a + c.qty, 0);
  const list = MENU.filter((d) => d.tags.includes('Signature') || d.tags.includes('Chef’s Pick'));
  const sc = useRef(null);
  const step = (dir) => {
    const el = sc.current;
    el.scrollBy({
      left: dir * el.clientWidth * 0.8 * (document.dir === 'rtl' ? -1 : 1),
      behavior: 'smooth',
    });
  };
  return (
    <section className="band emerald" id="signatures">
      <div className="sec">
        <div className="sec-head">
          <div>
            <p className="eyebrow light">{t('sig_kicker')}</p>
            <h2>{t('sig_title')}</h2>
            <p className="sub light">
              {tx('The dishes our kitchen is proudest of, chosen for the table you want to impress.')}{' '}
            </p>
          </div>
          <div className="row gap8 hide-sm">
            <button className="round" onClick={() => step(-1)} aria-label={tx('Previous')}>
              <ChevronLeft />
            </button>
            <button className="round" onClick={() => step(1)} aria-label={tx('Next')}>
              <ChevronRight />
            </button>
          </div>
        </div>
        <section
          className="sig-track"
          ref={sc}
          tabIndex={0}
          aria-label={tx('Signature dishes, use arrow keys to scroll')}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight') step(1);
            if (e.key === 'ArrowLeft') step(-1);
          }}
        >
          {list.map((d, i) => (
            <SigCard key={d.id} idx={i} d={d} qty={qtyOf(d.id)} onOpen={onOpen} onAdd={onAdd} onDec={onDec} t={t} />
          ))}
        </section>
      </div>
    </section>
  );
}
