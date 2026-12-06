import test from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, appendFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { derivative, integrate, evaluateFormula, evaluateStatements, expressionVariables, solveExpression } from '../src/advanced.js';

const close = (actual, expected, tolerance = 1e-8) => assert.ok(Math.abs(actual - expected) <= tolerance * Math.max(1, Math.abs(expected)), `${actual} ≠ ${expected}`);

test('a worker-only update receives a separate offline release cache', async () => {
  const temporary = await mkdtemp(join(tmpdir(),'100ms-build-'));
  try {
    for (const path of ['scripts','index.html','styles.css','favicon.svg','manifest.webmanifest','icons','src','sw.js']) {
      await cp(new URL('../'+path,import.meta.url),join(temporary,path),{recursive:true});
    }
    const build = async () => {
      execFileSync(process.execPath,['scripts/build.mjs'],{cwd:temporary,stdio:'pipe'});
      return (await readFile(join(temporary,'dist/sw.js'),'utf8')).match(/const release = "([a-f0-9]+)";/)[1];
    };
    const first = await build();
    await appendFile(join(temporary,'sw.js'),'\n// Worker-only upgrade regression.\n');
    assert.notEqual(await build(),first,'A failed new worker must never delete the active worker cache.');
  } finally { await rm(temporary,{recursive:true,force:true}); }
});

test('explicit calculus parameters use central differences and composite Simpson panels', () => {
  close(derivative(x => 3*x*x-5*x+2,2,2e-4),7);
  close(derivative(x => x*x*x,2,.1),12.01);
  close(derivative(x => x*x*x,2),12);
  close(integrate(x => 2*x*x+3*x+8,1,5,6),150+2/3);
  close(integrate(x => x**4,0,2,1),20/3);
  close(integrate(x => x**4,2,0,9),-6.4);
  close(integrate(() => 1e308,0,1e-308,2),1);
  close(integrate(() => 1e308,0,1e-308),1);
  for (const step of [0,-1,NaN,Infinity,1e-20]) assert.throws(() => derivative(x => x,1,step));
  for (const n of [0,10,1.5,NaN]) assert.throws(() => integrate(x => x,0,0,n));
  assert.throws(() => derivative(x => x,1e308,1e308));
  assert.throws(() => integrate(x => 1/x,-1,1,3));
});

test('formula calculus is lazy, scoped, composable, and bounded across summation', () => {
  close(evaluateFormula('d/dx(X^2,3,.001)'),6);
  close(evaluateFormula('DIFF(X^2,3,.001)'),6);
  close(evaluateFormula('∫(X^2,0,3,4)'),9);
  close(evaluateFormula('sum(diff(A*X^2,X),1,3)',{variables:{A:2}}),24);
  close(evaluateFormula('integral(sum(X,1,3),0,2,3)'),12);
  close(evaluateFormula('diff(integral(X^2,0,X),2)'),4);
  assert.throws(() => evaluateFormula('diff(X^2,2)',{complex:true}), /Scientific/);
  assert.throws(() => evaluateFormula('sum(integral(sum(X,1,10000),0,1),1,10)'), /work limit/);
  let callbacks = 0;
  close(evaluateFormula('integral(Pol(X,0),1,2,2)',{onCoordinates(){callbacks++;}}),1.5);
  assert.equal(callbacks,0);
});

test('CALC discovers input registers without prompting for bound X, constants, or assignments', () => {
  assert.deepEqual(expressionVariables(''), []);
  assert.deepEqual(expressionVariables('sum(A*X,1,B)+diff(X^2,X)+integral(Y*X,0,C)'), ['A','B','C','X','Y']);
  assert.deepEqual(expressionVariables('A=2:X=A+Y:Ans+E+e+2BX+sin(X)'), ['B','E','Y']);
  assert.deepEqual(expressionVariables('MAX(A,B)+Abs(X)+AXsin(Y)'), ['A','B','X','Y']);
  assert.deepEqual(expressionVariables('Ax+Aintegral(X,0,B)'), ['A','B','X']);
  assert.deepEqual(expressionVariables('1E3+e+E+Ans'), ['E']);
  assert.deepEqual(expressionVariables('diff(X^2,3)+integral(X,0,1)'), []);
  assert.deepEqual(expressionVariables('sum(x+1,5;1;X)+diff(Y*x;2,5)',{decimalComma:true}), ['X','Y']);
});

test('statements snapshot incoming and outgoing registers, Ans, and M without mutating inputs', () => {
  const options = { variables:{A:9,x:2}, ans:3, memory:4 };
  const steps = evaluateStatements('A=X+Ans:M=A+M:A+M:Ans*2',options);
  assert.deepEqual(steps.map(step => step.value), [5,9,14,28]);
  assert.deepEqual(steps[0].context, {variables:{A:9,X:2,M:4},ans:3,memory:4});
  assert.equal(steps[1].context.ans,5);
  assert.equal(steps.at(-1).memory,9);
  assert.equal(steps.at(-1).variables.A,5);
  assert.deepEqual(options,{ variables:{A:9,x:2}, ans:3, memory:4 });
  assert.throws(() => evaluateStatements('A=3:1/0',options));
  assert.equal(options.variables.A,9);
  const complex = evaluateStatements('A=1+i:M=A^2',{complex:true});
  assert.deepEqual(complex[1].memory,{re:0,im:2});
});

test('coordinate statements retain E/F, forward results once, and avoid partial callbacks on failure', () => {
  const events = [];
  const options = {onCoordinates:(...args)=>events.push(args)};
  const steps = evaluateStatements('Pol(3,4):E+F',options);
  assert.equal(steps[0].value,5);
  close(steps[1].value,58.13010235415598);
  assert.equal(events.length,1);
  assert.equal(steps[1].context.variables.E,5);
  close(evaluateStatements('Rec(2,60):F')[1].value,Math.sqrt(3));
  assert.throws(() => evaluateStatements('Pol(3,4):1/0',options));
  assert.equal(events.length,1);
});

test('SOLVE verifies real roots with parameters, damping, and different solution registers', () => {
  for (const [source,initial,expected] of [['X^2=2',1,Math.SQRT2],['ln(X)=0',10,1],['(X-1)^2',2,1],['X^2',0,0]]) {
    const solved = solveExpression(source,initial);
    close(solved.value,expected);
    assert.ok(Math.abs(solved.residual) < 1e-8);
    assert.ok(solved.iterations < 80);
  }
  close(solveExpression('Y=A*X^2+B',1,'X',{variables:{Y:0,A:1,B:-2}}).value,Math.SQRT2);
  close(solveExpression('E=e',1,'E').value,Math.E);
  close(solveExpression('M^2=9',4,'M').value,3);
  close(solveExpression('max(X;1,0)=1,5',1.6,'X',{decimalComma:true}).value,1.5);
});

test('SOLVE rejects false convergence, poles, no-root equations, and unsupported equations', () => {
  for (const [source,initial] of [['exp(X)',0],['exp(X)',-1000],['exp(-1e9*(X-.001)^2)',.001864],['exp(-1e-10/X^2)',1e-8],['1/X',1],['1/(X-1)',0],['X^2+1',1],['0*X',0]]) assert.throws(() => solveExpression(source,initial), undefined, source);
  for (const source of ['diff(X,1)=0','integral(X,0,1)=0','2Pol(X,0)=0','Rec(X,0)=0','X:1','X=','X==1','X=1=2']) assert.throws(() => solveExpression(source));
  assert.throws(() => solveExpression('X=2',1,'X',{complex:true}));
  assert.throws(() => solveExpression('X=2',NaN));
});
