import { getJson } from './api.js';
import { $, el } from './dom.js';
import { explain } from './errors.js';
import { message, renderFooter, renderHeader } from './layout.js';

renderHeader();
renderFooter();
const res = await getJson('/api/public/clubs');
const list = $('#clubs');
const row = (c) => el('li', {}, el('a', { href: `/${c.slug}/`, 'data-testid': 'club-link' },
  el('img', { src: c.logo ?? '/img/mark.png', alt: '', width: 40, height: 40 }),
  el('span', {}, el('strong', {}, c.name), c.tagline ? el('small', {}, c.tagline) : null)));
if (!res.ok) list.replaceWith(message(explain(res), 'error'));
else if (!res.body.clubs.length) list.replaceChildren(el('li', { 'data-testid': 'no-clubs' }, 'No clubs yet. Create the first one!'));
else list.replaceChildren(...res.body.clubs.map(row));
