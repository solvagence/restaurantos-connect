// Admin console building blocks: layout pieces, form controls and hand-built SVG charts.
import { useEffect, useId, useRef, useState } from 'react';
import { X } from 'lucide-react';

export function Card({ title, sub, actions, children, className = '', pad = true }) {
  return (
    <section className={'a-card ' + className}>
      {(title || actions) && (
        <header className="a-card-h">
          <div>
            {title && <h3>{title}</h3>}
            {sub && <p className="a-sub">{sub}</p>}
          </div>
          {actions && <div className="a-card-act">{actions}</div>}
        </header>
      )}
      <div className={pad ? 'a-card-b' : ''}>{children}</div>
    </section>
  );
}

export function PageHead({ eyebrow, title, sub, children }) {
  return (
    <header className="a-page-h">
      <div>
        {eyebrow && <p className="a-eyebrow">{eyebrow}</p>}
        <h1>{title}</h1>
        {sub && <p className="a-sub">{sub}</p>}
      </div>
      {children && <div className="a-page-act">{children}</div>}
    </header>
  );
}

/** Headline number with comparison. `delta` is a % change or null. */
export function Kpi({ label, value, delta, hint, icon: Icon, invert }) {
  const up = delta !== null && delta !== undefined && delta >= 0;
  const good = invert ? !up : up;
  return (
    <div className="a-kpi">
      <div className="a-kpi-top">
        <span>{label}</span>
        {Icon && <Icon size={16} aria-hidden="true" />}
      </div>
      <b>{value}</b>
      <small>
        {delta !== null && delta !== undefined && Number.isFinite(delta) ? (
          <em className={good ? 'up' : 'down'}>
            {up ? '▲' : '▼'} {Math.abs(Math.round(delta))}%
          </em>
        ) : null}
        {hint}
      </small>
    </div>
  );
}

export function Pill({ tone = '', children }) {
  return <span className={'a-pill ' + tone}>{children}</span>;
}

export function Toggle({ on, onChange, label, disabled }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={!!on}
      aria-label={label}
      className={'a-switch' + (on ? ' on' : '')}
      onClick={() => onChange(!on)}
      disabled={disabled}
    >
      <i />
    </button>
  );
}

export function Field({ label, hint, children, wide }) {
  const id = useId();
  const child = typeof children === 'function' ? children(id) : children;
  return (
    <div className={'a-field' + (wide ? ' wide' : '')}>
      <label htmlFor={id}>{label}</label>
      {child}
      {hint && <small>{hint}</small>}
    </div>
  );
}

export function Drawer({ title, sub, onClose, children, foot, wide }) {
  const ref = useRef(null);
  useEffect(() => {
    const prev = document.activeElement;
    ref.current?.querySelector('input,select,textarea,button')?.focus();
    const k = (e) => e.key === 'Escape' && onClose();
    addEventListener('keydown', k);
    return () => {
      removeEventListener('keydown', k);
      prev?.focus?.();
    };
  }, [onClose]);
  return (
    <div className="a-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside
        className={'a-drawer' + (wide ? ' wide' : '')}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        ref={ref}
      >
        <header className="a-drawer-h">
          <div>
            <h2>{title}</h2>
            {sub && <p className="a-sub">{sub}</p>}
          </div>
          <button className="a-icon" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </header>
        <div className="a-drawer-b">{children}</div>
        {foot && <footer className="a-drawer-f">{foot}</footer>}
      </aside>
    </div>
  );
}

export function Confirm({ title, body, cta = 'Confirm', danger, onYes, onNo }) {
  return (
    <div className="a-scrim center" onMouseDown={(e) => e.target === e.currentTarget && onNo()}>
      <div className="a-confirm" role="alertdialog" aria-modal="true" aria-label={title}>
        <h2>{title}</h2>
        {body && <p>{body}</p>}
        <div className="a-row end">
          <button className="a-btn ghost" onClick={onNo}>
            Cancel
          </button>
          <button className={'a-btn ' + (danger ? 'danger' : 'gold')} onClick={onYes}>
            {cta}
          </button>
        </div>
      </div>
    </div>
  );
}

export function Empty({ icon: Icon, title, children }) {
  return (
    <div className="a-empty">
      {Icon && (
        <span>
          <Icon size={26} />
        </span>
      )}
      <b>{title}</b>
      {children && <p>{children}</p>}
    </div>
  );
}

export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="a-tabs" role="tablist">
      {tabs.map(([k, l, n]) => (
        <button
          key={k}
          role="tab"
          aria-selected={value === k}
          className={value === k ? 'on' : ''}
          onClick={() => onChange(k)}
        >
          {l}
          {n !== undefined && <i>{n}</i>}
        </button>
      ))}
    </div>
  );
}

export function Seg({ options, value, onChange, label }) {
  return (
    <div className="a-seg" role="radiogroup" aria-label={label}>
      {options.map(([k, l]) => (
        <button
          key={k}
          role="radio"
          aria-checked={value === k}
          className={value === k ? 'on' : ''}
          onClick={() => onChange(k)}
        >
          {l}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ charts (single hue, hover via tooltip) */
function useTip() {
  const [tip, setTip] = useState(null);
  const show = (e, text) => {
    const r = e.currentTarget.ownerSVGElement.getBoundingClientRect();
    const b = e.currentTarget.getBoundingClientRect();
    setTip({ x: b.left - r.left + b.width / 2, y: b.top - r.top, text });
  };
  const el = tip && (
    <div className="a-tip" style={{ left: tip.x, top: tip.y }} role="status">
      {tip.text}
    </div>
  );
  return [show, () => setTip(null), el];
}

/** Vertical bars over time. data: [{label, value, tip}] */
export function Bars({ data, height = 190, fmt = (v) => v, axis = true }) {
  const [show, hide, tipEl] = useTip();
  const max = Math.max(1, ...data.map((d) => d.value));
  const W = 640;
  const gap = data.length > 40 ? 1 : 2;
  const bw = W / data.length;
  const ticks = [0, 0.5, 1].map((t) => t * max);
  const every = Math.ceil(data.length / 8);
  return (
    <div className="a-chart">
      <svg viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" role="img" aria-label="Bar chart">
        {axis &&
          ticks.map((t, i) => (
            <g key={i}>
              <line
                x1="0"
                x2={W}
                y1={height - (t / max) * height + 0.5}
                y2={height - (t / max) * height + 0.5}
                className="grid"
              />
            </g>
          ))}
        {data.map((d, i) => {
          const h = Math.max(d.value ? 2 : 0, (d.value / max) * (height - 8));
          return (
            <g key={i}>
              <rect
                x={i * bw}
                y={0}
                width={bw}
                height={height}
                fill="transparent"
                onMouseEnter={(e) => show(e, d.tip || `${d.label}: ${fmt(d.value)}`)}
                onMouseLeave={hide}
              />
              <rect
                className={'bar' + (d.hi ? ' hi' : '')}
                x={i * bw + gap / 2}
                y={height - h}
                width={Math.max(1, bw - gap)}
                height={h}
                rx={Math.min(4, (bw - gap) / 2)}
                pointerEvents="none"
              />
            </g>
          );
        })}
      </svg>
      {axis && (
        <div className="a-chart-x" aria-hidden="true">
          {data.map((d, i) =>
            i % every === 0 ? (
              <span key={i} style={{ left: ((i + 0.5) / data.length) * 100 + '%' }}>
                {d.label}
              </span>
            ) : null,
          )}
        </div>
      )}
      {axis && (
        <div className="a-chart-y">
          <span>{fmt(max)}</span>
          <span>{fmt(max / 2)}</span>
          <span>0</span>
        </div>
      )}
      {tipEl}
    </div>
  );
}

/** Small trend line for KPI cards. */
export function Spark({ values, height = 40 }) {
  const W = 160;
  const max = Math.max(1, ...values);
  const min = Math.min(...values, 0);
  const pts = values.map((v, i) => [
    (i / Math.max(1, values.length - 1)) * W,
    height - 3 - ((v - min) / (max - min || 1)) * (height - 6),
  ]);
  const d = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
  return (
    <svg className="a-spark" viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" aria-hidden="true">
      <path d={d + ` L${W} ${height} L0 ${height} Z`} className="fill" />
      <path d={d} className="line" />
    </svg>
  );
}

/** Ranked horizontal bars with labels and values (identity carried by text, one hue). */
export function HBars({ rows, fmt = (v) => v, max }) {
  const m = max || Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="a-hbars">
      {rows.map((r) => (
        <li key={r.label} title={`${r.label}: ${fmt(r.value)}`}>
          <div className="a-row between">
            <span>{r.label}</span>
            <b>
              {fmt(r.value)}
              {r.note && <small> {r.note}</small>}
            </b>
          </div>
          <i>
            <em style={{ width: (r.value / m) * 100 + '%' }} />
          </i>
        </li>
      ))}
    </ul>
  );
}

/** Day-of-week × hour heatmap, sequential single hue. */
export function Heat({ grid, hours = [11, 24] }) {
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const max = Math.max(1, ...grid.flat());
  const hs = [];
  for (let h = hours[0]; h < hours[1]; h++) hs.push(h);
  const lbl = (h) => `${((h + 11) % 12) + 1}${h < 12 ? 'a' : 'p'}`;
  return (
    <div className="a-heat" role="table" aria-label="Orders by day and hour">
      <div role="row" className="a-heat-r head">
        <span role="columnheader">
          <span className="sr">Day</span>
        </span>
        {hs.map((h) => (
          <span role="columnheader" key={h}>
            {h % 2 ? <span className="sr">{lbl(h)}</span> : lbl(h)}
          </span>
        ))}
      </div>
      {[1, 2, 3, 4, 5, 6, 0].map((d) => (
        <div role="row" className="a-heat-r" key={d}>
          <span role="rowheader">{DAYS[d]}</span>
          {hs.map((h) => {
            const v = grid[d][h];
            return (
              <span
                role="cell"
                key={h}
                className="cell"
                title={`${DAYS[d]} ${lbl(h)}: ${v} orders`}
                style={{ '--a': v ? 0.12 + (v / max) * 0.88 : 0.04 }}
              >
                <span className="sr">{v}</span>
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
}

/** Proportion bar for a small set of shares; each segment labelled in the legend under it. */
export function Split({ parts, fmt = (v) => v }) {
  const total = parts.reduce((s, p) => s + p.value, 0) || 1;
  return (
    <div className="a-split">
      <div className="a-split-bar">
        {parts.map((p, i) => (
          <i
            key={p.label}
            className={'s' + i}
            style={{ width: (p.value / total) * 100 + '%' }}
            title={`${p.label}: ${fmt(p.value)}`}
          />
        ))}
      </div>
      <ul>
        {parts.map((p, i) => (
          <li key={p.label}>
            <i className={'s' + i} />
            {p.label}
            <b>{Math.round((p.value / total) * 100)}%</b>
            <small>{fmt(p.value)}</small>
          </li>
        ))}
      </ul>
    </div>
  );
}

export const fmtTime = (t) => new Date(t).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
export const fmtDate = (t, o = { day: 'numeric', month: 'short' }) => new Date(t).toLocaleDateString('en-IN', o);
export const fmtDT = (t) => fmtDate(t, { day: 'numeric', month: 'short' }) + ', ' + fmtTime(t);
export const ago = (t, now = Date.now()) => {
  const m = Math.round((now - t) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return m + ' min ago';
  const h = Math.round(m / 60);
  if (h < 24) return h + ' h ago';
  return Math.round(h / 24) + ' d ago';
};
