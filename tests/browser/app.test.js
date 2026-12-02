// The installable app: what Chromium makes of the manifest, the icons drawn in the browser, and the swimmer's view.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { makePng } from '../png.js';
import { createClub, launch, tid } from './helpers.js';

let t;
let coach;
before(async () => {
  t = await launch();
  coach = await t.open('coach');
  await createClub(t, coach);
});
after(() => t.close());

const clubNow = () => t.app.repo.getClubBySlug('sea-lions');
const file = (testId, buffer) => coach.setInputFiles(tid(testId), { name: 'picture.png', mimeType: 'image/png', buffer });
const flash = (text) => coach.waitForSelector(`${tid('flash')}:has-text("${text}")`);
// The colour of a few points of a stored icon.
const pixels = (path, points) => coach.evaluate(async ([src, at]) => {
  const bitmap = await createImageBitmap(await (await fetch(src)).blob());
  const canvas = Object.assign(document.createElement('canvas'), { width: bitmap.width, height: bitmap.height });
  const g = canvas.getContext('2d');
  g.drawImage(bitmap, 0, 0);
  return { width: bitmap.width, height: bitmap.height, colours: at.map(([x, y]) => [...g.getImageData(x, y, 1, 1).data].slice(0, 3).join()) };
}, [path, points]);

test('uploading a logo makes the app icons, with the picture inside the middle circle', async () => {
  await coach.click(tid('tab-club'));
  await coach.waitForSelector(tid('club-form'));
  await file('logo-file', makePng(900, 600, [200, 0, 0]));
  await flash('Logo saved');
  await coach.waitForSelector(tid('icon-current'));
  const { icon } = await clubNow();
  assert.equal(icon.custom, false);
  assert.equal((await pixels(icon.small, [])).width, 192);
  // A 3:2 block reaching the circle of radius 204.8 spans about 341 by 227 of the 512.
  const large = await pixels(icon.large, [[256, 256], [96, 256], [70, 256], [256, 150], [256, 130], [0, 0]]);
  assert.deepEqual([large.width, large.height], [512, 512]);
  assert.deepEqual(large.colours, ['200,0,0', '200,0,0', '255,255,255', '200,0,0', '255,255,255', '255,255,255']);
  await t.fits(coach, 'admin-app-icon');
});

test('a chosen app icon replaces it, survives a new logo and can be undone', async () => {
  await file('icon-file', makePng(300, 300, [0, 0, 200]));
  await flash('App icon saved');
  await coach.waitForSelector(tid('icon-remove'));
  const chosen = (await clubNow()).icon;
  assert.equal(chosen.custom, true);
  await file('logo-file', makePng(500, 500, [0, 120, 0]));
  await flash('Logo saved');
  assert.deepEqual((await clubNow()).icon, chosen);
  await coach.click(tid('icon-remove'));
  await flash('App icon changed');
  await coach.waitForSelector(tid('icon-remove'), { state: 'detached' });
  const { icon } = await clubNow();
  assert.equal(icon.custom, false);
  assert.deepEqual((await pixels(icon.large, [[256, 256]])).colours, ['0,120,0']);
});

test('an existing logo without an icon gets one from the button', async () => {
  const club = await clubNow();
  await t.app.repo.putClub({ ...club, icon: null });
  await coach.reload();
  await coach.click(tid('tab-club'));
  await coach.click(tid('icon-from-logo'));
  await flash('App icon saved');
  assert.equal((await clubNow()).icon.custom, false);
});

test('Chromium accepts a club page as installable', async () => {
  t.clock.ms += 11_000;
  const page = await t.open('installer');
  await page.goto(t.url('/sea-lions/next/'));
  await page.waitForSelector('link[rel="manifest"]', { state: 'attached' });
  const session = await page.context().newCDPSession(page);
  const manifest = await session.send('Page.getAppManifest');
  assert.deepEqual(manifest.errors, []);
  assert.equal(new URL(manifest.url).pathname, '/api/public/clubs/sea-lions/manifest');
  assert.equal(JSON.parse(manifest.data).start_url, '/sea-lions/next/');
  const { installabilityErrors } = await session.send('Page.getInstallabilityErrors');
  // A test browser window is private, which on its own prevents installing.
  assert.deepEqual(installabilityErrors.map((e) => e.errorId).filter((id) => id !== 'in-incognito'), []);
});

test('the installed app is a swimmer\'s view; the website is unchanged', async () => {
  await coach.goto(t.url('/sea-lions/next/'));
  await coach.waitForSelector(tid('review-open'));
  for (const id of ['nav-suggest', 'nav-clubs', 'nav-help', 'admin', 'logout', 'nav-footer-about']) assert.equal(await coach.locator(tid(id)).count(), 1, id);
  // The same signed-in browser, now as the app.
  await coach.addInitScript(() => {
    const real = window.matchMedia.bind(window);
    window.matchMedia = (query) => (query === '(display-mode: standalone)' ? { matches: true } : real(query));
  });
  for (const [path, ready] of [['next/', 'vote-up'], ['archive/', 'set'], ['suggest/', 'suggest-form'], ['', 'see-next']]) {
    await coach.goto(t.url(`/sea-lions/${path}`));
    await coach.locator(tid(ready)).first().waitFor();
    assert.deepEqual(await coach.locator('#header nav a').allTextContents(), ['Next', 'Archive', 'Suggest']);
    for (const id of ['signin', 'admin', 'logout', 'comment-delete']) assert.equal(await coach.locator(tid(id)).count(), 0, `${path} ${id}`);
    assert.equal(await coach.locator('#footer').isVisible(), false);
    if (path === 'next/') assert.equal(await coach.locator(tid('review-open')).count(), 1, 'the review form stays');
    await t.fits(coach, `app-${path.replace('/', '') || 'club'}`);
  }
  t.clean();
});
