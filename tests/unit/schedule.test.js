import { test } from 'node:test';
import assert from 'node:assert/strict';
import { neighbours, nextSwim, randomPick, reroll } from '../../api/lib/schedule.js';

const p = (id, day, extra = {}) => ({ id, day, month: '*', year: '*', start: '05:30', end: '06:30', createdAt: 1, ...extra });
const month = Array.from({ length: 31 }, (_, i) => p(`d${String(i + 1).padStart(2, '0')}`, i + 1));
const at = (date, time = '04:00') => ({ date, time });
const next = (list, mode, now, extra = {}) => nextSwim(list, { mode, ...extra }, now, 'club|main');
const summary = (r) => [r.state, r.next?.date, r.next?.programme.id];

test('no programmes', () => assert.equal(next([], 'day', at('2027-01-13')).state, 'empty'));

test('day of month: today before the start, otherwise the next day', () => {
  assert.deepEqual(summary(next(month, 'day', at('2027-01-13'))), ['upcoming', '2027-01-13', 'd13']);
  assert.deepEqual(summary(next(month, 'day', at('2027-01-13', '05:30'))), ['upcoming', '2027-01-14', 'd14']);
  assert.deepEqual(summary(next(month, 'day', at('2027-12-31', '09:00'))), ['upcoming', '2028-01-01', 'd01']);
});

test('day of month: short months are skipped and month and year are ignored', () => {
  assert.deepEqual(summary(next([p('a', 31, { month: 3, year: 2001 })], 'day', at('2027-01-31', '07:00'))), ['upcoming', '2027-03-31', 'a']);
});

test('a swim that has started is the current one until it ends', () => {
  const during = next(month, 'day', at('2027-01-13', '06:00'));
  assert.equal(during.current.programme.id, 'd13');
  assert.equal(during.next.programme.id, 'd14');
  assert.equal(next(month, 'day', at('2027-01-13', '06:30')).current, null);
});

test('several programmes in a day come in time order; * matches every day', () => {
  const list = [p('late', 13, { start: '17:00', end: '18:00' }), p('early', 13), p('any', '*', { start: '12:00', end: '13:00' })];
  assert.equal(next(list, 'day', at('2027-01-13')).next.programme.id, 'early');
  assert.equal(next(list, 'day', at('2027-01-13', '08:00')).next.programme.id, 'any');
  assert.equal(next(list, 'day', at('2027-01-13', '14:00')).next.programme.id, 'late');
  assert.deepEqual(summary(next(list, 'day', at('2027-01-13', '19:00'))), ['upcoming', '2027-01-14', 'any']);
});

test('days above 31 never match the calendar but still show if nothing else can', () => {
  assert.equal(next([...month, p('extra', 32)], 'day', at('2027-01-31', '07:00')).next.programme.id, 'd01');
  const only = next([p('extra', 32)], 'day', at('2027-01-13'));
  assert.deepEqual([only.state, only.next.date, only.next.programme.id], ['unscheduled', null, 'extra']);
});

test('exact match needs day, month and year', () => {
  const list = [p('a', 5, { month: 3, year: 2028 }), p('b', 1, { month: 6 })];
  assert.deepEqual(summary(next(list, 'exact', at('2027-01-13'))), ['upcoming', '2027-06-01', 'b']);
  assert.deepEqual(summary(next(list, 'exact', at('2027-12-13'))), ['upcoming', '2028-03-05', 'a']);
  assert.deepEqual(summary(next([p('leap', 29, { month: 2 })], 'exact', at('2027-03-01'))), ['upcoming', '2028-02-29', 'leap']);
});

test('exact match with everything in the past shows the latest one', () => {
  const list = [p('old', 1, { month: 1, year: 2025 }), p('newer', 1, { month: 6, year: 2026 })];
  assert.deepEqual(summary(next(list, 'exact', at('2027-01-13'))), ['past', '2026-06-01', 'newer']);
});

test('random: the same pick for everyone all day, varying across days, then tomorrow', () => {
  const morning = next(month, 'random', at('2027-01-13', '00:00'));
  assert.deepEqual(next(month, 'random', at('2027-01-13', '05:29')).next, morning.next);
  assert.equal(next(month, 'random', at('2027-01-13', '05:30')).next.date, '2027-01-14');
  const picks = new Set(Array.from({ length: 20 }, (_, i) => randomPick(month, `2027-02-${i + 1}`, { mode: 'random' }, 's').id));
  assert.ok(picks.size > 5);
});

test('random: adding a programme rarely changes the pick (only if the new one wins)', () => {
  const before = randomPick(month, '2027-01-13', {}, 's');
  const after = randomPick([...month, p('new', 40)], '2027-01-13', {}, 's');
  assert.ok(after.id === before.id || after.id === 'new');
});

test('reroll chooses another programme for the next swim date, and it sticks for that date only', () => {
  const schedule = { mode: 'random' };
  const now = at('2027-01-13');
  const first = nextSwim(month, schedule, now, 's').next.programme.id;
  const override = reroll(month, schedule, now, 's', () => 0);
  assert.equal(override.date, '2027-01-13');
  assert.notEqual(override.programmeId, first);
  assert.equal(nextSwim(month, { ...schedule, override }, now, 's').next.programme.id, override.programmeId);
  assert.equal(reroll(month, schedule, at('2027-01-13', '09:00'), 's').date, '2027-01-14');
  assert.equal(reroll([month[0]], schedule, now, 's'), null);
});

test('day of month: only on swim days', () => {
  const days = { mode: 'day', weekdays: [2, 4, 6] }; // Tuesday, Thursday, Saturday
  const swim = (now) => summary(nextSwim(month, days, now, 's'));
  assert.deepEqual(swim(at('2026-11-29', '12:00')), ['upcoming', '2026-12-01', 'd01']); // from a Sunday
  assert.deepEqual(swim(at('2026-12-01')), ['upcoming', '2026-12-01', 'd01']);
  assert.deepEqual(swim(at('2026-12-01', '05:30')), ['upcoming', '2026-12-03', 'd03']);
  assert.deepEqual(swim(at('2026-12-05', '09:00')), ['upcoming', '2026-12-08', 'd08']);
  assert.equal(nextSwim(month, days, at('2026-11-30', '06:00'), 's').current, null); // a Monday
  assert.deepEqual(summary(nextSwim(month, { mode: 'day', weekdays: [7] }, at('2026-12-01'), 's')), ['upcoming', '2026-12-06', 'd06']);
});

test('day of month: a lone programme waits for its date to fall on a swim day', () => {
  assert.deepEqual(summary(nextSwim([p('a', 31)], { mode: 'day', weekdays: [1] }, at('2027-01-01'), 's')), ['upcoming', '2027-05-31', 'a']);
});

test('swim days do not affect the other schedules', () => {
  for (const mode of ['exact', 'random']) assert.equal(nextSwim(month, { mode, weekdays: [2] }, at('2027-01-13'), 's').next.date, '2027-01-13');
});

const around = (list, schedule, date, id) => {
  const r = neighbours(list, schedule, date, id);
  return r && [r.earlier, r.later].map((x) => x && `${x.date} ${x.programme.id}`);
};

test('neighbours step through swim days and across months', () => {
  const days = { mode: 'day', weekdays: [2, 4, 6] };
  assert.deepEqual(around(month, days, '2026-12-01', 'd01'), ['2026-11-28 d28', '2026-12-03 d03']);
  assert.deepEqual(around(month, { mode: 'day' }, '2027-03-01', 'd01'), ['2027-02-28 d28', '2027-03-02 d02']);
});

test('neighbours step through several swims in a day in time order', () => {
  const list = [p('late', 13, { start: '17:00', end: '18:00' }), p('early', 13)];
  assert.deepEqual(around(list, { mode: 'day' }, '2027-01-13', 'early'), ['2026-12-13 late', '2027-01-13 late']);
  assert.deepEqual(around(list, { mode: 'day' }, '2027-01-13', 'late'), ['2027-01-13 early', '2027-02-13 early']);
});

test('neighbours end where an exact schedule ends, and do not exist off the schedule or for random', () => {
  const list = [p('a', 5, { month: 3, year: 2027 }), p('b', 9, { month: 3, year: 2027 })];
  assert.deepEqual(around(list, { mode: 'exact' }, '2027-03-05', 'a'), [null, '2027-03-09 b']);
  assert.deepEqual(around(list, { mode: 'exact' }, '2027-03-09', 'b'), ['2027-03-05 a', null]);
  assert.equal(around(list, { mode: 'exact' }, '2027-03-06', 'a'), null);
  assert.equal(around(month, { mode: 'day', weekdays: [1] }, '2026-12-01', 'd01'), null);
  assert.equal(around(month, { mode: 'random' }, '2027-01-13', 'd13'), null);
});
