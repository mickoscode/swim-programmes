// The Sign in / Sign out button at the top right of every page.
//
// The session cookie cannot be read by scripts, so the browser keeps a note that someone signed in here. Only then do
// public pages ask the API who it is: swimmers, who never sign in, cost no extra requests.
import { getJson, postJson } from './api.js';
import { el } from './dom.js';

const NOTE = 'swim.signedIn';

export function rememberSignIn(signedIn) {
  try {
    if (signedIn) localStorage.setItem(NOTE, '1'); else localStorage.removeItem(NOTE);
  } catch { /* private mode: public pages offer Sign in, which leads to the admin pages either way */ }
}
export const noted = () => {
  try { return localStorage.getItem(NOTE) === '1'; } catch { return false; }
};

const signInLink = () => el('a', { class: 'account-button', href: '/admin/#signin', 'data-testid': 'signin' }, 'Sign in');

// after: where to go once signed out (by default the same page again).
export function signOutButton(after) {
  const out = el('button', { type: 'button', class: 'account-button', 'data-testid': 'logout' }, 'Sign out');
  out.addEventListener('click', async () => {
    out.disabled = true;
    const res = await postJson('/api/auth/logout');
    if (!res.ok) { out.disabled = false; return; }
    rememberSignIn(false);
    if (after) location.assign(after); else location.reload();
  });
  return out;
}

// For pages that already know who is signed in.
export const accountSlot = (...children) => el('div', { class: 'account' }, ...children);

let session = null; // asked once per page
// For public pages: -> the slot, filled in now or as soon as the answer arrives.
export function publicAccountSlot() {
  if (!noted()) return accountSlot(signInLink());
  const slot = accountSlot();
  session ??= getJson('/api/auth/me');
  session.then((res) => {
    if (res.ok && !res.body.user) rememberSignIn(false);
    slot.replaceChildren(res.body?.user ? signOutButton() : signInLink());
  });
  return slot;
}
export const adminAccountSlot = (user) => accountSlot(user ? signOutButton('/admin/') : signInLink());
