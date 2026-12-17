import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  ChefHat,
  Clock,
  IndianRupee,
  Lightbulb,
  Pause,
  Play,
  Repeat,
  ShoppingBag,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import { useAdmin } from '../main.jsx';
import { Bars, Card, Empty, HBars, Kpi, PageHead, Pill, Spark, fmtDate, fmtTime } from '../ui.jsx';
import {
  analyse,
  audit,
  can,
  change,
  dayKey,
  dayStart,
  inr,
  MODE,
  remaining,
  setOps,
  soldToday,
  statusOf,
} from '../store.js';

export function Dashboard() {
  const a = useAdmin();
  const { history, orders, live, ops, stock, users, staff } = a;
  const [now] = useState(() => Date.now());
  const hour = new Date(now).getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  const m = useMemo(() => {
    const today = analyse(
      orders.filter((o) => !o.sample),
      dayStart(0),
      dayStart(-1),
      live,
    );
    const w = analyse(history, dayStart(7), dayStart(0), live);
    const pw = analyse(history, dayStart(14), dayStart(7), live);
    const d30 = analyse(history, dayStart(30), dayStart(-1), live);
    const d60 = analyse(history, dayStart(60), dayStart(30), live);
    const days = [];
    for (let i = 29; i >= 0; i--) {
      const k = dayKey(dayStart(i));
      const v = d30.byDay[k] || { rev: 0, n: 0 };
      days.push({
        label: fmtDate(dayStart(i)),
        value: v.rev,
        tip: `${fmtDate(dayStart(i), { weekday: 'short', day: 'numeric', month: 'short' })}: ${inr(v.rev)} · ${v.n} orders`,
        hi: i === 0,
      });
    }
    return { today, w, pw, d30, d60, days };
  }, [orders, history, live]);

  const sold = soldToday(orders);
  const low = live.menu
    .filter((d) => !d.archived && d.active)
    .map((d) => ({ d, left: remaining(d.id, stock, sold), low: Number(stock[d.id]?.low ?? 5) }))
    .filter((x) => x.left !== null && x.left <= x.low)
    .sort((x, y) => x.left - y.left);
  const manualOut = Object.keys(ops.soldOut || {}).filter((k) => ops.soldOut[k]);
  const active = orders.filter(
    (o) => !o.cancelled && statusOf(o, now) !== 'Delivered' && !['Picked up', 'Served'].includes(statusOf(o, now)),
  );
  const bookings = Object.values(users)
    .flatMap((u) => (u.bookings || []).map((b) => ({ ...b, guest: u.name, phone: u.phone })))
    .filter((b) => !['Cancelled', 'Completed', 'Lost', 'No-show'].includes(b.status) && b.date >= a.today)
    .sort((x, y) => (x.date + (x.time || '')).localeCompare(y.date + (y.time || '')))
    .slice(0, 5);

  /* ---------- computed insights: every line is derived from the data on screen */
  const insights = [];
  const { d30, d60, w, pw } = m;
  if (d30.n) {
    const heatMax = d30.heat.flatMap((r, d) => r.map((v, h) => ({ v, d, h }))).sort((x, y) => y.v - x.v)[0];
    const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const hr = (h) => `${((h + 11) % 12) + 1} ${h < 12 ? 'AM' : 'PM'}`;
    insights.push({
      icon: Clock,
      t: `Peak demand: ${DAYS[heatMax.d]}s, ${hr(heatMax.h)} to ${hr(heatMax.h + 1)}`,
      p: `The busiest hour in the last 30 days. Staff the tandoor and dispatch for it and keep dum batches ready 30 minutes ahead.`,
    });
    const top = d30.items.slice(0, 3);
    const share = top.reduce((s, i) => s + i.rev, 0) / (d30.gross || 1);
    insights.push({
      icon: TrendingUp,
      t: `Top 3 dishes earn ${Math.round(share * 100)}% of food sales`,
      p: `${top.map((i) => i.name).join(', ')}. Protect their stock first and feature them in banners.`,
    });
    const sellers = new Set(d30.items.map((i) => i.id));
    const slow = live.menu.filter((d) => d.active && !d.archived && !sellers.has(d.id));
    const tail = d30.items.filter((i) => i.qty <= 2);
    if (slow.length || tail.length)
      insights.push({
        icon: AlertTriangle,
        t: `${slow.length + tail.length} dishes sold twice or less in 30 days`,
        p: `Candidates to rework, bundle into combos or retire: ${[...slow.map((d) => d.name), ...tail.map((i) => i.name)].slice(0, 4).join(', ')}.`,
      });
    const cpRev = Object.values(d30.coupons).reduce((s, c) => s + c.rev, 0);
    const cpDisc = Object.values(d30.coupons).reduce((s, c) => s + c.disc, 0);
    if (cpDisc)
      insights.push({
        icon: IndianRupee,
        t: `Coupons: ₹${Math.round(cpRev / cpDisc)} of sales per ₹1 of discount`,
        p: `${inr(cpDisc)} given away on ${Object.values(d30.coupons).reduce((s, c) => s + c.n, 0)} orders worth ${inr(cpRev)} in 30 days.`,
      });
    insights.push({
      icon: Repeat,
      t: `${Math.round(d30.repeatRate)}% of guests ordered more than once`,
      p: `${d30.customers} guests in 30 days. A Crown Points reminder to one-time guests is the cheapest growth lever.`,
    });
    const dc = change(d30.revenue, d60.revenue);
    if (dc !== null)
      insights.push({
        icon: TrendingUp,
        t: `Revenue ${dc >= 0 ? 'up' : 'down'} ${Math.abs(Math.round(dc))}% on the previous 30 days`,
        p: `Average order ${inr(d30.aov)} against ${inr(d60.aov)}; orders ${d30.n} against ${d60.n}.`,
      });
  }

  const togglePause = () => {
    setOps({ paused: !ops.paused });
    audit(staff, ops.paused ? 'Resumed online ordering' : 'Paused online ordering');
    a.refresh();
    a.toast(ops.paused ? 'Online ordering resumed' : 'Online ordering paused on the site');
  };

  return (
    <>
      <PageHead
        eyebrow={new Date(now).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}
        title={greet}
        sub={`Signed in as ${staff.name}. Here is the house at a glance.`}
      />
      <section className="a-hero">
        <div>
          <h2>
            Today so far, <em>{inr(m.today.revenue)}</em>
          </h2>
          <p>
            {m.today.n} orders from the website today{ops.paused ? '. Online ordering is paused.' : '.'} {active.length}{' '}
            in progress right now.
          </p>
          <div className="a-row wrap">
            <button className="a-btn gold" onClick={() => a.go('orders')}>
              <ChefHat size={16} /> Open order queue
            </button>
            {can(staff, 'pause') && (
              <button
                className="a-btn"
                onClick={togglePause}
                style={{ background: 'transparent', color: 'var(--tl)', borderColor: 'rgb(var(--champ-l-rgb) / .35)' }}
              >
                {ops.paused ? <Play size={16} /> : <Pause size={16} />}{' '}
                {ops.paused ? 'Resume ordering' : 'Pause ordering'}
              </button>
            )}
          </div>
        </div>
        <div className="a-hero-stats">
          <div>
            <span>Orders today</span>
            <b>{m.today.n}</b>
          </div>
          <div>
            <span>Average order</span>
            <b>{inr(m.today.aov)}</b>
          </div>
          <div>
            <span>In progress</span>
            <b>{active.length}</b>
          </div>
          <div>
            <span>Stock alerts</span>
            <b>{low.length + manualOut.length}</b>
          </div>
        </div>
      </section>

      <div className="a-grid g-kpi" style={{ marginBottom: 18 }}>
        <Kpi
          label="Revenue, last 7 days"
          value={inr(w.revenue)}
          delta={change(w.revenue, pw.revenue)}
          hint="vs previous 7"
          icon={IndianRupee}
        />
        <Kpi
          label="Orders, last 7 days"
          value={w.n}
          delta={change(w.n, pw.n)}
          hint="vs previous 7"
          icon={ShoppingBag}
        />
        <Kpi
          label="Average order value"
          value={inr(w.aov)}
          delta={change(w.aov, pw.aov)}
          hint="vs previous 7"
          icon={TrendingUp}
        />
        <Kpi
          label="Cancellation rate"
          value={(w.all ? Math.round((w.cancelled / w.all) * 1000) / 10 : 0) + '%'}
          delta={change(w.all ? w.cancelled / w.all : 0, pw.all ? pw.cancelled / pw.all : 0)}
          invert
          hint="lower is better"
          icon={XCircle}
        />
        <Kpi
          label="Repeat guests, 30 days"
          value={Math.round(d30.repeatRate) + '%'}
          hint={`${d30.customers} guests`}
          icon={Repeat}
        />
      </div>

      <div className="a-grid g-21" style={{ marginBottom: 18 }}>
        <Card
          title="Revenue, last 30 days"
          sub="Daily net sales including taxes and charges. Today in gold."
          actions={
            <button className="a-btn sm" onClick={() => a.go('reports')}>
              Full reports <ArrowRight size={14} />
            </button>
          }
        >
          <Bars data={m.days} fmt={inr} />
        </Card>
        <Card title="Top dishes, 7 days" sub="By food sales">
          {w.items.length ? (
            <HBars
              rows={w.items.slice(0, 6).map((i) => ({ label: i.name, value: i.rev, note: `· ${i.qty}` }))}
              fmt={inr}
            />
          ) : (
            <Empty title="No sales yet" />
          )}
        </Card>
      </div>

      <div className="a-grid g-3" style={{ marginBottom: 18 }}>
        <Card
          title="Live queue"
          sub="Orders not yet completed"
          actions={
            <button className="a-btn sm" onClick={() => a.go('orders')}>
              Manage
            </button>
          }
        >
          {active.length ? (
            <ul className="a-list">
              {active.slice(0, 6).map((o) => (
                <li key={o.id}>
                  <div className="a-grow">
                    <b>
                      {o.id} · {o.name}
                    </b>
                    <small>
                      {MODE[o.mode] || 'Delivery'} · {o.items.reduce((s, c) => s + c.qty, 0)} items · {fmtTime(o.at)}
                    </small>
                  </div>
                  <Pill tone={statusOf(o, now) === 'Placed' ? 'gold' : 'ok'}>{statusOf(o, now)}</Pill>
                </li>
              ))}
            </ul>
          ) : (
            <Empty icon={ChefHat} title="All clear">
              New website orders appear here instantly.
            </Empty>
          )}
        </Card>
        <Card
          title="Stock alerts"
          sub="At or below the low-stock level"
          actions={
            a.allowed('inventory') && (
              <button className="a-btn sm" onClick={() => a.go('inventory')}>
                Inventory
              </button>
            )
          }
        >
          {low.length || manualOut.length ? (
            <ul className="a-list">
              {manualOut.map((id) => (
                <li key={'m' + id}>
                  <div className="a-grow">
                    <b>{live.menu.find((d) => d.id === id)?.name || id}</b>
                    <small>Marked sold out by staff</small>
                  </div>
                  <Pill tone="bad">Sold out</Pill>
                </li>
              ))}
              {low.slice(0, 6).map(({ d, left }) => (
                <li key={d.id}>
                  <div className="a-grow">
                    <b>{d.name}</b>
                    <small>{sold[d.id] || 0} sold today</small>
                  </div>
                  <Pill tone={left === 0 ? 'bad' : 'warn'}>{left === 0 ? 'Sold out' : `${left} left`}</Pill>
                </li>
              ))}
            </ul>
          ) : (
            <Empty icon={AlertTriangle} title="Nothing running low">
              Set opening stock in Inventory to track portions.
            </Empty>
          )}
        </Card>
        <Card
          title="Upcoming bookings"
          sub="Tables and banquets"
          actions={
            a.allowed('bookings') && (
              <button className="a-btn sm" onClick={() => a.go('bookings')}>
                Calendar
              </button>
            )
          }
        >
          {bookings.length ? (
            <ul className="a-list">
              {bookings.map((b) => (
                <li key={b.id}>
                  <div className="a-grow">
                    <b>
                      {b.guest} · {b.guests} guests
                    </b>
                    <small>
                      {b.kind === 'banquet' ? 'Banquet' : 'Table'} · {b.date} {b.time || ''}
                    </small>
                  </div>
                  <Pill tone={b.status === 'Confirmed' ? 'ok' : 'gold'}>{b.status || 'New'}</Pill>
                </li>
              ))}
            </ul>
          ) : (
            <Empty icon={CalendarDays} title="No upcoming bookings" />
          )}
        </Card>
      </div>

      <div className="a-grid g-21">
        <Card title="Insights" sub="Calculated from the last 30 to 60 days of orders">
          {insights.length ? (
            <ul className="a-insights">
              {insights.map((x) => (
                <li key={x.t}>
                  <span>
                    <x.icon size={17} />
                  </span>
                  <div>
                    <b>{x.t}</b>
                    <p>{x.p}</p>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <Empty icon={Lightbulb} title="Insights appear once orders come in" />
          )}
        </Card>
        <Card title="Order mix, 30 days" sub="Share of orders by channel">
          <HBars
            rows={Object.entries(d30.modes).map(([k, v]) => ({
              label: MODE[k] || k,
              value: v,
              note: `· ${Math.round((v / (d30.n || 1)) * 100)}%`,
            }))}
          />
          <p className="a-lbl" style={{ marginTop: 18 }}>
            30-day trend
          </p>
          <Spark values={m.days.map((d) => d.value)} />
        </Card>
      </div>
    </>
  );
}
