// Stepping to earlier and later swims on the next swim page.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createClub, launch, tid } from './helpers.js';

let t;
before(async () => {
  t = await launch();
  await createClub(t, await t.open('setup'));
});
after(() => t.close());

test('« and » step through the swims, with a way back', async () => {
  const page = await t.open('stepper');
  const heading = (id, text) => page.locator(tid(`${id}-heading`), { hasText: text }).waitFor();
  await page.goto(t.url('/sea-lions/next/'));
  await heading('next', 'Wed 13th Jan');
  assert.equal(await page.locator(tid('back-to-next')).count(), 0);
  await t.fits(page, 'arrows-next');
  await page.click(tid('earlier'));
  await heading('swim', 'Past swim: 06:00 on Tue 12th Jan');
  assert.equal(await page.locator(tid('reviews')).count(), 1);
  await t.fits(page, 'arrows-past');
  await page.click(tid('earlier'));
  await heading('swim', 'Mon 11th Jan');
  await page.click(tid('later'));
  await heading('swim', 'Tue 12th Jan');
  await page.click(tid('later'));
  await heading('swim', 'Next swim: 06:00 on Wed 13th Jan');
  assert.equal(await page.locator(tid('back-to-next')).count(), 0);
  await page.click(tid('later'));
  await heading('swim', 'Later swim: 06:00 on Thu 14th Jan');
  await page.click(tid('back-to-next'));
  await heading('next', 'Wed 13th Jan');
  // An old link leads to the next swim.
  await page.goto(t.url('/sea-lions/next/?on=2027-01-13&swim=aaaaaaaaaaaa'));
  await heading('next', 'Wed 13th Jan');
  assert.equal(new URL(page.url()).search, '');
  t.clean();
});

test('a random schedule has no arrows', async () => {
  const club = await t.app.repo.getClubBySlug('sea-lions');
  const group = await t.app.repo.getGroup(club.id);
  await t.app.repo.putGroup(club.id, { ...group, schedule: { mode: 'random' } });
  const page = await t.open('random');
  await page.goto(t.url('/sea-lions/next/'));
  await page.waitForSelector(tid('next-heading'));
  assert.equal(await page.locator(tid('swim-steps')).count(), 0);
  t.clean();
});
