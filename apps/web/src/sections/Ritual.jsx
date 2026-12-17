import { tx } from '../i18n/index.js';
import { useState } from 'react';
import { Arch, Ornament } from '../components/ui.jsx';
import { RITUAL } from '../content/data.js';
export function Ritual() {
  const [i, setI] = useState(0);
  return (
    <section className="band ink ritual" id="ritual">
      <div className="sec">
        <div className="sec-head center">
          <div>
            <p className="eyebrow light">{tx('The Imperial Ritual')}</p>
            <h2>
              {tx('Four steps.')} <em>{tx('No shortcuts.')}</em>
            </h2>
            <Ornament light />
            <p className="sub light">
              {tx(
                'How a handi of dum biryani is built, from overnight marinade to the moment the seal is broken.',
              )}{' '}
            </p>
          </div>
        </div>
        <div className="rit">
          <div className="rit-list" aria-label={tx('Dum process steps')}>
            {RITUAL.map(([n, h, p], k) => (
              <button
                key={n}
                aria-expanded={i === k}
                className={i === k ? 'on' : ''}
                onClick={() => setI(k)}
                onMouseEnter={() => setI(k)}
                onFocus={() => setI(k)}
              >
                <span className="r-no">{n}</span>
                <div>
                  <h3>{h}</h3>
                  <p>{p}</p>
                </div>
              </button>
            ))}
          </div>
          <div className="rit-media" aria-hidden="true">
            {RITUAL.map(([n, , , img], k) => (
              <Arch key={n} className={'rit-img' + (i === k ? ' on' : '')}>
                <img src={img} alt="" loading="lazy" />
              </Arch>
            ))}
            <span className="rit-cap">{tx('Step {0} of 04', RITUAL[i][0])}</span>
          </div>
        </div>
        <p className="fine center light">
          {tx('Process description for preview; to be confirmed with the Imperial Biryani kitchen.')}{' '}
        </p>
      </div>
    </section>
  );
}
