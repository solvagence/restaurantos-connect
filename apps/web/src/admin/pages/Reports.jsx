import { useMemo, useState } from 'react';
import { Download, IndianRupee, Percent, ShoppingBag, TrendingUp, XCircle } from 'lucide-react';
import { useAdmin } from '../main.jsx';
import { Bars, Card, Empty, HBars, Heat, Kpi, PageHead, Seg, Split, Tabs, fmtDate } from '../ui.jsx';
import { MODE, analyse, audit, change, dayKey, dayStart, download, inr, toCSV } from '../store.js';

const RANGES = [
  ['7', '7 days'],
  ['30', '30 days'],
  ['90', '90 days'],
];

export function Reports() {
  const a = useAdmin();
  const { history, live, staff } = a;
  const [range, setRange] = useState('30');
  const [tab, setTab] = useState('sales');
  const days = Number(range);
  const r = useMemo(() => analyse(history, dayStart(days - 1), dayStart(-1), live), [history, days, live]);
  const p = useMemo(() => analyse(history, dayStart(days * 2 - 1), dayStart(days - 1), live), [history, days, live]);
  const series = [];
  for (let i = days - 1; i >= 0; i--) {
    const k = dayKey(dayStart(i));
    const v = r.byDay[k] || { rev: 0, n: 0 };
    series.push({
      k,
      label: fmtDate(dayStart(i)),
      value: v.rev,
      n: v.n,
      tip: `${fmtDate(dayStart(i), { weekday: 'short', day: 'numeric', month: 'short' })}: ${inr(v.rev)} · ${v.n} orders`,
    });
  }
  const catLabel = Object.fromEntries(live.categories.map((c) => [c.id, c.label]));
  const exp = (name, rows) => {
    download(`imperial-${name}-${a.today}.csv`, toCSV(rows));
    audit(staff, 'Exported report', name, `${rows.length} rows`);
  };
  const gstRate = live.settings.gstPct || 5;

  return (
    <>
      <PageHead
        eyebrow="Business"
        title="Reports"
        sub="Net sales include GST and charges; food sales are menu prices before discount."
      >
        <Seg label="Date range" value={range} onChange={setRange} options={RANGES} />
      </PageHead>
      <div className="a-grid g-kpi" style={{ marginBottom: 18 }}>
        <Kpi
          label="Net sales"
          value={inr(r.revenue)}
          delta={change(r.revenue, p.revenue)}
          hint={`vs previous ${days} days`}
          icon={IndianRupee}
        />
        <Kpi
          label="Orders"
          value={r.n.toLocaleString('en-IN')}
          delta={change(r.n, p.n)}
          hint={`${r.units.toLocaleString('en-IN')} items`}
          icon={ShoppingBag}
        />
        <Kpi label="Average order" value={inr(r.aov)} delta={change(r.aov, p.aov)} icon={TrendingUp} />
        <Kpi
          label="Discounts"
          value={inr(r.disc)}
          hint={`${r.gross ? Math.round((r.disc / r.gross) * 1000) / 10 : 0}% of food sales`}
          icon={Percent}
        />
        <Kpi
          label="Cancelled"
          value={r.cancelled}
          hint={`${r.all ? Math.round((r.cancelled / r.all) * 1000) / 10 : 0}% of orders`}
          icon={XCircle}
        />
      </div>
      <Tabs
        tabs={[
          ['sales', 'Sales'],
          ['menu', 'Menu performance'],
          ['channels', 'Channels & payments'],
          ['coupons', 'Coupons'],
          ['gst', 'GST'],
        ]}
        value={tab}
        onChange={setTab}
      />
      {!r.n ? (
        <Card>
          <Empty icon={ShoppingBag} title="No orders in this range" />
        </Card>
      ) : (
        <>
          {tab === 'sales' && (
            <div className="a-grid" style={{ gap: 18 }}>
              <Card
                title="Net sales by day"
                actions={
                  <button
                    className="a-btn sm"
                    onClick={() =>
                      exp(
                        'daily-sales',
                        series.map((s) => ({ date: s.k, orders: s.n, net_sales: Math.round(s.value) })),
                      )
                    }
                  >
                    <Download size={14} /> CSV
                  </button>
                }
              >
                <Bars data={series} fmt={inr} />
              </Card>
              <div className="a-grid g-2">
                <Card title="When guests order" sub="Orders by day of week and hour, 11 AM to midnight">
                  <Heat grid={r.heat} />
                </Card>
                <Card title="By day of week" sub="Average net sales per day">
                  <HBars
                    rows={['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((l, i) => {
                      const dow = (i + 1) % 7;
                      const ds = series.filter((s) => new Date(s.k + 'T00:00').getDay() === dow);
                      return { label: l, value: ds.reduce((t, s) => t + s.value, 0) / (ds.length || 1) };
                    })}
                    fmt={inr}
                  />
                </Card>
              </div>
            </div>
          )}
          {tab === 'menu' && <MenuPerf r={r} catLabel={catLabel} exp={exp} />}
          {tab === 'channels' && (
            <div className="a-grid g-2">
              <Card title="Channel mix" sub="Share of orders">
                <Split
                  parts={Object.entries(r.modes).map(([k, v]) => ({ label: MODE[k] || k, value: v }))}
                  fmt={(v) => `${v} orders`}
                />
              </Card>
              <Card title="Payment methods" sub="Share of orders">
                <Split
                  parts={Object.entries(r.pays)
                    .sort((x, y) => y[1] - x[1])
                    .slice(0, 5)
                    .map(([k, v]) => ({ label: k, value: v }))}
                  fmt={(v) => `${v} orders`}
                />
              </Card>
              <Card title="Delivery economics" sub="Charges collected in this range">
                <div className="a-bill">
                  <div>
                    <span>Delivery fees</span>
                    <b>{inr(r.del)}</b>
                  </div>
                  <div>
                    <span>Packaging</span>
                    <b>{inr(r.pack)}</b>
                  </div>
                  <div>
                    <span>Delivery orders with free delivery</span>
                    <b>
                      {Math.round(
                        (history.filter(
                          (o) =>
                            o.at >= dayStart(days - 1) &&
                            !o.cancelled &&
                            (o.mode || 'delivery') === 'delivery' &&
                            !o.bill?.del,
                        ).length /
                          Math.max(1, r.modes.delivery || 0)) *
                          100,
                      )}
                      %
                    </b>
                  </div>
                </div>
              </Card>
              <Card title="Guests" sub="Unique mobile numbers in this range">
                <div className="a-bill">
                  <div>
                    <span>Guests who ordered</span>
                    <b>{r.customers}</b>
                  </div>
                  <div>
                    <span>Ordered more than once</span>
                    <b>{Math.round(r.repeatRate)}%</b>
                  </div>
                  <div>
                    <span>Orders per guest</span>
                    <b>{(r.n / (r.customers || 1)).toFixed(2)}</b>
                  </div>
                </div>
              </Card>
            </div>
          )}
          {tab === 'coupons' && (
            <Card
              title="Coupon performance"
              actions={
                <button
                  className="a-btn sm"
                  onClick={() =>
                    exp(
                      'coupons',
                      Object.entries(r.coupons).map(([c, v]) => ({
                        coupon: c,
                        orders: v.n,
                        discount: Math.round(v.disc),
                        net_sales: Math.round(v.rev),
                      })),
                    )
                  }
                >
                  <Download size={14} /> CSV
                </button>
              }
              pad={false}
            >
              {Object.keys(r.coupons).length ? (
                <div className="a-table-wrap" style={{ marginTop: 12 }}>
                  <table className="a-table">
                    <thead>
                      <tr>
                        <th>Coupon</th>
                        <th className="r">Orders</th>
                        <th className="r">Share of orders</th>
                        <th className="r">Discount</th>
                        <th className="r">Net sales</th>
                        <th className="r">Sales per ₹1 discount</th>
                        <th className="r">Average order</th>
                      </tr>
                    </thead>
                    <tbody>
                      {Object.entries(r.coupons)
                        .sort((x, y) => y[1].rev - x[1].rev)
                        .map(([c, v]) => (
                          <tr key={c}>
                            <td>
                              <b>{c}</b>
                            </td>
                            <td className="r">{v.n}</td>
                            <td className="r">{Math.round((v.n / r.n) * 1000) / 10}%</td>
                            <td className="r">{inr(v.disc)}</td>
                            <td className="r">{inr(v.rev)}</td>
                            <td className="r">₹{v.disc ? (v.rev / v.disc).toFixed(1) : '—'}</td>
                            <td className="r">{inr(v.rev / v.n)}</td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                  <p className="muted" style={{ fontSize: 12, padding: '10px 16px' }}>
                    Average order without a coupon:{' '}
                    {inr(
                      (r.revenue - Object.values(r.coupons).reduce((s, v) => s + v.rev, 0)) /
                        Math.max(1, r.n - Object.values(r.coupons).reduce((s, v) => s + v.n, 0)),
                    )}
                    .
                  </p>
                </div>
              ) : (
                <Empty title="No coupons used in this range" />
              )}
            </Card>
          )}
          {tab === 'gst' && (
            <Card
              title="GST summary"
              sub={`Restaurant service at ${gstRate}% (CGST ${gstRate / 2}% + SGST ${gstRate / 2}%) on food value after discount. For the accountant's review before filing.`}
              actions={
                <button
                  className="a-btn sm"
                  onClick={() =>
                    exp(
                      'gst',
                      series.map((s) => {
                        const os = history.filter((o) => !o.cancelled && dayKey(o.at) === s.k);
                        const taxable = os.reduce((t, o) => t + ((o.bill?.sub || 0) - (o.bill?.disc || 0)), 0);
                        const gst = os.reduce((t, o) => t + (o.bill?.gst || 0), 0);
                        return {
                          date: s.k,
                          invoices: os.length,
                          taxable_value: Math.round(taxable),
                          cgst: (gst / 2).toFixed(2),
                          sgst: (gst / 2).toFixed(2),
                          total_tax: gst.toFixed(2),
                        };
                      }),
                    )
                  }
                >
                  <Download size={14} /> CSV by day
                </button>
              }
            >
              <div className="a-grid g-kpi">
                <Kpi label="Taxable value" value={inr(r.gross - r.disc)} hint="food sales less discounts" />
                <Kpi label={`CGST ${gstRate / 2}%`} value={inr(r.gst / 2)} />
                <Kpi label={`SGST ${gstRate / 2}%`} value={inr(r.gst / 2)} />
                <Kpi label="Total GST" value={inr(r.gst)} hint={`${r.n} invoices`} />
              </div>
              <p className="muted" style={{ fontSize: 12, marginTop: 14 }}>
                Delivery and packaging charges are shown separately in Channels. Their tax treatment, and the GSTIN on
                invoices, are confirmed with the restaurant’s accountant before go-live.
              </p>
            </Card>
          )}
        </>
      )}
    </>
  );
}

function MenuPerf({ r, catLabel, exp }) {
  const items = r.items;
  const qtys = items.map((i) => i.qty).sort((x, y) => x - y);
  const prices = items.map((i) => i.rev / i.qty).sort((x, y) => x - y);
  const med = (arr) => arr[Math.floor(arr.length / 2)] || 0;
  const mq = med(qtys);
  const mp = med(prices);
  const quad = (i) => {
    const hiQ = i.qty >= mq;
    const hiP = i.rev / i.qty >= mp;
    return hiQ && hiP ? 'Star' : hiQ ? 'Workhorse' : hiP ? 'Puzzle' : 'Review';
  };
  const QUAD = {
    Star: 'Popular and high value. Protect quality and stock, feature prominently.',
    Workhorse: 'Popular, lower price. Good traffic builders; consider a modest price review or upsell add-ons.',
    Puzzle: 'High value, sold less. Better photos, a description rewrite or a chef recommendation.',
    Review: 'Low on both. Rework, bundle into a combo or retire.',
  };
  const groups = Object.keys(QUAD).map((k) => [k, items.filter((i) => quad(i) === k)]);
  return (
    <div className="a-grid" style={{ gap: 18 }}>
      <div className="a-grid g-21">
        <Card
          title="Dish ranking"
          sub="By food sales"
          pad={false}
          actions={
            <button
              className="a-btn sm"
              onClick={() =>
                exp(
                  'item-sales',
                  items.map((i) => ({
                    dish: i.name,
                    units: i.qty,
                    food_sales: Math.round(i.rev),
                    average_price: Math.round(i.rev / i.qty),
                    share_pct: ((i.rev / r.gross) * 100).toFixed(1),
                    class: quad(i),
                  })),
                )
              }
            >
              <Download size={14} /> CSV
            </button>
          }
        >
          <div className="a-table-wrap" style={{ maxHeight: 460, overflowY: 'auto', marginTop: 12 }}>
            <table className="a-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Dish</th>
                  <th className="r">Units</th>
                  <th className="r">Food sales</th>
                  <th className="r">Share</th>
                  <th>Class</th>
                </tr>
              </thead>
              <tbody>
                {items.map((i, n) => (
                  <tr key={i.id}>
                    <td>{n + 1}</td>
                    <td>{i.name}</td>
                    <td className="r">{i.qty}</td>
                    <td className="r">{inr(i.rev)}</td>
                    <td className="r">{((i.rev / r.gross) * 100).toFixed(1)}%</td>
                    <td>
                      <span
                        className={
                          'a-pill ' +
                          (quad(i) === 'Star'
                            ? 'ok'
                            : quad(i) === 'Review'
                              ? 'bad'
                              : quad(i) === 'Puzzle'
                                ? 'gold'
                                : '')
                        }
                      >
                        {quad(i)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        <Card title="Category mix" sub="Share of food sales">
          <HBars
            rows={Object.entries(r.cats)
              .sort((x, y) => y[1] - x[1])
              .map(([k, v]) => ({ label: catLabel[k] || k, value: v, note: `· ${Math.round((v / r.gross) * 100)}%` }))}
            fmt={inr}
          />
        </Card>
      </div>
      <Card
        title="Menu engineering"
        sub="Each dish placed by popularity (units) and average price against the menu median. Add food cost per dish in production to switch from price to true margin."
      >
        <div className="a-grid g-2">
          {groups.map(([k, list]) => (
            <div key={k} className="a-card" style={{ boxShadow: 'none', padding: 16 }}>
              <div className="a-row between">
                <b style={{ fontSize: 15 }}>{k}s</b>
                <span className="a-pill">{list.length}</span>
              </div>
              <p className="a-sub" style={{ marginBottom: 10 }}>
                {QUAD[k]}
              </p>
              <p style={{ fontSize: 13 }}>
                {list
                  .slice(0, 6)
                  .map((i) => i.name)
                  .join(', ') || '—'}
              </p>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
