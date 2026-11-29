import { test } from 'node:test';
import assert from 'node:assert/strict';
import { programme, setup } from './helpers.js';

async function world() {
  const t = await setup(); // 04:00 on 13 January in Perth
  const c = await t.clubAdmin();
  const next = async () => t.ok(await t.client().get('/api/public/clubs/sea-lions/next')).next;
  const { programme: shown } = await next();
  const url = `/api/clubs/sea-lions/programmes/${shown.id}`;
  return { t, c, next, shown, url };
}

test('thumbs and comments show with the next swim, newest first, in club dates', async () => {
  const { t, next, url } = await world();
  assert.deepEqual((await next()).reviews, { up: 0, down: 0, comments: [] });
  t.ok(await t.client().post(`${url}/vote`, { vote: 'up' }));
  t.ok(await t.client().post(`${url}/vote`, { vote: 'up' }));
  t.ok(await t.client().post(`${url}/vote`, { vote: 'down' }));
  t.ok(await t.client().post(`${url}/comments`, { name: 'Ariel', comment: 'Loved it' }));
  t.clock.ms += 1000;
  const res = t.ok(await t.client().post(`${url}/comments`, { name: 'Flounder', comment: 'Too long\n\n\n\nreally' }));
  assert.deepEqual(res.reviews, { up: 2, down: 1, comments: [
    { name: 'Flounder', comment: 'Too long\n\nreally', date: '2027-01-13' }, { name: 'Ariel', comment: 'Loved it', date: '2027-01-13' },
  ] });
  assert.deepEqual((await next()).reviews, res.reviews);
});

test('bad, rude and linked reviews are refused; robots are ignored', async () => {
  const { t, next, url } = await world();
  const say = async (body) => (await t.client().post(`${url}/comments`, body)).body.error;
  assert.equal(await say({ comment: 'x' }), 'invalid-review-name');
  assert.equal(await say({ name: 'a', comment: ' ' }), 'invalid-comment');
  assert.equal(await say({ name: 'a', comment: 'x'.repeat(501) }), 'invalid-comment');
  assert.equal(await say({ name: 'a', comment: 'what a sh1t swim' }), 'rude-words');
  assert.equal(await say({ name: 'wanker', comment: 'nice' }), 'rude-words');
  assert.equal(await say({ name: 'a', comment: 'see www.spam.example' }), 'no-links');
  assert.equal((await t.client().post(`${url}/vote`, { vote: 'sideways' })).status, 400);
  t.ok(await t.client().post(`${url}/comments`, { name: 'bot', comment: 'spam', website: 'x' }));
  assert.deepEqual((await next()).reviews.comments, []);
});

test('only programmes of the active collection of a visible club can be reviewed', async () => {
  const { t, c, url } = await world();
  const { programme: draft } = t.ok(await c.post(`${c.base}/sets/-/programmes`, programme()));
  const vote = (path) => t.client().post(`${path}/vote`, { vote: 'up' });
  assert.equal((await vote(`/api/clubs/sea-lions/programmes/${draft.id}`)).body.error, 'no-programme');
  assert.equal((await vote('/api/clubs/sea-lions/programmes/nope')).body.error, 'no-programme');
  assert.equal((await vote(url.replace('sea-lions', 'nobody'))).body.error, 'no-club');
});

test('limits: per address, and only the newest comments are kept', async () => {
  const { t, url } = await world();
  const one = t.client();
  for (let i = 0; i < 15; i++) t.ok(await one.post(`${url}/vote`, { vote: 'up' }));
  assert.equal((await one.post(`${url}/vote`, { vote: 'up' })).status, 429);
  for (let i = 0; i < 52; i++) {
    t.clock.ms += 3 * 3600_000;
    t.ok(await t.client().post(`${url}/comments`, { name: 'n', comment: `number ${i}` }));
  }
  t.clock.ms += 1000;
  const reviews = t.ok(await t.client().post(`${url}/comments`, { name: 'n', comment: 'last' })).reviews;
  assert.equal(reviews.comments.length, 50);
  assert.deepEqual([reviews.comments[0].comment, reviews.comments.at(-1).comment], ['last', 'number 3']);
});

test('reviews follow a moved programme and go when it is deleted; a clone starts with none', async () => {
  const { t, c, shown, url } = await world();
  t.ok(await t.client().post(`${url}/vote`, { vote: 'up' }));
  const view = t.ok(await c.get(c.base));
  const active = view.group.activeSetId;
  t.ok(await c.post(`${c.base}/clone-programme`, { fromClubId: c.club.id, fromSetId: active, programmeId: shown.id, toSetId: active }));
  const copy = t.ok(await c.get(`${c.base}/sets/${active}`)).programmes.find((p) => p.title === shown.title && p.id !== shown.id);
  assert.equal((await t.repo.getReviews(c.club.id, copy.id)).up, 0);
  t.ok(await c.put(`${c.base}/sets/${active}/programmes/${shown.id}`, { ...shown, setId: '-' }));
  assert.equal((await t.repo.getReviews(c.club.id, shown.id)).up, 1);
  t.ok(await c.delete(`${c.base}/sets/-/programmes/${shown.id}`));
  assert.equal((await t.repo.getReviews(c.club.id, shown.id)).up, 0);
});

test('only the club admin and the site admin can delete a written review', async () => {
  const { t, c, shown, url, next } = await world();
  t.ok(await t.client().post(`${url}/comments`, { name: 'a', comment: 'keep' }));
  t.clock.ms += 1000;
  t.ok(await t.client().post(`${url}/comments`, { name: 'b', comment: 'remove' }));
  assert.ok((await next()).reviews.comments.every((x) => !('id' in x)), 'the public never sees ids');
  const path = `${c.base}/reviews/${shown.id}`;
  const [target] = t.ok(await c.get(path)).reviews.comments;
  const intruder = await t.clubAdmin('other', 'dolphins');
  assert.equal((await t.client().delete(`${path}/${target.id}`)).status, 401);
  assert.equal((await intruder.delete(`${path}/${target.id}`)).body.error, 'no-club');
  assert.equal((await intruder.delete(`${intruder.base}/reviews/${shown.id}/${target.id}`)).status, 200, 'harmless through your own club');
  assert.equal((await next()).reviews.comments.length, 2);
  for (const bad of ['up', 'x', `${target.id}x`]) assert.equal((await c.delete(`${path}/${bad}`)).status, 400, bad);
  assert.deepEqual(t.ok(await c.delete(`${path}/${target.id}`)).reviews.comments.map((x) => x.comment), ['keep']);
  const admin = await t.siteAdmin();
  const [last] = t.ok(await admin.get(path)).reviews.comments;
  t.ok(await admin.delete(`${path}/${last.id}`));
  assert.deepEqual((await next()).reviews.comments, []);
});
