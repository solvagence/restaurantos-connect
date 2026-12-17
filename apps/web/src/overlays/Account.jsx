import { mark, tx, txDate, txPay } from '../i18n/index.js';
import { useState } from 'react';
import {
  Briefcase,
  Calendar,
  Download,
  House,
  KeyRound,
  LogOut,
  Navigation,
  Package,
  Receipt,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { Overlay, RateBox } from '../components/ui.jsx';
import { inr } from '../content/data.js';
import { useNow } from '../lib/hooks.js';
import { initials, lineName, stageLabel, stageOf, tierOf } from '../lib/utils.js';
import { LIVE } from '../lib/live/client.js';
import { exportMe } from '../lib/live/site.js';
import { friendly } from '../lib/live/errors.js';
const BOOKING_LABEL = {
  New: mark('Requested'),
  Requested: mark('Requested'),
  Contacted: mark('In discussion'),
  Quoted: mark('Quote sent'),
  Confirmed: mark('Confirmed'),
  Seated: mark('Seated'),
  Completed: mark('Completed'),
  Cancelled: mark('Cancelled'),
  'No-show': mark('Missed'),
  Lost: mark('Closed'),
};
export function Account({
  user,
  orders,
  onClose,
  onTrack,
  onReorder,
  onSignIn,
  onSignOut,
  onUpdate,
  onInvoice,
  onRate,
  onCancel,
  onDelete,
  openLegal,
  toast,
  initialTab = 'orders',
}) {
  const [confirmDel, setConfirmDel] = useState(false);
  const prefs = {
    wa: true,
    sms: false,
    email: false,
    ...(user?.prefs || {}),
  };
  const exportData = async () => {
    if (LIVE) {
      try {
        const blob = new Blob([JSON.stringify(await exportMe(), null, 2)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'my-imperial-data.json';
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        toast(tx('Your data has been downloaded as JSON.'));
      } catch (e) {
        toast(friendly(e));
      }
      return;
    }
    const data = JSON.stringify(
      {
        profile: {
          ...user,
        },
        orders: orders.filter((o) => o.phone === user.phone),
      },
      null,
      2,
    );
    try {
      await navigator.clipboard.writeText(data);
      toast(tx('Your data has been copied to the clipboard as JSON.'));
    } catch {
      toast(tx('Copy is blocked here. The live build emails your data export.'));
    }
  };
  const [tab, setTab] = useState(initialTab);
  const [edit, setEdit] = useState(false);
  const [nm, setNm] = useState(user?.name || '');
  const now = useNow(5000);
  const mine = user ? orders.filter((o) => !o.phone || o.phone === user.phone) : orders;
  return (
    <Overlay onClose={onClose} kind="drawer" label={tx('My account')}>
      <div className="drawer-head">
        <h2>{user ? tx('My account') : tx('My orders')}</h2>
        <button className="icon-btn" onClick={onClose} aria-label={tx('Close')}>
          <X />
        </button>
      </div>
      {user ? (
        <div className="acct-card">
          <span className="w-av lg">{initials(user.name)}</span>
          <div className="grow">
            {edit ? (
              <div className="row gap6">
                <input
                  className="inline-in"
                  value={nm}
                  onChange={(e) => setNm(e.target.value)}
                  aria-label={tx('Name')}
                />
                <button
                  className="mini solid"
                  onClick={() => {
                    if (nm.trim())
                      onUpdate({
                        name: nm.trim(),
                      });
                    setEdit(false);
                  }}
                >
                  {tx('Save')}{' '}
                </button>
              </div>
            ) : (
              <b>
                {user.name}{' '}
                <button className="link" onClick={() => setEdit(true)}>
                  {tx('Edit')}{' '}
                </button>
              </b>
            )}
            <small>{tx('+91 {0} · {1} member', user.phone, tierOf(user.points)[0])} </small>
          </div>
          <div className="acct-pts">
            <b>{user.points}</b>
            <small>{tx('points')}</small>
          </div>
        </div>
      ) : (
        <div className="acct-guest">
          <p>{tx('Sign in to see orders from any device, save addresses and earn Crown Points.')}</p>
          <button className="btn emerald" onClick={onSignIn}>
            <KeyRound size={15} /> {tx('Sign in or register')}{' '}
          </button>
        </div>
      )}
      {user && (
        <div className="seg four">
          {[
            ['orders', tx('Orders')],
            ['bookings', tx('Bookings')],
            ['addresses', tx('Addresses')],
            ['prefs', tx('Privacy')],
          ].map(([k, l]) => (
            <button key={k} aria-pressed={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
              {l}
            </button>
          ))}
        </div>
      )}
      {user && tab === 'prefs' && (
        <div className="prefs">
          <h3>{tx('Updates you receive')}</h3>
          {[
            ['wa', tx('Order updates on WhatsApp'), tx('Confirmation, rider and delivery messages')],
            ['sms', tx('Offers by SMS'), tx('Occasional deals and festival menus')],
            ['email', tx('Newsletter by email'), tx('New dishes and events')],
          ].map(([k, h, s]) => (
            <label key={k} className="pref">
              <span>
                <b>{h}</b>
                <small>{s}</small>
              </span>
              <input
                type="checkbox"
                role="switch"
                aria-label={h}
                aria-checked={!!prefs[k]}
                checked={!!prefs[k]}
                onChange={(e) => {
                  onUpdate({
                    prefs: {
                      ...prefs,
                      [k]: e.target.checked,
                    },
                  });
                  toast(e.target.checked ? tx('{0}: on', h) : tx('{0}: off', h));
                }}
              />
            </label>
          ))}
          <h3>{tx('Your data (DPDP Act 2023)')}</h3>
          <button className="btn outline block" onClick={exportData}>
            <Download size={15} /> {tx('Copy my data')}{' '}
          </button>
          {!confirmDel ? (
            <button className="btn outline block danger" onClick={() => setConfirmDel(true)}>
              <Trash2 size={15} /> {tx('Delete my account')}{' '}
            </button>
          ) : (
            <div className="confirm" role="alertdialog" aria-label={tx('Confirm account deletion')}>
              <p>
                {tx(
                  'This removes your profile, addresses, bookings and {0} Crown Points from this device. Tax records of past orders are kept as required by law.',
                  user.points,
                )}{' '}
              </p>
              <div className="row gap8">
                <button className="btn outline sm" onClick={() => setConfirmDel(false)}>
                  {tx('Keep account')}{' '}
                </button>
                <button className="btn sm danger-solid" onClick={onDelete}>
                  {tx('Delete permanently')}{' '}
                </button>
              </div>
            </div>
          )}
          <button className="link" onClick={() => openLegal('privacy')}>
            {tx('Read our privacy policy')}{' '}
          </button>
        </div>
      )}
      {(tab === 'orders' || !user) &&
        tab !== 'prefs' &&
        (!mine.length ? (
          <div className="cart-empty">
            <span className="ce-ic">
              <Package size={28} />
            </span>
            <p>{tx('No orders yet. Your history and one-tap reorder will appear here.')}</p>
          </div>
        ) : (
          <div className="orders">
            {mine.map((o) => {
              const s = stageOf(o, now);
              return (
                <div className="ord" key={o.id}>
                  <div className="row between">
                    <b>{o.id}</b>
                    <span className={'pill' + (o.cancelled ? ' bad' : s === 4 ? ' done' : '')}>{stageLabel(o, s)}</span>
                  </div>
                  <small>
                    {txDate(o.at, {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}{' '}
                    · {txPay(o.pm)}
                  </small>
                  <p>{o.items.map((c) => `${c.qty}× ${lineName(c)}`).join(tx(', '))}</p>
                  <div className="row between wrap gap6">
                    <strong>{inr(o.total)}</strong>
                    <div className="row gap6 wrap">
                      <button
                        className="btn outline sm"
                        onClick={() => onInvoice(o)}
                        aria-label={tx('View bill for {0}', o.id)}
                      >
                        <Receipt size={13} /> {tx('Bill')}{' '}
                      </button>
                      {!o.cancelled && s < 4 && (
                        <button className="btn outline sm" onClick={() => onTrack(o.id)}>
                          <Navigation size={13} /> {tx('Track')}{' '}
                        </button>
                      )}
                      {!o.cancelled && s === 0 && (
                        <button className="btn outline sm danger" onClick={() => onCancel(o.id)}>
                          {tx('Cancel')}{' '}
                        </button>
                      )}
                      <button className="btn emerald sm" onClick={() => onReorder(o)}>
                        <RotateCcw size={13} /> {tx('Reorder')}{' '}
                      </button>
                    </div>
                  </div>
                  {!o.cancelled && s === 4 && <RateBox o={o} onRate={onRate} />}
                </div>
              );
            })}
          </div>
        ))}
      {user &&
        tab === 'bookings' &&
        (!user.bookings?.length ? (
          <div className="cart-empty">
            <span className="ce-ic">
              <Calendar size={28} />
            </span>
            <p>{tx('No table or banquet requests yet.')}</p>
          </div>
        ) : (
          <div className="orders">
            {user.bookings.map((b) => (
              <div className="ord" key={b.id}>
                <div className="row between">
                  <b>{b.kind === 'banquet' ? tx('Banquet · {0}', tx(b.type)) : tx('Table booking')}</b>
                  <span className={'pill bk-' + (b.status || 'New').toLowerCase()}>
                    {tx(BOOKING_LABEL[b.status] || 'Requested')}
                  </span>
                </div>
                <small>
                  {b.date}
                  {b.kind === 'table' ? tx(' at {0}', b.time) : ''} {tx('· {0} guests', b.guests)}{' '}
                </small>
                {b.note && <p>{b.note}</p>}
              </div>
            ))}
          </div>
        ))}
      {user &&
        tab === 'addresses' &&
        (!user.addresses?.length ? (
          <div className="cart-empty">
            <span className="ce-ic">
              <House size={28} />
            </span>
            <p>{tx('Addresses you save at checkout appear here.')}</p>
          </div>
        ) : (
          <div className="orders">
            {user.addresses.map((a) => (
              <div className="ord" key={a.id}>
                <div className="row between">
                  <b className="row gap6">
                    {a.label === 'Work' ? <Briefcase size={15} /> : <House size={15} />}
                    {tx(a.label)}
                  </b>
                  <button
                    className="link"
                    onClick={() =>
                      onUpdate({
                        addresses: user.addresses.filter((x) => x.id !== a.id),
                      })
                    }
                  >
                    {tx('Remove')}{' '}
                  </button>
                </div>
                <p>
                  {a.addr}
                  {a.landmark ? `, ${a.landmark}` : ''} · {a.pin}
                </p>
              </div>
            ))}
          </div>
        ))}
      {user && (
        <button className="btn outline block signout" onClick={onSignOut}>
          <LogOut size={15} /> {tx('Sign out')}{' '}
        </button>
      )}
    </Overlay>
  );
}
