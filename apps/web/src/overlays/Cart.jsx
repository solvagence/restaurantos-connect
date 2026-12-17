import { tx } from '../i18n/index.js';
import { useState } from 'react';
import { ArrowRight, Award, Bike, Minus, Plus, ShoppingBag, Tag, Trash2, X } from 'lucide-react';
import { DishImg, Overlay, VegMark } from '../components/ui.jsx';
import { ADDONS, BRAND, COUPONS, LIMITS, LOYALTY, OPS, UPSELL, inr } from '../content/data.js';
import { byId, scrollTo } from '../lib/utils.js';
import { couponIssue } from '../lib/cms.js';
import { LIVE } from '../lib/live/client.js';
import { checkCoupon } from '../lib/live/site.js';
export function CartDrawer({ t, cart, totals, coupon, setCoupon, onQty, onClose, onCheckout, onAdd, toast, user }) {
  const [code, setCode] = useState(coupon || '');
  const apply = async (c0) => {
    const c = (c0 || code).trim().toUpperCase();
    let issue = null;
    if (LIVE) {
      try {
        const r = await checkCoupon(c, totals.sub);
        issue = r.ok ? null : r.issue === 'first' || r.issue === 'limit' ? r.issue : 'invalid';
      } catch {
        issue = 'invalid';
      }
    } else issue = couponIssue(c, user);
    if (issue === 'invalid') return toast(tx('That code isn’t valid'));
    if (issue === 'first') return toast(tx('{0} is for first orders only', c));
    if (issue === 'limit') return toast(tx('{0} has reached its limit', c));
    setCoupon(c);
    setCode(c);
    toast(
      totals.sub >= COUPONS[c].min
        ? tx('{0} applied', c)
        : tx('{0} saved. Add {1} more to unlock it', c, inr(COUPONS[c].min - totals.sub)),
    );
  };
  const net = totals.sub - totals.disc;
  const left = BRAND.freeDeliveryAbove - net;
  const ups = UPSELL.filter((id) => !cart.some((c) => c.id === id)).slice(0, 3);
  const cp = coupon && COUPONS[coupon];
  return (
    <Overlay onClose={onClose} kind="drawer" label={t('cart')}>
      <div className="drawer-head">
        <h2>{t('cart')}</h2>
        <button className="icon-btn" onClick={onClose} aria-label={tx('Close cart')}>
          <X />
        </button>
      </div>
      {!cart.length ? (
        <div className="cart-empty">
          <span className="ce-ic">
            <ShoppingBag size={30} />
          </span>
          <p>{t('cart_empty')}</p>
          <button
            className="btn emerald"
            onClick={() => {
              onClose();
              scrollTo('menu');
            }}
          >
            {t('explore_menu')}
          </button>
        </div>
      ) : (
        <>
          <div className={'deliv-bar' + (left <= 0 ? ' ok' : '')}>
            <Bike size={16} />
            {left > 0
              ? t('free_delivery_hint', {
                  x: inr(left),
                })
              : t('free_delivery_ok')}
            <i
              style={{
                width: `${Math.min(100, (net / BRAND.freeDeliveryAbove) * 100)}%`,
              }}
            />
          </div>
          <div className="cart-items">
            {cart.map((c) => {
              const d = byId[c.id];
              return (
                <div className="ci" key={c.key}>
                  <DishImg d={d} className="ci-img" />
                  <div className="ci-mid">
                    <div className="row gap6">
                      <VegMark veg={d.veg} />
                      <b>{d.name}</b>
                    </div>
                    <small>
                      {tx(d.portions[c.portion]?.[0] || '')}
                      {c.addons.length
                        ? ' · ' + c.addons.map((a) => ADDONS.find((x) => x.id === a)?.name || '').join(tx(', '))
                        : ''}
                    </small>
                    <span>{inr(c.unit * c.qty)}</span>
                  </div>
                  <div className="stepper">
                    <button
                      onClick={() => onQty(c.key, -1)}
                      aria-label={c.qty === 1 ? tx('Remove {0}', d.name) : tx('Decrease')}
                    >
                      {c.qty === 1 ? <Trash2 size={13} /> : <Minus size={14} />}
                    </button>
                    <b>{c.qty}</b>
                    <button onClick={() => onQty(c.key, 1)} aria-label={tx('Increase')}>
                      <Plus size={14} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          {ups.length > 0 && (
            <div className="upsell">
              <h4>{tx('Complete your feast')}</h4>
              <div className="ups">
                {ups.map((id) => {
                  const d = byId[id];
                  return (
                    <button key={id} onClick={() => onAdd(d)}>
                      <DishImg d={d} />
                      <span>
                        {d.name}
                        <small>+ {inr(d.portions[0][1])}</small>
                      </span>
                      <Plus size={15} />
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          <div className="coupon">
            <Tag size={16} />
            <input
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder={t('coupon')}
              aria-label={t('coupon')}
              onKeyDown={(e) => e.key === 'Enter' && apply()}
            />
            {coupon ? (
              <button
                onClick={() => {
                  setCoupon(null);
                  setCode('');
                }}
              >
                {tx('Remove')}{' '}
              </button>
            ) : (
              <button onClick={() => apply()}>{t('apply')}</button>
            )}
          </div>
          {!coupon && (
            <div className="code-chips">
              {Object.keys(COUPONS).map((c) => (
                <button key={c} onClick={() => apply(c)}>
                  {c}
                </button>
              ))}
            </div>
          )}
          {cp && totals.disc === 0 && (
            <p className="hint">{tx('Add {0} more to unlock {1}.', inr(cp.min - totals.sub), coupon)} </p>
          )}
          <div className="bill">
            <p>
              <span>{t('subtotal')}</span>
              <span>{inr(totals.sub)}</span>
            </p>
            {totals.disc > 0 && (
              <p className="ok">
                <span>
                  {t('discount')} ({coupon})
                </span>
                <span>−{inr(totals.disc)}</span>
              </p>
            )}
            <p>
              <span>{t('delivery')}</span>
              <span>{totals.del ? inr(totals.del) : tx('Free')}</span>
            </p>
            <p>
              <span>{t('packaging')}</span>
              <span>{inr(totals.pack)}</span>
            </p>
            <p>
              <span>{t('gst')}</span>
              <span>{inr(totals.gst)}</span>
            </p>
            <p className="tot">
              <span>{t('total')}</span>
              <span>{inr(totals.total)}</span>
            </p>
          </div>
          {user && (
            <p className="earn-note">
              <Award size={14} />{' '}
              {tx(
                '{0}, this order earns about {1} Crown Points. You have {2} to redeem.',
                user.name.split(' ')[0],
                Math.floor((totals.total * LOYALTY.earnPct) / 100),
                user.points,
              )}
            </p>
          )}
          {totals.sub < LIMITS.minOrder && (
            <p className="hint">
              {tx('Minimum order is {0}. Add {1} more.', inr(LIMITS.minOrder), inr(LIMITS.minOrder - totals.sub))}{' '}
            </p>
          )}
          {OPS.paused && <p className="pause-note">{tx('Online ordering is paused right now')}</p>}
          <button
            className="btn emerald lg block sticky-cta"
            disabled={totals.sub < LIMITS.minOrder || OPS.paused}
            onClick={onCheckout}
          >
            {t('checkout')} · {inr(totals.total)}
            <ArrowRight size={18} />
          </button>
        </>
      )}
    </Overlay>
  );
}
