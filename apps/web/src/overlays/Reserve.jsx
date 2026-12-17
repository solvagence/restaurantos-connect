import { tx } from '../i18n/index.js';
import { useState } from 'react';
import { BadgeCheck, Minus, Plus, Users, Utensils, X } from 'lucide-react';
import { Overlay } from '../components/ui.jsx';
import { validPhone } from '../lib/utils.js';
export function Reserve({ kind, preset, onClose, onBooked, user, findUser }) {
  const [k, setK] = useState(kind);
  const [today] = useState(() => new Date().toISOString().slice(0, 10));
  const [f, setF] = useState({
    name: user?.name || '',
    phone: user?.phone || '',
    date: preset?.date || '',
    time: '20:00',
    guests: preset?.guests || (kind === 'banquet' ? 150 : 4),
    type: 'Wedding / Walima',
    note: '',
  });
  const [err, setErr] = useState('');
  const recog = !user && validPhone(f.phone) ? findUser(f.phone) : null;
  // returning guest recognised by phone: fill their name as they finish typing the number
  const onPhone = (phone) =>
    setF((x) => {
      const u = !user && validPhone(phone) ? findUser(phone) : null;
      return {
        ...x,
        phone,
        name: x.name || u?.name || '',
      };
    });
  const submit = (e) => {
    e.preventDefault();
    if (!f.name.trim() || !validPhone(f.phone) || !f.date)
      return setErr(tx('Please add your name, a valid 10-digit mobile number and a date.'));
    if (k === 'table' && (+f.guests < 1 || +f.guests > 30))
      return setErr(tx('For more than 30 guests, please use a banquet enquiry.'));
    onBooked({
      ...f,
      kind: k,
      id: 'BK-' + Math.floor(1000 + Math.random() * 8999),
      at: Date.now(),
    });
  };
  return (
    <Overlay onClose={onClose} label={tx('Reservation')}>
      <form className="reserve" onSubmit={submit} noValidate>
        <button type="button" className="icon-btn close" onClick={onClose} aria-label={tx('Close')}>
          <X />
        </button>
        <div className="seg">
          {[
            ['table', Utensils, tx('Book a table')],
            ['banquet', Users, tx('Banquet enquiry')],
          ].map(([x, I, l]) => (
            <button
              type="button"
              key={x}
              className={k === x ? 'on' : ''}
              onClick={() => {
                setK(x);
                setF((y) => ({
                  ...y,
                  guests: x === 'banquet' ? 150 : 4,
                }));
              }}
            >
              <I size={16} />
              {l}
            </button>
          ))}
        </div>
        <h2>{k === 'banquet' ? tx('Celebrate the Imperial way') : tx('Reserve your table')}</h2>
        <p className="muted">
          {k === 'banquet'
            ? tx(
                'Weddings, walimas, engagements, birthdays and corporate dinners, with custom Mughlai menus and décor.',
              )
            : tx('Family dining from Mughlai to Mandi. We confirm every booking by SMS.')}
        </p>
        {user ? (
          <p className="recog">
            <BadgeCheck size={16} /> {tx('Booking as {0}, +91 {1}', user.name, user.phone)}{' '}
          </p>
        ) : (
          recog && (
            <p className="recog">
              <BadgeCheck size={16} />{' '}
              {tx('Welcome back, {0}. We’ve filled in your name.', recog.name.split(' ')[0])}{' '}
            </p>
          )
        )}
        <div className="form">
          <label>
            {tx('Mobile')}{' '}
            <div className="ph">
              <span>+91</span>
              <input
                inputMode="numeric"
                maxLength={10}
                disabled={!!user}
                value={f.phone}
                onChange={(e) => onPhone(e.target.value.replace(/\D/g, ''))}
                autoComplete="tel-national"
              />
            </div>
          </label>
          <label>
            {tx('Name')}{' '}
            <input
              value={f.name}
              onChange={(e) =>
                setF({
                  ...f,
                  name: e.target.value,
                })
              }
              autoComplete="name"
            />
          </label>
          <label>
            {tx('Date')}{' '}
            <input
              type="date"
              min={today}
              value={f.date}
              onChange={(e) =>
                setF({
                  ...f,
                  date: e.target.value,
                })
              }
            />
          </label>
          {k === 'table' ? (
            <label>
              {tx('Time')}{' '}
              <select
                value={f.time}
                onChange={(e) =>
                  setF({
                    ...f,
                    time: e.target.value,
                  })
                }
              >
                {['12:30', '13:30', '14:30', '19:00', '20:00', '21:00', '22:00'].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
          ) : (
            <label>
              {tx('Occasion')}{' '}
              <select
                value={f.type}
                onChange={(e) =>
                  setF({
                    ...f,
                    type: e.target.value,
                  })
                }
              >
                <option value="Wedding / Walima">{tx('Wedding / Walima')}</option>
                <option value="Engagement">{tx('Engagement')}</option>
                <option value="Birthday">{tx('Birthday')}</option>
                <option value="Corporate dinner">{tx('Corporate dinner')}</option>
                <option value="Other">{tx('Other')}</option>
              </select>
            </label>
          )}
          <label className="full">
            {tx('Guests')}{' '}
            <div className="guests">
              <button
                type="button"
                onClick={() =>
                  setF({
                    ...f,
                    guests: Math.max(1, +f.guests - (k === 'banquet' ? 25 : 1)),
                  })
                }
                aria-label={tx('Fewer guests')}
              >
                <Minus size={15} />
              </button>
              <input
                type="number"
                min={1}
                value={f.guests}
                onChange={(e) =>
                  setF({
                    ...f,
                    guests: e.target.value,
                  })
                }
                aria-label={tx('Guests')}
              />
              <button
                type="button"
                onClick={() =>
                  setF({
                    ...f,
                    guests: +f.guests + (k === 'banquet' ? 25 : 1),
                  })
                }
                aria-label={tx('More guests')}
              >
                <Plus size={15} />
              </button>
            </div>
          </label>
          <label className="full">
            {tx('Notes')}{' '}
            <textarea
              rows={2}
              value={f.note}
              onChange={(e) =>
                setF({
                  ...f,
                  note: e.target.value,
                })
              }
              placeholder={
                k === 'banquet'
                  ? tx('Menu preferences, décor, budget per plate…')
                  : tx('Occasion, high chair, seating preference…')
              }
            />
          </label>
        </div>
        {err && (
          <p className="err" role="alert">
            {err}
          </p>
        )}
        <button className="btn emerald lg block">{k === 'banquet' ? tx('Send enquiry') : tx('Request table')}</button>
      </form>
    </Overlay>
  );
}
