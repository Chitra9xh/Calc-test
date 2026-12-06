/** End-to-end checks against the real UI. Run: npm run test:browser. */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = fileURLToPath(new URL('../', import.meta.url));
const screenshots = new URL('../test-results/', import.meta.url);
await mkdir(screenshots, { recursive: true });
const port = '4175';
const server = spawn(process.execPath, ['scripts/serve.mjs'], { cwd: root, env: { ...process.env, PORT: port }, stdio: ['ignore', 'pipe', 'pipe'] });
let browser;
let page;
let checks = 0;
const check = (message) => { checks++; console.log(`✓ ${message}`); };
const close = (actual, expected, tolerance = 1e-9) => assert.ok(Math.abs(Number(actual) - expected) <= tolerance * Math.max(1, Math.abs(expected)), `${actual} ≠ ${expected}`);

try {
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('The development server did not start.')), 10000);
    server.stdout.once('data', () => { clearTimeout(timer); resolve(); });
    server.once('error', error => { clearTimeout(timer); reject(error); });
    server.once('exit', code => { if (code) { clearTimeout(timer); reject(new Error(`Server exited with ${code}`)); } });
  });
  browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || chromium.executablePath() });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1040 }, reducedMotion: 'reduce', acceptDownloads: true });
  page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${port}`, { waitUntil: 'networkidle' });
  const result = () => page.locator('#result').textContent();
  const input = page.locator('#expression');
  const mode = async name => page.locator(`[data-mode="${name}"]`).click();
  const calculate = async text => { await input.fill(text); await input.press('Enter'); return result(); };
  const key = async token => page.locator(`.key[data-insert="${token}"]`).click();

  for (const token of ['2', '+', '3', '*', '4']) await key(token);
  await page.locator('[data-action="equals"]').click();
  assert.equal(await result(), '14');
  await page.keyboard.type('+2'); await page.keyboard.press('Enter');
  assert.equal(await result(), '16');
  await page.keyboard.type('9'); await page.keyboard.press('Enter');
  assert.equal(await result(), '9');
  await input.press('Home'); await page.keyboard.type('1'); await input.press('Enter');
  assert.equal(await result(), '19');
  check('Pointer arithmetic, precedence, keyboard continuation, new entry, and cursor editing');

  await page.locator('[data-action="memory-clear"]').click();
  await calculate('5'); await page.locator('[data-action="memory-add"]').click();
  await page.locator('[data-action="clear"]').click();
  await page.locator('[data-action="memory-recall"]').click();
  await key('+'); await key('3'); await page.locator('[data-action="equals"]').click();
  assert.equal(await result(), '8');
  await calculate('10'); await page.locator('[data-action="shift"]').click(); await page.locator('[data-action="memory-add"]').click();
  assert.equal(await calculate('M'), '-5');
  await page.locator('[data-action="memory-clear"]').click();
  assert.ok(await page.locator('#memory-flag').isHidden());
  assert.equal(await calculate('1/3'), '0.333333333333');
  await key('*'); await key('3'); await page.locator('[data-action="equals"]').click();
  assert.equal(await result(), '1');
  check('Memory add/subtract/recall/clear and full-precision Ans');

  await page.locator('.more-functions summary').click();
  await page.locator('#variable-x').fill('');
  assert.equal(await calculate('2+2'), '4');
  await page.locator('#variable-x').fill('2');
  assert.equal(await calculate('x^2'), '4');
  await page.locator('#variable-x').fill('3');
  assert.match(await page.locator('#display-status').textContent(), /Previous result/);
  await input.press('Enter'); assert.equal(await result(), '9');
  await page.locator('#variable-x').fill('0');
  await page.locator('.more-functions summary').click();
  await calculate('1/0'); await page.locator('[data-action="memory-clear"]').click();
  assert.equal(await result(), 'Error');
  await input.fill('1/2'); await page.locator('[data-action="fraction"]').click();
  assert.equal(await result(), '1/2');
  check('Variable edits, unused blank variables, memory during errors, and pending fraction entry');

  assert.equal(await calculate('-2^4'), '-16');
  close(await calculate('sin(30)'), 0.5);
  await page.locator('[data-angle="RAD"]').click();
  close(await calculate('sin(pi/6)'), 0.5);
  await page.locator('[data-angle="GRAD"]').click();
  assert.equal(await calculate('asin(1)'), '100');
  await page.locator('[data-angle="DEG"]').click();
  await calculate('2/3+1/5'); await page.locator('[data-action="fraction"]').click();
  assert.equal(await result(), '13/15');
  await page.locator('#notation').selectOption('sci');
  assert.match(await result(), /e[+-]?\d+/);
  await page.locator('#notation').selectOption('auto');
  await page.locator('[data-action="clear"]').click(); await key('1');
  await page.locator('[data-action="exponent"]').click(); await page.locator('[data-action="equals"]').click();
  assert.equal(await result(), 'Error');
  await calculate('1/0'); assert.ok(await page.locator('#calc-error').isVisible());
  assert.equal(await calculate('2+2'), '4');
  await page.locator('[data-action="clear"]').click(); await key('1'); await page.locator('[data-action="exponent"]').click(); await key('3'); await page.locator('[data-action="equals"]').click();
  assert.equal(await result(), '1000');
  check('Angle modes, fraction/scientific display, exponent entry, and error recovery');

  await mode('complex');
  assert.match(await calculate('(2+6i)/(2i)'), /^3\s*[−-]\s*i$/);
  assert.equal(await calculate('abs(3+4i)'), '5');
  assert.equal(await calculate('arg(1+i)'), '45');
  assert.match(await calculate('sqrt(-1)'), /^i$/);
  await mode('scientific'); await calculate('sqrt(-1)');
  assert.equal(await result(), 'Error');
  check('Complex arithmetic, polar argument, magnitude, and real-mode domain errors');

  await mode('statistics'); await page.locator('#stats-example').click();
  const statistic = async label => page.locator('#stats-results .result-tile').filter({ has: page.locator('dt', { hasText: label }) }).locator('dd').textContent();
  assert.equal(await statistic('Mean'), '53.375');
  close(await statistic('Sample std.'), 1.407885953, 1e-9);
  await page.locator('#stats-kind').selectOption('regression'); await page.locator('#stats-example').click();
  assert.equal(await statistic('Slope'), '2'); assert.equal(await statistic('Intercept'), '1');
  await page.locator('#stats-data').fill('1,1,1'); await page.locator('#stats-y').fill('1,2,3');
  await page.locator('#stats-form button[type="submit"]').click(); assert.ok(await page.locator('#stats-error').isVisible());
  check('Statistics, linear regression, and degenerate-input validation');

  await mode('equations');
  await page.locator('#coefficient-0').fill('8'); await page.locator('#coefficient-1').fill('-4'); await page.locator('#coefficient-2').fill('5');
  await page.locator('#equation-form button[type="submit"]').click();
  assert.match(await page.locator('#equation-results').textContent(), /0\.25.*0\.75i/);
  await page.locator('#equation-kind').selectOption('cubic'); await page.locator('#equation-example').click();
  assert.deepEqual(await page.locator('#equation-results dd').allTextContents(), ['-1', '1', '2']);
  await page.locator('#equation-kind').selectOption('system2'); await page.locator('#equation-example').click();
  assert.deepEqual(await page.locator('#equation-results dd').allTextContents(), ['2', '1']);
  await page.locator('#equation-kind').selectOption('system3'); await page.locator('#equation-example').click();
  assert.deepEqual(await page.locator('#equation-results dd').allTextContents(), ['1', '2', '3']);
  check('Complex quadratic roots, cubic roots, and simultaneous equations');

  await mode('base'); await page.locator('#base-example').click();
  assert.deepEqual(await page.locator('#base-results dd').allTextContents(), ['45', '101101', '55', '2D']);
  await page.locator('#base-from').selectOption('2'); await page.locator('#base-input').fill('102');
  await page.locator('#base-form button[type="submit"]').click(); assert.ok(await page.locator('#base-error').isVisible());
  await mode('calculus'); await page.locator('#calculus-form button[type="submit"]').click();
  close(await page.locator('#calculus-results dd').textContent(), 9);
  await page.locator('#calculus-kind').selectOption('derivative'); await page.locator('#calculus-a').fill('3'); await page.locator('#calculus-form button[type="submit"]').click();
  close(await page.locator('#calculus-results dd').textContent(), 6, 1e-7);
  await page.locator('#calculus-expression').fill('sqrt(x)'); await page.locator('#calculus-a').fill('-1'); await page.locator('#calculus-form button[type="submit"]').click();
  assert.ok(await page.locator('#calculus-error').isVisible());
  check('Exact base conversion, strict digits, integration, differentiation, and domains');

  await mode('scientific'); await calculate('6*7');
  await page.locator('#history-list .history-item').first().click(); assert.equal(await result(), '42');
  const beforeModal = await input.inputValue();
  await page.locator('#guide-open').click(); assert.ok(await page.locator('#guide-dialog').isVisible());
  await page.keyboard.press('Escape'); assert.ok(await page.locator('#guide-dialog').isHidden());
  assert.equal(await input.inputValue(), beforeModal);
  const downloadPromise = page.waitForEvent('download'); await page.locator('#history-export').click();
  const download = await downloadPromise; assert.equal(download.suggestedFilename(), '100ms-calculation-history.txt');
  await page.locator('#theme-toggle').click();
  await page.reload({ waitUntil: 'networkidle' });
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark'); assert.equal(await result(), '42');
  assert.ok(Number(await page.locator('#history-count').textContent()) > 0);
  await page.screenshot({ path: fileURLToPath(new URL('dark.png', screenshots)), fullPage: true });
  await page.locator('#theme-toggle').click(); await page.locator('#history-clear').click();
  assert.equal(await page.locator('#history-count').textContent(), '0');
  assert.ok(await page.locator('#history-export').isDisabled());
  check('History recall/export/clear, modal keyboard behavior, theme, and persistence');

  // Capture real, reproducible calculations for visual review.
  await calculate('sqrt(3^2 + 4^2)'); await calculate('nCr(10,3)'); await calculate('sin(30)^2 + cos(30)^2');
  await calculate('(250 * 1.18) / 4'); await input.blur();
  await page.screenshot({ path: fileURLToPath(new URL('desktop.png', screenshots)), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'Mobile page has horizontal overflow.');
  await page.screenshot({ path: fileURLToPath(new URL('mobile.png', screenshots)), fullPage: true });
  for (const name of ['statistics', 'equations', 'base', 'calculus']) {
    await mode(name);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} overflows on mobile.`);
  }
  await mode('scientific');
  await page.locator('#tab-scientific').focus(); await page.keyboard.press('ArrowRight');
  assert.equal(await page.locator('#tab-complex').getAttribute('aria-selected'), 'true');
  assert.deepEqual(errors, [], 'Unexpected browser JavaScript errors.');
  check('Desktop/dark/mobile rendering, all mobile panels, and keyboard tab navigation');

  // Storage failure must not make the scientific keypad unavailable.
  const restricted = await browser.newContext();
  await restricted.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('Storage blocked'); } }); });
  const restrictedPage = await restricted.newPage();
  await restrictedPage.goto(`http://127.0.0.1:${port}`);
  await restrictedPage.locator('#expression').fill('7*8'); await restrictedPage.locator('#expression').press('Enter');
  assert.equal(await restrictedPage.locator('#result').textContent(), '56');
  assert.match(await restrictedPage.locator('.history-footer').textContent(), /This session only/);
  await restricted.close();
  check('Calculator remains usable when browser storage is blocked');
  console.log(`\n${checks} browser check groups passed. Screenshots: test-results/`);
} catch (error) {
  if (page && !page.isClosed()) await page.screenshot({ path: fileURLToPath(new URL('failure.png', screenshots)), fullPage: true }).catch(() => {});
  throw error;
} finally {
  await browser?.close();
  server.kill('SIGTERM');
}
