import { LOYALTY } from '../content/data.js';
import { tx } from '../i18n/index.js';
import { useState } from 'react';
import { ArrowRight, Award, BadgeCheck, ChevronLeft, KeyRound, ShieldCheck, X } from 'lucide-react';
import { Overlay } from '../components/ui.jsx';
import { validPhone } from '../lib/utils.js';
import { LIVE } from '../lib/live/client.js';
import * as live from '../lib/live/site.js';
import { friendly } from '../lib/live/errors.js';
export function Auth({ onClose, onDone, findUser, reason }) {
  const [step, setStep] = useState('phone');
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [name, setName] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [ticket, setTicket] = useState(null);
  const [devCode, setDevCode] = useState(null);
  const run = async (fn) => {
    setBusy(true);
    setErr('');
    try {
      await fn();
    } catch (e) {
      setErr(friendly(e));
    } finally {
      setBusy(false);
    }
  };
  const known = phone.length === 10 ? findUser(phone) : null;
  const sendOtp = () => {
    if (!validPhone(phone)) return setErr(tx('Enter a valid 10-digit Indian mobile number.'));
    setErr('');
    if (LIVE)
      return run(async () => {
        const r = await live.requestOtp(phone);
        setDevCode(r.devCode || null);
        setStep('otp');
      });
    setStep('otp');
  };
  const verify = () => {
    if (LIVE)
      return run(async () => {
        const r = await live.verifyOtp(phone, otp);
        if (r.status === 'needs_name') {
          setTicket(r.ticket);
          setStep('name');
        } else onDone(live.toUser(r.customer), false);
      });
    if (otp !== '123456') return setErr(tx('That code doesn’t match. In this preview the code is 123456.'));
    setErr('');
    if (known)
      onDone(
        {
          ...known,
        },
        false,
      );
    else setStep('name');
  };
  const register = () => {
    if (name.trim().length < 2) return setErr(tx('Please tell us your name.'));
    if (LIVE)
      return run(async () => {
        const r = await live.register(ticket, name.trim());
        onDone(live.toUser(r.customer), true);
      });
    onDone(
      {
        name: name.trim(),
        phone,
        points: LOYALTY.welcome,
        addresses: [],
        bookings: [],
        joined: Date.now(),
      },
      true,
    );
  };
  return (
    <Overlay onClose={onClose} label={tx('Sign in')}>
      <div className="auth">
        <button className="icon-btn close" onClick={onClose} aria-label={tx('Close')}>
          <X />
        </button>
        <div className="auth-top">
          <span className="auth-ic">
            <KeyRound size={22} />
          </span>
          <p className="eyebrow">{tx('Imperial Crown Club')}</p>
          <h2>
            {step === 'name'
              ? tx('Welcome to the Club')
              : known && step === 'otp'
                ? tx('Welcome back, {0}', known.name.split(' ')[0])
                : tx('Sign in or register')}
          </h2>
          <p className="muted">{reason || tx('One account for orders, bookings, saved addresses and Crown Points.')}</p>
        </div>
        {step === 'phone' && (
          <>
            <div className="form">
              <label className="full">
                {tx('Mobile number')}{' '}
                <div className="ph">
                  <span>+91</span>
                  <input
                    inputMode="numeric"
                    maxLength={10}
                    value={phone}
                    onChange={(e) => {
                      setPhone(e.target.value.replace(/\D/g, ''));
                      setErr('');
                    }}
                    onKeyDown={(e) => e.key === 'Enter' && sendOtp()}
                    autoComplete="tel-national"
                  />
                </div>
              </label>
            </div>
            {known && (
              <p className="recog">
                <BadgeCheck size={16} /> {tx('We recognise this number: {0}', known.name)}{' '}
              </p>
            )}
            {err && (
              <p className="err" role="alert">
                {err}
              </p>
            )}
            <button className="btn emerald lg block" onClick={sendOtp} disabled={busy}>
              {tx('Send OTP')} <ArrowRight size={17} />
            </button>
          </>
        )}
        {step === 'otp' && (
          <>
            <div className="form">
              <label className="full">
                {tx('6-digit code sent to +91 {0}', phone)}{' '}
                <input
                  className="otp"
                  inputMode="numeric"
                  maxLength={6}
                  value={otp}
                  onChange={(e) => {
                    setOtp(e.target.value.replace(/\D/g, ''));
                    setErr('');
                  }}
                  onKeyDown={(e) => e.key === 'Enter' && verify()}
                  autoComplete="one-time-code"
                />
              </label>
            </div>
            <p className="demo-note">
              <ShieldCheck size={15} />{' '}
              {LIVE
                ? devCode
                  ? tx('Test mode: your code is {0}', devCode)
                  : tx('We sent a 6-digit code by SMS. It expires in 5 minutes.')
                : tx('Preview: use code 123456. The live build sends a real SMS OTP (MSG91 or similar).')}{' '}
            </p>
            {err && (
              <p className="err" role="alert">
                {err}
              </p>
            )}
            <div className="row gap8">
              <button className="btn outline" onClick={() => setStep('phone')}>
                <ChevronLeft size={16} /> {tx('Change')}{' '}
              </button>
              <button className="btn emerald lg grow" onClick={verify} disabled={busy}>
                {tx('Verify')}{' '}
              </button>
            </div>
          </>
        )}
        {step === 'name' && (
          <>
            <div className="form">
              <label className="full">
                {tx('Your name')}{' '}
                <input
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setErr('');
                  }}
                  onKeyDown={(e) => e.key === 'Enter' && register()}
                  autoComplete="name"
                />
              </label>
            </div>
            <p className="demo-note">
              <Award size={15} /> {tx('You’ll get 50 welcome Crown Points.')}{' '}
            </p>
            {err && (
              <p className="err" role="alert">
                {err}
              </p>
            )}
            <button className="btn emerald lg block" onClick={register} disabled={busy}>
              {tx('Create my account')}{' '}
            </button>
          </>
        )}
        <p className="fine">
          {tx(
            'By continuing you agree to the Terms and Privacy Policy. We use your number only for orders and updates you choose (DPDP Act 2023).',
          )}{' '}
        </p>
      </div>
    </Overlay>
  );
}
