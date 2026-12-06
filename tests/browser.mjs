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
  const tile = (panel, label) => page.locator(`${panel} .result-tile`).filter({ has: page.locator('dt', { hasText: label }) }).locator('dd');

  for (const token of ['2', '+', '3', '*', '4']) await key(token);
  await page.locator('[data-action="equals"]').click();
  assert.equal(await result(), '14');
  await page.keyboard.type('+2'); await page.keyboard.press('Enter');
  assert.equal(await result(), '16');
  await page.keyboard.type('9'); await page.keyboard.press('Enter');
  assert.equal(await result(), '9');
  await input.press('Home'); await page.keyboard.type('1'); await input.press('Enter');
  assert.equal(await result(), '19');
  await page.locator('[data-action="clear"]').click(); await key('2'); await key('²');
  await page.locator('[data-action="shift"]').click(); await key('²'); await key('⁻¹');
  assert.equal(await input.inputValue(), '2²³⁻¹'); await input.press('Enter'); close(await result(),1/64);
  await key('²'); assert.equal(await input.inputValue(),'Ans²'); await input.press('Enter'); close(await result(),1/4096);
  await key('⁻¹'); assert.equal(await input.inputValue(),'Ans⁻¹'); await input.press('Enter'); assert.equal(await result(),'4096');
  check('Pointer arithmetic, postfix powers, keyboard continuation, new entry, and cursor editing');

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
  const statistic = label => tile('#stats-results', label).textContent();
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

  await page.locator('.workspace-settings summary').click();
  assert.equal(await calculate('2 1/3+1/6'), '2.5');
  await page.locator('[data-action="fraction"]').click(); assert.equal(await result(), '5/2');
  await page.locator('#fraction-format').selectOption('mixed'); await calculate('7/3');
  await page.locator('[data-action="fraction"]').click(); assert.equal(await result(), '2 1/3');
  await page.locator('#fraction-format').selectOption('improper');
  const smallFractionDecimal = await calculate('1/1000001');
  await page.locator('[data-action="fraction"]').click(); assert.equal(await result(),'1/1000001');
  for (const format of ['mixed','improper']) {
    await page.locator('#fraction-format').selectOption(format); assert.equal(await result(),'1/1000001');
  }
  await page.locator('[data-action="fraction"]').click(); assert.equal(await result(),smallFractionDecimal);
  for (const [expression, expected] of [['200+10%',220],['200-10%',180],['log(8,2)',3],['sum(x^2,1,3)',14],['dms(30,15,0)',30.25],['6/2(1+2)',1]]) close(await calculate(expression),expected);
  await page.locator('[data-action="dms"]').click(); assert.match(await result(), /°/);
  await page.locator('[data-action="dms"]').click();
  assert.equal(await calculate('Pol(3,4)'), '5'); assert.ok(await page.locator('#coordinate-result').isVisible());
  close(await calculate('integral(Pol(x,0),1,2,3)'),1.5); assert.ok(await page.locator('#coordinate-result').isHidden());
  assert.equal(await calculate('E'), '5'); close(await calculate('F'),53.1301023542);
  await page.locator('#notation').selectOption('fix'); await page.locator('#digits').fill('2'); await page.locator('#digits').press('Tab');
  assert.equal(await calculate('1/3'), '0.33');
  assert.equal(await calculate('rnd(1/3)*3'), '0.99'); await page.locator('#notation').selectOption('auto');
  await input.press('Enter'); close(await result(),1);
  await page.locator('#notation').selectOption('sci'); await page.locator('#precision').selectOption('4');
  assert.equal(await calculate('12345'), '1.235e+4');
  await page.locator('#notation').selectOption('norm1'); assert.match(await calculate('0.001'), /e-3$/);
  await page.locator('#notation').selectOption('norm2'); assert.equal(await calculate('0.001'), '0.001');
  await page.locator('#notation').selectOption('auto'); await page.locator('#decimal-style').selectOption('comma');
  assert.equal(await calculate('1,5+2,25'), '3,75'); assert.equal(await calculate('log(8;2)'), '3');
  await page.locator('#grouping').check(); assert.equal(await calculate('1234,5'), '1.234,5');
  await page.locator('#grouping').uncheck(); await page.locator('#decimal-style').selectOption('dot');
  await page.locator('#history-list .history-item').filter({hasText:'1,5+2,25'}).first().click(); await input.press('Enter');
  close((await result()).replace(',','.'),3.75); await page.locator('#decimal-style').selectOption('dot');
  await page.locator('#engineering-symbols').check(); assert.match(await calculate('1200'), /^1\.2\s*k$/);
  await page.locator('#engineering-symbols').uncheck(); await page.locator('#notation').selectOption('auto');
  await calculate('1234'); await page.locator('[data-action="engineering"]').click();
  const engineering = await result(); assert.equal(engineering,'1.234e+3');
  await page.locator('[data-action="engineering"]').click(); assert.notEqual(await result(),engineering);
  await page.locator('[data-action="engineering-back"]').click(); assert.equal(await result(),engineering);
  await page.locator('#notation').selectOption('auto');
  await mode('complex'); await page.locator('#complex-format').selectOption('polar');
  assert.match(await calculate('1+i'), /∠\s*45°$/);
  await page.locator('[data-action="component"]').click(); assert.match(await result(),/^45\s*∠$/);
  assert.equal(await page.locator('#complex-format').inputValue(),'polar');
  await page.locator('[data-action="component"]').click(); close(await result(),Math.SQRT2);
  assert.equal(await page.locator('#complex-format').inputValue(),'polar');
  await page.locator('#complex-format').selectOption('real'); assert.equal(await calculate('3+4i'),'3');
  await page.locator('[data-action="component"]').click(); assert.match(await result(),/^4i?$/);
  await page.locator('#complex-format').selectOption('imag'); await mode('scientific');
  assert.equal(await calculate('2+2'),'4'); await page.locator('#complex-format').selectOption('rectangular');
  check('Fractions, percentages, DMS/coordinates, precedence, and all display settings');

  await page.locator('.memory-controls summary').click();
  for (const [index, name] of ['A','B','C','D','E','F','M','X','Y'].entries()) {
    await page.locator('#register').selectOption(name); await page.locator('#register-value').fill(String(index+1));
    await page.locator('[data-action="register-save"]').click();
  }
  assert.equal(await calculate('A+B+C+D+E+F+M+X+Y'),'45');
  await page.locator('#register').selectOption('A'); await page.locator('#register-value').fill('2');
  await page.locator('[data-action="register-save"]').click(); await input.press('Enter'); assert.equal(await result(),'46');
  await page.locator('.more-functions summary').click(); await page.locator('#variable-x').fill('10');
  assert.match(await page.locator('#register-summary').textContent(),/X = 10\b/);
  await calculate('42'); await page.locator('#register').selectOption('F'); await page.locator('[data-action="register-store"]').click();
  await page.locator('[data-action="clear"]').click(); await page.locator('[data-action="register-recall"]').click();
  await input.press('Enter'); assert.equal(await result(),'42');
  await input.fill('A*X+B'); await page.locator('[data-action="calc"]').click();
  for (const [name,value] of [['A','2'],['X','5'],['B','3']]) await page.locator(`#calc-variables [data-variable="${name}"]`).fill(value);
  await page.locator('#calc-submit').click(); assert.match(await page.locator('#calc-dialog-result').textContent(), /\b13\b/);
  await page.locator('#calc-variables [data-variable="X"]').fill('6'); await page.locator('#calc-submit').click();
  assert.match(await page.locator('#calc-dialog-result').textContent(), /\b15\b/); await page.locator('#calc-dialog-close').click();
  await input.fill('X^2'); await page.locator('[data-insert="="]').click(); await page.keyboard.type('2');
  assert.equal(await input.inputValue(),'X^2=2'); await page.locator('#solve-open').click();
  await page.locator('#solve-variable').selectOption('X'); await page.locator('#solve-guess').fill('1'); await page.locator('#calc-submit').click();
  assert.match(await page.locator('#calc-dialog-result').textContent(), /X\s*=\s*1\.41421356/); await page.locator('#calc-dialog-close').click();
  assert.match(await page.locator('.history-footer').textContent(),/Saved on this device/);
  await page.locator('#history-list .history-item').first().click(); assert.ok(await page.locator('#calc-dialog').isVisible());
  await page.locator('#calc-submit').click(); assert.match(await page.locator('#calc-dialog-result').textContent(),/X\s*=\s*1\.41421356/);
  await page.locator('#calc-dialog-close').click();
  assert.equal(await calculate('2+3:Ans*2'),'5'); assert.match(await page.locator('#display-status').textContent(), /Statement 1\/2/);
  await page.locator('[data-action="fraction"]').click(); assert.equal(await result(),'5');
  await input.press('Enter'); assert.equal(await result(),'10');
  await calculate('7'); await calculate('8'); await page.locator('#history-list .history-item').nth(1).click();
  await page.locator('#history-copy').click(); assert.match(await input.inputValue(), /:/);
  await page.locator('#register').selectOption('M'); await page.locator('#register-value').fill('17'); await page.locator('[data-action="register-save"]').click();
  await page.locator('#power-off').click(); assert.ok(await page.locator('#power-dialog').isVisible());
  await page.locator('#power-on').click(); assert.equal(await calculate('M'),'17');
  check('Nine registers, STO/RCL, repeated CALC, numerical SOLVE, statements, replay copy, and OFF retention');

  await mode('statistics'); await page.locator('#stats-kind').selectOption('summary'); await page.locator('#stats-data').fill('5;3,9');
  await page.locator('#stats-form button[type="submit"]').click(); assert.equal(await statistic('Count'),'4'); assert.equal(await statistic('Mean'),'6');
  await page.locator('.data-editor summary').click(); await page.locator('#record-index').fill('1'); await page.locator('#record-load').click();
  assert.equal(await page.locator('#record-frequency').inputValue(),'3');
  const originalRecords = await page.locator('#stats-data').inputValue();
  await page.locator('#record-x').fill('1,2'); await page.locator('#record-save').click();
  assert.equal(await page.locator('#stats-data').inputValue(),originalRecords, 'Invalid record input must preserve the dataset.');
  assert.ok(await page.locator('#record-status').textContent());
  await page.locator('#record-x').fill('6'); await page.locator('#record-frequency').fill('2'); await page.locator('#record-save').click();
  await page.locator('#stats-form button[type="submit"]').click(); assert.equal(await statistic('Mean'),'7');
  await page.locator('#record-next').click(); assert.equal(await page.locator('#record-x').inputValue(),'9');
  await page.locator('#record-back').click(); assert.equal(await page.locator('#record-x').inputValue(),'6');
  for (const [kind,xs,ys,prediction] of [
    ['regression','1,2,3','3,5,7',5], ['logarithmic',`1,${Math.E},${Math.E**2}`,'1,3,5',3],
    ['exponential','0,1,2',`2,${2*Math.E},${2*Math.E**2}`,2*Math.E], ['power','1,2,3','2,8,18',8],
    ['inverse','1,2,4','5,3,2',3], ['quadratic','-1,0,1','1,0,1',0],
  ]) {
    await page.locator('#stats-kind').selectOption(kind); await page.locator('#stats-data').fill(xs); await page.locator('#stats-y').fill(ys);
    await page.locator('#prediction-target').selectOption('y'); await page.locator('#prediction-value').fill(xs.split(',')[1]);
    await page.locator('#stats-form button[type="submit"]').click(); assert.ok(await page.locator('#stats-error').isHidden());
    close(await statistic(/^ŷ/),prediction);
  }
  await page.locator('#prediction-target').selectOption('x'); await page.locator('#prediction-value').fill('1');
  await page.locator('#stats-form button[type="submit"]').click();
  assert.deepEqual((await tile('#stats-results',/^x̂/).allTextContents()).map(Number),[-1,1]);
  await page.locator('#stats-kind').selectOption('regression'); await page.locator('#stats-data').fill('1;2,2'); await page.locator('#stats-y').fill('3,5;2');
  await page.locator('#stats-form button[type="submit"]').click(); assert.ok(await page.locator('#stats-error').isVisible());
  await page.locator('#stats-kind').selectOption('summary'); await page.locator('#stats-data').fill('1,2,3');
  await page.locator('.probability-controls summary').click(); await page.locator('#probability-kind').selectOption('data'); await page.locator('#probability-value').fill('2');
  await page.locator('#probability-form button[type="submit"]').click(); assert.equal(await tile('#probability-results',/^t/).textContent(),'0');
  assert.equal(await tile('#probability-results',/^P/).textContent(),'0.5');
  await page.locator('#probability-kind').selectOption('t'); await page.locator('#probability-value').fill('1.96');
  await page.locator('#probability-form button[type="submit"]').click(); close(await tile('#probability-results',/^P/).textContent(),.97500210485);
  check('Frequency records, editor navigation, six regressions, both inverse roots, and normal probabilities');

  await mode('base'); assert.ok(await page.locator('#decimal-style').isDisabled());
  await page.locator('#base-from').selectOption('10'); await page.locator('#base-input').fill('hF and b1010');
  await page.locator('#base-form button[type="submit"]').click(); assert.equal(await tile('#base-results',/^Decimal/).textContent(),'10');
  await page.locator('#base-input').fill('-1'); await page.locator('#base-form button[type="submit"]').click();
  assert.deepEqual(await page.locator('#base-results dd').allTextContents(),['-1','1111111111','7777777777','FFFFFFFF']);
  const beforeBaseRecall = await page.locator('#history-count').textContent();
  await page.locator('#history-list .history-item').first().click(); assert.equal(await page.locator('#base-input').inputValue(),'-1');
  assert.equal(await page.locator('#history-count').textContent(),beforeBaseRecall);
  await page.locator('#base-input').fill('d1+d1:d3+d4'); await page.locator('#base-form button[type="submit"]').click();
  assert.equal(await tile('#base-results',/^Decimal/).textContent(),'2');
  await page.locator('#base-form button[type="submit"]').click(); assert.equal(await tile('#base-results',/^Decimal/).textContent(),'7');
  await mode('calculus'); await page.locator('#calculus-kind').selectOption('integral'); await page.locator('#calculus-expression').fill('x^2');
  await page.locator('#calculus-a').fill('0'); await page.locator('#calculus-b').fill('3'); await page.locator('#calculus-parameter').fill('3');
  await page.locator('#calculus-form button[type="submit"]').click(); close(await page.locator('#calculus-results dd').textContent(),9);
  await page.locator('#calculus-parameter').fill('10'); await page.locator('#calculus-form button[type="submit"]').click(); assert.ok(await page.locator('#calculus-error').isVisible());
  await page.locator('#calculus-kind').selectOption('derivative'); await page.locator('#calculus-a').fill('3'); await page.locator('#calculus-parameter').fill('0.01');
  await page.locator('#calculus-form button[type="submit"]').click(); close(await page.locator('#calculus-results dd').textContent(),6,1e-7);
  await mode('scientific'); close(await calculate('diff(x^2,3,0.01)+integral(x^2,0,3,3)'),15,1e-7);
  await page.locator('#notation').selectOption('auto'); await page.locator('#classic').check();
  assert.equal(await calculate('123456789012'),'1.23456789e+11'); assert.equal(await calculate('1/3'),'0.3333333333');
  await input.fill('1+'.repeat(36)+'1'); assert.match(await page.locator('#step-count').textContent(),/73/);
  assert.equal(await calculate('1+'.repeat(40)+'1'),'Error');
  await page.locator('[data-action="calc"]').click();
  if (await page.locator('#calc-dialog').isVisible()) {
    await page.locator('#calc-submit').click(); assert.ok(await page.locator('#calc-dialog-error').isVisible());
    await page.locator('#calc-dialog-close').click();
  } else assert.match(await page.locator('#toast').textContent(),/79/);
  await page.locator('#clear-kind').selectOption('statistics'); await page.locator('#clear-workspace').click(); assert.equal(await page.locator('#stats-data').inputValue(),'');
  await page.locator('#clear-kind').selectOption('mode'); await page.locator('#clear-workspace').click(); assert.ok(!(await page.locator('#classic').isChecked()));
  assert.equal(await calculate('M'),'17');
  await page.locator('#clear-kind').selectOption('all'); await page.locator('#clear-workspace').click();
  assert.equal(await page.locator('#history-count').textContent(),'0'); assert.equal(await calculate('M'),'0');
  await calculate('2+2'); await mode('scientific'); await page.locator('[data-angle="DEG"]').click(); await input.press('Enter'); assert.equal(await result(),'4');
  await page.locator('[data-example]').nth(1).click(); assert.equal(await result(),'120');
  check('BASE logic/signed replay, explicit calculus controls, classic limits, and targeted/full resets');

  // Capture real, reproducible calculations for visual review.
  await calculate('sqrt(3^2 + 4^2)'); await calculate('nCr(10,3)'); await calculate('sin(30)^2 + cos(30)^2');
  await calculate('(250 * 1.18) / 4'); await input.blur();
  await page.screenshot({ path: fileURLToPath(new URL('desktop.png', screenshots)), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  if (await page.locator('.workspace-settings').getAttribute('open') === null) await page.locator('.workspace-settings summary').click();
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
