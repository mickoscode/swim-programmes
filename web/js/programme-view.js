// One programme, as swimmers see it.
import { el } from './dom.js';
import { metres, programmeWhen } from './format.js';
import { renderMarkdown } from './markdown.js';

// tools: buttons shown at the top right, beside the title block. The programme itself keeps the full width.
export function programmeCard(p, { heading = 'h3', when = true, tools } = {}) {
  const facts = [
    when ? `${programmeWhen(p)} · ${p.start}–${p.end}` : '',
    metres(p.distance),
  ].filter(Boolean).join(' · ');
  const title = [
    el(heading, { 'data-testid': 'programme-title' }, p.title),
    p.author ? el('p', { class: 'author', 'data-testid': 'programme-author' }, `by ${p.author}`) : null,
    facts ? el('p', { class: 'facts' }, facts) : null,
  ];
  return el('article', { class: 'card programme', 'data-testid': 'programme' },
    ...(tools ? [el('div', { class: 'card-head' }, el('div', { class: 'card-title' }, ...title), el('div', { class: 'card-tools' }, ...tools))] : title),
    el('div', { 'data-testid': 'programme-details' }, renderMarkdown(p.details)));
}
