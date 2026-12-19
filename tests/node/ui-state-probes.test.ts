import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createStateObserver } from '../../src/ui-state-probes.ts';

const root = process.env.GSD_PLAYWRIGHT_ROOT ?? '';
const available = !!root && (existsSync(path.join(root, 'node_modules/playwright/package.json')) ||
  existsSync(path.join(root, 'node_modules/@playwright/test/package.json')));
if (!available && process.env.GSD_TEST_REQUIRE_BROWSER === '1') throw new Error('Playwright required');
const fixture = new URL('../fixtures/ui/state.html', import.meta.url);
const secret = 'my dummy private note';

for (const lost of [true, false]) {
  test(lost ? 'reports only observed state loss and conflicting anchored summaries' : 'retained state and consistent summaries stay quiet', { skip: !available }, async () => {
    const require = createRequire(path.join(root, 'package.json'));
    const { chromium } = require(existsSync(path.join(root, 'node_modules/playwright/package.json')) ? 'playwright' : '@playwright/test');
    const browser = await chromium.launch({ headless: true });
    try {
      const page = await browser.newPage();
      const url = new URL(fixture);
      if (lost) url.searchParams.set('lost', '1');
      await page.goto(url.href);
      const observe = createStateObserver();
      const start = await observe(page, 'start');
      await page.locator('#query').fill(secret);
      assert.deepEqual(await observe(page, 'fill'), []);
      await page.locator('#category').selectOption('x');
      assert.deepEqual(await observe(page, 'select'), []);
      await page.locator('#open').click();
      assert.deepEqual(await observe(page, 'click'), []);
      await page.locator('#draft').fill(secret);
      assert.deepEqual(await observe(page, 'fill'), []);
      await page.locator('#password').fill(secret);
      assert.deepEqual(await observe(page, 'fill'), []);
      await page.locator('#leave').click();
      const filters = await observe(page, 'click');
      await page.locator('#open').click();
      const draft = await observe(page, 'click');
      assert.deepEqual([start, filters, draft].map(qs => qs.map(q => q.check)), lost ? [['C17'], ['C16'], ['C15']] : [[], [], []]);
      assert.equal(JSON.stringify([start, filters, draft]).includes(secret), false);
      assert.deepEqual(await observe(page, 'see'), []);
    } finally {
      await browser.close();
    }
  });
}

test('search identity can come from a unique accessible name without a DOM id', { skip: !available }, async () => {
  const require = createRequire(path.join(root, 'package.json'));
  const { chromium } = require(existsSync(path.join(root, 'node_modules/playwright/package.json')) ? 'playwright' : '@playwright/test');
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.goto(fixture.href + '?lost');
    for (const duplicate of [false, true]) {
      await page.evaluate((repeat: boolean) => {
        const field = (globalThis as any).document.querySelector('input[type=search]');
        field.removeAttribute('id');
        if (repeat) field.after(field.cloneNode());
      }, duplicate);
      const observe = createStateObserver();
      await observe(page, 'start');
      await page.locator('input[type=search]').first().fill(secret);
      await observe(page, 'fill');
      await page.locator('#open').click();
      await observe(page, 'click');
      await page.locator('#leave').click();
      const back = await observe(page, 'click');
      assert.deepEqual(back.map(q => q.check), duplicate ? [] : ['C16']);
      assert.doesNotMatch(JSON.stringify(back), /Rechercher|private note/);
    }
  } finally {
    await browser.close();
  }
});
