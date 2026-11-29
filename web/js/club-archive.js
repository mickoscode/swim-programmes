// The sets of a club: the active one first, then the others in the order chosen. A set's programmes load when opened.
import { getJson } from './api.js';
import { loadClubPage, slug } from './club-page.js';
import { el } from './dom.js';
import { explain } from './errors.js';
import { fill, message } from './layout.js';
import { renderMarkdown } from './markdown.js';
import { programmeCard } from './programme-view.js';

const ORDERS = {
  created: ['Date created', (a, b) => a.createdAt - b.createdAt || a.name.localeCompare(b.name)],
  modified: ['Last modified', (a, b) => b.modifiedAt - a.modifiedAt || a.name.localeCompare(b.name)],
  name: ['Name', (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })],
};

function setBlock(set) {
  const body = el('div', { class: 'set-body' });
  const block = el('details', { class: 'set', 'data-testid': 'set' },
    el('summary', { 'data-testid': 'set-summary' },
      el('span', { class: 'set-name', 'data-testid': 'set-name' }, set.name),
      set.active ? el('span', { class: 'badge', 'data-testid': 'active-badge' }, 'active') : null,
      el('span', { class: 'count' }, `${set.count} ${set.count === 1 ? 'programme' : 'programmes'}`)),
    body);
  let loaded = false;
  block.addEventListener('toggle', async () => {
    if (!block.open || loaded) return;
    loaded = true;
    body.replaceChildren(message('Loading…'));
    const res = await getJson(`/api/public/clubs/${slug}/sets/${set.id}`);
    if (!res.ok) { loaded = false; body.replaceChildren(message(explain(res), 'error')); return; }
    body.replaceChildren(
      ...(res.body.set.details ? [el('div', { class: 'set-details', 'data-testid': 'set-details' }, renderMarkdown(res.body.set.details))] : []),
      ...(res.body.programmes.length ? res.body.programmes.map((p) => programmeCard(p)) : [message('This collection has no programmes yet.')]));
  });
  return block;
}

const data = await loadClubPage('/archive', 'Archive');
if (data) {
  const active = data.sets.filter((s) => s.active).map(setBlock);
  const others = data.sets.filter((s) => !s.active).map((set) => ({ set, node: setBlock(set) }));
  const list = el('div', { 'data-testid': 'other-sets' });
  const order = el('select', { 'data-testid': 'order' }, ...Object.entries(ORDERS).map(([value, [label]]) => el('option', { value }, label)));
  const sort = () => list.replaceChildren(...[...others].sort((a, b) => ORDERS[order.value][1](a.set, b.set)).map((o) => o.node));
  fill(el('h1', {}, 'Swim archive'), ...active,
    others.length ? el('div', { class: 'sort' }, el('h2', {}, 'Other collections'), el('label', {}, 'Sort by ', order)) : null,
    list);
  order.addEventListener('change', sort);
  sort();
}
