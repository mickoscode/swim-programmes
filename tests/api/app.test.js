// The installable app: each club's manifest and its icons.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makePng } from '../png.js';
import { setup } from './helpers.js';

const png = (size) => makePng(size, size).toString('base64');
const icons = (extra = {}) => ({ small: png(192), large: png(512), ...extra });

test('each club has a manifest opening on its next swim, with the site icons until it has its own', async () => {
  const t = await setup();
  const c = await t.clubAdmin();
  const res = await t.client().get('/api/public/clubs/sea-lions/manifest');
  assert.equal(res.status, 200);
  assert.match(res.headers['content-type'], /^application\/manifest\+json/);
  assert.match(res.headers['cache-control'], /s-maxage/);
  const m = res.body;
  assert.deepEqual([m.name, m.short_name, m.start_url, m.scope, m.display], [c.club.name, c.club.name, '/sea-lions/next/', '/sea-lions/', 'standalone']);
  assert.deepEqual([...new Set(m.icons.map((i) => `${i.sizes} ${i.src}`))], ['192x192 /img/app-192.png', '512x512 /img/app-512.png']);
  assert.equal((await t.client().get('/api/public/clubs/nobody/manifest')).body.error, 'no-club');
});

test('app icons: square PNGs of the right sizes only, replaced cleanly', async () => {
  const t = await setup();
  const c = await t.clubAdmin();
  const wrong = [{}, { small: png(192) }, icons({ small: png(191) }), icons({ large: makePng(512, 500).toString('base64') }),
    icons({ large: Buffer.from('<svg onload=x>').toString('base64') })];
  for (const body of wrong) assert.equal((await c.put(`${c.base}/icon`, body)).body.error, 'invalid-image');
  assert.equal(t.assets.files.size, 0);
  const first = t.ok(await c.put(`${c.base}/icon`, icons())).icon;
  assert.equal(first.custom, false);
  const second = t.ok(await c.put(`${c.base}/icon`, icons({ custom: true }))).icon;
  assert.deepEqual([...t.assets.files.keys()].sort(), [second.small, second.large].map((p) => p.slice(1)).sort());
  const { icons: listed } = (await t.client().get('/api/public/clubs/sea-lions/manifest')).body;
  assert.deepEqual([...new Set(listed.map((i) => i.src))], [second.small, second.large]);
  t.ok(await c.delete(`${c.base}/icon`));
  assert.equal(t.assets.files.size, 0);
  assert.equal(t.ok(await c.get(c.base)).club.icon, null);
});

test('an icon made from the logo goes when the logo changes; a chosen one stays; all go with the club', async () => {
  const t = await setup();
  const c = await t.clubAdmin();
  const icon = async () => t.ok(await c.get(c.base)).club.icon;
  for (const change of [() => c.put(`${c.base}/logo`, { data: makePng().toString('base64') }), () => c.delete(`${c.base}/logo`)]) {
    t.ok(await c.put(`${c.base}/icon`, icons()));
    t.ok(await change());
    assert.equal(await icon(), null);
  }
  assert.equal(t.assets.files.size, 0);
  const { icon: chosen } = t.ok(await c.put(`${c.base}/icon`, icons({ custom: true })));
  t.ok(await c.put(`${c.base}/logo`, { data: makePng().toString('base64') }));
  t.ok(await c.delete(`${c.base}/logo`));
  assert.deepEqual(await icon(), chosen);
  assert.equal(t.assets.files.size, 2);
  t.ok(await c.delete(c.base, { confirm: 'sea-lions' }));
  assert.equal(t.assets.files.size, 0);
});
