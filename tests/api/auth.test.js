import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PASSWORD, setup } from './helpers.js';

test('register, sign out and in again; the cookie is locked down', async () => {
  const t = await setup();
  const c = t.client();
  const res = await c.post('/api/auth/register', { username: 'Coach', password: PASSWORD });
  assert.equal(res.body.user.name, 'coach');
  assert.equal(res.body.recoveryCodes.length, 8);
  assert.match(res.cookies[0], /HttpOnly; Secure; SameSite=Strict/);
  assert.ok(!JSON.stringify(res.body).includes('scrypt'));
  await c.post('/api/auth/logout');
  assert.equal((await c.get('/api/auth/me')).body.user, null);
  assert.equal((await c.post('/api/auth/login', { username: 'coach', password: PASSWORD })).status, 200);
  assert.equal((await c.get('/api/auth/me')).body.user.name, 'coach');
});

test('weak passwords, bad and reserved names, and taken names are refused', async () => {
  const t = await setup();
  const attempt = async (username, password) => (await t.client().post('/api/auth/register', { username, password })).body.error;
  assert.equal(await attempt('coach', 'short'), 'invalid-password');
  assert.equal(await attempt('coach', 'password1234'), 'weak-password');
  assert.equal(await attempt('x', PASSWORD), 'invalid-username');
  assert.equal(await attempt('siteadmin', PASSWORD), 'invalid-username');
  await t.register('coach');
  assert.equal(await attempt('coach', PASSWORD), 'username-taken');
});

test('repeated failed sign ins from one address are stopped, without locking the owner out elsewhere', async () => {
  const t = await setup();
  await t.register('coach');
  const attacker = t.client();
  for (let i = 0; i < 8; i++) assert.equal((await attacker.post('/api/auth/login', { username: 'coach', password: 'wrong-wrong-wrong' })).status, 400);
  assert.equal((await attacker.post('/api/auth/login', { username: 'coach', password: PASSWORD })).status, 429);
  assert.equal((await t.client().post('/api/auth/login', { username: 'coach', password: PASSWORD })).status, 200);
});

test('a recovery code works once and ends other sessions', async () => {
  const t = await setup();
  const owner = await t.register('coach');
  const code = owner.recoveryCodes[0];
  const next = 'another-long-pass-9';
  const res = t.ok(await t.client().post('/api/auth/recover', { username: 'coach', code: code.toLowerCase(), next }));
  assert.equal(res.user.recoveryCodesLeft, 7);
  assert.equal(res.user.notices[0].type, 'recovery-used');
  assert.equal((await owner.get('/api/auth/me')).body.user, null);
  assert.equal((await t.client().post('/api/auth/recover', { username: 'coach', code, next })).body.error, 'invalid-recovery');
});

test('sessions expire', async () => {
  const t = await setup();
  const c = await t.register('coach');
  t.clock.ms += 13 * 3600_000;
  assert.equal((await c.get('/api/auth/me')).body.user, null);
});

test('registration can be closed by the site admin', async () => {
  const t = await setup();
  const admin = await t.siteAdmin();
  t.ok(await admin.put('/api/site/settings', { registrationOpen: false }));
  assert.equal((await t.client().post('/api/auth/register', { username: 'coach', password: PASSWORD })).body.error, 'registration-closed');
});

test('deleting your account removes your clubs', async () => {
  const t = await setup();
  const c = await t.clubAdmin();
  assert.equal((await c.post('/api/auth/delete', { password: 'wrong' })).status, 400);
  t.ok(await c.post('/api/auth/delete', { password: PASSWORD }));
  assert.deepEqual((await t.client().get('/api/public/clubs')).body.clubs, []);
  assert.equal((await t.clubAdmin('other', 'sea-lions')).club.slug, 'sea-lions');
});
