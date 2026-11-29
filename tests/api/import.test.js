import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planImport, runImport } from '../../scripts/lib/import.js';
import { setup } from './helpers.js';

const config = {
  owner: 'otter-admin', start: '05:30', end: '06:30', activeYear: 2031, schedule: 'day', about: 'About us',
  authors: [{ from: 2030, to: 2030, author: 'Ann' }, { from: 2031, to: 2040, author: 'Bo' }],
  club: { slug: 'otters', name: 'Otters', timeZone: 'Australia/Perth', description: 'Hello' },
};
const archives = [2031, 2030].map((year) => ({ year, tagline: 'Otters', programmes: [{ day: 13, title: `T${year}`, details: 'swim' }, { day: 32, title: 'Extra', details: 'more' }] }));

test('import creates the club with its sets, authors and active set, and is safe to repeat', async () => {
  const t = await setup();
  const plan = planImport(config, archives);
  const club = await runImport(t.repo, config, plan);
  const archive = t.ok(await t.client().get('/api/public/clubs/otters/archive'));
  assert.deepEqual(archive.sets.filter((s) => s.active).map((s) => s.name), ['2031 Otters']);
  assert.equal(archive.sets.length, 4);
  const next = t.ok(await t.client().get('/api/public/clubs/otters/next'));
  assert.deepEqual([next.next.programme.title, next.next.programme.author, next.next.programme.start], ['T2031', 'Bo', '05:30']);
  await runImport(t.repo, config, plan);
  assert.equal((await t.repo.listSets(club.id)).length, 4);
  await runImport(t.repo, config, plan, { replace: true });
  assert.equal((await t.repo.listSets(club.id)).length, 4);
  assert.equal(t.ok(await t.client().get('/api/public/clubs/otters/next')).next.programme.title, 'T2031');
  assert.equal(await t.repo.getAbout(), 'About us');
});

test('a bad settings file changes nothing', () => {
  assert.throws(() => planImport({ ...config, activeYear: 1999 }, archives), /activeYear/);
  assert.throws(() => planImport({ ...config, club: { ...config.club, slug: 'admin' } }, archives), /slug/);
});
