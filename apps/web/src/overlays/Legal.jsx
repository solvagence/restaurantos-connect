import { tx, txDate, txPay } from '../i18n/index.js';
import { useState } from 'react';
import { CircleAlert, X } from 'lucide-react';
import { Overlay } from '../components/ui.jsx';
import { inr } from '../content/data.js';
import { LEGAL, MERCHANT } from '../content/legal.js';
import { LOGO_BADGE, lineName, linePortion } from '../lib/utils.js';
export function Legal({ id, onClose }) {
  const [cur, setCur] = useState(id || 'terms');
  const doc = LEGAL.find((l) => l.id === cur) || LEGAL[0];
  return (
    <Overlay onClose={onClose} label={doc.title}>
      <div className="legal">
        <button className="icon-btn close" onClick={onClose} aria-label={tx('Close')}>
          <X />
        </button>
        <p className="eyebrow">{tx('Policies')}</p>
        <div className="legal-nav" aria-label={tx('Policy pages')}>
          {LEGAL.map((l) => (
            <button
              key={l.id}
              aria-pressed={cur === l.id}
              className={cur === l.id ? 'on' : ''}
              onClick={() => setCur(l.id)}
            >
              {l.title}
            </button>
          ))}
        </div>
        <h2>{doc.title}</h2>
        <p className="muted small">{tx('Last updated {0}', MERCHANT.updated)}</p>
        {doc.body.map(([h, p]) => (
          <section key={h}>
            <h3>{h}</h3>
            <p>{p}</p>
          </section>
        ))}
        <p className="demo-note">
          <CircleAlert size={15} />{' '}
          {tx(
            'Draft template for the preview. Items in [brackets] must be completed and the text reviewed by legal counsel before launch.',
          )}{' '}
        </p>
      </div>
    </Overlay>
  );
}
export function Invoice({ o, onClose }) {
  const b = o.bill || {};
  return (
    <Overlay onClose={onClose} label={tx('Tax invoice {0}', o.id)}>
      <div className="invoice">
        <button className="icon-btn close" onClick={onClose} aria-label={tx('Close')}>
          <X />
        </button>
        <div className="inv-head">
          <div>
            <p className="eyebrow">{tx('Tax invoice')}</p>
            <h2>{o.id}</h2>
            <small>
              {txDate(o.at, {
                dateStyle: 'long',
                timeStyle: 'short',
              })}
            </small>
          </div>
          <img src={LOGO_BADGE} alt="" width="64" height="64" />
        </div>
        <div className="inv-parties">
          <div>
            <small>{tx('Sold by')}</small>
            <b>{MERCHANT.legalName}</b>
            <span>{tx('GSTIN {0}', MERCHANT.gstin)}</span>
            <span>{tx('FSSAI {0}', MERCHANT.fssai)}</span>
          </div>
          <div>
            <small>{tx('Billed to')}</small>
            <b>{o.name}</b>
            <span>+91 {o.phone}</span>
            {o.mode === 'delivery' && (
              <span>
                {o.addr}, {o.pin}
              </span>
            )}
          </div>
        </div>
        <table className="inv-t">
          <thead>
            <tr>
              <th scope="col">{tx('Item')}</th>
              <th scope="col">{tx('Qty')}</th>
              <th scope="col">{tx('Amount')}</th>
            </tr>
          </thead>
          <tbody>
            {o.items.map((c) => (
              <tr key={c.key}>
                <td>
                  {lineName(c)}
                  <small>{tx(linePortion(c))}</small>
                </td>
                <td>{c.qty}</td>
                <td>{inr(c.unit * c.qty)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="bill compact">
          <p>
            <span>{tx('Item total')}</span>
            <span>{inr(b.sub ?? o.total)}</span>
          </p>
          {b.disc > 0 && (
            <p className="ok">
              <span>{tx('Discount')}</span>
              <span>−{inr(b.disc)}</span>
            </p>
          )}
          {b.del > 0 && (
            <p>
              <span>{tx('Delivery')}</span>
              <span>{inr(b.del)}</span>
            </p>
          )}
          {b.pack > 0 && (
            <p>
              <span>{tx('Packaging')}</span>
              <span>{inr(b.pack)}</span>
            </p>
          )}
          {b.gst > 0 && (
            <>
              <p>
                <span>{tx('CGST 2.5%')}</span>
                <span>{inr(b.gst / 2)}</span>
              </p>
              <p>
                <span>{tx('SGST 2.5%')}</span>
                <span>{inr(b.gst / 2)}</span>
              </p>
            </>
          )}
          {o.redeemed > 0 && (
            <p className="ok">
              <span>{tx('Crown Points')}</span>
              <span>−{inr(o.redeemed)}</span>
            </p>
          )}
          {o.tip > 0 && (
            <p>
              <span>{tx('Rider tip (not taxable)')}</span>
              <span>{inr(o.tip)}</span>
            </p>
          )}
          <p className="tot">
            <span>{tx('Total paid')}</span>
            <span>{inr(o.total)}</span>
          </p>
        </div>
        <p className="muted small">
          {tx(
            'Paid via {0}. Restaurant services taxed at 5% GST (HSN/SAC 9963). Preview invoice; the live build issues a numbered GST invoice by SMS and email.',
            txPay(o.pm),
          )}{' '}
        </p>
      </div>
    </Overlay>
  );
}
