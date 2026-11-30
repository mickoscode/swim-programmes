// Small drawn icons (the same on every device, in the button's own colour) and the buttons that carry them.
import { el } from './dom.js';

const PATHS = {
  // Three joined dots: share.
  share: ['M18 2.5a3 3 0 1 0 0 6 3 3 0 0 0 0-6z', 'M6 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z', 'M18 15.5a3 3 0 1 0 0 6 3 3 0 0 0 0-6z', 'M8.7 10.6l6.6-3.8', 'M8.7 13.4l6.6 3.8'],
  // Two sheets: copy.
  copy: ['M9 9h11v12H9z', 'M5 15H4V3h11v2'],
  done: ['M4 12.5l5 5L20 6.5'],
};

export function icon(name) {
  const make = (tag, attrs) => {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    return node;
  };
  const svg = make('svg', { viewBox: '0 0 24 24', class: 'icon', 'aria-hidden': 'true' });
  svg.append(...PATHS[name].map((d) => make('path', { d })));
  return svg;
}

export const iconButton = (name, label, testId) => el('button', { type: 'button', class: 'icon-button', title: label, 'aria-label': label, 'data-testid': testId }, icon(name));
