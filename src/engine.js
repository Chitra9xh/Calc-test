/**
 * Bounded scientific expression parser. No expression is executed as JavaScript.
 * Values use IEEE-754 doubles; complex values are { re, im }.
 * Fraction display reuses this parser with bounded exact BigInt arithmetic.
 */
const MAX_INPUT = 4096;
const MAX_TOKENS = 768;
const MAX_DEPTH = 96;
const own = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
const isComplex = value => value !== null && typeof value === 'object' && typeof value.re === 'number' && typeof value.im === 'number';
const isRational = value => value !== null && typeof value === 'object' && typeof value.n === 'bigint';
const parts = value => isComplex(value) ? value : { re: value, im: 0 };
const noFraction = () => { const error = new Error('This expression has no exact rational representation.'); error.code = 'NO_EXACT_FRACTION'; throw error; };

function rational(n, d = 1n) {
  if (d === 0n) fail('Division by zero is undefined.');
  // Ponytail: cap exact fractions at 4096 digits; use a cancellable worker before lifting this ceiling.
  if (n.toString().length > 4096 || d.toString().length > 4096) fail('The exact fraction is too large.');
  let a = n < 0n ? -n : n, b = d < 0n ? -d : d;
  while (b) [a, b] = [b, a % b];
  const sign = d < 0n ? -1n : 1n;
  return { n: n / a * sign, d: d / a * sign };
}

function rationalLiteral(text) {
  const [coefficient, exponent = '0'] = String(text).toLowerCase().split('e');
  const places = (coefficient.split('.')[1] || '').length - Number(exponent);
  if (Math.abs(places) > 4096) fail('The exact fraction is too large.');
  const digits = BigInt(coefficient.replace('.', ''));
  return places >= 0 ? rational(digits, 10n ** BigInt(places)) : rational(digits * 10n ** BigInt(-places));
}

const asRational = value => isRational(value) ? value : typeof value === 'number' && Number.isSafeInteger(value) ? rational(BigInt(value)) : noFraction();

function fail(message) {
  throw new Error(message);
}

function checked(value, rejectZero = false) {
  if (rejectZero && value === 0) fail('A nonzero result underflowed to zero.');
  if (isRational(value)) return value;
  if (isComplex(value)) {
    if (!Number.isFinite(value.re) || !Number.isFinite(value.im)) fail('Result is outside the supported numeric range.');
    return value.im === 0 ? checked(value.re) : { re: Object.is(value.re, -0) ? 0 : value.re, im: value.im };
  }
  if (typeof value !== 'number' || !Number.isFinite(value)) fail('Result is outside the supported numeric range.');
  return Object.is(value, -0) ? 0 : value;
}

function real(value, operation = 'This operation') {
  if (isComplex(value) && value.im !== 0) fail(`${operation} requires a real number.`);
  return isComplex(value) ? value.re : value;
}

function add(a, b) {
  if (isRational(a) || isRational(b)) { a = asRational(a); b = asRational(b); return rational(a.n * b.d + b.n * a.d, a.d * b.d); }
  if (!isComplex(a) && !isComplex(b)) return checked(a + b);
  a = parts(a); b = parts(b);
  return checked({ re: a.re + b.re, im: a.im + b.im });
}

function negate(a) {
  if (isRational(a)) return rational(-a.n, a.d);
  return isComplex(a) ? checked({ re: -a.re, im: -a.im }) : checked(-a);
}

function multiply(a, b, rejectUnderflow = false) {
  if (isRational(a) || isRational(b)) { a = asRational(a); b = asRational(b); return rational(a.n * b.n, a.d * b.d); }
  if (!isComplex(a) && !isComplex(b)) return checked(a * b, rejectUnderflow && a !== 0 && b !== 0);
  a = parts(a); b = parts(b);
  return checked({ re: a.re * b.re - a.im * b.im, im: a.re * b.im + a.im * b.re });
}

function divide(a, b, rejectUnderflow = false) {
  if (isRational(a) || isRational(b)) { a = asRational(a); b = asRational(b); return rational(a.n * b.d, a.d * b.n); }
  if (!isComplex(a) && !isComplex(b)) {
    if (b === 0) fail('Division by zero is undefined.');
    return checked(a / b, rejectUnderflow && a !== 0);
  }
  a = parts(a); b = parts(b);
  const scale = Math.max(Math.abs(b.re), Math.abs(b.im));
  if (scale === 0) fail('Division by zero is undefined.');
  const br = b.re / scale, bi = b.im / scale;
  const ar = a.re / scale, ai = a.im / scale;
  const denominator = br * br + bi * bi;
  return checked({ re: (ar * br + ai * bi) / denominator, im: (ai * br - ar * bi) / denominator });
}

function argument(value) {
  const z = parts(value);
  if (z.re === 0 && z.im === 0) fail('The argument of zero is undefined.');
  const angle = Math.atan2(z.im, z.re);
  return angle === -Math.PI ? Math.PI : angle;
}

function complexLog(value) {
  const z = parts(value);
  const scale = Math.max(Math.abs(z.re), Math.abs(z.im));
  if (scale === 0) fail('Logarithms require a nonzero value.');
  const logMagnitude = Math.log(scale) + Math.log(Math.hypot(z.re / scale, z.im / scale));
  return checked({ re: logMagnitude, im: argument(z) });
}

function complexExp(value) {
  const z = parts(value), magnitude = Math.exp(z.re);
  const steps = z.im / (Math.PI / 2);
  if (Number.isSafeInteger(steps)) {
    const index = ((steps % 4) + 4) % 4;
    return checked({ re: magnitude * [1, 0, -1, 0][index], im: magnitude * [0, 1, 0, -1][index] });
  }
  return checked({ re: magnitude * Math.cos(z.im), im: magnitude * Math.sin(z.im) });
}

function power(a, b, complex, rejectUnderflow = false) {
  if (isRational(a) || isRational(b)) {
    a = asRational(a); b = asRational(b);
    if (b.d !== 1n) return noFraction();
    if (a.n === 0n && b.n === 0n) fail('Zero to the power zero is undefined.');
    const exponent = b.n < 0n ? -b.n : b.n;
    if (exponent > 10000n || Number(exponent) * Math.max(a.n.toString().length, a.d.toString().length) > 12000) fail('The exact fraction power is too large.');
    return b.n < 0n ? rational(a.d ** exponent, a.n ** exponent) : rational(a.n ** exponent, a.d ** exponent);
  }
  const ar = parts(a), br = parts(b);
  if (ar.re === 0 && ar.im === 0) {
    if (br.re === 0 && br.im === 0) fail('Zero to the power zero is undefined.');
    if (br.im !== 0 || br.re < 0) fail('Zero cannot be raised to this power.');
    return 0;
  }
  if (!isComplex(a) && !isComplex(b) && (a >= 0 || Number.isInteger(b))) return checked(a ** b, rejectUnderflow);
  if (!complex) fail('This power requires complex mode.');
  if (br.im === 0 && Number.isSafeInteger(br.re)) {
    let exponent = Math.abs(br.re), base = br.re < 0 ? divide(1, a) : a, result = 1;
    while (exponent > 0) {
      if (exponent % 2 === 1) result = multiply(result, base);
      exponent = Math.floor(exponent / 2);
      if (exponent > 0) base = multiply(base, base);
    }
    return result;
  }
  return complexExp(multiply(b, complexLog(a)));
}

function squareRoot(value, complex) {
  if (!isComplex(value) && value >= 0) return Math.sqrt(value);
  if (!complex) fail('Square root of a negative number requires complex mode.');
  const z = parts(value);
  const magnitude = Math.hypot(z.re, z.im);
  const large = Math.sqrt(magnitude / 2 + Math.abs(z.re) / 2);
  if (large === 0) return 0;
  return checked(z.re >= 0
    ? { re: large, im: z.im / (2 * large) }
    : { re: Math.abs(z.im) / (2 * large), im: (z.im < 0 ? -1 : 1) * large });
}

function integer(value, label) {
  value = real(value, label);
  if (!Number.isSafeInteger(value) || value < 0) fail(`${label} requires nonnegative safe integers.`);
  return value;
}

function factorial(value) {
  const n = integer(value, 'Factorial');
  if (n > 170) fail('Factorial is supported from 0 to 170.');
  let result = 1;
  for (let i = 2; i <= n; i++) result *= i;
  return checked(result);
}

function combinatoric(n, r, permutation) {
  n = integer(n, 'Combinatorics'); r = integer(r, 'Combinatorics');
  if (r > n) fail('Choose r between 0 and n.');
  if (!permutation) r = Math.min(r, n - r);
  if (r > 10000) fail('This combination or permutation is too large to calculate.');
  let result = 1;
  for (let i = 1; i <= r; i++) result = checked(result * ((n - r + i) / (permutation ? 1 : i)));
  return result;
}

const functionNames = new Set([
  'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'sinh', 'cosh', 'tanh', 'asinh', 'acosh', 'atanh',
  'log', 'ln', 'sqrt', 'cbrt', 'abs', 'exp', 'floor', 'ceil', 'round', 'ncr', 'npr', 'root', 'mod',
  'random', 'rand', 'arg', 'conj', 're', 'im', 'polar', 'fact', 'min', 'max',
  'rnd', 'dms', 'pol', 'rec', 'percent', 'sum', 'frac', 'conjg',
]);
export const isFunctionName = name => functionNames.has(String(name).toLowerCase());
const unaryNames = [...functionNames].filter(name => !['ncr', 'npr', 'root', 'mod', 'polar', 'pol', 'rec', 'percent', 'frac', 'min', 'max', 'random', 'rand', 'dms', 'sum'].includes(name)).sort((a, b) => b.length - a.length);

function tokenize(input) {
  if (typeof input !== 'string') fail('Enter an expression.');
  if (input.length > MAX_INPUT) fail(`Keep expressions under ${MAX_INPUT} characters.`);
  const tokens = [];
  let position = 0;
  while (position < input.length) {
    const char = input[position];
    if (/\s/.test(char)) { position++; continue; }
    if (tokens.length >= MAX_TOKENS) fail('This expression contains too many terms.');
    if (/[0-9.]/.test(char)) {
      const mixed = input.slice(position).match(/^(\d+)\s+(\d+)\s*\/\s*(\d+)(?![\d.])/);
      if (mixed) {
        tokens.push({ type: 'fraction', whole: mixed[1], numerator: mixed[2], denominator: mixed[3] });
        position += mixed[0].length; continue;
      }
      const dms = input.slice(position).match(/^(\d+(?:\.\d*)?|\.\d+)°\s*(\d+(?:\.\d*)?|\.\d+)[′'](?:\s*(\d+(?:\.\d*)?|\.\d+)[″"])?/);
      if (dms) {
        tokens.push({ type: 'number', value: sexagesimal(Number(dms[1]), Number(dms[2]), Number(dms[3] || 0)), raw: null, steps: dms[0].replace(/\s/g, '').length - 1 }, { type: 'unit', value: '°' });
        position += dms[0].length; continue;
      }
      const number = input.slice(position).match(/^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/);
      if (!number) fail(`Invalid number at character ${position + 1}.`);
      tokens.push({ type: 'number', value: checked(Number(number[0])), raw: number[0] });
      position += number[0].length;
      continue;
    }
    if (/[a-zA-Z_]/.test(char)) {
      const name = input.slice(position).match(/^[a-zA-Z_][a-zA-Z_0-9]*/)[0];
      const lower = name.toLowerCase();
      const bare = !functionNames.has(lower) && unaryNames.find(fn => lower.startsWith(fn) && /^(?:\d|pi$|e$|[A-FMXY])/.test(name.slice(fn.length)));
      if (bare) { tokens.push({ type: 'name', value: bare }); position += bare.length; continue; }
      if (/^[A-FMXY]/.test(name) && !functionNames.has(lower) && !['ans', 'pi'].includes(lower)) {
        tokens.push({ type: 'name', value: char === 'E' ? char : char.toLowerCase(), rawName: char }); position++; continue;
      }
      const unit = ['r', 'g'].includes(name);
      tokens.push({ type: unit ? 'unit' : lower === 'ncr' || lower === 'npr' ? 'combination' : 'name', value: name === 'E' ? 'E' : lower, rawName: name });
      position += name.length;
      continue;
    }
    if (char === 'π') { tokens.push({ type: 'name', value: 'pi' }); position++; continue; }
    if (input.startsWith('ⁿ√', position)) { tokens.push({ type: 'ⁿ√', value: 'ⁿ√' }); position += 2; continue; }
    if (char === '√') { tokens.push({ type: 'name', value: 'sqrt' }); position++; continue; }
    if (char === 'μ' || char === 'µ') { tokens.push({ type: 'name', value: 'μ', rawName: 'μ' }); position++; continue; }
    if (char === '°') { tokens.push({ type: 'unit', value: char }); position++; continue; }
    if (char === '²' || char === '³') {
      tokens.push({ type: 'postpower', value: char === '²' ? 2 : 3 });
      position++; continue;
    }
    if (input.slice(position, position + 2) === '⁻¹') { tokens.push({ type: 'postpower', value: -1 }); position += 2; continue; }
    const normalized = ({ '×': '*', '÷': '/', '−': '-', '⋅': '*', '·': '*' })[char] || char;
    if ('+-*/^!%(),∠'.includes(normalized)) {
      tokens.push({ type: normalized, value: normalized }); position++; continue;
    }
    fail(`Unexpected character “${char}” at character ${position + 1}.`);
  }
  tokens.push({ type: 'end', value: '' });
  return tokens;
}

/** Evaluate an expression using bounded parsing and explicitly supported functions. */
export function evaluate(expression, options = {}) {
  const tokens = tokenize(options.decimalComma && typeof expression === 'string' ? expression.replace(/,/g, '.').replace(/;/g, ',') : expression);
  const angle = String(options.angle || 'DEG').toUpperCase();
  if (!['DEG', 'RAD', 'GRAD'].includes(angle)) fail('Choose DEG, RAD, or GRAD.');
  const toRadians = angle === 'DEG' ? Math.PI / 180 : angle === 'GRAD' ? Math.PI / 200 : 1;
  const quarter = angle === 'DEG' ? 90 : angle === 'GRAD' ? 100 : Math.PI / 2;
  const complex = Boolean(options.complex);
  const variables = options.variables || {};
  const locals = {};
  let cursor = 0, depth = 0, iterations = 0, lastPercent = false;
  const peek = () => tokens[cursor];
  const take = () => tokens[cursor++];
  const expect = type => {
    if (peek().type !== type) fail(type === ')' ? 'A closing parenthesis is missing.' : `Expected “${type}”.`);
    return take();
  };

  function knownValue(name) {
    if (own(locals, name)) return locals[name];
    if (name === 'pi' || name === 'e') return options.exact ? noFraction() : name === 'pi' ? Math.PI : Math.E;
    if (name === 'ans') return validateValue(options.ans ?? 0);
    if (name === 'm') return validateValue(options.memory ?? 0);
    if (name === 'i') {
      if (!complex) fail('Use complex mode for the imaginary unit i.');
      if (options.exact) return noFraction();
      return { re: 0, im: 1 };
    }
    if (own(variables, name)) return validateValue(variables[name]);
    const uppercase = name.toUpperCase();
    if (own(variables, uppercase)) return validateValue(variables[uppercase]);
    fail(`Unknown value “${name}”.`);
  }

  function validateValue(value) {
    value = checked(value);
    if (!complex && isComplex(value)) fail('This value requires complex mode.');
    // Numeric memories have already rounded; only integer memories have a known exact rational value.
    return options.exact ? asRational(value) : value;
  }

  function call(name, args) {
    const arity = ['random', 'rand'].includes(name) ? 0
      : name === 'dms' ? 3 : ['ncr', 'npr', 'root', 'mod', 'polar', 'pol', 'rec', 'percent', 'frac', 'min', 'max'].includes(name) ? 2 : 1;
    if (args.length !== arity && !(name === 'log' && args.length === 2)) fail(`${name} expects ${arity} ${arity === 1 ? 'argument' : 'arguments'}.`);
    if (name === 'frac') return divide(args[0], args[1], options.rejectUnderflow);
    if (options.exact) return noFraction();
    const a = args[0], b = args[1];
    const scalar = () => real(a, name);
    const trig = (kind) => {
      const v = scalar(), steps = v / quarter;
      if (Number.isSafeInteger(steps)) {
        const index = ((steps % 4) + 4) % 4;
        if (kind === 'sin') return [0, 1, 0, -1][index];
        if (kind === 'cos') return [1, 0, -1, 0][index];
        if (index % 2) fail('Tangent is undefined at this angle.');
        return 0;
      }
      return Math[kind](v * toRadians);
    };
    switch (name) {
      case 'sin': case 'cos': case 'tan': return checked(trig(name));
      case 'asin': case 'acos': {
        const v = scalar();
        if (v < -1 || v > 1) fail(`${name} requires a value from −1 to 1.`);
        return checked(Math[name](v) / toRadians);
      }
      case 'atan': return checked(Math.atan(scalar()) / toRadians);
      case 'sinh': case 'cosh': case 'tanh': case 'asinh': return checked(Math[name](scalar()));
      case 'acosh': {
        const v = scalar(); if (v < 1) fail('acosh requires a value of at least 1.'); return checked(Math.acosh(v));
      }
      case 'atanh': {
        const v = scalar(); if (Math.abs(v) >= 1) fail('atanh requires a value strictly between −1 and 1.'); return checked(Math.atanh(v));
      }
      case 'ln': case 'log': {
        let result;
        if (!isComplex(a) && a > 0) result = Math.log(a);
        else if (complex) result = complexLog(a);
        else fail('Logarithms require a positive value in real mode.');
        if (name === 'ln') return checked(result);
        if (b !== undefined && (real(b, 'Logarithm base') <= 0 || b === 1)) fail('Logarithm base must be positive and different from 1.');
        return divide(result, b === undefined ? Math.LN10 : Math.log(b), options.rejectUnderflow);
      }
      case 'sqrt': return squareRoot(a, complex);
      case 'cbrt': return checked(Math.cbrt(scalar()));
      case 'root': {
        const n = real(b, 'Root degree');
        if (n === 0) fail('Root degree cannot be zero.');
        if (!isComplex(a) && a < 0 && Number.isInteger(n) && Math.abs(n % 2) === 1) return checked(-((-a) ** (1 / n)));
        return power(a, 1 / n, complex, options.rejectUnderflow);
      }
      case 'abs': return checked(isComplex(a) ? Math.hypot(a.re, a.im) : Math.abs(a));
      case 'exp': return isComplex(a) ? complexExp(a) : checked(Math.exp(a), options.rejectUnderflow);
      case 'floor': case 'ceil': case 'round': return checked(Math[name](scalar()));
      case 'rnd': return checked(options.notation === 'fix' ? Number(scalar().toFixed(displayDigits(options))) : Number(scalar().toPrecision(['sci', 'scientific'].includes(options.notation) ? displayPrecision(options) : 10)));
      case 'percent': return multiply(divide(a, b, options.rejectUnderflow), 100, options.rejectUnderflow);
      case 'dms': return sexagesimal(scalar(), real(b, 'Minutes'), real(args[2], 'Seconds'));
      case 'pol': case 'rec': {
        const [first, second] = coordinates(name, scalar(), real(b, 'Coordinate'), angle);
        options.onCoordinates?.(name, first, second);
        return first;
      }
      case 'fact': return factorial(a);
      case 'ncr': return combinatoric(a, b, false);
      case 'npr': return combinatoric(a, b, true);
      case 'mod': {
        const divisor = real(b, 'Modulo');
        if (divisor === 0) fail('Modulo by zero is undefined.');
        return checked(scalar() % divisor);
      }
      case 'min': case 'max': return checked(Math[name](scalar(), real(b, name)));
      case 'random': case 'rand': return Math.random();
      case 'arg': return checked(argument(a) / toRadians);
      case 'conjg': case 'conj': return isComplex(a) ? checked({ re: a.re, im: -a.im }) : a;
      case 're': return parts(a).re;
      case 'im': return parts(a).im;
      case 'polar': {
        if (!complex) fail('Use complex mode for polar coordinates.');
        const radius = scalar(), theta = real(b, 'Polar angle');
        if (radius < 0) fail('Polar radius must be nonnegative.');
        const steps = theta / quarter;
        if (Number.isSafeInteger(steps)) {
          const index = ((steps % 4) + 4) % 4;
          return checked({ re: radius * [1, 0, -1, 0][index], im: radius * [0, 1, 0, -1][index] });
        }
        return checked({ re: radius * Math.cos(theta * toRadians), im: radius * Math.sin(theta * toRadians) });
      }
      default: fail(`Unknown function “${name}”.`);
    }
  }

  function prefix() {
    const token = take();
    lastPercent = false;
    if (token.type === 'number') {
      checked(token.value, options.rejectUnderflow && token.raw && /[1-9]/.test(token.raw.split(/[eE]/)[0]));
      return options.exact ? token.raw === null ? noFraction() : rationalLiteral(token.raw ?? String(token.value)) : token.value;
    }
    if (token.type === 'fraction') {
      const value = rational(BigInt(token.whole) * BigInt(token.denominator) + BigInt(token.numerator), BigInt(token.denominator));
      return options.exact ? value : checked(Number(value.n) / Number(value.d));
    }
    if (token.type === '+' || token.type === '-') {
      const value = parse(45);
      if (token.type === '-' && lastPercent) {
        const key = own(lastPercent, 'operand') ? 'operand' : 'base';
        lastPercent = { [key]: negate(lastPercent[key]) };
      }
      return token.type === '-' ? negate(value) : value;
    }
    if (token.type === '(') {
      const result = parse(0); expect(')'); return result;
    }
    if (token.type === 'name' || token.type === 'combination') {
      if (functionNames.has(token.value) || own(options.lazyFunctions || {}, token.value)) {
        if (peek().type !== '(') {
          if (!unaryNames.includes(token.value)) fail(`Write ${token.value}(…) with parentheses.`);
          const result = call(token.value, [parse(45)]);
          lastPercent = false;
          return result;
        }
        take();
        if (token.value === 'sum' || own(options.lazyFunctions || {}, token.value)) return lazyCall(token.value);
        const args = [];
        if (peek().type !== ')') {
          do {
            if (args.length >= 3) fail(`${token.value} has too many arguments.`);
            args.push(parse(0));
            if (peek().type !== ',') break;
            take();
          } while (true);
        }
        expect(')');
        lastPercent = false;
        return call(token.value, args);
      }
      return knownValue(token.value);
    }
    if (token.type === 'end') fail(cursor === 1 ? 'Enter an expression first.' : 'The expression is incomplete.');
    fail(`Unexpected “${token.value}”.`);
  }

  function lazyCall(name) {
    const start = cursor;
    let nesting = 0;
    while (peek().type !== 'end') {
      if (peek().type === ',' && nesting === 0) break;
      if (peek().type === ')') { if (nesting === 0) break; nesting--; }
      if (peek().type === '(') nesting++;
      take();
    }
    const end = cursor;
    if (end === start) fail(`${name} needs an expression.`);
    expect(',');
    const args = [];
    do {
      if (args.length >= 3) fail(`${name} has too many arguments.`);
      args.push(parse(0));
      if (peek().type !== ',') break;
      take();
    } while (true);
    expect(')');
    const resume = cursor;
    if (options.exact) return noFraction();
    if (name !== 'sum') {
      let source = tokens.slice(start, end).map(t => t.type === 'fraction' ? `${t.whole} ${t.numerator}/${t.denominator}` : t.type === 'postpower' ? ({ 2: '²', 3: '³', '-1': '⁻¹' })[t.value] : t.raw ?? t.rawName ?? String(t.value)).join(' ');
      if (options.decimalComma) source = source.replace(/,/g, ';').replace(/\./g, ',');
      lastPercent = false;
      return checked(options.lazyFunctions[name](source, args, { ...options, variables: { ...variables, ...locals } }));
    }
    const [from, to, step = 1] = args;
    if (args.length < 2 || ![from, to, step].every(Number.isSafeInteger) || step === 0 || (to - from) * step < 0) fail('Sum needs safe integer bounds and a nonzero step toward the end.');
    const count = Math.floor((to - from) / step) + 1;
    // Ponytail: all nested sums share 10,000 iterations; use a cancellable worker for longer sums.
    if (count > 10000 - iterations) fail('Summation is limited to 10,000 terms.');
    const previous = locals.x;
    let result = 0;
    for (let i = 0; i < count; i++) {
      if (++iterations > 10000) fail('Summation is limited to 10,000 terms.');
      options.consumeWork?.();
      locals.x = from + i * step;
      cursor = start;
      result = add(result, parse(0));
      if (cursor !== end) fail('Invalid summation expression.');
    }
    if (previous === undefined) delete locals.x; else locals.x = previous;
    cursor = resume;
    lastPercent = false;
    return result;
  }

  function parse(minimum) {
    if (++depth > MAX_DEPTH) fail('This expression is nested too deeply.');
    let left = prefix();
    let percent = lastPercent;
    while (true) {
      const token = peek();
      if (token.type === 'postpower') {
        if (70 < minimum) break;
        take(); left = power(left, token.value, complex, options.rejectUnderflow); percent = false; continue;
      }
      if (options.engineeringSymbols && token.type === 'name' && own(SI_EXPONENTS, token.rawName)) {
        if (70 < minimum) break;
        take();
        if (options.exact) return noFraction();
        left = multiply(left, 10 ** SI_EXPONENTS[token.rawName], options.rejectUnderflow); percent = false; continue;
      }
      if (token.type === 'unit') {
        if (70 < minimum) break;
        take();
        if (options.exact) return noFraction();
        left = divide(multiply(real(left, 'Angle conversion'), ({ '°': Math.PI / 180, r: 1, g: Math.PI / 200 })[token.value], options.rejectUnderflow), toRadians, options.rejectUnderflow);
        percent = false; continue;
      }
      if (token.type === '!' || token.type === '%') {
        if (70 < minimum) break;
        take();
        if (options.exact && token.type === '!') return noFraction();
        percent = token.type === '%' ? { operand: left } : false;
        left = token.type === '!' ? factorial(left) : divide(left, 100, options.rejectUnderflow);
        continue;
      }
      const implicit = token.type === '(' || token.type === 'name';
      const operation = implicit ? '*' : token.type === 'combination' ? token.value : token.type;
      const priority = implicit ? isFunctionName(token.value) ? 40 : 50 : ({ '+': 10, '-': 10, '*': 20, '/': 20, ncr: 30, npr: 30, '∠': 30, '^': 60, 'ⁿ√': 60 })[operation];
      if (priority === undefined || priority < minimum) break;
      if (!implicit) take();
      const right = parse(operation === '^' || operation === 'ⁿ√' ? priority : priority + 1);
      if (options.exact && ['ncr', 'npr'].includes(operation)) return noFraction();
      const percentage = lastPercent?.operand;
      percent = options.hardwarePercent && percentage !== undefined && operation === '*' ? { base: left } : false;
      if (options.hardwarePercent && percentage !== undefined && ['+', '-', '/'].includes(operation)) {
        const numerator = operation === '/' ? left : add(left, operation === '+' ? percentage : negate(percentage));
        left = multiply(divide(numerator, percentage, options.rejectUnderflow), 100, options.rejectUnderflow);
        continue;
      }
      const adjusted = percentage !== undefined && ['+', '-'].includes(operation) ? multiply(left, right, options.rejectUnderflow) : right;
      switch (operation) {
        case '+': left = add(left, adjusted); break;
        case '-': left = add(left, negate(adjusted)); break;
        case '*': left = multiply(left, right, options.rejectUnderflow); break;
        case '/': left = divide(left, right, options.rejectUnderflow); break;
        case '^': left = power(left, right, complex, options.rejectUnderflow); break;
        case 'ⁿ√': left = call('root', [right, left]); break;
        case 'ncr': left = combinatoric(left, right, false); break;
        case 'npr': left = combinatoric(left, right, true); break;
        case '∠': left = call('polar', [left, right]); break;
      }
    }
    depth--;
    lastPercent = percent;
    return left;
  }

  const result = parse(0);
  if (peek().type !== 'end') fail(`Unexpected “${peek().value}”. Check operators and parentheses.`);
  if (options.hardwarePercent) options.onPercent?.(lastPercent?.base ?? null);
  return checked(result);
}

function trimDecimal(value) {
  return value.includes('.') ? value.replace(/0+$/, '').replace(/\.$/, '') : value;
}

const displayDigits = options => Number.isInteger(options.digits) ? Math.max(0, Math.min(9, options.digits)) : 3;
const displayPrecision = options => Number.isInteger(options.precision) ? Math.max(1, Math.min(15, options.precision)) : /^norm/.test(options.notation || '') ? 10 : 12;
const SI_SYMBOLS = { '-15': 'f', '-12': 'p', '-9': 'n', '-6': 'μ', '-3': 'm', 0: '', 3: 'k', 6: 'M', 9: 'G', 12: 'T' };
const SI_EXPONENTS = Object.fromEntries(Object.entries(SI_SYMBOLS).filter(([, symbol]) => symbol).map(([power, symbol]) => [symbol, Number(power)]));

function sexagesimal(degrees, minutes, seconds) {
  if (![degrees, minutes, seconds].every(Number.isFinite) || minutes < 0 || minutes >= 60 || seconds < 0 || seconds >= 60) fail('Use finite degrees, and minutes/seconds from 0 up to 60.');
  return checked((degrees < 0 || Object.is(degrees, -0) ? -1 : 1) * (Math.abs(degrees) + minutes / 60 + seconds / 3600));
}

/** Coordinate conversions return both outputs; Pol/Rec expressions return the first. */
export function coordinates(kind, a, b, angle = 'DEG') {
  a = real(checked(a), 'Coordinate'); b = real(checked(b), 'Coordinate');
  const factor = { DEG: Math.PI / 180, RAD: 1, GRAD: Math.PI / 200 }[angle];
  if (!factor) fail('Choose DEG, RAD, or GRAD.');
  if (kind.toLowerCase() === 'pol') return [checked(Math.hypot(a, b)), checked(argument({ re: a, im: b }) / factor)];
  if (kind.toLowerCase() !== 'rec' || a < 0) fail('Rec needs a nonnegative radius.');
  const quadrant = b / ({ DEG: 90, RAD: Math.PI / 2, GRAD: 100 })[angle];
  const index = ((quadrant % 4) + 4) % 4;
  return Number.isSafeInteger(quadrant) ? [a * [1, 0, -1, 0][index], a * [0, 1, 0, -1][index]] : [checked(a * Math.cos(b * factor)), checked(a * Math.sin(b * factor))];
}

export function formatDMS(value, options = {}) {
  value = real(checked(value), 'DMS display');
  const factor = { DEG: 1, RAD: 180 / Math.PI, GRAD: .9 }[options.angle || 'DEG'];
  if (!factor) fail('Choose DEG, RAD, or GRAD.');
  const precision = Number.isInteger(options.precision) ? Math.max(0, Math.min(6, options.precision)) : 6;
  const total = Number((Math.abs(value * factor) * 3600).toFixed(precision));
  if (!Number.isFinite(total) || total >= 3600 * 1e7) fail('DMS display supports fewer than 10 million degrees.');
  const degrees = Math.floor(total / 3600), minutes = Math.floor((total - degrees * 3600) / 60);
  const seconds = trimDecimal((total - degrees * 3600 - minutes * 60).toFixed(precision));
  return `${value < 0 && total ? '−' : ''}${degrees}°${minutes}′${seconds}″`;
}

function formatReal(value, notation, precision, options = {}) {
  value = checked(value);
  if (notation === 'fix' && !options.engineeringSymbols) return value.toFixed(displayDigits(options));
  if ((notation === 'sci' || notation === 'scientific') && !options.engineeringSymbols) {
    const [mantissa, exponent] = value.toExponential(precision - 1).split('e');
    return `${options.precision === undefined ? trimDecimal(mantissa) : mantissa}e${Number(exponent) >= 0 ? '+' : ''}${Number(exponent)}`;
  }
  if (value === 0) return '0';
  if (notation === 'eng' || notation === 'engineering' || options.engineeringSymbols) {
    const [coefficient, powerOfTen] = value.toExponential(precision - 1).split('e');
    const decimalExponent = Number(powerOfTen);
    const shift = Number.isInteger(options.engineeringShift) ? options.engineeringShift : 0;
    if (Math.abs(shift) > 100) fail('Engineering display shift is limited to 100 steps.');
    let exponent = Math.floor(decimalExponent / 3) * 3 + shift * 3;
    let mantissa = Number(coefficient) * 10 ** (decimalExponent - exponent);
    if (!Number.isFinite(mantissa) || mantissa === 0) fail('Choose a smaller engineering display shift.');
    mantissa = Number(mantissa.toPrecision(precision));
    if (!shift && Math.abs(mantissa) >= 1000) { mantissa /= 1000; exponent += 3; }
    const text = notation === 'fix' ? mantissa.toFixed(displayDigits(options)) : String(mantissa);
    if (options.engineeringSymbols && own(SI_SYMBOLS, exponent)) return `${text}${SI_SYMBOLS[exponent] ? ` ${SI_SYMBOLS[exponent]}` : ''}`;
    return `${text}${exponent === 0 ? '' : `e${exponent > 0 ? '+' : ''}${exponent}`}`;
  }
  const upper = /^norm/.test(notation) ? 1e10 : 1e12, lower = notation === 'norm1' ? 1e-2 : 1e-9;
  const rounded = Number(value.toPrecision(precision));
  if (Math.abs(rounded) >= upper || Math.abs(rounded) < lower) return formatReal(value, 'sci', precision);
  const decimals = Math.max(0, precision - 1 - Math.floor(Math.log10(Math.abs(value))));
  return trimDecimal(value.toFixed(Math.min(decimals, 100)));
}

/** Format a result without mutating the full-precision value kept in memory. */
export function formatNumber(value, options = {}) {
  const precision = displayPrecision(options);
  const notation = options.notation || 'auto';
  value = checked(value);
  const formatted = number => {
    const [mantissa, ...suffix] = formatReal(number, notation, precision, options).split(/(?=e[+-]| [A-Za-zμ])/);
    let [whole, fraction] = mantissa.split('.');
    if (options.grouping) whole = whole.replace(/\B(?=(\d{3})+(?!\d))/g, options.decimalComma ? '.' : ',');
    return `${whole}${fraction === undefined ? '' : `${options.decimalComma ? ',' : '.'}${fraction}`}${suffix.join('')}`;
  };
  if (options.complexFormat === 'real') return formatted(parts(value).re);
  if (options.complexFormat === 'imag') return formatted(parts(value).im);
  if (options.complexFormat === 'polar') {
    const z = parts(value), angle = options.angle || 'DEG', factor = { DEG: Math.PI / 180, RAD: 1, GRAD: Math.PI / 200 }[angle];
    if (!factor) fail('Choose DEG, RAD, or GRAD.');
    const radius = Math.hypot(z.re, z.im), theta = radius === 0 ? 0 : argument(value) / factor;
    return `${formatted(radius)} ∠ ${formatted(theta)}${{ DEG: '°', RAD: 'r', GRAD: 'g' }[angle]}`;
  }
  if (!isComplex(value)) return formatted(value);
  const re = formatted(value.re);
  const im = Math.abs(value.im) === 1 ? '' : formatted(Math.abs(value.im));
  if (value.re === 0) return `${value.im < 0 ? '−' : ''}${im}i`;
  return `${re} ${value.im < 0 ? '−' : '+'} ${im}i`;
}

/** Reformat exact fraction text, or approximate a number within the denominator bound. */
export function toFraction(value, maxDenominator = 1000000, options = {}) {
  if (typeof value === 'string') {
    const parts = value.length <= 8195 && value.match(/^(-)?(?:(\d+) )?(\d+)(?:\/(\d+))?$/);
    if (!parts || parts[2] && !parts[4]) return null;
    try {
      const denominator = BigInt(parts[4] || 1);
      return fractionText(rational((BigInt(parts[2] || 0) * denominator + BigInt(parts[3])) * (parts[1] ? -1n : 1n), denominator), options);
    } catch { return null; }
  }
  if (typeof value !== 'number' || !Number.isFinite(value) || !Number.isSafeInteger(maxDenominator) || maxDenominator < 1) return null;
  if (value === 0) return '0';
  const sign = value < 0 ? '-' : '', target = Math.abs(value);
  if (Number.isInteger(target)) return Number.isSafeInteger(target) ? `${sign}${target}` : null;
  let remainder = target, p0 = 0, q0 = 1, p1 = 1, q1 = 0;
  let bestP = 0, bestQ = 1, bestError = Infinity;
  const consider = (p, q) => {
    if (q < 1 || q > maxDenominator || !Number.isSafeInteger(p) || p === 0) return;
    const error = Math.abs(p / q - target);
    if (error < bestError) { bestP = p; bestQ = q; bestError = error; }
  };
  for (let iteration = 0; iteration < 64; iteration++) {
    const whole = Math.floor(remainder);
    const p2 = whole * p1 + p0, q2 = whole * q1 + q0;
    if (q2 > maxDenominator || !Number.isSafeInteger(p2)) {
      if (q1 !== 0) {
        const steps = Math.floor((maxDenominator - q0) / q1);
        consider(steps * p1 + p0, steps * q1 + q0);
      }
      break;
    }
    consider(p2, q2);
    if (bestError <= Number.EPSILON * target * 4) break;
    const fractionalPart = remainder - whole;
    if (fractionalPart === 0) break;
    [p0, q0, p1, q1] = [p1, q1, p2, q2];
    remainder = 1 / fractionalPart;
    if (!Number.isFinite(remainder)) break;
  }
  if (bestError > target * 1e-10 || bestP === 0) return null;
  return fractionText({ n: BigInt(sign + bestP), d: BigInt(bestQ) }, options);
}

function fractionText(value, options) {
  const sign = value.n < 0n ? '-' : '', numerator = value.n < 0n ? -value.n : value.n;
  const whole = numerator / value.d, rest = numerator % value.d;
  return rest === 0n ? `${sign}${whole}` : (options.mixed || options.fractionFormat === 'mixed') && whole ? `${sign}${whole} ${rest}/${value.d}` : `${sign}${numerator}/${value.d}`;
}

/** Exact arithmetic shares the normal parser; unsupported functions return null, invalid input still throws. */
export function evaluateFraction(expression, options = {}) {
  try { return fractionText(evaluate(expression, { ...options, exact: true }), options); }
  catch (error) {
    if (error.code !== 'NO_EXACT_FRACTION') throw error;
    evaluate(expression, { ...options, onCoordinates: undefined });
    return null;
  }
}

/** Website key-step model: function plus its opening parenthesis is one step. */
export function countSteps(expression) {
  try {
    const tokens = tokenize(expression);
    return tokens.reduce((total, token, index) => total + (token.type === 'end' || token.type === '(' && isFunctionName(tokens[index - 1]?.value) ? 0
      : token.type === 'number' ? token.steps ?? (token.raw || String(token.value)).length
      : token.type === 'fraction' ? token.whole.length + token.numerator.length + token.denominator.length + 2 : 1), 0);
  } catch { return String(expression).replace(/\s/g, '').length; }
}
