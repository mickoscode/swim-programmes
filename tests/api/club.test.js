import { test } from 'node:test';
import assert from 'node:assert/strict';
import { programme, setup } from './helpers.js';
import { makePng } from '../png.js';

test('a new club has the demo set active, an empty suggestions set and the demo schedule', async () => {
  const t = await setup();
  const c = await t.clubAdmin();
  const view = t.ok(await c.get(c.base));
  assert.deepEqual(view.sets.map((s) => [s.name, s.active, s.count, s.kind]), [['Demo collection', true, 31, 'normal'], ['Suggestions', false, 0, 'suggestions']]);
  assert.equal(view.group.schedule.mode, 'day');
  assert.equal(view.next.title.length > 0, true);
});

test('the demo copy is independent of the template', async () => {
  const t = await setup();
  const c = await t.clubAdmin();
  const admin = await t.siteAdmin();
  const demo = t.ok(await admin.get('/api/admin/clubs/demo'));
  const demoSet = demo.sets.find((s) => s.active);
  t.ok(await admin.patch(`/api/admin/clubs/demo/sets/${demoSet.id}`, { name: 'Changed' }));
  assert.equal(t.ok(await c.get(c.base)).sets[0].name, 'Demo collection');
  assert.equal((await t.clubAdmin('second', 'dolphins')).club.slug, 'dolphins');
});

test('one club per account unless the site admin raises it; addresses are unique and reserved ones refused', async () => {
  const t = await setup();
  const c = await t.clubAdmin();
  const create = (slug) => c.post('/api/admin/clubs', { slug, name: 'X', timeZone: 'Australia/Perth' });
  assert.equal((await create('second-club')).body.error, 'club-limit');
  const other = await t.register('other');
  assert.equal((await other.post('/api/admin/clubs', { slug: 'sea-lions', name: 'X', timeZone: 'Australia/Perth' })).body.error, 'slug-taken');
  assert.equal((await other.post('/api/admin/clubs', { slug: 'admin', name: 'X', timeZone: 'Australia/Perth' })).body.error, 'invalid-slug');
  assert.equal((await other.post('/api/admin/clubs', { slug: 'fine', name: 'X', timeZone: 'Mars/Base' })).body.error, 'invalid-time-zone');
  const admin = await t.siteAdmin();
  t.ok(await admin.patch('/api/site/users/coach', { maxClubs: 2 }));
  t.ok(await create('second-club'));
});

test('sets: create, rename, activate (only ever one), delete (never the active one)', async () => {
  const t = await setup();
  const c = await t.clubAdmin();
  const { set } = t.ok(await c.post(`${c.base}/sets`, { name: 'Winter' }));
  t.ok(await c.patch(`${c.base}/sets/${set.id}`, { details: 'Cold **water**' }));
  const view = t.ok(await c.put(`${c.base}/active`, { setId: set.id }));
  assert.deepEqual(view.sets.filter((s) => s.active).map((s) => [s.name, s.details]), [['Winter', 'Cold **water**']]);
  assert.equal((await c.delete(`${c.base}/sets/${set.id}`)).body.error, 'set-active');
  const demo = view.sets.find((s) => s.name === 'Demo collection');
  t.ok(await c.delete(`${c.base}/sets/${demo.id}`, { keepProgrammes: true }));
  assert.equal(t.ok(await c.get(c.base)).unfiled, 31);
});

test('programmes: defaults, validation, moving and deleting', async () => {
  const t = await setup();
  const c = await t.clubAdmin();
  const { set } = t.ok(await c.post(`${c.base}/sets`, { name: 'Mine' }));
  const add = (extra) => c.post(`${c.base}/sets/${set.id}/programmes`, programme(extra));
  const made = t.ok(await add({ title: '', day: '7', distance: '2500', author: 'Sam', details: '- one\n- two 🏊' })).programme;
  assert.deepEqual([made.title, made.day, made.month, made.distance, made.groupId], ['Programme 7', 7, '*', 2500, 'main']);
  for (const [extra, error] of [[{ start: '5:30' }, 'invalid-start'], [{ end: '05:00' }, 'invalid-end'], [{ day: '' }, 'invalid-day'],
    [{ day: 0 }, 'invalid-day'], [{ month: 13 }, 'invalid-month'], [{ year: 99 }, 'invalid-year'], [{ details: ' ' }, 'invalid-details'],
    [{ author: 'x'.repeat(101) }, 'invalid-author'], [{ distance: -1 }, 'invalid-distance']]) {
    assert.equal((await add(extra)).body.error, error, JSON.stringify(extra));
  }
  t.ok(await c.put(`${c.base}/sets/${set.id}/programmes/${made.id}`, { ...made, setId: '-' }));
  assert.equal(t.ok(await c.get(`${c.base}/sets/${set.id}`)).programmes.length, 0);
  assert.equal(t.ok(await c.get(`${c.base}/sets/-`)).programmes[0].id, made.id);
  t.ok(await c.delete(`${c.base}/sets/-/programmes/${made.id}`));
  assert.equal(t.ok(await c.get(c.base)).unfiled, 0);
});

test('clone a programme and a set from another club; copies are independent', async () => {
  const t = await setup();
  const a = await t.clubAdmin('coach', 'sea-lions');
  const b = await t.clubAdmin('other', 'dolphins');
  const { set } = t.ok(await a.post(`${a.base}/sets`, { name: 'Zebra special' }));
  const { programme: original } = t.ok(await a.post(`${a.base}/sets/${set.id}/programmes`, programme({ title: 'Quokka sprint' })));
  const found = t.ok(await b.get('/api/admin/search?q=quokka'));
  assert.deepEqual(found.programmes.map((p) => [p.clubName, p.setName, p.id]), [['Sea Lions', 'Zebra special', original.id]]);
  assert.equal(t.ok(await b.get('/api/admin/search?q=zebra')).sets.length, 1);
  assert.equal((await b.get('/api/admin/search?q=a')).body.error, 'invalid-search');
  const copied = t.ok(await b.post(`${b.base}/clone-set`, { fromClubId: a.club.id, setId: set.id })).set;
  assert.equal(copied.name, 'Zebra special (copy)');
  const target = t.ok(await b.get(`${b.base}/sets/${copied.id}`)).programmes[0];
  assert.notEqual(target.id, original.id);
  t.ok(await b.post(`${b.base}/clone-programme`, { fromClubId: a.club.id, fromSetId: set.id, programmeId: original.id, toSetId: '-' }));
  t.ok(await b.delete(`${b.base}/sets/${copied.id}/programmes/${target.id}`));
  assert.equal(t.ok(await a.get(`${a.base}/sets/${set.id}`)).programmes.length, 1);
});

test('schedule mode and the random button', async () => {
  const t = await setup();
  const c = await t.clubAdmin();
  assert.equal((await c.post(`${c.base}/schedule/reroll`)).body.error, 'not-random');
  assert.equal((await c.put(`${c.base}/schedule`, { mode: 'weekly' })).status, 400);
  const before = t.ok(await c.put(`${c.base}/schedule`, { mode: 'random' })).next;
  const after = t.ok(await c.post(`${c.base}/schedule/reroll`)).next;
  assert.equal(after.date, before.date);
  assert.notEqual(after.title, before.title);
  assert.equal((await t.client().get('/api/public/clubs/sea-lions/next')).body.next.programme.title, after.title);
});

test('logo: only real images, replaced cleanly, removed with the club', async () => {
  const t = await setup();
  const c = await t.clubAdmin();
  assert.equal((await c.put(`${c.base}/logo`, { data: Buffer.from('<svg onload=x>').toString('base64') })).body.error, 'invalid-image');
  const first = t.ok(await c.put(`${c.base}/logo`, { data: makePng().toString('base64') })).logo;
  assert.match(first, new RegExp(`^/assets/${c.club.id}/[a-z0-9]+\\.png$`));
  const second = t.ok(await c.put(`${c.base}/logo`, { data: makePng().toString('base64') })).logo;
  assert.deepEqual([...t.assets.files.keys()], [second.slice(1)]);
  assert.equal((await c.delete(c.base, { confirm: 'wrong' })).status, 400);
  t.ok(await c.delete(c.base, { confirm: 'sea-lions' }));
  assert.equal(t.assets.files.size, 0);
  assert.equal((await t.client().get('/api/public/clubs/sea-lions')).body.error, 'no-club');
});

test('swim days: saved, validated, kept across changes and shown to swimmers', async () => {
  const t = await setup(); // Wednesday 13 January
  const c = await t.clubAdmin();
  const view = t.ok(await c.get(c.base));
  assert.deepEqual(view.group.schedule.weekdays, [1, 2, 3, 4, 5, 6, 7]);
  const saved = t.ok(await c.put(`${c.base}/schedule`, { mode: 'day', weekdays: [6, 2, 4, 2] }));
  assert.deepEqual([saved.group.schedule.weekdays, saved.next.date], [[2, 4, 6], '2027-01-14']);
  const next = t.ok(await t.client().get('/api/public/clubs/sea-lions/next'));
  assert.deepEqual([next.next.date, next.next.programme.day], ['2027-01-14', 14]);
  for (const weekdays of [[], [0], [8], ['2'], 'tue', null]) {
    assert.equal((await c.put(`${c.base}/schedule`, { mode: 'day', weekdays })).body.error, 'invalid-weekdays', JSON.stringify(weekdays));
  }
  t.ok(await c.put(`${c.base}/schedule`, { mode: 'random' }));
  t.ok(await c.post(`${c.base}/schedule/reroll`));
  t.ok(await c.put(`${c.base}/active`, { setId: view.sets[0].id }));
  assert.deepEqual(t.ok(await c.put(`${c.base}/schedule`, { mode: 'day' })).group.schedule.weekdays, [2, 4, 6]);
});

test('a new club starts with the demo swim days', async () => {
  const t = await setup();
  t.ok(await (await t.siteAdmin()).put('/api/admin/clubs/demo/schedule', { mode: 'day', weekdays: [1, 3, 5] }));
  const c = await t.clubAdmin();
  assert.deepEqual(t.ok(await c.get(c.base)).group.schedule.weekdays, [1, 3, 5]);
});
