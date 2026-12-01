// What the four club pages share: the club's address, its header and footer, and loading its data.
import { getJson } from './api.js';
import { el } from './dom.js';
import { explain } from './errors.js';
import { fill, message, renderFooter, renderHeader } from './layout.js';
import config from './site-config.js';

export const slug = /^\/([a-z0-9-]+)\//.exec(location.pathname)?.[1] ?? '';

// Loads /api/public/clubs/<slug><rest> and draws the header. -> the answer, or null when the page shows an error (or
// `handled` has dealt with it).
export async function loadClubPage(rest, title, { handled } = {}) {
  renderFooter({ clubPage: true });
  const res = await getJson(`/api/public/clubs/${slug}${rest}`);
  if (!res.ok) {
    if (handled?.(res)) return null;
    renderHeader();
    const missing = res.body?.error === 'no-club';
    fill(el('h1', {}, missing ? 'Club not found' : 'Sorry'), message(explain(res), 'error'), el('p', {}, el('a', { href: '/' }, 'See all clubs')));
    return null;
  }
  const { club } = res.body;
  renderHeader({ club });
  // Lets a phone install this club's pages as an app.
  if (!document.querySelector('link[rel="manifest"]')) {
    document.head.append(el('link', { rel: 'manifest', href: `/api/public/clubs/${slug}/manifest` }));
  }
  document.title = `${title ? `${title} · ` : ''}${club.name} · ${config.siteName}`;
  return res.body;
}
