// Which programme of a club's active set is the next swim. Pure functions: "now" is the wall clock in the club's time
// zone ({ date: 'yyyy-mm-dd', time: 'hh:mm' }), so everything is in club time.
//
//   day     day-of-month decides (month and year are ignored), on the club's swim days only (schedule.weekdays)
//   exact   day, month and year must all match
//   random  one programme a day, the same for everyone; the admin can change it
//
// The next swim is the first one that starts after now. A swim that has started and not ended is also reported, as
// the current swim.
import { createHash } from 'node:crypto';
import { addDays } from './time.js';

// Far enough for 29 February with a fixed day and month, or a 31st that must fall on one particular weekday.
const LOOKAHEAD = 366 * 8;

// Days of the week as ISO numbers: 1 Monday … 7 Sunday. A schedule without a list swims every day.
export const ALL_WEEKDAYS = [1, 2, 3, 4, 5, 6, 7];

const rank = (v) => (v === '*' ? Number.MAX_SAFE_INTEGER : v);
// The order programmes are listed in.
export const compareProgrammes = (a, b) => rank(a.day) - rank(b.day) || rank(a.month) - rank(b.month) || rank(a.year) - rank(b.year)
  || a.start.localeCompare(b.start) || a.createdAt - b.createdAt || a.id.localeCompare(b.id);

// Sets: the active one first, then oldest first (suggestions after the set they were made with).
export const compareSets = (a, b) => b.active - a.active || a.createdAt - b.createdAt
  || (a.kind === 'suggestions') - (b.kind === 'suggestions') || a.name.localeCompare(b.name);

const parts = (date) => date.split('-').map(Number);
const matches = (value, actual) => value === '*' || value === actual;

function onDate(programmes, date, schedule, seed) {
  if (schedule.mode === 'random') {
    const pick = randomPick(programmes, date, schedule, seed);
    return pick ? [pick] : [];
  }
  const [y, m, d] = parts(date);
  if (schedule.mode === 'day' && !(schedule.weekdays ?? ALL_WEEKDAYS).includes(new Date(Date.UTC(y, m - 1, d)).getUTCDay() || 7)) return [];
  return programmes.filter((p) => matches(p.day, d) && (schedule.mode === 'day' || (matches(p.month, m) && matches(p.year, y))));
}

// Highest hash wins, so adding or removing other programmes rarely changes a day's pick. An admin's own choice for the
// date (schedule.override) comes first.
export function randomPick(programmes, date, schedule, seed) {
  if (schedule.override?.date === date) {
    const chosen = programmes.find((p) => p.id === schedule.override.programmeId);
    if (chosen) return chosen;
  }
  let best = null;
  let bestHash = '';
  for (const p of programmes) {
    const hash = createHash('sha256').update(`${seed}|${date}|${p.id}`).digest('hex');
    if (hash > bestHash) { best = p; bestHash = hash; }
  }
  return best;
}

const byStart = (a, b) => a.start.localeCompare(b.start) || compareProgrammes(a, b);

// -> { state, next: { date, programme } | null, current: { date, programme } | null }
//    state: 'upcoming' (next is in the future), 'past' (nothing ahead: next is the latest one), 'unscheduled' (no date
//    ever matches: next has date null), 'empty' (no programmes).
export function nextSwim(programmes, schedule, now, seed) {
  if (!programmes.length) return { state: 'empty', next: null, current: null };
  const today = onDate(programmes, now.date, schedule, seed).sort(byStart);
  const running = today.filter((p) => p.start <= now.time && now.time < p.end).pop();
  const current = running ? { date: now.date, programme: running } : null;
  for (let i = 0; i <= LOOKAHEAD; i++) {
    const date = i === 0 ? now.date : addDays(now.date, i);
    const list = i === 0 ? today.filter((p) => p.start > now.time) : onDate(programmes, date, schedule, seed).sort(byStart);
    if (list.length) return { state: 'upcoming', next: { date, programme: list[0] }, current };
  }
  for (let i = 0; i <= LOOKAHEAD; i++) {
    const date = addDays(now.date, -i);
    const list = onDate(programmes, date, schedule, seed).filter((p) => i > 0 || p.start <= now.time).sort(byStart);
    if (list.length) return { state: 'past', next: { date, programme: list.at(-1) }, current };
  }
  return { state: 'unscheduled', next: { date: null, programme: [...programmes].sort(compareProgrammes)[0] }, current };
}

// The swims either side of one, for stepping through the schedule. -> { earlier, later } ({ date, programme } | null),
// or null when that programme is not swum on that date. Worked out from the schedule and active collection as they are
// now, so it is what the current set-up says, not a record. A random schedule has no neighbours: its picks for other
// days are not fixed.
export function neighbours(programmes, schedule, date, programmeId) {
  if (schedule.mode === 'random') return null;
  const swims = (d) => onDate(programmes, d, schedule).sort(byStart);
  const today = swims(date);
  const index = today.findIndex((p) => p.id === programmeId);
  if (index === -1) return null;
  const step = (direction) => {
    const sameDay = today[index + direction];
    if (sameDay) return { date, programme: sameDay };
    for (let i = 1; i <= LOOKAHEAD; i++) {
      const d = addDays(date, direction * i);
      const list = swims(d);
      if (list.length) return { date: d, programme: list.at(direction > 0 ? 0 : -1) };
    }
    return null;
  };
  return { earlier: step(-1), later: step(1) };
}

// The admin's "random" button: another programme for the next swim's date. -> { date, programmeId } | null
export function reroll(programmes, schedule, now, seed, choose = Math.random) {
  const upcoming = nextSwim(programmes, { ...schedule, mode: 'random' }, now, seed);
  if (!upcoming.next) return null;
  const { date, programme } = upcoming.next;
  // For today, only a programme that has not started yet.
  const others = programmes.filter((p) => p.id !== programme.id && (date !== now.date || p.start > now.time));
  if (!others.length) return null;
  return { date, programmeId: others[Math.floor(choose() * others.length)].id };
}
