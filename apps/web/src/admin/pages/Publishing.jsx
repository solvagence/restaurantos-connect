import { useState } from 'react';
import { Eye, History, RotateCcw, UploadCloud, Undo2 } from 'lucide-react';
import { useAdmin } from '../main.jsx';
import * as api from '../live.js';
import { Card, Confirm, Empty, PageHead, Pill, fmtDT } from '../ui.jsx';
import { can, diff, discardDraft, publish, rollback, versions } from '../store.js';

export function Publishing() {
  const a = useAdmin();
  const { draft, live, staff, dirty } = a;
  const [note, setNote] = useState('');
  const [ask, setAsk] = useState(null);
  const changes = dirty ? diff(live, draft) : [];
  const list = versions();
  const may = can(staff, 'publish');
  return (
    <>
      <PageHead
        eyebrow="Content"
        title="Publishing"
        sub="Draft, preview, publish. Every publish is a version you can roll back to."
      />
      <div className="a-grid g-21" style={{ marginBottom: 18 }}>
        <Card
          title={
            dirty ? `${changes.length} unpublished change${changes.length === 1 ? '' : 's'}` : 'Everything is published'
          }
          sub={dirty ? 'Guests still see the live version until you publish.' : 'The draft matches the live site.'}
          actions={
            dirty && (
              <>
                <a className="a-btn sm" href="./index.html?preview=1" target="_blank" rel="noopener">
                  <Eye size={14} /> Preview
                </a>
                <button className="a-btn sm danger" onClick={() => setAsk('discard')}>
                  <Undo2 size={14} /> Discard
                </button>
              </>
            )
          }
        >
          {dirty ? (
            <>
              <ul className="a-list a-diff">
                {changes.map((c, i) => (
                  <li key={i}>
                    <Pill tone={c.kind === 'Added' ? 'ok' : c.kind === 'Removed' ? 'bad' : 'gold'}>{c.kind}</Pill>
                    <span className="muted">{c.sect}</span>
                    <span>
                      <b>{c.label}</b>
                      {c.fields && (
                        <small className="muted">
                          {' '}
                          ·{' '}
                          {c.fields
                            .filter((f) => f !== 'tr')
                            .map((f) => (f === 'order' ? 'position' : f))
                            .join(', ')}
                          {c.fields.includes('tr') ? (c.fields.length > 1 ? ', translations' : 'translations') : ''}
                        </small>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="a-sec">Publish</p>
              <div className="a-row">
                <input
                  className="a-in a-grow"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  maxLength={120}
                  placeholder="What changed, for the history"
                  aria-label="Publish note"
                  disabled={!may}
                />
                <button className="a-btn gold" disabled={!may} onClick={() => setAsk('publish')}>
                  <UploadCloud size={15} /> Publish
                </button>
              </div>
              {!may && (
                <p className="muted" style={{ fontSize: 12.5, marginTop: 8 }}>
                  Content editors prepare drafts. An owner or manager reviews the preview and publishes.
                </p>
              )}
            </>
          ) : (
            <Empty icon={UploadCloud} title="No pending changes">
              Edits to the menu, offers or settings appear here before they go live.
            </Empty>
          )}
        </Card>
        <Card title="How it works">
          <ol className="a-steps" style={{ gap: 6 }}>
            {[
              'Edit menu, offers or settings: saved to the draft',
              'Preview the draft site in a new tab',
              'Publish: the live site updates for every guest',
              'Roll back any time from the history',
            ].map((t) => (
              <li key={t} className="done">
                {t}
                <span />
              </li>
            ))}
          </ol>
          <p className="muted" style={{ fontSize: 12, marginTop: 10 }}>
            Stock, sold-out switches and pausing orders are operational and apply instantly, without publishing.
          </p>
        </Card>
      </div>
      <Card title="Version history" sub="The 12 most recent versions" actions={<History size={18} className="muted" />}>
        {list.length ? (
          <ul className="a-list">
            {list.map((v, i) => (
              <li key={v.n}>
                <span className="a-av" style={{ width: 40, height: 40 }}>
                  v{v.n}
                </span>
                <div className="a-grow">
                  <b>{v.note}</b>
                  <small>
                    {fmtDT(v.at)} · {v.who}
                  </small>
                </div>
                {i === 0 ? (
                  <Pill tone="ok">Live</Pill>
                ) : (
                  may && (
                    <button className="a-btn sm" onClick={() => setAsk(v)}>
                      <RotateCcw size={14} /> Roll back
                    </button>
                  )
                )}
              </li>
            ))}
          </ul>
        ) : (
          <Empty icon={History} title="Nothing published yet">
            The site shows the original launch content until the first publish.
          </Empty>
        )}
      </Card>
      {ask === 'publish' && (
        <Confirm
          title="Publish to the live site?"
          body={`${changes.length} change${changes.length === 1 ? '' : 's'} will be visible to every guest straight away.`}
          cta="Publish now"
          onNo={() => setAsk(null)}
          onYes={() => {
            if (a.isLive) {
              setAsk(null);
              return api
                .publish(note.trim())
                .then((n) => {
                  setNote('');
                  a.refresh();
                  a.toast(`Version ${n} is live`);
                })
                .catch((e) => a.toast(e.message));
            }
            const n = publish(staff, note.trim());
            setNote('');
            setAsk(null);
            a.refresh();
            a.toast(`Version ${n} is live`);
          }}
        />
      )}
      {ask === 'discard' && (
        <Confirm
          title="Discard the draft?"
          body="All unpublished changes are removed. The live site is not affected."
          cta="Discard changes"
          danger
          onNo={() => setAsk(null)}
          onYes={() => {
            if (a.isLive) {
              setAsk(null);
              return a.run(() => api.discard(), 'Draft discarded');
            }
            discardDraft(staff);
            setAsk(null);
            a.refresh();
            a.toast('Draft discarded');
          }}
        />
      )}
      {ask && typeof ask === 'object' && (
        <Confirm
          title={`Roll back to version ${ask.n}?`}
          body={`The live site and the draft return to “${ask.note}” from ${fmtDT(ask.at)}. This is recorded as a new version.`}
          cta="Roll back"
          danger
          onNo={() => setAsk(null)}
          onYes={() => {
            if (a.isLive) {
              const v = ask;
              setAsk(null);
              return a.run(() => api.rollback(v.n), `Rolled back to version ${v.n}`);
            }
            rollback(staff, ask);
            setAsk(null);
            a.refresh();
            a.toast(`Rolled back to version ${ask.n}`);
          }}
        />
      )}
    </>
  );
}
