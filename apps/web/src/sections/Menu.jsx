import { mark, tx, txn } from '../i18n/index.js';
import { soldLabel } from '../lib/utils.js';
import { useMemo, useState } from 'react';
import { ChevronDown, Clock, Heart, Leaf, Minus, Plus, Search, X } from 'lucide-react';
import { DishImg, Ornament, Spice, VegMark } from '../components/ui.jsx';
import { CATEGORIES, inr, MENU } from '../content/data.js';
export function MenuCard({ d, qty, fav, onFav, onOpen, onAdd, onDec, t }) {
  return (
    <article className={'m-card' + (d.soldOut ? ' sold' : '')}>
      <div className="m-img">
        <button onClick={() => onOpen(d)}>
          <DishImg d={d} />
        </button>
        {d.tags[0] && <em className="m-tag">{tx(d.tags[0])}</em>}
        {d.illustrated && (
          <em className="ill" title={tx('Illustration. Photo coming soon.')}>
            {tx('Illustration')}{' '}
          </em>
        )}
        <button
          className={'fav' + (fav ? ' on' : '')}
          onClick={() => onFav(d.id)}
          aria-pressed={fav}
          aria-label={fav ? tx('Remove from favourites') : tx('Save to favourites')}
        >
          <Heart size={16} />
        </button>
      </div>
      <div className="m-body">
        <div className="m-top">
          <VegMark veg={d.veg} />
          <Spice n={d.spice} />
          <span className="m-time">
            <Clock size={12} />
            {d.time} {t('mins')}
          </span>
        </div>
        <h3>
          <button onClick={() => onOpen(d)}>{d.name}</button>
        </h3>
        <p>{d.desc}</p>
        <div className="m-foot">
          <div className="m-price">
            <strong>{inr(d.portions[0][1])}</strong>
            {d.portions.length > 1 && <small>{tx('{0} · {1} sizes', tx(d.portions[0][0]), d.portions.length)} </small>}
            {!d.soldOut && d.left !== null && d.left !== undefined && d.left <= 5 && (
              <small className="left-t">{tx('Only {0} left today', d.left)}</small>
            )}
          </div>
          {d.soldOut ? (
            <span className="sold-pill">{soldLabel(d)}</span>
          ) : qty > 0 ? (
            <div className="stepper">
              <button onClick={() => onDec(d)} aria-label={tx('Remove one {0}', d.name)}>
                <Minus size={14} />
              </button>
              <b aria-live="polite">{qty}</b>
              <button onClick={() => onAdd(d)} aria-label={tx('Add one {0}', d.name)}>
                <Plus size={14} />
              </button>
            </div>
          ) : (
            <button
              className="btn emerald sm"
              aria-label={d.portions.length > 1 ? tx('Add {0}, choose portion', d.name) : tx('Add {0}', d.name)}
              onClick={() => (d.portions.length > 1 ? onOpen(d) : onAdd(d))}
            >
              <Plus size={14} />
              {t('add')}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

// Quick filters: label + predicate
const QF = {
  mild: [mark('Mild'), (d) => d.spice <= 1],
  spicy: [mark('Spicy'), (d) => d.spice >= 3],
  under: [mark('Under ₹250'), (d) => d.portions[0][1] < 250],
  share: [
    mark('For sharing'),
    (d) => d.tags.includes('Sharing') || d.portions.some(([l]) => /family|serves|platter/i.test(l)),
  ],
  chef: [mark('Chef’s picks'), (d) => d.tags.some((x) => /Signature|Chef/.test(x))],
  quick: [mark('Ready in 15 min'), (d) => d.time <= 15],
};
export function MenuSection({ t, cart, favs, onFav, onOpen, onAdd, onDec, rev = 0 }) {
  const [cat, setCat] = useState('all');
  const [q, setQ] = useState('');
  const [veg, setVeg] = useState(false);
  const [sort, setSort] = useState('pop');
  const [qf, setQf] = useState([]);
  const qtyOf = (id) => cart.filter((c) => c.id === id).reduce((a, c) => a + c.qty, 0);
  const cats = [
    ...CATEGORIES,
    {
      id: 'fav',
      label: mark('Favourites'),
    },
  ];
  const list = useMemo(() => {
    const ql = q.toLowerCase();
    let l = MENU.filter(
      (d) =>
        (cat === 'all' || (cat === 'fav' ? favs.includes(d.id) : d.cat === cat)) &&
        (!veg || d.veg) &&
        (!q || (d.name + ' ' + d.desc + ' ' + d.cat).toLowerCase().includes(ql)),
    );
    qf.forEach((k) => {
      l = l.filter(QF[k][1]);
    });
    if (sort === 'low') l = [...l].sort((a, b) => a.portions[0][1] - b.portions[0][1]);
    if (sort === 'high') l = [...l].sort((a, b) => b.portions[0][1] - a.portions[0][1]);
    if (sort === 'fast') l = [...l].sort((a, b) => a.time - b.time);
    if (sort === 'pop') l = [...l].sort((a, b) => b.tags.length - a.tags.length);
    return l;
    // rev: a newly published menu replaces the dish list
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cat, q, veg, sort, favs, qf, rev]);
  return (
    <section className="band ivory" id="menu">
      <div className="sec">
        <div className="sec-head center">
          <div>
            <p className="eyebrow">{t('menu_kicker')}</p>
            <h2>{t('menu_title')}</h2>
            <Ornament />
            <p className="sub">
              {tx(
                'Dum biryani and charcoal mandi, clay-oven kebabs, slow Mughlai curries and fresh tandoor breads. Every dish is cooked to order.',
              )}{' '}
            </p>
          </div>
        </div>
        <div className="menu-tools">
          <label className="search">
            <Search size={17} />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t('search')}
              aria-label={tx('Search the menu')}
            />
            {q && (
              <button onClick={() => setQ('')} aria-label={tx('Clear search')}>
                <X size={15} />
              </button>
            )}
          </label>
          <label className={'toggle' + (veg ? ' on' : '')}>
            <input type="checkbox" checked={veg} onChange={(e) => setVeg(e.target.checked)} />
            <span className="sw" />
            <Leaf size={14} />
            {t('veg_only')}
          </label>
          <label className="sort">
            <span className="sr">{tx('Sort')}</span>
            <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label={tx('Sort dishes')}>
              <option value="pop">{tx('Most popular')}</option>
              <option value="low">{tx('Price: low to high')}</option>
              <option value="high">{tx('Price: high to low')}</option>
              <option value="fast">{tx('Fastest to prepare')}</option>
            </select>
            <ChevronDown size={14} />
          </label>
        </div>
        <div className="qf" role="group" aria-label={tx('Quick filters')}>
          {Object.entries(QF).map(([k, [l]]) => (
            <button
              key={k}
              aria-pressed={qf.includes(k)}
              className={qf.includes(k) ? 'on' : ''}
              onClick={() => setQf(qf.includes(k) ? qf.filter((x) => x !== k) : [...qf, k])}
            >
              {tx(l)}
            </button>
          ))}
          {qf.length > 0 && (
            <button className="clear" onClick={() => setQf([])}>
              {tx('Clear')}{' '}
            </button>
          )}
        </div>
        <div className="cats" role="group" aria-label={tx('Menu categories')}>
          {cats.map((c) => {
            const n =
              c.id === 'all' ? MENU.length : c.id === 'fav' ? favs.length : MENU.filter((d) => d.cat === c.id).length;
            return (
              <button
                key={c.id}
                aria-pressed={cat === c.id}
                className={cat === c.id ? 'on' : ''}
                onClick={() => setCat(c.id)}
              >
                {c.id === 'fav' && <Heart size={13} />}
                {tx(c.label)}
                <span>{n}</span>
              </button>
            );
          })}
        </div>
        <p className="result-count" aria-live="polite">
          {txn(list.length, '{0} dish', '{0} dishes')}
        </p>
        <div className="m-grid">
          {list.map((d) => (
            <MenuCard
              key={d.id}
              d={d}
              qty={qtyOf(d.id)}
              fav={favs.includes(d.id)}
              onFav={onFav}
              onOpen={onOpen}
              onAdd={onAdd}
              onDec={onDec}
              t={t}
            />
          ))}
          {!list.length && (
            <div className="empty">
              <p>
                {cat === 'fav'
                  ? tx('Tap the heart on any dish to save it here.')
                  : tx('No dishes match. Try “biryani”, or turn off Veg only.')}
              </p>
            </div>
          )}
        </div>
        <p className="fine center">{tx('Indicative preview prices. GST (5%) and packaging are added at checkout.')}</p>
      </div>
    </section>
  );
}
