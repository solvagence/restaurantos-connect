import { SLOT, tx, txParts, txn } from '../i18n/index.js';
import { useState } from 'react';
import {
  ArrowRight,
  Award,
  BadgeCheck,
  Bell,
  Bike,
  Briefcase,
  CircleAlert,
  CreditCard,
  House,
  Landmark,
  Package,
  Plus,
  ShieldCheck,
  Smartphone,
  Store,
  User,
  Utensils,
  Wallet,
  X,
} from 'lucide-react';
import { Overlay } from '../components/ui.jsx';
import { LIMITS, LOYALTY, OPS, inr, serviceable } from '../content/data.js';
import { lineName, validPhone } from '../lib/utils.js';
import { LIVE } from '../lib/live/client.js';
export function Checkout({
  totals,
  cart,
  onClose,
  onPlaced,
  mode,
  setMode,
  user,
  findUser,
  onRecognise,
  status,
  openLegal,
}) {
  const [step, setStep] = useState(1);
  const addrs = user?.addresses || [];
  const [addrId, setAddrId] = useState(addrs[0]?.id || 'new');
  const [f, setFRaw] = useState(() => ({
    name: user?.name || '',
    phone: user?.phone || '',
    addr: addrs[0]?.addr || '',
    landmark: addrs[0]?.landmark || '',
    pin: addrs[0]?.pin || '',
    slot: status.open ? 'ASAP' : 'Tomorrow 1:00 PM',
    note: '',
    label: 'Home',
    save: true,
    wa: true,
  }));
  const [pm, setPmRaw] = useState('upi');
  const [upiApp, setUpiAppRaw] = useState('gpay');
  const [upiId, setUpiIdRaw] = useState('');
  const [card, setCardRaw] = useState({
    no: '',
    exp: '',
    cvv: '',
  });
  const [tip, setTip] = useState(0);
  const [usePts, setUsePts] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const redeemParts = txParts('{0} to redeem them.', SLOT);
  const agreeParts = txParts('By placing this order you agree to our {0} and {1}.', SLOT, SLOT);
  // every edit clears the previous validation message
  const clearing = (set) => (v) => {
    setErr('');
    set(v);
  };
  const setF = clearing(setFRaw);
  const setPm = clearing(setPmRaw);
  const setUpiApp = clearing(setUpiAppRaw);
  const setUpiId = clearing(setUpiIdRaw);
  const setCard = clearing(setCardRaw);
  // returning customer auto-detected from the mobile number typed at checkout
  const recog = !user && validPhone(f.phone) ? findUser(f.phone) : null;
  const onPhone = (phone) =>
    setF((x) => {
      const u = !user && validPhone(phone) ? findUser(phone) : null;
      const a = u?.addresses?.[0];
      return u
        ? {
            ...x,
            phone,
            name: x.name || u.name,
            addr: x.addr || a?.addr || '',
            landmark: x.landmark || a?.landmark || '',
            pin: x.pin || a?.pin || '',
          }
        : {
            ...x,
            phone,
          };
    });
  const pickAddr = (a) => {
    setAddrId(a ? a.id : 'new');
    setF({
      ...f,
      addr: a?.addr || '',
      landmark: a?.landmark || '',
      pin: a?.pin || '',
      label: a?.label || 'Home',
    });
  };
  const who = user || recog;
  const base = mode === 'delivery' ? totals.total : totals.total - totals.del;
  const maxRedeem = who
    ? Math.min(who.points, Math.floor(((totals.sub - totals.disc) * LOYALTY.redeemCapPct) / 100))
    : 0;
  const redeem = usePts ? maxRedeem : 0;
  const total = base - redeem + (mode === 'delivery' ? tip : 0);
  const next = () => {
    if (totals.sub < LIMITS.minOrder)
      return setErr(tx('Minimum order is {0}. Add {1} more.', inr(LIMITS.minOrder), inr(LIMITS.minOrder - totals.sub)));
    if (!f.name.trim()) return setErr(tx('Please enter your name.'));
    if (!validPhone(f.phone)) return setErr(tx('Please enter a valid 10-digit mobile number.'));
    if (OPS.paused) return setErr(tx('Online ordering is paused right now'));
    if (findUser(f.phone)?.blocked) return setErr(tx('This account is on hold. Please call the restaurant to order.'));
    if (mode === 'delivery') {
      if (f.addr.trim().length < 8) return setErr(tx('Please enter your full delivery address.'));
      if (!/^\d{6}$/.test(f.pin)) return setErr(tx('Please enter your 6-digit pincode.'));
      if (!serviceable(f.pin))
        return setErr(tx('Sorry, we don’t deliver to {0} yet. Try Takeaway, or call us to check.', f.pin));
    }
    setErr('');
    setStep(2);
  };
  const pay = () => {
    // live: card and UPI details are entered on the payment gateway's own secure page, never here
    if (!LIVE && pm === 'upi' && upiApp === 'id' && !/^[\w.-]{2,}@[a-z]{2,}$/i.test(upiId))
      return setErr(tx('Enter a valid UPI ID, for example name@okaxis.'));
    if (
      !LIVE &&
      pm === 'card' &&
      (card.no.replace(/\s/g, '').length < 15 || !/^\d{2}\/\d{2}$/.test(card.exp) || card.cvv.length < 3)
    )
      return setErr(tx('Please check the card number, expiry (MM/YY) and CVV.'));
    setErr('');
    setBusy(true);
    const label =
      pm === 'upi'
        ? 'UPI · ' +
          (upiApp === 'id'
            ? upiId
            : {
                gpay: 'Google Pay',
                phonepe: 'PhonePe',
                paytm: 'Paytm',
                bhim: 'BHIM',
              }[upiApp])
        : {
            card: LIVE ? 'Card' : 'Card •••• ' + card.no.replace(/\s/g, '').slice(-4),
            nb: 'Net banking',
            wallet: 'Wallet',
            cod: 'Cash on delivery',
          }[pm];
    const info = {
      name: f.name.trim(),
      phone: f.phone,
      addr: f.addr,
      landmark: f.landmark,
      pin: f.pin,
      slot: f.slot,
      note: f.note,
      wa: f.wa,
      mode,
      pm: label,
      total,
      tip: mode === 'delivery' ? tip : 0,
      redeemed: redeem,
      saveAddr:
        mode === 'delivery' && addrId === 'new' && f.save
          ? {
              id: 'a' + Date.now(),
              label: f.label,
              addr: f.addr,
              landmark: f.landmark,
              pin: f.pin,
            }
          : null,
      pmKey: pm,
    };
    if (LIVE) {
      Promise.resolve(onPlaced(info)).then((r) => {
        setBusy(false);
        if (r?.error) setErr(r.error);
      });
      return;
    }
    setTimeout(() => {
      setBusy(false);
      onPlaced(info);
    }, 1800);
  };
  const PM = [
    ['upi', Smartphone, 'UPI', tx('Google Pay, PhonePe, Paytm, any UPI ID')],
    ['card', CreditCard, tx('Credit or debit card'), tx('Visa, Mastercard, RuPay')],
    ['nb', Landmark, tx('Net banking'), tx('All major Indian banks')],
    ['wallet', Wallet, tx('Wallets'), tx('Paytm, Amazon Pay')],
    ['cod', Package, tx('Cash on delivery'), tx('Pay when your feast arrives')],
  ];
  const items = cart.reduce((s, c) => s + c.qty, 0);
  return (
    <Overlay onClose={onClose} label={tx('Checkout')} locked={busy}>
      <div className="checkout">
        <button className="icon-btn close" onClick={onClose} disabled={busy} aria-label={tx('Close')}>
          <X />
        </button>
        <ol className="co-steps">
          <li className={step >= 1 ? 'on' : ''}>
            <i>1</i>
            {tx('Details')}{' '}
          </li>
          <li className={step >= 2 ? 'on' : ''}>
            <i>2</i>
            {tx('Review & pay')}{' '}
          </li>
          <li>
            <i>3</i>
            {tx('Track')}{' '}
          </li>
        </ol>
        {step === 1 && (
          <div className="co-body">
            {user ? (
              <p className="recog">
                <BadgeCheck size={16} /> {tx('Signed in as {0}. Your details are filled in.', user.name)}{' '}
              </p>
            ) : recog ? (
              <p className="recog">
                <BadgeCheck size={16} />{' '}
                {tx('Welcome back, {0}! We found your saved details.', recog.name.split(' ')[0])}{' '}
                <button className="link" onClick={() => onRecognise(recog)}>
                  {tx('Sign in to use points')}{' '}
                </button>
              </p>
            ) : (
              <p className="guest-note">
                <User size={15} />{' '}
                {LIVE ? (
                  <>
                    {tx('Checking out as guest.')}{' '}
                    <button className="link" onClick={() => onRecognise({ phone: f.phone })}>
                      {tx('Sign in to earn Crown Points')}
                    </button>
                  </>
                ) : (
                  tx('Checking out as guest. We’ll create your Crown Club account with this number so you earn points.')
                )}{' '}
              </p>
            )}
            {!status.open && (
              <p className="warn">
                <CircleAlert size={15} />{' '}
                {tx('We’re closed right now. Your order will be prepared for the time you choose below.')}{' '}
              </p>
            )}
            <h2>{tx('How would you like it?')}</h2>
            <div className="seg">
              {[
                ['delivery', Bike, tx('Delivery')],
                ['takeaway', Store, tx('Takeaway')],
                ['dinein', Utensils, tx('Dine-in')],
              ].map(([k, I, l]) => (
                <button key={k} className={mode === k ? 'on' : ''} onClick={() => setMode(k)} aria-pressed={mode === k}>
                  <I size={17} />
                  {l}
                </button>
              ))}
            </div>
            <div className="form">
              <label>
                {tx('Mobile')}{' '}
                <div className="ph">
                  <span>+91</span>
                  <input
                    inputMode="numeric"
                    maxLength={10}
                    value={f.phone}
                    disabled={!!user}
                    onChange={(e) => onPhone(e.target.value.replace(/\D/g, ''))}
                    autoComplete="tel-national"
                  />
                </div>
              </label>
              <label>
                {tx('Full name')}{' '}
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
              {mode === 'delivery' && (
                <>
                  {who?.addresses?.length > 0 && (
                    <div className="full addr-pick">
                      {who.addresses.map((a) => (
                        <button
                          type="button"
                          key={a.id}
                          className={addrId === a.id ? 'on' : ''}
                          onClick={() => pickAddr(a)}
                        >
                          {a.label === 'Work' ? <Briefcase size={14} /> : <House size={14} />}
                          <span>
                            <b>{tx(a.label)}</b>
                            <small>{a.addr}</small>
                          </span>
                        </button>
                      ))}
                      <button type="button" className={addrId === 'new' ? 'on' : ''} onClick={() => pickAddr(null)}>
                        <Plus size={14} />
                        <span>
                          <b>{tx('New address')}</b>
                          <small>{tx('Deliver somewhere else')}</small>
                        </span>
                      </button>
                    </div>
                  )}
                  <label className="full">
                    {tx('Delivery address')}{' '}
                    <textarea
                      rows={2}
                      value={f.addr}
                      onChange={(e) =>
                        setF({
                          ...f,
                          addr: e.target.value,
                        })
                      }
                      placeholder={tx('House no., street, area')}
                      autoComplete="street-address"
                    />
                  </label>
                  <label>
                    {tx('Landmark')}{' '}
                    <input
                      value={f.landmark}
                      onChange={(e) =>
                        setF({
                          ...f,
                          landmark: e.target.value,
                        })
                      }
                    />
                  </label>
                  <label>
                    {tx('Pincode')}{' '}
                    <input
                      inputMode="numeric"
                      maxLength={6}
                      value={f.pin}
                      onChange={(e) =>
                        setF({
                          ...f,
                          pin: e.target.value.replace(/\D/g, ''),
                        })
                      }
                      autoComplete="postal-code"
                      placeholder="855107"
                    />
                    {f.pin.length === 6 && (
                      <em className={serviceable(f.pin) ? 'ok-t' : 'bad-t'}>
                        {serviceable(f.pin) ? tx('We deliver here') : tx('Outside delivery area')}
                      </em>
                    )}
                  </label>
                  {addrId === 'new' && (
                    <label className="full check">
                      <input
                        type="checkbox"
                        checked={f.save}
                        onChange={(e) =>
                          setF({
                            ...f,
                            save: e.target.checked,
                          })
                        }
                      />{' '}
                      {tx('Save as')}{' '}
                      <span className="lbls">
                        {[tx('Home'), tx('Work'), tx('Other')].map((l) => (
                          <button
                            type="button"
                            key={l}
                            className={f.label === l ? 'on' : ''}
                            onClick={() =>
                              setF({
                                ...f,
                                label: l,
                              })
                            }
                          >
                            {l}
                          </button>
                        ))}
                      </span>
                    </label>
                  )}
                </>
              )}
              <label>
                {mode === 'dinein' ? tx('Arrival') : mode === 'takeaway' ? tx('Pickup') : tx('Deliver')}
                <select
                  value={f.slot}
                  onChange={(e) =>
                    setF({
                      ...f,
                      slot: e.target.value,
                    })
                  }
                >
                  {status.open && <option value="ASAP">{tx('ASAP')}</option>}
                  <option value="In 1 hour">{tx('In 1 hour')}</option>
                  <option value="Tonight 8:00 PM">{tx('Tonight 8:00 PM')}</option>
                  <option value="Tonight 9:00 PM">{tx('Tonight 9:00 PM')}</option>
                  <option value="Tomorrow 1:00 PM">{tx('Tomorrow 1:00 PM')}</option>
                  <option value="Tomorrow 8:00 PM">{tx('Tomorrow 8:00 PM')}</option>
                </select>
              </label>
              <label className={mode === 'delivery' ? '' : 'full'}>
                {tx('Cooking note (optional)')}{' '}
                <input
                  value={f.note}
                  onChange={(e) =>
                    setF({
                      ...f,
                      note: e.target.value,
                    })
                  }
                  placeholder={tx('Less spicy, extra raita…')}
                />
              </label>
              <label className="full check">
                <input
                  type="checkbox"
                  checked={f.wa}
                  onChange={(e) =>
                    setF({
                      ...f,
                      wa: e.target.checked,
                    })
                  }
                />
                <Bell size={14} /> {tx('Send order updates on WhatsApp')}{' '}
              </label>
            </div>
            {err && (
              <p className="err" role="alert">
                {err}
              </p>
            )}
            <button className="btn emerald lg block" onClick={next}>
              {tx('Continue · {0}', inr(base))} <ArrowRight size={17} />
            </button>
          </div>
        )}
        {step === 2 && (
          <div className="co-body">
            <div className="review">
              <div>
                <small>
                  {mode === 'delivery' ? tx('Delivering to') : mode === 'takeaway' ? tx('Pickup by') : tx('Table for')}
                </small>
                <b>
                  {f.name} · +91 {f.phone}
                </b>
                <span>
                  {mode === 'delivery' ? `${f.addr}, ${f.pin}` : tx('Imperial Biryani')} · {tx(f.slot)}
                </span>
              </div>
              <button className="link" onClick={() => setStep(1)}>
                {tx('Edit')}{' '}
              </button>
            </div>
            <div className="review-items">
              <span>{txn(items, '{0} item', '{0} items')}</span>
              <span>{cart.map((c) => `${c.qty}× ${lineName(c)}`).join(tx(', '))}</span>
            </div>
            {who &&
              maxRedeem > 0 &&
              (user ? (
                <label className="pts">
                  <input type="checkbox" checked={usePts} onChange={(e) => setUsePts(e.target.checked)} />
                  <Award size={18} />
                  <span>
                    <b>{tx('Use {0} Crown Points', maxRedeem)}</b>
                    <small>{tx('Save {0} · you have {1}', inr(maxRedeem), who.points)} </small>
                  </span>
                </label>
              ) : (
                <p className="guest-note">
                  <Award size={15} /> {tx('You have {0} Crown Points.', who.points)} {redeemParts[0]}
                  <button className="link" onClick={() => onRecognise(who)}>
                    {tx('Sign in')}
                  </button>
                  {redeemParts[1]}
                </p>
              ))}
            {mode === 'delivery' && (
              <div className="tip">
                <h4>{tx('Thank your rider')}</h4>
                <div className="tip-row">
                  {[0, 20, 30, 50].map((v) => (
                    <button key={v} className={tip === v ? 'on' : ''} onClick={() => setTip(v)}>
                      {v ? inr(v) : tx('No tip')}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <h4>{tx('Payment method')}</h4>
            <div className="pm-list" role="radiogroup">
              {PM.map(([k, I, l, s]) => (
                <label key={k} className={'pm' + (pm === k ? ' on' : '')}>
                  <input type="radio" name="pm" checked={pm === k} onChange={() => setPm(k)} />
                  <I size={20} />
                  <div>
                    <b>{l}</b>
                    <small>{s}</small>
                  </div>
                </label>
              ))}
            </div>
            {pm === 'upi' && (
              <>
                <div className="upi-apps">
                  {[
                    ['gpay', tx('Google Pay')],
                    ['phonepe', tx('PhonePe')],
                    ['paytm', tx('Paytm')],
                    ['bhim', 'BHIM'],
                    ['id', tx('UPI ID')],
                  ].map(([a, l]) => (
                    <button key={a} className={upiApp === a ? 'on' : ''} onClick={() => setUpiApp(a)}>
                      {l}
                    </button>
                  ))}
                </div>
                {!LIVE && upiApp === 'id' && (
                  <div className="form">
                    <label className="full">
                      {tx('UPI ID')}{' '}
                      <input
                        value={upiId}
                        onChange={(e) => setUpiId(e.target.value.trim())}
                        placeholder={tx('name@okaxis')}
                      />
                    </label>
                  </div>
                )}
              </>
            )}
            {!LIVE && pm === 'card' && (
              <div className="form">
                <label className="full">
                  {tx('Card number')}{' '}
                  <input
                    inputMode="numeric"
                    maxLength={19}
                    value={card.no}
                    onChange={(e) =>
                      setCard({
                        ...card,
                        no: e.target.value.replace(/\D/g, '').replace(/(\d{4})(?=\d)/g, '$1 '),
                      })
                    }
                    placeholder="4111 1111 1111 1111"
                    autoComplete="cc-number"
                  />
                </label>
                <label>
                  {tx('Expiry')}{' '}
                  <input
                    maxLength={5}
                    value={card.exp}
                    onChange={(e) =>
                      setCard({
                        ...card,
                        exp: e.target.value.replace(/[^\d]/g, '').replace(/^(\d{2})(\d)/, '$1/$2'),
                      })
                    }
                    placeholder={tx('MM/YY')}
                    autoComplete="cc-exp"
                  />
                </label>
                <label>
                  {tx('CVV')}{' '}
                  <input
                    inputMode="numeric"
                    maxLength={4}
                    type="password"
                    value={card.cvv}
                    onChange={(e) =>
                      setCard({
                        ...card,
                        cvv: e.target.value.replace(/\D/g, ''),
                      })
                    }
                    placeholder="•••"
                    autoComplete="cc-csc"
                  />
                </label>
              </div>
            )}
            <div className="bill compact">
              <p>
                <span>{tx('Food & charges')}</span>
                <span>{inr(base)}</span>
              </p>
              {redeem > 0 && (
                <p className="ok">
                  <span>{tx('Crown Points')}</span>
                  <span>−{inr(redeem)}</span>
                </p>
              )}
              {tip > 0 && mode === 'delivery' && (
                <p>
                  <span>{tx('Rider tip')}</span>
                  <span>{inr(tip)}</span>
                </p>
              )}
              <p className="tot">
                <span>{tx('To pay')}</span>
                <span>{inr(total)}</span>
              </p>
              <p className="earn">
                <Award size={13} />{' '}
                {LIVE && !user
                  ? tx('Sign in to earn Crown Points on this order')
                  : tx('You’ll earn {0} Crown Points on this order', Math.floor((total * LOYALTY.earnPct) / 100))}{' '}
              </p>
            </div>
            <p className="demo-note">
              <ShieldCheck size={15} />{' '}
              {LIVE
                ? tx('Card, UPI and bank details are entered on our payment partner’s secure page, never on this site.')
                : tx(
                    'Demo payment: no money is charged in this preview. The live build connects Razorpay or PhonePe PG.',
                  )}{' '}
            </p>
            <p className="agree">
              {agreeParts[0]}
              <button className="link" onClick={() => openLegal('terms')}>
                {tx('Terms')}
              </button>
              {agreeParts[1]}
              <button className="link" onClick={() => openLegal('refunds')}>
                {tx('Refund & cancellation policy')}
              </button>
              {agreeParts[2]}
            </p>
            {err && (
              <p className="err" role="alert">
                {err}
              </p>
            )}
            <button className="btn emerald lg block" onClick={pay} disabled={busy}>
              {busy ? (
                <>
                  <span className="spin" /> {tx('Processing securely…')}{' '}
                </>
              ) : pm === 'cod' ? (
                tx('Place order · {0}', inr(total))
              ) : (
                tx('Pay {0}', inr(total))
              )}
            </button>
          </div>
        )}
      </div>
    </Overlay>
  );
}
