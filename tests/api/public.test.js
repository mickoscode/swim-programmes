import { test } from 'node:test';
import assert from 'node:assert/strict';
import { programme, setup } from './helpers.js';

test('clubs are listed oldest first, with nothing private', async () => {
  const t = await setup();
  await t.clubAdmin('coach', 'sea-lions');
  t.clock.ms += 1000;
  await t.clubAdmin('other', 'dolphins');
  const res = await t.client().get('/api/public/clubs');
  assert.deepEqual(res.body.clubs.map((c) => c.slug), ['sea-lions', 'dolphins']);
  assert.equal(res.headers['cache-control'], 'public, s-maxage=10, max-age=0');
  const text = JSON.stringify([res.body, (await t.client().get('/api/public/clubs/sea-lions/next')).body]);
  for (const secret of ['coach', 'owner', 'Australia/Perth', 'timeZone']) assert.ok(!text.includes(secret), secret);
});

test('next swim is worked out in the club time zone', async () => {
  const t = await setup(); // 04:00 on the 13th in Perth, still the 12th in UTC
  await t.clubAdmin();
  const res = t.ok(await t.client().get('/api/public/clubs/sea-lions/next'));
  assert.deepEqual([res.state, res.next.date, res.next.programme.day, res.next.programme.start], ['upcoming', '2027-01-13', 13, '06:00']);
  t.clock.ms = Date.parse('2027-01-12T22:30:00Z'); // 06:30
  const during = t.ok(await t.client().get('/api/public/clubs/sea-lions/next'));
  assert.equal(during.current.programme.day, 13);
  assert.equal(during.next.date, '2027-01-14');
});

test('no programme found only when the active set is empty', async () => {
  const t = await setup();
  const c = await t.clubAdmin();
  const { set } = t.ok(await c.post(`${c.base}/sets`, { name: 'Empty' }));
  t.ok(await c.put(`${c.base}/active`, { setId: set.id }));
  assert.equal((await t.client().get('/api/public/clubs/sea-lions/next')).body.state, 'empty');
});

test('archive: active set first; a set opens with its programmes; unfiled ones are never shown', async () => {
  const t = await setup();
  const c = await t.clubAdmin();
  const { set } = t.ok(await c.post(`${c.base}/sets`, { name: 'New one' }));
  t.ok(await c.put(`${c.base}/active`, { setId: set.id }));
  t.ok(await c.post(`${c.base}/sets/-/programmes`, programme({ title: 'Hidden draft' })));
  const archive = t.ok(await t.client().get('/api/public/clubs/sea-lions/archive'));
  assert.deepEqual(archive.sets.map((s) => [s.name, s.active]), [['New one', true], ['Demo collection', false], ['Suggestions', false]]);
  const opened = t.ok(await t.client().get(`/api/public/clubs/sea-lions/sets/${archive.sets[1].id}`));
  assert.equal(opened.programmes.length, 31);
  assert.equal((await t.client().get('/api/public/clubs/sea-lions/sets/-')).body.error, 'no-set');
  assert.ok(!JSON.stringify(archive).includes('Hidden draft'));
});

test('suggestions need an author, go into the suggestions set and are limited', async () => {
  const t = await setup();
  const c = await t.clubAdmin();
  const swimmer = t.client();
  const suggest = (extra = {}) => swimmer.post('/api/clubs/sea-lions/suggest', { title: 'Mine', details: '10 x 100', author: 'Ariel', ...extra });
  assert.equal((await suggest({ author: '  ' })).body.error, 'invalid-author');
  assert.equal((await suggest({ details: '' })).body.error, 'invalid-details');
  t.ok(await suggest());
  t.ok(await suggest({ title: '', start: '23:00', day: 1 })); // times and dates are not the swimmer's to set
  const list = t.ok(await t.client().get('/api/public/clubs/sea-lions/suggestions')).programmes;
  assert.equal(list.length, 2);
  assert.deepEqual([...new Set(list.map((p) => p.start))], ['06:00']);
  assert.deepEqual(list.map((p) => p.day).sort(), [1, 2]);
  assert.equal(t.ok(await c.get(c.base)).sets.find((s) => s.kind === 'suggestions').count, 2);
  for (let i = 0; i < 3; i++) t.ok(await suggest());
  assert.equal((await suggest()).status, 429);
});

test('a robot filling the hidden field is ignored; suggestions can be switched off', async () => {
  const t = await setup();
  await t.clubAdmin();
  t.ok(await t.client().post('/api/clubs/sea-lions/suggest', { website: 'http://spam', details: 'x', author: 'x' }));
  assert.equal((await t.client().get('/api/public/clubs/sea-lions/suggestions')).body.programmes.length, 0);
  t.ok(await (await t.siteAdmin()).put('/api/site/settings', { suggestionsOpen: false }));
  assert.equal((await t.client().post('/api/clubs/sea-lions/suggest', { details: 'x', author: 'x' })).body.error, 'suggestions-closed');
});

test('a deleted suggestions set comes back with the next suggestion', async () => {
  const t = await setup();
  const c = await t.clubAdmin();
  const set = t.ok(await c.get(c.base)).sets.find((s) => s.kind === 'suggestions');
  t.ok(await c.delete(`${c.base}/sets/${set.id}`));
  t.ok(await t.client().post('/api/clubs/sea-lions/suggest', { details: 'x', author: 'x' }));
  assert.equal(t.ok(await c.get(c.base)).sets.find((s) => s.kind === 'suggestions').count, 1);
});

test('the arrows step through the schedule, and each step says when it is', async () => {
  const t = await setup(); // 04:00 on Wednesday 13 January
  const c = await t.clubAdmin();
  const visitor = t.client();
  const get = async (swim) => (await visitor.get(`/api/public/clubs/sea-lions/swims/${swim.date}/${swim.id}`)).body;
  const { next } = t.ok(await visitor.get('/api/public/clubs/sea-lions/next'));
  assert.deepEqual([next.earlier.date, next.later.date], ['2027-01-12', '2027-01-14']);
  const past = await get(next.earlier);
  assert.deepEqual([past.when, past.swim.programme.day, past.otherYear, past.swim.later.id], ['past', 12, false, next.programme.id]);
  assert.equal((await get({ date: '2027-01-13', id: next.programme.id })).when, 'next');
  assert.equal((await get(next.later)).when, 'later');
  t.clock.ms += 2.5 * 3600_000; // 06:30: that swim is on
  assert.equal((await get({ date: '2027-01-13', id: next.programme.id })).when, 'now');
  assert.equal((await get({ date: '2026-12-31', id: (await get({ date: '2027-01-01', id: (await t.repo.listAllProgrammes(c.club.id)).find((x) => x.day === 1).id })).swim.earlier.id })).otherYear, true);
  // A finished swim can be reviewed.
  t.ok(await visitor.post(`/api/clubs/sea-lions/programmes/${next.earlier.id}/vote`, { vote: 'up' }));
  assert.equal((await get(next.earlier)).swim.reviews.up, 1);
});

test('only real swims of the schedule can be asked for; random has no arrows', async () => {
  const t = await setup();
  const c = await t.clubAdmin();
  const visitor = t.client();
  const { next } = t.ok(await visitor.get('/api/public/clubs/sea-lions/next'));
  const id = next.programme.id;
  for (const path of [`2027-01-14/${id}`, `2027-02-30/${id}`, `2031-01-13/${id}`, `nonsense/${id}`, '2027-01-13/aaaaaaaaaaaa']) {
    assert.equal((await visitor.get(`/api/public/clubs/sea-lions/swims/${path}`)).body.error, 'no-swim', path);
  }
  t.ok(await c.put(`${c.base}/schedule`, { mode: 'random' }));
  const random = t.ok(await visitor.get('/api/public/clubs/sea-lions/next')).next;
  assert.deepEqual([random.earlier, random.later], [null, null]);
  assert.equal((await visitor.get(`/api/public/clubs/sea-lions/swims/${random.date}/${random.programme.id}`)).body.error, 'no-swim');
});
