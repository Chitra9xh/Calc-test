/**
 * Bounded scientific expression parser. No expression is executed as JavaScript.
 * Values use IEEE-754 doubles; complex values are { re, im }.
 */
const MAX_INPUT = 4096;
const MAX_TOKENS = 768;
const MAX_DEPTH = 96;
const own = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
const isComplex = value => value !== null && typeof value === 'object' && typeof value.re === 'number' && typeof value.im === 'number';
const parts = value => isComplex(value) ? value : { re: value, im: 0 };

function fail(message) {
  throw new Error(message);
}

function checked(value) {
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
  if (!isComplex(a) && !isComplex(b)) return checked(a + b);
  a = parts(a); b = parts(b);
  return checked({ re: a.re + b.re, im: a.im + b.im });
}

function negate(a) {
  return isComplex(a) ? checked({ re: -a.re, im: -a.im }) : checked(-a);
}

function multiply(a, b) {
  if (!isComplex(a) && !isComplex(b)) return checked(a * b);
  a = parts(a); b = parts(b);
  return checked({ re: a.re * b.re - a.im * b.im, im: a.re * b.im + a.im * b.re });
}

function divide(a, b) {
  if (!isComplex(a) && !isComplex(b)) {
    if (b === 0) fail('Division by zero is undefined.');
    return checked(a / b);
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

function power(a, b, complex) {
  const ar = parts(a), br = parts(b);
  if (ar.re === 0 && ar.im === 0) {
    if (br.re === 0 && br.im === 0) fail('Zero to the power zero is undefined.');
    if (br.im !== 0 || br.re < 0) fail('Zero cannot be raised to this power.');
    return 0;
  }
  if (!isComplex(a) && !isComplex(b) && (a >= 0 || Number.isInteger(b))) return checked(a ** b);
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
]);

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
      const number = input.slice(position).match(/^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/);
      if (!number) fail(`Invalid number at character ${position + 1}.`);
      tokens.push({ type: 'number', value: checked(Number(number[0])) });
      position += number[0].length;
      continue;
    }
    if (/[a-zA-Z_]/.test(char)) {
      const name = input.slice(position).match(/^[a-zA-Z_][a-zA-Z_0-9]*/)[0];
      const lower = name.toLowerCase();
      tokens.push({ type: lower === 'ncr' || lower === 'npr' ? 'combination' : 'name', value: lower });
      position += name.length;
      continue;
    }
    if (char === 'π') { tokens.push({ type: 'name', value: 'pi' }); position++; continue; }
    if (char === '√') { tokens.push({ type: 'name', value: 'sqrt' }); position++; continue; }
    if (char === '²' || char === '³') {
      tokens.push({ type: '^', value: '^' }, { type: 'number', value: char === '²' ? 2 : 3 });
      position++; continue;
    }
    const normalized = ({ '×': '*', '÷': '/', '−': '-', '⋅': '*', '·': '*' })[char] || char;
    if ('+-*/^!%(),'.includes(normalized)) {
      tokens.push({ type: normalized, value: normalized }); position++; continue;
    }
    fail(`Unexpected character “${char}” at character ${position + 1}.`);
  }
  tokens.push({ type: 'end', value: '' });
  return tokens;
}

/** Evaluate an expression using bounded parsing and explicitly supported functions. */
export function evaluate(expression, options = {}) {
  const tokens = tokenize(expression);
  const angle = String(options.angle || 'DEG').toUpperCase();
  if (!['DEG', 'RAD', 'GRAD'].includes(angle)) fail('Choose DEG, RAD, or GRAD.');
  const toRadians = angle === 'DEG' ? Math.PI / 180 : angle === 'GRAD' ? Math.PI / 200 : 1;
  const quarter = angle === 'DEG' ? 90 : angle === 'GRAD' ? 100 : Math.PI / 2;
  const complex = Boolean(options.complex);
  const variables = options.variables || {};
  let cursor = 0, depth = 0;
  const peek = () => tokens[cursor];
  const take = () => tokens[cursor++];
  const expect = type => {
    if (peek().type !== type) fail(type === ')' ? 'A closing parenthesis is missing.' : `Expected “${type}”.`);
    return take();
  };

  function knownValue(name) {
    if (name === 'pi') return Math.PI;
    if (name === 'e') return Math.E;
    if (name === 'ans') return validateValue(options.ans ?? 0);
    if (name === 'm') return validateValue(options.memory ?? 0);
    if (name === 'i') {
      if (!complex) fail('Use complex mode for the imaginary unit i.');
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
    return value;
  }

  function call(name, args) {
    const arity = ['random', 'rand'].includes(name) ? 0
      : ['ncr', 'npr', 'root', 'mod', 'polar', 'min', 'max'].includes(name) ? 2 : 1;
    if (args.length !== arity) fail(`${name} expects ${arity} ${arity === 1 ? 'argument' : 'arguments'}.`);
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
        return name === 'log' ? divide(result, Math.LN10) : checked(result);
      }
      case 'sqrt': return squareRoot(a, complex);
      case 'cbrt': return checked(Math.cbrt(scalar()));
      case 'root': {
        const n = real(b, 'Root degree');
        if (n === 0) fail('Root degree cannot be zero.');
        if (!isComplex(a) && a < 0 && Number.isInteger(n) && Math.abs(n % 2) === 1) return checked(-((-a) ** (1 / n)));
        return power(a, 1 / n, complex);
      }
      case 'abs': return checked(isComplex(a) ? Math.hypot(a.re, a.im) : Math.abs(a));
      case 'exp': return isComplex(a) ? complexExp(a) : checked(Math.exp(a));
      case 'floor': case 'ceil': case 'round': return checked(Math[name](scalar()));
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
      case 'conj': return isComplex(a) ? checked({ re: a.re, im: -a.im }) : a;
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
    if (token.type === 'number') return token.value;
    if (token.type === '+' || token.type === '-') {
      const value = parse(40);
      return token.type === '-' ? negate(value) : value;
    }
    if (token.type === '(') {
      const result = parse(0); expect(')'); return result;
    }
    if (token.type === 'name' || token.type === 'combination') {
      if (functionNames.has(token.value)) {
        if (peek().type !== '(') fail(`Write ${token.value}(…) with parentheses.`);
        take();
        const args = [];
        if (peek().type !== ')') {
          do {
            if (args.length >= 2) fail(`${token.value} has too many arguments.`);
            args.push(parse(0));
            if (peek().type !== ',') break;
            take();
          } while (true);
        }
        expect(')');
        return call(token.value, args);
      }
      return knownValue(token.value);
    }
    if (token.type === 'end') fail(cursor === 1 ? 'Enter an expression first.' : 'The expression is incomplete.');
    fail(`Unexpected “${token.value}”.`);
  }

  function parse(minimum) {
    if (++depth > MAX_DEPTH) fail('This expression is nested too deeply.');
    let left = prefix();
    while (true) {
      const token = peek();
      if (token.type === '!' || token.type === '%') {
        if (50 < minimum) break;
        take(); left = token.type === '!' ? factorial(left) : divide(left, 100); continue;
      }
      const implicit = token.type === '(' || token.type === 'name';
      const operation = implicit ? '*' : token.type === 'combination' ? token.value : token.type;
      const priority = ({ '+': 10, '-': 10, '*': 20, '/': 20, ncr: 30, npr: 30, '^': 40 })[operation];
      if (priority === undefined || priority < minimum) break;
      if (!implicit) take();
      const right = parse(operation === '^' ? priority : priority + 1);
      switch (operation) {
        case '+': left = add(left, right); break;
        case '-': left = add(left, negate(right)); break;
        case '*': left = multiply(left, right); break;
        case '/': left = divide(left, right); break;
        case '^': left = power(left, right, complex); break;
        case 'ncr': left = combinatoric(left, right, false); break;
        case 'npr': left = combinatoric(left, right, true); break;
      }
    }
    depth--;
    return left;
  }

  const result = parse(0);
  if (peek().type !== 'end') fail(`Unexpected “${peek().value}”. Check operators and parentheses.`);
  return checked(result);
}

function trimDecimal(value) {
  return value.includes('.') ? value.replace(/0+$/, '').replace(/\.$/, '') : value;
}

function formatReal(value, notation, precision) {
  value = checked(value);
  if (value === 0) return '0';
  if (notation === 'sci' || notation === 'scientific') {
    const [mantissa, exponent] = value.toExponential(precision - 1).split('e');
    return `${trimDecimal(mantissa)}e${Number(exponent) >= 0 ? '+' : ''}${Number(exponent)}`;
  }
  if (notation === 'eng' || notation === 'engineering') {
    const [coefficient, powerOfTen] = value.toExponential(precision - 1).split('e');
    const decimalExponent = Number(powerOfTen);
    let exponent = Math.floor(decimalExponent / 3) * 3;
    let mantissa = Number(coefficient) * 10 ** (decimalExponent - exponent);
    mantissa = Number(mantissa.toPrecision(precision));
    if (Math.abs(mantissa) >= 1000) { mantissa /= 1000; exponent += 3; }
    return `${String(mantissa)}${exponent === 0 ? '' : `e${exponent > 0 ? '+' : ''}${exponent}`}`;
  }
  if (Math.abs(value) >= 1e12 || Math.abs(value) < 1e-9) return formatReal(value, 'sci', precision);
  const decimals = Math.max(0, precision - 1 - Math.floor(Math.log10(Math.abs(value))));
  return trimDecimal(value.toFixed(Math.min(decimals, 100)));
}

/** Format a result without mutating the full-precision value kept in memory. */
export function formatNumber(value, options = {}) {
  const precision = Number.isInteger(options.precision) ? Math.max(1, Math.min(15, options.precision)) : 12;
  const notation = options.notation || 'auto';
  value = checked(value);
  if (!isComplex(value)) return formatReal(value, notation, precision);
  const re = formatReal(value.re, notation, precision);
  const im = Math.abs(value.im) === 1 ? '' : formatReal(Math.abs(value.im), notation, precision);
  if (value.re === 0) return `${value.im < 0 ? '−' : ''}${im}i`;
  return `${re} ${value.im < 0 ? '−' : '+'} ${im}i`;
}

/** Return a close bounded rational approximation, or null when none is suitable. */
export function toFraction(value, maxDenominator = 1000000) {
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
  return `${sign}${bestP}${bestQ === 1 ? '' : `/${bestQ}`}`;
}
