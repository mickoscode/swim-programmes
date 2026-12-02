import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createClub, launch, tid } from './helpers.js';

let t;
before(async () => {
  t = await launch();
  await createClub(t, await t.open('setup'));
});
after(() => t.close());

test('home lists the clubs; header and footer menus; help, about and not found', async () => {
  const page = await t.open('visitor');
  await page.goto(t.url('/'));
  await page.waitForSelector(tid('club-link'));
  assert.equal(await page.locator(tid('club-link')).count(), 1);
  assert.deepEqual(await page.locator('#header nav a').allTextContents(), ['Home', 'Help']);
  assert.deepEqual(await page.locator('#footer a').allTextContents(), ['Home', 'About']);
  assert.ok(await page.locator('.site-logo').evaluate((img) => img.complete && img.naturalWidth > 0));
  await t.fits(page, 'home');
  await page.click(tid('nav-help'));
  await page.waitForSelector(tid('help-admins'));
  await t.fits(page, 'help');
  await page.click(tid('nav-footer-about'));
  await page.waitForSelector(tid('about'));
  await t.fits(page, 'about');
  await page.goto(t.url('/no-such-club/'));
  await page.waitForSelector(tid('message'));
  assert.equal(await page.locator('h1').textContent(), 'Club not found');
});

test('a club page, its menu, and the next swim in club time', async () => {
  const page = await t.open('swimmer');
  await page.goto(t.url('/sea-lions'));
  await page.waitForSelector(tid('club-name'));
  assert.deepEqual(await page.locator('#header nav a').allTextContents(), ['Next', 'Archive', 'Suggest', 'Clubs', 'Help']);
  assert.equal(await page.locator(tid('brand')).textContent(), 'Sea Lions');
  await t.fits(page, 'club');
  await page.click(tid('see-next'));
  await page.waitForSelector(tid('next-heading'));
  assert.equal(await page.locator(tid('next-heading')).textContent(), 'Next swim: 06:00 on Wed 13th Jan');
  assert.ok((await page.locator(tid('programme-details')).textContent()).includes('WU'));
  assert.equal(await page.locator(tid('programme-author')).count(), 0);
  assert.ok(!(await page.content()).includes('Australia/Perth'));
  await t.fits(page, 'next');
  // The label on the left and the underlined time and date on the right, on one line in the same style, even for the
  // widest dates on a small phone.
  for (const [width, when, long] of [[320, '05:30 on Wed 30th Nov', false], [360, '05:30 on Wed 30th Nov', false], [360, '05:30 on Wed 30th Sep 2026', true], [1100, '05:30 on Wed 30th Nov', false]]) {
    await page.setViewportSize({ width, height: 780 });
    const seen = await page.locator(tid('next-heading')).evaluate((h, [text, isLong]) => {
      h.classList.toggle('long', isLong);
      const [label, date] = h.querySelectorAll('span');
      date.textContent = text;
      const box = (e) => e.getBoundingClientRect();
      const style = (e) => { const s = getComputedStyle(e); return [s.fontSize, s.fontWeight, s.color, s.fontFamily].join(); };
      return {
        oneLine: Math.abs(box(label).top - box(date).top) < 1 && box(h).height < parseFloat(getComputedStyle(h).fontSize) * 2,
        apart: box(date).left > box(label).right, left: box(label).left - box(h).left, right: box(h).right - box(date).right,
        overflow: h.scrollWidth - h.clientWidth, same: style(label) === style(date),
        underlined: [label, date].map((e) => getComputedStyle(e).textDecorationLine),
      };
    }, [when, long]);
    assert.deepEqual(seen, { oneLine: true, apart: true, left: 0, right: 0, overflow: 0, same: true, underlined: ['none', 'underline'] }, `${width} ${when}`);
    await t.fits(page, `next-heading-${width}-${long ? 'long' : 'short'}`);
  }
  await page.setViewportSize({ width: 360, height: 780 });
  // During the swim it shows as on now, with the following one underneath.
  t.clock.ms += 2.5 * 3600_000;
  await page.reload();
  await page.waitForSelector(tid('current'));
  assert.equal(await page.locator(tid('next-heading')).textContent(), 'Next swim: 06:00 on Thu 14th Jan');
  t.clock.ms -= 2.5 * 3600_000;
});

test('the archive lists the active set first, opens sets and sorts them', async () => {
  const page = await t.open('reader');
  await page.goto(t.url('/sea-lions/archive/'));
  await page.waitForSelector(tid('set'));
  assert.deepEqual(await page.locator(tid('set-name')).allTextContents(), ['Demo collection', 'Suggestions']);
  assert.equal(await page.locator(tid('set')).first().locator(tid('active-badge')).count(), 1);
  assert.equal(await page.locator(tid('programme')).count(), 0);
  await page.locator(tid('set-summary')).first().click();
  await page.locator(tid('programme')).first().waitFor();
  assert.equal(await page.locator(tid('programme')).count(), 31);
  assert.equal(await page.locator(tid('set-details')).count(), 1);
  await t.fits(page, 'archive');
  await page.locator(tid('set-summary')).first().click();
  assert.equal(await page.locator(tid('programme')).first().isVisible(), false);
  assert.equal(await page.locator(tid('order-modified')).isChecked(), true, 'last modified is the default');
  assert.equal(await page.locator(tid('order-created')).count(), 0, 'no date created');
  await page.click(tid('order-name'));
});

test('a swimmer suggests a programme; hostile text stays text', async () => {
  const page = await t.open('suggester');
  await page.goto(t.url('/sea-lions/suggest/'));
  await page.waitForSelector(tid('suggest-form'));
  await t.fits(page, 'suggest');
  await page.click(tid('suggest-submit'));
  assert.equal(await page.locator(tid('suggest-thanks')).count(), 0, 'the author and programme are required');
  const evil = '<img src=x onerror=alert(1)>';
  await page.fill(tid('suggest-author'), evil);
  await page.fill(tid('suggest-title'), `${evil} ${'unbroken'.repeat(9)}`);
  await page.fill(tid('suggest-details'), `300 WU\n- **bold** and _lean_ and __under__\n* - whinging\n4 * 100\n[x](javascript:alert(1)) ${evil} 🏊`);
  await page.click(tid('suggest-submit'));
  await page.waitForSelector(tid('suggest-thanks'));
  const details = page.locator(tid('programme-details')).first();
  assert.equal(await details.locator('strong').textContent(), 'bold');
  assert.equal(await details.locator('em').textContent(), 'lean');
  assert.equal(await details.locator('u').textContent(), 'under');
  assert.equal(await details.locator('li').count(), 1);
  assert.ok((await details.textContent()).includes('* - whinging'));
  assert.ok((await details.textContent()).includes('4 * 100'));
  assert.equal(await page.locator('main img, main a[href^="javascript"]').count(), 0);
  t.clock.ms += 11_000;
  await page.reload();
  await page.locator(tid('programme')).first().waitFor();
  assert.equal(await page.locator(tid('programme-author')).first().textContent(), `by ${evil}`);
  await t.fits(page, 'suggested');
  t.clean();
});
