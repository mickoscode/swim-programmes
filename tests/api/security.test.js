// Rules that hold for EVERY route, found by listing them: a new route is covered without touching this file.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PASSWORD, programme, setup } from './helpers.js';

const fill = (pattern, values) => pattern.replace(/:([a-z]+)/g, (_, key) => values[key] ?? 'x');

async function world() {
  const t = await setup();
  const victim = await t.clubAdmin('coach', 'sea-lions');
  const { set } = t.ok(await victim.post(`${victim.base}/sets`, { name: 'Private' }));
  const { programme: p } = t.ok(await victim.post(`${victim.base}/sets/-/programmes`, programme()));
  const values = { club: victim.club.id, set: set.id, programme: p.id, name: 'coach', slug: 'sea-lions' };
  const routes = t.handle.routes;
  return { t, victim, values, routes };
}

test('every admin and site route refuses someone who is not signed in', async () => {
  const { t, values, routes } = await world();
  const protectedRoutes = routes.filter((r) => /^\/api\/(admin|site)\//.test(r.pattern));
  assert.ok(protectedRoutes.length > 20);
  for (const r of protectedRoutes) {
    const res = await t.client().call(r.method, fill(r.pattern, values), r.method === 'GET' ? undefined : {});
    assert.deepEqual([res.status, res.body.error], [401, 'not-authenticated'], `${r.method} ${r.pattern}`);
  }
});

test('every site route refuses a club admin', async () => {
  const { victim, values, routes } = await world();
  for (const r of routes.filter((x) => x.pattern.startsWith('/api/site/'))) {
    const res = await victim.call(r.method, fill(r.pattern, values), r.method === 'GET' ? undefined : {});
    assert.deepEqual([res.status, res.body.error], [401, 'not-allowed'], `${r.method} ${r.pattern}`);
  }
});

test('every club route looks like it does not exist to another club admin, and for the demo set', async () => {
  const { t, values, routes } = await world();
  const intruder = await t.clubAdmin('other', 'dolphins');
  const clubRoutes = routes.filter((r) => r.pattern.startsWith('/api/admin/clubs/:club'));
  assert.ok(clubRoutes.length >= 15);
  const before = JSON.stringify(await t.repo.listAllProgrammes(values.club));
  for (const r of clubRoutes) {
    for (const club of [values.club, 'demo']) {
      const res = await intruder.call(r.method, fill(r.pattern, { ...values, club }), r.method === 'GET' ? undefined : { confirm: 'sea-lions' });
      assert.deepEqual([res.status, res.body.error], [400, 'no-club'], `${r.method} ${r.pattern} ${club}`);
    }
  }
  assert.equal(JSON.stringify(await t.repo.listAllProgrammes(values.club)), before);
});

test("another club's ids do not work through your own club", async () => {
  const { t, values } = await world();
  const intruder = await t.clubAdmin('other', 'dolphins');
  assert.equal((await intruder.get(`${intruder.base}/sets/${values.set}`)).body.error, 'no-set');
  assert.equal((await intruder.delete(`${intruder.base}/sets/-/programmes/${values.programme}`)).body.error, 'no-programme');
  // Programmes outside a set are private.
  const res = await intruder.post(`${intruder.base}/clone-programme`, { fromClubId: values.club, fromSetId: '-', programmeId: values.programme, toSetId: '-' });
  assert.equal(res.body.error, 'no-programme');
});

test('a hidden club disappears for the public and cannot be cloned', async () => {
  const { t, values } = await world();
  const intruder = await t.clubAdmin('other', 'dolphins');
  t.ok(await (await t.siteAdmin()).patch(`/api/site/clubs/${values.club}`, { status: 'hidden' }));
  for (const path of ['', '/next', '/archive', '/suggestions', `/sets/${values.set}`]) {
    assert.equal((await t.client().get(`/api/public/clubs/sea-lions${path}`)).body.error, 'no-club', path);
  }
  assert.equal((await intruder.post(`${intruder.base}/clone-set`, { fromClubId: values.club, setId: values.set })).body.error, 'no-club');
});

test('suspending a user ends their session at once', async () => {
  const { t, victim } = await world();
  t.ok(await (await t.siteAdmin()).patch('/api/site/users/coach', { status: 'suspended' }));
  assert.equal((await victim.get(victim.base)).status, 401);
});

test('writes must be sent as JSON (a guard against forged cross-site forms)', async () => {
  const { victim, values } = await world();
  const res = await victim.call('DELETE', `/api/admin/clubs/${values.club}`, '{"confirm":"sea-lions"}', { 'content-type': 'text/plain' });
  assert.equal(res.body.error, 'json-required');
});

test('with an origin secret, only requests that carry it are served', async () => {
  const t = await setup({ originSecret: 'from-cloudfront' });
  assert.equal((await t.client().get('/api/public/clubs')).status, 400);
  assert.equal((await t.client().call('GET', '/api/public/clubs', undefined, { 'x-origin-verify': 'from-cloudfront' })).status, 200);
});

test('no answer ever uses 403 or 404, and nothing but public routes may be cached', async () => {
  const { t, victim, values, routes } = await world();
  for (const r of routes.filter((x) => x.method === 'GET')) {
    const res = await victim.get(fill(r.pattern, values));
    assert.ok(![403, 404, 500].includes(res.status), `${r.pattern} ${res.status}`);
    if (!r.pattern.startsWith('/api/public/')) assert.equal(res.headers['cache-control'], 'no-store', r.pattern);
  }
  assert.equal((await t.client().get('/api/nothing')).status, 400);
});

test('the site admin can reset a password, and delete a user with their clubs', async () => {
  const { t, victim } = await world();
  const admin = await t.siteAdmin();
  const { password } = t.ok(await admin.post('/api/site/users/coach/reset-password'));
  assert.equal((await victim.get(victim.base)).status, 401);
  assert.equal((await t.client().post('/api/auth/login', { username: 'coach', password })).status, 200);
  assert.equal((await admin.delete('/api/site/users/siteadmin', { confirm: 'siteadmin' })).status, 400);
  t.ok(await admin.delete('/api/site/users/coach', { confirm: 'coach' }));
  assert.deepEqual((await admin.get('/api/site/clubs')).body.clubs, []);
});

test('a session of a deleted account does not work for whoever takes the name next', async () => {
  for (const remove of ['by-site-admin', 'by-owner']) {
    const t = await setup();
    const old = await t.register('coach');
    const second = t.client();
    t.ok(await second.post('/api/auth/login', { username: 'coach', password: PASSWORD }));
    if (remove === 'by-site-admin') t.ok(await (await t.siteAdmin()).delete('/api/site/users/coach', { confirm: 'coach' }));
    else t.ok(await old.post('/api/auth/delete', { password: PASSWORD }));
    const fresh = await t.register('coach'); // the same instant, name and session generation
    assert.equal((await fresh.get('/api/auth/me')).body.user.name, 'coach');
    assert.equal((await second.get('/api/auth/me')).body.user, null, remove);
    assert.equal((await second.get('/api/admin/clubs')).status, 401, remove);
  }
});

test('accounts saved before ids existed stay signed in, but their sessions die with them', async () => {
  const t = await setup();
  const c = await t.register('veteran');
  const { uid, ...old } = await t.repo.getUser('veteran');
  await t.repo.putUser(old);
  const session = t.client();
  t.ok(await session.post('/api/auth/login', { username: 'veteran', password: PASSWORD }));
  assert.equal((await session.get('/api/auth/me')).body.user.name, 'veteran');
  assert.equal((await c.get('/api/auth/me')).body.user, null, 'the session made with the id no longer matches');
  await t.repo.deleteUser('veteran');
  await t.register('veteran');
  assert.equal((await session.get('/api/auth/me')).body.user, null);
});

test('the directory marks only the clubs the caller may manage', async () => {
  const { t, victim } = await world();
  const other = await t.clubAdmin('other', 'dolphins');
  const mine = async (c) => (await c.get('/api/admin/directory')).body.clubs.filter((x) => x.managed).map((x) => x.slug);
  assert.deepEqual(await mine(victim), ['sea-lions']);
  assert.deepEqual(await mine(other), ['dolphins']);
  assert.deepEqual((await mine(await t.siteAdmin())).sort(), ['dolphins', 'sea-lions']);
});
