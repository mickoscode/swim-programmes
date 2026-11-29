// What every admin page shares: the top bar, who is signed in, and small form helpers.
import { getJson, postJson } from './api.js';
import { $, el } from './dom.js';
import { explain } from './errors.js';
import { fill, message, renderFooter } from './layout.js';
import { renderMarkdown } from './markdown.js';
import config from './site-config.js';

export async function loadSession() {
  const res = await getJson('/api/auth/me');
  return { ok: res.ok, res, user: res.body?.user ?? null, registrationOpen: res.body?.registrationOpen ?? true };
}

export function renderAdminHeader(user) {
  const here = location.pathname;
  const link = (label, href, id) => el('a', { href, 'data-testid': `nav-${id}`, ...(href === here ? { 'aria-current': 'page' } : {}) }, label);
  const nav = [link('Home', '/', 'home'), link('Help', '/help/', 'help')];
  if (user) {
    nav.unshift(link('My clubs', '/admin/', 'admin'), ...(user.role === 'site-admin' ? [link('Site admin', '/admin/site/', 'site')] : []));
    const out = el('a', { href: '/admin/', 'data-testid': 'logout' }, 'Sign out');
    out.addEventListener('click', async (event) => {
      event.preventDefault();
      await postJson('/api/auth/logout');
      location.assign('/admin/');
    });
    nav.push(out);
  }
  $('#header').replaceChildren(el('div', { class: 'bar' },
    el('a', { class: 'brand', href: '/admin/', 'data-testid': 'brand' }, el('img', { src: '/img/mark.png', alt: '', width: 32, height: 32 }), `${config.siteName} admin`),
    el('nav', { 'aria-label': 'Admin' }, ...nav)));
  renderFooter();
}

// For pages that need a signed-in admin: sends everyone else to the sign in page.
export async function requireSignedIn() {
  const session = await loadSession();
  if (!session.ok) { renderAdminHeader(null); fill(message(explain(session.res), 'error')); return null; }
  if (!session.user) { location.replace('/admin/'); return null; }
  renderAdminHeader(session.user);
  return session.user;
}

// ---- forms
export const field = (label, control, hint) => el('label', { class: 'field' }, el('span', {}, label), control, hint ? el('small', {}, hint) : null);
export const input = (name, attrs = {}) => el('input', { name, 'data-testid': `field-${name}`, ...attrs });
export function textarea(name, value, attrs = {}) {
  const node = el('textarea', { name, rows: 6, 'data-testid': `field-${name}`, ...attrs });
  node.value = value ?? '';
  return node;
}
export function select(name, options, value, attrs = {}) {
  const node = el('select', { name, 'data-testid': `field-${name}`, ...attrs }, ...options.map(([v, label]) => el('option', { value: v }, label)));
  node.value = String(value);
  return node;
}
// A textarea with its rendered form underneath.
export function markdownField(label, name, value, { links = false, ...attrs } = {}) {
  const area = textarea(name, value, attrs);
  const preview = el('div', { class: 'preview', 'data-testid': `preview-${name}`, 'aria-label': `${label} preview` });
  const draw = () => preview.replaceChildren(renderMarkdown(area.value, { links }));
  area.addEventListener('input', draw);
  draw();
  return el('div', {}, field(label, area, `Start a line with "- " for a bullet. **bold**, *italic*, __underline__, emojis${links ? ', web links' : ''}.`),
    el('small', {}, 'Preview'), preview);
}

export const button = (label, { id, kind = '', type = 'button', onClick } = {}) => {
  const node = el('button', { type, class: kind, ...(id ? { 'data-testid': id } : {}) }, label);
  if (onClick) {
    // One click, one request.
    node.addEventListener('click', async () => {
      node.disabled = true;
      try { await onClick(); } finally { node.disabled = false; }
    });
  }
  return node;
};

// A form that calls `send` with its fields; an error answer is explained under it. `done` runs on success.
export function form(testId, children, submitLabel, send, done) {
  const status = el('div', {});
  const submit = el('button', { type: 'submit', 'data-testid': `${testId}-submit` }, submitLabel);
  const node = el('form', { 'data-testid': testId }, ...children, el('div', { class: 'actions' }, submit), status);
  node.addEventListener('submit', async (event) => {
    event.preventDefault();
    submit.disabled = true;
    status.replaceChildren();
    const res = await send(Object.fromEntries(new FormData(node)), node);
    submit.disabled = false;
    if (!res) return;
    if (res.ok) await done?.(res.body, status);
    else status.replaceChildren(message(explain(res), 'error', 'error'));
  });
  return node;
}

// A one-off message at the top of the page, kept across the next redraw.
let pending = null;
export const flash = (text, kind = 'success') => { pending = { text, kind }; };
export function takeFlash() {
  const f = pending;
  pending = null;
  return f ? message(f.text, f.kind, 'flash') : null;
}
// Runs a request; shows what went wrong. -> true on success.
export async function run(request) {
  const res = await request;
  if (!res.ok) window.alert(explain(res));
  return res.ok;
}
