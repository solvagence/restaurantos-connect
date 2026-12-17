import { useState } from 'react';
import { ArrowDown, ArrowUp, Megaphone, Pencil, Plus, Trash2 } from 'lucide-react';
import { useAdmin } from '../main.jsx';
import { Card, Drawer, Empty, Field, PageHead, Pill, Tabs, Toggle } from '../ui.jsx';
import { inr } from '../store.js';

const LANGS = [
  ['hi', 'हिन्दी'],
  ['bn', 'বাংলা'],
  ['ur', 'اردو'],
];
const clone = (o) => JSON.parse(JSON.stringify(o));

export function Offers() {
  const [tab, setTab] = useState('coupons');
  const { draft } = useAdmin();
  return (
    <>
      <PageHead
        eyebrow="Content"
        title="Offers & content"
        sub="Coupons, offer banners, the announcement bar and search listing. Saved to the draft."
      />
      <Tabs
        tabs={[
          ['coupons', 'Coupons', draft.coupons.length],
          ['banners', 'Offer banners', draft.offers.length],
          ['bar', 'Announcement bar', draft.announcements.length],
          ['seo', 'Search listing'],
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === 'coupons' && <Coupons />}
      {tab === 'banners' && <Banners />}
      {tab === 'bar' && <Bar />}
      {tab === 'seo' && <Seo />}
    </>
  );
}

function Coupons() {
  const a = useAdmin();
  const { draft, setDraft, orders } = a;
  const [edit, setEdit] = useState(null);
  const [err, setErr] = useState('');
  const real = orders.filter((o) => !o.sample && !o.cancelled);
  const usage = (code) => {
    const os = real.filter((o) => o.coupon === code);
    return {
      n: os.length,
      disc: os.reduce((s, o) => s + (o.bill?.disc || 0), 0),
      rev: os.reduce((s, o) => s + o.total, 0),
    };
  };
  const today = a.today;
  const state = (c) =>
    !c.active
      ? ['Off', '']
      : c.to && c.to < today
        ? ['Expired', 'bad']
        : c.from && c.from > today
          ? ['Scheduled', 'gold']
          : c.limit && usage(c.code).n >= c.limit
            ? ['Limit reached', 'warn']
            : ['Live', 'ok'];
  const save = (coupons, action, target) => setDraft({ ...draft, coupons }, action, target);
  const submit = () => {
    const c = {
      ...edit,
      code: edit.code.trim().toUpperCase(),
      value: Number(edit.value),
      min: Number(edit.min) || 0,
      limit: Number(edit.limit) || 0,
    };
    if (!/^[A-Z0-9]{4,16}$/.test(c.code)) return setErr('Code: 4 to 16 letters or numbers.');
    if (!edit.orig && draft.coupons.some((x) => x.code === c.code)) return setErr('That code already exists.');
    if (!(c.value > 0) || (c.type === 'pct' && c.value > 60))
      return setErr('Value must be above 0, and at most 60% for percentage coupons.');
    if (c.from && c.to && c.from > c.to) return setErr('The end date is before the start date.');
    if (!c.label.trim())
      c.label =
        c.type === 'pct' ? `${c.value}% off on orders above ₹${c.min}` : `₹${c.value} off on orders above ₹${c.min}`;
    const { orig, ...clean } = c;
    save(
      orig ? draft.coupons.map((x) => (x.code === orig ? clean : x)) : [...draft.coupons, clean],
      orig ? 'Edited coupon' : 'Added coupon',
      clean.code,
    );
    a.toast(`${clean.code} saved to draft`);
    setEdit(null);
  };
  return (
    <Card
      title="Coupons"
      sub="Usage counts real orders placed on the site."
      actions={
        <button
          className="a-btn gold sm"
          onClick={() => {
            setErr('');
            setEdit({
              code: '',
              label: '',
              type: 'pct',
              value: 10,
              min: 299,
              active: false,
              from: '',
              to: '',
              limit: 0,
              firstOrder: false,
            });
          }}
        >
          <Plus size={14} /> New coupon
        </button>
      }
      pad={false}
    >
      <div className="a-table-wrap" style={{ marginTop: 12 }}>
        <table className="a-table">
          <thead>
            <tr>
              <th>Code</th>
              <th>Offer</th>
              <th>Rules</th>
              <th className="r">Uses</th>
              <th className="r">Discount given</th>
              <th className="r">Sales</th>
              <th>Status</th>
              <th>On</th>
              <th>
                <span className="sr">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {draft.coupons.map((c) => {
              const u = usage(c.code);
              const [st, tone] = state(c);
              return (
                <tr key={c.code}>
                  <td>
                    <b style={{ letterSpacing: '.06em' }}>{c.code}</b>
                  </td>
                  <td>{c.label}</td>
                  <td>
                    <small className="muted">
                      Min {inr(c.min)}
                      {c.firstOrder ? ' · first order' : ''}
                      {c.limit ? ` · ${c.limit} uses` : ''}
                      {c.from || c.to ? ` · ${c.from || '…'} to ${c.to || '…'}` : ''}
                    </small>
                  </td>
                  <td className="r">{u.n}</td>
                  <td className="r">{inr(u.disc)}</td>
                  <td className="r">{inr(u.rev)}</td>
                  <td>
                    <Pill tone={tone}>{st}</Pill>
                  </td>
                  <td>
                    <Toggle
                      on={c.active}
                      label={`${c.code} active`}
                      onChange={(v) =>
                        save(
                          draft.coupons.map((x) => (x.code === c.code ? { ...x, active: v } : x)),
                          v ? 'Activated coupon' : 'Deactivated coupon',
                          c.code,
                        )
                      }
                    />
                  </td>
                  <td>
                    <div className="a-row" style={{ gap: 2 }}>
                      <button
                        className="a-icon"
                        onClick={() => {
                          setErr('');
                          setEdit({ ...clone(c), orig: c.code });
                        }}
                        aria-label={`Edit ${c.code}`}
                      >
                        <Pencil size={15} />
                      </button>
                      <button
                        className="a-icon"
                        onClick={() =>
                          save(
                            draft.coupons.filter((x) => x.code !== c.code),
                            'Deleted coupon',
                            c.code,
                          )
                        }
                        aria-label={`Delete ${c.code}`}
                        disabled={draft.offers.some((o) => o.code === c.code)}
                        title={draft.offers.some((o) => o.code === c.code) ? 'Used by an offer banner' : 'Delete'}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {edit && (
        <Drawer
          title={edit.orig ? edit.orig : 'New coupon'}
          sub="Codes are checked again at checkout in production."
          onClose={() => setEdit(null)}
          foot={
            <>
              {err && (
                <span className="a-err a-grow" role="alert" style={{ margin: 0 }}>
                  {err}
                </span>
              )}
              <button className="a-btn gold" onClick={submit}>
                Save to draft
              </button>
            </>
          }
        >
          <div className="a-form">
            <Field label="Code">
              {(id) => (
                <input
                  id={id}
                  value={edit.code}
                  disabled={!!edit.orig}
                  onChange={(e) => setEdit({ ...edit, code: e.target.value.toUpperCase() })}
                  maxLength={16}
                />
              )}
            </Field>
            <Field label="Type">
              {(id) => (
                <select id={id} value={edit.type} onChange={(e) => setEdit({ ...edit, type: e.target.value })}>
                  <option value="pct">Percentage off</option>
                  <option value="flat">Flat amount off</option>
                </select>
              )}
            </Field>
            <Field label={edit.type === 'pct' ? 'Percent off' : 'Rupees off'}>
              {(id) => (
                <input
                  id={id}
                  type="number"
                  min="1"
                  value={edit.value}
                  onChange={(e) => setEdit({ ...edit, value: e.target.value })}
                />
              )}
            </Field>
            <Field label="Minimum order (₹)">
              {(id) => (
                <input
                  id={id}
                  type="number"
                  min="0"
                  value={edit.min}
                  onChange={(e) => setEdit({ ...edit, min: e.target.value })}
                />
              )}
            </Field>
            <Field label="Label guests see" wide hint="Leave empty to generate one">
              {(id) => (
                <input
                  id={id}
                  value={edit.label}
                  onChange={(e) => setEdit({ ...edit, label: e.target.value })}
                  maxLength={80}
                />
              )}
            </Field>
            <Field label="Starts">
              {(id) => (
                <input
                  id={id}
                  type="date"
                  value={edit.from}
                  onChange={(e) => setEdit({ ...edit, from: e.target.value })}
                />
              )}
            </Field>
            <Field label="Ends">
              {(id) => (
                <input id={id} type="date" value={edit.to} onChange={(e) => setEdit({ ...edit, to: e.target.value })} />
              )}
            </Field>
            <Field label="Total uses allowed" hint="0 for unlimited">
              {(id) => (
                <input
                  id={id}
                  type="number"
                  min="0"
                  value={edit.limit}
                  onChange={(e) => setEdit({ ...edit, limit: e.target.value })}
                />
              )}
            </Field>
            <div className="a-field">
              <span className="a-lbl">Rules</span>
              <label className="a-check">
                <input
                  type="checkbox"
                  checked={edit.firstOrder}
                  onChange={(e) => setEdit({ ...edit, firstOrder: e.target.checked })}
                />{' '}
                First order only
              </label>
              <label className="a-check">
                <input
                  type="checkbox"
                  checked={edit.active}
                  onChange={(e) => setEdit({ ...edit, active: e.target.checked })}
                />{' '}
                Active
              </label>
            </div>
          </div>
        </Drawer>
      )}
    </Card>
  );
}

function Banners() {
  const a = useAdmin();
  const { draft, setDraft } = a;
  const [edit, setEdit] = useState(null);
  const save = (offers, action, target) => setDraft({ ...draft, offers }, action, target);
  return (
    <Card
      title="Offer banners"
      sub="The offer cards on the home page. Each one links to a coupon, and hides itself if that coupon is off."
      actions={
        <button
          className="a-btn gold sm"
          onClick={() =>
            setEdit({ code: draft.coupons[0]?.code || '', title: '', sub: '', active: false, tr: {}, isNew: true })
          }
        >
          <Plus size={14} /> New banner
        </button>
      }
    >
      {draft.offers.length ? (
        <div className="a-grid g-3">
          {draft.offers.map((o, i) => {
            const cp = draft.coupons.find((c) => c.code === o.code);
            return (
              <div
                key={o.code + i}
                className="a-hero"
                style={{ display: 'block', padding: 20, margin: 0, opacity: o.active ? 1 : 0.55 }}
              >
                <span className="a-pill gold">{o.code}</span>
                <h2 style={{ fontSize: 26, marginTop: 10 }}>{o.title}</h2>
                <p>{o.sub}</p>
                <div className="a-row" style={{ marginTop: 14 }}>
                  <Toggle
                    on={o.active}
                    label={`${o.title} on site`}
                    onChange={(v) =>
                      save(
                        draft.offers.map((x, j) => (j === i ? { ...x, active: v } : x)),
                        v ? 'Activated banner' : 'Deactivated banner',
                        o.title,
                      )
                    }
                  />
                  {!cp?.active && <span className="a-pill bad">Coupon off</span>}
                  <span className="a-grow" />
                  <button className="a-btn xs" onClick={() => setEdit({ ...clone(o), idx: i })}>
                    Edit
                  </button>
                  <button
                    className="a-btn xs danger"
                    onClick={() =>
                      save(
                        draft.offers.filter((_, j) => j !== i),
                        'Deleted banner',
                        o.title,
                      )
                    }
                  >
                    Delete
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <Empty icon={Megaphone} title="No offer banners" />
      )}
      {edit && (
        <Drawer
          title={edit.isNew ? 'New offer banner' : edit.title}
          onClose={() => setEdit(null)}
          foot={
            <button
              className="a-btn gold"
              disabled={!edit.title.trim() || !edit.code}
              onClick={() => {
                const { idx, isNew, ...o } = edit;
                save(
                  isNew ? [...draft.offers, o] : draft.offers.map((x, j) => (j === idx ? o : x)),
                  isNew ? 'Added banner' : 'Edited banner',
                  o.title,
                );
                setEdit(null);
              }}
            >
              Save to draft
            </button>
          }
        >
          <div className="a-form">
            <Field label="Coupon" wide>
              {(id) => (
                <select id={id} value={edit.code} onChange={(e) => setEdit({ ...edit, code: e.target.value })}>
                  {draft.coupons.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} · {c.label}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label="Headline" wide>
              {(id) => (
                <input
                  id={id}
                  value={edit.title}
                  maxLength={40}
                  onChange={(e) => setEdit({ ...edit, title: e.target.value })}
                />
              )}
            </Field>
            <Field label="Supporting line" wide>
              {(id) => (
                <input
                  id={id}
                  value={edit.sub}
                  maxLength={70}
                  onChange={(e) => setEdit({ ...edit, sub: e.target.value })}
                />
              )}
            </Field>
            {LANGS.map(([k, l]) => (
              <Field key={k} label={`${l} headline and line`} wide>
                {(id) => (
                  <div className="a-row" lang={k} dir={k === 'ur' ? 'rtl' : 'ltr'}>
                    <input
                      id={id}
                      className="a-in"
                      placeholder="Headline"
                      value={edit.tr?.[k]?.title || ''}
                      onChange={(e) =>
                        setEdit({
                          ...edit,
                          tr: { ...edit.tr, [k]: { ...(edit.tr?.[k] || {}), title: e.target.value } },
                        })
                      }
                    />
                    <input
                      className="a-in"
                      aria-label={`${l} supporting line`}
                      placeholder="Line"
                      value={edit.tr?.[k]?.sub || ''}
                      onChange={(e) =>
                        setEdit({ ...edit, tr: { ...edit.tr, [k]: { ...(edit.tr?.[k] || {}), sub: e.target.value } } })
                      }
                    />
                  </div>
                )}
              </Field>
            ))}
          </div>
        </Drawer>
      )}
    </Card>
  );
}

function Bar() {
  const a = useAdmin();
  const { draft, setDraft } = a;
  const [rows, setRows] = useState(() => clone(draft.announcements));
  const dirty = JSON.stringify(rows) !== JSON.stringify(draft.announcements);
  const move = (i, d) => {
    const j = i + d;
    if (j < 0 || j >= rows.length) return;
    const r = [...rows];
    [r[i], r[j]] = [r[j], r[i]];
    setRows(r);
  };
  return (
    <Card
      title="Announcement bar"
      sub="The rotating line at the top of the site. Built-in lines are translated; new lines show in English until translated."
      actions={
        <>
          <button className="a-btn sm" onClick={() => setRows([...rows, { text: '', active: true }])}>
            <Plus size={14} /> Add line
          </button>
          <button
            className="a-btn gold sm"
            disabled={!dirty || rows.some((r) => !r.text.trim())}
            onClick={() => {
              setDraft(
                { ...draft, announcements: rows.map((r) => ({ ...r, text: r.text.trim() })) },
                'Edited announcement bar',
              );
              a.toast('Announcement bar saved to draft');
            }}
          >
            Save to draft
          </button>
        </>
      }
    >
      <ul className="a-list">
        {rows.map((r, i) => (
          <li key={i}>
            <div className="a-row" style={{ gap: 2 }}>
              <button className="a-icon" onClick={() => move(i, -1)} aria-label="Move up" disabled={!i}>
                <ArrowUp size={15} />
              </button>
              <button
                className="a-icon"
                onClick={() => move(i, 1)}
                aria-label="Move down"
                disabled={i === rows.length - 1}
              >
                <ArrowDown size={15} />
              </button>
            </div>
            <input
              className="a-in a-grow"
              value={r.text}
              maxLength={110}
              onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))}
              aria-label={`Announcement ${i + 1}`}
            />
            <Toggle
              on={r.active}
              label={`Announcement ${i + 1} on site`}
              onChange={(v) => setRows(rows.map((x, j) => (j === i ? { ...x, active: v } : x)))}
            />
            <button
              className="a-icon"
              onClick={() => setRows(rows.filter((_, j) => j !== i))}
              aria-label={`Remove announcement ${i + 1}`}
            >
              <Trash2 size={15} />
            </button>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Seo() {
  const a = useAdmin();
  const { draft, setDraft } = a;
  const seo0 = draft.settings.seo || {
    title: 'Imperial Biryani | Authentic Mughlai Cuisine, Order Online',
    desc: 'Order royal dum biryani, charcoal mandi, tandoori kebabs and Mughlai curries from Imperial Biryani. Live tracking, UPI payments, banquet and rooftop cafe.',
  };
  const [seo, setSeo] = useState(seo0);
  return (
    <div className="a-grid g-2">
      <Card
        title="Search listing"
        sub="Page title and description used by search engines and link previews."
        actions={
          <button
            className="a-btn gold sm"
            disabled={JSON.stringify(seo) === JSON.stringify(seo0)}
            onClick={() => {
              setDraft({ ...draft, settings: { ...draft.settings, seo } }, 'Edited search listing');
              a.toast('Search listing saved to draft');
            }}
          >
            Save to draft
          </button>
        }
      >
        <div className="a-form">
          <Field label="Page title" wide hint={`${seo.title.length} characters. Aim for 50 to 60.`}>
            {(id) => (
              <input
                id={id}
                value={seo.title}
                maxLength={80}
                onChange={(e) => setSeo({ ...seo, title: e.target.value })}
              />
            )}
          </Field>
          <Field label="Description" wide hint={`${seo.desc.length} characters. Aim for 140 to 160.`}>
            {(id) => (
              <textarea
                id={id}
                value={seo.desc}
                maxLength={200}
                onChange={(e) => setSeo({ ...seo, desc: e.target.value })}
              />
            )}
          </Field>
        </div>
      </Card>
      <Card title="Preview" sub="Approximate appearance in search results">
        <div style={{ fontFamily: 'Arial, sans-serif', maxWidth: 600 }}>
          <small style={{ color: '#4d5156' }}>imperialbiryani.in</small>
          <p style={{ color: '#1a0dab', fontSize: 20, lineHeight: 1.3, margin: '4px 0' }}>
            {seo.title.slice(0, 60)}
            {seo.title.length > 60 ? '…' : ''}
          </p>
          <p style={{ color: '#4d5156', fontSize: 14 }}>
            {seo.desc.slice(0, 160)}
            {seo.desc.length > 160 ? '…' : ''}
          </p>
        </div>
        <p className="muted" style={{ fontSize: 12, marginTop: 14 }}>
          The domain shown is illustrative. Structured data for the restaurant is generated automatically.
        </p>
      </Card>
    </div>
  );
}
