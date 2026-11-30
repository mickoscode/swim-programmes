import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createClub, launch, PASSWORD, tid } from './helpers.js';
import { makePng } from '../png.js';

let t;
let coach;
let answer = ''; // what the next prompt() is given
before(async () => {
  t = await launch();
  coach = await t.open('coach');
  coach.on('dialog', (d) => d.accept(d.type() === 'prompt' ? answer : undefined));
});
after(() => t.close());

const flash = (page, text) => page.locator(tid('flash'), { hasText: text }).waitFor();

test('register, create a club, and see the starting sets', async () => {
  await createClub(t, coach);
  assert.equal(await coach.locator(tid('admin-set')).count(), 2);
  await t.fits(coach, 'admin-sets');
  // The four tabs stay on one line on a small phone.
  const tops = await coach.locator('.tabs a').evaluateAll((tabs) => tabs.map((a) => a.getBoundingClientRect().top));
  assert.equal(new Set(tops).size, 1);
});

test('build a set and a programme, then make the set active', async () => {
  await coach.fill(`${tid('new-set-form')} ${tid('field-name')}`, 'Summer set');
  await coach.click(tid('new-set-form-submit'));
  await coach.click(tid('new-programme'));
  await coach.waitForSelector(tid('programme-form'));
  await coach.selectOption(tid('field-day'), '13');
  await coach.fill(tid('field-start'), '05:30');
  await coach.fill(tid('field-end'), '06:30');
  await coach.fill(tid('field-title'), 'Dawn patrol');
  await coach.fill(tid('field-details'), '- 10 x 100 **hard**');
  assert.equal(await coach.locator(`${tid('preview-details')} strong`).textContent(), 'hard');
  await coach.fill(tid('field-author'), 'Sam');
  await coach.fill(tid('field-distance'), '2500');
  await t.fits(coach, 'admin-programme');
  await coach.click(tid('programme-form-submit'));
  await flash(coach, 'Programme saved');
  await coach.click(tid('activate'));
  await flash(coach, 'active collection');
  await t.fits(coach, 'admin-set');
  // Edit it.
  await coach.click(tid('edit-programme'));
  await coach.waitForSelector(tid('programme-form'));
  assert.equal(await coach.inputValue(tid('field-distance')), '2500');
  await coach.fill(tid('field-title'), 'Dawn patrol II');
  await coach.click(tid('programme-form-submit'));
  await flash(coach, 'Programme saved');
  const swimmer = await t.open('swimmer');
  await swimmer.goto(t.url('/sea-lions/next/'));
  await swimmer.waitForSelector(tid('next-heading'));
  assert.equal(await swimmer.locator(tid('next-heading')).textContent(), 'Next swim: 05:30 on Wed 13th Jan');
  assert.equal(await swimmer.locator(tid('programme-title')).textContent(), 'Dawn patrol II');
  assert.equal(await swimmer.locator(tid('programme-author')).textContent(), 'by Sam');
});

test('swim days limit the day of month schedule', async () => {
  await coach.click(tid('tab-schedule'));
  await coach.waitForSelector(tid('swim-days'));
  // Wednesday 13 January is the clock's day: without Wednesdays the next swim is later.
  const was = await coach.locator(tid('next-preview')).textContent();
  await coach.click(tid('weekday-3'));
  await flash(coach, 'Swim days saved');
  await coach.waitForSelector(`${tid('swim-days')}:not([disabled])`);
  assert.equal(await coach.isChecked(tid('weekday-3')), false);
  assert.notEqual(await coach.locator(tid('next-preview')).textContent(), was);
  await t.fits(coach, 'admin-swim-days');
  await coach.click(tid('weekday-3'));
  await coach.locator(`${tid('weekday-3')}:checked`).waitFor();
});

test('random schedule with the random button', async () => {
  await coach.click(tid('tab-schedule'));
  await coach.waitForSelector(tid('mode-random'));
  const demo = await coach.locator(`${tid('field-active')} option`, { hasText: 'Demo collection' }).getAttribute('value');
  await coach.selectOption(tid('field-active'), demo);
  await flash(coach, 'Active collection changed');
  await coach.click(tid('mode-random'));
  await flash(coach, 'Schedule saved');
  const was = await coach.locator(tid('next-preview')).textContent();
  await coach.click(tid('reroll'));
  await flash(coach, 'another programme');
  assert.notEqual(await coach.locator(tid('next-preview')).textContent(), was);
  await t.fits(coach, 'admin-schedule');
});

test('club details and logo show on the public page', async () => {
  await coach.click(tid('tab-club'));
  await coach.waitForSelector(tid('club-form'));
  await coach.fill(tid('field-tagline'), 'We swim at dawn');
  await coach.fill(tid('field-description'), '**Welcome!** [Our pool](https://example.com/pool)');
  await coach.click(tid('club-form-submit'));
  await flash(coach, 'Club saved');
  await coach.setInputFiles(tid('logo-file'), { name: 'logo.png', mimeType: 'image/png', buffer: makePng(900, 600) });
  await flash(coach, 'Logo saved');
  await t.fits(coach, 'admin-club');
  t.clock.ms += 11_000;
  const visitor = await t.open('visitor');
  await visitor.goto(t.url('/sea-lions/'));
  await visitor.waitForSelector(tid('club-logo'));
  assert.equal(await visitor.locator(tid('club-tagline')).textContent(), 'We swim at dawn');
  assert.equal(await visitor.locator(`${tid('club-description')} a`).getAttribute('href'), 'https://example.com/pool');
  await visitor.waitForFunction(() => document.querySelector('[data-testid="club-logo"]').naturalWidth === 512);
  await t.fits(visitor, 'club-with-logo');
  // One row, on a phone and on a wide screen: logo left, name over tagline to its right, the pair centred.
  for (const width of [360, 1100]) {
    await visitor.setViewportSize({ width, height: 780 });
    const [logo, name, tagline, page] = await visitor.evaluate(() => ['club-logo', 'club-name', 'club-tagline']
      .map((id) => document.querySelector(`[data-testid="${id}"]`).getBoundingClientRect().toJSON())
      .concat({ width: document.documentElement.clientWidth }));
    const right = Math.max(name.right, tagline.right);
    assert.ok(logo.right < name.left && logo.right < tagline.left, `${width}: text is right of the logo`);
    assert.ok(tagline.top >= name.bottom, `${width}: tagline under the name`);
    assert.ok(Math.abs((logo.top + logo.bottom) / 2 - (name.top + tagline.bottom) / 2) <= 2, `${width}: level with each other`);
    assert.ok(Math.abs(logo.left - (page.width - right)) <= 2, `${width}: centred`);
    if (process.env.SHOTS_DIR) await visitor.screenshot({ path: `${process.env.SHOTS_DIR}/club-head-${width}.png` });
  }
});

test('export downloads everything as one file', async () => {
  await coach.click(tid('tab-club'));
  const [file] = await Promise.all([coach.waitForEvent('download'), coach.click(tid('export'))]);
  assert.equal(file.suggestedFilename(), 'sea-lions-programmes-2027-01-13.json');
  const data = JSON.parse(readFileSync(await file.path(), 'utf8'));
  const club = await t.app.repo.getClubBySlug('sea-lions');
  const stored = await t.app.repo.listAllProgrammes(club.id);
  assert.equal(data.format, 'swim-programmes/club');
  assert.deepEqual([data.club.address, data.schedule.mode], ['sea-lions', 'random']);
  assert.deepEqual(data.collections.map((c) => c.name).sort(), ['Demo collection', 'Suggestions', 'Summer set']);
  assert.equal(data.collections.filter((c) => c.active).length, 1);
  const exported = [...data.collections.flatMap((c) => c.programmes), ...data.drafts];
  assert.deepEqual(exported.map((p) => p.id).sort(), stored.map((p) => p.id).sort());
  const dawn = exported.find((p) => p.title === 'Dawn patrol II');
  assert.deepEqual([dawn.day, dawn.start, dawn.author, dawn.distance, dawn.details], [13, '05:30', 'Sam', 2500, '- 10 x 100 **hard**']);
  assert.doesNotMatch(JSON.stringify(data), /owner|coach|passwordHash/);
  await coach.locator(tid('exported'), { hasText: `${stored.length} programmes` }).waitFor();
  await t.fits(coach, 'admin-export');
});

test('a second club searches for and clones a programme and a set', async () => {
  const other = await t.open('other');
  await createClub(t, other, { user: 'other', name: 'Dolphins', slug: 'dolphins' });
  await other.click(tid('tab-clone'));
  await other.waitForSelector(tid('search-form'));
  await other.fill(tid('field-q'), 'dawn patrol');
  await other.click(tid('search-submit'));
  await other.waitForSelector(tid('source-programme'));
  await t.fits(other, 'admin-clone');
  await other.click(tid('take-programme'));
  await other.waitForSelector(tid('cloned'));
  await other.selectOption(tid('field-source'), { label: 'Sea Lions' });
  const summer = other.locator(tid('source-set'), { hasText: 'Summer set' });
  await summer.locator(tid('show-programmes')).click();
  await other.locator(tid('source-programme'), { hasText: 'Dawn patrol II' }).waitFor();
  // Browsing again brings the list of sets back.
  await other.selectOption(tid('field-source'), { label: 'Dolphins (this club)' });
  await other.selectOption(tid('field-source'), { label: 'Sea Lions' });
  await summer.locator(tid('take-set')).click();
  await other.locator(tid('cloned'), { hasText: 'Summer set' }).waitFor();
  await other.click(tid('tab-sets'));
  await other.locator(tid('admin-set'), { hasText: 'Summer set' }).waitFor();
});

test('the site admin manages settings, the demo set, clubs and accounts', async () => {
  const admin = await t.open('siteadmin');
  admin.on('dialog', (d) => d.accept(d.type() === 'prompt' ? 'dolphins' : undefined));
  await admin.goto(t.url('/admin/'));
  await admin.fill(tid('field-username'), 'siteadmin');
  await admin.fill(tid('field-password'), 'dev-password-123');
  await admin.click(tid('signin-form-submit'));
  await admin.click(tid('nav-site'));
  await admin.locator(tid('site-club')).first().waitFor();
  assert.equal(await admin.locator(tid('site-club')).count(), 2);
  await t.fits(admin, 'site-admin');
  await admin.click(`${tid('about-section')} summary`);
  await admin.fill(tid('field-about'), 'Our **story**');
  await admin.click(tid('about-form-submit'));
  await flash(admin, 'About page saved');
  await admin.locator(tid('site-club'), { hasText: 'Dolphins' }).locator(tid('site-delete-club')).click();
  await flash(admin, 'Club deleted');
  assert.equal(await admin.locator(tid('site-club')).count(), 1);
  await admin.locator(tid('site-user'), { hasText: 'other' }).locator(tid('site-reset')).click();
  await admin.waitForSelector(tid('temporary-password'));
  await admin.click(tid('edit-demo'));
  await admin.locator(tid('admin-set')).first().waitFor();
  assert.equal(await admin.locator(tid('tab-club')).count(), 0);
  await t.fits(admin, 'demo-set');
  t.clock.ms += 11_000;
  await admin.goto(t.url('/about/'));
  await admin.locator(`${tid('about')} strong`, { hasText: 'story' }).waitFor();
});

test('sign out and back in; deleting the club', async () => {
  await coach.goto(t.url('/admin/'));
  await coach.click(tid('logout'));
  await coach.waitForSelector(tid('signin-form'));
  await t.fits(coach, 'signin');
  await coach.fill(tid('field-username'), 'coach');
  await coach.fill(tid('field-password'), 'not-the-password');
  await coach.click(tid('signin-form-submit'));
  await coach.waitForSelector(tid('error'));
  await coach.fill(tid('field-password'), PASSWORD);
  await coach.click(tid('signin-form-submit'));
  await coach.waitForSelector(tid('my-clubs'));
  await t.fits(coach, 'my-clubs');
  await coach.click(tid('manage-club'));
  await coach.click(tid('tab-club'));
  await coach.click('summary:has-text("Delete this club")');
  answer = 'sea-lions';
  await coach.click(tid('delete-club'));
  await coach.waitForSelector(tid('create-club-form'));
  t.clean();
});
