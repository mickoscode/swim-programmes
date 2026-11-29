// Copy sets and programmes into this club: browse any club (this one is listed first), or search all of them.
import { getJson, postJson } from './api.js';
import { button, field, input, run, select } from './admin-shell.js';
import { setOptions } from './admin-tab-sets.js';
import { el } from './dom.js';
import { explain } from './errors.js';
import { message } from './layout.js';
import { renderMarkdown } from './markdown.js';

export async function cloneTab(club) {
  const directory = await getJson('/api/admin/directory');
  if (!directory.ok) return [message(explain(directory), 'error')];
  const mine = club.club.id;
  const clubs = [[mine, `${club.club.name} (this club)`], ...directory.body.clubs.filter((c) => c.id !== mine).map((c) => [c.id, c.name])];
  const status = el('div', { 'aria-live': 'polite' });
  const results = el('div', { 'data-testid': 'clone-results' });
  const target = select('target', setOptions(club), club.group.activeSetId ?? '-');
  const done = (text) => status.replaceChildren(message(text, 'success', 'cloned'));

  const setRow = (clubId, set, label) => el('li', { 'data-testid': 'source-set' },
    el('h3', {}, set.name), el('p', { class: 'facts' }, label),
    el('div', { class: 'actions' },
      button('Clone this collection', {
        id: 'take-set', onClick: async () => {
          if (!(await run(postJson(`${club.base}/clone-set`, { fromClubId: clubId, setId: set.id, name: clubId === mine ? '' : set.name })))) return;
          // The new set joins the list of places to put programmes.
          const fresh = await getJson(club.base);
          if (fresh.ok) { club.sets = fresh.body.sets; const chosen = target.value; target.replaceChildren(...setOptions(club).map(([v, l]) => el('option', { value: v }, l))); target.value = chosen; }
          done(`Copied the collection "${set.name}" into your club.`);
        },
      }),
      button('Show programmes', { id: 'show-programmes', kind: 'secondary', onClick: () => showSet(clubId, set) })));

  const programmeRow = (clubId, setId, p, label) => el('li', { 'data-testid': 'source-programme' },
    el('h3', {}, p.title), el('p', { class: 'facts' }, [label, p.author && `by ${p.author}`].filter(Boolean).join(' · ')),
    el('details', {}, el('summary', {}, 'Read it'), renderMarkdown(p.details)),
    el('div', { class: 'actions' }, button('Clone this programme', {
      id: 'take-programme', onClick: async () => {
        if (await run(postJson(`${club.base}/clone-programme`, { fromClubId: clubId, fromSetId: setId, programmeId: p.id, toSetId: target.value }))) {
          done(`Copied "${p.title}" into "${target.selectedOptions[0].textContent}".`);
        }
      },
    })));

  // Own programmes come from the admin routes; other clubs' from their public pages.
  const slugOf = new Map(directory.body.clubs.map((c) => [c.id, c.slug]));
  async function showSet(clubId, set) {
    const res = await getJson(clubId === mine ? `${club.base}/sets/${set.id}`
      : `/api/public/clubs/${slugOf.get(clubId)}/sets/${set.id}`);
    if (!res.ok) return results.replaceChildren(message(explain(res), 'error'));
    results.replaceChildren(el('h2', {}, `Programmes in ${set.name}`),
      el('ul', { class: 'items' }, ...res.body.programmes.map((p) => programmeRow(clubId, set.id, p, `Day ${p.day}`))));
    return results.scrollIntoView({ block: 'start' });
  }

  async function browse(clubId) {
    const res = await getJson(clubId === mine ? club.base : `/api/public/clubs/${slugOf.get(clubId)}/archive`);
    if (!res.ok) return results.replaceChildren(message(explain(res), 'error'));
    return results.replaceChildren(el('h2', {}, 'Collections'), el('ul', { class: 'items' },
      ...res.body.sets.map((s) => setRow(clubId, s, `${s.count} programmes`))));
  }

  async function search(words) {
    const res = await getJson(`/api/admin/search?q=${encodeURIComponent(words)}`);
    if (!res.ok) return results.replaceChildren(message(explain(res), 'error'));
    const { sets, programmes, more } = res.body;
    return results.replaceChildren(
      el('h2', {}, 'Search results'),
      sets.length + programmes.length ? '' : el('p', { 'data-testid': 'no-results' }, 'Nothing found.'),
      more ? message('Only the first results are shown. Add another word to narrow them.') : '',
      el('ul', { class: 'items' },
        ...sets.map((s) => setRow(s.clubId, s, `Collection from ${s.clubName}`)),
        ...programmes.map((p) => programmeRow(p.clubId, p.setId, p, `Programme in ${p.setName}, ${p.clubName}`))));
  }

  const picker = select('source', clubs, mine);
  picker.addEventListener('change', () => browse(picker.value));
  const box = input('q', { type: 'search', maxlength: 60, placeholder: 'e.g. ladder fins' });
  const searchForm = el('form', { 'data-testid': 'search-form' }, field('Search every club', box, 'Looks at collection names, titles, authors and programme text.'),
    el('div', { class: 'actions' }, el('button', { type: 'submit', 'data-testid': 'search-submit' }, 'Search')));
  searchForm.addEventListener('submit', (event) => { event.preventDefault(); search(box.value); });
  await browse(mine);
  return [
    searchForm,
    field('…or browse a club', picker),
    field('Cloned programmes go into', target, 'Cloned collections become new collections of your club.'),
    status,
    results,
  ];
}
