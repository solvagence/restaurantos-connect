import { tx } from '../i18n/index.js';
import { soldLabel } from '../lib/utils.js';
import { useState } from 'react';
import { Clock, Minus, Plus, X } from 'lucide-react';
import { allergensOf } from '../assistant/engine.js';
import { DishImg, Overlay, Spice, VegMark } from '../components/ui.jsx';
import { ADDONS, inr, MENU } from '../content/data.js';
export function DishModal({ d, onClose, onAdd, onOpen, t }) {
  const [p, setP] = useState(d.portions.length > 1 ? 1 : 0);
  const [ad, setAd] = useState([]);
  const [qty, setQty] = useState(1);
  const addons = ADDONS.filter((a) => !d.veg || a.veg);
  const unit = d.portions[p][1] + ad.reduce((s, id) => s + (ADDONS.find((a) => a.id === id)?.price || 0), 0);
  const pairs = MENU.filter(
    (x) =>
      x.id !== d.id &&
      (d.cat === 'biryani'
        ? ['tandoor', 'sweet']
        : d.cat === 'curry' || d.cat === 'veg'
          ? ['bread']
          : ['biryani']
      ).includes(x.cat),
  ).slice(0, 3);
  return (
    <Overlay onClose={onClose} label={d.name}>
      <div className="dish">
        <button className="icon-btn close" onClick={onClose} aria-label={tx('Close')}>
          <X />
        </button>
        <div className="dish-img">
          <DishImg d={d} />
        </div>
        <div className="dish-body">
          <div className="m-top">
            <VegMark veg={d.veg} />
            <Spice n={d.spice} />
            <span className="m-time">
              <Clock size={12} />
              {d.time} {t('mins')}
            </span>
          </div>
          <h2>{d.name}</h2>
          <p className="muted">{d.desc}</p>
          <div className="facts">
            <span>
              <Clock size={13} /> {tx('{0} min', d.time)}{' '}
            </span>
            <span>{d.veg ? tx('Vegetarian') : tx('Non-vegetarian')}</span>
            <span>{[tx('No heat'), tx('Mild'), tx('Medium'), tx('Spicy')][d.spice]}</span>
            {allergensOf(d).length > 0 && (
              <span className="alg">
                {tx(
                  'Contains: {0}',
                  allergensOf(d)
                    .map((a) => tx(a))
                    .join(tx(', ')),
                )}
              </span>
            )}
          </div>
          {d.illustrated && <p className="ill-note">{tx('Image is an illustration; photo coming soon.')}</p>}
          <h4>{tx('Choose portion')}</h4>
          <div className="chips" role="radiogroup">
            {d.portions.map(([l, pr], i) => (
              <button
                key={l}
                role="radio"
                aria-checked={i === p}
                className={i === p ? 'on' : ''}
                onClick={() => setP(i)}
              >
                {tx(l)}
                <b>{inr(pr)}</b>
              </button>
            ))}
          </div>
          {!['sweet', 'bread'].includes(d.cat) && (
            <>
              <h4>{tx('Make it royal')}</h4>
              <div className="addons">
                {addons.map((a) => (
                  <label key={a.id} className={ad.includes(a.id) ? 'on' : ''}>
                    <input
                      type="checkbox"
                      checked={ad.includes(a.id)}
                      onChange={() => setAd(ad.includes(a.id) ? ad.filter((x) => x !== a.id) : [...ad, a.id])}
                    />
                    <VegMark veg={a.veg} />
                    {a.name}
                    <b>+{inr(a.price)}</b>
                  </label>
                ))}
              </div>
            </>
          )}
          {pairs.length > 0 && (
            <>
              <h4>{tx('Pairs well with')}</h4>
              <div className="pairs">
                {pairs.map((x) => (
                  <button key={x.id} onClick={() => onOpen(x)}>
                    <DishImg d={x} />
                    <span>
                      {x.name}
                      <small>{inr(x.portions[0][1])}</small>
                    </span>
                  </button>
                ))}
              </div>
            </>
          )}
          <div className="dish-foot">
            <div className="stepper lg">
              <button onClick={() => setQty(Math.max(1, qty - 1))} aria-label={tx('Decrease quantity')}>
                <Minus size={16} />
              </button>
              <b>{qty}</b>
              <button onClick={() => setQty(qty + 1)} aria-label={tx('Increase quantity')}>
                <Plus size={16} />
              </button>
            </div>
            <button
              className="btn emerald lg grow"
              disabled={d.soldOut}
              onClick={() => {
                onAdd(d, p, ad, qty);
                onClose();
              }}
            >
              {d.soldOut ? soldLabel(d) : `${t('add')} · ${inr(unit * qty)}`}
            </button>
          </div>
        </div>
      </div>
    </Overlay>
  );
}
