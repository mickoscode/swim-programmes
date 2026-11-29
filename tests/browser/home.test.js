// The built home page in Chromium.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

test('the home page shows the site name', async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.goto(pathToFileURL(fileURLToPath(new URL('../../dist/index.html', import.meta.url))).href);
    assert.ok((await page.locator('h1').textContent()).length > 0);
  } finally {
    await browser.close();
  }
});
