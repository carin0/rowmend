// Opens the built page in Chrome and uses it like a person would.
// Run with: npm run build && npm run test:page
// If Chrome is not found, put its location in the CHROME environment variable.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const root = path.join(import.meta.dirname, '..');

const samples = path.join(root, 'samples');
const browser = await chromium.launch(
  process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' },
);
const page = await browser.newPage({ viewport: { width: 1200, height: 860 } });
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));

const textOf = (id) => page.locator(`#${id}`).textContent();
const totalOf = (invoice) => page.locator(`tr:has-text("${invoice}") td[data-field=total]`);

try {
  // Opens with the samples.
  await page.goto(`file://${root}/docs/index.html`);
  assert.equal(await textOf('record-count'), '20');
  const screenshot = process.argv[2];
  if (screenshot) await page.screenshot({ path: screenshot });

  // Reads real files, and explains the ones it can't read.
  const files = fs.readdirSync(samples).map((name) => path.join(samples, name));
  await page.setInputFiles('#file-input', files);
  await page.waitForFunction(() => /^Done/.test(document.getElementById('message').textContent));
  assert.equal(await textOf('record-count'), '20');
  assert.equal(await textOf('check-count'), '4');
  await page.setInputFiles('#file-input', {
    name: 'bill.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('x'),
  });
  await page.waitForFunction(() => /PDF/.test(document.getElementById('message').textContent));

  // Downloads both kinds of report.
  for (const kind of ['excel', 'csv']) {
    const download = page.waitForEvent('download');
    await page.click(`#download-${kind}`);
    assert.match((await download).suggestedFilename(), kind === 'excel' ? /\.xlsx$/ : /\.csv$/);
  }

  // Corrects a cell, then takes it back.
  await page.click('#tab-check');
  await totalOf('INV-1008').click();
  await page.keyboard.type('75');
  await page.keyboard.press('Enter');
  assert.equal(await textOf('check-count'), '3');
  await page.click('#undo');
  assert.equal(await textOf('check-count'), '4');

  // Removes a row, puts one back, and undoes both.
  await page.locator('[data-action=remove]').first().click();
  assert.equal(await textOf('record-count'), '19');
  await page.click('#undo');
  await page.click('#tab-removed');
  await page.locator('[data-action=putBack]').first().click();
  assert.equal(await textOf('record-count'), '21');
  await page.click('#undo');

  // Column and option choices.
  await page.click('#tab-columns');
  await page.locator('label:has-text("Booked by") select').selectOption('skip');
  await page.click('#tab-options');
  await page.selectOption('#copies', 'keep');
  assert.equal(await textOf('record-count'), '22');

  // Sorting, searching and starting empty.
  await page.click('#tab-clean');
  assert.equal(await page.locator('[data-sort="own:booked by"]').count(), 0);
  await page.click('[data-sort=total]');
  assert.equal(await page.locator('td[data-field=total]').first().textContent(), '-48.40');
  await page.fill('#search', 'tulip');
  assert.equal(await page.locator('tbody tr').count(), 3);
  await page.click('#start-empty');
  assert.equal(await textOf('record-count'), '0');

  // Fits on a phone.
  await page.click('#load-samples');
  await page.setViewportSize({ width: 360, height: 800 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 360);

  assert.deepEqual(errors, []);
  console.log('Page checks passed');
} finally {
  await browser.close();
}
