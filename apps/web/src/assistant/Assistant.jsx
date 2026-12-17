import { tx } from '../i18n/index.js';
import { useEffect, useRef, useState } from 'react';
import { Bot, Phone, Plus, RotateCcw, Send, X } from 'lucide-react';
import { respond } from './engine.js';
import { DishImg } from '../components/ui.jsx';
import { inr } from '../content/data.js';
import { byId, reduce } from '../lib/utils.js';
export function Assistant({ t, open, setOpen, ctx, actions, user }) {
  const [msgs, setMsgs] = useState([]);
  const [v, setV] = useState('');
  const [typing, setTyping] = useState(false);
  const end = useRef(null);
  const inp = useRef(null);
  const flow = useRef({});
  const hello = () =>
    user
      ? {
          from: 'bot',
          text: tx(
            'Adaab, {0}! Welcome back. Shall I repeat your last order, or would you like something new today?',
            user.name.split(' ')[0],
          ),
          chips: ['Repeat last order', 'Recommend a dish', 'Book a table', 'Track my order'],
        }
      : {
          from: 'bot',
          text: t('chat_hello'),
          chips: ['Recommend a dish', 'Plan dinner for 4 under ₹1500', 'Book a table', 'What can you do?'],
        };
  // the greeting is derived, so it follows language and sign-in changes until the conversation starts
  const thread = msgs.length ? msgs : [hello()];
  useEffect(() => {
    if (!open) return undefined;
    const tm = setTimeout(() => inp.current?.focus(), 50);
    return () => clearTimeout(tm);
  }, [open]);
  // keep the latest message in view after every render (new message, typing indicator)
  useEffect(() => {
    end.current?.scrollIntoView({
      behavior: reduce() ? 'auto' : 'smooth',
      block: 'end',
    });
  });
  useEffect(() => {
    if (!open) return;
    const k = (e) => e.key === 'Escape' && !document.querySelector('.modal-wrap,.drawer-wrap') && setOpen(false);
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open, setOpen]);
  // `text` goes to the engine (chips send their English intent); `shown` is what the guest sees
  const send = (text, shown = text) => {
    if (!text.trim() || typing) return;
    setMsgs((m) => [
      ...(m.length ? m : [hello()]),
      {
        from: 'me',
        text: shown,
      },
    ]);
    setV('');
    setTyping(true);
    setTimeout(
      () => {
        const r = respond(text, ctx(), flow.current);
        flow.current = r.state || {};
        if (r.action) actions(r.action);
        setTyping(false);
        setMsgs((m) => [
          ...m,
          {
            from: 'bot',
            ...r,
          },
        ]);
      },
      550 + Math.min(900, text.length * 12),
    );
  };
  const reset = () => {
    flow.current = {};
    setMsgs([]);
  };
  return (
    <>
      <button
        className={'fab' + (open ? ' hide' : '')}
        onClick={() => setOpen(true)}
        aria-label={`${t('chat_fab')}: ${t('chat_title')}`}
      >
        <Bot size={22} aria-hidden="true" />
        <span>{t('chat_fab')}</span>
      </button>
      {open && (
        <div className="chat" role="dialog" aria-label={t('chat_title')}>
          <div className="chat-head">
            <span className="av">
              <Bot size={18} />
            </span>
            <div>
              <b>{t('chat_title')}</b>
              <small>
                <i />
                {t('chat_sub')}
              </small>
            </div>
            <button
              className="icon-btn"
              onClick={() => send('Talk to a person', tx('Talk to a person'))}
              aria-label={tx('Talk to a person')}
            >
              <Phone size={16} />
            </button>
            <button className="icon-btn" onClick={reset} aria-label={tx('Start a new conversation')}>
              <RotateCcw size={16} />
            </button>
            <button className="icon-btn" onClick={() => setOpen(false)} aria-label={tx('Close chat')}>
              <X size={18} />
            </button>
          </div>
          <div className="chat-body" aria-live="polite" aria-relevant="additions">
            {thread.map((m, i) => (
              <div key={i} className={'msg ' + m.from}>
                <p>{m.text}</p>
                {m.cards && (
                  <div className="msg-cards">
                    {m.cards.map((id) => {
                      const d = byId[id];
                      return (
                        <div key={id} className="mc">
                          <DishImg d={d} />
                          <div>
                            <b>{d.name}</b>
                            <small>
                              {inr(d.portions[0][1])}
                              {d.portions.length > 1 ? ' onwards' : ''} · {d.veg ? tx('Veg') : tx('Non-veg')}
                            </small>
                          </div>
                          <button
                            onClick={() => {
                              actions({
                                type: 'add',
                                items: [
                                  {
                                    id,
                                    qty: 1,
                                    portion: d.portions.length > 1 ? 1 : 0,
                                  },
                                ],
                              });
                              setMsgs((mm) => [
                                ...mm,
                                {
                                  from: 'bot',
                                  text: tx(
                                    'Added {0} ({1}). Say “checkout” when you’re ready.',
                                    d.name,
                                    tx(d.portions[d.portions.length > 1 ? 1 : 0][0]),
                                  ),
                                  chips: ['Checkout', 'Show my cart'],
                                },
                              ]);
                            }}
                            aria-label={tx('Add {0}', d.name)}
                          >
                            <Plus size={15} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
                {m.chips && i === thread.length - 1 && !typing && (
                  <div className="msg-chips">
                    {m.chips.map((c) => (
                      <button key={c} onClick={() => send(c, tx(c))}>
                        {tx(c)}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
            {typing && (
              <div className="msg bot typing" aria-label={tx('Assistant is typing')}>
                <p>
                  <i />
                  <i />
                  <i />
                </p>
              </div>
            )}
            <div ref={end} />
          </div>
          <form
            className="chat-in"
            onSubmit={(e) => {
              e.preventDefault();
              send(v);
            }}
          >
            <input
              ref={inp}
              value={v}
              onChange={(e) => setV(e.target.value)}
              placeholder={t('chat_placeholder')}
              aria-label={tx('Message the Imperial Assistant')}
            />
            <button aria-label={tx('Send')} disabled={!v.trim()}>
              <Send size={17} />
            </button>
          </form>
          <p className="chat-foot">{tx('AI assistant. Prices and availability are confirmed at checkout.')}</p>
        </div>
      )}
    </>
  );
}
