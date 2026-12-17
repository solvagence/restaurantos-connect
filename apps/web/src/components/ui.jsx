import { tx, txn } from '../i18n/index.js';
import { useEffect, useId, useRef, useState } from 'react';
import { Flame, Star } from 'lucide-react';
export function VegMark({ veg }) {
  return (
    <span
      className={'vegmark ' + (veg ? 'veg' : 'nonveg')}
      role="img"
      aria-label={veg ? tx('Vegetarian') : tx('Non-vegetarian')}
    >
      <i />
    </span>
  );
}
export function Spice({ n }) {
  if (!n) return null;
  return (
    <span className="spice" role="img" aria-label={tx('Spice level {0} of 3', n)}>
      {[1, 2, 3].map((i) => (
        <Flame key={i} size={12} className={i <= n ? 'on' : ''} />
      ))}
    </span>
  );
}
export function DishImg({ d, className = '' }) {
  if (d.image)
    return (
      <img
        className={className + ' fade'}
        src={d.image}
        alt={d.name}
        loading="lazy"
        decoding="async"
        onLoad={(e) => e.currentTarget.classList.add('ld')}
        onError={(e) => e.currentTarget.classList.add('ld')}
      />
    );
  const mono = d.name
    .split(' ')
    .slice(0, 2)
    .map((w) => w[0])
    .join('');
  return (
    <div className={className + ' noimg'} role="img" aria-label={d.name}>
      <b>{mono}</b>
      <span>{d.name}</span>
    </div>
  );
}
export function Arch({ children, className = '' }) {
  return <div className={'arch ' + className}>{children}</div>;
}
/* Signature ornament: a small Mughal arch-and-star motif drawn as a hairline */

export function Ornament({ light }) {
  return (
    <svg className={'ornament' + (light ? ' light' : '')} viewBox="0 0 160 20" aria-hidden="true">
      <path d="M0 10H58M102 10H160" />
      <path d="M80 2 L84 8 L90 10 L84 12 L80 18 L76 12 L70 10 L76 8Z" />
      <path d="M62 10c4-6 10-6 12 0M98 10c-4-6-10-6-12 0" />
      <circle cx="58" cy="10" r="1.6" />
      <circle cx="102" cy="10" r="1.6" />
    </svg>
  );
}
export function Stars({ value, onChange, size = 22 }) {
  return (
    <div className="stars" role="radiogroup" aria-label={tx('Rate your order')}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          role="radio"
          aria-checked={value === n}
          aria-label={txn(n, '{0} star', '{0} stars')}
          className={n <= value ? 'on' : ''}
          onClick={() => onChange(n)}
        >
          <Star size={size} />
        </button>
      ))}
    </div>
  );
}
export function RateBox({ o, onRate }) {
  const [v, setV] = useState(0);
  const [txt, setTxt] = useState('');
  if (o.rating)
    return (
      <p className="rated">
        <Star size={15} /> {tx('You rated this order {0} of 5. Thank you.', o.rating)}{' '}
      </p>
    );
  return (
    <div className="rate">
      <b>{tx('How was your feast?')}</b>
      <Stars value={v} onChange={setV} />
      {v > 0 && (
        <>
          <textarea
            rows={2}
            value={txt}
            onChange={(e) => setTxt(e.target.value)}
            placeholder={v >= 4 ? tx('What did you love?') : tx('What could we do better?')}
            aria-label={tx('Feedback')}
          />
          <button className="btn emerald sm" onClick={() => onRate(o.id, v, txt)}>
            {tx('Submit · +10 points')}{' '}
          </button>
        </>
      )}
    </div>
  );
}
const overlayStack = [];
export function Overlay({ onClose, kind = 'modal', label, children, locked }) {
  const ref = useRef(null);
  const me = useId();
  const closeRef = useRef(onClose);
  const lockRef = useRef(locked);
  useEffect(() => {
    closeRef.current = onClose;
    lockRef.current = locked;
  });
  useEffect(() => {
    overlayStack.push(me);
    const prev = document.activeElement;
    const k = (e) => {
      if (overlayStack[overlayStack.length - 1] !== me || !ref.current) return;
      if (e.key === 'Escape' && !lockRef.current) {
        e.stopPropagation();
        closeRef.current();
        return;
      }
      if (e.key === 'Tab') {
        const f = [
          ...ref.current.querySelectorAll(
            'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea,[tabindex]:not([tabindex="-1"])',
          ),
        ].filter((x) => x.offsetParent !== null);
        if (!f.length) return;
        const first = f[0],
          last = f[f.length - 1];
        if (e.shiftKey && (document.activeElement === first || !ref.current.contains(document.activeElement))) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', k);
    const tm = setTimeout(
      () =>
        (
          ref.current?.querySelector('input:not([disabled]),select,textarea') ||
          ref.current?.querySelector('button:not(.close),button')
        )?.focus(),
      40,
    );
    return () => {
      clearTimeout(tm);
      window.removeEventListener('keydown', k);
      overlayStack.splice(overlayStack.indexOf(me), 1);
      if (prev && document.contains(prev)) prev.focus?.();
    };
  }, [me]);
  return (
    <div className={kind === 'drawer' ? 'drawer-wrap' : 'modal-wrap'} onClick={locked ? undefined : onClose}>
      <div
        ref={ref}
        className={kind === 'drawer' ? 'drawer' : 'modal'}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={label}
      >
        {children}
      </div>
    </div>
  );
}
