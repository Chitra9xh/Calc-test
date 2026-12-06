import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDataRecords, parseDataset, statistics, linearRegression, regression, regressionPredict, normalizedVariate, normalDistribution, convertBase, solvePolynomial, solveLinearSystem, derivative, integrate } from '../src/advanced.js';

function close(actual, expected, tolerance = 1e-9) {
  assert.ok(Math.abs(actual - expected) <= tolerance * Math.max(1, Math.abs(expected)), `Expected ${actual} to be near ${expected}`);
}

test('dataset parsing distinguishes frequencies from separators and bounds expanded data', () => {
  assert.deepEqual(parseDataset(' 1, -2.5, .3\n4e2  +5 '), [1, -2.5, .3, 400, 5]);
  assert.deepEqual(parseDataset('5;3 -2 ; 2, 4'), [5,5,5,-2,-2,4]);
  assert.deepEqual(parseDataRecords('5;3,4'), [{value:5,frequency:3},{value:4,frequency:1}]);
  assert.equal(statistics(parseDataset('5;3')).count, 3);
  for (const input of ['', ' ', '1,,2', '1, ;2', ',1', '1;', '1;0', '1;-2', '1;1.5', '1;2;3', '1foo', '1e', 'Infinity', 'NaN', '0xFF', '1e999']) assert.throws(() => parseDataset(input));
  assert.throws(() => parseDataset(Array(5001).fill('1').join(',')), /5000/);
  assert.throws(() => parseDataset('1;5000,2'), /5000/);
  assert.equal(parseDataset('1;5000').length, 5000);
});

test('statistics match the independent fx-100MS worked example', () => {
  const stats = statistics([55,54,51,55,53,53,54,52]);
  assert.equal(stats.count, 8);
  assert.equal(stats.sum, 427);
  assert.equal(stats.sumSquares, 22805);
  assert.equal(stats.mean, 53.375);
  assert.equal(stats.median, 53.5);
  assert.equal(stats.min, 51);
  assert.equal(stats.max, 55);
  close(stats.populationStdDev, 1.3169567191065923);
  close(stats.sampleStdDev, 1.407885953173359);
});

test('statistics keep small spread on a large offset and handle a singleton', () => {
  const stats = statistics([1e12 + 1, 1e12 + 2, 1e12 + 3]);
  assert.equal(stats.mean, 1e12 + 2);
  close(stats.populationStdDev, Math.sqrt(2/3));
  assert.equal(stats.sampleStdDev, 1);
  const singleton = statistics([7]);
  assert.equal(singleton.populationStdDev, 0);
  assert.equal(singleton.sampleStdDev, null);
  assert.throws(() => statistics([]));
  assert.throws(() => statistics([1, NaN]));
  assert.throws(() => statistics([1e308,1e308]), /range/);
});

test('linear regression returns slope, intercept, correlation, and R squared', () => {
  assert.deepEqual(linearRegression([1,2,3], [3,5,7]), { slope:2, intercept:1, correlation:1, rSquared:1 });
  const negative = linearRegression([1,2,3,4], [8,6,4,2]);
  close(negative.slope, -2);
  close(negative.intercept, 10);
  assert.equal(negative.correlation, -1);
  assert.deepEqual(linearRegression([1,2,3], [4,4,4]), { slope:0, intercept:4, correlation:null, rSquared:null });
  assert.throws(() => linearRegression([1,1], [2,3]), /different X/);
  assert.throws(() => linearRegression([1,2], [3]), /same number/);
  assert.throws(() => linearRegression([1], [3]), /two pairs/);
});

test('six regressions recover known models, full summaries, and forward/inverse predictions', () => {
  const cases = [
    ['linear', [1,2,3], [3,5,7], 1,2],
    ['logarithmic', [1,Math.E,Math.E**2], [1,3,5], 1,2],
    ['exponential', [0,1,2], [2,2*Math.E,2*Math.E**2], 2,1],
    ['power', [1,2,3], [2,8,18], 2,2],
    ['inverse', [1,2,4], [5,3,2], 1,4],
    ['quadratic', [-2,-1,0,1,2], [9,2,1,6,17], 1,2],
  ];
  for (const [model,xs,ys,A,B] of cases) {
    const fit = regression(xs,ys,model);
    close(fit.A,A); close(fit.B,B);
    assert.equal(fit.count,xs.length);
    close(fit.sumX,xs.reduce((a,b) => a+b)); close(fit.sumY,ys.reduce((a,b) => a+b));
    close(fit.sumXX,xs.reduce((a,b) => a+b*b,0)); close(fit.sumYY,ys.reduce((a,b) => a+b*b,0));
    close(fit.sumXY,xs.reduce((a,b,i) => a+b*ys[i],0));
    close(fit.meanX,statistics(xs).mean); close(fit.meanY,statistics(ys).mean);
    close(fit.populationStdDevX,statistics(xs).populationStdDev); close(fit.sampleStdDevY,statistics(ys).sampleStdDev);
    close(regressionPredict(fit,xs[1]),ys[1]);
    assert.ok(regressionPredict(fit,ys[1],'x').some(x => Math.abs(x-xs[1]) < 1e-8));
    if (model !== 'quadratic') close(Math.abs(fit.correlation),1);
    else { close(fit.C,3); assert.equal(fit.sumXXX,0); assert.equal(fit.sumXXXX,34); assert.equal(fit.sumXXY,112); }
  }
  // Independent worked examples from CASIO's REG manual.
  const line = regression([10,15,20,25,30],[1003,1005,1010,1011,1014]);
  close(line.A,997.4); close(line.B,.56); close(line.correlation,.982607368);
  close(regressionPredict(line,-5),994.6); close(regressionPredict(line,1000,'x')[0],4.642857143);
  const quad = regression([29,50,74,103,118],[1.6,23.5,38,46.4,48],'quadratic');
  close(quad.A,-35.59856934); close(quad.B,1.495939413); close(quad.C,-.00671629667);
  close(regressionPredict(quad,16),-13.38291067);
  [47.14556728,175.5872105].forEach((x,i) => close(regressionPredict(quad,20,'x')[i],x));
});

test('regression handles model domains, constant/singular data, and offset quadratic predictions', () => {
  assert.equal(regression([2],[3],'linear',{summaryOnly:true}).sumXY,6);
  assert.equal(regression([2,2],[3,4],'linear',{summaryOnly:true}).meanX,2);
  for (const [model,x,y] of [['logarithmic',[0,1],[1,2]],['power',[1,2],[0,2]],['exponential',[1,2],[-1,2]],['inverse',[0,1],[1,2]],['quadratic',[1,1,2],[1,2,3]]]) {
    assert.throws(() => regression(x,y,model));
  }
  assert.throws(() => regression([1,2],[2,3],'cubic'));
  assert.throws(() => regression([1,2],[2]));
  const constant = regression([1,2,3],[4,4,4]);
  assert.equal(constant.correlation,null);
  assert.throws(() => regressionPredict(constant,4,'x'),/Every/);
  assert.throws(() => regressionPredict(constant,5,'x'),/no X/);
  const parabola = regression([-1,0,1],[1,0,1],'quadratic');
  assert.deepEqual(regressionPredict(parabola,-1,'x'),[]);
  const shifted = regression([1e12-2,1e12-1,1e12,1e12+1,1e12+2],[9,2,1,6,17],'quadratic');
  close(regressionPredict(shifted,1e12+1),6);
  assert.throws(() => regressionPredict(shifted,Infinity));
});

test('normal distribution uses CASIO P/Q/R conventions and preserves small tails', () => {
  assert.deepEqual(normalDistribution(0),{P:.5,Q:0,R:.5});
  close(normalizedVariate(53,[55,54,51,55,53,53,54,52]),-.2847473987257497);
  close(normalDistribution(-.28).P,.3897387524442028,1e-11);
  close(normalDistribution(1.96).P,.9750021048517795,1e-10);
  assert.ok(Math.abs(normalDistribution(8).R / 6.22096057427178e-16 - 1) < 1e-8);
  for (const t of [-5,-1,.5,3]) {
    const p=normalDistribution(t), opposite=normalDistribution(-t);
    close(p.P+p.R,1); close(p.P,opposite.R); close(p.Q,-opposite.Q);
  }
  assert.equal(normalDistribution(1e308).R,0);
  close(normalDistribution(1e-12).Q,1e-12/Math.sqrt(2*Math.PI),1e-25);
  assert.doesNotThrow(() => normalDistribution(Number.MIN_VALUE));
  assert.throws(() => normalDistribution(Infinity));
  assert.throws(() => normalizedVariate(1,[2,2]));
});

test('BASE uses signed widths, two’s complement, and independent conversion overflows', () => {
  assert.deepEqual(convertBase('45', 10), { binary:'101101', octal:'55', decimal:'45', hex:'2D' });
  assert.equal(convertBase('-ff', 16).decimal, '-255');
  assert.equal(convertBase('+000', 10).binary, '0');
  assert.deepEqual(convertBase('-1', 10), { binary:'1111111111', octal:'7777777777', decimal:'-1', hex:'FFFFFFFF' });
  for (const [text, base, value] of [['1000000000',2,-512],['4000000000',8,-536870912],['80000000',16,-2147483648]]) {
    assert.equal(convertBase(text,base).decimal, String(value));
  }
  assert.equal(convertBase('2147483647',10).binary, 'Overflow');
  assert.equal(convertBase('-2147483648',10).hex, '80000000');
  for (const [value, base] of [['512',2],['d512',2],['d-513',2],['8000000000',8],['100000000',16],['2147483648',10],['-2147483649',10]]) assert.throws(() => convertBase(value,base));
});

test('BASE expressions match manual arithmetic, mixed bases, and logical examples', () => {
  for (const [expression, base, result] of [
    ['10111+11010',2,'49'], ['7+1',8,'8'], ['1F+1',16,'32'],
    ['d10+h10+b10+o10',10,'36'], ['h FF + d 1',10,'256'], ['hFFFFFFFF+1',10,'0'],
    ['1010 and 1100',2,'8'], ['1011 or 11010',2,'27'], ['1010 xor 1100',2,'6'],
    ['1111 xnor 101',2,'-11'], ['Not(1010)',2,'-11'], ['Neg(101101)',2,'-45'],
    ['1 or 2 and 0',10,'1'], ['(1 or 2) and 0',10,'0'], ['1 or 2 xor 3',10,'0'],
    ['2+3*4',10,'14'], ['-7/2',10,'-3'], ['12.9',10,'12'], ['hA.F + d.9',10,'10'],
    ['Neg(1000000000)',2,'-512'], ['Neg(-2147483648)',10,'-2147483648'],
  ]) assert.equal(convertBase(expression,base).decimal, result, expression);
});

test('BASE rejects invalid syntax, unsupported functions, overflow, and unbounded work', () => {
  for (const [value, base] of [['102',2],['8',8],['FG',16],['12abc',10],['0xff',16],['1e3',10],['',10],['-',10],['1 2',10],['sin(1)',10],['1/0',10],['1+',10],['(1+2',10],['1+2)',10],['2147483647+1',10],['2147483648-1',10],['d-2147483649',10],['b102',10],['.'.repeat(4097),10],['('.repeat(65)+'1'+')'.repeat(65),10]]) assert.throws(() => convertBase(value,base), undefined, value);
  assert.throws(() => convertBase('1',3));
});

test('quadratic solver handles real, complex, repeated, and linear equations', () => {
  const ordinary = solvePolynomial([1,-3,2]);
  close(ordinary[0].re, 1); close(ordinary[1].re, 2);
  ordinary.forEach((value) => assert.equal(value.im,0));
  const complex = solvePolynomial([8,-4,5]);
  close(complex[0].re, .25); close(complex[0].im, -.75);
  close(complex[1].re, .25); close(complex[1].im, .75);
  const repeated = solvePolynomial([1,-2,1]);
  repeated.forEach((r) => { close(r.re,1); assert.equal(r.im,0); });
  assert.deepEqual(solvePolynomial([0,0,2,-4]), [{re:2,im:0}]);
  assert.throws(() => solvePolynomial([0,0,0]), /Every value/);
  assert.throws(() => solvePolynomial([0,0,2]), /no solution/);
});

test('quadratic solver preserves a small root and is invariant to coefficient scaling', () => {
  const roots = solvePolynomial([1,1e12,1]);
  close(roots[0].re, -1e12);
  assert.ok(Math.abs(roots[1].re / -1e-12 - 1) < 1e-12);
  for (const factor of [1e-200, 1e200]) {
    const result = solvePolynomial([factor,-3*factor,2*factor]);
    close(result[0].re,1); close(result[1].re,2);
  }
});

test('cubic solver finds three real roots and the complex cube roots of one', () => {
  const real = solvePolynomial([1,-2,-1,2]);
  [-1,1,2].forEach((expected,i) => { close(real[i].re,expected); assert.equal(real[i].im,0); });
  const roots = solvePolynomial([1,0,0,-1]);
  close(roots[0].re,-.5); close(roots[0].im,-Math.sqrt(3)/2);
  close(roots[1].re,-.5); close(roots[1].im,Math.sqrt(3)/2);
  close(roots[2].re,1); assert.equal(roots[2].im,0);
  const triple = solvePolynomial([1,-3,3,-1]);
  triple.forEach((value) => { close(value.re,1,1e-7); assert.equal(value.im,0); });
});

test('cubic solver is invariant to very small or large common coefficient scaling', () => {
  for (const factor of [1e-200, 1e200]) {
    const roots = solvePolynomial([factor,-6*factor,11*factor,-6*factor]);
    [1,2,3].forEach((expected,i) => close(roots[i].re,expected,1e-8));
  }
  const withZero = solvePolynomial([1,-3,2,0]);
  [0,1,2].forEach((expected,i) => close(withZero[i].re,expected));
  assert.throws(() => solvePolynomial([1,Infinity,2]));
});

test('cubic solver retains smaller roots next to a dominant real root', () => {
  const roots = solvePolynomial([1,1e200,1,1]);
  close(roots[0].re,-1e200);
  assert.ok(Math.abs(roots[1].im / -1e-100 - 1) < 1e-10);
  assert.ok(Math.abs(roots[2].im / 1e-100 - 1) < 1e-10);
});

test('linear systems use pivoting and report singular systems', () => {
  assert.deepEqual(solveLinearSystem([[0,2],[1,1]],[4,3]), [1,2]);
  const result = solveLinearSystem([[2,1,-1],[-3,-1,2],[-2,1,2]], [8,-11,-3]);
  [2,3,-1].forEach((expected,i) => close(result[i],expected));
  const scaled = solveLinearSystem([[2e-200,1e-200],[1e200,-1e200]],[5e-200,1e200]);
  close(scaled[0],2); close(scaled[1],1);
  assert.throws(() => solveLinearSystem([[1,2],[2,4]],[3,6]), /singular/);
  assert.throws(() => solveLinearSystem([[0,0],[1,2]],[0,3]), /unique/);
  assert.throws(() => solveLinearSystem([[1,2],[2]],[3,4]));
});

test('numerical derivatives match analytic results and reject undefined derivatives', () => {
  close(derivative((x) => x*x,3),6,1e-7);
  close(derivative(Math.sin,0),1,1e-7);
  close(derivative(Math.exp,1),Math.E,1e-7);
  close(derivative((x) => x*x*x,-2),12,1e-7);
  close(derivative(() => 9,2),0);
  assert.throws(() => derivative(Math.abs,0), /did not converge/);
  assert.throws(() => derivative(Math.sqrt,0), /finite and real/);
  assert.throws(() => derivative(() => ({re:1,im:1}),0), /finite and real/);
});

test('adaptive integration handles analytic examples, reversed bounds, and domains', () => {
  close(integrate((x) => x*x,0,3),9,1e-10);
  close(integrate(Math.sin,0,Math.PI),2,1e-9);
  close(integrate(Math.exp,0,1),Math.E-1,1e-9);
  close(integrate((x) => 1/(1+x*x),0,1),Math.PI/4,1e-9);
  close(integrate((x) => Math.cos(64*Math.PI*x),0,1),0,1e-9);
  close(integrate((x) => x*x,3,0),-9,1e-10);
  assert.equal(integrate(() => {throw new Error('not sampled');},2,2),0);
  assert.throws(() => integrate((x) => 1/x,-1,1), /finite and real/);
  assert.throws(() => integrate(Math.sqrt,-1,1), /finite and real/);
  assert.throws(() => integrate(Math.sin,0,Infinity), /finite/);
});
