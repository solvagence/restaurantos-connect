import { useState } from 'react';
import { Ban, Download, PackageCheck, RefreshCw } from 'lucide-react';
import { useAdmin } from '../main.jsx';
import { Card, Kpi, PageHead, Pill, Seg, Toggle } from '../ui.jsx';
import { audit, dayKey, download, getOps, remaining, saveStock, setOps, soldToday, toCSV } from '../store.js';

export function Inventory() {
  const a = useAdmin();
  const { live, stock, ops, orders, staff } = a;
  const [view, setView] = useState('all');
  const initial = () => {
    const r = {};
    live.menu.forEach((d) => {
      const s = stock[d.id] || {};
      const fresh = !s.openDay || s.openDay === dayKey();
      r[d.id] = {
        open: fresh ? String(s.open ?? '') : '',
        low: String(s.low ?? 5),
        waste: String(s.wasteDay === dayKey() ? s.waste || 0 : 0),
      };
    });
    return r;
  };
  const [base, setBase] = useState(initial);
  const [rows, setRows] = useState(base);
  const sold = soldToday(orders);
  const menu = live.menu.filter((d) => !d.archived && d.active);
  const q = a.q.trim().toLowerCase();
  const draftStock = Object.fromEntries(
    Object.entries(rows).map(([id, r]) => [
      id,
      {
        open: r.open === '' ? '' : Number(r.open),
        openDay: dayKey(),
        low: Number(r.low),
        waste: Number(r.waste) || 0,
        wasteDay: dayKey(),
      },
    ]),
  );
  const info = menu.map((d) => {
    const left = remaining(d.id, draftStock, sold);
    const manual = !!ops.soldOut?.[d.id];
    const state =
      manual || left === 0
        ? 'out'
        : left !== null && left <= rows[d.id].low
          ? 'low'
          : left === null
            ? 'untracked'
            : 'ok';
    return { d, left, manual, state };
  });
  const shown = info
    .filter((x) =>
      view === 'all' ? true : view === 'alerts' ? x.state === 'out' || x.state === 'low' : x.state === 'untracked',
    )
    .filter((x) => !q || x.d.name.toLowerCase().includes(q));
  const dirty = JSON.stringify(rows) !== JSON.stringify(base);
  const upd = (id, k, v) => setRows((r) => ({ ...r, [id]: { ...r[id], [k]: v.replace(/[^\d]/g, '') } }));
  const save = () => {
    saveStock(draftStock);
    audit(
      staff,
      'Updated stock',
      '',
      `${Object.values(draftStock).filter((s) => s.open !== '').length} dishes tracked`,
    );
    a.refresh();
    setBase(rows);
    a.toast('Stock saved. The site updates immediately.');
  };
  const setAll = (n) =>
    setRows((r) =>
      Object.fromEntries(
        Object.entries(r).map(([id, x]) => [id, { ...x, open: menu.some((d) => d.id === id) ? String(n) : x.open }]),
      ),
    );
  const manual = (id, v, name) => {
    const cur = getOps().soldOut || {};
    setOps({ soldOut: { ...cur, [id]: v } });
    audit(staff, v ? 'Marked sold out' : 'Back in stock', name);
    a.refresh();
  };
  const counts = {
    out: info.filter((x) => x.state === 'out').length,
    low: info.filter((x) => x.state === 'low').length,
    tracked: info.filter((x) => x.left !== null).length,
  };
  return (
    <>
      <PageHead
        eyebrow="Service"
        title="Inventory"
        sub="Daily opening stock in portions. Dishes sell out automatically at zero, and the site updates at once."
      >
        <button
          className="a-btn"
          onClick={() =>
            download(
              `imperial-stock-${a.today}.csv`,
              toCSV(
                info.map((x) => ({
                  dish: x.d.name,
                  opening: rows[x.d.id].open,
                  sold: sold[x.d.id] || 0,
                  wastage: rows[x.d.id].waste,
                  remaining: x.left ?? '',
                  status: x.state,
                })),
              ),
            )
          }
        >
          <Download size={15} /> CSV
        </button>
        <button className="a-btn gold" disabled={!dirty} onClick={save}>
          <PackageCheck size={15} /> Save stock
        </button>
      </PageHead>
      <div className="a-grid g-kpi" style={{ marginBottom: 18 }}>
        <Kpi label="Sold out now" value={counts.out} hint="automatic or by staff" />
        <Kpi label="Running low" value={counts.low} hint="at or under the alert level" />
        <Kpi label="Tracked dishes" value={`${counts.tracked} / ${menu.length}`} hint="with opening stock today" />
        <Kpi
          label="Portions sold today"
          value={Object.values(sold).reduce((s, n) => s + n, 0)}
          hint="from website orders"
        />
      </div>
      <Card pad={false}>
        <div className="a-toolbar" style={{ padding: '14px 16px 0' }}>
          <Seg
            label="Show"
            value={view}
            onChange={setView}
            options={[
              ['all', 'All dishes'],
              ['alerts', 'Alerts'],
              ['untracked', 'Not tracked'],
            ]}
          />
          <span className="a-grow" />
          <span className="muted" style={{ fontSize: 12.5 }}>
            Opening stock for all:
          </span>
          {[20, 40, 60].map((n) => (
            <button key={n} className="a-btn sm" onClick={() => setAll(n)}>
              {n}
            </button>
          ))}
          <button className="a-btn sm" onClick={() => setAll('')}>
            <RefreshCw size={13} /> Clear
          </button>
        </div>
        <div className="a-table-wrap">
          <table className="a-table">
            <thead>
              <tr>
                <th>Dish</th>
                <th>Opening</th>
                <th className="r">Sold</th>
                <th>Wastage</th>
                <th className="r">Left</th>
                <th>Alert at</th>
                <th>Status</th>
                <th>Sold out switch</th>
              </tr>
            </thead>
            <tbody>
              {shown.map(({ d, left, manual: m, state }) => (
                <tr key={d.id}>
                  <td>
                    <div className="a-dish">
                      {d.image ? (
                        <img className="a-thumb" src={d.image} alt="" loading="lazy" />
                      ) : (
                        <span className="a-thumb" />
                      )}
                      <b>{d.name}</b>
                    </div>
                  </td>
                  <td>
                    <input
                      className="a-in sm"
                      inputMode="numeric"
                      value={rows[d.id].open}
                      placeholder="none"
                      onChange={(e) => upd(d.id, 'open', e.target.value)}
                      aria-label={`Opening stock for ${d.name}`}
                    />
                  </td>
                  <td className="r">{sold[d.id] || 0}</td>
                  <td>
                    <input
                      className="a-in sm"
                      inputMode="numeric"
                      value={rows[d.id].waste}
                      onChange={(e) => upd(d.id, 'waste', e.target.value)}
                      aria-label={`Wastage for ${d.name}`}
                    />
                  </td>
                  <td className="r">
                    <b>{left ?? '—'}</b>
                  </td>
                  <td>
                    <input
                      className="a-in sm"
                      inputMode="numeric"
                      value={rows[d.id].low}
                      onChange={(e) => upd(d.id, 'low', e.target.value)}
                      aria-label={`Low stock alert level for ${d.name}`}
                    />
                  </td>
                  <td>
                    {state === 'out' ? (
                      <Pill tone="bad">Sold out</Pill>
                    ) : state === 'low' ? (
                      <Pill tone="warn">Low</Pill>
                    ) : state === 'ok' ? (
                      <Pill tone="ok">In stock</Pill>
                    ) : (
                      <Pill>Not tracked</Pill>
                    )}
                  </td>
                  <td>
                    <div className="a-row">
                      <Toggle on={m} label={`Mark ${d.name} sold out`} onChange={(v) => manual(d.id, v, d.name)} />
                      {m && <Ban size={14} className="down" aria-hidden="true" />}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <p className="muted" style={{ fontSize: 12, marginTop: 10 }}>
        Left = opening − portions sold on the website today − wastage. Counter and phone sales come from the POS
        integration in production. Opening stock resets each day.
      </p>
    </>
  );
}
