import { useMemo, useState } from 'react';
import {
  Archive,
  ArrowDown,
  ArrowUp,
  Copy,
  Languages,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  UtensilsCrossed,
} from 'lucide-react';
import { useAdmin } from '../main.jsx';
import * as api from '../live.js';
import { Card, Confirm, Drawer, Empty, Field, PageHead, Pill, Seg, Tabs, Toggle } from '../ui.jsx';
import { IMAGES } from '../images.js';
import { inr } from '../store.js';
import hi from '../../i18n/hi.json' with { type: 'json' };
import bn from '../../i18n/bn.json' with { type: 'json' };
import ur from '../../i18n/ur.json' with { type: 'json' };

const DICT = { hi, bn, ur };
/** A language counts as covered when the dish has its own translation or the built-in one. */
const hasLang = (d, k) => !!(d.tr?.[k]?.name || DICT[k][d.name]);

const LANGS = [
  ['hi', 'हिन्दी'],
  ['bn', 'বাংলা'],
  ['ur', 'اردو'],
];
const TAGS = ['Signature', 'Chef’s Pick', 'Bestseller', 'Sharing', 'New', 'Healthy'];
const slug = (s) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40) || 'dish';
const clone = (o) => JSON.parse(JSON.stringify(o));

export function MenuPage() {
  const [tab, setTab] = useState('dishes');
  const { draft } = useAdmin();
  return (
    <>
      <PageHead
        eyebrow="Content"
        title="Menu"
        sub="Changes are saved to the draft. Preview them, then publish to the live site."
      />
      <Tabs
        tabs={[
          ['dishes', 'Dishes', draft.menu.filter((d) => !d.archived).length],
          ['cats', 'Categories', draft.categories.length],
          ['addons', 'Add-ons', draft.addons.length],
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === 'dishes' && <Dishes />}
      {tab === 'cats' && <Categories />}
      {tab === 'addons' && <Addons />}
    </>
  );
}

/* ------------------------------------------------------------------ dishes */
function Dishes() {
  const a = useAdmin();
  const { draft, setDraft, history } = a;
  const [cat, setCat] = useState('all');
  const [status, setStatus] = useState('live');
  const [sel, setSel] = useState([]);
  const [edit, setEdit] = useState(null);
  const [ask, setAsk] = useState(null);
  const catLabel = Object.fromEntries(draft.categories.map((c) => [c.id, c.label]));
  const catOrder = Object.fromEntries(draft.categories.map((c) => [c.id, c.order]));
  const ordered = useMemo(
    () => new Set(history.filter((o) => !o.sample).flatMap((o) => o.items.map((c) => c.id))),
    [history],
  );
  const q = a.q.trim().toLowerCase();
  const rows = draft.menu
    .filter((d) => (cat === 'all' ? true : d.cat === cat))
    .filter((d) =>
      status === 'live'
        ? !d.archived
        : status === 'hidden'
          ? !d.active && !d.archived
          : status === 'archived'
            ? d.archived
            : true,
    )
    .filter((d) => !q || `${d.name} ${d.desc} ${d.tags.join(' ')}`.toLowerCase().includes(q))
    .sort((x, y) => (catOrder[x.cat] ?? 0) - (catOrder[y.cat] ?? 0) || (x.order ?? 0) - (y.order ?? 0));

  const save = (menu, action, target, detail) => setDraft({ ...draft, menu }, action, target, detail);
  const patch = (ids, fn, action) => {
    const set = new Set(ids);
    save(
      draft.menu.map((d) => (set.has(d.id) ? fn({ ...d }) : d)),
      action,
      ids.length === 1 ? draft.menu.find((d) => d.id === ids[0])?.name : `${ids.length} dishes`,
    );
    setSel([]);
    a.toast(`${action}. Saved to draft.`);
  };
  const move = (d, dir) => {
    const same = draft.menu
      .filter((x) => x.cat === d.cat && !x.archived)
      .sort((x, y) => (x.order ?? 0) - (y.order ?? 0));
    const i = same.findIndex((x) => x.id === d.id);
    const j = i + dir;
    if (j < 0 || j >= same.length) return;
    const other = same[j];
    const ord = { [d.id]: other.order ?? j, [other.id]: d.order ?? i };
    if (ord[d.id] === ord[other.id]) ord[d.id] += dir;
    save(
      draft.menu.map((x) => (x.id in ord ? { ...x, order: ord[x.id] } : x)),
      'Reordered dishes',
      d.name,
    );
  };
  const blank = () => ({
    id: '',
    cat: cat !== 'all' ? cat : draft.categories[0]?.id,
    name: '',
    desc: '',
    image: null,
    portions: [['Regular', 0]],
    veg: false,
    spice: 2,
    tags: [],
    rating: null,
    time: 20,
    serves: '',
    active: false,
    archived: false,
    order: 999,
    tr: {},
    sched: null,
  });
  const all = rows.length > 0 && rows.every((d) => sel.includes(d.id));
  return (
    <>
      <div className="a-toolbar">
        <select className="a-in" value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Category">
          <option value="all">All categories</option>
          {draft.categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
        <Seg
          label="Status"
          value={status}
          onChange={setStatus}
          options={[
            ['live', 'Current'],
            ['hidden', 'Hidden'],
            ['archived', 'Archived'],
            ['all', 'All'],
          ]}
        />
        <span className="a-grow" />
        <button className="a-btn gold" onClick={() => setEdit(blank())}>
          <Plus size={15} /> New dish
        </button>
      </div>
      {sel.length > 0 && (
        <div className="a-bulk" role="region" aria-label="Bulk actions">
          {sel.length} selected
          <span className="a-grow" />
          <button
            className="a-btn sm"
            onClick={() => patch(sel, (d) => ({ ...d, active: true, archived: false }), 'Activated')}
          >
            Activate
          </button>
          <button className="a-btn sm" onClick={() => patch(sel, (d) => ({ ...d, active: false }), 'Deactivated')}>
            Deactivate
          </button>
          <button
            className="a-btn sm"
            onClick={() => patch(sel, (d) => ({ ...d, archived: true, active: false }), 'Archived')}
          >
            Archive
          </button>
          <button className="a-btn sm" onClick={() => setSel([])}>
            Clear
          </button>
        </div>
      )}
      <Card pad={false}>
        {rows.length ? (
          <div className="a-table-wrap">
            <table className="a-table">
              <thead>
                <tr>
                  <th>
                    <input
                      type="checkbox"
                      aria-label="Select all"
                      checked={all}
                      onChange={() => setSel(all ? [] : rows.map((d) => d.id))}
                    />
                  </th>
                  <th>Dish</th>
                  <th>Category</th>
                  <th className="r">Price</th>
                  <th>Tags</th>
                  <th>Languages</th>
                  <th>On site</th>
                  <th>Order</th>
                  <th>
                    <span className="sr">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((d) => {
                  const prices = d.portions.map((p) => p[1]);
                  const langs = LANGS.filter(([k]) => hasLang(d, k)).length;
                  return (
                    <tr key={d.id} className={d.archived || !d.active ? 'dim' : ''}>
                      <td>
                        <input
                          type="checkbox"
                          aria-label={`Select ${d.name}`}
                          checked={sel.includes(d.id)}
                          onChange={() =>
                            setSel((s) => (s.includes(d.id) ? s.filter((x) => x !== d.id) : [...s, d.id]))
                          }
                        />
                      </td>
                      <td>
                        <div className="a-dish">
                          {d.image ? (
                            <img className="a-thumb" src={d.image} alt="" loading="lazy" />
                          ) : (
                            <span className="a-thumb" />
                          )}
                          <div>
                            <b>
                              <span
                                role="img"
                                className={'a-veg' + (d.veg ? '' : ' nv')}
                                aria-label={d.veg ? 'Veg' : 'Non-veg'}
                              />{' '}
                              {d.name}
                            </b>
                            <small>
                              {d.portions.length} portion{d.portions.length > 1 ? 's' : ''}
                              {d.sched?.from ? ` · ${d.sched.from} to ${d.sched.to}` : ''}
                            </small>
                          </div>
                        </div>
                      </td>
                      <td>{catLabel[d.cat] || d.cat}</td>
                      <td className="r">
                        {inr(Math.min(...prices))}
                        {prices.length > 1 ? ` to ${inr(Math.max(...prices))}` : ''}
                      </td>
                      <td>
                        <div className="a-chips">
                          {d.tags.slice(0, 2).map((t) => (
                            <Pill key={t} tone="gold">
                              {t}
                            </Pill>
                          ))}
                        </div>
                      </td>
                      <td>
                        <Pill tone={langs === 3 ? 'ok' : 'warn'}>
                          {langs === 3 ? 'All 4' : langs ? `EN + ${langs}` : 'English only'}
                        </Pill>
                      </td>
                      <td>
                        {d.archived ? (
                          <Pill>Archived</Pill>
                        ) : (
                          <Toggle
                            on={d.active}
                            label={`${d.name} on site`}
                            onChange={(v) =>
                              patch([d.id], (x) => ({ ...x, active: v }), v ? 'Activated' : 'Deactivated')
                            }
                          />
                        )}
                      </td>
                      <td>
                        <div className="a-row" style={{ gap: 2 }}>
                          <button className="a-icon" onClick={() => move(d, -1)} aria-label={`Move ${d.name} up`}>
                            <ArrowUp size={15} />
                          </button>
                          <button className="a-icon" onClick={() => move(d, 1)} aria-label={`Move ${d.name} down`}>
                            <ArrowDown size={15} />
                          </button>
                        </div>
                      </td>
                      <td>
                        <div className="a-row" style={{ gap: 2 }}>
                          <button className="a-icon" onClick={() => setEdit(clone(d))} aria-label={`Edit ${d.name}`}>
                            <Pencil size={15} />
                          </button>
                          {d.archived ? (
                            <>
                              <button
                                className="a-icon"
                                onClick={() => patch([d.id], (x) => ({ ...x, archived: false }), 'Restored')}
                                aria-label={`Restore ${d.name}`}
                              >
                                <RotateCcw size={15} />
                              </button>
                              {!ordered.has(d.id) && (
                                <button
                                  className="a-icon"
                                  onClick={() => setAsk(d)}
                                  aria-label={`Delete ${d.name} permanently`}
                                >
                                  <Trash2 size={15} />
                                </button>
                              )}
                            </>
                          ) : (
                            <button
                              className="a-icon"
                              onClick={() =>
                                patch([d.id], (x) => ({ ...x, archived: true, active: false }), 'Archived')
                              }
                              aria-label={`Archive ${d.name}`}
                            >
                              <Archive size={15} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty icon={UtensilsCrossed} title="No dishes here">
            Change the filters or add a new dish.
          </Empty>
        )}
      </Card>
      <p className="muted" style={{ fontSize: 12, marginTop: 10 }}>
        Delete archives a dish so past orders and invoices keep resolving. A permanent delete is offered only for dishes
        that were never ordered.
      </p>
      {edit && <DishEditor d={edit} onClose={() => setEdit(null)} />}
      {ask && (
        <Confirm
          title={`Delete ${ask.name}?`}
          body="This dish was never ordered, so it can be removed permanently from the draft."
          cta="Delete permanently"
          danger
          onNo={() => setAsk(null)}
          onYes={() => {
            save(
              draft.menu.filter((x) => x.id !== ask.id),
              'Deleted dish',
              ask.name,
            );
            setAsk(null);
          }}
        />
      )}
    </>
  );
}

function DishEditor({ d: init, onClose }) {
  const a = useAdmin();
  const { draft, setDraft } = a;
  const [d, setD] = useState(init);
  const [err, setErr] = useState('');
  const isNew = !init.id;
  const set = (k, v) => setD((x) => ({ ...x, [k]: v }));
  const setTr = (lang, k, v) =>
    setD((x) => ({ ...x, tr: { ...(x.tr || {}), [lang]: { ...(x.tr?.[lang] || {}), [k]: v } } }));
  const save = (dup) => {
    if (!d.name.trim()) return setErr('Add a dish name.');
    if (!d.portions.length || d.portions.some((p) => !p[0].trim() || !(Number(p[1]) > 0)))
      return setErr('Every portion needs a label and a price above zero.');
    if (d.sched && !!d.sched.from !== !!d.sched.to) return setErr('Give both a start and an end time, or neither.');
    const clean = {
      ...d,
      name: d.name.trim(),
      desc: d.desc.trim(),
      portions: d.portions.map(([l, p]) => [l.trim(), Number(p)]),
      time: Number(d.time) || null,
    };
    let menu;
    if (isNew || dup) {
      let id = slug(clean.name);
      while (draft.menu.some((x) => x.id === id)) id += '-2';
      const order = Math.max(0, ...draft.menu.filter((x) => x.cat === clean.cat).map((x) => x.order ?? 0)) + 1;
      menu = [
        ...draft.menu,
        { ...clean, id, order, name: dup ? clean.name + ' (copy)' : clean.name, active: dup ? false : clean.active },
      ];
    } else menu = draft.menu.map((x) => (x.id === d.id ? clean : x));
    setDraft({ ...draft, menu }, isNew ? 'Added dish' : dup ? 'Duplicated dish' : 'Edited dish', clean.name);
    a.toast(`${clean.name} saved to draft`);
    onClose();
  };
  return (
    <Drawer
      wide
      title={isNew ? 'New dish' : d.name}
      sub={isNew ? 'Starts hidden until you switch it on and publish.' : 'Edits are saved to the draft.'}
      onClose={onClose}
      foot={
        <>
          {err && (
            <span className="a-err a-grow" role="alert" style={{ margin: 0 }}>
              {err}
            </span>
          )}
          {!isNew && (
            <button className="a-btn" onClick={() => save(true)}>
              <Copy size={14} /> Duplicate
            </button>
          )}
          <button className="a-btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="a-btn gold" onClick={() => save(false)}>
            Save to draft
          </button>
        </>
      }
    >
      <p className="a-sec">Basics</p>
      <div className="a-form">
        <Field label="Dish name (English)" wide>
          {(id) => <input id={id} value={d.name} onChange={(e) => set('name', e.target.value)} maxLength={80} />}
        </Field>
        <Field
          label="Description"
          wide
          hint={`${d.desc.length}/240. Describe the dish honestly: ingredients, method, portion.`}
        >
          {(id) => <textarea id={id} value={d.desc} maxLength={240} onChange={(e) => set('desc', e.target.value)} />}
        </Field>
        <Field label="Category">
          {(id) => (
            <select id={id} value={d.cat} onChange={(e) => set('cat', e.target.value)}>
              {draft.categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Diet">
          {(id) => (
            <select id={id} value={d.veg ? 'veg' : 'nv'} onChange={(e) => set('veg', e.target.value === 'veg')}>
              <option value="nv">Non-vegetarian</option>
              <option value="veg">Vegetarian</option>
            </select>
          )}
        </Field>
        <Field label="Spice level">
          {(id) => (
            <select id={id} value={d.spice} onChange={(e) => set('spice', Number(e.target.value))}>
              {['Not spicy', 'Mild', 'Medium', 'Hot'].map((l, i) => (
                <option key={l} value={i}>
                  {l}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Prep time (minutes)">
          {(id) => (
            <input
              id={id}
              type="number"
              min="1"
              max="120"
              value={d.time || ''}
              onChange={(e) => set('time', e.target.value)}
            />
          )}
        </Field>
        <Field label="Serves" hint="Optional, for example 2-4">
          {(id) => (
            <input id={id} value={d.serves || ''} onChange={(e) => set('serves', e.target.value)} maxLength={12} />
          )}
        </Field>
        <div className="a-field">
          <span className="a-lbl">Show on site</span>
          <div className="a-row">
            <Toggle on={d.active} label="Show on site" onChange={(v) => set('active', v)} />
            <span>{d.active ? 'Visible after publish' : 'Hidden'}</span>
          </div>
        </div>
      </div>

      <p className="a-sec">Portions and prices</p>
      {d.portions.map((p, i) => (
        <div className="a-port" key={i}>
          <input
            className="a-in"
            aria-label={`Portion ${i + 1} label`}
            value={p[0]}
            onChange={(e) =>
              set(
                'portions',
                d.portions.map((x, j) => (j === i ? [e.target.value, x[1]] : x)),
              )
            }
          />
          <input
            className="a-in"
            aria-label={`Portion ${i + 1} price in rupees`}
            type="number"
            min="1"
            value={p[1]}
            onChange={(e) =>
              set(
                'portions',
                d.portions.map((x, j) => (j === i ? [x[0], e.target.value] : x)),
              )
            }
          />
          <button
            className="a-icon"
            aria-label={`Remove portion ${i + 1}`}
            disabled={d.portions.length < 2}
            onClick={() =>
              set(
                'portions',
                d.portions.filter((_, j) => j !== i),
              )
            }
          >
            <Trash2 size={15} />
          </button>
        </div>
      ))}
      <button className="a-btn sm" onClick={() => set('portions', [...d.portions, ['', 0]])}>
        <Plus size={14} /> Add portion
      </button>
      <p className="muted" style={{ fontSize: 12, marginTop: 6 }}>
        Prices are indicative until the restaurant confirms its price list.
      </p>

      <p className="a-sec">Tags</p>
      <div className="a-chips">
        {TAGS.map((t) => (
          <button
            key={t}
            className="a-chip"
            aria-pressed={d.tags.includes(t)}
            onClick={() => set('tags', d.tags.includes(t) ? d.tags.filter((x) => x !== t) : [...d.tags, t])}
          >
            {t}
          </button>
        ))}
      </div>
      <p className="muted" style={{ fontSize: 12, marginTop: 6 }}>
        The first tag shows as the badge on the dish card. Signature and Chef’s Pick place the dish in the Signatures
        showcase.
      </p>

      <p className="a-sec">Availability window</p>
      <div className="a-form">
        <Field label="Available from" hint="Leave both empty for all day">
          {(id) => (
            <input
              id={id}
              type="time"
              value={d.sched?.from || ''}
              onChange={(e) => set('sched', { ...(d.sched || {}), from: e.target.value })}
            />
          )}
        </Field>
        <Field label="Available until">
          {(id) => (
            <input
              id={id}
              type="time"
              value={d.sched?.to || ''}
              onChange={(e) => set('sched', { ...(d.sched || {}), to: e.target.value })}
            />
          )}
        </Field>
      </div>

      <p className="a-sec">Photograph</p>
      {a.isLive && (
        <label className="a-btn sm" style={{ marginBottom: 10 }}>
          Upload a photograph
          <input
            type="file"
            accept="image/webp,image/jpeg,image/png,image/avif"
            className="sr"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              if (f.size > 3 * 1024 * 1024) return setErr('Images must be under 3 MB.');
              api
                .uploadPhoto(f)
                .then((url) => set('image', url))
                .catch((x) => setErr(x.message));
            }}
          />
        </label>
      )}
      <div className="a-pics" role="group" aria-label="Choose a photograph">
        {[...(d.image && !IMAGES.includes(d.image) ? [d.image] : []), ...IMAGES].map((src) => (
          <button
            key={src}
            aria-pressed={d.image === src}
            onClick={() => set('image', src)}
            title={src.replace('./img/', '')}
          >
            <img
              src={src}
              alt={src
                .replace('./img/ib-', '')
                .replace(/\.\w+$/, '')
                .replace(/-/g, ' ')}
              loading="lazy"
            />
          </button>
        ))}
      </div>
      <p className="muted" style={{ fontSize: 12, marginTop: 6 }}>
        Use only the restaurant’s own photographs. WebP, JPEG, PNG or AVIF under 3 MB.
      </p>

      <p className="a-sec">
        <Languages size={14} /> Translations
      </p>
      <p className="muted" style={{ fontSize: 12.5, marginBottom: 10 }}>
        Shown when a guest picks that language. Leave empty to use the built-in translation, or English for a new dish.
      </p>
      {LANGS.map(([k, l]) => (
        <div className="a-form" key={k} style={{ marginBottom: 12 }} dir={k === 'ur' ? 'rtl' : 'ltr'} lang={k}>
          <Field label={`${l} name`}>
            {(id) => (
              <input
                id={id}
                value={d.tr?.[k]?.name || ''}
                placeholder={DICT[k][init.name] || ''}
                onChange={(e) => setTr(k, 'name', e.target.value)}
              />
            )}
          </Field>
          <Field label={`${l} description`}>
            {(id) => (
              <input
                id={id}
                value={d.tr?.[k]?.desc || ''}
                placeholder={DICT[k][init.desc] || ''}
                onChange={(e) => setTr(k, 'desc', e.target.value)}
              />
            )}
          </Field>
        </div>
      ))}
    </Drawer>
  );
}

/* ------------------------------------------------------------------ categories */
function Categories() {
  const a = useAdmin();
  const { draft, setDraft } = a;
  const [edit, setEdit] = useState(null);
  const cats = [...draft.categories].sort((x, y) => (x.order ?? 0) - (y.order ?? 0));
  const count = (id) => draft.menu.filter((d) => d.cat === id && !d.archived).length;
  const save = (categories, action, target) => setDraft({ ...draft, categories }, action, target);
  const move = (i, dir) => {
    const j = i + dir;
    if (j < 0 || j >= cats.length) return;
    const next = cats.map((c, k) => ({ ...c, order: k === i ? j : k === j ? i : k }));
    save(next, 'Reordered categories', cats[i].label);
  };
  return (
    <Card
      title="Categories"
      sub="Order here is the order of the menu tabs on the site."
      actions={
        <button className="a-btn gold sm" onClick={() => setEdit({ id: '', label: '', active: true, tr: {} })}>
          <Plus size={14} /> New category
        </button>
      }
    >
      <ul className="a-list">
        {cats.map((c, i) => (
          <li key={c.id}>
            <div className="a-row" style={{ gap: 2 }}>
              <button className="a-icon" onClick={() => move(i, -1)} aria-label={`Move ${c.label} up`} disabled={!i}>
                <ArrowUp size={15} />
              </button>
              <button
                className="a-icon"
                onClick={() => move(i, 1)}
                aria-label={`Move ${c.label} down`}
                disabled={i === cats.length - 1}
              >
                <ArrowDown size={15} />
              </button>
            </div>
            <div className="a-grow">
              <b>{c.label}</b>
              <small>{count(c.id)} dishes</small>
            </div>
            <Toggle
              on={c.active}
              label={`${c.label} on site`}
              onChange={(v) =>
                save(
                  draft.categories.map((x) => (x.id === c.id ? { ...x, active: v } : x)),
                  v ? 'Activated category' : 'Deactivated category',
                  c.label,
                )
              }
            />
            <button className="a-icon" onClick={() => setEdit(clone(c))} aria-label={`Edit ${c.label}`}>
              <Pencil size={15} />
            </button>
            <button
              className="a-icon"
              disabled={count(c.id) > 0}
              title={count(c.id) ? 'Move or archive its dishes first' : 'Delete'}
              onClick={() =>
                save(
                  draft.categories.filter((x) => x.id !== c.id),
                  'Deleted category',
                  c.label,
                )
              }
              aria-label={`Delete ${c.label}`}
            >
              <Trash2 size={15} />
            </button>
          </li>
        ))}
      </ul>
      {edit && (
        <Drawer
          title={edit.id ? edit.label : 'New category'}
          onClose={() => setEdit(null)}
          foot={
            <button
              className="a-btn gold"
              disabled={!edit.label.trim()}
              onClick={() => {
                if (edit.id)
                  save(
                    draft.categories.map((x) => (x.id === edit.id ? edit : x)),
                    'Edited category',
                    edit.label,
                  );
                else {
                  let id = slug(edit.label);
                  while (draft.categories.some((x) => x.id === id) || id === 'all') id += '-2';
                  save([...draft.categories, { ...edit, id, order: cats.length }], 'Added category', edit.label);
                }
                setEdit(null);
              }}
            >
              Save to draft
            </button>
          }
        >
          <div className="a-form">
            <Field label="Name (English)" wide>
              {(id) => (
                <input
                  id={id}
                  value={edit.label}
                  onChange={(e) => setEdit({ ...edit, label: e.target.value })}
                  maxLength={40}
                />
              )}
            </Field>
            {LANGS.map(([k, l]) => (
              <Field key={k} label={`${l} name`}>
                {(id) => (
                  <input
                    id={id}
                    lang={k}
                    dir={k === 'ur' ? 'rtl' : 'ltr'}
                    value={edit.tr?.[k]?.label || ''}
                    onChange={(e) => setEdit({ ...edit, tr: { ...(edit.tr || {}), [k]: { label: e.target.value } } })}
                  />
                )}
              </Field>
            ))}
          </div>
        </Drawer>
      )}
    </Card>
  );
}

/* ------------------------------------------------------------------ add-ons */
function Addons() {
  const a = useAdmin();
  const { draft, setDraft } = a;
  const [rows, setRows] = useState(() => clone(draft.addons));
  const dirty = JSON.stringify(rows) !== JSON.stringify(draft.addons);
  const upd = (i, k, v) => setRows((r) => r.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const valid = rows.every((r) => r.name.trim() && Number(r.price) >= 0);
  return (
    <Card
      title="Add-ons"
      sub="Offered on dishes in the dish sheet, such as extra raita or a leg piece."
      actions={
        <>
          <button
            className="a-btn sm"
            onClick={() =>
              setRows([
                ...rows,
                { id: 'addon-' + Date.now().toString(36), name: '', price: 0, veg: true, active: true },
              ])
            }
          >
            <Plus size={14} /> Add
          </button>
          <button
            className="a-btn gold sm"
            disabled={!dirty || !valid}
            onClick={() => {
              setDraft(
                { ...draft, addons: rows.map((r) => ({ ...r, name: r.name.trim(), price: Number(r.price) })) },
                'Edited add-ons',
              );
              a.toast('Add-ons saved to draft');
            }}
          >
            Save to draft
          </button>
        </>
      }
    >
      <div className="a-table-wrap">
        <table className="a-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Price (₹)</th>
              <th>Diet</th>
              <th>On site</th>
              <th>
                <span className="sr">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.id}>
                <td>
                  <input
                    className="a-in"
                    value={r.name}
                    onChange={(e) => upd(i, 'name', e.target.value)}
                    aria-label="Add-on name"
                  />
                </td>
                <td>
                  <input
                    className="a-in sm"
                    type="number"
                    min="0"
                    value={r.price}
                    onChange={(e) => upd(i, 'price', e.target.value)}
                    aria-label="Price"
                  />
                </td>
                <td>
                  <select
                    className="a-in"
                    value={r.veg ? 'v' : 'n'}
                    onChange={(e) => upd(i, 'veg', e.target.value === 'v')}
                    aria-label="Diet"
                  >
                    <option value="v">Veg</option>
                    <option value="n">Non-veg</option>
                  </select>
                </td>
                <td>
                  <Toggle on={r.active !== false} label={`${r.name} on site`} onChange={(v) => upd(i, 'active', v)} />
                </td>
                <td>
                  <button
                    className="a-icon"
                    onClick={() => setRows(rows.filter((_, j) => j !== i))}
                    aria-label={`Remove ${r.name}`}
                  >
                    <Trash2 size={15} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
