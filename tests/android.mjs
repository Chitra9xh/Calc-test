/** Real Android WebView smoke check. Run against the CI test APK on an awake adb emulator. */
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { _android as android } from 'playwright';

const pkg = 'io.github.chitra9xh.calc100ms';
const output = new URL('../test-results/android/', import.meta.url);
await mkdir(output, { recursive: true });
const devices = await android.devices();
assert.equal(devices.length, 1, 'Run with exactly one connected Android test emulator.');
const device = devices[0];
device.setDefaultTimeout(30000);
const errors = [];
let page, cdp;
const launch = async () => {
  await device.shell('am start -n ' + pkg + '/.MainActivity');
  page = await (await device.webView({ pkg })).page();
  page.on('pageerror', error => errors.push(error.message));
  await page.waitForURL('https://appassets.androidplatform.net/assets/index.html', { waitUntil: 'load' });
  await page.locator('#view-toggle').waitFor();
  cdp = await page.context().newCDPSession(page);
};
try {
  await device.installApk(fileURLToPath(new URL('debug/100MS-debug.apk', output)));
  await device.shell('svc wifi disable');
  await device.shell('svc data disable');
  await launch();
  assert.equal(new URL(page.url()).origin, 'https://appassets.androidplatform.net');
  assert.ok(await page.locator('#hardware-view').isVisible());
  assert.ok(await page.locator('#install-open').isHidden());
  assert.equal(await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length), 0);
  const keys = async (...names) => { for (const name of names) {
    const point = await page.locator('[data-hw-key="' + name + '"]').evaluate(button => {
      const box = button.getBoundingClientRect(), x = box.x + box.width / 2, y = box.y + box.height / 2;
      return { x, y, inside: box.left >= 0 && box.top >= 0 && box.right <= innerWidth + 1 && box.bottom <= innerHeight + 1, size: Math.min(box.width,box.height), hit: document.elementFromPoint(x,y)?.closest('[data-hw-key]')?.dataset.hwKey };
    });
    assert.ok(point.inside, 'Key must be inside the visible viewport: ' + name);
    assert.ok(point.size >= 23.9, 'Fitting must preserve the 24px touch target.');
    assert.equal(point.hit, name, 'The rendered key center must receive the touch.');
    // CSS zoom can invalidate WebView CDP element quads; dispatch real touch input at the verified DOM point.
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: point.x, y: point.y }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } };
  const result = async () => (await page.locator('#hw-result .sr-only').textContent()).trim();
  const faceFits = () => ['#hw-expression', '[data-hw-key="equals"]', '#view-toggle'].every(selector => {
    const { top, bottom } = document.querySelector(selector).getBoundingClientRect();
    return top >= 0 && bottom <= innerHeight + 1;
  });
  console.log('Android layout', JSON.stringify(await page.evaluate(() => ({ width: innerWidth, height: innerHeight, zoom: document.querySelector('#hardware-view').style.zoom, key: document.querySelector('[data-hw-key="5"]').getBoundingClientRect().toJSON() }))));
  await device.screenshot({ path: fileURLToPath(new URL('android-initial.png', output)) });
  await page.waitForFunction(faceFits);
  const { root } = await cdp.send('DOM.getDocument', { depth: 0 });
  const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: '[data-hw-key="5"]' });
  console.log('WebView key quads', JSON.stringify(await cdp.send('DOM.getContentQuads', { nodeId })));
  await keys('5', 'shift', 'div', '2', 'equals'); assert.equal(await result(), '10');
  await keys('ac', '5', 'shift', 'mul', '2', 'equals'); assert.equal(await result(), '20');
  await keys('ac', '7', 'mul', '8', 'equals'); assert.equal(await result(), '56');
  await keys('shift', 'rcl', 'negative');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.waitForFunction(faceFits);
  await device.screenshot({ path: fileURLToPath(new URL('android-calculator.png', output)) });
  await device.shell('am force-stop ' + pkg);
  await launch();
  await page.waitForFunction(faceFits);
  await keys('ac', 'rcl', 'negative', 'equals'); assert.equal(await result(), '56');
  await page.locator('#view-toggle').click();
  const input = page.locator('#expression');
  await input.fill('nCr(10,3)+nPr(5,2)'); await input.press('Enter');
  assert.equal(await page.locator('#result').textContent(), '140');
  await page.locator('#view-toggle').click();
  await page.waitForFunction(faceFits);
  await page.locator('#view-toggle').click();
  await input.fill('12 nCr 3');
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('100ms-workspace-v1')).expression), '12 nCr 3');
  const previousPid = (await device.shell('pidof ' + pkg)).toString().trim();
  await device.shell('input keyevent KEYCODE_HOME');
  await page.waitForFunction(() => document.hidden, null, { polling: 100 });
  // WebView batches disk writes: allow a background flush grace; this does not test instant-crash durability.
  await new Promise(resolve => setTimeout(resolve, 3000));
  const closed = page.waitForEvent('close');
  await device.shell('am kill ' + pkg);
  await closed;
  await launch();
  assert.notEqual((await device.shell('pidof ' + pkg)).toString().trim(), previousPid, 'Restart must create a new Android process.');
  assert.equal(await page.locator('#expression').inputValue(), '12 nCr 3');
  await page.locator('#expression').press('Enter'); assert.equal(await page.locator('#result').textContent(), '220');
  await device.screenshot({ path: fileURLToPath(new URL('android-workspace.png', output)) });
  const blocked = await page.evaluate(async () => {
    const values = await Promise.all(['https://example.com/', '/assets/../private.txt', '/assets/missing.js'].map(async url => {
      try { return (await fetch(url)).status; } catch { return 0; }
    }));
    return values.every(status => status === 0 || status === 404);
  });
  assert.ok(blocked, 'Remote and unbundled resources must not be served.');
  assert.deepEqual(errors, []);
  console.log('✓ Android bundled offline launch, nCr/nPr, memory after restart, both views, and blocked external/unbundled resources.');
} finally {
  await device.shell('am force-stop ' + pkg).catch(() => {});
  await device.close();
}
