import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createClub, launch, PASSWORD, tid } from './helpers.js';

let t;
before(async () => {
  t = await launch();
  await createClub(t, await t.open('setup'));
});
after(() => t.close());

test('thumbs and a written review on the next swim page, and nowhere else', async () => {
  const page = await t.open('swimmer');
  await page.goto(t.url('/sea-lions/next/'));
  await page.waitForSelector(tid('reviews'));
  assert.equal(await page.locator(tid('comments')).count(), 0);
  assert.equal(await page.locator(tid('count-up')).count(), 0);
  await page.click(tid('vote-up'));
  await page.locator(tid('count-up'), { hasText: '1' }).waitFor();
  assert.equal(await page.isDisabled(tid('vote-down')), true);
  await page.click(tid('review-open'));
  await page.fill(tid('review-name'), 'Ariel');
  await page.fill(tid('review-comment'), 'what a sh1t swim');
  await page.click(tid('review-submit'));
  await page.locator(tid('review-error'), { hasText: 'friendly' }).waitFor();
  const evil = `<img src=x onerror=alert(1)> ${'unbroken'.repeat(12)}`;
  await page.fill(tid('review-comment'), evil);
  await page.click(tid('review-submit'));
  await page.waitForSelector(tid('review-thanks'));
  assert.equal(await page.locator(tid('comment-text')).textContent(), evil);
  assert.equal(await page.locator(tid('comment-name')).textContent(), 'Ariel');
  assert.equal(await page.locator('main img').count(), 0);
  await t.fits(page, 'reviews');
  // The vote is remembered, and the reviews are there for the next visitor.
  t.clock.ms += 11_000;
  await page.reload();
  await page.waitForSelector(tid('comment'));
  assert.equal(await page.getAttribute(tid('vote-up'), 'aria-pressed'), 'true');
  assert.equal(await page.isDisabled(tid('vote-up')), true);
  const other = await t.open('other');
  await other.goto(t.url('/sea-lions/next/'));
  await other.waitForSelector(tid('comment'));
  assert.equal(await other.isDisabled(tid('vote-up')), false);
  for (const path of ['/sea-lions/', '/sea-lions/archive/', '/sea-lions/suggest/']) {
    await other.goto(t.url(path));
    await other.waitForLoadState('networkidle');
    assert.equal(await other.locator(tid('reviews')).count(), 0, path);
  }
  t.clean();
});

test('a half written review is not lost when the page is looked at again', async () => {
  const page = await t.open('writer');
  await page.goto(t.url('/sea-lions/next/'));
  await page.click(tid('review-open'));
  await page.fill(tid('review-comment'), 'still typing');
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForLoadState('networkidle');
  assert.equal(await page.inputValue(tid('review-comment')), 'still typing');
});

test('the signed in club admin can delete a review there; others see no button', async () => {
  const visitor = await t.open('visitor');
  await visitor.goto(t.url('/sea-lions/next/'));
  await visitor.waitForSelector(tid('comment'));
  const outsider = await t.open('outsider');
  await createClub(t, outsider, { user: 'other', name: 'Dolphins', slug: 'dolphins' });
  await outsider.goto(t.url('/sea-lions/next/'));
  await outsider.waitForSelector(tid('comment'));
  await outsider.waitForLoadState('networkidle');
  for (const page of [visitor, outsider]) assert.equal(await page.locator(tid('comment-delete')).count(), 0);

  const admin = await t.open('club-admin');
  admin.on('dialog', (d) => d.accept());
  await admin.goto(t.url('/admin/'));
  await admin.fill(tid('field-username'), 'coach');
  await admin.fill(tid('field-password'), PASSWORD);
  await admin.click(tid('signin-form-submit'));
  await admin.waitForSelector(tid('my-clubs'));
  await admin.goto(t.url('/sea-lions/next/'));
  await admin.waitForSelector(tid('comment-delete'));
  await t.fits(admin, 'reviews-admin');
  await admin.click(tid('comment-delete'));
  await admin.locator(tid('comment')).waitFor({ state: 'detached' });
  t.clock.ms += 11_000;
  await visitor.reload();
  await visitor.waitForSelector(tid('reviews'));
  assert.equal(await visitor.locator(tid('comment')).count(), 0);
  t.clean();
});
