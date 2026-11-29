// Which set is active, how its programmes are scheduled, and what swimmers see next.
import { postJson, putJson } from './api.js';
import { button, field, flash, run, select } from './admin-shell.js';
import { el } from './dom.js';
import { formatDate } from './format.js';
import { message } from './layout.js';

const MODES = [
  ['day', 'Day of month', 'The 5th of every month swims programme 5. Best with a set of 31. Month and year are ignored.'],
  ['exact', 'Exact date', 'Day, month and year must all match (* means any). Best for planned calendars and several sessions a day.'],
  ['random', 'Random', 'One programme a day, the same for every swimmer. You can pick another with the Random button.'],
];

export async function scheduleTab(club) {
  const { group, next } = club;
  const sets = club.sets.map((s) => [s.id, `${s.name} (${s.count})`]);
  const active = select('active', group.activeSetId ? sets : [['', 'None'], ...sets], group.activeSetId ?? '');
  active.addEventListener('change', async () => {
    if (active.value && await run(putJson(`${club.base}/active`, { setId: active.value }))) { flash('Active set changed.'); await club.redraw(); }
  });
  const choice = ([mode, label, hint]) => {
    const radio = el('input', { type: 'radio', name: 'mode', value: mode, 'data-testid': `mode-${mode}`, ...(group.schedule.mode === mode ? { checked: true } : {}) });
    radio.addEventListener('change', async () => {
      if (await run(putJson(`${club.base}/schedule`, { mode }))) { flash('Schedule saved.'); await club.redraw(); }
    });
    return el('label', { class: 'choice' }, radio, el('span', {}, el('strong', {}, label), el('small', {}, hint)));
  };
  const summary = next.state === 'empty' ? 'No programme: the active set is empty.'
    : next.state === 'unscheduled' ? `No date matches. Swimmers see "${next.title}".`
      : `${next.state === 'past' ? 'Nothing upcoming. Latest' : 'Next swim'}: ${next.start} on ${formatDate(next.date, { year: true })}, "${next.title}"`;
  return [
    field('Active set', active, 'Swimmers get their next swim from this set.'),
    el('fieldset', {}, el('legend', {}, 'How programmes are scheduled'), ...MODES.map(choice)),
    message(summary, 'info', 'next-preview'),
    group.schedule.mode === 'random' ? el('div', { class: 'actions' }, button('🎲 Random', {
      id: 'reroll', onClick: async () => { if (await run(postJson(`${club.base}/schedule/reroll`))) { flash('Picked another programme.'); await club.redraw(); } },
    })) : null,
    el('p', { class: 'facts' }, `Club time now: ${club.now.time} on ${formatDate(club.now.date)}. Swimmers can see a change within about 10 seconds.`),
  ].filter(Boolean);
}
