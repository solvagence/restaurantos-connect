import { useMemo, useState } from 'react';
import { Ban, Crown, Download, Send, ShieldCheck, Users } from 'lucide-react';
import { useAdmin } from '../main.jsx';
import * as api from '../live.js';
import { Card, Drawer, Empty, Field, Kpi, PageHead, Pill, Seg, Tabs, fmtDT, fmtDate } from '../ui.jsx';
import { MODE, audit, can, download, getUsers, inr, read, saveUsers, toCSV, write } from '../store.js';

const SEGMENTS = [
  ['all', 'All'],
  ['vip', 'VIP'],
  ['loyal', 'Loyal'],
  ['regular', 'Regular'],
  ['new', 'New'],
  ['risk', 'At risk'],
  ['lead', 'No orders yet'],
];
const SEG_LABEL = Object.fromEntries(SEGMENTS);
const tier = (p) => (p >= 1500 ? 'Imperial' : p >= 500 ? 'Gold' : 'Silver');

export function Customers() {
  const a = useAdmin();
  const { users, history, sampleOn, staff } = a;
  const [tab, setTab] = useState('guests');
  const [seg, setSeg] = useState('all');
  const [open, setOpen] = useState(null);
  const [now] = useState(() => Date.now());

  const guests = useMemo(() => {
    const by = {};
    history.forEach((o) => {
      if (!o.phone) return;
      const g = (by[o.phone] = by[o.phone] || {
        phone: o.phone,
        name: o.name,
        n: 0,
        spend: 0,
        last: 0,
        first: Infinity,
        sample: !!o.sample,
        orders: [],
      });
      if (o.cancelled) return;
      g.n += 1;
      g.spend += o.total || 0;
      g.last = Math.max(g.last, o.at);
      g.first = Math.min(g.first, o.at);
      if (!o.sample) g.orders.push(o);
    });
    Object.values(users)
      .filter((u) => !u.guestOnly)
      .forEach((u) => {
        const g = (by[u.phone] = by[u.phone] || {
          phone: u.phone,
          n: 0,
          spend: 0,
          last: 0,
          first: u.joined || now,
          orders: [],
        });
        Object.assign(g, {
          name: u.name || g.name,
          user: u,
          sample: false,
          points: u.points || 0,
          blocked: !!u.blocked,
          tags: u.tags || [],
        });
      });
    const list = Object.values(by).filter((g) => sampleOn || !g.sample);
    const spends = list.map((g) => g.spend).sort((x, y) => y - x);
    const vipCut = spends[Math.max(0, Math.floor(spends.length * 0.1) - 1)] || Infinity;
    list.forEach((g) => {
      g.seg =
        g.n === 0
          ? 'lead'
          : g.n >= 2 && now - g.last > 30 * 86400000
            ? 'risk'
            : g.spend >= vipCut && g.n >= 3
              ? 'vip'
              : g.n >= 5
                ? 'loyal'
                : g.n >= 2
                  ? 'regular'
                  : 'new';
    });
    return list.sort((x, y) => y.last - x.last);
  }, [history, users, sampleOn, now]);

  const q = a.q.trim().toLowerCase();
  const shown = guests.filter(
    (g) => (seg === 'all' || g.seg === seg) && (!q || `${g.name} ${g.phone}`.toLowerCase().includes(q)),
  );
  const count = (k) => guests.filter((g) => g.seg === k).length;
  const sel = open && guests.find((g) => g.phone === open);
  const ltv = guests.filter((g) => g.n).reduce((s, g) => s + g.spend, 0) / (guests.filter((g) => g.n).length || 1);

  return (
    <>
      <PageHead
        eyebrow="Service"
        title="Guests"
        sub="Profiles, order history, Crown Points and segments. Accounts come from sign-ins and orders on the site."
      >
        {can(staff, 'points') && (
          <button
            className="a-btn"
            onClick={() => {
              download(
                `imperial-guests-${a.today}.csv`,
                toCSV(
                  shown.map((g) => ({
                    name: g.name,
                    phone: g.phone,
                    segment: SEG_LABEL[g.seg],
                    orders: g.n,
                    spend: Math.round(g.spend),
                    last_order: g.last ? new Date(g.last).toISOString().slice(0, 10) : '',
                    points: g.points ?? '',
                    sample: g.sample ? 'yes' : '',
                  })),
                ),
              );
              audit(staff, 'Exported guests CSV', '', `${shown.length} rows`);
            }}
          >
            <Download size={15} /> CSV
          </button>
        )}
      </PageHead>
      <div className="a-grid g-kpi" style={{ marginBottom: 18 }}>
        <Kpi label="Guests" value={guests.length} hint={`${Object.keys(users).length} with accounts`} icon={Users} />
        <Kpi
          label="VIP and loyal"
          value={count('vip') + count('loyal')}
          hint="5+ orders or top 10% spend"
          icon={Crown}
        />
        <Kpi label="At risk" value={count('risk')} hint="repeat guests, quiet 30+ days" />
        <Kpi label="Average lifetime spend" value={inr(ltv)} hint="per ordering guest" />
      </div>
      <Tabs
        tabs={[
          ['guests', 'Guest list', guests.length],
          ['campaigns', 'Campaigns', read('campaigns', []).length],
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === 'guests' ? (
        <Card pad={false}>
          <div className="a-toolbar" style={{ padding: '14px 16px 0' }}>
            <Seg
              label="Segment"
              value={seg}
              onChange={setSeg}
              options={SEGMENTS.map(([k, l]) => [k, k === 'all' ? l : `${l} ${count(k)}`])}
            />
          </div>
          {shown.length ? (
            <div className="a-table-wrap">
              <table className="a-table">
                <thead>
                  <tr>
                    <th>Guest</th>
                    <th>Segment</th>
                    <th className="r">Orders</th>
                    <th className="r">Spend</th>
                    <th>Last order</th>
                    <th className="r">Crown Points</th>
                    <th>Account</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.slice(0, 200).map((g) => (
                    <tr
                      key={g.phone}
                      onClick={() => !g.sample && setOpen(g.phone)}
                      style={{ cursor: g.sample ? 'default' : 'pointer' }}
                    >
                      <td>
                        <b>{g.name}</b>
                        <br />
                        <small className="muted">{g.sample ? g.phone.replace(/\d{6}$/, '••••••') : g.phone}</small>
                      </td>
                      <td>
                        <Pill
                          tone={g.seg === 'vip' ? 'dark' : g.seg === 'loyal' ? 'gold' : g.seg === 'risk' ? 'warn' : ''}
                        >
                          {SEG_LABEL[g.seg]}
                        </Pill>
                      </td>
                      <td className="r">{g.n}</td>
                      <td className="r">{inr(g.spend)}</td>
                      <td>{g.last ? fmtDate(g.last) : '—'}</td>
                      <td className="r">{g.points ?? '—'}</td>
                      <td>
                        {g.sample ? (
                          <Pill>Sample</Pill>
                        ) : g.blocked ? (
                          <Pill tone="bad">On hold</Pill>
                        ) : g.user ? (
                          <button className="a-btn xs" onClick={() => setOpen(g.phone)}>
                            Open
                          </button>
                        ) : (
                          <Pill>Guest checkout</Pill>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty icon={Users} title="No guests in this segment" />
          )}
        </Card>
      ) : (
        <Campaigns guests={guests} />
      )}
      {sel && <GuestDrawer g={sel} onClose={() => setOpen(null)} />}
    </>
  );
}

function GuestDrawer({ g, onClose }) {
  const a = useAdmin();
  const { staff } = a;
  const u = g.user;
  const [delta, setDelta] = useState('');
  const [why, setWhy] = useState('Goodwill');
  const [note, setNote] = useState(u?.staffNote || '');
  const update = (fn, action, detail) => {
    if (a.isLive) {
      const next = fn({ ...u, pointsLog: [] });
      const call =
        action === 'Adjusted points'
          ? () => api.points(u.id, next.points - u.points, next.pointsLog[0]?.why || 'Adjustment')
          : () =>
              api.patchGuest(
                u.id,
                action === 'Saved guest note' ? { staffNote: next.staffNote } : { blocked: next.blocked },
              );
      return a.run(call, action);
    }
    const all = getUsers();
    if (!all[g.phone]) return;
    all[g.phone] = fn({ ...all[g.phone] });
    saveUsers(all);
    audit(staff, action, g.name, detail);
    a.refresh();
    a.toast(action);
  };
  return (
    <Drawer
      title={g.name}
      sub={`${g.phone} · ${SEG_LABEL[g.seg]} · guest since ${g.first === Infinity ? 'today' : fmtDate(g.first, { month: 'short', year: 'numeric' })}`}
      onClose={onClose}
      wide
    >
      <div className="a-grid g-kpi">
        <div className="a-kpi">
          <div className="a-kpi-top">Orders</div>
          <b>{g.n}</b>
        </div>
        <div className="a-kpi">
          <div className="a-kpi-top">Lifetime spend</div>
          <b>{inr(g.spend)}</b>
        </div>
        <div className="a-kpi">
          <div className="a-kpi-top">Crown Points</div>
          <b>{u ? u.points : '—'}</b>
          <small>{u ? tier(u.points) + ' tier' : 'No account'}</small>
        </div>
      </div>
      {u && (
        <>
          {can(staff, 'points') && (
            <>
              <p className="a-sec">Adjust Crown Points</p>
              <div className="a-form">
                <Field label="Points (use minus to deduct)">
                  {(id) => <input id={id} type="number" value={delta} onChange={(e) => setDelta(e.target.value)} />}
                </Field>
                <Field label="Reason">
                  {(id) => (
                    <select id={id} value={why} onChange={(e) => setWhy(e.target.value)}>
                      <option>Goodwill</option>
                      <option>Service recovery</option>
                      <option>Correction</option>
                      <option>Birthday</option>
                    </select>
                  )}
                </Field>
                <div className="a-field wide">
                  <button
                    className="a-btn gold sm"
                    style={{ justifySelf: 'start' }}
                    disabled={!Number(delta) || u.points + Number(delta) < 0}
                    onClick={() => {
                      const d = Math.round(Number(delta));
                      update(
                        (x) => ({
                          ...x,
                          points: x.points + d,
                          pointsLog: [{ at: Date.now(), d, why, by: staff.name }, ...(x.pointsLog || [])].slice(0, 30),
                        }),
                        'Adjusted points',
                        `${d > 0 ? '+' : ''}${d} · ${why}`,
                      );
                      setDelta('');
                    }}
                  >
                    Apply
                  </button>
                </div>
              </div>
              {!!u.pointsLog?.length && (
                <ul className="a-list">
                  {u.pointsLog.slice(0, 5).map((l) => (
                    <li key={l.at}>
                      <div className="a-grow">
                        <b>
                          {l.d > 0 ? '+' : ''}
                          {l.d} points
                        </b>
                        <small>
                          {l.why} · {l.by} · {fmtDT(l.at)}
                        </small>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
          <p className="a-sec">Staff note</p>
          <div className="a-row">
            <input
              className="a-in a-grow"
              value={note}
              maxLength={160}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Preferences, allergies they told us about, seating"
              aria-label="Staff note"
            />
            <button
              className="a-btn sm"
              disabled={note === (u.staffNote || '')}
              onClick={() => update((x) => ({ ...x, staffNote: note }), 'Saved guest note')}
            >
              Save
            </button>
          </div>
          {can(staff, 'block') && (
            <>
              <p className="a-sec">Account</p>
              <div className="a-row">
                {u.blocked ? (
                  <button
                    className="a-btn ok sm"
                    onClick={() => update((x) => ({ ...x, blocked: false }), 'Released account hold')}
                  >
                    <ShieldCheck size={14} /> Release hold
                  </button>
                ) : (
                  <button
                    className="a-btn danger sm"
                    onClick={() => update((x) => ({ ...x, blocked: true }), 'Put account on hold')}
                  >
                    <Ban size={14} /> Put on hold
                  </button>
                )}
                <span className="muted" style={{ fontSize: 12.5 }}>
                  An account on hold cannot place online orders and is asked to call the restaurant.
                </span>
              </div>
            </>
          )}
          {!!u.addresses?.length && (
            <>
              <p className="a-sec">Saved addresses</p>
              <ul className="a-list">
                {u.addresses.map((ad) => (
                  <li key={ad.id || ad.addr}>
                    <div>
                      <b>{ad.label || 'Address'}</b>
                      <small>
                        {ad.addr}
                        {ad.landmark ? `, ${ad.landmark}` : ''} {ad.pin}
                      </small>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
      <p className="a-sec">Recent orders</p>
      {g.orders.length ? (
        <ul className="a-list">
          {g.orders.slice(0, 8).map((o) => (
            <li key={o.id}>
              <div className="a-grow">
                <b>
                  {o.id} · {inr(o.total)}
                </b>
                <small>
                  {fmtDT(o.at)} · {MODE[o.mode] || 'Delivery'} · {o.items.reduce((s, c) => s + c.qty, 0)} items
                </small>
              </div>
              {o.cancelled && <Pill tone="bad">Cancelled</Pill>}
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">No orders yet.</p>
      )}
    </Drawer>
  );
}

function Campaigns({ guests }) {
  const a = useAdmin();
  const { staff } = a;
  const [seg, setSeg] = useState('risk');
  const [channel, setChannel] = useState('WhatsApp');
  const [msg, setMsg] = useState(
    'Hi {name}, we miss you at Imperial Biryani. Use IMPERIAL10 for 10% off your next dum biryani this week.',
  );
  const list = read('campaigns', []);
  const audience = guests.filter((g) => !g.sample && !g.blocked && (seg === 'all' || g.seg === seg));
  const sampleSize = guests.filter((g) => g.sample && (seg === 'all' || g.seg === seg)).length;
  const first = audience[0]?.name?.split(' ')[0] || 'Aman';
  return (
    <div className="a-grid g-2">
      <Card title="New campaign" sub="Reaches guests with accounts who have not been put on hold.">
        <div className="a-form">
          <Field label="Audience">
            {(id) => (
              <select id={id} value={seg} onChange={(e) => setSeg(e.target.value)}>
                {SEGMENTS.map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label="Channel">
            {(id) => (
              <select id={id} value={channel} onChange={(e) => setChannel(e.target.value)}>
                <option>WhatsApp</option>
                <option>SMS</option>
              </select>
            )}
          </Field>
          <Field label="Message" wide hint={`${msg.length}/300 · {name} becomes the guest's first name`}>
            {(id) => <textarea id={id} value={msg} maxLength={300} onChange={(e) => setMsg(e.target.value)} />}
          </Field>
        </div>
        <p className="a-sec">Preview</p>
        <p className="a-sample-note" style={{ background: '#e7f7ee', borderColor: '#8fd1a9', color: '#14532d' }}>
          <span>{msg.replace(/\{name\}/g, first)}</span>
        </p>
        <div className="a-row between">
          <span>
            <b>{audience.length}</b> real guests in this audience
            {sampleSize ? ` (plus ${sampleSize} sample guests, not messaged)` : ''}
          </span>
          <button
            className="a-btn gold"
            disabled={!audience.length || !msg.trim()}
            onClick={() => {
              if (a.isLive) return a.run(() => api.campaign({ seg, channel, msg }), 'Campaign queued');
              write(
                'campaigns',
                [
                  { id: Date.now(), at: Date.now(), seg, channel, msg, n: audience.length, by: staff.name },
                  ...list,
                ].slice(0, 30),
              );
              audit(staff, 'Queued campaign', SEG_LABEL[seg], `${channel} · ${audience.length} guests`);
              a.refresh();
              a.toast('Campaign queued');
            }}
          >
            <Send size={15} /> Queue campaign
          </button>
        </div>
        <p className="muted" style={{ fontSize: 12, marginTop: 12 }}>
          Sending runs through the WhatsApp Business or SMS provider in production, only to guests who opted in to
          updates, with an opt-out in every message.
        </p>
      </Card>
      <Card title="Campaign history">
        {list.length ? (
          <ul className="a-list">
            {list.map((c) => (
              <li key={c.id}>
                <div className="a-grow">
                  <b>
                    {SEG_LABEL[c.seg]} · {c.channel} · {c.n} guests
                  </b>
                  <small>
                    {fmtDT(c.at)} · {c.by}
                  </small>
                  <small>{c.msg}</small>
                </div>
                <Pill tone="gold">Queued</Pill>
              </li>
            ))}
          </ul>
        ) : (
          <Empty icon={Send} title="No campaigns yet" />
        )}
      </Card>
    </div>
  );
}
