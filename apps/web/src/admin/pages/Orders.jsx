import { useEffect, useState } from 'react';
import { Bike, Check, ChefHat, Download, FileText, Printer, Receipt, RotateCcw, Sparkles, X } from 'lucide-react';
import { useAdmin } from '../main.jsx';
import * as api from '../live.js';
import { Card, Drawer, Empty, Field, PageHead, Pill, Seg, Tabs, Toggle, ago, fmtDT, fmtTime } from '../ui.jsx';
import {
  FLOW,
  MODE,
  RIDERS,
  STAGE_MS,
  audit,
  can,
  dayKey,
  download,
  getOrders,
  inr,
  payMethod,
  saveOrders,
  setOps,
  stageOf,
  statusOf,
  toCSV,
} from '../store.js';

const LATE_MIN = 35;
const COLS = ['New', 'Accepted', 'On the dum', 'Ready / out', 'Completed today'];

/** Update one order in storage; takes manual control so the kitchen, not the demo clock, drives it. */
function updateOrder(id, fn) {
  const all = getOrders();
  const i = all.findIndex((o) => o.id === id);
  if (i < 0) return null;
  const o = all[i];
  if (!o.manual) {
    const st = stageOf(o);
    const times = {};
    for (let k = 0; k <= st; k++) times[k] = o.at + k * STAGE_MS;
    Object.assign(o, { manual: true, stage: st, times });
  }
  all[i] = fn({ ...o }) || o;
  saveOrders(all);
  return all[i];
}

export function Orders() {
  const a = useAdmin();
  const { orders, ops, staff, live } = a;
  const [now, setNow] = useState(() => Date.now());
  const [tab, setTab] = useState('board');
  const [open, setOpen] = useState(null);
  const [filter, setFilter] = useState('all');
  const [mode, setMode] = useState('all');
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const byId = Object.fromEntries(live.menu.map((d) => [d.id, d]));
  const real = orders.filter((o) => !o.sample);
  const today = a.today;
  const colOf = (o) => {
    const s = stageOf(o, now);
    if (s >= 4) return 4;
    if (s === 3) return 3;
    return s;
  };
  const board = COLS.map((_, i) =>
    real.filter((o) => !o.cancelled && colOf(o) === i && (i < 4 || dayKey(o.at) === today)).sort((x, y) => x.at - y.at),
  );
  const q = a.q.trim().toLowerCase();
  const list = real.filter((o) => {
    if (mode !== 'all' && (o.mode || 'delivery') !== mode) return false;
    if (filter === 'active' && (o.cancelled || stageOf(o, now) >= 4)) return false;
    if (filter === 'done' && (o.cancelled || stageOf(o, now) < 4)) return false;
    if (filter === 'cancelled' && !o.cancelled) return false;
    if (filter === 'refunded' && !o.refund) return false;
    if (q && !`${o.id} ${o.name} ${o.phone}`.toLowerCase().includes(q)) return false;
    return true;
  });
  const sel = open && real.find((o) => o.id === open);

  const act = (o, label, fn, detail = '') => {
    if (a.isLive) {
      // the API applies the change, refunds through the gateway when needed and writes the audit trail
      const next = fn({ ...o });
      const [op, body] =
        label === 'Accepted order' || label.startsWith('Moved to')
          ? ['advance', {}]
          : label === 'Rejected order'
            ? ['reject', { reason: next.cancelReason }]
            : label === 'Cancelled order'
              ? ['cancel', { reason: next.cancelReason }]
              : label === 'Assigned rider'
                ? ['rider', { rider: next.rider }]
                : ['refund', { amount: next.refund.amount, reason: next.refund.reason }];
      return a.run(() => api.orderAction(o.id, op, body), `${o.id}: ${label.toLowerCase()}`);
    }
    updateOrder(o.id, fn);
    audit(staff, label, o.id, detail);
    a.refresh();
    a.toast(`${o.id}: ${label.toLowerCase()}`);
  };
  const advance = (o) =>
    act(
      o,
      stageOf(o, now) === 0 ? 'Accepted order' : 'Moved to ' + FLOW[o.mode || 'delivery'][stageOf(o, now) + 1],
      (x) => {
        x.stage = Math.min(4, (x.stage || 0) + 1);
        x.times = { ...x.times, [x.stage]: Date.now() };
        if (x.stage === 4) x.prepMins = Math.round((Date.now() - x.at) / 60000);
        return x;
      },
    );

  const simulate = () => {
    if (a.isLive) return a.run(() => api.testOrder(), 'Test order created');
    const menu = live.menu.filter((d) => d.active && !d.archived);
    const pick = () => menu[Math.floor(Math.random() * menu.length)];
    const items = [];
    const n = 1 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) {
      const d = pick();
      const p = Math.floor(Math.random() * d.portions.length);
      items.push({
        key: `${d.id}|${p}|`,
        id: d.id,
        portion: p,
        addons: [],
        unit: d.portions[p][1],
        qty: 1 + (Math.random() < 0.25 ? 1 : 0),
      });
    }
    const s = live.settings;
    const sub = items.reduce((t, c) => t + c.unit * c.qty, 0);
    const m = ['delivery', 'delivery', 'takeaway', 'dinein'][Math.floor(Math.random() * 4)];
    const del = m === 'delivery' && sub < s.freeDeliveryAbove ? Number(s.deliveryFee) : 0;
    const pack = Number(s.packaging);
    const gst = Math.round((sub * s.gstPct) / 100);
    const names = ['Aman Khan', 'Sana Ansari', 'Rahul Singh', 'Ayesha Alam', 'Vikram Jha'];
    const o = {
      id: 'IB-' + Math.floor(10000 + Math.random() * 89999),
      at: Date.now(),
      items,
      demo: true,
      name: names[Math.floor(Math.random() * names.length)] + ' (test)',
      phone: '90000' + String(Math.floor(10000 + Math.random() * 89999)),
      addr: m === 'delivery' ? 'Test address, Kishanganj' : '',
      pin: '855107',
      slot: 'ASAP',
      note: '',
      mode: m,
      pm: 'UPI · test',
      total: sub + del + pack + gst,
      bill: { sub, disc: 0, del, pack, gst, total: sub + del + pack + gst },
      ...(ops.manualFlow ? { manual: true, stage: 0, times: { 0: Date.now() } } : {}),
    };
    saveOrders([o, ...getOrders()].slice(0, 200));
    audit(staff, 'Created test order', o.id);
    a.refresh();
  };

  const exportCSV = () => {
    const rows = list.map((o) => ({
      order: o.id,
      placed: new Date(o.at).toISOString(),
      guest: o.name,
      phone: o.phone,
      channel: MODE[o.mode] || 'Delivery',
      status: statusOf(o, now),
      items: o.items.map((c) => `${c.qty}x ${byId[c.id]?.name || c.id}`).join('; '),
      subtotal: o.bill?.sub ?? '',
      discount: o.bill?.disc ?? '',
      gst: o.bill?.gst ?? '',
      total: o.total,
      payment: payMethod(o.pm),
      coupon: o.coupon || '',
      refund: o.refund ? o.refund.amount : '',
      rider: o.rider || '',
    }));
    download(`imperial-orders-${today}.csv`, toCSV(rows));
    audit(staff, 'Exported orders CSV', '', `${rows.length} rows`);
  };

  return (
    <>
      <PageHead
        eyebrow="Service"
        title="Orders"
        sub="Every order placed on the website, live. Changes reach the guest's tracking screen instantly."
      >
        <div
          className="a-row"
          style={{
            gap: 10,
            padding: '6px 12px',
            borderRadius: 999,
            background: 'var(--card)',
            border: '1px solid var(--ld)',
          }}
        >
          <Toggle
            on={!!ops.manualFlow}
            label="Kitchen controls order stages"
            onChange={(v) => {
              setOps({ manualFlow: v });
              audit(staff, v ? 'Turned on kitchen control' : 'Turned off kitchen control');
              a.refresh();
            }}
          />
          <span style={{ fontWeight: 700, fontSize: 13 }}>Kitchen control</span>
        </div>
        <button className="a-btn" onClick={simulate}>
          <Sparkles size={15} /> Test order
        </button>
        <button className="a-btn" onClick={exportCSV}>
          <Download size={15} /> CSV
        </button>
      </PageHead>
      {!ops.manualFlow && (
        <p className="a-sample-note" role="note">
          <span>
            {a.isLive
              ? 'Kitchen control is off, so paid orders are accepted automatically. The kitchen still moves each order through preparation and dispatch.'
              : 'Kitchen control is off, so new orders move through stages on the demo clock. Turn it on to accept, prepare and dispatch each order by hand, as the live system will.'}
          </span>
        </p>
      )}
      <Tabs
        tabs={[
          ['board', 'Live board', board.slice(0, 4).reduce((s, c) => s + c.length, 0)],
          ['list', 'All orders', real.length],
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === 'board' ? (
        <div className="a-kanban" role="region" aria-label="Live order board">
          {COLS.map((c, i) => (
            <section className="a-col" key={c} aria-label={c}>
              <header>
                {c} <i>{board[i].length}</i>
              </header>
              {board[i].length ? (
                board[i].map((o) => <Ticket key={o.id} o={o} now={now} byId={byId} onOpen={setOpen} />)
              ) : (
                <p className="muted" style={{ fontSize: 12.5, padding: 8 }}>
                  Nothing here
                </p>
              )}
            </section>
          ))}
        </div>
      ) : (
        <Card pad={false}>
          <div className="a-toolbar" style={{ padding: '14px 16px 0' }}>
            <Seg
              label="Status"
              value={filter}
              onChange={setFilter}
              options={[
                ['all', 'All'],
                ['active', 'Active'],
                ['done', 'Completed'],
                ['cancelled', 'Cancelled'],
                ['refunded', 'Refunded'],
              ]}
            />
            <select className="a-in" value={mode} onChange={(e) => setMode(e.target.value)} aria-label="Channel">
              <option value="all">All channels</option>
              {Object.entries(MODE).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          </div>
          {list.length ? (
            <div className="a-table-wrap">
              <table className="a-table">
                <thead>
                  <tr>
                    <th>Order</th>
                    <th>Placed</th>
                    <th>Guest</th>
                    <th>Channel</th>
                    <th>Items</th>
                    <th className="r">Total</th>
                    <th>Payment</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((o) => (
                    <tr key={o.id} onClick={() => setOpen(o.id)} style={{ cursor: 'pointer' }}>
                      <td>
                        <button className="a-btn xs ghost" onClick={() => setOpen(o.id)}>
                          {o.id}
                        </button>
                      </td>
                      <td>{fmtDT(o.at)}</td>
                      <td>
                        {o.name}
                        <br />
                        <small className="muted">{o.phone}</small>
                      </td>
                      <td>{MODE[o.mode] || 'Delivery'}</td>
                      <td>{o.items.reduce((s, c) => s + c.qty, 0)}</td>
                      <td className="r">{inr(o.total)}</td>
                      <td>{payMethod(o.pm)}</td>
                      <td>
                        <Pill tone={o.cancelled ? 'bad' : stageOf(o, now) >= 4 ? 'ok' : 'gold'}>
                          {statusOf(o, now)}
                        </Pill>{' '}
                        {o.refund && <Pill tone="warn">Refunded</Pill>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty icon={Receipt} title="No orders match">
              Place an order on the customer site, or create a test order.
            </Empty>
          )}
        </Card>
      )}
      {sel && <OrderDrawer o={sel} now={now} byId={byId} onClose={() => setOpen(null)} act={act} advance={advance} />}
    </>
  );
}

function Ticket({ o, now, byId, onOpen }) {
  const mins = Math.floor(((o.times?.[4] || now) - o.at) / 60000);
  const s = stageOf(o, now);
  const late = s < 4 && mins >= LATE_MIN;
  return (
    <button
      className={'a-ticket' + (late ? ' late' : '') + (s === 0 && o.manual ? ' new' : '')}
      onClick={() => onOpen(o.id)}
    >
      <span className="top">
        <span>{o.id}</span>
        <span className={'a-timer' + (late ? ' late' : '')}>
          {s < 4 ? `${mins}:${String(Math.floor(((now - o.at) / 1000) % 60)).padStart(2, '0')}` : fmtTime(o.at)}
        </span>
      </span>
      <small>
        {o.name} · {MODE[o.mode] || 'Delivery'}
        {o.rider ? ` · ${o.rider}` : ''}
      </small>
      <ul>
        {o.items.slice(0, 4).map((c) => (
          <li key={c.key || c.id}>
            {c.qty} × {byId[c.id]?.name || c.id}
          </li>
        ))}
        {o.items.length > 4 && <li className="muted">+{o.items.length - 4} more</li>}
      </ul>
      <span className="a-row between">
        <b>{inr(o.total)}</b>
        {o.demo && <Pill>Test</Pill>}
        {!o.manual && s < 4 && <Pill tone="gold">Auto</Pill>}
      </span>
    </button>
  );
}

function OrderDrawer({ o, now, byId, onClose, act, advance }) {
  const a = useAdmin();
  const { staff, live } = a;
  const s = stageOf(o, now);
  const flow = FLOW[o.mode || 'delivery'];
  const [reason, setReason] = useState('');
  const [refund, setRefund] = useState(null);
  const b = o.bill || {};
  const done = o.cancelled || s >= 4;
  return (
    <Drawer
      title={`Order ${o.id}`}
      sub={`${fmtDT(o.at)} · ${ago(o.at, now)} · ${MODE[o.mode] || 'Delivery'}`}
      onClose={onClose}
      foot={
        <>
          <button
            className="a-btn sm"
            onClick={() => a.print({ o, kind: 'kot', menu: live.menu, settings: live.settings })}
          >
            <Printer size={14} /> KOT
          </button>
          <button
            className="a-btn sm"
            onClick={() => a.print({ o, kind: 'invoice', menu: live.menu, settings: live.settings })}
          >
            <FileText size={14} /> Invoice
          </button>
          <span className="a-grow" />
          {!done && s === 0 && (
            <button
              className="a-btn danger sm"
              onClick={() =>
                act(
                  o,
                  'Rejected order',
                  (x) => ({ ...x, cancelled: true, cancelReason: reason || 'Rejected by restaurant' }),
                  reason,
                )
              }
            >
              <X size={14} /> Reject
            </button>
          )}
          {!done && (
            <button className="a-btn gold" onClick={() => advance(o)}>
              {s === 0 ? <Check size={15} /> : <ChefHat size={15} />}{' '}
              {s === 0 ? 'Accept order' : `Mark: ${flow[s + 1]}`}
            </button>
          )}
        </>
      }
    >
      <p className="a-sec">Progress</p>
      <ol className="a-steps">
        {flow.map((st, i) => (
          <li key={st} className={!o.cancelled && i <= s ? 'done' : ''}>
            {st}
            <small className="muted">
              {!o.cancelled && i <= s ? fmtTime(o.times?.[i] || o.at + i * STAGE_MS) : ''}
            </small>
          </li>
        ))}
      </ol>
      {o.cancelled && <p className="a-err">Cancelled{o.cancelReason ? `: ${o.cancelReason}` : ''}</p>}

      <p className="a-sec">Items</p>
      <ul className="a-list">
        {o.items.map((c) => {
          const d = byId[c.id];
          return (
            <li key={c.key || c.id}>
              {d?.image && <img className="a-thumb" src={d.image} alt="" />}
              <div className="a-grow">
                <b>
                  {c.qty} × {d?.name || c.id}
                </b>
                <small>
                  {d?.portions[c.portion]?.[0]}
                  {c.addons?.length ? ' · + ' + c.addons.join(', ') : ''}
                </small>
              </div>
              <b className="num">{inr(c.unit * c.qty)}</b>
            </li>
          );
        })}
      </ul>
      {o.note && (
        <p className="a-sample-note" style={{ marginTop: 10 }}>
          Guest note: {o.note}
        </p>
      )}

      <p className="a-sec">Bill</p>
      <div className="a-bill">
        <div>
          <span>Subtotal</span>
          <span>{inr(b.sub)}</span>
        </div>
        {!!b.disc && (
          <div>
            <span>Discount {o.coupon}</span>
            <span>−{inr(b.disc)}</span>
          </div>
        )}
        <div>
          <span>GST</span>
          <span>{inr(b.gst)}</span>
        </div>
        {!!b.del && (
          <div>
            <span>Delivery</span>
            <span>{inr(b.del)}</span>
          </div>
        )}
        {!!b.pack && (
          <div>
            <span>Packaging</span>
            <span>{inr(b.pack)}</span>
          </div>
        )}
        {!!o.tip && (
          <div>
            <span>Rider tip</span>
            <span>{inr(o.tip)}</span>
          </div>
        )}
        {!!o.redeemed && (
          <div>
            <span>Crown Points used</span>
            <span>−{inr(o.redeemed)}</span>
          </div>
        )}
        <div className="tot">
          <span>Total · {o.pm || 'n/a'}</span>
          <span>{inr(o.total)}</span>
        </div>
        {o.refund && (
          <div className="down">
            <span>
              Refunded {fmtDT(o.refund.at)} · {o.refund.reason}
            </span>
            <span>−{inr(o.refund.amount)}</span>
          </div>
        )}
      </div>

      <p className="a-sec">Guest</p>
      <p>
        <b>{o.name}</b> · {o.phone}
        {o.addr && (
          <>
            <br />
            {o.addr}
            {o.landmark ? `, ${o.landmark}` : ''} {o.pin}
          </>
        )}
        {o.slot && (
          <>
            <br />
            <span className="muted">Requested: {o.slot}</span>
          </>
        )}
      </p>

      {(o.mode || 'delivery') === 'delivery' && !o.cancelled && (
        <>
          <p className="a-sec">Rider</p>
          <div className="a-row wrap">
            {RIDERS.map((r) => (
              <button
                key={r}
                className="a-chip"
                aria-pressed={o.rider === r}
                onClick={() => act(o, 'Assigned rider', (x) => ({ ...x, rider: r }), r)}
              >
                <Bike size={13} /> {r}
              </button>
            ))}
          </div>
        </>
      )}

      {!done && s === 0 && (
        <>
          <p className="a-sec">Rejection reason</p>
          <select
            className="a-in"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            aria-label="Rejection reason"
          >
            <option value="">Choose if rejecting</option>
            <option>Kitchen at capacity</option>
            <option>Item unavailable</option>
            <option>Outside delivery area</option>
            <option>Suspected fake order</option>
          </select>
        </>
      )}

      {!o.cancelled && !o.refund && can(staff, 'refund') && (
        <>
          <p className="a-sec">Refund</p>
          {refund ? (
            <div className="a-form">
              <Field label="Amount (₹)">
                {(id) => (
                  <input
                    id={id}
                    type="number"
                    min="1"
                    max={o.total}
                    value={refund.amount}
                    onChange={(e) => setRefund({ ...refund, amount: e.target.value })}
                  />
                )}
              </Field>
              <Field label="Reason">
                {(id) => (
                  <select
                    id={id}
                    value={refund.reason}
                    onChange={(e) => setRefund({ ...refund, reason: e.target.value })}
                  >
                    <option>Late delivery</option>
                    <option>Missing item</option>
                    <option>Quality issue</option>
                    <option>Order cancelled</option>
                    <option>Goodwill</option>
                  </select>
                )}
              </Field>
              <div className="a-row wide">
                <button className="a-btn ghost sm" onClick={() => setRefund(null)}>
                  Cancel
                </button>
                <button
                  className="a-btn danger sm"
                  disabled={!(Number(refund.amount) > 0 && Number(refund.amount) <= o.total)}
                  onClick={() =>
                    act(
                      o,
                      'Refunded',
                      (x) => ({
                        ...x,
                        refund: {
                          amount: Number(refund.amount),
                          reason: refund.reason,
                          at: Date.now(),
                          by: staff.name,
                        },
                      }),
                      `${inr(refund.amount)} · ${refund.reason}`,
                    )
                  }
                >
                  <RotateCcw size={14} /> Issue refund
                </button>
              </div>
              <small className="muted wide">The gateway refund runs from the payments backend in production.</small>
            </div>
          ) : (
            <div className="a-row">
              <button className="a-btn sm" onClick={() => setRefund({ amount: o.total, reason: 'Late delivery' })}>
                <RotateCcw size={14} /> Start a refund
              </button>
              {!done && (
                <button
                  className="a-btn sm danger"
                  onClick={() =>
                    act(o, 'Cancelled order', (x) => ({
                      ...x,
                      cancelled: true,
                      cancelReason: 'Cancelled by restaurant',
                    }))
                  }
                >
                  Cancel order
                </button>
              )}
            </div>
          )}
        </>
      )}
    </Drawer>
  );
}
