import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, evaluateFraction, formatNumber, formatDMS, toFraction, coordinates, countSteps } from '../src/engine.js';

function close(actual, expected, tolerance = 1e-12) {
  assert.equal(typeof actual, 'number');
  assert.ok(Math.abs(actual - expected) <= tolerance * Math.max(1, Math.abs(expected)), `${actual} ≈ ${expected}`);
}

function complexClose(actual, re, im) {
  assert.equal(typeof actual, 'object');
  close(actual.re, re); close(actual.im, im);
}

test('arithmetic respects grouping, unary signs, factorial, and right-associative powers', () => {
  for (const [expression, expected] of [
    ['2+3*4', 14], ['(2+3)*4', 20], ['-2^4', -16], ['(-2)^4', 16],
    ['2^3^2', 512], ['2^-3', 0.125], ['-3!', -6], ['2^3!', 64],
    ['20/5/2', 2], ['100*5%', 5], ['0!', 1], ['.5+.25', .75],
    ['1.2e3 + 4E-2', 1200.04], ['2×3−4÷2', 4], ['3² + 2³', 17],
  ]) close(evaluate(expression), expected);
});

test('implied multiplication binds before explicit multiplication and division', () => {
  close(evaluate('2(3+4)'), 14);
  close(evaluate('(2+1)(4+2)'), 18);
  close(evaluate('2π'), 2 * Math.PI);
  close(evaluate('6/2(1+2)'), 1);
  close(evaluate('sin(30)cos(60)'), .25);
  close(evaluate('2x + x(3)', { variables: { x: 4 } }), 20);
  close(evaluate('sin30 cos60'), .25);
  close(evaluate('sin2π', { angle: 'RAD' }), 0);
  close(evaluate('2²^3'), 64);
  close(evaluate('2^3²'), 512);
  close(evaluate('2⁻¹'), .5);
});

test('fraction entry and exact arithmetic reuse the expression precedence', () => {
  close(evaluate('2 1/3 + 1/6'), 2.5);
  close(evaluate('-2 1/3'), -7/3);
  assert.equal(evaluateFraction('2 1/3 + 1/6'), '5/2');
  assert.equal(evaluateFraction('2 1/3 + 1/6', { mixed: true }), '2 1/2');
  assert.equal(evaluateFraction('-(1/3+1/7)/(2/5)'), '-25/21');
  assert.equal(evaluateFraction('0.1+0.2'), '3/10');
  assert.equal(evaluateFraction('9007199254740993/9007199254740992'), '9007199254740993/9007199254740992');
  assert.equal(evaluateFraction('1e-12'), '1/1000000000000');
  assert.equal(evaluateFraction('6/2(1+2)'), '1');
  assert.equal(evaluateFraction('frac(1,3)+frac(1,6)'), '1/2');
  assert.equal(evaluateFraction('Ans+1/6', { ans: 1/3 }), null);
  assert.equal(evaluateFraction('A/3', { variables: { A: 2 } }), '2/3');
  assert.equal(evaluateFraction('sqrt(2)'), null);
  assert.equal(toFraction(-7/3, 1000000, { mixed: true }), '-2 1/3');
  for (const input of ['1/0', '2 1/0', 'sin(30)+missing', 'sqrt(-1)', '(1+2']) assert.throws(() => evaluateFraction(input));
  assert.throws(() => evaluateFraction('2^1000000'), /large/);
});

test('percent contexts, arbitrary logarithms, and display-aware Rnd behave explicitly', () => {
  close(evaluate('200+10%'), 220); close(evaluate('200-(10%)'), 180);
  close(evaluate('200*10%'), 20); close(evaluate('percent(660,880)'), 75);
  close(evaluate('200+10%+5%'), 231); close(evaluate('sin(30)+10%'), .55);
  for (const [input, expected] of [['1500*12%',180], ['660/880%',75], ['300+500%',160], ['46-40%',15], ['(40+6)-(20*2)%',15], ['300+(-500)%',40]]) close(evaluate(input,{hardwarePercent:true}),expected);
  for (const [input, sign, expected] of [['(2500*15%)','+',2875], ['3500*25%','-',2625]]) {
    let base;
    const value = evaluate(input,{hardwarePercent:true,onPercent:amount=>{base=amount;}});
    close(evaluate('A'+sign+'B',{variables:{A:base,B:value}}),expected);
  }
  let percentageBase;
  evaluate('sqrt(2500*16%)',{hardwarePercent:true,onPercent:base=>{percentageBase=base;}});
  assert.equal(percentageBase,null);
  assert.throws(() => evaluate('46-0%',{hardwarePercent:true}), /zero/);
  close(evaluate('log(8,2)'), 3);
  close(evaluate('rnd(10/3)*3', { notation: 'fix', digits: 3 }), 9.999);
  close(evaluate('rnd(12345)', { notation: 'sci', precision: 3 }), 12300);
  close(evaluate('rnd(1/3)', { notation: 'norm1' }), .3333333333);
  for (const input of ['log(8,1)', 'log(8,-2)', 'percent(1,0)', 'log(8,2,3)']) assert.throws(() => evaluate(input));
});

test('angle suffixes, DMS and coordinate conversions honor all angle units', () => {
  close(evaluate('sin(30°)', { angle: 'RAD' }), .5);
  close(evaluate('sin((pi/2)r)', { angle: 'DEG' }), 1);
  close(evaluate('100g'), 90);
  close(evaluate('12°30\'15"+0°29\'45"'), 13);
  close(evaluate('dms(-12,30,0)'), -12.5);
  assert.equal(formatDMS(-12.5), '−12°30′0″');
  assert.equal(formatDMS(Math.PI / 2, { angle: 'RAD' }), '90°0′0″');
  assert.equal(formatDMS(1 + 59/60 + 59.9999999/3600), '2°0′0″');
  assert.deepEqual(coordinates('pol', 3, 4).map(x => Number(x.toFixed(8))), [5, 53.13010235]);
  assert.deepEqual(coordinates('rec', 5, 100, 'GRAD'), [0, 5]);
  const seen = [];
  assert.equal(evaluate('Pol(3,4)', { onCoordinates: (...args) => seen.push(args) }), 5);
  assert.equal(seen[0][0], 'pol'); close(seen[0][2], 53.13010235415598);
  close(evaluate('Rec(5,60)'), 2.5);
  complexClose(evaluate('5∠30', { complex: true }), 5*Math.sqrt(3)/2, 2.5);
  assert.throws(() => evaluate('dms(2,60,0)'));
  assert.throws(() => evaluate('Pol(0,0)'), /undefined/);
});

test('summation scopes x, shares limits, and passes lazy expressions to calculus hooks', () => {
  assert.equal(evaluate('sum(x^2,1,10)'), 385);
  assert.equal(evaluate('sum(x,5,1,-2)'), 9);
  assert.equal(evaluate('sum(sum(x,1,2)+x,1,2)+x', { variables: { x: 10 } }), 19);
  const lazyFunctions = { sample: (body, [point], options) => evaluate(body, { ...options, variables: { ...options.variables, x: point } }) };
  assert.equal(evaluate('sum(sample(x^2,x),1,3)', { lazyFunctions }), 14);
  assert.equal(evaluate('sample(1,5*x;2)', { decimalComma: true, lazyFunctions }), 3);
  let work = 0;
  assert.equal(evaluate('sum(x,1,4)', { consumeWork: () => work++ }), 10);
  assert.equal(work, 4);
  for (const input of ['sum(x,1,10001)', 'sum(x,1,2,0)', 'sum(x,2,1)', 'sum(x,0.5,2)', 'sum(sum(x,1,100),1,101)']) assert.throws(() => evaluate(input));
});

test('register adjacency, SI symbols, and regional input remain unambiguous', () => {
  close(evaluate('2AX+3BY+C+E-e', { variables: { A: 2, B: 3, C: 4, E: 10, X: 5, Y: 6 } }), 88-Math.E);
  complexClose(evaluate('A+Bi', { complex: true, variables: { A: 2, B: 3 } }), 2, 3);
  assert.equal(evaluate('2M', { memory: 3 }), 6);
  assert.equal(evaluate('2M+3m+4μ', { engineeringSymbols: true }), 2000000.003004);
  assert.equal(evaluate('2*M', { memory: 3, engineeringSymbols: true }), 6);
  assert.equal(evaluate('log(8;2)+1,5', { decimalComma: true }), 4.5);
  assert.equal(countSteps('sin(30)+2AX'), 8);
});

test('FIX SCI Norm engineering regional and complex result settings retain full values', () => {
  assert.equal(formatNumber(10/3, { notation: 'fix', digits: 3 }), '3.333');
  assert.equal(formatNumber(0, { notation: 'fix', digits: 2 }), '0.00');
  assert.equal(formatNumber(2, { notation: 'sci', precision: 3 }), '2.00e+0');
  assert.equal(formatNumber(.001, { notation: 'norm1' }), '1e-3');
  assert.equal(formatNumber(.001, { notation: 'norm2' }), '0.001');
  assert.equal(formatNumber(1e10, { notation: 'norm2' }), '1e+10');
  assert.equal(formatNumber(9999999999.9, { notation: 'norm2' }), '1e+10');
  assert.equal(formatNumber(12345, { notation: 'eng', engineeringShift: 1 }), '0.012345e+6');
  assert.equal(formatNumber(.0000012, { engineeringSymbols: true }), '1.2 μ');
  assert.equal(formatNumber(12345.5, { decimalComma: true, grouping: true }), '12.345,5');
  assert.equal(formatNumber({re:3,im:4}, { complexFormat: 'polar', precision: 8 }), '5 ∠ 53.130102°');
  assert.equal(formatNumber({re:3,im:4}, { complexFormat: 'real' }), '3');
  assert.equal(formatNumber({re:3,im:4}, { complexFormat: 'imag' }), '4');
  assert.equal(formatNumber(0, { complexFormat: 'polar' }), '0 ∠ 0°');
});

test('trig input and inverse output honor DEG, RAD, and GRAD', () => {
  close(evaluate('sin(30)'), .5);
  close(evaluate('sin(pi/6)', { angle: 'RAD' }), .5);
  close(evaluate('sin(100)', { angle: 'GRAD' }), 1);
  close(evaluate('asin(0.5)'), 30);
  close(evaluate('acos(0)', { angle: 'GRAD' }), 100);
  close(evaluate('atan(1)', { angle: 'RAD' }), Math.PI / 4);
  assert.equal(evaluate('sin(180)'), 0);
  assert.equal(evaluate('cos(pi/2)', { angle: 'RAD' }), 0);
  assert.throws(() => evaluate('tan(90)'), /undefined/);
  assert.throws(() => evaluate('tan(pi/2)', { angle: 'RAD' }), /undefined/);
  assert.throws(() => evaluate('sin(1)', { angle: 'INVALID' }), /DEG/);
  assert.ok(evaluate('sin(1e-20)', { angle: 'RAD' }) > 0);
});

test('scientific functions, roots, and combinatorics produce independently known results', () => {
  for (const [expression, expected] of [
    ['log(1000)', 3], ['ln(e)', 1], ['exp(0)', 1], ['sqrt(81)', 9],
    ['cbrt(-27)', -3], ['root(-32,5)', -2], ['root(16,4)', 2],
    ['3ⁿ√27', 3], ['(1+2)ⁿ√(-8)', -2], ['(-3)ⁿ√(-8)', -.5],
    ['2+3ⁿ√27*4', 14], ['2^3ⁿ√64', 16],
    ['abs(-7)', 7], ['sinh(0)', 0], ['cosh(0)', 1], ['tanh(0)', 0],
    ['asinh(0)', 0], ['acosh(1)', 0], ['atanh(0)', 0], ['floor(2.8)', 2],
    ['ceil(-2.8)', -2], ['round(2.4)', 2], ['mod(17,5)', 2],
    ['nCr(5,2)', 10], ['5 nCr 2', 10], ['nPr(5,2)', 20], ['5 nPr 2', 20],
    ['10 nCr 0', 1], ['fact(5)', 120], ['min(3,-2)', -2], ['max(3,-2)', 3],
  ]) close(evaluate(expression), expected);
  assert.equal(evaluateFraction('3ⁿ√27'), null);
  assert.throws(() => evaluateFraction('0ⁿ√27'), /degree cannot be zero/);
  assert.equal(evaluate('sample(3ⁿ√27,0)', { lazyFunctions: { sample: body => evaluate(body) } }), 3);
  const random = evaluate('rand()');
  assert.ok(random >= 0 && random < 1);
});

test('Ans, independent memory, and variables retain their numeric values', () => {
  assert.equal(evaluate('Ans + M + A', { ans: 1.25, memory: 2, variables: { A: 3 } }), 6.25);
  assert.equal(evaluate('Ans'), 0);
  assert.throws(() => evaluate('x'), /Unknown/);
  assert.throws(() => evaluate('Ans', { ans: Infinity }), /numeric range/);
  assert.throws(() => evaluate('M', { memory: { re: 1, im: 2 } }), /complex mode/);
});

test('complex arithmetic, principal square roots, and polar functions work', () => {
  const options = { complex: true };
  complexClose(evaluate('(2+6i)/(2i)', options), 3, -1);
  complexClose(evaluate('(1+i)^2', options), 0, 2);
  assert.equal(evaluate('i^2', options), -1);
  assert.equal(evaluate('exp(i*pi)', options), -1);
  complexClose(evaluate('sqrt(-9)', options), 0, 3);
  complexClose(evaluate('sqrt(3+4i)', options), 2, 1);
  complexClose(evaluate('conj(2+3i)', options), 2, -3);
  close(evaluate('abs(3+4i)', options), 5);
  close(evaluate('arg(1+i)', options), 45);
  close(evaluate('arg(-1)', options), 180);
  close(evaluate('re(3+4i) + im(3+4i)', options), 7);
  complexClose(evaluate('polar(sqrt(2),45)', options), 1, 1);
  complexClose(evaluate('polar(2,100)', { ...options, angle: 'GRAD' }), 0, 2);
  complexClose(evaluate('ln(-1)', options), 0, Math.PI);
  complexClose(evaluate('(-1)^0.5', options), 0, 1);
  close(evaluate('(1e300+1e300i)/(1e300+1e300i)', options), 1);
  complexClose(evaluate('Ans+1', { ...options, ans: { re: 2, im: -3 } }), 3, -3);
});

test('domain and numeric-range errors are explicit', () => {
  for (const expression of [
    '1/0', 'log(0)', 'ln(-2)', 'sqrt(-1)', '(-1)^0.5', '(-1)!', '1.2!',
    '171!', 'asin(2)', 'acos(-2)', 'acosh(0)', 'atanh(1)', 'mod(1,0)',
    'nCr(2,3)', 'nCr(3.1,1)', 'nPr(-1,1)', 'root(1,0)', '0^0', '0^-1',
    'exp(1000)', '1e999', '1e308*10', 'i',
  ]) assert.throws(() => evaluate(expression), Error, expression);
  for (const expression of ['1/(i-i)', 'arg(0)', 'sin(i)', 'polar(-1,30)', 'ln(0)']) {
    assert.throws(() => evaluate(expression, { complex: true }), Error, expression);
  }
});

test('strict numerical evaluation rejects underflow without rejecting actual zeros', () => {
  const strict = { rejectUnderflow: true };
  for (const expression of ['exp(-1000)', '10^-400', '1e-200*1e-200', '1e-200/1e200', 'frac(1e-200,1e200)', '1e-400', '1e-323%', '1e-200²']) {
    assert.equal(evaluate(expression), 0, expression);
    assert.throws(() => evaluate(expression, strict), /underflow/, expression);
  }
  for (const expression of ['0*1e-200', '0/1e200', '0^2', 'exp(0)-1', '0e-400']) assert.equal(evaluate(expression, strict), 0, expression);
  assert.equal(evaluate('5e-324/1', strict), Number.MIN_VALUE);
  assert.throws(() => evaluate('exp(-1e9*(X-.001)^2)', { ...strict, variables: { X: .001864 } }), /underflow/);
});

test('malformed expressions and code-like input are never evaluated', () => {
  for (const expression of [
    '', ' ', '1+', '(1+2', '1+2)', '()', '2 3', '1.2.3', '1e-',
    'sin()', 'sin(1,2)', 'nCr(1)', 'nCr(1,2,3)', 'log(2,)',
    'unknown(3)', 'globalThis', 'process.exit()', 'constructor.constructor("return 7")()',
    '[1,2]', '1;2', '1/*comment*/2',
  ]) assert.throws(() => evaluate(expression), Error, expression);
});

test('resource limits reject deeply nested or excessive input', () => {
  assert.throws(() => evaluate('('.repeat(110) + '1' + ')'.repeat(110)), /deeply/);
  assert.throws(() => evaluate('1+'.repeat(800) + '1'), /too many/);
  assert.throws(() => evaluate('1'.repeat(4097)), /characters/);
  assert.throws(() => evaluate('nCr(100000,50000)'), /too large/);
});

test('display formatting suppresses roundoff without erasing small values', () => {
  assert.equal(formatNumber(0.1 + 0.2), '0.3');
  assert.equal(formatNumber(-0), '0');
  assert.equal(formatNumber(1e-20), '1e-20');
  assert.equal(formatNumber(12345, { notation: 'sci' }), '1.2345e+4');
  assert.equal(formatNumber(12345, { notation: 'eng' }), '12.345e+3');
  assert.equal(formatNumber(.00000123, { notation: 'eng' }), '1.23e-6');
  assert.equal(formatNumber({ re: 3, im: -1 }), '3 − i');
  assert.equal(formatNumber({ re: 0, im: 1 }), 'i');
  assert.equal(formatNumber({ re: 0, im: -2 }), '−2i');
  assert.ok(formatNumber(Number.MIN_VALUE, { notation: 'eng' }).includes('e-324'));
  assert.throws(() => formatNumber(Infinity), /numeric range/);
});

test('fractions are bounded and do not turn nonzero small values into zero', () => {
  assert.deepEqual([
    toFraction(evaluateFraction('0.1^309'), 1000000, { mixed: true }),
    toFraction(evaluateFraction('0.1^4095'), 1000000, { mixed: true }),
    toFraction('-7/3', 1000000, { mixed: true }), toFraction('-2 1/3'),
  ], [`1/${10n ** 309n}`, `1/${10n ** 4095n}`, '-2 1/3', '-7/3']);
  assert.equal(toFraction(2 / 3 + 1 / 5), '13/15');
  assert.equal(toFraction(.1 + .2), '3/10');
  assert.equal(toFraction(-1.25), '-5/4');
  assert.equal(toFraction(5), '5');
  assert.equal(toFraction(0), '0');
  assert.equal(toFraction(1e-12), null);
  assert.equal(toFraction(1 / 7, 6), null);
  assert.equal(toFraction(Infinity), null);
  assert.equal(toFraction({ re: 1, im: 2 }), null);
});
