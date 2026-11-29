// /admin/club/?id=<club>: manage one club. The address after # says what is shown:
//   #sets                 the sets (the starting view)
//   #set/<set>            one set and its programmes ("-" holds programmes that are in no set)
//   #set/<set>/new        a new programme
//   #set/<set>/p/<id>     edit a programme
//   #clone                copy sets and programmes from any club
//   #schedule             which set is active and how it is scheduled
//   #club                 name, logo, description, time zone
import { getJson } from './api.js';
import { requireSignedIn, takeFlash } from './admin-shell.js';
import { clubTab } from './admin-tab-club.js';
import { cloneTab } from './admin-tab-clone.js';
import { scheduleTab } from './admin-tab-schedule.js';
import { programmeEditor, setsTab, setView } from './admin-tab-sets.js';
import { el } from './dom.js';
import { explain } from './errors.js';
import { fill, message } from './layout.js';

const id = new URLSearchParams(location.search).get('id') ?? '';
const user = await requireSignedIn();

let drawing = 0;
async function draw() {
  const turn = ++drawing;
  const res = await getJson(`/api/admin/clubs/${encodeURIComponent(id)}`);
  if (turn !== drawing) return;
  if (!res.ok) return fill(el('h1', {}, 'Sorry'), message(explain(res), 'error'), el('p', {}, el('a', { href: '/admin/' }, 'Back to my clubs')));
  const view = res.body;
  const club = {
    ...view,
    base: `/api/admin/clubs/${view.club.id}`,
    // Goes to a view (drawing it again even when already there).
    go(hash) { if (location.hash === hash) return draw(); location.hash = hash; return undefined; },
    redraw: draw,
  };
  const [tab, setId, what, programmeId] = (location.hash.slice(1) || 'sets').split('/');
  const current = tab === 'set' ? 'sets' : tab;
  const link = (name, label) => el('a', { href: `#${name}`, 'data-testid': `tab-${name}`, ...(current === name ? { 'aria-current': 'page' } : {}) }, label);
  let body;
  if (tab === 'set' && what === 'new') body = await programmeEditor(club, setId, null);
  else if (tab === 'set' && what === 'p') body = await programmeEditor(club, setId, programmeId);
  else if (tab === 'set') body = await setView(club, setId);
  else if (tab === 'clone') body = await cloneTab(club);
  else if (tab === 'schedule') body = await scheduleTab(club);
  else if (tab === 'club' && !view.club.demo) body = await clubTab(club);
  else body = await setsTab(club);
  if (turn !== drawing) return;
  fill(
    el('h1', { 'data-testid': 'club-heading' }, view.club.name),
    view.club.demo ? message('This collection and its schedule are copied into every new club. Changing it does not change clubs that already exist.') : null,
    view.club.demo ? null : el('p', {}, el('a', { href: `/${view.club.slug}/`, 'data-testid': 'view-club' }, `View /${view.club.slug}/`)),
    el('nav', { class: 'tabs', 'aria-label': 'Manage' }, link('sets', 'Collections'), link('clone', 'Clone'), link('schedule', 'Schedule'), view.club.demo ? null : link('club', 'My club')),
    takeFlash(),
    ...body);
}

if (user) {
  window.addEventListener('hashchange', async () => { await draw(); window.scrollTo(0, 0); });
  await draw();
}
