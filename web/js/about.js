// The site admin can write the About page (Site admin > About page). Until then the page's own text shows.
import { getJson } from './api.js';
import { $ } from './dom.js';
import { renderFooter, renderHeader } from './layout.js';
import { renderMarkdown } from './markdown.js';

renderHeader();
renderFooter();
const res = await getJson('/api/public/site');
if (res.ok && res.body.about) $('#about').replaceChildren(renderMarkdown(res.body.about, { links: true }));
