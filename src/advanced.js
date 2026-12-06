/** Numerical tools for the 100MS workspace. All functions are side-effect free. */
import { evaluate, isFunctionName } from './engine.js';

const MAX_DATA_POINTS = 5000;
const NUMBER_TOKEN = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;

function requireFinite(value, label = 'Value') {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`${label} must be a finite number.`);
  }
  return value;
}

function finiteResult(value, message = 'The result is outside the supported numerical range.') {
  if (!Number.isFinite(value)) throw new Error(message);
  return Object.is(value, -0) ? 0 : value;
}

function validateDataset(values, label = 'Dataset') {
  if (!Array.isArray(values) || values.length === 0) throw new Error(`${label} cannot be empty.`);
  if (values.length > MAX_DATA_POINTS) throw new Error(`Use at most ${MAX_DATA_POINTS} data points.`);
  values.forEach((value) => requireFinite(value, 'Every data point'));
}

/** Compensated summation preserves small contributions to ordinary finite sums. */
function sum(values) {
  let total = 0;
  let correction = 0;
  for (const value of values) {
    const next = total + value;
    correction += Math.abs(total) >= Math.abs(value) ? (total - next) + value : (value - next) + total;
    total = next;
  }
  return finiteResult(total + correction);
}

export function parseDataRecords(text) {
  if (typeof text !== 'string' || !text.trim()) throw new Error('Enter at least one number.');
  const trimmed = text.trim();
  if (trimmed.length > 100000) throw new Error('The dataset text is too long.');
  if (/^,|,$|,\s*,/.test(trimmed)) throw new Error('A data value is missing between separators.');
  const tokens = trimmed.replace(/\s*;\s*/g, ';').split(/[,\s]+/);
  if (tokens.length > MAX_DATA_POINTS) throw new Error(`Use at most ${MAX_DATA_POINTS} data points.`);
  let count = 0;
  return tokens.map((token) => {
    const [value, frequency = '1', extra] = token.split(';');
    if (!NUMBER_TOKEN.test(value) || extra !== undefined) throw new Error(`“${token.slice(0,24)}” is not a valid value;frequency record.`);
    if (!/^\d+$/.test(frequency) || Number(frequency) < 1) throw new Error('Frequency must be a positive whole number.');
    count += Number(frequency);
    if (count > MAX_DATA_POINTS) throw new Error(`Use at most ${MAX_DATA_POINTS} data points, including frequencies.`);
    return { value: requireFinite(Number(value), 'Every data point'), frequency: Number(frequency) };
  });
}

export function parseDataset(text) {
  // Ponytail: expand at most 5,000 observations to reuse every statistic; use weighted sums if this ceiling grows.
  return parseDataRecords(text).flatMap(({ value, frequency }) => Array(frequency).fill(value));
}

export function statistics(values) {
  validateDataset(values);
  const count = values.length;
  const total = sum(values);
  const mean = total / count;
  const deviations = values.map((value) => value - mean);
  const deviationScale = Math.max(...deviations.map(Math.abs));
  const normalizedSquares = deviationScale === 0 ? 0 : sum(deviations.map((value) => (value / deviationScale) ** 2));
  const populationStdDev = deviationScale === 0 ? 0 : finiteResult(deviationScale * Math.sqrt(normalizedSquares / count));
  const sampleStdDev = count < 2 ? null : deviationScale === 0 ? 0 : finiteResult(deviationScale * Math.sqrt(normalizedSquares / (count - 1)));
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(count / 2);
  const median = count % 2 ? sorted[middle] : sorted[middle - 1] / 2 + sorted[middle] / 2;
  return {
    count, sum: total, sumSquares: sum(values.map((value) => finiteResult(value * value))),
    mean, median, min: sorted[0], max: sorted[count - 1], populationStdDev, sampleStdDev,
  };
}

export function linearRegression(xs, ys) {
  validateDataset(xs, 'X dataset');
  validateDataset(ys, 'Y dataset');
  if (xs.length !== ys.length) throw new Error('X and Y must have the same number of values.');
  if (xs.length < 2) throw new Error('Regression needs at least two pairs.');
  const meanX = sum(xs) / xs.length;
  const meanY = sum(ys) / ys.length;
  const dx = xs.map((x) => x - meanX);
  const dy = ys.map((y) => y - meanY);
  const scaleX = Math.max(...dx.map(Math.abs));
  const scaleY = Math.max(...dy.map(Math.abs));
  if (scaleX === 0) throw new Error('Regression needs at least two different X values.');
  const nx = dx.map((x) => x / scaleX);
  const ny = scaleY === 0 ? dy.map(() => 0) : dy.map((y) => y / scaleY);
  const xx = sum(nx.map((x) => x * x));
  const yy = sum(ny.map((y) => y * y));
  const xy = sum(nx.map((x, i) => x * ny[i]));
  const slope = finiteResult((scaleY / scaleX) * (xy / xx));
  const intercept = finiteResult(meanY - slope * meanX);
  const correlation = scaleY === 0 ? null : Math.max(-1, Math.min(1, xy / Math.sqrt(xx * yy)));
  return { slope, intercept, correlation, rSquared: correlation === null ? null : correlation * correlation };
}

const REGRESSION_MODELS = ['linear', 'logarithmic', 'exponential', 'power', 'inverse', 'quadratic'];

/** The six REG models, with summaries of the original (untransformed) observations. */
export function regression(xs, ys, model = 'linear', { summaryOnly = false } = {}) {
  if (!REGRESSION_MODELS.includes(model)) throw new Error('Choose one of the six regression models.');
  validateDataset(xs, 'X dataset'); validateDataset(ys, 'Y dataset');
  if (xs.length !== ys.length) throw new Error('X and Y must have the same number of values.');
  const x = statistics(xs), y = statistics(ys);
  const fit = {
    model, count: x.count, sumX: x.sum, sumXX: x.sumSquares, sumY: y.sum, sumYY: y.sumSquares,
    sumXY: sum(xs.map((value, i) => finiteResult(value * ys[i]))), meanX: x.mean, meanY: y.mean,
    populationStdDevX: x.populationStdDev, sampleStdDevX: x.sampleStdDev,
    populationStdDevY: y.populationStdDev, sampleStdDevY: y.sampleStdDev,
  };
  if (summaryOnly) return model === 'quadratic' ? { ...fit,
    sumXXX: sum(xs.map(value => finiteResult(value ** 3))),
    sumXXY: sum(xs.map((value,i) => finiteResult(value * value * ys[i]))),
    sumXXXX: sum(xs.map(value => finiteResult(value ** 4))),
  } : fit;
  if (model !== 'quadratic') {
    if (['logarithmic', 'power'].includes(model) && xs.some(value => value <= 0)) throw new Error('This model requires positive X values.');
    if (['exponential', 'power'].includes(model) && ys.some(value => value <= 0)) throw new Error('This model requires positive Y values.');
    if (model === 'inverse' && xs.includes(0)) throw new Error('Inverse regression requires nonzero X values.');
    const transformedX = xs.map(value => ['logarithmic', 'power'].includes(model) ? Math.log(value) : model === 'inverse' ? finiteResult(1 / value) : value);
    const transformedY = ys.map(value => ['exponential', 'power'].includes(model) ? Math.log(value) : value);
    const line = linearRegression(transformedX, transformedY);
    const A = ['exponential', 'power'].includes(model) ? finiteResult(Math.exp(line.intercept)) : line.intercept;
    if (A === 0 && ['exponential', 'power'].includes(model)) throw new Error('The regression coefficient is below the supported numerical range.');
    return { ...fit, A, B: line.slope, correlation: line.correlation, rSquared: line.rSquared };
  }
  if (new Set(xs).size < 3) throw new Error('Quadratic regression needs at least three different X values.');
  const scaleX = Math.max(...xs.map(value => Math.abs(value - x.mean)));
  const scaleY = Math.max(...ys.map(value => Math.abs(value - y.mean))) || 1;
  const z = xs.map(value => (value - x.mean) / scaleX), v = ys.map(value => (value - y.mean) / scaleY);
  const q = [], r = Array.from({ length: 3 }, () => [0, 0, 0]);
  // Centered/scaled QR avoids squaring the condition number as normal equations would.
  for (let column = 0; column < 3; column++) {
    let values = z.map(value => value ** column);
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < column; i++) {
      const projection = sum(values.map((value, j) => value * q[i][j]));
      r[i][column] += projection;
      values = values.map((value, j) => value - projection * q[i][j]);
    }
    const norm = Math.hypot(...values);
    if (norm <= 64 * Number.EPSILON * Math.sqrt(xs.length)) throw new Error('The quadratic fit is numerically singular.');
    r[column][column] = norm; q.push(values.map(value => value / norm));
  }
  const coefficients = q.map(values => sum(values.map((value, i) => value * v[i])));
  for (let i = 2; i >= 0; i--) {
    for (let j = i + 1; j < 3; j++) coefficients[i] -= r[i][j] * coefficients[j];
    coefficients[i] /= r[i][i];
  }
  const C = finiteResult((coefficients[2] * scaleY / scaleX) / scaleX);
  const B = finiteResult(coefficients[1] * scaleY / scaleX - 2 * C * x.mean);
  const A = finiteResult(y.mean + coefficients[0] * scaleY - x.mean * (B + C * x.mean));
  return { ...fit, A, B, C, correlation: null, rSquared: null, originX: x.mean, originY: y.mean, scaleX, scaleY, coefficients,
    sumXXX: sum(xs.map(value => finiteResult(value ** 3))),
    sumXXY: sum(xs.map((value, i) => finiteResult(value * value * ys[i]))),
    sumXXXX: sum(xs.map(value => finiteResult(value ** 4))),
  };
}

/** Predict y, or return all real x predictions (zero, one, or two). */
export function regressionPredict(fit, value, target = 'y') {
  requireFinite(value, 'Prediction input');
  if (!fit || !REGRESSION_MODELS.includes(fit.model) || !['x', 'y'].includes(target)) throw new Error('Choose a fitted model and prediction direction.');
  const { model, A, B, C = 0 } = fit;
  [A, B, C].forEach(coefficient => requireFinite(coefficient, 'Regression coefficient'));
  if (target === 'y') {
    if (['logarithmic', 'power'].includes(model) && value <= 0) throw new Error('This model requires a positive X value.');
    if (model === 'inverse' && value === 0) throw new Error('Inverse regression requires a nonzero X value.');
    const z = model === 'quadratic' ? (value - fit.originX) / fit.scaleX : 0;
    return finiteResult(model === 'linear' ? A + B * value : model === 'logarithmic' ? A + B * Math.log(value)
      : model === 'exponential' ? Math.exp(Math.log(A) + B * value) : model === 'power' ? Math.exp(Math.log(A) + B * Math.log(value))
      : model === 'inverse' ? A + B / value
      : fit.originY + fit.scaleY * (fit.coefficients[0] + z * (fit.coefficients[1] + z * fit.coefficients[2])));
  }
  if (model === 'quadratic') {
    const [a, b, c] = fit.coefficients;
    if (b === 0 && c === 0) throw new Error(value === A ? 'Every X value is a prediction.' : 'There is no X prediction for this constant model.');
    return [...new Set(solvePolynomial([c, b, a - (value - fit.originY) / fit.scaleY])
      .filter(root => root.im === 0).map(root => finiteResult(fit.originX + fit.scaleX * root.re)))];
  }
  if (B === 0) throw new Error(value === A ? 'Every X value is a prediction.' : 'There is no X prediction for this constant model.');
  if ((['exponential', 'power'].includes(model) && value <= 0) || (model === 'inverse' && value === A)) return [];
  const prediction = finiteResult(model === 'linear' ? (value - A) / B : model === 'logarithmic' ? Math.exp((value - A) / B)
    : model === 'exponential' ? (Math.log(value) - Math.log(A)) / B
    : model === 'power' ? Math.exp((Math.log(value) - Math.log(A)) / B) : B / (value - A));
  if (prediction === 0 && ['logarithmic', 'power', 'inverse'].includes(model)) throw new Error('The X prediction is below the supported numerical range.');
  return [prediction];
}

export function normalizedVariate(value, values) {
  requireFinite(value, 'X value');
  const { mean, populationStdDev } = statistics(values);
  if (populationStdDev === 0) throw new Error('Normalized variates need a nonzero population standard deviation.');
  return finiteResult((value - mean) / populationStdDev);
}

/** CASIO convention: P = left tail, Q = signed area from zero, R = right tail. */
export function normalDistribution(t) {
  requireFinite(t, 'Normalized variate');
  const x = Math.abs(t), density = Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI);
  if (x < 1) {
    const Q = x < 1e-8 ? t / Math.sqrt(2 * Math.PI)
      : Math.sign(t) * integrate(value => Math.exp(-value * value / 2) / Math.sqrt(2 * Math.PI), 0, x);
    return { P: 0.5 + Q, Q, R: 0.5 - Q };
  }
  // Ponytail: the omitted tail beyond t+12 is <2e-33; use erfc if greater precision is ever required.
  const tail = density === 0 ? 0 : density * integrate(value => Math.exp(-x * value - value * value / 2), 0, 12);
  return { P: t < 0 ? tail : 1 - tail, Q: Math.sign(t) * (0.5 - tail), R: t < 0 ? 1 - tail : tail };
}

/** BASE uses the manual's signed widths; a narrower output can overflow independently. */
export function convertBase(input, fromBase) {
  const base = Number(fromBase);
  if (![2, 8, 10, 16].includes(base)) throw new Error('Choose binary, octal, decimal, or hexadecimal.');
  if (typeof input !== 'string' || !input.trim()) throw new Error('Enter a BASE expression.');
  if (input.length > 4096) throw new Error('Keep BASE expressions under 4096 characters.');
  const widths = { 2: 10, 8: 30, 10: 32, 16: 32 }, prefixes = { d: 10, h: 16, b: 2, o: 8 };
  const patterns = { 2: /^[01]+$/, 8: /^[0-7]+$/, 10: /^\d+$/, 16: /^[0-9a-f]+$/i };
  const radix = { 2: '0b', 8: '0o', 10: '', 16: '0x' };
  const limit = b => 1n << BigInt(widths[b] - 1);
  const inRange = (value, b = 10) => value >= -limit(b) && value < limit(b);
  const checked = value => {
    if (!inRange(value)) throw new Error('BASE arithmetic overflow: use signed 32-bit values.');
    return value;
  };
  const tokens = [];
  let rest = input.trim(), cursor = 0, depth = 0;
  while (rest) {
    if (tokens.length >= 768) throw new Error('This BASE expression contains too many terms.');
    const operator = rest.match(/^(and|xnor|xor|or|not|neg)\b/i);
    const symbol = ({ '×': '*', '÷': '/', '−': '-' })[rest[0]] || rest[0];
    if (operator || '+-*/()'.includes(symbol)) {
      tokens.push(operator ? operator[0].toLowerCase() : symbol);
      rest = rest.slice(operator ? operator[0].length : 1).trimStart();
      continue;
    }
    // Lowercase d/b introduce prefixes; uppercase D/B remain hexadecimal digits.
    const prefix = rest.match(/^([hHoO]|[db](?=[\s\d.+-]))\s*([+-]?)\s*/);
    const numberBase = prefix ? prefixes[prefix[1].toLowerCase()] : base;
    const text = prefix ? rest.slice(prefix[0].length) : rest;
    const number = text.match(/^(?:[0-9a-f]+(?:\.[0-9a-f]*)?|\.[0-9a-f]+)/i);
    if (!number || !patterns[numberBase].test(number[0].replace('.', ''))) {
      throw new Error(`Use valid base-${numberBase} digits, arithmetic, or BASE logical operators.`);
    }
    const integer = number[0].split('.')[0] || '0';
    let value = BigInt(radix[numberBase] + integer);
    if (value > (numberBase === 10 ? limit(10) : (1n << BigInt(widths[numberBase])) - 1n)) {
      throw new Error(`Input is outside the base-${numberBase} range.`);
    }
    if (numberBase !== 10) value = BigInt.asIntN(widths[numberBase], value);
    if (prefix?.[2] === '-') value = checked(-value);
    tokens.push(value);
    rest = text.slice(number[0].length).trimStart();
  }
  const priority = { or: 1, xor: 1, xnor: 1, and: 2, '+': 3, '-': 3, '*': 4, '/': 4 };
  function expression(minimum = 0) {
    if (++depth > 64) throw new Error('BASE expression nesting is too deep.');
    const token = tokens[cursor++];
    let left;
    if (typeof token === 'bigint') left = token;
    else if (token === '(') {
      left = expression();
      if (tokens[cursor++] !== ')') throw new Error('A closing parenthesis is missing.');
    } else if (['+', '-', 'not', 'neg'].includes(token)) {
      const value = expression(5);
      left = checked(token === '-' ? -value : token === 'not' ? ~checked(value)
        : token === 'neg' ? BigInt.asIntN(widths[base], -checked(value)) : value);
    } else throw new Error('Expected a BASE number, unary operator, or opening parenthesis.');
    while (priority[tokens[cursor]] >= minimum) {
      const op = tokens[cursor++], right = checked(expression(priority[op] + 1));
      checked(left);
      if (op === '/' && right === 0n) throw new Error('Division by zero is undefined.');
      left = checked(op === '+' ? left + right : op === '-' ? left - right
        : op === '*' ? left * right : op === '/' ? left / right : op === 'and' ? left & right
        : op === 'or' ? left | right : op === 'xor' ? left ^ right : ~(left ^ right));
    }
    depth--;
    return left;
  }
  const value = expression();
  if (cursor !== tokens.length) throw new Error('Unexpected BASE input. Separate numbers with an operator.');
  if (!inRange(value, base)) throw new Error(`Result overflows the signed base-${base} range.`);
  const format = b => !inRange(value, b) ? 'Overflow'
    : (b === 10 ? value : BigInt.asUintN(widths[b], value)).toString(b).toUpperCase();
  return { binary: format(2), octal: format(8), decimal: format(10), hex: format(16) };
}

function root(re, im = 0) {
  return { re: finiteResult(re), im: finiteResult(im) };
}

function sortRoots(roots) {
  return roots.sort((a, b) => a.re - b.re || a.im - b.im);
}

/** Compute numerator / (a*b) without overflowing a representable final quotient. */
function divideProduct(numerator, a, b = 1) {
  if (numerator === 0) return 0;
  const direct = numerator / a / b;
  if (Number.isFinite(direct) && direct !== 0) return direct;
  const magnitude = Math.exp(Math.log(Math.abs(numerator)) - Math.log(Math.abs(a)) - Math.log(Math.abs(b)));
  if (magnitude === 0) throw new Error('A result is smaller than the supported numerical range.');
  return finiteResult(Math.sign(numerator) * Math.sign(a) * Math.sign(b) * magnitude);
}

function variableScale(coefficients) {
  const leadLog = Math.log(Math.abs(coefficients[0]));
  let logScale = -Infinity;
  for (let i = 1; i < coefficients.length; i++) {
    if (coefficients[i] !== 0) logScale = Math.max(logScale, (Math.log(Math.abs(coefficients[i])) - leadLog) / i);
  }
  if (logScale === -Infinity) return 1;
  const scale = Math.exp(logScale);
  if (!Number.isFinite(scale) || scale === 0) throw new Error('The roots are outside the supported numerical range.');
  return scale;
}

function scaledMonic(coefficients, scale) {
  const leading = coefficients[0];
  return coefficients.slice(1).map((value, i) => {
    if (value === 0) return 0;
    const direct = value / leading / scale ** (i + 1);
    if (Number.isFinite(direct) && direct !== 0) return direct;
    return Math.sign(value) * Math.sign(leading) * Math.exp(Math.log(Math.abs(value)) - Math.log(Math.abs(leading)) - (i + 1) * Math.log(scale));
  });
}

function quadratic(a, b, c) {
  if (a === 0) return [root(finiteResult(-c / b))];
  if (c === 0) return sortRoots([root(0), root(finiteResult(-b / a))]);
  const scale = variableScale([a, b, c]);
  const [B, C] = scaledMonic([a, b, c], scale);
  let discriminant = B * B - 4 * C;
  if (Math.abs(discriminant) <= 8 * Number.EPSILON * (B * B + 4 * Math.abs(C))) discriminant = 0;
  if (discriminant < 0) {
    const re = (-B / 2) * scale;
    const im = (Math.sqrt(-discriminant) / 2) * scale;
    return [root(re, -im), root(re, im)];
  }
  const q = -0.5 * (B + (B >= 0 ? 1 : -1) * Math.sqrt(discriminant));
  const first = q * scale;
  const second = q === 0 ? first : divideProduct(c, a, first);
  return sortRoots([root(first), root(second)]);
}

export function solvePolynomial(coeffs) {
  if (!Array.isArray(coeffs) || coeffs.length < 1 || coeffs.length > 4) throw new Error('Enter coefficients for a polynomial of degree one, two, or three.');
  coeffs.forEach((coefficient) => requireFinite(coefficient, 'Every coefficient'));
  const coefficients = [...coeffs];
  while (coefficients.length > 1 && coefficients[0] === 0) coefficients.shift();
  if (coefficients.length === 1) throw new Error(coefficients[0] === 0 ? 'Every value is a solution to this equation.' : 'This constant equation has no solution.');
  if (coefficients.length === 2) return [root(finiteResult(-coefficients[1] / coefficients[0]))];
  if (coefficients.length === 3) return quadratic(...coefficients);
  const [a, b, c, d] = coefficients;
  if (d === 0) return sortRoots([root(0), ...quadratic(a, b, c)]);
  const scale = variableScale(coefficients);
  const [A, B, C] = scaledMonic(coefficients, scale);
  const shift = A / 3;
  let p = B - A * shift;
  let q = 2 * shift ** 3 - shift * B + C;
  // A triple root magnifies harmless cancellation to a cube-root-sized error.
  if (Math.abs(p) <= 16 * Number.EPSILON * (Math.abs(B) + Math.abs(A * shift))) p = 0;
  if (Math.abs(q) <= 16 * Number.EPSILON * (2 * Math.abs(shift ** 3) + Math.abs(shift * B) + Math.abs(C))) q = 0;
  const qTerm = (q / 2) ** 2;
  const pTerm = (p / 3) ** 3;
  let discriminant = qTerm + pTerm;
  if (Math.abs(discriminant) <= 64 * Number.EPSILON * (qTerm + Math.abs(pTerm))) discriminant = 0;
  let roots;
  if (discriminant > 0) {
    const sqrtD = Math.sqrt(discriminant);
    const u = Math.cbrt(-q / 2 - Math.sign(q || 1) * sqrtD);
    const v = u === 0 ? 0 : -p / (3 * u);
    let depressedReal = u + v;
    // This expression avoids cancellation when p is positive and q is tiny.
    if (p > 0) depressedReal = -2 * Math.sqrt(p / 3) * Math.sinh(Math.asinh((3 * q / (2 * p)) * Math.sqrt(3 / p)) / 3);
    const real = (depressedReal - shift) * scale;
    const re = (-depressedReal / 2 - shift) * scale;
    const im = Math.abs((Math.sqrt(3) / 2) * (u - v) * scale);
    roots = [root(real), root(re, -im), root(re, im)];
  } else if (discriminant === 0) {
    const u = Math.cbrt(-q / 2);
    roots = [root((2 * u - shift) * scale), root((-u - shift) * scale), root((-u - shift) * scale)];
  } else {
    const radius = 2 * Math.sqrt(-p / 3);
    const argument = Math.max(-1, Math.min(1, (3 * q / (2 * p)) * Math.sqrt(-3 / p)));
    const theta = Math.acos(argument) / 3;
    roots = [0, 1, 2].map((k) => root((radius * Math.cos(theta - 2 * k * Math.PI / 3) - shift) * scale));
  }
  // Two Newton steps improve ordinary real roots without changing complex branches.
  for (const value of roots) {
    if (value.im !== 0) continue;
    let t = value.re / scale;
    for (let iteration = 0; iteration < 2; iteration++) {
      const f = ((t + A) * t + B) * t + C;
      const slope = (3 * t + 2 * A) * t + B;
      if (Math.abs(slope) <= 32 * Number.EPSILON || !Number.isFinite(f / slope)) break;
      t -= f / slope;
    }
    value.re = finiteResult(t * scale);
  }
  // Deflate a dominant real root using the original coefficients. Otherwise
  // subtracting its shift can erase two much smaller (but representable) roots.
  const realRoot = roots.filter((value) => value.im === 0).sort((first, second) => Math.abs(second.re) - Math.abs(first.re))[0];
  if (realRoot && realRoot.re !== 0) {
    const otherMagnitude = Math.max(...roots.filter((value) => value !== realRoot).map((value) => Math.hypot(value.re, value.im)));
    if (Math.abs(realRoot.re) > 1e6 * otherMagnitude) {
      const product = -divideProduct(d, a, realRoot.re);
      const pairSum = divideProduct(c, a, realRoot.re) - product / realRoot.re;
      roots = [realRoot, ...quadratic(1, -pairSum, product)];
    }
  }
  if (roots.some((value) => value.re === 0 && value.im === 0)) throw new Error('The coefficient range is too wide to resolve every root reliably.');
  return sortRoots(roots);
}

export function solveLinearSystem(matrix, rhs) {
  if (!Array.isArray(matrix) || ![2, 3].includes(matrix.length) || !Array.isArray(rhs) || rhs.length !== matrix.length) throw new Error('Enter a system with two or three equations and the same number of unknowns.');
  const n = matrix.length;
  const augmented = matrix.map((row, i) => {
    if (!Array.isArray(row) || row.length !== n) throw new Error('Every equation needs one coefficient per unknown.');
    row.forEach((value) => requireFinite(value, 'Every coefficient'));
    requireFinite(rhs[i], 'Every right-hand value');
    const scale = Math.max(...row.map(Math.abs));
    if (scale === 0) throw new Error('The system has no unique solution.');
    return [...row.map((value) => value / scale), finiteResult(rhs[i] / scale)];
  });
  for (let column = 0; column < n; column++) {
    let pivot = column;
    for (let row = column + 1; row < n; row++) if (Math.abs(augmented[row][column]) > Math.abs(augmented[pivot][column])) pivot = row;
    if (Math.abs(augmented[pivot][column]) < 1e-12) throw new Error('The system is singular or too ill-conditioned for a reliable solution.');
    [augmented[column], augmented[pivot]] = [augmented[pivot], augmented[column]];
    for (let row = column + 1; row < n; row++) {
      const factor = augmented[row][column] / augmented[column][column];
      for (let index = column; index <= n; index++) augmented[row][index] = finiteResult(augmented[row][index] - factor * augmented[column][index]);
    }
  }
  const answer = Array(n).fill(0);
  for (let row = n - 1; row >= 0; row--) {
    let remainder = augmented[row][n];
    for (let column = row + 1; column < n; column++) remainder -= augmented[row][column] * answer[column];
    answer[row] = finiteResult(remainder / augmented[row][row]);
  }
  return answer;
}

function sampleFunction(fn, x) {
  try {
    const result = fn(x);
    if (typeof result !== 'number' || !Number.isFinite(result)) throw new Error('non-real result');
    return result;
  } catch (error) {
    if (error instanceof RangeError) throw error;
    throw new Error(`The function is not finite and real near x = ${x.toPrecision(8)}.`);
  }
}

export function derivative(fn, x, dx) {
  if (typeof fn !== 'function') throw new Error('Enter a function of x.');
  requireFinite(x, 'The evaluation point');
  if (dx !== undefined) {
    requireFinite(dx, 'The derivative step');
    if (dx <= 0 || !Number.isFinite(x + dx) || !Number.isFinite(x - dx) || x + dx === x || x - dx === x) {
      throw new Error('The derivative step must be positive and distinguishable at this point.');
    }
    sampleFunction(fn, x);
    return finiteResult((sampleFunction(fn, x + dx) / 2 - sampleFunction(fn, x - dx) / 2) / dx);
  }
  const f0 = sampleFunction(fn, x);
  let h = Math.cbrt(Number.EPSILON) * Math.max(1, Math.abs(x));
  let previous = null;
  for (let iteration = 0; iteration < 12; iteration++) {
    if (x + h === x || x - h === x || h === 0) break;
    let before;
    let after;
    try {
      before = sampleFunction(fn, x - h);
      after = sampleFunction(fn, x + h);
    } catch (error) {
      if (iteration === 0 && x !== 0 && Math.abs(x) < 1) {
        h = Math.cbrt(Number.EPSILON) * Math.abs(x);
        continue;
      }
      throw error;
    }
    const estimate = finiteResult((after - before) / (2 * h));
    const oneSidedGap = Math.abs((after - f0) / h - (f0 - before) / h);
    const tolerance = 2e-7 * Math.max(1, Math.abs(estimate));
    if (previous !== null && Math.abs(estimate - previous) <= tolerance && oneSidedGap <= 1e-3 * Math.max(1, Math.abs(estimate))) {
      return finiteResult(estimate + (estimate - previous) / 3);
    }
    previous = estimate;
    h /= 2;
  }
  throw new Error('The derivative did not converge. The function may not be differentiable at this point.');
}

export function integrate(fn, a, b, n) {
  if (typeof fn !== 'function') throw new Error('Enter a function of x.');
  requireFinite(a, 'The lower bound');
  requireFinite(b, 'The upper bound');
  if (n !== undefined && (!Number.isInteger(n) || n < 1 || n > 9)) throw new Error('Use an integer partition parameter n from 1 to 9.');
  if (a === b) return 0;
  const sign = a < b ? 1 : -1;
  const lower = Math.min(a, b);
  const upper = Math.max(a, b);
  const width = finiteResult(upper - lower, 'The integration interval is too wide.');
  if (n !== undefined) {
    const partitions = 2 ** n, step = width / partitions;
    if (lower + step === lower || upper - step === upper) throw new Error('The integration interval is too small to resolve reliably.');
    const terms = Array.from({ length: partitions + 1 }, (_, i) =>
      finiteResult(sampleFunction(fn, i === partitions ? upper : lower + i * step) * step / 3 * (i === 0 || i === partitions ? 1 : i % 2 ? 4 : 2)));
    return finiteResult(sign * sum(terms));
  }
  let evaluations = 0;
  const sample = (x) => {
    if (++evaluations > 50000) throw new Error('The integral did not converge within the evaluation limit.');
    return sampleFunction(fn, x);
  };
  const simpson = (left, right, fl, fm, fr) => sum([fl, fm, fr].map((value, i) => finiteResult(value * (right - left) / 6 * (i === 1 ? 4 : 1))));
  const pieces = [];
  // Starting with multiple panels reduces false convergence from simple oscillations.
  let left = lower;
  let fl = sample(left);
  for (let panel = 0; panel < 8; panel++) {
    const right = panel === 7 ? upper : lower + width * ((panel + 1) / 8);
    const middle = left + (right - left) / 2;
    const fm = sample(middle);
    const fr = sample(right);
    pieces.push({ left, right, fl, fm, fr, area: simpson(left, right, fl, fm, fr) });
    left = right;
    fl = fr;
  }
  const initial = sum(pieces.map((piece) => piece.area));
  const tolerance = 1e-9 * Math.max(1, Math.abs(initial));
  const adaptive = (left, right, fl, fm, fr, area, budget, depth) => {
    const middle = left + (right - left) / 2;
    const q1 = left + (middle - left) / 2;
    const q3 = middle + (right - middle) / 2;
    if (q1 === left || q3 === right) throw new Error('The integration interval is too small to resolve reliably.');
    const f1 = sample(q1);
    const f3 = sample(q3);
    const first = simpson(left, middle, fl, f1, fm);
    const second = simpson(middle, right, fm, f3, fr);
    const delta = first + second - area;
    // An independent pair of nonuniform nodes catches simple oscillations that
    // can alias at all of Simpson's regularly spaced sample points.
    const offset = (right - left) / (2 * Math.sqrt(3));
    const gauss = finiteResult(sample(middle - offset) * (right - left) / 2 + sample(middle + offset) * (right - left) / 2);
    if (Math.abs(delta) <= 15 * budget && Math.abs(first + second - gauss) <= 15 * budget) return finiteResult(first + second + delta / 15);
    if (depth === 0) throw new Error('The integral did not converge. Check the interval for discontinuities.');
    return finiteResult(adaptive(left, middle, fl, f1, fm, first, budget / 2, depth - 1) + adaptive(middle, right, fm, f3, fr, second, budget / 2, depth - 1));
  };
  return finiteResult(sign * sum(pieces.map((piece) => adaptive(piece.left, piece.right, piece.fl, piece.fm, piece.fr, piece.area, tolerance / pieces.length, 20))));
}

function formulaText(source) {
  if (typeof source !== 'string' || !source.trim()) throw new Error('Enter a formula.');
  if (source.length > 4096) throw new Error('Keep formulas under 4096 characters.');
  return source.replace(/(?:d\s*\/\s*dx|diff)\s*\(/gi, 'diff(').replace(/(?:∫|integral)\s*\(/gi, 'integral(').trim();
}

function splitFormula(source, separator) {
  const parts = [];
  let depth = 0, start = 0;
  for (let i = 0; i < source.length; i++) {
    if (source[i] === '(') depth++;
    if (source[i] === ')' && --depth < 0) throw new Error('Unexpected closing parenthesis.');
    if (source[i] === separator && depth === 0) { parts.push(source.slice(start, i).trim()); start = i + 1; }
  }
  if (depth) throw new Error('A closing parenthesis is missing.');
  parts.push(source.slice(start).trim());
  if (parts.some(part => !part)) throw new Error('A formula is missing between separators.');
  return parts;
}

const registerName = name => /^[A-DFMXYa-dfmxyE]$/.test(name) ? name.toUpperCase() : null;
const localFunctions = new Set(['sum', 'diff', 'integral']);

/** Registers needed as inputs, excluding assigned values and locally bound X. */
export function expressionVariables(source, options = {}) {
  if (typeof source === 'string' && !source.trim()) return [];
  source = formulaText(source);
  if (options.decimalComma) source = source.replace(/,/g, '.').replace(/;/g, ',');
  const needed = new Set(), assigned = new Set();
  for (const statement of splitFormula(source, ':')) {
    const parts = splitFormula(statement, '=');
    const assignment = parts.length === 2 && registerName(parts[0]);
    const body = assignment ? parts[1] : statement;
    const frames = [];
    let pending = false;
    for (const match of body.matchAll(/(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|[A-Za-z_][A-Za-z_0-9]*|[(),]/g)) {
      const token = match[0];
      if (token === '(') { frames.push({ local: pending, argument: 0 }); pending = false; continue; }
      if (token === ')') { frames.pop(); continue; }
      if (token === ',') { if (frames.length) frames.at(-1).argument++; continue; }
      if (/^[\d.]/.test(token)) continue;
      if (['ans', 'pi'].includes(token.toLowerCase())) continue;
      let name = token;
      const names = [];
      while (/^[A-FMXY]/.test(name) && !isFunctionName(name) && !localFunctions.has(name.toLowerCase())) {
        names.push(name[0]); name = name.slice(1);
      }
      if (registerName(name)) names.push(name);
      pending = localFunctions.has(name.toLowerCase());
      for (const letter of names) {
        const name = letter.toUpperCase();
        if (!assigned.has(name) && !(name === 'X' && frames.some(frame => frame.local && frame.argument === 0))) needed.add(name);
      }
    }
    if (assignment) assigned.add(assignment);
  }
  return [...needed].sort();
}

function formulaEvaluator(options) {
  let work = 0, depth = 0;
  const consumeWork = () => {
    if (++work > 50000) throw new RangeError('Formula work limit reached; use a smaller range or simpler expression.');
  };
  const run = (source, scope = options) => {
    consumeWork();
    // Ponytail: eight nested calculus calls share 50k work units; longer work needs a cancellable worker.
    if (++depth > 8) throw new RangeError('Calculus nesting is limited to eight levels.');
    const calculus = (kind, body, args, scoped) => {
      const count = kind === 'diff' ? 1 : 2;
      if (scoped.complex) throw new Error('Calculus requires Scientific mode.');
      if (args.length < count || args.length > count + 1) throw new Error(`${kind} expects ${count + 1} or ${count + 2} arguments including the expression.`);
      const fn = x => run(body, { ...scoped, complex: false, onCoordinates: undefined, variables: { ...scoped.variables, x, X: x } });
      return kind === 'diff' ? derivative(fn, ...args) : integrate(fn, ...args);
    };
    try {
      return evaluate(formulaText(source), { ...scope, memory: scope.memory ?? scope.variables?.M ?? scope.variables?.m ?? 0, consumeWork, lazyFunctions: { ...scope.lazyFunctions,
        diff: (body, args, scoped) => calculus('diff', body, args, scoped),
        integral: (body, args, scoped) => calculus('integral', body, args, scoped),
      } });
    } finally { depth--; }
  };
  return run;
}

/** The scientific engine with bounded, lazy calculus expressions. */
export function evaluateFormula(source, options = {}) {
  return formulaEvaluator(options)(source);
}

/** Colon statements run on local memory; snapshots make replay independent of later edits. */
export function evaluateStatements(source, options = {}) {
  const variables = Object.fromEntries(Object.entries(options.variables || {}).map(([name, value]) => [registerName(name) || name, value]));
  let ans = options.ans ?? 0, memory = options.memory ?? variables.M ?? 0;
  variables.M = memory;
  const run = formulaEvaluator(options);
  const steps = splitFormula(formulaText(source), ':').map(statement => {
    const parts = splitFormula(statement, '=');
    const assignment = parts.length === 2 && registerName(parts[0]);
    if (parts.length > 1 && !assignment) throw new Error('Assign one register with A=expression, or use SOLVE for an equation.');
    const context = { variables: { ...variables }, ans, memory };
    let coordinates = null;
    const value = run(parts.at(-1), { ...options, variables, ans, memory,
      onCoordinates: (kind, first, second) => {
        variables.E = first; variables.F = second;
        coordinates = { kind, first, second };
      },
    });
    if (assignment) variables[assignment] = value;
    memory = variables.M;
    ans = value;
    return { expression: statement, value, context, variables: { ...variables }, ans, memory, coordinates };
  });
  for (const { coordinates } of steps) if (coordinates) options.onCoordinates?.(coordinates.kind, coordinates.first, coordinates.second);
  return steps;
}

/** Damped Newton iteration returns one verified real root near the supplied guess. */
export function solveExpression(source, initial = 1, variable = 'X', options = {}) {
  source = formulaText(source);
  const name = registerName(variable);
  if (!name) throw new Error('Choose a solution variable from A–F, M, X, or Y.');
  if (options.complex) throw new Error('SOLVE requires Scientific mode.');
  if (/(?:diff|integral|pol|rec)\s*\(/i.test(source) || splitFormula(source, ':').length !== 1) throw new Error('SOLVE cannot contain calculus, Pol, Rec, or multiple statements.');
  const sides = splitFormula(source, '=');
  if (sides.length > 2) throw new Error('Use one equals sign in an equation.');
  const expression = sides.length === 1 ? source : `(${sides[0]})-(${sides[1]})`;
  if (!expressionVariables(expression, options).includes(name)) throw new Error(`The equation must contain ${name}.`);
  let x = requireFinite(initial, 'The initial guess');
  const run = formulaEvaluator(options);
  const fn = point => requireFinite(run(expression, { ...options, complex: false, rejectUnderflow: true, onCoordinates: undefined,
    memory: name === 'M' ? point : options.memory,
    variables: { ...options.variables, [name]: point, ...(name === 'E' ? {} : { [name.toLowerCase()]: point }) },
  }), 'The equation result');
  let value = fn(x);
  const residualTolerance = 1e-10 * Math.max(1, Math.abs(value));
  // Ponytail: 80 Newton steps with 20 damping trials; difficult roots need a better guess or a bracketed solver.
  for (let iterations = 0; iterations < 80; iterations++) {
    if (value === 0) {
      const h = Math.cbrt(Number.EPSILON) * Math.max(1, Math.abs(x));
      let variation = 0;
      for (const point of [x - h, x + h]) {
        try { variation = Math.max(variation, Math.abs(fn(point))); } catch (error) { if (error instanceof RangeError) throw error; }
      }
      if (variation > Number.MIN_VALUE * 1024) return { value: x, residual: value, iterations };
      throw new Error('The equation is locally flat or underflows; a root cannot be verified.');
    }
    const slope = derivative(fn, x);
    if (slope === 0) throw new Error('SOLVE reached a zero slope. Try a different initial guess.');
    const step = finiteResult(value / slope, 'SOLVE could not find a finite Newton step.');
    if (Math.abs(value) <= residualTolerance && Math.abs(step) <= 1e-10 * Math.max(1, Math.abs(x))) {
      return { value: x, residual: value, iterations };
    }
    let accepted = false;
    for (let trial = 0; trial < 20; trial++) {
      const next = x - step * 2 ** -trial;
      if (!Number.isFinite(next) || next === x) continue;
      try {
        const residual = fn(next);
        if (Math.abs(residual) < Math.abs(value)) { x = next; value = residual; accepted = true; break; }
      } catch (error) { if (error instanceof RangeError) throw error; }
    }
    if (!accepted) throw new Error('SOLVE did not converge. Try an initial guess closer to a root.');
  }
  throw new Error('SOLVE did not converge within 80 iterations. Try a different initial guess.');
}
