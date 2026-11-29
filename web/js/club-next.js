import { loadClubPage, slug } from './club-page.js';
import { el } from './dom.js';
import { formatDate } from './format.js';
import { fill, message } from './layout.js';
import { programmeCard } from './programme-view.js';
import { reviewBlock } from './reviews.js';

// A heading is [label] or [label, when]: the label on the left and the time and date on the right, on one line.
function headingFor(id, [label, when]) {
  return el('h1', { class: `swim-heading${when ? ' split' : ''}${when?.length > 24 ? ' long' : ''}`, 'data-testid': `${id}-heading` },
    ...(when ? [el('span', {}, label), ' ', el('span', { class: 'when', 'data-testid': `${id}-when` }, when)] : [label]));
}

const section = (id, heading, swim) => el('section', { 'data-testid': id },
  headingFor(id, heading),
  programmeCard(swim.programme, { heading: 'h2', when: false }),
  reviewBlock(slug, swim));

async function show() {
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
    section('next', heading, next));
}

await show();
// A phone left open overnight shows the right day when it is looked at again (unless a review is being written).
const writing = () => [...document.querySelectorAll('.reviews form :is(input:not([name="website"]), textarea)')].some((f) => f.value);
document.addEventListener('visibilitychange', () => { if (!document.hidden && !writing()) show(); });
