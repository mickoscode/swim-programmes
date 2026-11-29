// Which set is active, how its programmes are scheduled, and what swimmers see next.
import { postJson, putJson } from './api.js';
import { button, field, flash, run, select } from './admin-shell.js';
import { el } from './dom.js';
import { formatDate } from './format.js';
import { message } from './layout.js';

const MODES = [
  ['day', 'Day of month', 'The 5th of every month swims programme 5, if it is a swim day. Best with a collection of 31. Month and year are ignored.'],
  ['exact', 'Exact date', 'Day, month and year must all match (* means any). Best for planned calendars and several sessions a day.'],
  ['random', 'Random', 'One programme a day, the same for every swimmer. You can pick another with the Random button.'],
];

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']; // saved as 1 to 7

// Which days of the week the club swims (day of month schedule). Each tick is saved at once.
function swimDays(club) {
  const boxes = WEEKDAYS.map((_, i) => el('input', {
    type: 'checkbox', value: i + 1, 'data-testid': `weekday-${i + 1}`, ...(club.group.schedule.weekdays.includes(i + 1) ? { checked: true } : {}),
  }));
  const group = el('fieldset', { 'data-testid': 'swim-days' }, el('legend', {}, 'Swim days'),
    el('div', { class: 'days' }, ...boxes.map((box, i) => el('label', {}, box, ` ${WEEKDAYS[i]}`))),
    el('p', { class: 'facts' }, 'Programmes for dates that fall on other days are skipped.'));
  group.addEventListener('change', async () => {
    group.disabled = true; // one save at a time
    const weekdays = boxes.filter((b) => b.checked).map((b) => Number(b.value));
    if (await run(putJson(`${club.base}/schedule`, { mode: 'day', weekdays }))) flash('Swim days saved.');
    await club.redraw(); // after a refusal too, so the ticks show what is saved
  });
  return group;
}

export async function scheduleTab(club) {
  const { group, next } = club;
  const sets = club.sets.map((s) => [s.id, `${s.name} (${s.count})`]);
  const active = select('active', group.activeSetId ? sets : [['', 'None'], ...sets], group.activeSetId ?? '');
  active.addEventListener('change', async () => {
    if (active.value && await run(putJson(`${club.base}/active`, { setId: active.value }))) { flash('Active collection changed.'); await club.redraw(); }
  });
  const choice = ([mode, label, hint]) => {
    const radio = el('input', { type: 'radio', name: 'mode', value: mode, 'data-testid': `mode-${mode}`, ...(group.schedule.mode === mode ? { checked: true } : {}) });
    radio.addEventListener('change', async () => {
      if (await run(putJson(`${club.base}/schedule`, { mode }))) { flash('Schedule saved.'); await club.redraw(); }
    });
    return el('label', { class: 'choice' }, radio, el('span', {}, el('strong', {}, label), el('small', {}, hint)));
  };
  const summary = next.state === 'empty' ? 'No programme: the active collection is empty.'
    : next.state === 'unscheduled' ? `No date matches. Swimmers see "${next.title}".`
      : `${next.state === 'past' ? 'Nothing upcoming. Latest' : 'Next swim'}: ${next.start} on ${formatDate(next.date, { year: true })}, "${next.title}"`;
  return [
    field('Active collection', active, 'Swimmers get their next swim from this collection.'),
    el('fieldset', {}, el('legend', {}, 'How programmes are scheduled'), ...MODES.map(choice)),
    group.schedule.mode === 'day' ? swimDays(club) : null,
    message(summary, 'info', 'next-preview'),
    group.schedule.mode === 'random' ? el('div', { class: 'actions' }, button('🎲 Random', {
      id: 'reroll', onClick: async () => { if (await run(postJson(`${club.base}/schedule/reroll`))) { flash('Picked another programme.'); await club.redraw(); } },
    })) : null,
    el('p', { class: 'facts' }, `Club time now: ${club.now.time} on ${formatDate(club.now.date)}. Swimmers can see a change within about 10 seconds.`),
  ].filter(Boolean);
}
