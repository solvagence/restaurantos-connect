// HTTP client for the RestaurantOS API. Built into the site only when VITE_BACKEND=api; the
// downloadable showcase keeps running on browser storage (demo mode).
export const LIVE = import.meta.env.VITE_BACKEND === 'api';
const BASE = (import.meta.env.VITE_API_BASE || '') + '/api/v1';

export class ApiError extends Error {
  constructor(status, body) {
    super(body?.error?.message || `Request failed (${status})`);
    this.status = status;
    this.code = body?.error?.code || 'error';
    this.details = body?.error?.details;
  }
}

// Access tokens live in memory only; refresh tokens are httpOnly cookies the browser keeps.
const tokens = { customer: null, staff: null };
export const setToken = (kind, t) => {
  tokens[kind] = t;
  if (t) markSession(kind, true);
};
export const getToken = (kind) => tokens[kind];

const REFRESH = { customer: '/auth/refresh', staff: '/admin/auth/refresh' };
const refreshing = {};
async function refresh(kind) {
  refreshing[kind] ??= fetch(BASE + REFRESH[kind], { method: 'POST', credentials: 'include' })
    .then(async (r) => {
      if (!r.ok) {
        tokens[kind] = null;
        markSession(kind, false);
        return null;
      }
      const j = await r.json();
      tokens[kind] = j.accessToken;
      return j;
    })
    .catch(() => null)
    .finally(() => setTimeout(() => delete refreshing[kind], 0));
  return refreshing[kind];
}
// A non-secret hint that this browser has a session, so first-time visitors skip the refresh call.
const HINT = { customer: 'ib2_has_session', staff: 'ib2_has_staff_session' };
export const markSession = (kind, on) => {
  try {
    if (on) localStorage.setItem(HINT[kind], '1');
    else localStorage.removeItem(HINT[kind]);
  } catch {
    /* storage unavailable */
  }
};
const hinted = (kind) => {
  try {
    return localStorage.getItem(HINT[kind]) === '1';
  } catch {
    return true;
  }
};
export const restore = (kind) => (hinted(kind) ? refresh(kind) : Promise.resolve(null));

/**
 * api('POST', '/orders', body, { as: 'customer', idem: key })
 * `as` attaches that principal's token and retries once after a silent refresh on 401.
 */
export async function api(method, path, body, opts = {}) {
  const go = () => {
    const headers = {};
    if (body !== undefined && !(body instanceof Blob)) headers['content-type'] = 'application/json';
    if (body instanceof Blob) headers['content-type'] = body.type;
    const t = opts.as && tokens[opts.as];
    if (t) headers.authorization = `Bearer ${t}`;
    if (opts.idem) headers['idempotency-key'] = opts.idem;
    return fetch(BASE + path, {
      method,
      headers,
      credentials: 'include',
      // always revalidate: the API answers 304 via ETag when nothing changed
      cache: 'no-cache',
      body: body === undefined ? undefined : body instanceof Blob ? body : JSON.stringify(body),
    });
  };
  let r = await go();
  if (r.status === 401 && opts.as && (await refresh(opts.as))) r = await go();
  if (r.status === 204 || r.status === 304) return null;
  const ct = r.headers.get('content-type') || '';
  const data = ct.includes('json') ? await r.json() : await r.text();
  if (!r.ok) throw new ApiError(r.status, typeof data === 'object' ? data : null);
  return data;
}
export const apiUrl = (path) => BASE + path;
