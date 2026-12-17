import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import App from './App.jsx';
import { setLocale } from './i18n/index.js';
import { byId, store } from './lib/utils.js';
import { applyCatalog } from './lib/cms.js';
import { LIVE } from './lib/live/client.js';
import { loadCatalog, restoreGuest } from './lib/live/site.js';

// apply the published catalogue, then the saved language and theme, before the first render
async function boot() {
  if (!LIVE) return { ...applyCatalog(byId), guest: null };
  try {
    const [{ preview }, guest] = await Promise.all([loadCatalog(byId), restoreGuest()]);
    return { preview, guest };
  } catch (e) {
    // the built-in menu still renders if the API cannot be reached; ordering will show the error
    console.warn('API unavailable', e); // eslint-disable-line no-console
    return { preview: false, guest: null, offline: true };
  }
}
boot().then(({ preview, guest, offline }) => start(preview, guest, offline));

function start(preview, guest, offline) {
  setLocale(store.get('lang', 'en'));
  const THEME_COLOR = { durbar: '#061512', redfort: '#2a0910', kohl: '#0c0a0b' };
  const applyTheme = (t) => {
    const theme = THEME_COLOR[t] ? t : 'redfort';
    document.documentElement.dataset.skin = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLOR[theme]);
  };
  applyTheme(store.get('theme', 'redfort'));
  // the showcase and tour switch themes live; follow them when storage changes
  addEventListener('storage', (e) => {
    if (e.key === 'ib2_theme') applyTheme(store.get('theme', 'redfort'));
    // a publish, stock change or pause from the admin console reloads the site with the new content
    const watched = preview
      ? ['ib2_cms_draft', 'ib2_cms_live', 'ib2_ops', 'ib2_stock']
      : ['ib2_cms_live', 'ib2_ops', 'ib2_stock'];
    if (!LIVE && watched.includes(e.key)) location.reload();
  });
  if (preview) document.documentElement.dataset.preview = '1';
  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <App liveGuest={guest} apiOffline={!!offline} />
    </StrictMode>,
  );
}
