import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, formatNumber, toFraction } from '../src/engine.js';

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

test('implicit multiplication is explicit-precedence, left-associative multiplication', () => {
  close(evaluate('2(3+4)'), 14);
  close(evaluate('(2+1)(4+2)'), 18);
  close(evaluate('2π'), 2 * Math.PI);
  close(evaluate('6/2(1+2)'), 9);
  close(evaluate('sin(30)cos(60)'), .25);
  close(evaluate('2x + x(3)', { variables: { x: 4 } }), 20);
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
    ['abs(-7)', 7], ['sinh(0)', 0], ['cosh(0)', 1], ['tanh(0)', 0],
    ['asinh(0)', 0], ['acosh(1)', 0], ['atanh(0)', 0], ['floor(2.8)', 2],
    ['ceil(-2.8)', -2], ['round(2.4)', 2], ['mod(17,5)', 2],
    ['nCr(5,2)', 10], ['5 nCr 2', 10], ['nPr(5,2)', 20], ['5 nPr 2', 20],
    ['10 nCr 0', 1], ['fact(5)', 120], ['min(3,-2)', -2], ['max(3,-2)', 3],
  ]) close(evaluate(expression), expected);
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

test('malformed expressions and code-like input are never evaluated', () => {
  for (const expression of [
    '', ' ', '1+', '(1+2', '1+2)', '()', '2 3', '1.2.3', '1e-',
    'sin 30', 'sin()', 'sin(1,2)', 'nCr(1)', 'nCr(1,2,3)', 'log(2,)',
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
