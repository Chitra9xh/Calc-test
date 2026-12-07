/** Check the production artifact under a project path, or verify the deployed HTTPS site. */
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const output = resolve(fileURLToPath(new URL('../dist/', import.meta.url)));
const screenshots = new URL('../test-results/', import.meta.url);
const production = !!process.env.TEST_SITE_URL;
const expectedCommit = process.env.EXPECTED_DEPLOYMENT_SHA || process.env.GITHUB_SHA;
if (process.argv.includes('--live') && !production) throw new Error('Set TEST_SITE_URL to the deployed HTTPS website before running test:live.');
let server;
let browser;
let page;
let base;
let testRelease = '', corruptAsset = false;
await mkdir(screenshots, { recursive: true });

async function startArtifactServer() {
  const prefix = '/Calc-test/';
  const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
  server = http.createServer(async (request, response) => {
    try {
      const url = new URL(request.url, 'http://localhost');
      if (!url.pathname.startsWith(prefix)) { response.writeHead(404).end('This fixture serves only the project subdirectory.'); return; }
      const path = decodeURIComponent(url.pathname.slice(prefix.length)) || 'index.html';
      const file = resolve(output, path);
      if (!file.startsWith(output + sep)) { response.writeHead(403).end(); return; }
      let bytes = await readFile(file);
      if (path === 'sw.js' && testRelease) bytes = Buffer.from(bytes.toString().replace(/const release = "[^"]*";/,`const release = ${JSON.stringify(testRelease)};`));
      if (path === 'src/engine.js' && corruptAsset) bytes = Buffer.from('/* incomplete deployment */');
      response.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' }).end(bytes);
    } catch { response.writeHead(404).end('Not found'); }
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  return new URL(`http://127.0.0.1:${server.address().port}${prefix}`);
}

async function fetchCurrent(path, attempt) {
  const url = new URL(path, base);
  if (production) url.searchParams.set('release', `${expectedCommit || 'current'}-${attempt}`);
  const response = await fetch(url, { signal: AbortSignal.timeout(15000), headers: { 'Cache-Control': 'no-cache' } });
  assert.equal(response.status, 200, `${url.pathname}: HTTP ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
}

async function verifyRelease() {
  const attempts = production ? 8 : 1;
  let lastError;
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      const manifest = JSON.parse(new TextDecoder().decode(await fetchCurrent('deployment.json', attempt)));
      assert.equal(manifest.project, '100ms-scientific-calculator');
      if (expectedCommit) assert.equal(manifest.commit, expectedCommit, 'The public site is still serving another commit.');
      const expectedAssets = ['index.html', 'styles.css', 'favicon.svg', 'src/app.js', 'src/engine.js', 'src/advanced.js', 'src/hardware.js', 'src/install.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'sw.js'];
      for (const path of expectedAssets) {
        assert.match(manifest.assets[path] || '', /^[a-f0-9]{64}$/, `Missing asset fingerprint: ${path}`);
        const actual = createHash('sha256').update(await fetchCurrent(path, attempt)).digest('hex');
        assert.equal(actual, manifest.assets[path], `Published content does not match the built asset: ${path}`);
      }
      console.log(`✓ ${production ? 'Live HTTPS release' : 'Production artifact'} and all ${expectedAssets.length} runtime assets match the manifest${manifest.commit ? ` (${manifest.commit})` : ''}.`);
      return;
    } catch (error) {
      lastError = error;
      if (attempt + 1 < attempts) {
        console.log(`Waiting for the current Pages release (${attempt + 1}/${attempts})…`);
        await new Promise(resolve => setTimeout(resolve, 4000));
      }
    }
  }
  throw lastError;
}

async function updateWorker(target) {
  return target.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    return new Promise((resolve,reject) => {
      const timer = setTimeout(() => reject(new Error('Service worker update timed out.')),15000);
      registration.addEventListener('updatefound',() => {
        const worker = registration.installing;
        const changed = () => {
          if (['installed','redundant'].includes(worker.state)) { clearTimeout(timer); resolve(worker.state); }
        };
        worker.addEventListener('statechange',changed); changed();
      },{once:true});
      registration.update().catch(error => { clearTimeout(timer); reject(error); });
    });
  });
}

try {
  if (production) {
    base = new URL(process.env.TEST_SITE_URL);
    assert.equal(base.protocol, 'https:', 'A live website must use HTTPS.');
    assert.ok(!base.username && !base.password && !base.search && !base.hash, 'Use a clean website URL without credentials, query, or fragment.');
    if (!base.pathname.endsWith('/')) base.pathname += '/';
  } else base = await startArtifactServer();
  await verifyRelease();
  const appManifest = JSON.parse(new TextDecoder().decode(await fetchCurrent('manifest.webmanifest',0)));
  for (const key of ['id','start_url','scope']) assert.equal(new URL(appManifest[key],base).href,base.href,`${key} must stay inside the project path.`);
  assert.equal(appManifest.display,'standalone');
  for (const size of [192,512]) {
    const icon = appManifest.icons.find(icon => icon.sizes === `${size}x${size}`);
    assert.ok(icon); assert.equal(icon.type,'image/png');
    const bytes = Buffer.from(await fetchCurrent(icon.src,0));
    assert.equal(bytes.subarray(1,4).toString(),'PNG');
    assert.equal(bytes.readUInt32BE(16),size); assert.equal(bytes.readUInt32BE(20),size);
  }
  browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || chromium.executablePath() });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1040 }, reducedMotion: 'reduce' });
  page = await context.newPage();
  const errors = [];
  const failedRequests = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('requestfailed', request => failedRequests.push(request.url()));
  page.on('response', response => { if (response.status() >= 400) failedRequests.push(`${response.status()} ${response.url()}`); });
  const response = await page.goto(base.href, { waitUntil: 'networkidle' });
  assert.equal(response.status(), 200);
  assert.match(await page.title(), /^100MS/);
  assert.ok(await page.locator('#panel-calculator').isVisible());
  assert.ok(await page.locator('#hardware-view').isHidden());
  assert.ok(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim().length > 0), 'The stylesheet did not load.');
  const input = page.locator('#expression');
  const calculate = async text => { await input.fill(text); await input.press('Enter'); return page.locator('#result').textContent(); };
  assert.equal(await calculate('2+3*4'), '14');
  await page.locator('[data-angle="DEG"]').click();
  assert.equal(await calculate('sin(30)'), '0.5');
  assert.equal(await calculate('200+10%'), '220');
  assert.equal(await calculate('sum(x^2,1,3)'), '14');
  assert.equal(await calculate('integral(X^2,0,3,4)'), '9');
  await input.fill('X^2=2');
  await page.locator('#solve-open').click();
  await page.locator('#solve-variable').selectOption('X');
  await page.locator('#solve-guess').fill('1');
  await page.locator('#calc-submit').click();
  assert.match(await page.locator('#calc-dialog-result').textContent(), /X\s*=\s*1\.41421356/);
  await page.locator('#calc-dialog-close').click();
  await page.locator('[data-mode="complex"]').click();
  assert.match(await calculate('(2+6i)/(2i)'), /^3\s*[−-]\s*i$/);
  await page.locator('[data-mode="statistics"]').click();
  await page.locator('#stats-kind').selectOption('quadratic');
  await page.locator('#stats-data').fill('-1,0,1');
  await page.locator('#stats-y').fill('1,0,1');
  await page.locator('#prediction-target').selectOption('y');
  await page.locator('#prediction-value').fill('2');
  await page.locator('#stats-form button[type="submit"]').click();
  assert.equal(await page.locator('#stats-results .result-tile').filter({ hasText: 'ŷ' }).locator('dd').textContent(), '4');
  await page.locator('[data-mode="base"]').click();
  await page.locator('#base-example').click();
  assert.deepEqual(await page.locator('#base-results dd').allTextContents(), ['45', '101101', '55', '2D']);
  await page.locator('#base-from').selectOption('10');
  await page.locator('#base-input').fill('hF and b1010');
  await page.locator('#base-form button[type="submit"]').click();
  assert.equal(await page.locator('#base-results dd').first().textContent(), '10');
  console.log('✓ Hosted scientific functions, calculus, SOLVE, complex arithmetic, quadratic prediction, and BASE logic pass.');
  await page.locator('[data-mode="scientific"]').click();
  await page.locator('#view-toggle').click(); assert.ok(await page.locator('#hardware-view').isVisible());
  assert.equal((await page.locator('.hw-repo-link').textContent()).trim(), 'Github Repo');
  assert.equal(await page.locator('.hw-repo-link').getAttribute('href'), 'https://github.com/Chitra9xh/Calc-test');
  assert.equal(await page.locator('.hw-edition, .hw-series, .hw-caption, .site-footer').count(), 0, 'No obsolete labels or footer below the calculator.');
  for (const key of ['ac','2','add','3','mul','4','equals']) await page.locator(`[data-hw-key="${key}"]`).click();
  assert.equal((await page.locator('#hw-result').textContent()).trim(),'14');
  await page.locator('#view-toggle').click(); assert.ok(await page.locator('#hardware-view').isHidden());
  assert.equal(await calculate('(250 * 1.18) / 4'), '73.75');
  await input.blur();
  const prefix = production ? 'live' : 'hosting';
  await page.screenshot({ path: fileURLToPath(new URL(`${prefix}-desktop.png`, screenshots)), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'The hosted page overflows on mobile.');
  await page.screenshot({ path: fileURLToPath(new URL(`${prefix}-mobile.png`, screenshots)), fullPage: true });
  const phone = await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  let phonePage = await phone.newPage();
  phonePage.on('pageerror',error => errors.push(error.message));
  phonePage.on('requestfailed',request => failedRequests.push(request.url()));
  await phonePage.goto(base.href,{waitUntil:'networkidle'});
  assert.ok(await phonePage.locator('#hardware-view').isVisible(), 'The published site defaults to hardware view on a fresh phone.');
  assert.ok(await phonePage.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'The published hardware view fits a phone.');
  await phonePage.screenshot({path:fileURLToPath(new URL(`${prefix}-hardware-phone.png`,screenshots)),fullPage:true});
  await phonePage.locator('#install-open').click();
  assert.ok(await phonePage.locator('#install-dialog').isVisible());
  await phonePage.waitForFunction(() => document.querySelector('#offline-status').textContent.startsWith('Offline ready.'));
  await phonePage.locator('#install-close').click();
  await phonePage.reload({waitUntil:'networkidle'});
  assert.ok(await phonePage.evaluate(() => !!navigator.serviceWorker.controller));
  for (const key of ['ac','7','mul','8','equals','shift','rcl','mplus']) await phonePage.locator(`[data-hw-key="${key}"]`).click();
  await phonePage.locator('#view-toggle').click();
  await phone.setOffline(true);
  await phonePage.close(); phonePage = await phone.newPage();
  phonePage.on('pageerror',error => errors.push(error.message));
  phonePage.on('requestfailed',request => failedRequests.push(request.url()));
  await phonePage.goto(base.href,{waitUntil:'networkidle'});
  assert.ok(await phonePage.locator('#hardware-view').isHidden(),'The saved view survives an offline launch.');
  for (const [expression,expected] of [['M','56'],['nCr(10,3)','120'],['nPr(10,3)','720']]) {
    await phonePage.locator('#expression').fill(expression); await phonePage.locator('#expression').press('Enter');
    assert.equal(await phonePage.locator('#result').textContent(),expected);
  }
  await phonePage.reload({waitUntil:'networkidle'});
  await phonePage.locator('#view-toggle').click();
  for (const key of ['ac','2','add','3','mul','4','equals']) await phonePage.locator(`[data-hw-key="${key}"]`).click();
  assert.equal(await phonePage.locator('#hw-result .sr-only').textContent(),'14');
  assert.ok(await phonePage.evaluate(async () => (await Promise.all((await caches.keys()).map(async name => (await (await caches.open(name)).keys()).every(request => request.url.startsWith(new URL('./',location.href).href))))).every(Boolean)),'The offline cache contains only this project’s own files.');
  await phonePage.screenshot({path:fileURLToPath(new URL(`${prefix}-app-offline.png`,screenshots)),fullPage:true});
  await phone.close();
  console.log('✓ App manifest, install help, offline launch/reload, both calculator views, and saved memory pass.');
  if (!production) {
    await page.reload({waitUntil:'networkidle'});
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    const cacheNames = await page.evaluate(() => caches.keys());
    await page.evaluate(() => caches.open('unrelated-project'));
    testRelease = 'test-broken'; corruptAsset = true;
    assert.equal(await updateWorker(page),'redundant','A bad asset must reject the new release.');
    assert.deepEqual((await page.evaluate(() => caches.keys())).filter(name => name !== 'unrelated-project'),cacheNames);
    await context.setOffline(true); await page.reload({waitUntil:'networkidle'});
    assert.equal(await calculate('2+3'),'5','The previous release remains usable offline after a rejected update.');
    await context.setOffline(false);
    testRelease = 'test-next'; corruptAsset = false;
    assert.equal(await updateWorker(page),'installed');
    await page.waitForFunction(async () => {
      const registration = await navigator.serviceWorker.ready;
      return !registration.waiting && registration.active?.state === 'activated' &&
        (await caches.keys()).some(name => name.endsWith(':test-next'));
    },null,{timeout:20000});
    assert.ok(await page.locator('#install-open').isVisible(), 'Existing tabs must be offered a visible Update control.');
    assert.equal(await page.locator('#install-open').getAttribute('aria-label'),'Reload to update the calculator');
    assert.equal(await calculate('2+3'),'5','Existing calculations remain usable until Update is clicked.');
    await page.locator('#install-open').click();
    await page.waitForLoadState('networkidle');
    assert.equal(await calculate('6+7'),'13','Reloaded app uses the newly active worker.');
    const finalCaches = await page.evaluate(() => caches.keys());
    assert.ok(finalCaches.includes('unrelated-project'));
    assert.deepEqual(finalCaches.filter(name => name.startsWith('100ms:')),['100ms:' + base.href + ':test-next']);
    console.log('✓ Corrupt updates preserve offline data; verified updates activate with old tabs open and offer a safe user-controlled reload.');
  }
  assert.deepEqual(errors, [], 'Browser JavaScript errors on the hosted page.');
  assert.deepEqual(failedRequests, [], 'Missing assets or failed network requests on the hosted page.');
  console.log('✓ Workspace and hardware desktop/phone rendering pass without browser errors or missing assets.');
  console.log(`Verified website: ${base.href}`);
} catch (error) {
  if (page && !page.isClosed()) await page.screenshot({ path: fileURLToPath(new URL(production ? 'live-failure.png' : 'hosting-failure.png', screenshots)), fullPage: true }).catch(() => {});
  throw error;
} finally {
  await browser?.close();
  if (server) await new Promise(resolve => server.close(resolve));
}
