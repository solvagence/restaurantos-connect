import { tx, txPay, txTime } from '../i18n/index.js';
import { useMemo, useState } from 'react';
import {
  Award,
  Ban,
  Bell,
  Bike,
  BellOff,
  Bot,
  ChefHat,
  ChevronDown,
  CircleCheck,
  Clock,
  Copy,
  KeyRound,
  MapPin,
  Navigation,
  Phone,
  Receipt,
  RotateCcw,
  Store,
  Utensils,
  X,
} from 'lucide-react';
import { Overlay, RateBox } from '../components/ui.jsx';
import { BRAND, inr, ORDER_FLOWS } from '../content/data.js';
import { useNow } from '../lib/hooks.js';
import { STAGE_MS, etaMins, handoverCode, lineName, linePortion, stageLabel, stageOf } from '../lib/utils.js';

// Route drawn on the mini map: M30 110 C110 20,170 130,240 60 S340 40,370 30
const ROUTE = 'M30 110 C 110 20, 170 130, 240 60 S 340 40, 370 30';
const SEGS = [
  [
    [30, 110],
    [110, 20],
    [170, 130],
    [240, 60],
  ],
  [
    [240, 60],
    [310, -10],
    [340, 40],
    [370, 30],
  ],
];
const bez = (p, t) => {
  const u = 1 - t;
  return [0, 1].map(
    (k) => u * u * u * p[0][k] + 3 * u * u * t * p[1][k] + 3 * u * t * t * p[2][k] + t * t * t * p[3][k],
  );
};
/** Rider position along the route for progress 0..1 (pure, no DOM measurement). */
const riderAt = (t) => {
  const seg = t < 0.5 ? 0 : 1;
  return bez(SEGS[seg], seg ? (t - 0.5) * 2 : t * 2);
};
/** Real-world time a future stage is expected, scaling demo progress to 8 real minutes per stage. */
const expectAt = (o, i, now) =>
  o.manual
    ? now + Math.max(0, i - (o.stage || 0)) * 8 * 60000
    : now + Math.max(0, (o.at + i * STAGE_MS - now) / STAGE_MS) * 8 * 60000;
// when the kitchen moves an order in the admin console, each stage keeps its real time
const stageAt = (o, i) => (o.times && o.times[i]) || o.at + i * STAGE_MS;
const clock = (ms) => txTime(ms);
const MODE_ICON = {
  delivery: Bike,
  takeaway: Store,
  dinein: Utensils,
};
export function Track({
  orders,
  initialId,
  onClose,
  fresh,
  onHelp,
  toast,
  earned,
  isNew,
  onCancel,
  onRate,
  onInvoice,
  onReorder,
  onToggleUpdates,
}) {
  const active = useMemo(() => orders.filter((o) => !o.cancelled), [orders]);
  const [id, setId] = useState(initialId || active[0]?.id || orders[0]?.id || '');
  const [q, setQ] = useState(initialId || active[0]?.id || orders[0]?.id || '');
  const [details, setDetails] = useState(false);
  const now = useNow();
  const o = orders.find((x) => x.id === id);
  const stage = o && !o.cancelled ? stageOf(o, now) : -1;
  const flow = ORDER_FLOWS[o?.mode] || ORDER_FLOWS.delivery;
  const eta = o ? etaMins(o, now) : 0;
  const prog = o ? (o.manual ? Math.min(4, o.stage || 0) / 4 : Math.min(1, (now - o.at) / (4 * STAGE_MS))) : 0;
  const riderT = Math.max(0, Math.min(1, (prog - 0.5) / 0.5));
  const [rx, ry] = riderAt(riderT);
  const ModeIcon = MODE_ICON[o?.mode] || Bike;
  const share = async () => {
    if (!o.trackToken) {
      toast(tx('This tracking link is only available on the device that placed the order'));
      return;
    }
    const link = `${location.origin}${location.pathname}#track-${o.id.toLowerCase()}?t=${encodeURIComponent(o.trackToken)}`;
    try {
      await navigator.clipboard.writeText(link);
      toast(tx('Tracking link copied'));
    } catch {
      toast(tx('Tracking link: {0}', link));
    }
  };
  const recent = orders.filter((x) => x.id !== id).slice(0, 3);
  return (
    <Overlay onClose={onClose} label={tx('Track order')}>
      <div className="track">
        <button className="icon-btn close" onClick={onClose} aria-label={tx('Close')}>
          <X />
        </button>
        {fresh && o ? (
          <div className="success">
            <span className="ok-ring">
              <CircleCheck size={34} />
            </span>
            <h2>{tx('Order confirmed')}</h2>
            <p>{tx('Thank you, {0}. Your feast is being prepared.', o.name.split(' ')[0])}</p>
            {earned > 0 && (
              <p className="earned">
                <Award size={14} />
                {isNew ? tx('Crown Club account created for +91 {0}. ', o.phone) : ''}
                {tx('+{0} Crown Points earned', earned)} {o.wa ? tx(' · updates on WhatsApp') : ''}
              </p>
            )}
          </div>
        ) : (
          <h2>{tx('Track your order')}</h2>
        )}

        <form
          className="track-q"
          onSubmit={(e) => {
            e.preventDefault();
            setId(
              q
                .trim()
                .toUpperCase()
                .replace(/^IB(\d)/, 'IB-$1'),
            );
          }}
        >
          <label className="sr" htmlFor="trk-id">
            {tx('Order ID')}{' '}
          </label>
          <input
            id="trk-id"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={tx('Order ID, e.g. IB-48217')}
            autoComplete="off"
          />
          <button className="btn emerald">{tx('Track')}</button>
        </form>
        {recent.length > 0 && (
          <div className="trk-recent" aria-label={tx('Your other orders')}>
            {recent.map((x) => (
              <button
                key={x.id}
                onClick={() => {
                  setId(x.id);
                  setQ(x.id);
                }}
              >
                {x.id}
                <small>{stageLabel(x, stageOf(x, now))}</small>
              </button>
            ))}
          </div>
        )}

        {!o && (
          <p className="muted center">
            {id
              ? tx('No order found for {0}. Check the ID in your confirmation SMS.', id)
              : tx('Enter your order ID to see live status.')}
          </p>
        )}

        {o?.cancelled && (
          <div className="cancelled">
            <Ban size={22} />
            <div>
              <b>{tx('Order {0} was cancelled', o.id)}</b>
              <p>
                {/COD|Cash/.test(o.pm)
                  ? tx('Nothing was charged.')
                  : tx(
                      'A refund of {0} to {1} has been initiated and usually arrives in 5 to 7 working days.',
                      inr(o.total),
                      txPay(o.pm),
                    )}
              </p>
              <div className="row gap8 wrap">
                <button className="btn outline sm" onClick={() => onReorder(o)}>
                  <RotateCcw size={13} /> {tx('Order again')}{' '}
                </button>
                <button className="btn outline sm" onClick={() => onHelp(o)}>
                  <Bot size={13} /> {tx('Get help')}{' '}
                </button>
              </div>
            </div>
          </div>
        )}

        {o && !o.cancelled && (
          <>
            <div className="trk-hero">
              <div
                className="trk-ring"
                style={{
                  '--p': prog,
                }}
                role="img"
                aria-label={tx('{0}% complete', Math.round(prog * 100))}
              >
                <ModeIcon size={22} />
              </div>
              <div className="trk-main">
                <small>
                  {o.id} ·{' '}
                  {o.mode === 'delivery' ? tx('Delivery') : o.mode === 'takeaway' ? tx('Takeaway') : tx('Dine-in')}
                  {o.slot && o.slot !== 'ASAP' ? tx(' · scheduled {0}', tx(o.slot)) : ''}
                </small>
                <b>{stage < 4 ? flow[stage] : flow[4]}</b>
                <span>
                  {stage === 4
                    ? tx('Completed at {0}', clock(stageAt(o, 4)))
                    : o.mode !== 'delivery' && stage === 3
                      ? tx('Ready now · show your code at the counter')
                      : o.mode === 'delivery'
                        ? tx('Arriving in about {0} min · by {1}', eta, clock(expectAt(o, 4, now)))
                        : tx('Ready in about {0} min · by {1}', Math.max(1, eta - 8), clock(expectAt(o, 3, now)))}
                </span>
              </div>
              <button className="icon-btn" onClick={share} aria-label={tx('Copy tracking link')}>
                <Copy size={16} />
              </button>
            </div>
            <p className="sr" aria-live="polite">
              {tx('Status: {0}', flow[stage])}{' '}
            </p>

            {o.mode === 'delivery' ? (
              <div className="map" aria-hidden="true">
                <svg viewBox="0 0 400 140" preserveAspectRatio="none">
                  <path d={ROUTE} className="route" />
                  <path
                    d={ROUTE}
                    className="route-done"
                    style={{
                      strokeDashoffset: 600 - 600 * riderT,
                    }}
                  />
                </svg>
                <span className="pin kitchen">
                  <ChefHat size={15} />
                </span>
                <span className="pin home">
                  <MapPin size={15} />
                </span>
                <span
                  className="rider"
                  style={{
                    left: `calc(${rx / 4}% - 17px)`,
                    top: `calc(${ry / 1.4}% - 17px)`,
                  }}
                >
                  <Bike size={16} />
                </span>
                <span className="map-lbl k">{tx('Imperial kitchen')}</span>
                <span className="map-lbl h">{o.pin ? tx('Your door · {0}', o.pin) : tx('Your door')}</span>
              </div>
            ) : (
              <div className="pickup">
                <Store size={20} />
                <div>
                  <b>{o.mode === 'takeaway' ? tx('Collect from the counter') : tx('Your table will be ready')}</b>
                  <span>{BRAND.address}</span>
                </div>
                <a
                  className="btn outline sm"
                  href="https://www.google.com/maps/search/?api=1&query=Imperial+Biryani+Kishanganj"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Navigation size={13} /> {tx('Directions')}{' '}
                </a>
              </div>
            )}

            {stage >= 3 && stage < 4 && (
              <div className="handover">
                {o.mode === 'delivery' ? (
                  <>
                    <Bike size={18} />
                    <div>
                      <b>{tx('Your rider is on the way')}</b>
                      <small>{tx('Share this code at the door to receive your order.')}</small>
                    </div>
                  </>
                ) : (
                  <>
                    <KeyRound size={18} />
                    <div>
                      <b>{o.mode === 'takeaway' ? tx('Pickup code') : tx('Table code')}</b>
                      <small>{tx('Show this code at the counter.')}</small>
                    </div>
                  </>
                )}
                <span className="code-box" aria-label={tx('Handover code {0}', handoverCode(o.id).split('').join(' '))}>
                  {handoverCode(o.id)}
                </span>
              </div>
            )}

            <ol className="stages">
              {flow.map((label, i) => (
                <li key={label} className={i < stage || stage === 4 ? 'done' : i === stage ? 'now' : ''}>
                  <i>{i < stage || stage === 4 ? <CircleCheck size={15} /> : i + 1}</i>
                  <span>{label}</span>
                  <time>{i <= stage ? clock(stageAt(o, i)) : `~${clock(expectAt(o, i, now))}`}</time>
                  {i === stage && i < 4 && <em>{tx('in progress')}</em>}
                </li>
              ))}
            </ol>

            <div className="trk-actions">
              {o.mode === 'delivery' && (
                <button
                  className="btn outline sm"
                  onClick={() =>
                    toast(
                      tx('You’ll be connected through a masked number so neither side sees personal numbers (demo).'),
                    )
                  }
                  disabled={stage < 3 || stage === 4}
                >
                  <Phone size={14} /> {tx('Call rider')}{' '}
                </button>
              )}
              <button className="btn outline sm" onClick={() => toast(tx('Restaurant: {0}', BRAND.phone))}>
                <Phone size={14} /> {tx('Call restaurant')}{' '}
              </button>
              <button className="btn outline sm" onClick={() => onHelp(o)}>
                <Bot size={14} /> {tx('Get help')}{' '}
              </button>
              <button className="btn outline sm" onClick={() => onInvoice(o)}>
                <Receipt size={14} /> {tx('Bill')}{' '}
              </button>
              <button className="btn outline sm" onClick={() => onToggleUpdates(o.id)} aria-pressed={!!o.wa}>
                {o.wa ? <Bell size={14} /> : <BellOff size={14} />}
                {o.wa ? tx('WhatsApp on') : tx('WhatsApp off')}
              </button>
              {stage === 0 && (
                <button className="btn outline sm danger" onClick={() => onCancel(o.id)}>
                  <Ban size={14} /> {tx('Cancel')}{' '}
                </button>
              )}
            </div>
            {stage === 0 && (
              <p className="fine">
                <Clock size={12} /> {tx('Free cancellation until the kitchen confirms your order.')}{' '}
              </p>
            )}
            {stage === 4 && (
              <>
                <RateBox o={o} onRate={onRate} />
                <button className="btn emerald block" onClick={() => onReorder(o)}>
                  <RotateCcw size={15} /> {tx('Order this again')}{' '}
                </button>
              </>
            )}

            <button className="trk-toggle" onClick={() => setDetails(!details)} aria-expanded={details}>
              {tx('Order details')} <ChevronDown size={16} />
            </button>
            {details && (
              <div className="trk-details">
                <ul>
                  {o.items.map((c) => (
                    <li key={c.key}>
                      <span>
                        {c.qty} × {lineName(c)}
                        <small>{tx(linePortion(c))}</small>
                      </span>
                      <b>{inr(c.unit * c.qty)}</b>
                    </li>
                  ))}
                </ul>
                <p>
                  <MapPin size={13} />
                  {o.mode === 'delivery'
                    ? `${o.addr}${o.landmark ? `, ${o.landmark}` : ''}, ${o.pin}`
                    : tx('Imperial Biryani')}
                </p>
                {o.note && (
                  <p>
                    <ChefHat size={13} /> {tx('Note: {0}', o.note)}{' '}
                  </p>
                )}
                <p>
                  <Receipt size={13} /> {tx('{0} · Total {1}', txPay(o.pm), inr(o.total))}{' '}
                </p>
              </div>
            )}
            <p className="fine">
              {tx(
                'Preview: tracking runs on an accelerated demo clock (20 seconds per stage). The live build streams kitchen status and rider GPS in real time.',
              )}{' '}
            </p>
          </>
        )}
      </div>
    </Overlay>
  );
}
