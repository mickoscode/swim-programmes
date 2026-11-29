// One programme, as swimmers see it.
import { el } from './dom.js';
import { metres, programmeWhen } from './format.js';
import { renderMarkdown } from './markdown.js';

export function programmeCard(p, { heading = 'h3', when = true } = {}) {
  const facts = [
    when ? `${programmeWhen(p)} · ${p.start}–${p.end}` : '',
    metres(p.distance),
  ].filter(Boolean).join(' · ');
  return el('article', { class: 'card programme', 'data-testid': 'programme' },
    el(heading, { 'data-testid': 'programme-title' }, p.title),
    p.author ? el('p', { class: 'author', 'data-testid': 'programme-author' }, `by ${p.author}`) : null,
    facts ? el('p', { class: 'facts' }, facts) : null,
    el('div', { 'data-testid': 'programme-details' }, renderMarkdown(p.details)));
}
