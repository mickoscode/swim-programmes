// The header and footer every page shares. A club's pages carry the club's menu.
import { publicAccountSlot } from './account.js';
import { $, el } from './dom.js';
import config from './site-config.js';

const navLink = ([label, href, id], here) => el('a', { href, 'data-testid': `nav-${id}`, ...(href === here ? { 'aria-current': 'page' } : {}) }, label);

// Brand, menu and (top right) the account button, the same shape on every page.
export function showHeader(brand, label, links, account) {
  $('#header').replaceChildren(el('div', { class: 'bar header-bar' }, brand, el('nav', { 'aria-label': label }, ...links), account));
}

export function renderHeader({ club } = {}) {
  const here = location.pathname;
  const items = club
    ? [['Next', `/${club.slug}/next/`, 'next'], ['Archive', `/${club.slug}/archive/`, 'archive'], ['Suggest', `/${club.slug}/suggest/`, 'suggest'], ['Clubs', '/', 'clubs'], ['Help', '/help/', 'help']]
    : [['Home', '/', 'home'], ['Help', '/help/', 'help']];
  const brand = club
    ? el('a', { class: 'brand', href: `/${club.slug}/`, 'data-testid': 'brand' }, club.name)
    : el('a', { class: 'brand', href: '/', 'data-testid': 'brand' }, el('img', { src: '/img/mark.png', alt: '', width: 32, height: 32 }), config.siteName);
  showHeader(brand, 'Main', items.map((i) => navLink(i, here)), publicAccountSlot(club?.slug));
}

export function renderFooter() {
  const here = location.pathname;
  $('#footer').replaceChildren(el('nav', { class: 'bar', 'aria-label': 'Footer' }, navLink(['Home', '/', 'footer-home'], here), navLink(['About', '/about/', 'footer-about'], here)));
}

// Replaces the page's content.
export const fill = (...nodes) => $('#content').replaceChildren(...nodes.filter(Boolean));
export const message = (text, kind = 'info', id = 'message') => el('p', { class: `notice ${kind}`, role: kind === 'error' ? 'alert' : 'status', 'data-testid': id }, text);
