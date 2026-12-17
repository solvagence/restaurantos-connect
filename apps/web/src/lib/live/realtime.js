// Live updates over one WebSocket with automatic reconnect and keep-alive.
import { apiUrl, getToken, restore } from './client.js';

export function subscribe({ topics, as, track, onEvent, onReconnect }) {
  let ws = null;
  let closed = false;
  let tries = 0;
  let ping = 0;
  const open = async () => {
    if (closed) return;
    if (as && !getToken(as)) await restore(as);
    const u = new URL(apiUrl('/realtime'), location.href);
    u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:';
    u.searchParams.set('topics', topics.join(','));
    if (as && getToken(as)) u.searchParams.set('token', getToken(as));
    if (track) u.searchParams.set('t', track);
    ws = new WebSocket(u);
    ws.onopen = () => {
      if (tries) onReconnect?.();
      tries = 0;
      ping = setInterval(() => ws?.readyState === 1 && ws.send('ping'), 25_000);
    };
    ws.onmessage = (e) => {
      if (e.data === 'pong') return;
      try {
        const ev = JSON.parse(e.data);
        if (ev.type !== 'hello') onEvent(ev);
      } catch {
        /* ignore */
      }
    };
    ws.onclose = () => {
      clearInterval(ping);
      if (closed) return;
      tries += 1;
      // access tokens last 15 minutes: reconnect refreshes them
      if (as) restore(as);
      setTimeout(open, Math.min(30_000, 1000 * 2 ** Math.min(tries, 5)));
    };
  };
  open();
  return () => {
    closed = true;
    clearInterval(ping);
    ws?.close();
  };
}

/** Coalesces bursts of events into one call. */
export const debounce = (fn, ms = 300) => {
  let t = 0;
  return (...a) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...a), ms);
  };
};
