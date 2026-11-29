// The sets of a club, one set's programmes, and the programme editor.
import { deleteJson, getJson, patchJson, postJson, putJson } from './api.js';
import { button, field, flash, form, input, markdownField, run, select } from './admin-shell.js';
import { el } from './dom.js';
import { explain } from './errors.js';
import { metres, MONTHS, programmeWhen } from './format.js';
import { message } from './layout.js';

const NONE = '-';
const back = (href, label) => el('p', {}, el('a', { href, 'data-testid': 'back' }, `← ${label}`));
const setName = (club, id) => (id === NONE ? 'Not in a collection' : club.sets.find((s) => s.id === id)?.name ?? 'Collection');
export const setOptions = (club) => [...club.sets.map((s) => [s.id, s.active ? `${s.name} (active)` : s.name]), [NONE, 'Not in a collection (hidden from swimmers)']];

const activate = (club, set) => button('Make active', {
  id: 'activate', kind: 'secondary', onClick: async () => {
    if (await run(putJson(`${club.base}/active`, { setId: set.id }))) { flash(`"${set.name}" is now the active collection.`); await club.redraw(); }
  },
});

export async function setsTab(club) {
  const row = (set) => el('li', { 'data-testid': 'admin-set' },
    el('h2', {}, el('a', { href: `#set/${set.id}`, 'data-testid': 'open-set' }, set.name), ' ', set.active ? el('span', { class: 'badge', 'data-testid': 'active-badge' }, 'active') : null),
    el('p', { class: 'facts' }, `${set.count} ${set.count === 1 ? 'programme' : 'programmes'}`),
    el('div', { class: 'actions' },
      el('a', { class: 'button', href: `#set/${set.id}` }, 'Open'),
      set.active ? null : activate(club, set),
      button('Clone', {
        id: 'clone-set', kind: 'secondary', onClick: async () => {
          if (await run(postJson(`${club.base}/clone-set`, { fromClubId: club.club.id, setId: set.id }))) { flash(`Copied "${set.name}".`); await club.redraw(); }
        },
      })));
  return [
    el('ul', { class: 'items', 'data-testid': 'admin-sets' }, ...club.sets.map(row),
      el('li', {}, el('h2', {}, el('a', { href: `#set/${NONE}`, 'data-testid': 'open-unfiled' }, 'Not in a collection')),
        el('p', { class: 'facts' }, `${club.unfiled} drafts, hidden from swimmers`))),
    el('section', {}, el('h2', {}, 'New collection'),
      form('new-set-form', [field('Name', input('name', { required: true, maxlength: 100 }))], 'Create collection',
        (data) => postJson(`${club.base}/sets`, data), (res) => club.go(`#set/${res.set.id}`))),
  ];
}

export async function setView(club, setId) {
  const res = await getJson(`${club.base}/sets/${encodeURIComponent(setId)}`);
  if (!res.ok) return [back('#sets', 'All collections'), message(explain(res), 'error')];
  const { set, programmes } = res.body;
  const real = set.id !== NONE;
  const url = (p) => `${club.base}/sets/${set.id}/programmes/${p.id}`;
  const row = (p) => el('li', { 'data-testid': 'admin-programme' },
    el('h3', {}, el('a', { href: `#set/${set.id}/p/${p.id}`, 'data-testid': 'edit-programme' }, p.title)),
    el('p', { class: 'facts' }, [`${programmeWhen(p)} · ${p.start}–${p.end}`, p.author && `by ${p.author}`, metres(p.distance)].filter(Boolean).join(' · ')),
    el('div', { class: 'actions' },
      el('a', { class: 'button secondary', href: `#set/${set.id}/p/${p.id}` }, 'Edit'),
      button('Clone', {
        id: 'clone-programme', kind: 'secondary', onClick: async () => {
          if (await run(postJson(`${club.base}/clone-programme`, { fromClubId: club.club.id, fromSetId: set.id, programmeId: p.id, toSetId: set.id }))) { flash(`Copied "${p.title}".`); await club.redraw(); }
        },
      }),
      button('Delete', {
        id: 'delete-programme', kind: 'danger', onClick: async () => {
          if (window.confirm(`Delete "${p.title}"?`) && await run(deleteJson(url(p)))) { flash('Programme deleted.'); await club.redraw(); }
        },
      })));
  const remove = async (keepProgrammes) => {
    const question = keepProgrammes ? `Delete the collection "${set.name}" but keep its programmes as drafts?` : `Delete the collection "${set.name}" AND its ${programmes.length} programmes?`;
    if (window.confirm(question) && await run(deleteJson(`${club.base}/sets/${set.id}`, { keepProgrammes }))) { flash('Collection deleted.'); club.go('#sets'); }
  };
  return [
    back('#sets', 'All collections'),
    el('h2', { 'data-testid': 'set-heading' }, setName(club, set.id), ' ', set.active ? el('span', { class: 'badge' }, 'active') : null),
    real ? null : message('Drafts: swimmers never see programmes that are not in a collection. Edit one to move it into a collection.'),
    el('div', { class: 'actions' },
      el('a', { class: 'button', href: `#set/${set.id}/new`, 'data-testid': 'new-programme' }, 'Add programme'),
      real && !set.active ? activate(club, set) : null),
    el('ul', { class: 'items', 'data-testid': 'admin-programmes' }, ...programmes.map(row)),
    programmes.length ? null : el('p', {}, 'No programmes yet.'),
    real ? el('details', { class: 'set', 'data-testid': 'set-settings' }, el('summary', {}, 'Collection name, description and delete'), el('div', { class: 'set-body' },
      form('set-form', [
        field('Name', input('name', { required: true, maxlength: 100, value: set.name })),
        markdownField('Description (optional)', 'details', set.details, { maxlength: 4000 }),
      ], 'Save collection', (data) => patchJson(`${club.base}/sets/${set.id}`, data), () => { flash('Collection saved.'); return club.redraw(); }),
      set.active ? el('p', {}, 'The active collection cannot be deleted.') : el('div', { class: 'actions' },
        button('Delete collection, keep programmes', { id: 'delete-set-keep', kind: 'danger', onClick: () => remove(true) }),
        button('Delete collection and programmes', { id: 'delete-set', kind: 'danger', onClick: () => remove(false) })))) : null,
  ];
}

export async function programmeEditor(club, setId, programmeId) {
  const res = await getJson(`${club.base}/sets/${encodeURIComponent(setId)}`);
  if (!res.ok) return [back('#sets', 'All collections'), message(explain(res), 'error')];
  const { programmes } = res.body;
  const old = programmeId ? programmes.find((p) => p.id === programmeId) : null;
  if (programmeId && !old) return [back(`#set/${setId}`, 'Back to the collection'), message('That programme no longer exists.', 'error')];
  // A new programme starts on the next free day, at the same times as the last one.
  const last = programmes.at(-1);
  const nextDay = Math.min(99, programmes.reduce((max, p) => (p.day === '*' ? max : Math.max(max, p.day)), 0) + 1);
  const p = old ?? { start: last?.start ?? '06:00', end: last?.end ?? '07:00', day: nextDay, month: '*', year: '*', title: '', details: '', author: '', distance: null };
  const days = [['*', '* (every day)'], ...Array.from({ length: 99 }, (_, i) => [String(i + 1), i < 31 ? String(i + 1) : `${i + 1} (extra)`])];
  const months = [['*', '* (any)'], ...MONTHS.map((m, i) => [String(i + 1), m])];
  const save = (data) => (old
    ? putJson(`${club.base}/sets/${setId}/programmes/${old.id}`, data)
    : postJson(`${club.base}/sets/${encodeURIComponent(data.setId)}/programmes`, data));
  return [
    back(`#set/${setId}`, `Back to ${setName(club, setId)}`),
    el('h2', {}, old ? 'Edit programme' : 'New programme'),
    form('programme-form', [
      field('Collection', select('setId', setOptions(club), setId)),
      el('div', { class: 'row' },
        field('Start time', input('start', { type: 'time', required: true, value: p.start })),
        field('End time', input('end', { type: 'time', required: true, value: p.end }))),
      el('div', { class: 'row' },
        field('Day of month', select('day', days, p.day)),
        field('Month', select('month', months, p.month)),
        field('Year', input('year', { value: String(p.year), maxlength: 4, pattern: '\\*|[0-9]{4}' }), '* for any')),
      field('Title', input('title', { maxlength: 120, value: p.title, placeholder: 'Programme <day>' })),
      markdownField('Programme', 'details', p.details, { maxlength: 4000, required: true, rows: 10 }),
      el('div', { class: 'row' },
        field('Author (optional)', input('author', { maxlength: 100, value: p.author })),
        field('Distance in metres (optional)', input('distance', { type: 'number', min: 0, max: 100000, step: 1, inputmode: 'numeric', value: p.distance ?? '' }))),
    ], 'Save programme', save, (body) => { flash('Programme saved.'); return club.go(`#set/${body.programme.setId}`); }),
  ];
}
