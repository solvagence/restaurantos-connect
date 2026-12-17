import { useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Phone, Plus, PartyPopper } from 'lucide-react';
import { useAdmin } from '../main.jsx';
import * as api from '../live.js';
import { Card, Drawer, Empty, Field, Kpi, PageHead, Pill, Tabs } from '../ui.jsx';
import { audit, getUsers, inr, saveUsers } from '../store.js';

const TABLE = ['New', 'Confirmed', 'Seated', 'Completed', 'No-show', 'Cancelled'];
const BANQUET = ['New', 'Contacted', 'Quoted', 'Confirmed', 'Completed', 'Lost'];
const tone = (s) =>
  ['Confirmed', 'Seated', 'Completed'].includes(s)
    ? 'ok'
    : ['Cancelled', 'Lost', 'No-show'].includes(s)
      ? 'bad'
      : s === 'New'
        ? 'gold'
        : 'warn';
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function updateBooking(phone, id, fn) {
  const all = getUsers();
  const u = all[phone];
  if (!u) return;
  u.bookings = (u.bookings || []).map((b) => (b.id === id ? fn({ ...b }) : b));
  saveUsers(all);
}

export function Bookings() {
  const a = useAdmin();
  const { users, staff } = a;
  const [tab, setTab] = useState('calendar');
  const [month, setMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [day, setDay] = useState(a.today);
  const [open, setOpen] = useState(null);
  const [adding, setAdding] = useState(null);
  const all = Object.values(users).flatMap((u) =>
    (u.bookings || []).map((b) => ({ ...b, status: b.status || 'New', guest: u.name || b.name, phone: u.phone })),
  );
  const q = a.q.trim().toLowerCase();
  const list = all.filter((b) => !q || `${b.guest} ${b.phone} ${b.id}`.toLowerCase().includes(q));
  const tables = list
    .filter((b) => b.kind !== 'banquet')
    .sort((x, y) => (x.date + x.time).localeCompare(y.date + y.time));
  const banq = list.filter((b) => b.kind === 'banquet');
  const sel = open && all.find((b) => b.id === open);
  const set = (b, patch, action) => {
    if (a.isLive) return a.run(() => api.patchBooking(b.id, patch), `${b.id}: ${action.toLowerCase()}`);
    updateBooking(b.phone, b.id, (x) => ({ ...x, ...patch, updated: Date.now() }));
    audit(staff, action, b.id, Object.values(patch).join(' · '));
    a.refresh();
    a.toast(`${b.id}: ${action.toLowerCase()}`);
  };

  // calendar grid
  const start = new Date(month);
  start.setDate(1 - ((start.getDay() + 6) % 7));
  const cells = Array.from({ length: 42 }, (_, i) => {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    return d;
  });
  const onDay = (k) => list.filter((b) => b.date === k && !['Cancelled', 'Lost'].includes(b.status));
  const upcoming = all.filter(
    (b) => b.date >= a.today && !['Cancelled', 'Lost', 'Completed', 'No-show'].includes(b.status),
  );
  const pipeValue = banq
    .filter((b) => ['Quoted', 'Confirmed'].includes(b.status))
    .reduce((s, b) => s + (Number(b.quote) || 0), 0);

  return (
    <>
      <PageHead
        eyebrow="Service"
        title="Bookings"
        sub="Table reservations and banquet enquiries from the site, plus phone bookings added here."
      >
        <button
          className="a-btn gold"
          onClick={() =>
            setAdding({
              kind: 'table',
              name: '',
              phone: '',
              date: day,
              time: '20:00',
              guests: 4,
              type: 'Wedding / Walima',
              note: '',
            })
          }
        >
          <Plus size={15} /> Add booking
        </button>
      </PageHead>
      <div className="a-grid g-kpi" style={{ marginBottom: 18 }}>
        <Kpi label="Upcoming" value={upcoming.length} hint="not yet completed" icon={CalendarDays} />
        <Kpi
          label="Awaiting response"
          value={all.filter((b) => b.status === 'New').length}
          hint="call back within the hour"
          icon={Phone}
        />
        <Kpi
          label="Covers today"
          value={onDay(a.today)
            .filter((b) => b.kind !== 'banquet')
            .reduce((s, b) => s + Number(b.guests || 0), 0)}
          hint="table guests booked"
        />
        <Kpi label="Banquet pipeline" value={inr(pipeValue)} hint="quoted or confirmed" icon={PartyPopper} />
      </div>
      <Tabs
        tabs={[
          ['calendar', 'Calendar'],
          ['tables', 'Tables', tables.length],
          ['banquet', 'Banquet pipeline', banq.length],
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === 'calendar' && (
        <div className="a-grid g-21">
          <Card
            title={month.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}
            actions={
              <>
                <button
                  className="a-icon"
                  aria-label="Previous month"
                  onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}
                >
                  <ChevronLeft size={18} />
                </button>
                <button
                  className="a-icon"
                  aria-label="Next month"
                  onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}
                >
                  <ChevronRight size={18} />
                </button>
              </>
            }
          >
            <div className="a-cal">
              {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
                <span className="h" key={d}>
                  {d}
                </span>
              ))}
              {cells.map((d) => {
                const k = ymd(d);
                const evs = onDay(k);
                return (
                  <button
                    key={k}
                    className={
                      (d.getMonth() !== month.getMonth() ? 'out ' : '') +
                      (k === a.today ? 'today ' : '') +
                      (k === day ? 'sel' : '')
                    }
                    onClick={() => setDay(k)}
                    aria-label={`${d.toDateString()}, ${evs.length} bookings`}
                    aria-pressed={k === day}
                  >
                    <b>{d.getDate()}</b>
                    {evs.filter((b) => b.kind !== 'banquet').length > 0 && (
                      <span className="ev">{evs.filter((b) => b.kind !== 'banquet').length} tables</span>
                    )}
                    {evs.filter((b) => b.kind === 'banquet').length > 0 && (
                      <span className="ev bq">{evs.filter((b) => b.kind === 'banquet').length} banquet</span>
                    )}
                  </button>
                );
              })}
            </div>
          </Card>
          <Card
            title={new Date(day + 'T00:00').toLocaleDateString('en-IN', {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
            })}
            sub="Bookings on this day"
          >
            {onDay(day).length ? (
              <ul className="a-list">
                {onDay(day)
                  .sort((x, y) => (x.time || '').localeCompare(y.time || ''))
                  .map((b) => (
                    <li key={b.id}>
                      <div className="a-grow">
                        <b>
                          {b.time || 'All day'} · {b.guest}
                        </b>
                        <small>
                          {b.kind === 'banquet' ? b.type : 'Table'} · {b.guests} guests
                        </small>
                      </div>
                      <Pill tone={tone(b.status)}>{b.status}</Pill>
                      <button className="a-btn xs" onClick={() => setOpen(b.id)}>
                        Open
                      </button>
                    </li>
                  ))}
              </ul>
            ) : (
              <Empty icon={CalendarDays} title="Nothing booked" />
            )}
          </Card>
        </div>
      )}
      {tab === 'tables' && (
        <Card pad={false}>
          {tables.length ? (
            <div className="a-table-wrap">
              <table className="a-table">
                <thead>
                  <tr>
                    <th>Booking</th>
                    <th>When</th>
                    <th>Guest</th>
                    <th className="r">Guests</th>
                    <th>Note</th>
                    <th>Status</th>
                    <th>
                      <span className="sr">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {tables.map((b) => (
                    <tr key={b.id}>
                      <td>{b.id}</td>
                      <td>
                        {b.date} {b.time}
                      </td>
                      <td>
                        {b.guest}
                        <br />
                        <small className="muted">{b.phone}</small>
                      </td>
                      <td className="r">{b.guests}</td>
                      <td>
                        <small>{b.note}</small>
                      </td>
                      <td>
                        <select
                          className="a-in"
                          value={b.status}
                          onChange={(e) =>
                            set(b, { status: e.target.value }, 'Booking ' + e.target.value.toLowerCase())
                          }
                          aria-label={`Status of ${b.id}`}
                        >
                          {TABLE.map((s) => (
                            <option key={s}>{s}</option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <button className="a-btn xs" onClick={() => setOpen(b.id)}>
                          Open
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty icon={CalendarDays} title="No table bookings yet" />
          )}
        </Card>
      )}
      {tab === 'banquet' && (
        <div
          className="a-kanban"
          role="region"
          aria-label="Banquet pipeline"

          style={{ gridTemplateColumns: 'repeat(6, minmax(210px, 1fr))' }}
        >
          {BANQUET.map((s) => {
            const items = banq.filter((b) => b.status === s);
            return (
              <section className="a-col" key={s} aria-label={s}>
                <header>
                  {s} <i>{items.length}</i>
                </header>
                {items.map((b) => (
                  <button className="a-ticket" key={b.id} onClick={() => setOpen(b.id)}>
                    <span className="top">
                      <span>{b.guest}</span>
                    </span>
                    <small>
                      {b.type} · {b.guests} guests
                    </small>
                    <small>{b.date}</small>
                    {b.quote && <b>{inr(b.quote)}</b>}
                  </button>
                ))}
              </section>
            );
          })}
        </div>
      )}
      {sel && <BookingDrawer b={sel} onClose={() => setOpen(null)} set={set} />}
      {adding && <AddBooking f={adding} setF={setAdding} onClose={() => setAdding(null)} />}
    </>
  );
}

function BookingDrawer({ b, onClose, set }) {
  const flow = b.kind === 'banquet' ? BANQUET : TABLE;
  const [quote, setQuote] = useState(b.quote || '');
  const [advance, setAdvance] = useState(b.advance || '');
  const [note, setNote] = useState(b.staffNote || '');
  return (
    <Drawer
      title={b.kind === 'banquet' ? `${b.type}` : 'Table booking'}
      sub={`${b.id} · ${b.guest} · ${b.phone}`}
      onClose={onClose}
    >
      <div className="a-bill">
        <div>
          <span>Date</span>
          <b>
            {b.date} {b.kind !== 'banquet' ? b.time : ''}
          </b>
        </div>
        <div>
          <span>Guests</span>
          <b>{b.guests}</b>
        </div>
        <div>
          <span>Requested</span>
          <span>{b.at ? new Date(b.at).toLocaleString('en-IN') : '—'}</span>
        </div>
        {b.note && (
          <div>
            <span>Guest note</span>
            <span>{b.note}</span>
          </div>
        )}
      </div>
      <p className="a-sec">Status</p>
      <div className="a-chips">
        {flow.map((s) => (
          <button
            key={s}
            className="a-chip"
            aria-pressed={b.status === s}
            onClick={() => set(b, { status: s }, 'Booking ' + s.toLowerCase())}
          >
            {s}
          </button>
        ))}
      </div>
      <p className="muted" style={{ fontSize: 12, marginTop: 8 }}>
        The guest sees the updated status in their account on the site.
      </p>
      {b.kind === 'banquet' && (
        <>
          <p className="a-sec">Quote</p>
          <div className="a-form">
            <Field label="Quoted amount (₹)">
              {(id) => <input id={id} type="number" min="0" value={quote} onChange={(e) => setQuote(e.target.value)} />}
            </Field>
            <Field label="Advance received (₹)">
              {(id) => (
                <input id={id} type="number" min="0" value={advance} onChange={(e) => setAdvance(e.target.value)} />
              )}
            </Field>
            <div className="a-field wide">
              <button
                className="a-btn gold sm"
                style={{ justifySelf: 'start' }}
                onClick={() =>
                  set(
                    b,
                    {
                      quote: Number(quote) || '',
                      advance: Number(advance) || '',
                      ...(b.status === 'New' || b.status === 'Contacted' ? { status: 'Quoted' } : {}),
                    },
                    'Updated banquet quote',
                  )
                }
              >
                Save quote
              </button>
            </div>
          </div>
        </>
      )}
      <p className="a-sec">Staff note</p>
      <div className="a-row">
        <input
          className="a-in a-grow"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={200}
          aria-label="Staff note"
          placeholder="Table number, decor, menu choices"
        />
        <button
          className="a-btn sm"
          disabled={note === (b.staffNote || '')}
          onClick={() => set(b, { staffNote: note }, 'Saved booking note')}
        >
          Save
        </button>
      </div>
      <p className="a-sec">Contact</p>
      <a className="a-btn sm" href={`tel:+91${b.phone}`}>
        <Phone size={14} /> Call {b.guest.split(' ')[0]}
      </a>
    </Drawer>
  );
}

function AddBooking({ f, setF, onClose }) {
  const a = useAdmin();
  const [err, setErr] = useState('');
  const up = (k, v) => setF({ ...f, [k]: v });
  return (
    <Drawer
      title="Add a booking"
      sub="For phone and walk-in bookings. The guest's account is created or updated by mobile number."
      onClose={onClose}
      foot={
        <>
          {err && (
            <span className="a-err a-grow" role="alert" style={{ margin: 0 }}>
              {err}
            </span>
          )}
          <button
            className="a-btn gold"
            onClick={() => {
              if (!f.name.trim() || !/^[6-9]\d{9}$/.test(f.phone) || !f.date)
                return setErr('Name, a valid 10-digit mobile and a date are needed.');
              if (a.isLive)
                return a
                  .run(
                    () =>
                      api.addBooking({
                        kind: f.kind,
                        name: f.name.trim(),
                        phone: f.phone,
                        date: f.date,
                        time: f.time || '',
                        guests: +f.guests,
                        type: f.kind === 'banquet' ? f.type : null,
                        note: f.note || '',
                      }),
                    'Booking added',
                  )
                  .then((ok) => ok && onClose());
              const all = getUsers();
              const u = all[f.phone] || {
                name: f.name.trim(),
                phone: f.phone,
                points: 0,
                addresses: [],
                bookings: [],
                joined: Date.now(),
              };
              const b = {
                ...f,
                name: f.name.trim(),
                id: 'BK-' + Math.floor(1000 + Math.random() * 8999),
                at: Date.now(),
                status: 'Confirmed',
                source: 'Phone',
              };
              u.bookings = [b, ...(u.bookings || [])].slice(0, 20);
              all[f.phone] = u;
              saveUsers(all);
              audit(a.staff, 'Added booking', b.id, `${b.kind} · ${b.date}`);
              a.refresh();
              a.toast('Booking added');
              onClose();
            }}
          >
            Save booking
          </button>
        </>
      }
    >
      <div className="a-form">
        <Field label="Type">
          {(id) => (
            <select id={id} value={f.kind} onChange={(e) => up('kind', e.target.value)}>
              <option value="table">Table</option>
              <option value="banquet">Banquet</option>
            </select>
          )}
        </Field>
        <Field label="Guests">
          {(id) => (
            <input id={id} type="number" min="1" value={f.guests} onChange={(e) => up('guests', e.target.value)} />
          )}
        </Field>
        <Field label="Name">
          {(id) => <input id={id} value={f.name} onChange={(e) => up('name', e.target.value)} />}
        </Field>
        <Field label="Mobile">
          {(id) => (
            <input
              id={id}
              inputMode="numeric"
              maxLength={10}
              value={f.phone}
              onChange={(e) => up('phone', e.target.value.replace(/\D/g, ''))}
            />
          )}
        </Field>
        <Field label="Date">
          {(id) => <input id={id} type="date" value={f.date} onChange={(e) => up('date', e.target.value)} />}
        </Field>
        <Field label="Time">
          {(id) => <input id={id} type="time" value={f.time} onChange={(e) => up('time', e.target.value)} />}
        </Field>
        {f.kind === 'banquet' && (
          <Field label="Occasion" wide>
            {(id) => (
              <select id={id} value={f.type} onChange={(e) => up('type', e.target.value)}>
                {['Wedding / Walima', 'Engagement', 'Birthday', 'Corporate dinner', 'Other'].map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            )}
          </Field>
        )}
        <Field label="Note" wide>
          {(id) => <input id={id} value={f.note} onChange={(e) => up('note', e.target.value)} />}
        </Field>
      </div>
    </Drawer>
  );
}
