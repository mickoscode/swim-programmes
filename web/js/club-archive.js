// The collections of a club: the one linked to (?collection=<id>) first and open, otherwise the active one first; then
// the others in the order chosen. A collection's programmes load when it is opened (or copied).
import { getJson } from './api.js';
import { loadClubPage, slug } from './club-page.js';
import { copyButton } from './clipboard.js';
import { el } from './dom.js';
import { explain } from './errors.js';
import { fill, message } from './layout.js';
import { renderMarkdown } from './markdown.js';
import { collectionText, programmeText } from './plain-text.js';
import { programmeCard } from './programme-view.js';

const ORDERS = {
  modified: ['Last modified', (a, b) => b.modifiedAt - a.modifiedAt || a.name.localeCompare(b.name)],
  name: ['Name', (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })],
};

const linkTo = (id) => `${location.origin}/${slug}/archive/?collection=${id}`;

function setBlock(set) {
  // Asked for once, however many times it is opened or copied; a failure may be tried again.
  let request = null;
  const load = () => {
    request ??= getJson(`/api/public/clubs/${slug}/sets/${set.id}`).then((res) => { if (!res.ok) request = null; return res; });
    return request;
  };
  const body = el('div', { class: 'set-body' });
  const block = el('details', { class: 'set', 'data-testid': 'set' },
    el('summary', { 'data-testid': 'set-summary' },
      el('span', { class: 'set-name', 'data-testid': 'set-name' }, set.name),
      set.active ? el('span', { class: 'badge', 'data-testid': 'active-badge' }, 'active') : null,
      el('span', { class: 'count' }, `${set.count} ${set.count === 1 ? 'programme' : 'programmes'}`)),
    body);
  const card = (p) => {
    const node = programmeCard(p);
    node.classList.add('copyable');
    node.prepend(copyButton({ name: 'copy', label: `Copy ${p.title}`, testId: 'copy-programme', done: 'Programme copied', getText: () => programmeText(p) }));
    return node;
  };
  let drawn = false;
  block.addEventListener('toggle', async () => {
    if (!block.open || drawn) return;
    drawn = true;
    body.replaceChildren(message('Loading…'));
    const res = await load();
    if (!res.ok) { drawn = false; body.replaceChildren(message(explain(res), 'error')); return; }
    body.replaceChildren(
      ...(res.body.set.details ? [el('div', { class: 'set-details', 'data-testid': 'set-details' }, renderMarkdown(res.body.set.details))] : []),
      ...(res.body.programmes.length ? res.body.programmes.map(card) : [message('This collection has no programmes yet.')]));
  });
  // The buttons sit on the heading's row but outside it, so pressing one does not open or close the collection.
  const tools = el('div', { class: 'set-tools' },
    copyButton({
      name: 'copy', label: `Copy the collection ${set.name}`, testId: 'copy-collection', done: 'Collection copied',
      getText: () => load().then((res) => (res.ok ? collectionText(res.body.set, res.body.programmes) : null)),
    }),
    copyButton({ name: 'share', label: `Copy a link to ${set.name}`, testId: 'share-collection', done: 'Link copied', getText: () => linkTo(set.id) }));
  return { block, node: el('div', { class: 'collection', 'data-testid': 'collection' }, block, tools) };
}

const data = await loadClubPage('/archive', 'Archive');
if (data) {
  // An id that is not one of this club's collections is ignored.
  const wanted = new URLSearchParams(location.search).get('collection');
  const linked = data.sets.find((s) => s.id === wanted);
  const pinned = [linked, data.sets.find((s) => s.active && s !== linked)].filter(Boolean).map((set) => ({ set, ...setBlock(set) }));
  const others = data.sets.filter((s) => !pinned.some((p) => p.set === s)).map((set) => ({ set, ...setBlock(set) }));
  const list = el('div', { 'data-testid': 'other-sets' });
  // One tap changes the order: the choices are radio buttons, the last modified first.
  const order = el('fieldset', { class: 'order', 'data-testid': 'order' }, el('legend', {}, 'Sort by'),
    ...Object.entries(ORDERS).map(([value, [label]], i) => el('label', {},
      el('input', { type: 'radio', name: 'order', value, 'data-testid': `order-${value}`, ...(i === 0 ? { checked: true } : {}) }), ` ${label}`)));
  const sort = () => list.replaceChildren(...[...others].sort((a, b) => ORDERS[order.querySelector('input:checked').value][1](a.set, b.set)).map((o) => o.node));
  fill(el('h1', {}, 'Swim archive'), ...pinned.map((p) => p.node),
    others.length ? el('div', { class: 'sort' }, el('h2', {}, 'Other collections'), order) : null,
    list);
  order.addEventListener('change', sort);
  sort();
  if (linked) pinned[0].block.open = true;
}
