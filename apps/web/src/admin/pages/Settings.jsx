import { useState } from 'react';
import { AlertTriangle, Save } from 'lucide-react';
import { useAdmin } from '../main.jsx';
import { Card, Confirm, Field, PageHead, Toggle } from '../ui.jsx';
import { audit, can, setOps } from '../store.js';

export function Settings() {
  const a = useAdmin();
  const { draft, setDraft, ops, staff } = a;
  const [s, setS] = useState(() => ({ ...draft.settings, pinsText: draft.settings.pins.join(', ') }));
  const [err, setErr] = useState('');
  const [note, setNote] = useState(ops.note || '');
  const [reset, setReset] = useState(false);
  const up = (k, v) => setS((x) => ({ ...x, [k]: v }));
  const num = (k, label, hint, min = 0, max = 100000) => (
    <Field label={label} hint={hint}>
      {(id) => <input id={id} type="number" min={min} max={max} value={s[k]} onChange={(e) => up(k, e.target.value)} />}
    </Field>
  );
  const save = () => {
    const pins = s.pinsText
      .split(/[\s,]+/)
      .map((p) => p.trim())
      .filter(Boolean);
    if (pins.some((p) => !/^\d{3,6}$/.test(p)))
      return setErr('Delivery areas: PIN codes or PIN prefixes of 3 to 6 digits.');
    if (!pins.length) return setErr('Add at least one delivery PIN code.');
    if (s.open >= s.close) return setErr('Closing time must be after opening time.');
    const n = [
      'minOrder',
      'deliveryFee',
      'freeDeliveryAbove',
      'packaging',
      'gstPct',
      'earnPct',
      'redeemCapPct',
      'welcome',
    ];
    if (n.some((k) => s[k] === '' || Number(s[k]) < 0))
      return setErr('Charges and loyalty values must be zero or more.');
    if (Number(s.redeemCapPct) > 100 || Number(s.earnPct) > 50) return setErr('Check the loyalty percentages.');
    const { pinsText, ...rest } = s;
    void pinsText;
    const clean = { ...rest, pins, ...Object.fromEntries(n.map((k) => [k, Number(s[k])])) };
    setDraft({ ...draft, settings: clean }, 'Edited settings');
    setErr('');
    a.toast('Settings saved to draft. Publish to apply.');
  };
  return (
    <>
      <PageHead
        eyebrow="Business"
        title="Settings"
        sub="Store details, hours, charges, delivery area and Crown Points. Saved to the draft and applied on publish."
      >
        {err && (
          <span className="a-err" role="alert" style={{ margin: 0 }}>
            {err}
          </span>
        )}
        <button className="a-btn gold" onClick={save}>
          <Save size={15} /> Save to draft
        </button>
      </PageHead>
      <div className="a-grid g-2">
        <Card title="Operations" sub="These switches apply instantly, without publishing.">
          <ul className="a-list">
            <li>
              <div className="a-grow">
                <b>Online ordering</b>
                <small>Pause when the kitchen is overloaded. Guests can still browse and book.</small>
              </div>
              <Toggle
                on={!ops.paused}
                disabled={!can(staff, 'pause')}
                label="Online ordering on"
                onChange={(v) => {
                  setOps({ paused: !v, note });
                  audit(staff, v ? 'Resumed online ordering' : 'Paused online ordering', '', note);
                  a.refresh();
                }}
              />
            </li>
            <li>
              <div className="a-grow">
                <b>Kitchen control</b>
                <small>New orders wait for the kitchen to accept and move them through each stage.</small>
              </div>
              <Toggle
                on={!!ops.manualFlow}
                label="Kitchen control"
                onChange={(v) => {
                  setOps({ manualFlow: v });
                  audit(staff, v ? 'Turned on kitchen control' : 'Turned off kitchen control');
                  a.refresh();
                }}
              />
            </li>
          </ul>
          <Field label="Pause note for staff (optional)">
            {(id) => (
              <input
                id={id}
                value={note}
                maxLength={80}
                onChange={(e) => setNote(e.target.value)}
                onBlur={() => note !== (ops.note || '') && setOps({ note })}
                placeholder="For example: power cut, back at 8 PM"
              />
            )}
          </Field>
        </Card>
        <Card title="Store details">
          <div className="a-form">
            <Field label="Phone">
              {(id) => <input id={id} value={s.phone} onChange={(e) => up('phone', e.target.value)} />}
            </Field>
            <Field label="WhatsApp">
              {(id) => <input id={id} value={s.whatsapp} onChange={(e) => up('whatsapp', e.target.value)} />}
            </Field>
            <Field label="Address" wide>
              {(id) => <input id={id} value={s.address} onChange={(e) => up('address', e.target.value)} />}
            </Field>
            <Field label="Opens">
              {(id) => <input id={id} type="time" value={s.open} onChange={(e) => up('open', e.target.value)} />}
            </Field>
            <Field label="Last orders">
              {(id) => <input id={id} type="time" value={s.close} onChange={(e) => up('close', e.target.value)} />}
            </Field>
          </div>
        </Card>
        <Card title="Charges" sub="Applied to every new cart on the site.">
          <div className="a-form">
            {num('minOrder', 'Minimum order (₹)')}
            {num('deliveryFee', 'Delivery fee (₹)')}
            {num('freeDeliveryAbove', 'Free delivery above (₹)')}
            {num('packaging', 'Packaging per order (₹)')}
            {num('gstPct', 'GST (%)', 'Restaurant service is usually 5%', 0, 28)}
          </div>
        </Card>
        <Card title="Delivery area and Crown Points">
          <div className="a-form">
            <Field
              label="Delivery PIN codes or prefixes"
              wide
              hint="Comma separated. A prefix such as 8551 covers every PIN starting with it."
            >
              {(id) => <input id={id} value={s.pinsText} onChange={(e) => up('pinsText', e.target.value)} />}
            </Field>
            {num('earnPct', 'Points earned (% of bill)', '1 point = ₹1', 0, 50)}
            {num('redeemCapPct', 'Redeem up to (% of bill)', '', 0, 100)}
            {num('welcome', 'Welcome points', 'Given at sign-up')}
          </div>
        </Card>
        {!a.isLive && can(staff, 'purge') && (
          <Card title="Demo data" sub="For this preview only.">
            <p className="muted" style={{ marginBottom: 12 }}>
              Clears orders, accounts, stock, content versions and the audit trail in this browser, and restores the
              launch content. Staff profiles and the theme are kept.
            </p>
            <button className="a-btn danger" onClick={() => setReset(true)}>
              <AlertTriangle size={15} /> Reset demo data
            </button>
          </Card>
        )}
      </div>
      {reset && (
        <Confirm
          title="Reset all demo data?"
          body="This cannot be undone."
          cta="Reset"
          danger
          onNo={() => setReset(false)}
          onYes={() => {
            [
              'cms_live',
              'cms_draft',
              'cms_versions',
              'ops',
              'stock',
              'orders',
              'users',
              'session',
              'cart',
              'coupon',
              'campaigns',
              'audit',
            ].forEach((k) => {
              try {
                localStorage.removeItem('ib2_' + k);
              } catch {
                /* storage unavailable */
              }
            });
            audit(staff, 'Reset demo data');
            location.reload();
          }}
        />
      )}
    </>
  );
}
