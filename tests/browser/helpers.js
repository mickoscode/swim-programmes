// Browser test harness: the real pages in Chromium against the dev server (in-memory store, a clock the test controls),
// under the same security headers CloudFront adds.
import assert from 'node:assert/strict';
import path from 'node:path';
import { chromium } from 'playwright';
import { startDevServer } from '../../scripts/dev-server.js';

export const PASSWORD = 'splash-lane-eight-42';
export const tid = (id) => `[data-testid="${id}"]`;

export async function launch() {
  const clock = { ms: Date.parse('2027-01-12T20:00:00Z') }; // 04:00 on Wednesday 13 January in Perth
  const app = await startDevServer({ port: 0, now: () => clock.ms, quiet: true });
  const browser = await chromium.launch();
  const url = (p = '/') => `http://localhost:${app.port}${p}`;
  const errors = [];
  // Console errors and CSP violations on any page fail the test (expected API refusals aside).
  const open = async (label, width = 360) => {
    const context = await browser.newContext({ viewport: { width, height: 780 }, isMobile: width < 600, hasTouch: width < 600, timezoneId: 'Australia/Perth' });
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: url('').replace(/\/$/, '') });
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(`${label}: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error' && !/status of (401|400|409|429)/.test(m.text())) errors.push(`${label}: ${m.text()}`); });
    return page;
  };
  // Nothing may stick out of the screen. (Element edges are measured: phone emulation can zoom out and hide overflow.)
  const fits = async (page, name) => {
    if (process.env.SHOTS_DIR) await page.screenshot({ path: path.join(process.env.SHOTS_DIR, `${name}.png`), fullPage: true });
    const wide = await page.evaluate(() => {
      const width = document.documentElement.clientWidth;
      return [...document.querySelectorAll('body *:not(.trap, .trap *)')]
        .filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.right > width + 0.5 || r.left < -0.5); })
        .map((e) => `${e.tagName} ${e.className} ${e.dataset.testid ?? ''}`);
    });
    assert.deepEqual(wide, [], `${name}: wider than the screen`);
    assert.equal(await page.evaluate(() => window.innerWidth), page.viewportSize().width, `${name}: the page zoomed out`);
  };
  const clean = () => assert.deepEqual(errors, []);
  return { app, clock, url, browser, open, fits, clean, close: async () => { await browser.close(); await app.close(); } };
}

// Registers an admin and creates a club through the real pages.
export async function createClub(t, page, { user = 'coach', name = 'Sea Lions', slug = 'sea-lions' } = {}) {
  await page.goto(t.url('/admin/#register'));
  await page.fill(tid('field-username'), user);
  await page.fill(tid('field-password'), PASSWORD);
  await page.click(tid('register-form-submit'));
  await page.waitForSelector(tid('recovery-codes'));
  await page.click(tid('codes-saved'));
  await page.fill(`${tid('create-club-form')} ${tid('field-name')}`, name);
  assert.equal(await page.inputValue(tid('field-slug')), slug);
  await page.click(tid('create-club-form-submit'));
  await page.waitForSelector(tid('admin-set'));
}
