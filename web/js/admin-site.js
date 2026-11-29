// /admin/site/: the site admin's controls: settings, the About page, the demo set, every club and every account.
import { deleteJson, getJson, patchJson, postJson, putJson } from './api.js';
import { button, flash, form, markdownField, requireSignedIn, run, takeFlash } from './admin-shell.js';
import { el } from './dom.js';
import { explain } from './errors.js';
import { formatDate } from './format.js';
import { fill, message } from './layout.js';

const user = await requireSignedIn();
const day = (ms) => formatDate(new Date(ms).toISOString().slice(0, 10), { year: true });
let shownPassword = null;

function toggle(settings, key, label, hint) {
  const box = el('input', { type: 'checkbox', 'data-testid': `setting-${key}`, ...(settings[key] ? { checked: true } : {}) });
  box.addEventListener('change', async () => { if (await run(putJson('/api/site/settings', { [key]: box.checked }))) { flash('Setting saved.'); await draw(); } });
  return el('label', { class: 'choice' }, box, el('span', {}, el('strong', {}, label), el('small', {}, hint)));
}

function clubRow(c) {
  return el('li', { 'data-testid': 'site-club' },
    el('h3', {}, c.name, ' ', c.status === 'hidden' ? el('span', { class: 'badge outline' }, 'hidden') : null),
    el('p', { class: 'facts' }, `/${c.slug}/ · owner ${c.owner} · created ${day(c.createdAt)}`),
    el('div', { class: 'actions' },
      el('a', { class: 'button', href: `/admin/club/?id=${c.id}`, 'data-testid': 'site-manage' }, 'Manage'),
      c.status === 'active' ? el('a', { class: 'button secondary', href: `/${c.slug}/` }, 'View') : null,
      button(c.status === 'active' ? 'Hide' : 'Show', {
        id: 'site-hide', kind: 'secondary',
        onClick: async () => { if (await run(patchJson(`/api/site/clubs/${c.id}`, { status: c.status === 'active' ? 'hidden' : 'active' }))) await draw(); },
      }),
      button('Delete', {
        id: 'site-delete-club', kind: 'danger', onClick: async () => {
          const typed = window.prompt(`Type the club's address (${c.slug}) to delete it for good:`);
          if (typed !== null && await run(deleteJson(`/api/admin/clubs/${c.id}`, { confirm: typed.trim() }))) { flash('Club deleted.'); await draw(); }
        },
      })));
}

function userRow(u) {
  const url = `/api/site/users/${u.name}`;
  const isAdmin = u.role === 'site-admin';
  return el('li', { 'data-testid': 'site-user' },
    el('h3', {}, u.name, ' ', isAdmin ? el('span', { class: 'badge' }, 'site admin') : null, u.status === 'suspended' ? el('span', { class: 'badge outline' }, 'suspended') : null),
    el('p', { class: 'facts' }, `${u.clubs.length ? u.clubs.map((c) => c.name).join(', ') : 'No clubs'}${isAdmin ? '' : ` · limit ${u.maxClubs}`}`),
    isAdmin ? null : el('div', { class: 'actions' },
      button(u.status === 'active' ? 'Suspend' : 'Unsuspend', {
        id: 'site-suspend', kind: 'secondary',
        onClick: async () => { if (await run(patchJson(url, { status: u.status === 'active' ? 'suspended' : 'active' }))) await draw(); },
      }),
      button('Club limit', {
        id: 'site-limit', kind: 'secondary', onClick: async () => {
          const typed = window.prompt(`How many clubs may ${u.name} have?`, String(u.maxClubs));
          if (typed !== null && await run(patchJson(url, { maxClubs: Number(typed) }))) await draw();
        },
      }),
      button('Reset password', {
        id: 'site-reset', kind: 'secondary', onClick: async () => {
          if (!window.confirm(`Reset the password of ${u.name}?`)) return;
          const res = await postJson(`${url}/reset-password`);
          if (!res.ok) return window.alert(explain(res));
          shownPassword = { name: u.name, password: res.body.password };
          await draw();
          window.scrollTo(0, 0);
        },
      }),
      button('Delete', {
        id: 'site-delete-user', kind: 'danger', onClick: async () => {
          const typed = window.prompt(`Type the username (${u.name}) to delete the account AND its clubs:`);
          if (typed !== null && await run(deleteJson(url, { confirm: typed.trim() }))) { flash('Account deleted.'); await draw(); }
        },
      })));
}

async function draw() {
  const [settings, clubs, users] = await Promise.all([getJson('/api/site/settings'), getJson('/api/site/clubs'), getJson('/api/site/users')]);
  const failed = [settings, clubs, users].find((r) => !r.ok);
  if (failed) return fill(el('h1', {}, 'Site admin'), message(explain(failed), 'error'));
  const temporary = shownPassword;
  shownPassword = null;
  const find = el('input', { type: 'search', placeholder: 'Filter by name', 'aria-label': 'Filter clubs and users', 'data-testid': 'site-filter' });
  const clubList = el('ul', { class: 'items', 'data-testid': 'site-clubs' });
  const userList = el('ul', { class: 'items', 'data-testid': 'site-users' });
  const lists = () => {
    const q = find.value.trim().toLowerCase();
    clubList.replaceChildren(...clubs.body.clubs.filter((c) => `${c.name} ${c.slug} ${c.owner}`.toLowerCase().includes(q)).map(clubRow));
    userList.replaceChildren(...users.body.users.filter((u) => u.name.includes(q)).map(userRow));
  };
  find.addEventListener('input', lists);
  lists();
  return fill(
    el('h1', {}, 'Site admin'),
    takeFlash(),
    temporary ? el('div', { class: 'notice', 'data-testid': 'temporary-password' }, `Temporary password for ${temporary.name} (shown once): `, el('code', {}, temporary.password)) : null,
    el('p', { class: 'facts', 'data-testid': 'site-stats' }, `${clubs.body.clubs.length} clubs · ${users.body.users.length} accounts`),
    el('h2', {}, 'Settings'),
    toggle(settings.body, 'registrationOpen', 'New accounts', 'Anyone may create an account and a club.'),
    toggle(settings.body, 'suggestionsOpen', 'Swimmer suggestions', 'Anyone may suggest a programme to a club.'),
    el('h2', {}, 'Demo collection'),
    el('p', {}, 'Copied into every new club, with its schedule.'),
    clubs.body.demo ? el('p', {}, el('a', { class: 'button', href: '/admin/club/?id=demo', 'data-testid': 'edit-demo' }, 'Edit the demo collection'))
      : message('There is no demo collection. Run scripts/seed-demo-set.js to create it.', 'error'),
    el('details', { class: 'set', 'data-testid': 'about-section' }, el('summary', {}, 'About page'), el('div', { class: 'set-body' },
      form('about-form', [markdownField('Text of the About page', 'about', settings.body.about, { links: true, maxlength: 10000, rows: 14 })], 'Save About page',
        (data) => putJson('/api/site/settings', data), () => { flash('About page saved.'); return draw(); }),
      el('p', { class: 'facts' }, 'Leave empty to show the standard text.'))),
    el('h2', {}, 'Clubs and accounts'), find,
    el('h3', {}, 'Clubs'), clubList,
    el('h3', {}, 'Accounts'), userList);
}

if (user) {
  if (user.role !== 'site-admin') fill(el('h1', {}, 'Site admin'), message('Only the site admin can use this page.', 'error'));
  else await draw();
}
