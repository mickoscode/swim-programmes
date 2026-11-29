import { loadClubPage } from './club-page.js';
import { el } from './dom.js';
import { fill } from './layout.js';
import { renderMarkdown } from './markdown.js';

const data = await loadClubPage('', '');
if (data) {
  const { club } = data;
  fill(
    el('div', { class: 'hero' },
      // One row: the logo, then the name and tagline beside it.
      el('div', { class: 'club-head' },
        club.logo ? el('img', { class: 'club-logo', src: club.logo, alt: `${club.name} logo`, 'data-testid': 'club-logo' }) : null,
        el('div', { class: 'club-title' },
          el('h1', { 'data-testid': 'club-name' }, club.name),
          club.tagline ? el('p', { class: 'tagline', 'data-testid': 'club-tagline' }, club.tagline) : null)),
      el('p', {}, el('a', { class: 'button', href: `/${club.slug}/next/`, 'data-testid': 'see-next' }, 'See the next swim'))),
    el('section', { 'data-testid': 'club-description' }, renderMarkdown(club.description, { links: true })));
}
