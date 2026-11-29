import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createClub, launch, tid } from './helpers.js';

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
