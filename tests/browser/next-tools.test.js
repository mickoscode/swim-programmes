// Copy and share buttons on the next swim page.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createClub, launch, tid } from './helpers.js';

let t;
let club;
before(async () => {
  t = await launch();
  await createClub(t, await t.open('setup'));
  club = await t.app.repo.getClubBySlug('sea-lions');
});
after(() => t.close());

const clipboard = (page) => page.evaluate(() => navigator.clipboard.readText());

test('copy and share beside the title; the programme keeps the full width', async () => {
  for (const width of [320, 360, 1100]) {
    const page = await t.open(`tools-${width}`, width);
    await page.goto(t.url('/sea-lions/next/'));
    await page.waitForSelector(tid('share-programme'));
    const seen = await page.locator(tid('programme')).evaluate((card) => {
      const box = (id) => card.querySelector(`[data-testid="${id}"]`).getBoundingClientRect();
      const style = getComputedStyle(card);
      const inner = card.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      const [title, copy, share, details] = ['programme-title', 'copy-programme', 'share-programme', 'programme-details'].map(box);
      return { full: Math.abs(details.width - inner) < 1, beside: title.right <= copy.left && copy.right <= share.left, above: details.top >= share.bottom };
    });
    assert.deepEqual(seen, { full: true, beside: true, above: true }, String(width));
    await t.fits(page, `next-tools-${width}`);
  }
});

test('copy gives the programme as text; the link opens that swim, even after it has passed', async () => {
  const page = await t.open('sharer');
  await page.goto(t.url('/sea-lions/next/'));
  await page.click(tid('copy-programme'));
  await page.locator(tid('toast'), { hasText: 'Programme copied' }).waitFor();
  const title = await page.locator(tid('programme-title')).textContent();
  const text = await clipboard(page);
  assert.ok(text.startsWith(`${title}\n1,500 m\n\n**`), text);
  await page.click(tid('share-programme'));
  await page.locator(tid('toast'), { hasText: 'Link copied' }).waitFor();
  const link = await clipboard(page);
  assert.match(link, /\/sea-lions\/next\/\?on=2027-01-13&swim=[a-z0-9]{12}$/);
  t.clock.ms += 3 * 86_400_000;
  const friend = await t.open('friend');
  await friend.goto(link);
  await friend.locator(tid('swim-heading'), { hasText: 'Past swim: 06:00 on Wed 13th Jan' }).waitFor();
  assert.equal(await friend.locator(tid('programme-title')).textContent(), title);
  assert.equal(await friend.locator(tid('share-programme')).count(), 1);
  t.clock.ms -= 3 * 86_400_000;
  t.clean();
});

test('on a random schedule the shared link leads to the next swim', async () => {
  const group = await t.app.repo.getGroup(club.id);
  await t.app.repo.putGroup(club.id, { ...group, schedule: { mode: 'random' } });
  t.clock.ms += 11_000;
  const page = await t.open('random');
  await page.goto(t.url('/sea-lions/next/'));
  await page.click(tid('share-programme'));
  await page.locator(tid('toast')).waitFor();
  await page.goto(await clipboard(page));
  await page.waitForSelector(tid('next-heading'));
  assert.equal(new URL(page.url()).search, '');
  t.clean();
});
