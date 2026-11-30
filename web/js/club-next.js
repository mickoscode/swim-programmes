import { loadClubPage, slug } from './club-page.js';
import { copyButton } from './clipboard.js';
import { el } from './dom.js';
import { formatDate } from './format.js';
import { fill, message } from './layout.js';
import { programmeText } from './plain-text.js';
import { programmeCard } from './programme-view.js';
import { reviewBlock } from './reviews.js';

// A heading is [label] or [label, when]: the label on the left and the time and date on the right, on one line.
function headingFor(id, [label, when]) {
  return el('h1', { class: `swim-heading${when ? ' split' : ''}${when?.length > 24 ? ' long' : ''}`, 'data-testid': `${id}-heading` },
    ...(when ? [el('span', {}, label), ' ', el('span', { class: 'when', 'data-testid': `${id}-when` }, when)] : [label]));
}

const nextPage = () => `/${slug}/next/`;
// The address of one swim. Where it cannot be shown later (a random schedule, or a swim since changed) it leads to the
// next swim.
const linkTo = ({ date, programme }) => `${location.origin}${nextPage()}${date ? `?on=${date}&swim=${programme.id}` : ''}`;

const tools = (swim) => [
  copyButton({ name: 'copy', label: `Copy ${swim.programme.title}`, testId: 'copy-programme', done: 'Programme copied', getText: () => programmeText(swim.programme) }),
  copyButton({ name: 'share', label: `Copy a link to ${swim.programme.title}`, testId: 'share-programme', done: 'Link copied', getText: () => linkTo(swim) }),
];

const section = (id, heading, swim, steps) => el('section', { 'data-testid': id },
  headingFor(id, heading),
  steps ?? null,
  programmeCard(swim.programme, { heading: 'h2', when: false, tools: tools(swim) }),
  reviewBlock(slug, swim));

// « and » to the swim before and after (not offered for a random schedule), and the way back from browsing.
function arrows(swim, { back = false } = {}) {
  if (!swim.earlier && !swim.later && !back) return null;
  const arrow = (to, id, symbol, label) => (to
    ? el('a', { class: 'button secondary step', href: `${nextPage()}?on=${to.date}&swim=${to.id}`, 'data-testid': id, 'aria-label': `${label}, ${formatDate(to.date)}`, title: label }, symbol)
    : el('span', { class: 'step' }));
  return el('nav', { class: 'swim-steps', 'aria-label': 'Other swims', 'data-testid': 'swim-steps' },
    arrow(swim.earlier, 'earlier', '«', 'Earlier swim'),
    back ? el('a', { href: nextPage(), 'data-testid': 'back-to-next' }, 'Back to next swim') : el('span'),
    arrow(swim.later, 'later', '»', 'Later swim'));
}

// The swim asked for in the address (?on=<date>&swim=<programme>), if any.
function wanted() {
  const query = new URLSearchParams(location.search);
  const [date, id] = [query.get('on') ?? '', query.get('swim') ?? ''];
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && /^[a-z0-9]{12}$/.test(id) ? { date, id } : null;
}

const LABELS = { past: 'Past swim:', now: 'On now:', next: 'Next swim:', later: 'Later swim:' };

async function showOne({ date, id }) {
  // A link to a swim that has since left the schedule leads to the next one.
  const data = await loadClubPage(`/swims/${date}/${id}`, 'Swim', { handled: (res) => res.body?.error === 'no-swim' && (location.replace(nextPage()), true) });
  if (!data) return;
  const { when, swim, otherYear } = data;
  const heading = [LABELS[when], `${swim.programme.start} on ${formatDate(swim.date, { year: otherYear })}`];
  fill(section('swim', heading, swim, arrows(swim, { back: when !== 'next' })));
}

async function show() {
  const one = wanted();
  if (one) {
    await showOne(one);
    return;
  }
  const data = await loadClubPage('/next', 'Next swim');
  if (!data) return;
  const { state, next, current } = data;
  if (state === 'empty') {
    fill(el('h1', {}, 'Next swim'), message('No programme found.', 'info', 'no-programme'));
    return;
  }
  let heading = ['Next swim:', 'date to be decided'];
  if (state === 'upcoming') heading = ['Next swim:', `${next.programme.start} on ${formatDate(next.date)}`];
  if (state === 'past') heading = ['Last swim:', `${next.programme.start} on ${formatDate(next.date, { year: true })}`];
  fill(
    current ? section('current', [`On now, until ${current.programme.end}`], current) : null,
    state === 'past' ? message('No upcoming swim is scheduled. This was the latest one.') : null,
    section('next', heading, next, arrows(next)));
}

await show();
// A phone left open overnight shows the right day when it is looked at again (unless a review is being written).
const writing = () => [...document.querySelectorAll('.reviews form :is(input:not([name="website"]), textarea)')].some((f) => f.value);
document.addEventListener('visibilitychange', () => { if (!document.hidden && !writing()) show(); });
