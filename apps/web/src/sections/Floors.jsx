import { tx } from '../i18n/index.js';
import { useState } from 'react';
import { Calendar, Coffee, Moon, Sun, Users, Utensils } from 'lucide-react';
import { FLOORS } from '../content/data.js';
const FLOOR_ICONS = {
  Coffee,
  Users,
  Utensils,
};
export function Floors({ t, onEnquire }) {
  const [on, setOn] = useState('banquet');
  const [night, setNight] = useState(true);
  return (
    <section className="band ivory" id="floors">
      <div className="sec floors">
        <div className="floors-media">
          <div className={'dn' + (night ? ' night' : '')}>
            <img src="./img/ib-brand-storefront-day.webp" alt={tx('Imperial Biryani building by day')} loading="lazy" />
            <img
              src="./img/ib-brand-storefront-night.webp"
              alt={tx('Imperial Biryani building by night')}
              loading="lazy"
            />
          </div>
          <div className="dn-switch" role="group" aria-label={tx('Day or night view')}>
            <button className={!night ? 'on' : ''} onClick={() => setNight(false)}>
              <Sun size={14} /> {tx('Day')}{' '}
            </button>
            <button className={night ? 'on' : ''} onClick={() => setNight(true)}>
              <Moon size={14} /> {tx('Night')}{' '}
            </button>
          </div>
        </div>
        <div className="floors-copy">
          <p className="eyebrow">{t('floors_kicker')}</p>
          <h2>{t('floors_title')}</h2>
          <div className="floor-list">
            {FLOORS.map((f, i) => {
              const I = FLOOR_ICONS[f.icon];
              return (
                <button
                  key={f.id}
                  className={'floor' + (on === f.id ? ' on' : '')}
                  onClick={() => setOn(f.id)}
                  aria-expanded={on === f.id}
                >
                  <span className="f-no">0{i + 1}</span>
                  <div>
                    <small>{f.floor}</small>
                    <h3>{f.name}</h3>
                    {on === f.id && <p>{f.desc}</p>}
                  </div>
                  <I size={20} />
                </button>
              );
            })}
          </div>
          <div className="row gap8 wrap">
            <button className="btn emerald" onClick={() => onEnquire('banquet')}>
              <Users size={16} />
              {t('banquet_title')}
            </button>
            <button className="btn outline" onClick={() => onEnquire('table')}>
              <Calendar size={16} />
              {t('reserve_title')}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
