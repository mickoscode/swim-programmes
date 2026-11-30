// The Sign in / Sign out button at the top right of every page.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createClub, launch, PASSWORD, tid } from './helpers.js';

let t;
before(async () => {
  t = await launch();
  await createClub(t, await t.open('setup'));
});
after(() => t.close());

const PUBLIC = ['/', '/help/', '/about/', '/sea-lions/', '/sea-lions/next/', '/sea-lions/archive/', '/sea-lions/suggest/', '/no-such-club/', '/admin/'];

// The button is on screen, nothing in the header is wholly above it, and nothing beside it is further right.
async function topRight(page, id, path) {
  const button = page.locator(`#header ${tid(id)}`);
  await button.waitFor();
  const { box, others, width } = await page.evaluate((testId) => {
    const rect = (e) => e.getBoundingClientRect().toJSON();
    const own = document.querySelector(`#header [data-testid="${testId}"]`);
    return { box: rect(own), others: [...document.querySelectorAll('#header a, #header button')].filter((e) => e !== own).map(rect), width: document.documentElement.clientWidth };
  }, id);
  assert.ok(box.right <= width && box.right > width / 2, `${path}: on the right`);
  for (const o of others) {
    assert.ok(o.bottom > box.top, `${path}: on the top row`);
    assert.ok(o.right <= box.left + 0.5 || o.top >= box.bottom - 0.5, `${path}: nothing beside it to the right`);
  }
}

for (const width of [360, 1100]) {
  test(`every page offers Sign in, then Sign out, top right (${width} px)`, async () => {
    const page = await t.open(`account-${width}`, width);
    const asked = [];
    page.on('request', (r) => { if (r.url().endsWith('/api/auth/me')) asked.push(r.url()); });
    for (const path of PUBLIC.slice(0, -1)) {
      await page.goto(t.url(path));
      await topRight(page, 'signin', path);
    }
    assert.equal(asked.length, 0, 'visitors who never signed in cost no session requests');

    await page.click(tid('signin'));
    await page.fill(tid('field-username'), 'coach');
    await page.fill(tid('field-password'), PASSWORD);
    await page.click(tid('signin-form-submit'));
    await page.waitForSelector(tid('my-clubs'));
    for (const path of PUBLIC) {
      await page.goto(t.url(path));
      await topRight(page, 'logout', path);
      await t.fits(page, `signed-in-${width}-${path.replaceAll('/', '_')}`);
    }

    // Signing out on a public page stays there.
    await page.goto(t.url('/sea-lions/next/'));
    await page.click(tid('logout'));
    await page.locator(tid('signin')).waitFor();
    assert.equal(new URL(page.url()).pathname, '/sea-lions/next/');
    await page.goto(t.url('/admin/'));
    await page.waitForSelector(tid('signin-form'));
    t.clean();
  });
}

test('a session that has ended goes back to Sign in', async () => {
  const page = await t.open('expired');
  await page.goto(t.url('/admin/'));
  await page.fill(tid('field-username'), 'coach');
  await page.fill(tid('field-password'), PASSWORD);
  await page.click(tid('signin-form-submit'));
  await page.waitForSelector(tid('my-clubs'));
  t.clock.ms += 13 * 3600_000;
  await page.goto(t.url('/help/'));
  await page.locator(tid('signin')).waitFor();
});

test('Admin goes straight to your own club, otherwise to the admin pages; swimmers never see it', async () => {
  const swimmer = await t.open('swimmer');
  await swimmer.goto(t.url('/sea-lions/'));
  await swimmer.locator(tid('signin')).waitFor();
  assert.equal(await swimmer.locator(tid('admin')).count(), 0);
  const rival = await t.open('rival');
  await createClub(t, rival, { user: 'rival', name: 'Dolphins', slug: 'dolphins' });
  for (const path of ['/', '/help/', '/sea-lions/next/']) {
    await rival.goto(t.url(path));
    await rival.locator(tid('admin')).waitFor();
    await rival.waitForLoadState('networkidle');
    assert.equal(await rival.getAttribute(tid('admin'), 'href'), '/admin/', path);
  }
  for (const path of ['/dolphins/', '/dolphins/next/', '/dolphins/archive/', '/dolphins/suggest/']) {
    await rival.goto(t.url(path));
    await rival.locator(`${tid('admin')}[href^="/admin/club/?id="]`).waitFor();
    await t.fits(rival, `admin-button-${path.replaceAll('/', '_')}`);
  }
  await rival.click(tid('admin'));
  await rival.locator(tid('club-heading'), { hasText: 'Dolphins' }).waitFor();
  t.clean();
});
