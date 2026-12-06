import { evaluate, formatNumber, toFraction } from './engine.js';
import { parseDataset, statistics, linearRegression, convertBase, solvePolynomial, solveLinearSystem, derivative, integrate } from './advanced.js';

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const expression = $('#expression');
const storageKey = '100ms-workspace-v1';
const modes = ['scientific', 'complex', 'statistics', 'equations', 'base', 'calculus'];
const validValue = (value) => typeof value === 'number' ? Number.isFinite(value) : value !== null && typeof value === 'object' && Number.isFinite(value.re) && Number.isFinite(value.im);
const cloneValue = (value) => typeof value === 'number' ? value : { re: value.re, im: value.im };
let stored = {};
let storageAvailable = true;
try { stored = JSON.parse(localStorage.getItem(storageKey) || '{}') || {}; } catch { storageAvailable = false; }
if (typeof stored !== 'object' || Array.isArray(stored)) stored = {};
const state = {
  angle: ['DEG', 'RAD', 'GRAD'].includes(stored.angle) ? stored.angle : 'DEG',
  notation: ['auto', 'sci', 'eng'].includes(stored.notation) ? stored.notation : 'auto',
  theme: ['light', 'dark'].includes(stored.theme) ? stored.theme : 'light',
  mode: modes.includes(stored.mode) ? stored.mode : 'scientific',
  ans: validValue(stored.ans) ? cloneValue(stored.ans) : 0,
  memory: validValue(stored.memory) ? cloneValue(stored.memory) : 0,
  value: validValue(stored.value) ? cloneValue(stored.value) : 0,
  expression: typeof stored.expression === 'string' ? stored.expression.slice(0, 1000) : '',
  x: typeof stored.x === 'string' ? stored.x.slice(0, 100) : '0',
  history: Array.isArray(stored.history) ? stored.history.filter(item => item && typeof item.expression === 'string' && item.expression.length <= 1000 && validValue(item.value) && ['scientific', 'complex'].includes(item.mode) && ['DEG', 'RAD', 'GRAD'].includes(item.angle)).slice(0, 50) : [],
  justEvaluated: !!stored.justEvaluated,
};
let shifted = false;
let fraction = false;
let toastTimer;
let calculationError = false;
let historyIndex = -1;

function persist() {
  state.expression = expression.value;
  state.x = $('#variable-x').value;
  try { localStorage.setItem(storageKey, JSON.stringify(state)); storageAvailable = true; }
  catch { storageAvailable = false; }
  $('.history-footer > span').lastChild.textContent = storageAvailable ? ' Saved on this device' : ' This session only';
}

function toast(message) {
  clearTimeout(toastTimer);
  $('#toast').textContent = message;
  $('#toast').hidden = false;
  toastTimer = setTimeout(() => { $('#toast').hidden = true; }, 2800);
}

function formatted(value, notation = state.notation) {
  return formatNumber(value, { notation, precision: 12 });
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
  let output = formatted(state.value);
  if (fraction && typeof state.value === 'number') output = toFraction(state.value) || output;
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
  $$('[data-angle]').forEach(button => {
    button.classList.toggle('selected', button.dataset.angle === angle);
    button.setAttribute('aria-pressed', String(button.dataset.angle === angle));
  });
  state.justEvaluated = false;
  if (changed) { $('#calculus-results').replaceChildren(); $('#equation-results').replaceChildren(); $('#calculus-error').hidden = true; $('#equation-error').hidden = true; }
  clearError();
  displayValue(expression.value ? 'Previous result · press Enter with the new angle.' : 'Ready when you are.');
}

function setMode(mode) {
  const changed = state.mode !== mode;
  state.mode = mode;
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
  if (changed) state.justEvaluated = false;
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

function markEdited() {
  state.justEvaluated = false;
  fraction = false;
  historyIndex = -1;
  clearError();
  displayValue(expression.value ? 'Previous result · press Enter to calculate.' : 'Ready when you are.');
}

function insert(text) {
  let start = expression.selectionStart ?? expression.value.length;
  let end = expression.selectionEnd ?? start;
  if (state.justEvaluated && start === end && end === expression.value.length) {
    expression.value = /^[+\-*/^!%]/.test(text) ? 'Ans' : '';
    start = end = expression.value.length;
  }
  const next = expression.value.slice(0, start) + text + expression.value.slice(end);
  if (next.length > 1000) { toast('Keep expressions under 1,000 characters.'); return; }
  expression.value = next;
  focusExpression(start + text.length);
  markEdited();
}

function readX() {
  const text = $('#variable-x').value.trim();
  if (!text) throw new Error('Enter a value for x under More functions.');
  const value = evaluate(text, { angle: state.angle, ans: state.ans, memory: state.memory });
  if (typeof value !== 'number') throw new Error('The variable x needs a real value.');
  return value;
}

function options() {
  const usesX = /(^|[^a-z_])x(?![a-z_0-9])/i.test(expression.value);
  return { angle: state.angle, ans: state.ans, memory: state.memory, variables: usesX ? { x: readX() } : {}, complex: state.mode === 'complex' };
}

function calculate() {
  if (!expression.value.trim()) { focusExpression(); return state.value; }
  if (state.justEvaluated && !calculationError) return state.value;
  try {
    const value = evaluate(expression.value, options());
    state.value = cloneValue(value);
    state.ans = cloneValue(value);
    state.justEvaluated = true;
    $('#equation-results').replaceChildren();
    $('#calculus-results').replaceChildren();
    fraction = false;
    clearError();
    displayValue('Calculated · ready for your next idea.');
    const record = { expression: expression.value, value: cloneValue(value), angle: state.angle, mode: state.mode, at: new Date().toISOString() };
    state.history.unshift(record);
    state.history = state.history.slice(0, 50);
    historyIndex = -1;
    renderHistory();
    persist();
    focusExpression();
    return value;
  } catch (error) { showError(error); return null; }
}

function clearExpression() {
  expression.value = '';
  state.value = 0;
  state.justEvaluated = false;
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
  if (!fraction && !toFraction(state.value)) { toast('A close fraction is not available within the denominator limit.'); return; }
  fraction = !fraction;
  displayValue(fraction ? 'Fraction approximation · denominator ≤ 1,000,000.' : 'Decimal display · full precision retained.');
}

function action(name) {
  if (name === 'shift') { setShift(!shifted); return; }
  if (name === 'equals') calculate();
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
    state.memory = 0;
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
        displayValue(); persist(); toast(`Memory = ${formatted(state.memory, 'auto')}`);
      } catch (error) { showError(error); }
    }
  }
  setShift(false);
}

function recallHistory(index) {
  const entry = state.history[index];
  if (!entry) return;
  setMode(entry.mode);
  setAngle(entry.angle);
  expression.value = entry.expression;
  state.value = cloneValue(entry.value);
  state.ans = cloneValue(entry.value);
  $('#equation-results').replaceChildren(); $('#calculus-results').replaceChildren();
  state.justEvaluated = true;
  fraction = false;
  clearError();
  displayValue('Recalled result · edit to calculate again.');
  focusExpression();
  historyIndex = index;
  persist();
}

function renderHistory() {
  const list = $('#history-list');
  list.replaceChildren();
  $('#history-count').textContent = state.history.length;
  $('#history-clear').disabled = !state.history.length;
  $('#history-export').disabled = !state.history.length;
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
    const meta = document.createElement('span'); meta.className = 'history-meta'; meta.textContent = `${item.mode === 'complex' ? 'CMPLX' : 'COMP'} · ${item.angle}`;
    button.append(expr, value, meta);
    button.addEventListener('click', () => recallHistory(index));
    list.append(button);
  });
}

function exportHistory() {
  const lines = ['100MS · Calculation history', new Date().toLocaleString(), '', ...state.history.map(item => `[${item.mode === 'complex' ? 'CMPLX' : 'COMP'} · ${item.angle}] ${item.expression}\n= ${formatted(item.value, 'auto')}\n`)];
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
  const value = evaluate(element.value, { angle: state.angle, ans: state.ans, memory: state.memory });
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`${label} must be a finite real number.`);
  return value;
}

function renderEquationFields() {
  const kind = $('#equation-kind').value;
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

// Calculator events. Only controls inside the calculator edit its expression.
$('#panel-calculator').addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.dataset.insert !== undefined) { insert(shifted && button.dataset.alt ? button.dataset.alt : button.dataset.insert); setShift(false); }
  else if (button.dataset.action) action(button.dataset.action);
});
$$('[data-angle]').forEach(button => button.addEventListener('click', () => { setAngle(button.dataset.angle); persist(); }));
$('#notation').addEventListener('change', event => { state.notation = event.target.value; fraction = false; if (!calculationError) displayValue(); renderHistory(); persist(); });
$('#variable-x').addEventListener('input', () => { state.justEvaluated = false; clearError(); displayValue('Previous result · press Enter with the new x.'); persist(); });
expression.addEventListener('beforeinput', event => {
  if (!state.justEvaluated || event.inputType !== 'insertText' || !event.data || expression.selectionStart !== expression.selectionEnd || expression.selectionEnd !== expression.value.length) return;
  expression.value = /^[+\-*/^!%]/.test(event.data) ? 'Ans' : '';
  expression.setSelectionRange(expression.value.length, expression.value.length);
});
expression.addEventListener('input', markEdited);
expression.addEventListener('paste', () => { state.justEvaluated = false; });
expression.addEventListener('keydown', event => {
  if (event.key === 'ArrowUp' && state.history.length) { event.preventDefault(); recallHistory(Math.min(historyIndex + 1, state.history.length - 1)); }
  else if (event.key === 'ArrowDown' && historyIndex > 0) { event.preventDefault(); recallHistory(historyIndex - 1); }
});
document.addEventListener('keydown', event => {
  if ($('#guide-dialog').open || event.ctrlKey || event.metaKey || event.altKey || !['scientific', 'complex'].includes(state.mode)) return;
  const target = event.target;
  const otherInput = target !== expression && (target.matches('input, textarea, select') || target.isContentEditable);
  if (otherInput) return;
  if (event.key === 'Escape') { event.preventDefault(); clearExpression(); }
  else if ((event.key === 'Enter' || event.key === '=') && (target === expression || target === document.body)) { event.preventDefault(); calculate(); }
  else if (target !== expression && event.key === 'Backspace') { event.preventDefault(); deleteCharacter(); }
  else if (target !== expression && event.key.length === 1 && /^[a-zA-Z0-9.()+\-*/^!%,]$/.test(event.key)) { event.preventDefault(); insert(event.key); }
});

$$('.mode-tab').forEach(button => button.addEventListener('click', () => { setMode(button.dataset.mode); state.justEvaluated = false; persist(); }));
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
  expression.value = button.dataset.example; state.justEvaluated = false; calculate();
}));

$('#stats-kind').addEventListener('change', () => {
  const regression = $('#stats-kind').value === 'regression';
  $('#stats-y-field').hidden = !regression; $('#stats-y').required = regression;
  $('#stats-data-label').textContent = regression ? 'X values' : 'Your data';
  $('#stats-results').replaceChildren(); $('#stats-error').hidden = true;
});
$('#stats-form').addEventListener('submit', event => {
  event.preventDefault();
  runTool('stats', () => {
    const data = parseDataset($('#stats-data').value);
    if ($('#stats-kind').value === 'regression') {
      const answer = linearRegression(data, parseDataset($('#stats-y').value));
      results($('#stats-results'), [['Intercept · a', answer.intercept], ['Slope · b', answer.slope], ['Correlation · r', answer.correlation], ['R²', answer.rSquared]], `y = ${formatted(answer.intercept)} + (${formatted(answer.slope)})x. Correlation is undefined when all y values are equal.`);
    } else {
      const answer = statistics(data);
      results($('#stats-results'), [['Count · n', answer.count], ['Mean · x̄', answer.mean], ['Population std. deviation · σ', answer.populationStdDev], ['Sample std. deviation · s', answer.sampleStdDev], ['Sum · Σx', answer.sum], ['Sum of squares · Σx²', answer.sumSquares], ['Median', answer.median], ['Range · min to max', `${formatted(answer.min)} → ${formatted(answer.max)}`]], answer.sampleStdDev === null ? 'Sample standard deviation needs at least two values.' : 'Population deviation divides by n. Sample deviation divides by n − 1.');
    }
  });
});
$('#stats-example').addEventListener('click', () => {
  const regression = $('#stats-kind').value === 'regression';
  $('#stats-data').value = regression ? '1, 2, 3, 4' : '55, 54, 51, 55, 53, 53, 54, 52';
  $('#stats-y').value = '3, 5, 7, 9'; $('#stats-form').requestSubmit();
});
$('#equation-kind').addEventListener('change', renderEquationFields);
$('#equation-example').addEventListener('click', () => { renderEquationFields(); $('#equation-form').requestSubmit(); });
$('#equation-form').addEventListener('submit', event => {
  event.preventDefault();
  runTool('equation', () => {
    const kind = $('#equation-kind').value;
    if (kind === 'quadratic' || kind === 'cubic') {
      const coefficients = $$('#equation-fields input').map((input, i) => numberField(input, `coefficient ${'abcd'[i]}`));
      const roots = solvePolynomial(coefficients);
      results($('#equation-results'), roots.map((value, i) => [`Root x${i + 1}`, value]), 'Roots are numerical approximations. A zero leading coefficient reduces the degree.');
    } else {
      const size = kind === 'system2' ? 2 : 3;
      const matrix = Array.from({ length: size }, (_, r) => Array.from({ length: size }, (_, c) => numberField($(`#system-${r}-${c}`), `equation ${r + 1} coefficient`)));
      const rhs = Array.from({ length: size }, (_, r) => numberField($(`#system-${r}-${size}`), `equation ${r + 1} right side`));
      results($('#equation-results'), solveLinearSystem(matrix, rhs).map((value, i) => ['xyz'[i], value]), 'The unique solution of the simultaneous equations.');
    }
  });
});
$('#base-form').addEventListener('submit', event => {
  event.preventDefault();
  runTool('base', () => {
    const answer = convertBase($('#base-input').value, Number($('#base-from').value));
    results($('#base-results'), [['Decimal · DEC', answer.decimal, true], ['Binary · BIN', answer.binary, true], ['Octal · OCT', answer.octal], ['Hexadecimal · HEX', answer.hex]], 'Exact integer values. Negative numbers use a leading minus sign, not a fixed-width two’s-complement representation.');
  });
});
$('#base-example').addEventListener('click', () => { $('#base-from').value = '10'; $('#base-input').value = '45'; $('#base-form').requestSubmit(); });
$('#calculus-kind').addEventListener('change', () => {
  const integral = $('#calculus-kind').value === 'integral';
  $('#calculus-a-label').textContent = integral ? 'Lower bound a' : 'Evaluate at x'; $('#calculus-b-field').hidden = !integral; $('#calculus-b').required = integral;
  $('#calculus-results').replaceChildren(); $('#calculus-error').hidden = true;
});
$('#calculus-form').addEventListener('submit', event => {
  event.preventDefault();
  runTool('calculus', () => {
    const input = $('#calculus-expression').value;
    const a = numberField($('#calculus-a'), 'the bound or evaluation point');
    const fn = x => evaluate(input, { angle: state.angle, ans: state.ans, memory: state.memory, variables: { x } });
    const integral = $('#calculus-kind').value === 'integral';
    const value = integral ? integrate(fn, a, numberField($('#calculus-b'), 'the upper bound')) : derivative(fn, a);
    results($('#calculus-results'), [[integral ? 'Definite integral · approximate' : `Derivative at x = ${formatted(a)} · approximate`, value, true]], 'Numerical approximation for a smooth real function. Accuracy depends on scale and smoothness; use a narrower interval for difficult integrals.');
  });
});

// A displayed result belongs to the input that produced it. Editing invalidates it.
for (const prefix of ['stats', 'equation', 'base', 'calculus']) {
  $(`#${prefix}-form`).addEventListener('input', () => {
    $(`#${prefix}-results`).replaceChildren();
    $(`#${prefix}-error`).hidden = true;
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
displayValue(state.expression ? 'Your workspace, right where you left it.' : 'Ready when you are.');
renderHistory();
renderEquationFields();
persist();
