// Copying and linking to collections on the archive page.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createClub, launch, tid } from './helpers.js';

let t;
let sets;
before(async () => {
  t = await launch();
  await createClub(t, await t.open('setup'));
  const club = await t.app.repo.getClubBySlug('sea-lions');
  t.clock.ms += 1000;
  const extra = await t.app.repo.createSet(club.id, { name: 'Winter & friends', details: 'Cold **water**' });
  await t.app.repo.addProgramme(club.id, extra.id, { start: '05:30', end: '06:30', day: 1, month: '*', year: '*', title: 'Brr', author: 'Sam', distance: 2500, details: '400 WU\n- 8 x 50 _easy_ 🥶' });
  sets = Object.fromEntries((await t.app.repo.listSets(club.id)).map((s) => [s.name, s.id]));
});
after(() => t.close());

const clipboard = (page) => page.evaluate(() => navigator.clipboard.readText());
const names = (page) => page.locator(tid('set-name')).allTextContents();
const WINTER = 'Winter & friends\n\nCold **water**\n\n---\n\nBrr\nby Sam\n2,500 m\n\n400 WU\n- 8 x 50 _easy_ 🥶';

test('a link shows its collection first and open, then the active one', async () => {
  const page = await t.open('linked');
  await page.goto(t.url(`/sea-lions/archive/?collection=${sets['Winter & friends']}`));
  await page.locator(tid('programme')).first().waitFor();
  assert.deepEqual(await names(page), ['Winter & friends', 'Demo collection', 'Suggestions']);
  assert.equal(await page.locator(`${tid('set')}[open]`).count(), 1);
  assert.deepEqual(await names(page), ['Winter & friends', 'Demo collection', 'Suggestions']);
  await page.click(tid('order-name'));
  assert.deepEqual(await names(page), ['Winter & friends', 'Demo collection', 'Suggestions'], 'the linked and active collections stay first');
  await page.goto(t.url('/sea-lions/archive/'));
  await page.locator(tid('set')).first().waitFor();
  assert.deepEqual(await names(page), ['Demo collection', 'Winter & friends', 'Suggestions']);
  await page.click(tid('order-name'));
  assert.deepEqual(await names(page), ['Demo collection', 'Suggestions', 'Winter & friends'], 'by name');
  await page.click(tid('order-modified'));
  assert.deepEqual(await names(page), ['Demo collection', 'Winter & friends', 'Suggestions'], 'back to last modified');
  await t.fits(page, 'archive-linked');
});

test('no id, a wrong id or the active id: the usual order', async () => {
  const page = await t.open('plain');
  for (const query of ['', '?collection=nope', '?collection=aaaaaaaaaa', '?collection=%3Cimg%3E']) {
    await page.goto(t.url(`/sea-lions/archive/${query}`));
    await page.locator(tid('set')).first().waitFor();
    assert.deepEqual(await names(page), ['Demo collection', 'Winter & friends', 'Suggestions'], query);
    assert.equal(await page.locator(`${tid('set')}[open]`).count(), 0, query);
  }
  await page.goto(t.url(`/sea-lions/archive/?collection=${sets['Demo collection']}`));
  await page.locator(`${tid('set')}[open]`).waitFor();
  assert.deepEqual(await names(page), ['Demo collection', 'Winter & friends', 'Suggestions']);
  t.clean();
});

test('share copies the link; copy gives plain text, without opening a closed collection', async () => {
  const page = await t.open('copier');
  await page.goto(t.url('/sea-lions/archive/'));
  const winter = page.locator(tid('collection'), { hasText: 'Winter' });
  await winter.locator(tid('share-collection')).click();
  await page.locator(tid('toast'), { hasText: 'Link copied' }).waitFor();
  assert.equal(await clipboard(page), t.url(`/sea-lions/archive/?collection=${sets['Winter & friends']}`));
  await winter.locator(tid('copy-collection')).click();
  await page.locator(tid('toast'), { hasText: 'Collection copied' }).waitFor();
  assert.equal(await clipboard(page), WINTER);
  assert.equal(await page.locator(`${tid('set')}[open]`).count(), 0);
  await winter.locator(tid('set-summary')).click();
  await winter.locator(tid('copy-programme')).click();
  await page.locator(tid('toast'), { hasText: 'Programme copied' }).waitFor();
  assert.equal(await clipboard(page), WINTER.split('\n\n---\n\n')[1]);
  await t.fits(page, 'archive-copy');
  // The buttons clear the heading's text.
  const overlap = await page.evaluate(() => [...document.querySelectorAll('.collection')].some((c) => {
    const left = c.querySelector('.set-tools').getBoundingClientRect().left;
    return [...c.querySelectorAll('summary > *')].some((e) => e.getBoundingClientRect().right > left + 0.5);
  }));
  assert.equal(overlap, false);
  t.clean();
});

test('if the browser refuses to copy, the text is offered by hand', async () => {
  const page = await t.open('refused');
  await page.goto(t.url('/sea-lions/archive/'));
  await page.evaluate(() => { navigator.clipboard.write = navigator.clipboard.writeText = () => Promise.reject(new Error('no')); });
  await page.locator(tid('collection'), { hasText: 'Winter' }).locator(tid('copy-collection')).click();
  await page.waitForSelector(tid('copy-by-hand'));
  assert.equal(await page.inputValue(tid('copy-by-hand')), WINTER);
});
