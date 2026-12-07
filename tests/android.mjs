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
const launch = async (restart = false) => {
  let previousPid;
  if (restart) {
    previousPid = (await device.shell('pidof ' + pkg)).toString().trim();
    assert.match((await device.shell('am start -W -a android.intent.action.MAIN -c android.intent.category.HOME')).toString(), /Status:\s*ok/);
    // WebView batches disk writes: allow a background flush grace; this does not test instant-crash durability.
    await new Promise(resolve => setTimeout(resolve, 3000));
    const closed = page.waitForEvent('close');
    await device.shell('am kill ' + pkg);
    await closed;
  }
  await device.shell('am start -n ' + pkg + '/.MainActivity');
  page = await (await device.webView({ pkg })).page();
  page.on('pageerror', error => errors.push(error.message));
  await page.waitForURL('https://appassets.androidplatform.net/assets/index.html', { waitUntil: 'load' });
  await page.locator('#view-toggle').waitFor();
  cdp = await page.context().newCDPSession(page);
  if (restart) assert.notEqual((await device.shell('pidof ' + pkg)).toString().trim(), previousPid, 'Restart must create a new Android process.');
};
try {
  await device.installApk(fileURLToPath(new URL('debug/100MS-debug.apk', output)));
  await device.shell('svc wifi disable');
  await device.shell('svc data disable');
  await launch();
  assert.equal(new URL(page.url()).origin, 'https://appassets.androidplatform.net');
  assert.ok(await page.locator('#hardware-view').isVisible());
  assert.ok(await page.evaluate(() => {
    const shell = document.querySelector('.hardware-shell').getBoundingClientRect();
    const brand = document.querySelector('.hw-brand-mark strong').getBoundingClientRect();
    const maker = document.querySelector('.hw-maker').getBoundingClientRect();
    const model = document.querySelector('.hw-model-mark > span').getBoundingClientRect();
    const link = document.querySelector('.hw-repo-link');
    const repo = link.getBoundingClientRect();
    return document.querySelector('.hw-maker').textContent.trim() === 'Chitra9xh' &&
      link.textContent.trim() === 'Github Repo' &&
      link.getAttribute('href') === 'https://github.com/Chitra9xh/Calc-test' &&
      maker.top >= brand.bottom && repo.top >= model.bottom &&
      maker.left >= shell.left && maker.right <= shell.right &&
      repo.left >= shell.left && repo.right <= shell.right &&
      maker.right < repo.left &&
      [-12, 0, 12].every(offset => document.elementFromPoint((repo.left+repo.right)/2,(repo.top+repo.bottom)/2+offset)?.closest('a') === link) &&
      !document.querySelector('.site-footer, .hw-caption, .hw-series, .hw-edition');
  }), 'Maker and Github Repo must sit on the Android calculator, with no footer.');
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
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: point.x, y: point.y }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } };
  const result = async () => (await page.locator('#hw-result .sr-only').textContent()).trim();
  const faceFits = () => ['#hw-expression', '[data-hw-key="equals"]', '#view-toggle', '.hw-repo-link'].every(selector => {
    const { top, bottom, height } = document.querySelector(selector).getBoundingClientRect();
    return height > 0 && top >= 0 && bottom <= innerHeight + 1;
  });
  console.log('Android layout', JSON.stringify(await page.evaluate(() => ({ width: innerWidth, height: innerHeight, userAgent: navigator.userAgent, transform: document.querySelector('.hardware-shell').style.transform, key: document.querySelector('[data-hw-key="5"]').getBoundingClientRect().toJSON() }))));
  await device.screenshot({ path: fileURLToPath(new URL('android-initial.png', output)) });
  await page.waitForFunction(faceFits);
  await keys('5', 'shift', 'div', '2', 'equals'); assert.equal(await result(), '10');
  await keys('ac', '5', 'shift', 'mul', '2', 'equals'); assert.equal(await result(), '20');
  await keys('ac', '7', 'mul', '8', 'equals'); assert.equal(await result(), '56');
  await keys('shift', 'rcl', 'negative');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.waitForFunction(faceFits);
  await device.screenshot({ path: fileURLToPath(new URL('android-calculator.png', output)) });
  await launch(true);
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
  await launch(true);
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
  await page.locator('#view-toggle').click();
  await page.waitForFunction(faceFits);
  const previousResult = await result();
  const repository = 'https://github.com/Chitra9xh/Calc-test';
  const browser = (await device.shell('cmd package resolve-activity --brief -a android.intent.action.VIEW -c android.intent.category.BROWSABLE -d ' + repository)).toString().trim().split('\n').at(-1);
  assert.match(browser, /^[\w.]+\/[\w.$]+$/);
  const browserPackage = browser.split('/')[0];
  await device.shell('am force-stop ' + browserPackage);
  const point = await page.locator('.hw-repo-link').evaluate(link => {
    const box = link.getBoundingClientRect(), x = box.x + box.width / 2, y = box.y + box.height / 2;
    return { x, y, touch: [-12,0,12].every(offset => document.elementFromPoint(x,y+offset)?.closest('a') === link) };
  });
  assert.ok(point.touch, 'The on-body Github Repo link must receive touches across at least 24px.');
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: point.x, y: point.y }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  let opened = false;
  for (let attempt = 0; attempt < 30 && !opened; attempt++) {
    const activity = (await device.shell('dumpsys activity activities')).toString().split('\n');
    opened = activity.some(line => line.includes('act=android.intent.action.VIEW') && line.includes('android.intent.category.BROWSABLE') && line.includes('dat=' + repository + ' ') && line.includes('cmp=' + browserPackage + '/')) && activity.some(line => /\b(?:topResumedActivity|mResumedActivity)\b/.test(line) && line.includes(browserPackage + '/'));
    if (!opened) await new Promise(resolve => setTimeout(resolve, 500));
  }
  assert.ok(opened, 'A real on-body link tap must open the exact repository URL in the external browser.');
  assert.equal(page.url(), 'https://appassets.androidplatform.net/assets/index.html');
  await device.shell('am start -n ' + pkg + '/.MainActivity');
  await page.waitForFunction(faceFits);
  assert.equal(await result(), previousResult);
  assert.deepEqual(errors, []);
  console.log('✓ Android bundled offline launch, nCr/nPr, memory after restart, both views, on-body link handoff, and blocked external/unbundled resources.');
} finally {
  await device.shell('am force-stop ' + pkg).catch(() => {});
  await device.close();
}
