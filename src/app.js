import { initHardware } from './hardware.js';
import { evaluate, evaluateFraction, formatNumber, formatDMS, toFraction, countSteps } from './engine.js';
import { parseDataset, parseDataRecords, statistics, regression, regressionPredict, normalDistribution, normalizedVariate, convertBase, solvePolynomial, solveLinearSystem, evaluateFormula, evaluateStatements, expressionVariables, solveExpression } from './advanced.js';

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const expression = $('#expression');
const storageKey = '100ms-workspace-v1';
const registerNames = [...'ABCDEFMXY'];
const modes = ['scientific', 'complex', 'statistics', 'equations', 'base', 'calculus'];
const validValue = (value) => typeof value === 'number' ? Number.isFinite(value) : value !== null && typeof value === 'object' && Number.isFinite(value.re) && Number.isFinite(value.im);
const cloneValue = (value) => typeof value === 'number' ? value : { re: value.re, im: value.im };
let stored = {};
let storageAvailable = true;
try { stored = JSON.parse(localStorage.getItem(storageKey) || '{}') || {}; } catch { storageAvailable = false; }
if (typeof stored !== 'object' || Array.isArray(stored)) stored = {};
const state = {
  view: ['hardware','workspace'].includes(stored.view) ? stored.view : undefined,
  angle: ['DEG', 'RAD', 'GRAD'].includes(stored.angle) ? stored.angle : 'DEG',
  notation: ['auto', 'norm1', 'norm2', 'fix', 'sci', 'eng'].includes(stored.notation) ? stored.notation : 'auto',
  digits: Number.isInteger(stored.digits) && stored.digits >= 0 && stored.digits <= 9 ? stored.digits : 3,
  precision: Number.isInteger(stored.precision) && stored.precision >= 1 && stored.precision <= 10 ? stored.precision : 10,
  decimalComma: stored.decimalComma === true, grouping: stored.grouping === true,
  engineeringSymbols: stored.engineeringSymbols === true, engineeringShift: 0,
  fractionFormat: stored.fractionFormat === 'mixed' ? 'mixed' : 'improper',
  complexFormat: ['rectangular','polar','real','imag'].includes(stored.complexFormat) ? stored.complexFormat : 'rectangular',
  classic: stored.classic === true,
  contrast: Number.isFinite(stored.contrast) && stored.contrast >= 70 && stored.contrast <= 140 ? stored.contrast : 100,
  registers: Object.fromEntries(registerNames.map(name => [name, validValue(stored.registers?.[name]) ? cloneValue(stored.registers[name]) : 0])),
  theme: ['light', 'dark'].includes(stored.theme) ? stored.theme : 'light',
  mode: modes.includes(stored.mode) ? stored.mode : 'scientific',
  ans: validValue(stored.ans) ? cloneValue(stored.ans) : 0,
  memory: validValue(stored.memory) ? cloneValue(stored.memory) : 0,
  value: validValue(stored.value) ? cloneValue(stored.value) : 0,
  expression: typeof stored.expression === 'string' ? stored.expression.slice(0, 1000) : '',
  x: typeof stored.x === 'string' ? stored.x.slice(0, 100) : '0',
  history: Array.isArray(stored.history) ? stored.history.filter(item => item && typeof item.expression === 'string' && item.expression.length <= 1000 && validValue(item.value) && ['scientific', 'complex', 'base'].includes(item.mode) && ['DEG', 'RAD', 'GRAD'].includes(item.angle)).slice(0, 50) : [],
  justEvaluated: !!stored.justEvaluated,
  hardwarePercent: stored.hardwarePercent === true,
};
let shifted = false;
let fraction = false;
let toastTimer;
let calculationError = false;
let historyIndex = -1;
let sequence = null, sequenceIndex = 0, calcFormula = null, dialogOperation = 'calc';
let dmsDisplay = false, insertMode = true, exactFraction = null, component = false;
let equationRoots = null, equationComponent = false;
let idleTimer, baseSequence = null, hardware;
const classicLimits = () => state.classic || document.body.classList.contains('hardware-active');

function persist() {
  state.expression = expression.value;
  state.x = $('#variable-x').value;
  try { localStorage.setItem(storageKey, JSON.stringify(state)); storageAvailable = true; }
  catch { storageAvailable = false; }
  $('.history-footer > span').lastChild.textContent = storageAvailable ? ' Saved on this device' : ' This session only';
}

function toast(message) {
  if (document.body.classList.contains('hardware-active')) { $('#hw-announcement').textContent=message; return; }
  clearTimeout(toastTimer);
  $('#toast').textContent = message;
  $('#toast').hidden = false;
  toastTimer = setTimeout(() => { $('#toast').hidden = true; }, 2800);
}

function formatOptions(notation = state.notation) {
  if (classicLimits() && notation === 'auto') notation = 'norm1';
  return { notation, precision: notation === 'sci' ? state.precision : classicLimits() || notation.startsWith('norm') ? 10 : 12,
    digits:state.digits, engineeringSymbols:state.engineeringSymbols, decimalComma:state.decimalComma,
    grouping:state.grouping, fractionFormat:state.fractionFormat, complexFormat:'rectangular', angle:state.angle };

}
function formatted(value, notation = state.notation) { return formatNumber(value, formatOptions(notation)); }
function valueInput(value) { const text = typeof value === 'number' ? String(value) : `(${value.re}+(${value.im})i)`; return state.decimalComma ? text.replace(/\./g, ',') : text; }
function clearFlow() { sequence = null; sequenceIndex = 0; calcFormula = null; state.justEvaluated = false; $('#coordinate-result').hidden = true; }
function setRegister(name, value) {
  state.registers[name] = cloneValue(value);
  if (name === 'M') state.memory = cloneValue(value);
  if (name === 'X') $('#variable-x').value = valueInput(value);
}
function renderRegisters() {
  state.registers.M = cloneValue(state.memory);
  $('#register-value').value = valueInput(state.registers[$('#register').value]);
  $('#register-summary').textContent = registerNames.map(name => `${name} = ${formatted(state.registers[name], 'auto')}`).join(' · ');
}
function clearStatRegisters() { for (const name of registerNames.filter(name => name !== 'M')) setRegister(name, 0); renderRegisters(); }
function addHistory(record) {
  state.history.unshift(record); state.history = state.history.slice(0,50);
  // ponytail: Classic replay budgets display tokens, not undocumented firmware bytes; use firmware encoding if exact emulation is needed.
  if (classicLimits()) while (state.history.length > 1 && state.history.reduce((n,item) => n + countSteps(item.expression) + 8, 0) > 150) state.history.pop();
  historyIndex = -1; renderHistory();
}
function stepCount() {
  const steps = countSteps(expression.value);
  $('#step-count').textContent = classicLimits() ? `${steps}/79 steps${steps >= 73 ? ' · buffer nearly full' : ''}` : '';
  expression.classList.toggle('buffer-warning', classicLimits() && steps >= 73);
  return steps;
}

function setTheme(theme) {
  state.theme = theme;
  document.documentElement.dataset.theme = theme;
  $('#theme-toggle').setAttribute('aria-label', `Switch to ${theme === 'light' ? 'dark' : 'light'} theme`);
  $('#theme-toggle').setAttribute('aria-pressed', String(theme === 'dark'));
  $('meta[name="theme-color"]').content = theme === 'light' ? '#f5f5ef' : '#151e19';
}

function showError(error) {
  calculationError = true;
  $('#calc-error').textContent = error.message || 'Please check your expression.';
  $('#calc-error').hidden = false;
  $('#display').classList.add('has-error');
  expression.setAttribute('aria-invalid', 'true');
  $('#result').textContent = 'Error';
  $('#display-status').textContent = 'Edit the expression and try again.';
  state.justEvaluated = false;
}

function clearError() {
  calculationError = false;
  $('#calc-error').hidden = true;
  $('#calc-error').textContent = '';
  $('#display').classList.remove('has-error');
  expression.removeAttribute('aria-invalid');
}

function displayValue(status) {
  let output = formatNumber(state.value,{...formatOptions(),engineeringShift:state.engineeringShift,complexFormat:state.mode === 'complex' ? state.complexFormat : 'rectangular'});
  if (fraction && typeof state.value === 'number') output = exactFraction || toFraction(state.value, 1000000, { mixed: state.fractionFormat === 'mixed' }) || output;
  if (dmsDisplay && typeof state.value === 'number') output = formatDMS(state.value, { angle: state.angle });
  if (component) {
    const z = typeof state.value === 'number' ? {re:state.value,im:0} : state.value, second = component === 'second', polar = state.complexFormat === 'polar';
    output = polar ? formatted(second ? (z.re || z.im ? evaluate('arg(z)',{angle:state.angle,complex:true,variables:{z}}) : 0) : Math.hypot(z.re,z.im)) + (second ? ' ∠' : '') : formatted(second ? z.im : z.re) + (second ? 'i' : '');
  }
  $('#component-flag').hidden = state.mode !== 'complex' && typeof state.value === 'number';
  $('#result').textContent = output;
  $('#result').style.fontSize = output.length > 21 ? '23px' : output.length > 15 ? '29px' : '';
  $('#answer-preview').textContent = `Ans = ${formatted(state.ans, 'auto')}`;
  $('#angle-flag').textContent = state.angle;
  $('#calculus-angle').textContent = state.angle;
  $('#memory-flag').hidden = typeof state.memory === 'number' ? state.memory === 0 : state.memory.re === 0 && state.memory.im === 0;
  $('#memory-flag').title = `Memory = ${formatted(state.memory, 'auto')}`;
  $('[data-action="fraction"]').setAttribute('aria-pressed', String(fraction));
  if (status) $('#display-status').textContent = status;
}

function setAngle(angle) {
  const changed = state.angle !== angle;
  state.angle = angle;
  clearFlow();
  $$('[data-angle]').forEach(button => {
    button.classList.toggle('selected', button.dataset.angle === angle);
    button.setAttribute('aria-pressed', String(button.dataset.angle === angle));
  });
  if (changed) { $('#calculus-results').replaceChildren(); $('#equation-results').replaceChildren(); $('#calculus-error').hidden = true; $('#equation-error').hidden = true; }
  clearError();
  displayValue(expression.value ? 'Previous result · press Enter with the new angle.' : 'Ready when you are.');
}

function setMode(mode) {
  const changed = state.mode !== mode;
  state.mode = mode;
  if (changed) {
    clearFlow();
    if (mode === 'statistics' && $('#stats-kind').value !== 'summary') clearStatRegisters();
  }
  $$('.workspace-settings .settings-grid input, .workspace-settings .settings-grid select, [data-angle], #notation').forEach(control => { control.disabled = mode === 'base'; });
  $('#solve-open').hidden = mode === 'complex';
  $$('.mode-tab').forEach(button => {
    const selected = button.dataset.mode === mode;
    button.classList.toggle('active', selected);
    button.setAttribute('aria-selected', String(selected));
    button.tabIndex = selected ? 0 : -1;
  });
  $$('.panel').forEach(panel => { panel.hidden = true; });
  if (mode === 'scientific' || mode === 'complex') {
    $('#panel-calculator').hidden = false;
    $('#panel-calculator').setAttribute('aria-labelledby', `tab-${mode}`);
    $('#complex-functions').hidden = mode !== 'complex';
    $('#instrument-mode').textContent = mode === 'complex' ? 'COMPLEX' : 'SCIENTIFIC';
    $('#expression-hint').hidden = false;
  } else {
    $(`#panel-${mode}`).hidden = false;
    $('#expression-hint').hidden = true;
  }
  clearError();
  displayValue(changed && expression.value ? 'Previous result · press Enter in this mode.' : undefined);
}

function setShift(value) {
  shifted = value;
  $('[data-action="shift"]').setAttribute('aria-pressed', String(value));
  $('#shift-flag').hidden = !value;
  $$('[data-alt-label]').forEach(button => {
    if (!button.dataset.baseLabel) {
      button.dataset.baseLabel = button.querySelector('.key-label').textContent;
      button.dataset.baseAria = button.getAttribute('aria-label') || button.dataset.baseLabel;
    }
    button.querySelector('.key-label').textContent = value ? button.dataset.altLabel : button.dataset.baseLabel;
    button.querySelector('.key-alternate').textContent = value ? button.dataset.baseLabel : button.dataset.altLabel;
    button.setAttribute('aria-label', value ? (button.dataset.action === 'memory-add' ? 'Subtract from memory' : button.dataset.altLabel) : button.dataset.baseAria);
  });
}

function focusExpression(position = expression.value.length) {
  expression.focus({ preventScroll: true });
  expression.setSelectionRange(position, position);
}

function markEdited(hardwarePercent = document.body.classList.contains('hardware-active')) {
  state.hardwarePercent = hardwarePercent === true;
  fraction = false; dmsDisplay = false; component = false; exactFraction = null; clearFlow();
  historyIndex = -1;
  stepCount();
  clearError();
  displayValue(expression.value ? 'Previous result · press Enter to calculate.' : 'Ready when you are.');
  persist();
}

function insert(text) {
  let start = expression.selectionStart ?? expression.value.length;
  let end = expression.selectionEnd ?? start;
  if (state.justEvaluated && start === end && end === expression.value.length) {
    expression.value = /^[+\-*/^!%²³⁻]|^\s*n[PC]r\b/.test(text) ? 'Ans' : '';
    start = end = expression.value.length;
  }
  if (!insertMode && start === end) end = Math.min(expression.value.length, start + text.length);
  if ((text === 'E' || text === 'M' && state.engineeringSymbols) && /[\d.)A-FMXY]$/.test(expression.value.slice(0,start))) text = '*' + text;
  if (state.decimalComma && (text === ',' || text === '.')) text = text === ',' ? ';' : ',';
  const next = expression.value.slice(0, start) + text + expression.value.slice(end);
  if (next.length > 1000) { toast('Keep expressions under 1,000 characters.'); return; }
  expression.value = next;
  focusExpression(start + text.length);
  markEdited();
}

function readX() {
  const text = $('#variable-x').value.trim();
  if (!text) throw new Error('Enter a value for X under More functions.');
  return evaluate(text, { ...formatOptions(), angle: state.angle, ans: state.ans, memory: state.memory, variables: state.registers, complex: state.mode === 'complex' });
}
function options(text = expression.value, bindX = false, hardwarePercent = false) {
  if (classicLimits() && countSteps(text) > 79) throw new Error('Classic input allows 79 steps. Shorten the expression or turn off Classic limits.');
  const decimalComma = !document.body.classList.contains('hardware-active') && state.decimalComma;
  const names = text.trim() ? expressionVariables(text,{decimalComma}) : [];
  if (classicLimits() && state.mode === 'complex' && names.some(name => 'DEFXY'.includes(name))) throw new Error('Classic CMPLX uses A, B, C, and M. Turn off Classic limits to use other registers.');
  const variables = { ...state.registers, M: cloneValue(state.memory) };
  if (!bindX && names.includes('X')) variables.X = readX();
  return { ...formatOptions(), decimalComma, hardwarePercent, angle: state.angle, ans: state.ans, memory: state.memory, variables, complex: state.mode === 'complex' };
}
function calculate(advance = false, onPercent) {
  if (!expression.value.trim()) { focusExpression(); return state.value; }
  if (!calculationError && (state.justEvaluated || !advance && sequence && sequenceIndex > 0)) return state.value;
  try {
    if (!sequence) {
      const inputOptions = options(expression.value,false,state.hardwarePercent);
      sequence = { source: expression.value, options: inputOptions, steps: evaluateStatements(expression.value, { ...inputOptions, onPercent }) };
      sequenceIndex = 0;
    }
    const step = sequence.steps[sequenceIndex++];
    state.value = cloneValue(step.value); state.ans = cloneValue(step.value);
    for (const name of registerNames) if (validValue(step.variables?.[name])) setRegister(name, step.variables[name]);
    state.justEvaluated = sequenceIndex === sequence.steps.length;
    $('#equation-results').replaceChildren(); $('#calculus-results').replaceChildren();
    fraction = false; dmsDisplay = false; component = false; exactFraction = null; state.engineeringShift = 0;
    try { exactFraction = evaluateFraction(step.expression.replace(/^\s*[A-FMXY]\s*=\s*/, ''), { ...sequence.options, ...(step.context || {}), mixed: state.fractionFormat === 'mixed' }); } catch { /* Numerical functions and assignments may have no exact fraction. */ }
    clearError(); renderRegisters();
    displayValue(sequence.steps.length > 1 ? `Statement ${sequenceIndex}/${sequence.steps.length}${state.justEvaluated ? ' · complete' : ' · press = for next'}` : 'Calculated · ready for your next idea.');
    const coordinate = step.coordinates;
    if (coordinate) {
      $('#coordinate-result').hidden = false;
      $('#coordinate-result').textContent = `E = ${formatted(state.registers.E)} · F = ${formatted(state.registers.F)}`;
    }
    addHistory({ expression: step.expression, value: cloneValue(step.value), angle: state.angle, mode: state.mode, context: { ...sequence.options, ...(step.context || {}) }, at: new Date().toISOString() });
    persist(); focusExpression(); return step.value;
  } catch (error) { sequence = null; showError(error); return null; }
}

function clearExpression() {
  expression.value = '';
  state.hardwarePercent = false;
  clearFlow(); exactFraction = null; dmsDisplay = false; component = false; stepCount();
  state.value = 0;
  fraction = false;
  setShift(false);
  clearError();
  displayValue('Ready when you are.');
  persist();
  focusExpression();
}

function deleteCharacter() {
  const start = expression.selectionStart ?? expression.value.length;
  const end = expression.selectionEnd ?? start;
  const nextStart = start === end ? Math.max(0, start - 1) : start;
  expression.value = expression.value.slice(0, nextStart) + expression.value.slice(end);
  focusExpression(nextStart);
  markEdited();
}

function toggleFraction() {
  if (calculationError) return;
  if (!state.justEvaluated && expression.value.trim() && calculate() === null) return;
  if (typeof state.value !== 'number') { toast('Fraction display is available for real answers.'); return; }
  if (!fraction && !exactFraction && !toFraction(state.value)) { toast('A close fraction is not available within the denominator limit.'); return; }
  fraction = !fraction;
  displayValue(fraction ? (exactFraction ? 'Exact rational result.' : 'Fraction approximation · denominator ≤ 1,000,000.') : 'Decimal display · full precision retained.');
}

function action(name) {
  if (name === 'calc' || name === 'solve') { try { openCalculationDialog(name); } catch (error) { showError(error); } return; }
  if (name === 'dms' || name === 'engineering' || name === 'engineering-back' || name === 'component') {
    if (calculate() === null) return;
    fraction = false;
    if (name === 'dms') { if (typeof state.value !== 'number') { toast('DMS requires a real result.'); return; } dmsDisplay = !dmsDisplay; }
    else if (name === 'component') component = component === 'second' ? 'first' : 'second';
    else { state.engineeringShift = state.notation === 'eng' ? state.engineeringShift + (name === 'engineering' ? 1 : -1) : 0; state.notation = 'eng'; $('#notation').value = 'eng'; dmsDisplay = false; }
    try { displayValue(); persist(); } catch (error) { dmsDisplay = false; state.engineeringShift = 0; showError(error); }
    return;
  }
  if (name === 'insert-mode') { insertMode = !insertMode; $('[data-action="insert-mode"]').setAttribute('aria-pressed', String(insertMode)); $('[data-action="insert-mode"]').textContent = insertMode ? 'INS' : 'OVR'; return; }
  if (name.startsWith('register-')) {
    const register = $('#register').value;
    try {
      if (name === 'register-recall') insert(register);
      else { const value = name === 'register-store' ? calculate() : evaluateFormula($('#register-value').value, { ...options('', true), complex: true }); if (value !== null) setRegister(register, value); }
      if (name !== 'register-recall') { clearFlow(); exactFraction = null; }
      renderRegisters(); displayValue(); persist();
    } catch (error) { showError(error); }
    return;
  }
  if (name === 'shift') { setShift(!shifted); return; }
  if (name === 'equals') calculate(true);
  else if (name === 'clear') clearExpression();
  else if (name === 'delete') deleteCharacter();
  else if (name === 'fraction') toggleFraction();
  else if (name === 'exponent') {
    // Insert a complete power operator; an unfinished exponent must not become Euler's e.
    insert('*10^');
  } else if (name === 'negate') {
    expression.value = state.justEvaluated ? '-Ans' : expression.value ? `-(${expression.value})` : '-';
    focusExpression();
    markEdited();
  } else if (name === 'memory-clear') {
    state.memory = 0; clearFlow(); exactFraction = null; renderRegisters();
    if (calculationError) $('#memory-flag').hidden = true;
    else displayValue();
    $('#equation-results').replaceChildren(); $('#calculus-results').replaceChildren();
    persist(); toast('Memory cleared.');
  } else if (name === 'memory-recall') insert('M');
  else if (name === 'memory-add') {
    const value = calculate();
    if (value !== null) {
      try {
        state.memory = evaluate(shifted ? 'M-Ans' : 'M+Ans', { memory: state.memory, ans: value, complex: true });
        $('#equation-results').replaceChildren(); $('#calculus-results').replaceChildren();
        clearFlow(); exactFraction = null; renderRegisters(); displayValue(); persist(); toast(`Memory = ${formatted(state.memory, 'auto')}`);
      } catch (error) { showError(error); }
    }
  }
  setShift(false);
}

function recallHistory(index) {
  const entry = state.history[index]; if (!entry) return;
  state.hardwarePercent = entry.context?.hardwarePercent === true;
  setMode(entry.mode); setAngle(entry.angle); clearFlow();
  if (entry.context) {
    state.decimalComma = entry.context.decimalComma === true; state.engineeringSymbols = entry.context.engineeringSymbols === true;
    if (['auto','norm1','norm2','fix','sci','eng'].includes(entry.context.notation)) state.notation = entry.context.notation;
    if (Number.isInteger(entry.context.digits) && entry.context.digits >= 0 && entry.context.digits <= 9) state.digits = entry.context.digits;
    if (Number.isInteger(entry.context.precision) && entry.context.precision >= 1 && entry.context.precision <= 10) state.precision = entry.context.precision;
    for (const name of registerNames) if (validValue(entry.context.variables?.[name])) setRegister(name, entry.context.variables[name]);
    if (validValue(entry.context.memory)) state.memory = cloneValue(entry.context.memory);
    if (validValue(entry.context.ans)) state.ans = cloneValue(entry.context.ans);
  }
  if (entry.mode === 'base') { $('#base-input').value = entry.expression; $('#base-from').value = entry.base || '10'; baseSequence = null; showBase(convertBase(entry.expression,Number($('#base-from').value))); $('#base-input').focus(); }
  else {
    expression.value = entry.expression; state.value = cloneValue(entry.value);
    fraction = false; dmsDisplay = false; component = false; exactFraction = null; clearError();
    displayValue('Recalled result · Enter recalculates with its saved inputs.'); focusExpression(); stepCount();
  }
  historyIndex = index; syncSettings(); renderRegisters(); persist();
  if (entry.solve) { openCalculationDialog('solve'); $('#solve-variable').value = entry.solve.variable; $('#solve-guess').value = entry.solve.initial; syncSolveTarget(); }
}

function renderHistory() {
  const list = $('#history-list');
  list.replaceChildren();
  $('#history-count').textContent = state.history.length;
  $('#history-clear').disabled = !state.history.length;
  $('#history-export').disabled = !state.history.length;
  $('#history-copy').disabled = !state.history.length;
  if (!state.history.length) {
    const empty = document.createElement('div');
    empty.className = 'history-empty';
    empty.innerHTML = '<span class="empty-symbol" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M7 4h10v16H7zM10 8h4M10 12h4M10 16h2"/></svg></span><h3>A clean slate.</h3><p>Your calculations will find a home here. Start with a little curiosity.</p>';
    list.append(empty);
    return;
  }
  state.history.forEach((item, index) => {
    const button = document.createElement('button');
    button.className = 'history-item';
    button.type = 'button';
    button.title = 'Recall expression and result';
    button.setAttribute('aria-label', `Recall ${item.expression}, result ${formatted(item.value, 'auto')}`);
    const expr = document.createElement('span'); expr.className = 'history-expression'; expr.textContent = item.expression;
    const value = document.createElement('span'); value.className = 'history-value'; value.textContent = `= ${formatted(item.value, 'auto')}`;
    const meta = document.createElement('span'); meta.className = 'history-meta'; meta.textContent = `${item.mode === 'base' ? 'BASE' : item.mode === 'complex' ? 'CMPLX' : 'COMP'} · ${item.angle}`;
    button.append(expr, value, meta);
    button.addEventListener('click', () => recallHistory(index));
    list.append(button);
  });
}

function exportHistory() {
  const lines = ['100MS · Calculation history', new Date().toLocaleString(), '', ...state.history.map(item => `[${item.mode === 'base' ? 'BASE' : item.mode === 'complex' ? 'CMPLX' : 'COMP'} · ${item.angle}] ${item.expression}\n= ${formatted(item.value, 'auto')}\n`)];
  const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url; link.download = '100ms-calculation-history.txt'; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast('History exported.');
}

function results(target, entries, note) {
  target.replaceChildren();
  for (const [label, value, wide] of entries) {
    const tile = document.createElement('dl'); tile.className = `result-tile${wide ? ' wide' : ''}`;
    const term = document.createElement('dt'); term.textContent = label;
    const answer = document.createElement('dd'); answer.textContent = value === null ? 'Undefined' : typeof value === 'string' ? value : formatted(value);
    tile.append(term, answer); target.append(tile);
  }
  if (note) { const p = document.createElement('p'); p.className = 'result-note'; p.textContent = note; target.append(p); }
}

function runTool(prefix, operation) {
  $(`#${prefix}-error`).hidden = true;
  $(`#${prefix}-error`).textContent = '';
  $(`#${prefix}-results`).replaceChildren();
  try { operation(); } catch (error) {
    $(`#${prefix}-error`).textContent = error.message || 'Please check your inputs.';
    $(`#${prefix}-error`).hidden = false;
  }
}

function numberField(element, label) {
  if (!element.value.trim()) throw new Error(`Enter ${label}.`);
  const value = evaluateFormula(element.value, options(element.value));
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`${label} must be a finite real number.`);
  return value;
}

function renderEquationFields() {
  const kind = $('#equation-kind').value; equationRoots = null;
  const target = $('#equation-fields'); target.replaceChildren();
  if (kind === 'quadratic' || kind === 'cubic') {
    const count = kind === 'quadratic' ? 3 : 4;
    const defaults = kind === 'quadratic' ? [1, -3, 2] : [1, -2, -1, 2];
    const preview = document.createElement('p'); preview.className = 'equation-preview'; preview.textContent = kind === 'quadratic' ? 'ax² + bx + c = 0' : 'ax³ + bx² + cx + d = 0';
    const row = document.createElement('div'); row.className = `coefficient-row${count === 3 ? ' three' : ''}`;
    for (let i = 0; i < count; i++) {
      const label = document.createElement('label'); const name = 'abcd'[i]; label.textContent = name;
      const input = document.createElement('input'); input.id = `coefficient-${i}`; input.value = defaults[i]; input.type = 'text'; input.inputMode = 'decimal'; input.required = true; input.setAttribute('aria-label', `Coefficient ${name}`);
      label.append(input); row.append(label);
    }
    target.append(preview, row);
  } else {
    const count = kind === 'system2' ? 2 : 3;
    const defaults = count === 2 ? [[2, 1, 5], [1, -1, 1]] : [[1, 1, 1, 6], [2, -1, 1, 3], [1, 2, -1, 2]];
    const hint = document.createElement('p'); hint.className = 'field-hint'; hint.textContent = `Enter each row as ${count === 2 ? 'ax + by = c' : 'ax + by + cz = d'}.`;
    target.append(hint);
    for (let r = 0; r < count; r++) {
      const row = document.createElement('div'); row.className = 'system-row';
      for (let c = 0; c <= count; c++) {
        const label = document.createElement('label'); label.textContent = c === count ? '= value' : `${'xyz'[c]} coefficient`;
        const input = document.createElement('input'); input.id = `system-${r}-${c}`; input.value = defaults[r][c]; input.type = 'text'; input.inputMode = 'decimal'; input.required = true; input.setAttribute('aria-label', `Equation ${r + 1}, ${c === count ? 'right side' : 'xyz'[c] + ' coefficient'}`);
        label.append(input); row.append(label);
      }
      target.append(row);
    }
  }
  $('#equation-results').replaceChildren(); $('#equation-error').hidden = true;
}

function openCalculationDialog(operation) {
  if (!expression.value.trim()) { toast('Enter a formula first.'); focusExpression(); return; }
  if (operation === 'solve' && state.mode !== 'scientific') { toast('SOLVE is available in Scientific mode.'); return; }
  dialogOperation = operation; calcFormula = expression.value;
  $('#calc-dialog-title').textContent = operation === 'solve' ? 'SOLVE · find an unknown' : 'CALC · substitute values';
  $('#calc-submit').textContent = operation === 'solve' ? 'Solve equation' : 'Evaluate values';
  $('#calc-formula').textContent = calcFormula; $('#solve-fields').hidden = operation !== 'solve';
  $('#calc-dialog-error').hidden = true; $('#calc-dialog-result').textContent = '';
  const target = $('#calc-variables'); target.replaceChildren();
  for (const name of expressionVariables(operation === 'solve' ? calcFormula.replace(/=/g,'+') : calcFormula,{decimalComma:state.decimalComma})) {
    const label = document.createElement('label'); label.textContent = name;
    const input = document.createElement('input'); input.type = 'text'; input.dataset.variable = name; input.id = `calc-variable-${name}`;
    input.value = name === 'X' ? $('#variable-x').value || '0' : valueInput(name === 'M' ? state.memory : state.registers[name]);
    input.setAttribute('aria-label', `Value of ${name}`); input.required = true; label.append(input); target.append(label);
  }
  syncSolveTarget(); $('#calc-dialog').showModal();
}
function syncSolveTarget() {
  for (const input of $$('#calc-variables input')) {
    input.disabled = dialogOperation === 'solve' && input.dataset.variable === $('#solve-variable').value;
    input.parentElement.hidden = input.disabled;
  }
}
$('#solve-variable').addEventListener('change',syncSolveTarget);
$('#calc-form').addEventListener('submit', event => {
  event.preventDefault(); $('#calc-dialog-error').hidden = true;
  try {
    const inputs = Object.fromEntries($$('#calc-variables input').filter(input => !input.disabled).map(input => [input.dataset.variable, evaluateFormula(input.value, { ...options('', true), complex: state.mode === 'complex' })]));
    const context = { ...options(calcFormula, true, state.hardwarePercent), variables: { ...state.registers, ...inputs }, memory: inputs.M ?? state.memory };
    if (dialogOperation === 'solve') {
      const name = $('#solve-variable').value;
      const answer = solveExpression(calcFormula, numberField($('#solve-guess'), 'an initial guess'), name, context);
      for (const [key,value] of Object.entries(inputs)) setRegister(key,value);
      setRegister(name,answer.value); state.value = state.ans = answer.value;
      $('#calc-dialog-result').textContent = `${name} = ${formatted(answer.value)} · residual ${formatted(answer.residual,'auto')} · ${answer.iterations} iterations`;
      state.justEvaluated = true;
      addHistory({ expression: calcFormula, value: answer.value, angle: state.angle, mode: state.mode, context, solve: { variable: name, initial: $('#solve-guess').value }, at: new Date().toISOString() });
    } else {
      const steps = evaluateStatements(calcFormula,context), last = steps.at(-1);
      for (const [key,value] of Object.entries(last.variables)) if (registerNames.includes(key)) setRegister(key,value);
      state.value = cloneValue(last.value); state.ans = cloneValue(last.value); state.justEvaluated = true;
      $('#calc-dialog-result').textContent = steps.map((step,i) => `${steps.length > 1 ? `${i+1}: ` : ''}${formatted(step.value)}`).join(' · ');
      for (const step of steps) addHistory({ expression: step.expression, value: cloneValue(step.value), angle: state.angle, mode: state.mode, context: { ...context, ...step.context }, at: new Date().toISOString() });
    }
    sequence = null; fraction = false; dmsDisplay = false; exactFraction = null; renderRegisters(); clearError(); displayValue('CALC / SOLVE result · values retained in memory.'); persist();
  } catch (error) { $('#calc-dialog-error').textContent = error.message; $('#calc-dialog-error').hidden = false; }
});
$('#calc-dialog-close').addEventListener('click', () => $('#calc-dialog').close());
$('#register').addEventListener('change', renderRegisters);

function syncSettings() {
  for (const key of ['digits','precision','contrast']) $(`#${key}`).value = state[key];
  for (const key of ['classic','grouping']) $(`#${key}`).checked = state[key];
  $('#engineering-symbols').checked = state.engineeringSymbols;
  $('#decimal-style').value = state.decimalComma ? 'comma' : 'dot';
  $('#fraction-format').value = state.fractionFormat; $('#complex-format').value = state.complexFormat;
  $('#notation').value = state.notation;
  $('#display').classList.toggle('classic-display',state.classic);
  $('#display').style.filter = `contrast(${state.contrast}%)`;
  stepCount(); renderRegisters();
}
$('.workspace-settings').addEventListener('change', event => {
  const element = event.target, id = element.id;
  if (['digits','precision','contrast'].includes(id)) { if (!element.checkValidity() || !element.value) return; state[id] = Number(element.value); }
  else if (['classic','grouping'].includes(id)) state[id] = element.checked;
  else if (id === 'engineering-symbols') state.engineeringSymbols = element.checked;
  else if (id === 'fraction-format') { state.fractionFormat = element.value; if (exactFraction) exactFraction = toFraction(exactFraction,1000000,{mixed:element.value === 'mixed'}); }
  else if (id === 'complex-format') { state.complexFormat = element.value; component = false; }
  else if (id === 'decimal-style') {
    const comma = element.value === 'comma';
    if (comma !== state.decimalComma) {
      for (const field of $$('input[type="text"]')) if (!['base-input','record-x','record-y'].includes(field.id)) field.value = comma ? field.value.replace(/,/g,';').replace(/\./g,',') : field.value.replace(/,/g,'.').replace(/;/g,',');
    }
    state.decimalComma = comma;
  } else return;
  if (['digits','precision','engineering-symbols','decimal-style','classic'].includes(id)) clearFlow();
  syncSettings(); if (!calculationError) displayValue(); renderHistory(); persist();
});
$('#clear-workspace').addEventListener('click', () => {
  const kind = $('#clear-kind').value;
  if (kind === 'statistics' || kind === 'all') {
    $('#stats-data').value = ''; $('#stats-y').value = ''; $('#stats-results').replaceChildren(); $('#stats-error').hidden = true;
    $('#probability-results').replaceChildren(); $('#probability-error').hidden = true; $('#record-status').textContent = ''; $('#prediction-value').value = '';
  }
  if (kind === 'mode' || kind === 'all') {
    for (const field of $$('input[type="text"]')) if (state.decimalComma && !['base-input','record-x','record-y'].includes(field.id)) field.value = field.value.replace(/,/g,'.').replace(/;/g,',');
    Object.assign(state,{angle:'DEG',notation:'norm1',digits:3,precision:10,decimalComma:false,grouping:false,engineeringSymbols:false,engineeringShift:0,fractionFormat:'improper',complexFormat:'rectangular',classic:false,contrast:100});
    setMode('scientific'); setAngle('DEG'); syncSettings(); clearExpression(); displayValue('Setup reset.');
  }
  if (kind === 'all') {
    for (const name of registerNames) setRegister(name,0);
    state.ans = 0; state.history = []; clearExpression();
    for (const prefix of ['equation','base','calculus']) { $(`#${prefix}-results`).replaceChildren(); $(`#${prefix}-error`).hidden = true; }
    for (const id of ['stats-form','base-form','calculus-form','probability-form']) $(`#${id}`).reset();
    $('#stats-kind').dispatchEvent(new Event('change')); $('#calculus-kind').dispatchEvent(new Event('change')); $('#equation-kind').value = 'quadratic'; renderEquationFields();
    setTheme('light'); baseSequence = null; renderRegisters(); renderHistory();
  }
  persist(); toast(`${kind === 'statistics' ? 'Statistical data' : kind === 'mode' ? 'Mode and setup' : 'Workspace'} cleared.`);
});
function powerOff() {
  if (hardware?.active) { hardware.powerOff(); return; }
  clearFlow(); persist(); $('#calc-dialog').close(); clearExpression();
  if (!$('#power-dialog').open) $('#power-dialog').showModal();
}
function activity() { clearTimeout(idleTimer); if (!$('#power-dialog').open) idleTimer = setTimeout(powerOff,6*60*1000); }
$('#power-off').addEventListener('click', powerOff);
$('#power-on').addEventListener('click', () => { $('#power-dialog').close(); activity(); focusExpression(); });
$('#power-dialog').addEventListener('cancel', event => { event.preventDefault(); $('#power-on').click(); });
for (const event of ['pointerdown','keydown']) document.addEventListener(event,activity,{passive:true});
$('#history-copy').addEventListener('click', () => {
  const selected = state.history[Math.max(0,historyIndex)]; if (!selected) return;
  const records = state.history.slice(0,Math.max(0,historyIndex)+1).filter(item => item.mode === selected.mode && (selected.mode === 'base' ? item.base === selected.base : item.angle === selected.angle && !!item.context?.decimalComma === !!selected.context?.decimalComma && !!item.context?.engineeringSymbols === !!selected.context?.engineeringSymbols && !!item.context?.hardwarePercent === !!selected.context?.hardwarePercent)).reverse();
  const text = records.map(item => item.expression).join(':');
  if (text.length > 1000 || (classicLimits() && countSteps(text) > 79)) { toast('Selected replay exceeds the input limit. Recall a newer row first.'); return; }
  setMode(selected.mode);
  if (selected.mode === 'base') { $('#base-input').value = text; $('#base-from').value = selected.base; $('#base-input').focus(); }
  else { expression.value = text; markEdited(selected.context?.hardwarePercent === true); focusExpression(); }
  persist();
});

// Calculator events. Only controls inside the calculator edit its expression.
$('#panel-calculator').addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.dataset.insert !== undefined) { insert(shifted && button.dataset.alt ? button.dataset.alt : button.dataset.insert); setShift(false); }
  else if (button.dataset.action) action(button.dataset.action);
});
$$('[data-angle]').forEach(button => button.addEventListener('click', () => { setAngle(button.dataset.angle); persist(); }));
$('#notation').addEventListener('change', event => { state.notation = event.target.value; clearFlow(); state.engineeringShift = 0; fraction = false; if (!calculationError) displayValue(); renderHistory(); persist(); });
$('#variable-x').addEventListener('input', () => { clearFlow(); try { state.registers.X = cloneValue(readX()); renderRegisters(); } catch { /* Pending input is validated when used. */ } clearError(); displayValue('Previous result · press Enter with the new x.'); persist(); });
expression.addEventListener('beforeinput', event => {
  if (!insertMode && !state.justEvaluated && event.inputType === 'insertText' && event.data && expression.selectionStart === expression.selectionEnd) expression.setSelectionRange(expression.selectionStart, Math.min(expression.value.length,expression.selectionStart + event.data.length));
  if (!state.justEvaluated || event.inputType !== 'insertText' || !event.data || expression.selectionStart !== expression.selectionEnd || expression.selectionEnd !== expression.value.length) return;
  expression.value = /^[+\-*/^!%²³⁻]/.test(event.data) ? 'Ans' : '';
  expression.setSelectionRange(expression.value.length, expression.value.length);
});
expression.addEventListener('input', markEdited);
expression.addEventListener('keydown', event => {
  if (event.key === 'ArrowUp' && state.history.length) { event.preventDefault(); recallHistory(Math.min(historyIndex + 1, state.history.length - 1)); }
  else if (event.key === 'ArrowDown' && historyIndex > 0) { event.preventDefault(); recallHistory(historyIndex - 1); }
});
document.addEventListener('keydown', event => {
  if (hardware?.active || $$('dialog').some(dialog => dialog.open) || event.ctrlKey || event.metaKey || event.altKey || !['scientific', 'complex'].includes(state.mode)) return;
  const target = event.target;
  const otherInput = target !== expression && (target.matches('input, textarea, select') || target.isContentEditable);
  if (otherInput) return;
  if (event.key === 'Escape') { event.preventDefault(); clearExpression(); }
  else if ((event.key === 'Enter' || event.key === '=') && (target === expression || target === document.body)) { event.preventDefault(); calculate(true); }
  else if (target !== expression && event.key === 'Backspace') { event.preventDefault(); deleteCharacter(); }
  else if (target !== expression && event.key.length === 1 && /^[a-zA-Z0-9.()+\-*/^!%,]$/.test(event.key)) { event.preventDefault(); insert(event.key); }
});

$$('.mode-tab').forEach(button => button.addEventListener('click', () => { setMode(button.dataset.mode); persist(); }));
$('.mode-tabs').addEventListener('keydown', event => {
  const buttons = $$('.mode-tab'); const index = buttons.indexOf(document.activeElement);
  if (index < 0) return;
  let next;
  if (event.key === 'ArrowRight') next = (index + 1) % buttons.length;
  else if (event.key === 'ArrowLeft') next = (index + buttons.length - 1) % buttons.length;
  else if (event.key === 'Home') next = 0;
  else if (event.key === 'End') next = buttons.length - 1;
  else return;
  event.preventDefault(); buttons[next].click(); buttons[next].focus();
});
$('#theme-toggle').addEventListener('click', () => { setTheme(state.theme === 'light' ? 'dark' : 'light'); persist(); });
$('#guide-open').addEventListener('click', () => $('#guide-dialog').showModal());
$('#guide-close').addEventListener('click', () => $('#guide-dialog').close());
$('#guide-dialog').addEventListener('click', event => { if (event.target === $('#guide-dialog')) { const bounds = event.target.getBoundingClientRect(); if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) event.target.close(); } });
$('#copy-result').addEventListener('click', async () => {
  if (calculationError) { toast('Calculate a valid result first.'); return; }
  if (!state.justEvaluated && expression.value.trim() && calculate() === null) return;
  try { await navigator.clipboard.writeText($('#result').textContent); toast('Result copied.'); }
  catch { toast('Clipboard unavailable. Select the result to copy it.'); }
});
$('#history-clear').addEventListener('click', () => { state.history = []; historyIndex = -1; renderHistory(); persist(); toast('Calculation history cleared.'); });
$('#history-export').addEventListener('click', exportHistory);
$$('[data-example]').forEach(button => button.addEventListener('click', () => {
  setMode('scientific'); if (button.dataset.exampleAngle) setAngle(button.dataset.exampleAngle);
  expression.value = state.decimalComma ? button.dataset.example.replace(/,/g,';').replace(/\./g,',') : button.dataset.example; markEdited(); calculate();
}));

function pairedData() {
  const xs = parseDataRecords($('#stats-data').value), ys = parseDataRecords($('#stats-y').value);
  if (xs.length !== ys.length || xs.some((row,i) => row.frequency !== ys[i].frequency)) throw new Error('X and Y need matching records and frequencies.');
  return [parseDataset($('#stats-data').value), parseDataset($('#stats-y').value)];
}
$('#stats-kind').addEventListener('change', () => {
  const isRegression = $('#stats-kind').value !== 'summary';
  $('#stats-y-field').hidden = !isRegression; $('#stats-y').required = isRegression; $('#prediction-fields').hidden = !isRegression;
  $('#stats-data-label').textContent = isRegression ? 'X values' : 'Your data';
  if (isRegression) clearStatRegisters();
  $('#stats-results').replaceChildren(); $('#stats-error').hidden = true; persist();
});
$('#stats-form').addEventListener('submit', event => {
  event.preventDefault();
  runTool('stats', () => {
    const kind = $('#stats-kind').value;
    if (kind !== 'summary') {
      const [xs,ys] = pairedData(), answer = regression(xs,ys,kind === 'regression' ? 'linear' : kind);
      const entries = [[kind === 'regression' ? 'Intercept · A' : 'Coefficient A',answer.A],[kind === 'regression' ? 'Slope · B' : 'Coefficient B',answer.B]];
      if (kind === 'quadratic') entries.push(['Coefficient C',answer.C]);
      else entries.push(['Correlation · r',answer.correlation],['R²',answer.rSquared]);
      for (const [label,key] of [['Count · n','count'],['Σx','sumX'],['Σx²','sumXX'],['Σy','sumY'],['Σy²','sumYY'],['Σxy','sumXY'],['Mean x̄','meanX'],['Mean ȳ','meanY'],['Population σx','populationStdDevX'],['Sample sx','sampleStdDevX'],['Population σy','populationStdDevY'],['Sample sy','sampleStdDevY'],['Σx³','sumXXX'],['Σx²y','sumXXY'],['Σx⁴','sumXXXX']]) if (key in answer) entries.push([label,answer[key]]);
      if ($('#prediction-value').value.trim()) {
        const target = $('#prediction-target').value, prediction = regressionPredict(answer,numberField($('#prediction-value'),'a prediction input'),target);
        if (target === 'y') entries.unshift(['ŷ',prediction]);
        else if (prediction.length) entries.unshift(...prediction.map((value,i) => [`x̂${i+1}`,value]));
        else entries.unshift(['x̂','No real prediction']);
      }
      results($('#stats-results'),entries,'Statistics refer to the original observations. Transformed fits require the indicated model domains.');
    } else {
      const answer = statistics(parseDataset($('#stats-data').value));
      results($('#stats-results'),[['Count · n',answer.count],['Mean · x̄',answer.mean],['Population std. deviation · σ',answer.populationStdDev],['Sample std. deviation · s',answer.sampleStdDev],['Sum · Σx',answer.sum],['Sum of squares · Σx²',answer.sumSquares],['Median',answer.median],['Range · min to max',`${formatted(answer.min)} → ${formatted(answer.max)}`]],'Population deviation divides by n; sample deviation divides by n − 1.');
    }
  });
});
$('#stats-example').addEventListener('click', () => {
  const isRegression = $('#stats-kind').value !== 'summary';
  $('#stats-data').value = isRegression ? '1, 2, 3, 4' : '55, 54, 51, 55, 53, 53, 54, 52';
  $('#stats-y').value = '3, 5, 7, 9'; $('#prediction-value').value = ''; $('#stats-form').requestSubmit();
});
function editRecord(action) {
  try {
    const paired = $('#stats-kind').value !== 'summary';
    const xs = $('#stats-data').value.trim() ? parseDataRecords($('#stats-data').value) : [];
    const ys = paired && $('#stats-y').value.trim() ? parseDataRecords($('#stats-y').value) : [];
    if (paired && (xs.length !== ys.length || xs.some((row,i) => row.frequency !== ys[i].frequency))) throw new Error('X and Y records/frequencies must match before editing.');
    let index = Number($('#record-index').value)-1;
    if (!Number.isInteger(index) || index < 0) throw new Error('Choose a positive whole record number.');
    if (action === 'back') index = Math.max(0,index-1);
    if (action === 'next') index = Math.min(xs.length-1,index+1);
    if (['load','back','next'].includes(action)) {
      if (!xs[index]) throw new Error('No record at that position.');
      $('#record-x').value = xs[index].value; $('#record-y').value = ys[index]?.value ?? ''; $('#record-frequency').value = xs[index].frequency;
    } else {
      if (action === 'add') index = xs.length;
      else if (!xs[index]) throw new Error('No record at that position.');
      if (action === 'delete') { xs.splice(index,1); if (paired) ys.splice(index,1); }
      else {
        const frequency = $('#record-frequency').value;
        const x = parseDataRecords(`${$('#record-x').value};${frequency}`), y = paired ? parseDataRecords(`${$('#record-y').value};${frequency}`) : [];
        if (x.length !== 1 || paired && y.length !== 1) throw new Error('Enter exactly one value in each record field.');
        xs[index] = x[0]; if (paired) ys[index] = y[0];
      }
      const text = rows => rows.map(row => `${row.value}${row.frequency === 1 ? '' : `;${row.frequency}`}`).join(', ');
      if (xs.length) parseDataset(text(xs));
      $('#stats-data').value = text(xs); if (paired) $('#stats-y').value = text(ys);
      $('#stats-results').replaceChildren(); $('#stats-error').hidden = true; $('#probability-results').replaceChildren();
    }
    $('#record-index').value = Math.max(1,Math.min(index+1,xs.length)); $('#record-status').textContent = `${xs.length} stored records · ${action === 'delete' ? 'record deleted' : 'record ready'}`;
  } catch (error) { $('#record-status').textContent = error.message; }
}
for (const action of ['load','back','next','save','add','delete']) $(`#record-${action}`).addEventListener('click', () => editRecord(action));
$('#probability-form').addEventListener('submit', event => {
  event.preventDefault(); runTool('probability', () => {
    const value = numberField($('#probability-value'),'a probability input');
    const t = $('#probability-kind').value === 'data' ? normalizedVariate(value,parseDataset($('#stats-data').value)) : value;
    const {P,Q,R} = normalDistribution(t);
    results($('#probability-results'),[['t',t],['P · left tail',P],['Q · signed area from 0',Q],['R · right tail',R]],'P + R = 1. Q is negative when t is negative.');
  });
});

$('#equation-kind').addEventListener('change', renderEquationFields);
$('#equation-example').addEventListener('click', () => { renderEquationFields(); $('#equation-form').requestSubmit(); });
$('#equation-form').addEventListener('submit', event => {
  event.preventDefault();
  runTool('equation', () => {
    const kind = $('#equation-kind').value;
    if (kind === 'quadratic' || kind === 'cubic') {
      const coefficients = $$('#equation-fields input').map((input, i) => numberField(input, `coefficient ${'abcd'[i]}`));
      const roots = solvePolynomial(coefficients); equationRoots = roots; equationComponent = false;
      results($('#equation-results'), roots.map((value, i) => [`Root x${i + 1}`, value]), 'Roots are numerical approximations. A zero leading coefficient reduces the degree.');
    } else {
      const size = kind === 'system2' ? 2 : 3;
      const matrix = Array.from({ length: size }, (_, r) => Array.from({ length: size }, (_, c) => numberField($(`#system-${r}-${c}`), `equation ${r + 1} coefficient`)));
      const rhs = Array.from({ length: size }, (_, r) => numberField($(`#system-${r}-${size}`), `equation ${r + 1} right side`));
      results($('#equation-results'), solveLinearSystem(matrix, rhs).map((value, i) => ['xyz'[i], value]), 'The unique solution of the simultaneous equations.');
    }
  });
});
$('#equation-component').addEventListener('click', () => {
  if (!equationRoots) { toast('Solve a polynomial first.'); return; }
  equationComponent = !equationComponent;
  results($('#equation-results'),equationRoots.map((value,i) => [`Root x${i+1} · ${equationComponent ? 'Im' : 'Re'}`,equationComponent ? value.im : value.re]));
});
$('#panel-base').addEventListener('click', event => {
  const button = event.target.closest('[data-base-insert]'); if (!button) return;
  const input = $('#base-input'); input.setRangeText(button.dataset.baseInsert,input.selectionStart,input.selectionEnd,'end'); input.focus(); $('#base-results').replaceChildren();
});
function showBase(answer,note = '') {
  results($('#base-results'),[['Decimal · DEC',answer.decimal,true],['Binary · BIN',answer.binary,true],['Octal · OCT',answer.octal],['Hexadecimal · HEX',answer.hex]],note || 'Negative BIN/OCT/HEX outputs use two’s complement; Overflow means the result does not fit that output width.');
}
$('#base-form').addEventListener('submit', event => {
  event.preventDefault(); runTool('base', () => {
    const base = Number($('#base-from').value), source = $('#base-input').value;
    if (classicLimits() && countSteps(source) > 79) throw new Error('Classic input allows 79 steps.');
    if (!baseSequence || baseSequence.source !== source || baseSequence.base !== base || baseSequence.index === baseSequence.parts.length) {
      const parts = source.split(':'); if (parts.some(text => !text.trim())) throw new Error('A BASE statement is empty.');
      baseSequence = {source,base,parts,index:0};
    }
    const part = baseSequence.parts[baseSequence.index], answer = convertBase(part,base);
    baseSequence.index++; showBase(answer,baseSequence.parts.length > 1 ? `Statement ${baseSequence.index}/${baseSequence.parts.length} · submit for next` : '');
    addHistory({expression:part,value:Number(answer.decimal),base,mode:'base',angle:state.angle,at:new Date().toISOString()}); persist();
  });
});
$('#base-example').addEventListener('click', () => { $('#base-from').value = '10'; $('#base-input').value = '45'; $('#base-form').requestSubmit(); });
$('#calculus-kind').addEventListener('change', () => {
  const integral = $('#calculus-kind').value === 'integral';
  $('#calculus-parameter-label').textContent = integral ? 'Optional partition n · 1–9' : 'Optional step Δx · positive';
  $('#calculus-parameter').value = '';
  $('#calculus-a-label').textContent = integral ? 'Lower bound a' : 'Evaluate at x'; $('#calculus-b-field').hidden = !integral; $('#calculus-b').required = integral;
  $('#calculus-results').replaceChildren(); $('#calculus-error').hidden = true;
});
$('#calculus-form').addEventListener('submit', event => {
  event.preventDefault();
  runTool('calculus', () => {
    const input = $('#calculus-expression').value;
    const a = numberField($('#calculus-a'), 'the bound or evaluation point');
    const context = { ...options(input,true), complex:false };
    const integral = $('#calculus-kind').value === 'integral';
    const parameter = $('#calculus-parameter').value.trim() ? numberField($('#calculus-parameter'),'the calculus parameter') : undefined;
    const args = [input,valueInput(a)];
    if (integral) args.push(valueInput(numberField($('#calculus-b'),'the upper bound')));
    if (parameter !== undefined) args.push(valueInput(parameter));
    const value = evaluateFormula(`${integral ? 'integral' : 'diff'}(${args.join(state.decimalComma ? ';' : ',')})`,context);
    results($('#calculus-results'), [[integral ? 'Definite integral · approximate' : `Derivative at x = ${formatted(a)} · approximate`, value, true]], 'Numerical approximation for a smooth real function. Accuracy depends on scale and smoothness; use a narrower interval for difficult integrals.');
  });
});

// A displayed result belongs to the input that produced it. Editing invalidates it.
for (const prefix of ['stats', 'equation', 'base', 'calculus', 'probability']) {
  $(`#${prefix}-form`).addEventListener('input', () => {
    $(`#${prefix}-results`).replaceChildren();
    $(`#${prefix}-error`).hidden = true;
    if (prefix === 'stats') $('#probability-results').replaceChildren();
    if (prefix === 'base') baseSequence = null;
    if (prefix === 'equation') equationRoots = null;
  });
}

expression.value = state.expression;
$('#variable-x').value = state.x;
$('#notation').value = state.notation;
setTheme(state.theme);
const restoredEvaluation = state.justEvaluated;
setAngle(state.angle);
setMode(state.mode);
state.justEvaluated = restoredEvaluation;
setShift(false);
syncSettings(); activity();
displayValue(state.expression ? 'Your workspace, right where you left it.' : 'Ready when you are.');
renderHistory();
renderEquationFields();
persist();

hardware = initHardware({
  state, expression, options, formatOptions, calculate, action, setMode, setAngle, setRegister,
  clearExpression, clearFlow, markEdited, displayValue, syncSettings, persist, recallHistory,
  clearStatRegisters, addHistory, showBase,
  refresh() { renderRegisters(); syncSettings(); displayValue(); renderHistory(); persist(); },
  publish(value) {
    if (!validValue(value)) throw new Error('Result is outside the supported numeric range.');
    clearFlow(); fraction = dmsDisplay = component = false; exactFraction = null;
    state.value = cloneValue(value); state.ans = cloneValue(value); state.justEvaluated = true;
    clearError(); renderRegisters(); displayValue(); persist();
  },
});
