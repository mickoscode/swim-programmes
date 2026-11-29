// /admin/: sign in, register, recover; then the account's clubs and settings. The site admin signs in here too.
import { getJson, postJson } from './api.js';
import { button, field, form, input, loadSession, renderAdminHeader, select } from './admin-shell.js';
import { el } from './dom.js';
import { explain } from './errors.js';
import { fill, message } from './layout.js';
import config from './site-config.js';
import { timeZones } from './timezones.js';

const username = () => input('username', { required: true, autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false', maxlength: 30 });
const password = (name, autocomplete) => input(name, { type: 'password', required: true, autocomplete, maxlength: 200 });

// Recovery codes are shown once: the admin confirms they are saved before moving on.
function showCodes(codes) {
  fill(
    el('h1', {}, 'Save your recovery codes'),
    el('p', {}, 'If you forget your password, one of these codes is the only way back in. Each works once. They are shown only now: copy them somewhere safe.'),
    el('div', { class: 'codes', 'data-testid': 'recovery-codes' }, codes.join('\n')),
    el('div', { class: 'actions' }, button('I have saved them', { id: 'codes-saved', onClick: () => start() })));
  window.scrollTo(0, 0);
}

function signedOut(registrationOpen) {
  const view = location.hash.slice(1) || 'signin';
  const tab = (id, label) => el('a', { href: `#${id}`, 'data-testid': `tab-${id}`, ...(view === id ? { 'aria-current': 'page' } : {}) }, label);
  const enter = () => start();
  let body;
  if (view === 'register') {
    body = registrationOpen ? form('register-form', [
      el('p', {}, 'Create an account, then your club. No email needed.'),
      field('Username', username(), '3 to 30 letters, numbers, - or _'),
      field('Password', password('password', 'new-password'), 'At least 10 characters.'),
    ], 'Create account', (data) => postJson('/api/auth/register', data), (res) => { history.replaceState(null, '', '#'); showCodes(res.recoveryCodes); })
      : message('New accounts are closed at the moment.');
  } else if (view === 'recover') {
    body = form('recover-form', [
      field('Username', username()),
      field('One of your recovery codes', input('code', { required: true, autocomplete: 'off', maxlength: 60 })),
      field('New password', password('next', 'new-password'), 'At least 10 characters.'),
    ], 'Set new password', (data) => postJson('/api/auth/recover', data), () => { history.replaceState(null, '', '#'); return enter(); });
  } else {
    body = form('signin-form', [
      field('Username', username()),
      field('Password', password('password', 'current-password')),
    ], 'Sign in', (data) => postJson('/api/auth/login', data), enter);
  }
  fill(el('h1', {}, 'Club admin'), el('nav', { class: 'tabs' }, tab('signin', 'Sign in'), tab('register', 'Create account'), tab('recover', 'Forgot password')), body);
}

function createClubForm() {
  const slug = input('slug', { required: true, maxlength: 40, autocapitalize: 'none', spellcheck: 'false', pattern: '[a-z0-9][a-z0-9\\-]{1,38}[a-z0-9]' });
  const name = input('name', { required: true, maxlength: 80 });
  // The address follows the name until it is typed by hand.
  let typed = false;
  slug.addEventListener('input', () => { typed = true; });
  name.addEventListener('input', () => {
    if (!typed) slug.value = name.value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');
  });
  const zones = timeZones();
  const own = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return form('create-club-form', [
    field('Club name', name),
    field('Web address', slug, `Your club will be at ${location.host}/your-address/ (it cannot be changed later).`),
    field('Time zone', select('timeZone', zones.map((z) => [z, z]), zones.includes(own) ? own : config.defaultTimeZone), 'All dates and times follow this.'),
  ], 'Create club', (data) => postJson('/api/admin/clubs', data), (res) => location.assign(`/admin/club/?id=${res.club.id}`));
}

async function signedIn(user) {
  const res = await getJson('/api/admin/clubs');
  if (!res.ok) return fill(message(explain(res), 'error'));
  const { clubs, maxClubs } = res.body;
  const notices = (user.notices ?? []).map((n) => (n.type === 'recovery-used'
    ? 'A recovery code was used to set a new password.' : 'The site admin reset your password.') + ` (${new Date(n.at).toLocaleString()})`);
  const canCreate = user.role === 'site-admin' || clubs.length < maxClubs;
  fill(
    el('h1', {}, 'My clubs'),
    ...notices.map((text) => message(`${text} If this was not you, change your password now.`, 'error', 'notice')),
    notices.length ? button('Dismiss', { id: 'dismiss-notices', kind: 'secondary', onClick: async () => { await postJson('/api/auth/notices/dismiss'); await start(); } }) : null,
    el('ul', { class: 'items', 'data-testid': 'my-clubs' }, ...clubs.map((c) => el('li', {},
      el('h2', {}, c.name),
      c.status === 'hidden' ? message('Hidden from the public by the site admin.', 'error') : null,
      el('div', { class: 'actions' },
        el('a', { class: 'button', href: `/admin/club/?id=${c.id}`, 'data-testid': 'manage-club' }, 'Manage'),
        el('a', { class: 'button secondary', href: `/${c.slug}/`, 'data-testid': 'view-club' }, 'View club page'))))),
    canCreate ? el('section', {}, el('h2', {}, clubs.length ? 'Add another club' : 'Create your club'), createClubForm()) : null,
    account(user));
}

function account(user) {
  return el('section', {},
    el('h2', {}, 'My account'),
    el('p', {}, 'Signed in as ', el('strong', { 'data-testid': 'nav-user' }, user.name), '.'),
    el('details', { class: 'set', 'data-testid': 'password-section' }, el('summary', {}, 'Change password'), el('div', { class: 'set-body' },
      form('password-form', [
        field('Current password', password('current', 'current-password')),
        field('New password', password('next', 'new-password'), 'At least 10 characters. Other sessions are signed out.'),
      ], 'Change password', (data) => postJson('/api/auth/password', data), (body, status) => status.replaceChildren(message('Password changed.', 'success', 'password-changed'))))),
    user.role === 'site-admin' ? null : el('details', { class: 'set' }, el('summary', {}, `Recovery codes (${user.recoveryCodesLeft} left)`), el('div', { class: 'set-body' },
      form('codes-form', [field('Password', password('password', 'current-password'))], 'Make new codes', (data) => postJson('/api/auth/recovery-codes', data), (body) => showCodes(body.recoveryCodes)))),
    user.role === 'site-admin' ? null : el('details', { class: 'set' }, el('summary', {}, 'Delete my account'), el('div', { class: 'set-body' },
      el('p', {}, 'This deletes your account, your clubs and all their programmes. It cannot be undone.'),
      form('delete-account-form', [field('Password', password('password', 'current-password'))], 'Delete everything',
        (data) => (window.confirm('Delete your account and all your clubs for good?') ? postJson('/api/auth/delete', data) : null), () => location.assign('/')))));
}

async function start() {
  const session = await loadSession();
  renderAdminHeader(session.user);
  if (!session.ok) return fill(message(explain(session.res), 'error'));
  return session.user ? signedIn(session.user) : signedOut(session.registrationOpen);
}

window.addEventListener('hashchange', start);
await start();
