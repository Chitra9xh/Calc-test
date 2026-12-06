import { evaluate, formatNumber, countSteps } from './engine.js';
import { evaluateFormula, expressionVariables, solveExpression, parseDataRecords, parseDataset, statistics, regression, regressionPredict, normalDistribution, normalizedVariate, convertBase, solvePolynomial, solveLinearSystem } from './advanced.js';

// A second set of controls for the same calculator, not a second arithmetic engine.
export function initHardware(api) {
  const $ = selector => document.querySelector(selector);
  const { state, expression } = api;
  const shell = $('#hardware-view'), screen = $('#hw-expression'), output = $('#hw-result'), menuScreen = $('#hw-menu');
  const registers = { negative:'A', dms:'B', hyp:'C', sin:'D', cos:'E', tan:'F', rparen:'X', comma:'Y', mplus:'M' };
  const basic = { lparen:'(', rparen:')', comma:',', decimal:'.', mul:'*', div:'/', add:'+', sub:'-', negative:'-', square:'²', cube:'³', reciprocal:'⁻¹', power:'^', sqrt:'sqrt(', log:'log(', ln:'ln(', integral:'integral(', ans:'Ans', exp:'*10^' };
  let active = false, off = false, shift = false, alpha = false, hyperbolic = false, insertMode = false;
  let entry = '', cursor = 0, evaluated = false, menu = null, prompt = null, error = '', label = '';
  let memoryAction = '', mode = 'COMP', base = 10, component = false, historyIndex = -1, review = null, roots = null, calcRepeat = null, baseSource = '';
  const context = () => ({ ...api.options('',true), decimalComma:false, complex:mode === 'CMPLX' });
  const baseExpression = source => source.replace(/\bAns\b/g,()=>{
    if (typeof state.ans !== 'number') throw new Error('BASE requires a real answer.');
    return '(d'+Math.trunc(state.ans)+')';
  });
  const numericText = value => typeof value === 'number' ? String(value) : '(' + value.re + '+(' + value.im + ')i)';
  const formatted = value => formatNumber(value,{ ...api.formatOptions(), notation:state.notation === 'auto' ? 'norm1' : state.notation, precision:state.notation === 'sci' ? state.precision : 10, complexFormat:'rectangular' });
  const notify = message => { $('#hw-announcement').textContent = message; };

  function compile(source) {
    if (state.fractionFormat === 'improper' && /\d+⌟\d+⌟\d+/.test(source)) throw new Error('Mixed fractions require ab/c display setup.');
    const text = source.replace(/(\d+)⌟(\d+)⌟(\d+)/g,'($1+$2/$3)').replace(/(\d+)⌟(\d+)/g,'frac($1,$2)');
    // The hardware permits omitted closing parentheses at the end of an entry.
    const balance = [...text].reduce((n,c) => n + (c === '(' ? 1 : c === ')' ? -1 : 0),0);
    return text + ')'.repeat(Math.max(0,balance));
  }

  function digits(text) {
    output.replaceChildren();
    const spoken = document.createElement('span'); spoken.className = 'sr-only'; spoken.textContent = text; output.append(spoken);
    output.setAttribute('aria-label',text);
    if (!text) return;
    const match = text.match(/^(-?[\d.,]+)(?:e([+-]?\d+))?$/i);
    if (!match) { const literal = document.createElement('span'); literal.className = 'hw-literal-result'; literal.textContent = text; literal.setAttribute('aria-hidden','true'); output.append(literal); return; }
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS,'svg'); svg.setAttribute('aria-hidden','true'); svg.setAttribute('preserveAspectRatio','xMaxYMid meet');
    const paths = ['4,1 23,1 20,5 7,5','24,3 24,21 20,18 20,7','24,25 24,43 20,39 20,28','4,45 23,45 20,41 7,41','2,25 6,28 6,39 2,43','2,3 6,7 6,18 2,21','4,23 7,20 20,20 23,23 20,26 7,26'];
    const segments = {0:'012345',1:'12',2:'01346',3:'01236',4:'1256',5:'02356',6:'023456',7:'012',8:'0123456',9:'012356','-':'6'};
    let x = 6;
    const mantissa = match[1] + (/[.,]/.test(match[1]) ? '' : state.decimalComma ? ',' : '.');
    for (const char of mantissa) {
      if (char === '.' || char === ',') { const dot = document.createElementNS(svgNS,'circle'); dot.setAttribute('cx',String(x)); dot.setAttribute('cy','43'); dot.setAttribute('r','2'); svg.append(dot); x += 8; continue; }
      const group = document.createElementNS(svgNS,'g'); group.setAttribute('transform','translate(' + x + ' 0) skewX(-7)');
      for (const segment of segments[char] || '') { const polygon = document.createElementNS(svgNS,'polygon'); polygon.setAttribute('points',paths[Number(segment)]); group.append(polygon); }
      svg.append(group); x += 29;
    }
    if (match[2]) {
      const exponent = document.createElementNS(svgNS,'text'); exponent.setAttribute('x',String(x)); exponent.setAttribute('y','44'); exponent.setAttribute('font-size','11'); exponent.textContent = '×10';
      const superscript = document.createElementNS(svgNS,'text'); superscript.setAttribute('x',String(x+25)); superscript.setAttribute('y','26'); superscript.setAttribute('font-size','18'); superscript.textContent = Number(match[2]) < 0 ? '−' + String(Math.abs(Number(match[2]))).padStart(2,'0') : String(Number(match[2])).padStart(2,'0');
      svg.append(exponent,superscript); x += 69;
    }
    svg.setAttribute('viewBox','0 0 ' + (x+2) + ' 48'); output.append(svg);
  }

  function render() {
    if (!active) return;
    $('#hw-indicators').textContent = off ? '' : [shift && 'S', alpha && 'A', memoryAction && memoryAction.toUpperCase(), hyperbolic && 'HYP', mode !== 'COMP' && mode, state.memory !== 0 && 'M', mode === 'BASE' ? ({2:'b',8:'o',10:'d',16:'h'})[base] : ({DEG:'D',RAD:'R',GRAD:'G'})[state.angle], ['fix','sci'].includes(state.notation) && state.notation.toUpperCase(), mode !== 'BASE' && state.engineeringSymbols && 'ENG', component && (state.complexFormat === 'polar' ? '∠' : 'i'), insertMode && 'INS', !evaluated && countSteps(entry) >= 73 && '▧', state.history.length > 0 && '▲', historyIndex > 0 && '▼'].filter(Boolean).join('  ');
    screen.value = off ? '' : prompt ? prompt.names[prompt.index] + '?' : label || entry;
    if (!prompt && !label) { screen.setSelectionRange(cursor,cursor); screen.scrollLeft = Math.max(0,(cursor-11) * parseFloat(getComputedStyle(screen).fontSize) * .61); }
    screen.classList.toggle('hw-cursor-warning',!evaluated && countSteps(entry) >= 73);
    $('#hw-indicators').closest('.hw-lcd')?.style.setProperty('filter','contrast(' + state.contrast + '%)');
    let result = $('#result').textContent;
    if (prompt) result = prompt.input === '' ? formatted(prompt.values[prompt.index]) : prompt.input;
    else if (mode === 'BASE') {
      try { result = convertBase('d' + Math.trunc(typeof state.value === 'number' ? state.value : 0),10)[({2:'binary',8:'octal',10:'decimal',16:'hex'})[base]]; }
      catch { result = 'Math ERROR'; }
    }
    else if (mode === 'CMPLX' || roots && typeof state.value !== 'number') {
      const z = typeof state.value === 'number' ? {re:state.value,im:0} : state.value;
      result = formatted(state.complexFormat === 'polar' ? component ? (z.re || z.im ? evaluate('arg(z)',{angle:state.angle,complex:true,variables:{z}}) : 0) : Math.hypot(z.re,z.im) : component ? z.im : z.re);
    }
    digits(off || menu || error ? '' : result);
    menuScreen.hidden = off || !menu && !error;
    if (error) menuScreen.textContent = error;
    else if (menu) {
      if (menu.kind === 'digits') menuScreen.textContent = (menu.notation === 'fix' ? 'Fix 0~9?' : 'Sci 0~9?') + '\n' + (menu.notation === 'sci' ? '0 = 10 digits' : '');
      else if (menu.kind === 'contrast') menuScreen.textContent = 'Light        Dark\n◀    CONT     ▶';
      else if (menu.kind === 'clear-confirm') menuScreen.textContent = 'Reset ' + menu.title + '?\n[=] Yes  [AC] No';
      else {
        const page = menu.pages[menu.index];
        const width = page.length === 4 ? 5 : page.length === 3 ? 7 : 10;
        menuScreen.textContent = page.map(item => item[0].padEnd(width)).join('').trimEnd() + (menu.pages.length > 1 ? ' ' + (menu.index ? '◀' : '') + (menu.index < menu.pages.length-1 ? '▶' : '') : '') + '\n' + page.map((item,i) => String(item[2] ?? i+1).padEnd(width)).join('').trimEnd();
      }
    }
    for (const key of ['shift','alpha']) $('[data-hw-key="' + key + '"]').setAttribute('aria-pressed',String(key === 'shift' ? shift : alpha));
    if (menu || error || prompt) notify(error || menuScreen.textContent || screen.value + ' ' + result);
  }

  function fail(reason) {
    error = /solve|converg|root near/i.test(reason) ? "Can't Solve" : /limit|steps|too many|nested|depth/i.test(reason) ? 'Stack ERROR' : /syntax|unexpected|expression|parenthes|unknown|empty|enter|invalid|operand/i.test(reason) ? 'Syntax ERROR' : 'Math ERROR';
    menu = null; notify(error + '. ' + reason); render();
  }
  function pick(kind,pages,index=0) { menu = {kind,pages,index}; shift = alpha = false; render(); }
  function setting(id,value) {
    const control = $('#' + id); if (control.type === 'checkbox') control.checked = value; else control.value = value;
    control.dispatchEvent(new Event('change',{bubbles:true})); api.syncSettings();
  }
  function publish(value,text='') { api.publish(value); label = text; evaluated = true; component = false; }
  function resetEntry() { entry = ''; cursor = 0; evaluated = false; label = ''; error = ''; review = roots = calcRepeat = null; baseSource=''; api.clearExpression(); }
  function write(text) {
    if (prompt) {
      if (prompt.fresh) { prompt.input = ''; prompt.fresh = false; }
      if (prompt.input.length + text.length > 79) throw new Error('79 steps maximum.');
      prompt.input += text; return;
    }
    if (evaluated) { entry = /^[+*/^!%²³⁻∠ⁿ]/.test(text) || /^\s*(?:n[PC]r|and|or|xor|xnor)\b/.test(text) || text === '-' ? 'Ans' : ''; cursor = entry.length; evaluated = false; roots = null; }
    const next = entry.slice(0,cursor) + text + entry.slice(insertMode ? cursor : Math.min(entry.length,cursor + text.length));
    if (countSteps(next) > 79) throw new Error('79 steps maximum.');
    entry = next; cursor += text.length; label = ''; component = false; error = ''; historyIndex = -1;
    calcRepeat = null; api.clearFlow();
    if (mode==='BASE') { baseSource=''; $('#base-input').value=entry; } else { expression.value = entry; api.markEdited(); }
    api.persist();
  }
  function loadEntry(text) { entry = text; cursor = text.length; evaluated = false; label = ''; error = ''; }

  function calculate() {
    if (prompt) { acceptPrompt(); return; }
    if (review) { saveRecord(false); return; }
    if (evaluated && calcRepeat) { startCalc(false); return; }
    if (roots) { roots.index = (roots.index + 1) % roots.values.length; publish(roots.values[roots.index],roots.labels[roots.index]); return; }
    if (!entry.trim()) return;
    const source = mode === 'SD' ? probabilitySource(compile(entry)) : compile(entry);
    if (mode === 'BASE') {
      baseSource=baseExpression(source);
      const answer = convertBase(baseSource,base), value = Number(answer.decimal);
      api.addHistory({expression:baseSource,value,mode:'base',base,angle:state.angle,at:new Date().toISOString()});
      publish(value); return;
    }
    if (expression.value !== source) { expression.value = source; api.markEdited(); }
    const value = api.calculate(true);
    if (value === null) throw new Error($('#calc-error').textContent);
    evaluated = true; label = ''; component = false;
    if (entry.includes('⌟') && !/\d\.\d/.test(entry)) api.action('fraction');
  }

  function changeMode(next) {
    mode = next; menu = prompt = null; memoryAction = ''; resetEntry(); state.history=[]; api.refresh();
    api.setMode(({COMP:'scientific',CMPLX:'complex',SD:'statistics',REG:'statistics',BASE:'base',EQN:'equations'})[next]);
    if (next === 'BASE') { base = 10; $('#base-from').value='10'; }
    if (next === 'SD') setting('stats-kind','summary');
    if (next === 'REG') {
      api.clearStatRegisters();
      pick('regression',[
        [['Lin',()=>selectRegression('regression')],['Log',()=>selectRegression('logarithmic')],['Exp',()=>selectRegression('exponential')]],
        [['Pwr',()=>selectRegression('power')],['Inv',()=>selectRegression('inverse')],['Quad',()=>selectRegression('quadratic')]]
      ]);
    }
    if (next === 'EQN') equationMenu();
    api.persist();
  }
  function selectRegression(kind) { setting('stats-kind',kind); menu = null; api.persist(); }
  function modeMenu() {
    const pages = [
      [['COMP',()=>changeMode('COMP')],['CMPLX',()=>changeMode('CMPLX')]],
      [['SD',()=>changeMode('SD')],['REG',()=>changeMode('REG')],['BASE',()=>changeMode('BASE')]],
      [['EQN',()=>changeMode('EQN')]],
      [['Deg',()=>api.setAngle('DEG')],['Rad',()=>api.setAngle('RAD')],['Gra',()=>api.setAngle('GRAD')]],
      [['Fix',()=>{menu={kind:'digits',notation:'fix'};}],['Sci',()=>{menu={kind:'digits',notation:'sci'};}],['Norm',()=>pick('norm',[[['Norm1',()=>setting('notation','norm1')],['Norm2',()=>setting('notation','norm2')]]])]],
      [['Disp',displayMenu],['◀CONT▶',()=>{menu={kind:'contrast'};}]]
    ];
    const index = menu?.kind === 'mode' ? (menu.index+1) % (mode === 'BASE' ? 3 : pages.length) : 0;
    prompt = null; pick('mode',pages,index);
  }
  function displayMenu() {
    const pages = [[['EngON',()=>setting('engineering-symbols',true)],['EngOFF',()=>setting('engineering-symbols',false)]]];
    if (['CMPLX','EQN'].includes(mode)) pages.push([['a+bi',()=>setting('complex-format','rectangular')],['r∠θ',()=>setting('complex-format','polar')]]);
    pages.push([['ab/c',()=>setting('fraction-format','mixed')],['d/c',()=>setting('fraction-format','improper')]],
      [['Dot',()=>setting('decimal-style','dot')],['Comma',()=>setting('decimal-style','comma')]]);
    pick('display',pages);
  }
  function clearMenu() {
    const statistical = ['SD','REG'].includes(mode);
    pick('clear',[[[statistical?'Scl':'Mcl',()=>{menu={kind:'clear-confirm',value:statistical?'statistics':'memories',title:statistical?'Scl':'Mcl'};}],['Mode',()=>{menu={kind:'clear-confirm',value:'mode',title:'Mode'};}],['All',()=>{menu={kind:'clear-confirm',value:'all',title:'All'};}] ]]);
  }
  function logicMenu() {
    const pages = [
      [['And',()=>write(' and ')],['Or',()=>write(' or ')],['Xnor',()=>write(' xnor ')]],
      [['Xor',()=>write(' xor ')],['Not',()=>write('Not ')],['Neg',()=>write('Neg ')]],
      [['d',()=>write('d')],['h',()=>write('h')],['b',()=>write('b')],['o',()=>write('o')]]
    ];
    pick('logic',pages,menu?.kind === 'logic' ? (menu.index+1)%3 : 0);
  }

  function startCalc(solve) {
    if (!['COMP','CMPLX'].includes(mode) || solve && mode !== 'COMP') throw new Error('This operation requires COMP or CMPLX.');
    if (prompt?.kind === 'solve' && solve) {
      const name = prompt.names[prompt.index];
      acceptPromptValue();
      const source = prompt.source, initial=state.registers[name], answer = solveExpression(source,initial,name,context());
      api.setRegister(name,answer.value); prompt = null; loadEntry(source); expression.value = source;
      api.addHistory({expression:source,value:answer.value,mode:'scientific',angle:state.angle,context:context(),solve:{variable:name,initial},at:new Date().toISOString()});
      publish(answer.value,name + '='); return;
    }
    const source = compile(entry);
    if (!source.trim()) throw new Error('Enter a formula first.');
    const names = expressionVariables(solve ? source.replace(/=/g,'+') : source);
    const occurrence = source.replace(/\b[a-zA-Z]+(?=\s*\()/g,word=>' '.repeat(word.length)).replace(/\bAns\b|\d[eE][+-]?\d+/g,word=>' '.repeat(word.length));
    names.sort((a,b)=>occurrence.search(new RegExp(a==='X'||a==='Y'?'['+a+a.toLowerCase()+']':a))-occurrence.search(new RegExp(b==='X'||b==='Y'?'['+b+b.toLowerCase()+']':b)));
    if (!names.length) { calculate(); return; }
    prompt = {kind:solve?'solve':'calc',source,names,index:0,values:names.map(name=>state.registers[name]),input:'',fresh:true};
    calcRepeat=solve?null:source;
    evaluated = false; menu = null;
  }
  function acceptPromptValue() {
    if (!prompt.input.trim()) return;
    const value = evaluateFormula(compile(prompt.input),context());
    if (prompt.kind === 'equation' && typeof value !== 'number') throw new Error('Coefficients must be real.');
    prompt.values[prompt.index] = value;
    if (prompt.kind !== 'equation') api.setRegister(prompt.names[prompt.index],value);
    api.refresh();
  }
  function acceptPrompt() {
    acceptPromptValue();
    if (prompt.kind === 'solve') { prompt.index=(prompt.index+1)%prompt.names.length; prompt.input=''; prompt.fresh=true; return; }
    if (++prompt.index < prompt.names.length) { prompt.input=''; prompt.fresh=true; return; }
    const completed = prompt; prompt = null;
    if (completed.kind === 'calc') { loadEntry(completed.source); expression.value = entry; api.markEdited(); calculate(); calcRepeat=completed.source; return; }
    const { values, size, polynomial } = completed;
    const answers = polynomial ? solvePolynomial(values) : solveLinearSystem(Array.from({length:size},(_,r)=>values.slice(r*(size+1),r*(size+1)+size)),Array.from({length:size},(_,r)=>values[r*(size+1)+size]));
    roots = {values:answers,labels:answers.map((_,i)=>polynomial?'X'+(i+1)+'=':'XYZ'[i]+'='),index:0,coefficients:completed};
    publish(answers[0],roots.labels[0]);
  }
  function equationMenu() {
    pick('equation',[
      [['Unknowns?',()=>startEquation(2,false),2],['',()=>startEquation(3,false),3]],
      [['Degree?',()=>startEquation(2,true),2],['',()=>startEquation(3,true),3]]
    ]);
  }
  function startEquation(size,polynomial) {
    const names = polynomial ? [...'abcd'].slice(0,size+1) : Array.from({length:size*(size+1)},(_,i)=>'abcd'[i%(size+1)]+(Math.floor(i/(size+1))+1));
    prompt = {kind:'equation',names,index:0,values:names.map(()=>0),input:'',fresh:true,size,polynomial}; roots=null; menu=null;
    setting('equation-kind',polynomial ? size===2?'quadratic':'cubic' : 'system'+size);
  }

  function records() {
    const xs = $('#stats-data').value.trim() ? parseDataRecords($('#stats-data').value) : [];
    const ys = mode === 'REG' && $('#stats-y').value.trim() ? parseDataRecords($('#stats-y').value) : [];
    if (mode === 'REG' && (xs.length !== ys.length || xs.some((r,i)=>r.frequency !== ys[i].frequency))) throw new Error('X/Y data need matching frequencies.');
    return {xs,ys};
  }
  function storeRecords(xs,ys) {
    const text = rows => rows.map(r=>r.value + ';' + r.frequency).join(',');
    if (xs.length) parseDataset(text(xs));
    $('#stats-data').value = text(xs); $('#stats-y').value = text(ys);
    $('#stats-form').dispatchEvent(new Event('input',{bubbles:true}));
  }
  function splitRecord(source) {
    let depth=0,start=0; const parts=[];
    for (let i=0;i<source.length;i++) {
      if (source[i] === '(') depth++; else if (source[i] === ')') depth--;
      else if (!depth && (source[i] === ',' || source[i] === ';')) { parts.push(source.slice(start,i)); start=i+1; }
    }
    parts.push(source.slice(start)); return parts;
  }
  function saveRecord(append) {
    const {xs,ys} = records();
    if (review && !append) {
      const row = review.field === 1 && mode === 'REG' ? ys[review.index] : xs[review.index];
      const value = evaluateFormula(compile(entry),context());
      if (typeof value !== 'number') throw new Error('Data must be real.');
      if (review.field === (mode === 'REG' ? 2 : 1)) {
        if (!Number.isInteger(value) || value < 1) throw new Error('Frequency must be a positive integer.');
        xs[review.index].frequency = value; if (mode === 'REG') ys[review.index].frequency=value;
      } else row.value=value;
    } else {
      const source = entry || (xs.length ? numericText(xs.at(-1).value) + (mode === 'REG' ? ',' + numericText(ys.at(-1).value) : '') + ';' + xs.at(-1).frequency : '');
      const values = splitRecord(source).map(part=>evaluateFormula(compile(part),context()));
      const paired = mode === 'REG', frequency = values[paired ? 2 : 1] ?? 1;
      if (values.length < (paired?2:1) || values.length > (paired?3:2) || values.some(v=>typeof v !== 'number') || !Number.isInteger(frequency) || frequency < 1) throw new Error('Enter data and an optional positive integer frequency.');
      xs.push({value:values[0],frequency}); if (paired) ys.push({value:values[1],frequency});
    }
    storeRecords(xs,ys); review=null; entry=''; cursor=0; publish(xs.reduce((n,r)=>n+r.frequency,0),'n=');
  }
  function showRecord(direction) {
    const {xs,ys}=records(); if (!xs.length) throw new Error('No statistical data.');
    const fields = mode === 'REG' ? 3 : 2;
    const index = review ? review.index*fields+review.field : xs.length*fields;
    const position = Math.max(0,Math.min(xs.length*fields-1,index+direction));
    review = {index:Math.floor(position/fields),field:position%fields};
    const frequency = review.field === fields-1, row = review.field === 1 && mode === 'REG' ? ys[review.index] : xs[review.index];
    const value = frequency ? xs[review.index].frequency : row.value;
    entry=numericText(value); cursor=entry.length; publish(value,(frequency?'Freq':review.field===1?'y':'x')+(review.index+1)+'=');
  }
  function deleteRecord() {
    const {xs,ys}=records();
    if (!xs.length) throw new Error('No statistical data.');
    const index = review?.index ?? xs.length-1; xs.splice(index,1); if (mode==='REG') ys.splice(index,1);
    storeRecords(xs,ys); review=null; entry=''; cursor=0; publish(xs.reduce((n,r)=>n+r.frequency,0),'n=');
  }
  function statMenu(kind) {
    const value = key => {
      const xs=parseDataset($('#stats-data').value);
      const data=mode === 'REG' ? regression(xs,parseDataset($('#stats-y').value),$('#stats-kind').value === 'regression'?'linear':$('#stats-kind').value,{summaryOnly:!['A','B','C','correlation'].includes(key)}) : statistics(xs);
      const number=data[key]; if (typeof number !== 'number' || !Number.isFinite(number)) throw new Error('This statistic is undefined for the data.');
      write('('+numericText(number)+')');
    };
    const items = pairs => pairs.map(([name,key])=>[name,()=>value(key)]);
    const paired = mode==='REG', quadratic = $('#stats-kind').value==='quadratic';
    let pages;
    if (kind==='sum') {
      pages=[items([['Σx²',paired?'sumXX':'sumSquares'],['Σx',paired?'sumX':'sum'],['n','count']])];
      if (paired) pages.push(items([['Σy²','sumYY'],['Σy','sumY'],['Σxy','sumXY']]));
      if (paired && quadratic) pages.push(items([['Σx³','sumXXX'],['Σx²y','sumXXY'],['Σx⁴','sumXXXX']]));
    } else {
      pages=[items([['x̄',paired?'meanX':'mean'],['σx',paired?'populationStdDevX':'populationStdDev'],['sx',paired?'sampleStdDevX':'sampleStdDev']])];
      if (paired) pages.push(items([['ȳ','meanY'],['σy','populationStdDevY'],['sy','sampleStdDevY']]),items([['A','A'],['B','B'],[quadratic?'C':'r',quadratic?'C':'correlation']]),quadratic ? [['x̂₁',()=>predict('x',0)],['x̂₂',()=>predict('x',1)],['ŷ',()=>predict('y')]] : [['x̂',()=>predict('x',0)],['ŷ',()=>predict('y')]]);
    }
    pick(kind,pages);
  }
  function predict(target,index=0) {
    const fit=regression(parseDataset($('#stats-data').value),parseDataset($('#stats-y').value),$('#stats-kind').value==='regression'?'linear':$('#stats-kind').value);
    const value=regressionPredict(fit,evaluateFormula(compile(entry || 'Ans'),context()),target);
    const answer=Array.isArray(value)?value[index]:value;
    if (answer===undefined) throw new Error('No real prediction.');
    loadEntry(numericText(answer)); expression.value=entry; api.markEdited(); calculate();
  }
  function distributionMenu() {
    pick('distribution',[[['P(',()=>write('P(')],['Q(',()=>write('Q(')],['R(',()=>write('R(')],['→t',()=>{
      const t=normalizedVariate(evaluateFormula(compile(entry || 'Ans'),context()),parseDataset($('#stats-data').value));
      loadEntry(numericText(t)); expression.value=entry; api.markEdited(); calculate();
    }]]]);
  }
  function probabilitySource(source) {
    // DISTR accepts an arbitrary scalar expression; replace only the innermost complete call.
    while (/\b[PQR]\(/.test(source)) {
      const start=source.search(/\b[PQR]\(/), name=source[start]; let depth=1,end=start+2;
      for (;end<source.length && depth;end++) depth += source[end]==='('?1:source[end]===')'?-1:0;
      if (depth) throw new Error('Close the probability argument.');
      const argument=probabilitySource(source.slice(start+2,end-1)), value=evaluateFormula(argument,context());
      source=source.slice(0,start)+'('+normalDistribution(value)[name]+')'+source.slice(end);
    }
    return source;
  }

  function arrow(key,copy) {
    if (error) { error=''; cursor=key==='left'?0:entry.length; evaluated=false; return; }
    if (menu) {
      if (menu.kind==='contrast' && ['left','right'].includes(key)) { setting('contrast',Math.max(70,Math.min(140,state.contrast+(key==='right'?5:-5)))); return; }
      if (menu.pages && ['left','right'].includes(key)) menu.index=Math.max(0,Math.min(menu.pages.length-1,menu.index+(key==='right'?1:-1)));
      return;
    }
    if (prompt) { acceptPromptValue(); prompt.index=(prompt.index+(['up','left'].includes(key)?-1:1)+prompt.names.length)%prompt.names.length; prompt.input=''; prompt.fresh=true; return; }
    if (roots && ['up','down'].includes(key)) { roots.index=(roots.index+(key==='up'?-1:1)+roots.values.length)%roots.values.length; publish(roots.values[roots.index],roots.labels[roots.index]); return; }
    if (['SD','REG'].includes(mode) && ['up','down'].includes(key)) { showRecord(key==='up'?-1:1); return; }
    if (key==='up' && copy) {
      if (!state.history.length) return;
      if (historyIndex>=0) api.recallHistory(historyIndex);
      $('#history-copy').click(); loadEntry(expression.value); return;
    }
    if (['up','down'].includes(key)) {
      if (!state.history.length) return;
      historyIndex=Math.max(0,Math.min(state.history.length-1,historyIndex<0 && evaluated && key==='up'?1:historyIndex+(key==='up'?1:-1)));
      api.recallHistory(historyIndex);
      mode=state.mode==='base'?'BASE':state.mode==='complex'?'CMPLX':'COMP'; base=Number($('#base-from').value);
      if ($('#calc-dialog').open) $('#calc-dialog').close();
      loadEntry(mode==='BASE'?$('#base-input').value:expression.value); evaluated=true; return;
    }
    if (evaluated) { evaluated=false; cursor=key==='left'?Math.max(0,entry.length-1):0; }
    else cursor=Math.max(0,Math.min(entry.length,cursor+(key==='left'?-1:1)));
    label=''; api.clearFlow();
  }

  function press(key) {
    if (off && key !== 'on') return;
    if (key==='on') {
      off=false; shift=alpha=hyperbolic=false; menu=prompt=null; memoryAction=''; resetEntry();
      state.history=[]; api.refresh(); return;
    }
    if (key==='shift') { shift=!shift; alpha=false; return; }
    if (key==='alpha') { alpha=!alpha; shift=false; return; }
    const shifted=shift, letter=alpha; shift=alpha=false;
    if (key==='mode') { shifted ? clearMenu() : modeMenu(); return; }
    if (key==='ac') {
      if (shifted) { powerOff(); return; }
      if (roots) { prompt={...roots.coefficients,index:0,input:'',fresh:true}; roots=null; menu=null; error=''; return; }
      menu=prompt=null; memoryAction=''; resetEntry(); return;
    }
    if (['left','right','up','down'].includes(key)) { arrow(key,shifted); return; }
    if (menu) {
      if (menu.kind==='clear-confirm' && key==='equals') {
        const value=menu.value; menu=null;
        if (value==='memories') { for (const name of 'ABCDEFMXY') api.setRegister(name,0); state.ans=0; api.refresh(); resetEntry(); }
        else { $('#clear-kind').value=value; $('#clear-workspace').click(); if (value!=='statistics') { mode='COMP'; state.fractionFormat='mixed'; state.history=[]; } resetEntry(); api.refresh(); }
        return;
      }
      if (menu.kind==='logic' && key==='reciprocal') { logicMenu(); return; }
      if (menu.kind==='digits' && /^\d$/.test(key)) {
        const notation=menu.notation; menu=null; setting(notation==='fix'?'digits':'precision',notation==='sci' && key==='0'?10:Number(key)); setting('notation',notation); return;
      }
      if (menu.pages) {
        const choice=menu.pages[menu.index].find((item,i)=>String(item[2] ?? i+1)===key);
        if (choice) { menu=null; choice[1](); api.persist(); }
      }
      return;
    }
    if (error) return;
    if (memoryAction) {
      const name=registers[key]; if (!name) { memoryAction=''; return; }
      if (mode==='CMPLX' && 'DEFXY'.includes(name)) throw new Error('CMPLX user memories are A, B, C, M.');
      if (memoryAction==='sto') { if (!evaluated && entry) calculate(); api.setRegister(name,state.value); api.clearFlow(); api.refresh(); }
      else { const value=name==='M'?state.memory:state.registers[name]; if (entry && !evaluated) write(numericText(value)); else { loadEntry(name); publish(value); } }
      memoryAction=''; return;
    }
    if (letter) { if (registers[key]) write(registers[key]); else if (key==='calc') write('='); return; }
    if (key==='del') {
      if (shifted) { insertMode=!insertMode; return; }
      if (prompt) { prompt.input=prompt.input.slice(0,-1); prompt.fresh=false; return; }
      if (cursor===entry.length) cursor=Math.max(0,cursor-1);
      entry=entry.slice(0,cursor)+entry.slice(cursor+1); evaluated=false; label=''; expression.value=entry; api.markEdited(); return;
    }
    if (key==='calc') { startCalc(shifted); return; }
    if (key==='rcl') { memoryAction=shifted?'sto':'rcl'; return; }
    if (key==='hyp') { hyperbolic=!hyperbolic; if (shifted) shift=true; return; }
    if (key==='equals') {
      if (shifted && (mode==='CMPLX' || roots)) { if (!evaluated) calculate(); component=!component; return; }
      if (shifted) { write('%'); return; }
      calculate(); return;
    }
    if (key==='negative' && !shifted && evaluated && !prompt && !(mode==='BASE' && base===16)) { entry=''; cursor=0; evaluated=false; roots=null; label=''; }
    if (mode==='BASE') {
      if (key==='reciprocal') { logicMenu(); return; }
      const next=({square:10,power:16,log:2,ln:8})[key];
      if (next) {
        const value=evaluated?state.value:entry?Number(convertBase(baseExpression(entry),base).decimal):state.value;
        const display=convertBase('d'+Math.trunc(value),10)[({2:'binary',8:'octal',10:'decimal',16:'hex'})[next]];
        if (display==='Overflow') throw new Error('Result is outside this base range.');
        base=next; $('#base-from').value=String(base); baseSource=display; loadEntry(display); publish(value); return;
      }
      if (registers[key] && 'ABCDEF'.includes(registers[key]) && base===16) { write(registers[key]); return; }
      if (/^\d$/.test(key) || ['lparen','rparen','negative','mul','div','add','sub','decimal','ans'].includes(key)) { write(basic[key] ?? key); return; }
      throw new Error('Scientific functions are unavailable in BASE.');
    }
    if (['SD','REG'].includes(mode)) {
      if (key==='mplus') { shifted ? deleteRecord() : saveRecord(true); return; }
      if (shifted && key==='1') { statMenu('sum'); return; }
      if (shifted && key==='2') { statMenu('var'); return; }
      if (shifted && key==='3' && mode==='SD') { distributionMenu(); return; }
    }
    if (['sin','cos','tan'].includes(key)) {
      write((shifted?'a':'')+key+(hyperbolic?'h':'')+'('); hyperbolic=false; return;
    }
    if (key==='fraction') {
      if (shifted) { setting('fraction-format',state.fractionFormat==='mixed'?'improper':'mixed'); return; }
      if (evaluated) { api.action('fraction'); return; }
      write('⌟'); return;
    }
    if (key==='dms') {
      if (evaluated) { api.action('dms'); return; }
      const tail=entry.split(/[+*/(),]/).at(-1); write(tail.includes('′')?'″':tail.includes('°')?'′':'°'); return;
    }
    if (key==='eng') {
      if (mode==='CMPLX' && !shifted) { write('i'); return; }
      if (!evaluated) calculate(); api.action(shifted?'engineering-back':'engineering'); return;
    }
    if (key==='mplus') {
      if (!evaluated) calculate();
      const memory=evaluate(shifted?'M-Ans':'M+Ans',{memory:state.memory,ans:state.value,complex:true});
      api.setRegister('M',memory); api.clearFlow(); api.refresh(); return;
    }
    if (shifted) {
      if (key==='ans') { pick('angle-suffix',[[['°',()=>write('°')],['r',()=>write('r')],['g',()=>write('g')]]]); return; }
      if (mode==='CMPLX' && ['add','sub'].includes(key)) {
        if (!evaluated) calculate(); setting('complex-format',key==='add'?'polar':'rectangular'); component=false; return;
      }
      const alternates={integral:'diff(',reciprocal:'!',cube:'cbrt(',power:'ⁿ√',log:'10^(',ln:'exp(',negative:'∠',lparen:'arg(',rparen:'abs(',comma:mode==='CMPLX'?'conjg(':['SD','REG'].includes(mode)?';':':',mul:' nPr ',div:' nCr ',add:'Pol(',sub:'Rec(','0':'rnd(',decimal:'random()',exp:'pi'};
      if (alternates[key]) { write(alternates[key]); return; }
      const prefix=({'1':'f','2':'p','3':'n','4':'μ','5':'m','6':'k','7':'M','8':'G','9':'T'})[key];
      if (prefix && state.engineeringSymbols) { write(prefix); return; }
      return;
    }
    if (basic[key] !== undefined || /^\d$/.test(key)) write(basic[key] ?? key);
  }

  function powerOff() {
    off=true; shift=alpha=false; menu=prompt=null; memoryAction=''; entry=''; cursor=0; api.clearExpression(); api.persist(); render();
  }
  function setView(value,remember=false) {
    const previous=active; active=value; shell.hidden=!value; document.body.classList.toggle('hardware-active',value);
    $('#view-toggle').setAttribute('aria-pressed',String(value)); $('#view-toggle').textContent=value?'Workspace view':'100MS view';
    $('#view-toggle').setAttribute('aria-label',value?'Switch to workspace view':'Switch to 100MS calculator view');
    if (remember) state.view=value?'hardware':'workspace';
    if (value) {
      if (!remember && !state.view) state.fractionFormat='mixed';
      mode=({scientific:'COMP',complex:'CMPLX',statistics:$('#stats-kind').value==='summary'?'SD':'REG',equations:'EQN',base:'BASE',calculus:'COMP'})[state.mode] || 'COMP';
      if (state.mode==='calculus') api.setMode('scientific');
      entry=state.decimalComma?expression.value.replace(/,/g,'.').replace(/;/g,','):expression.value;
      cursor=entry.length; evaluated=state.justEvaluated; menu=prompt=null; label=''; error=''; off=false;
      if (mode==='BASE') { base=Number($('#base-from').value); entry=$('#base-input').value; baseSource=entry; cursor=entry.length; try { state.value=Number(convertBase(baseExpression(entry || '0'),base).decimal); } catch { state.value=0; } }
      if (mode==='EQN') equationMenu();
      api.displayValue(); render();
    } else if (previous) {
      if (mode==='BASE') {
        $('#base-input').value=evaluated && baseSource ? baseSource : baseExpression(entry); $('#base-from').value=String(base);
        if (evaluated) api.showBase(convertBase($('#base-input').value || '0',base));
      } else {
        expression.value=compile(entry);
        if (state.decimalComma) expression.value=expression.value.replace(/,/g,';').replace(/\./g,',');
        api.markEdited();
      }
      api.displayValue(); $('#view-toggle').focus({preventScroll:true});
    }
    api.persist();
  }
  function run(key) {
    try { press(key); } catch(reason) { fail(reason.message || String(reason)); }
    render();
  }
  shell.addEventListener('click',event=>{
    const button=event.target.closest('[data-hw-key]'); if (!button) return;
    run(button.dataset.hwKey);
    if (event.detail>0) screen.focus({preventScroll:true});
  });
  $('#view-toggle').addEventListener('click',()=>setView(!active,true));
  document.addEventListener('keydown',event=>{
    if (!active || event.ctrlKey || event.metaKey || event.altKey || document.querySelector('dialog[open]') || event.target.closest('header')) return;
    if (event.key==='Enter' && event.target.closest('button')) return;
    const keys={Enter:'equals','=':'equals',Escape:'ac',Backspace:'del',Delete:'del',ArrowUp:'up',ArrowDown:'down',ArrowLeft:'left',ArrowRight:'right','+':'add','-':'sub','*':'mul','/':'div','(':'lparen',')':'rparen','.':'decimal',',':'comma',F2:'mode'};
    const key=keys[event.key] || (/^\d$/.test(event.key)?event.key:null);
    if (key) { event.preventDefault(); run(key); }
    else if (event.key.length===1 && /^[a-zA-Z^!%:;]$/.test(event.key) && !menu && !off) {
      event.preventDefault(); try { write(event.key); render(); } catch(reason) { fail(reason.message); }
    }
  });
  screen.addEventListener('paste',event=>{
    if (!active || off || menu) return; event.preventDefault();
    try { write(event.clipboardData.getData('text/plain').trim()); render(); } catch(reason) { fail(reason.message); }
  });
  setView(state.view ? state.view==='hardware' : matchMedia('(max-width: 640px)').matches);
  return {get active(){return active;},powerOff};
}
