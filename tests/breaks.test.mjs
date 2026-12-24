// Each rule is broken on purpose, and its test must notice.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkBreaks, breakEach, snapshot, verdictOf } from '../scripts/breaks.mjs';
import { runCommand } from '../scripts/import.mjs';
import { testResults } from '../scripts/checks.mjs';
import { F, workspace, toBuild, writeBuild, writeProof, mustProve, writeBreaks, sprintHandIn, sprintCheck, SPRINT_REPORT, denied } from './helpers.mjs';

// A small product with real behaviour, and tests of which two check nothing.
const RULES = `// R-01: no more days than are left. R-02: a request names a reason. R-03: only one open request.
const open = new Set();
exports.ask = (who, days, left, reason) => {
  if (days > left) return 'R-01';
  if (!reason) return 'R-02';
  if (open.has(who)) return 'R-03';
  open.add(who);
  return 'ok';
};
`;
const TESTS = `const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const { ask } = require('../../app/rules.js');
test('R-01 refuses more days than are left', () => { assert.equal(ask('a', 9, 3, 'trip'), 'R-01'); });
test('R-02 asks for a reason', () => { ask('b', 1, 3, ''); });
test('R-03 refuses a second request', () => { fs.writeFileSync('left-behind.txt', 'x'); ask('c', 1, 3, 'trip'); assert.equal(ask('c', 1, 3, 'trip'), 'R-03'); });
test('R-04 greets', () => { assert.ok(true); });
`;
const BREAKS = [
  { id: 'R-01', file: 'app/rules.js', find: 'days > left', replace: 'false', effect: 'More days than are left are accepted.' },
  { id: 'R-02', file: 'app/rules.js', find: '!reason', replace: 'false', effect: 'A request without a reason is accepted.' },
  { id: 'R-03', file: 'app/rules.js', find: 'open.has(who)', replace: 'false', effect: 'A second open request is accepted.' },
];
function small(breaks = BREAKS) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-breaks-'));
  const put = (rel, content) => { fs.mkdirSync(path.dirname(path.join(cwd, rel)), { recursive: true }); fs.writeFileSync(path.join(cwd, rel), content); };
  put('app/rules.js', RULES);
  put('tests/spec-tests/rules.test.js', TESTS);
  put('tests/breaks.json', JSON.stringify({ breaks }));
  const plan = { code_paths: ['app'], test_paths: ['tests'], test_command: 'env -u NODE_TEST_CONTEXT node --test --test-reporter=tap', test_report: { format: 'tap' } };
  return { cwd, plan, put };
}
const breakAll = ({ cwd, plan }, breaks, until = Infinity) => {
  const kept = snapshot(cwd);
  const run = () => runCommand(plan.test_command, cwd, 60, { keep: true });
  const before = testResults(plan, cwd, run().output).tests;
  const out = breakEach({ cwd, plan, breaks, before, kept, run, setup: () => ({ ok: true }), until });
  kept.drop();
  return out;
};

test('a test that checks its rule fails when the rule is broken, and one that checks nothing is found out', () => {
  const p = small();
  const { breaks, problems } = checkBreaks(p.cwd, p.plan, ['R-01', 'R-02', 'R-03']);
  assert.deepEqual(problems, []);
  const { results, left, problem } = breakAll(p, breaks);
  assert.equal(problem, null);
  assert.equal(left, 0);
  assert.deepEqual(results.map((r) => [r.id, r.ok]), [['R-01', true], ['R-02', false], ['R-03', true]]);
  assert.deepEqual(results[0].fell, ['R-01 refuses more days than are left']);
  assert.match(results[1].why, /with the rule broken, "R-02 asks for a reason" still passes/);
  // The copy is as it was: the code whole again, nothing left behind.
  assert.equal(fs.readFileSync(path.join(p.cwd, 'app/rules.js'), 'utf8'), RULES);
  // Out of time after the first: the rest is left for the next call, never skipped.
  const cut = breakAll(p, breaks, 0);
  assert.deepEqual([cut.results.length, cut.left], [1, 2]);
});

test('a break that stops the product from running proves nothing', () => {
  const gone = small([{ ...BREAKS[0], replace: 'days > left ) ) (' }]);
  const a = breakAll(gone, checkBreaks(gone.cwd, gone.plan, ['R-01']).breaks).results[0];
  assert.equal(a.ok, false);
  assert.match(a.why, /stops its test from running at all|stops the tests from running at all/);
  // Everything fails at once: the test did not notice the rule, the product fell over.
  const T = (name, ok) => ({ name, ok, skipped: false });
  const v = verdictOf('R-01', [T('R-01 x', true), T('other', true)], [T('R-01 x', false), T('other', false)]);
  assert.match(v.why, /stops the whole product/);
  // R-01 is not R-011, and a skipped test is no failure.
  assert.equal(verdictOf('R-01', [T('R-01 x', true), T('R-011 y', true)], [T('R-01 x', true), T('R-011 y', false)]).ok, false);
  assert.equal(verdictOf('R-01', [T('R-01 x', true)], [{ ...T('R-01 x', false), skipped: true }]).ok, false);
});

test('a test that fails for what an earlier run left behind proves nothing', () => {
  const p = small([BREAKS[0]]);
  const outside = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pf-outside-')), 'seen');
  p.put('tests/spec-tests/rules.test.js', `const test = require('node:test');\nconst fs = require('node:fs');\ntest('R-01 runs once', () => { if (fs.existsSync(${JSON.stringify(outside)})) throw new Error('again'); fs.writeFileSync(${JSON.stringify(outside)}, 'x'); });\ntest('other', () => {});\n`);
  const r = breakAll(p, checkBreaks(p.cwd, p.plan, ['R-01']).breaks);
  assert.match(r.problem, /With every rule put back, "R-01 runs once" still fails/);
});

test('how a rule is broken is written down in full, or why it cannot be', () => {
  const bad = (entry, re) => { const p = small([entry]); const c = checkBreaks(p.cwd, p.plan, ['R-01']); assert.match(c.problems.join('\n'), re); assert.equal(c.breaks.length, 0); };
  bad({ ...BREAKS[1] }, /No entry says how to break R-01/);
  bad({ ...BREAKS[0], find: 'R-0' }, /stands 6 times in app\/rules\.js/);
  bad({ ...BREAKS[0], find: 'days >= left' }, /stands nowhere/);
  bad({ ...BREAKS[0], replace: 'days > left' }, /needs "find".*and "replace"/);
  bad({ ...BREAKS[0], effect: 'x' }, /"effect" says in a full sentence/);
  bad({ ...BREAKS[0], file: 'tests/spec-tests/rules.test.js' }, /inside a code folder/);
  bad({ ...BREAKS[0], file: '../rules.js' }, /inside a code folder/);
  bad({ id: 'R-01', cannot: 'no' }, /says in a full sentence why/);
  const p = small([{ id: 'R-01', cannot: 'The host makes the backup, so no line of the code holds it.' }]);
  assert.deepEqual(checkBreaks(p.cwd, p.plan, ['R-01']).left.map((x) => x.id), ['R-01']);
  const twice = small([BREAKS[0], BREAKS[0]]);
  assert.match(checkBreaks(twice.cwd, twice.plan, ['R-01']).problems.join(), /listed 2 times/);
  // The QA Engineer's own folder is no place for it.
  const own = small([]);
  fs.rmSync(path.join(own.cwd, 'tests/breaks.json'));
  own.put('tests/spec-tests/breaks.json', JSON.stringify({ breaks: BREAKS }));
  assert.match(checkBreaks(own.cwd, own.plan, ['R-01']).problems.join(), /No entry says how to break R-01/);
});

test('the build: tests that check nothing are refused, and what code cannot break is judged by name', () => {
  const ws = workspace();
  const raw = (rel) => fs.readFileSync(path.join(ws.root, rel), 'utf8');
  const ids = toBuild(ws, 'demo');
  writeBuild(ws, 'demo', ids);
  const prove = mustProve(ws, 'demo');
  // Without the way to break each rule the slice is not handed in.
  ws.write('demo/reports/build/sprints/SL-01/builder-r1.md', SPRINT_REPORT('SL-01', 'builder'));
  assert.match(ws.run('sprint', 'demo', 'submit').out, /REFUSED[^]*No entry says how to break R-01[^]*breaks\.json, at the top of a test folder/);
  writeBreaks(ws, 'demo');
  const file = path.join(ws.dir, 'tests/breaks.json');
  const all = JSON.parse(fs.readFileSync(file, 'utf8')).breaks;
  const why = 'The host of the product does this, so no line of the code holds it.';
  fs.writeFileSync(file, JSON.stringify({ breaks: all.map((x) => (x.id === prove[0] ? { id: x.id, cannot: why } : x)) }));
  ws.must('sprint', 'demo', 'submit');
  assert.match(raw('demo/reports/build/sprints/SL-01/brief-r1.md'), new RegExp(`${prove[0]} \\(The host`));

  ws.project('tests/spec-tests/spec.test.js', F.specTests(prove, '() => {}'));
  const off = sprintCheck(ws, 'demo', 'tester').out;
  assert.match(off, new RegExp(`REFUSED[^]*${prove[1]}: with the rule broken, "${prove[1]} holds" still passes[^]*checks nothing`));
  assert.doesNotMatch(off, new RegExp(`${prove[0]}: with`));

  // Real tests: noticed one at a time when the time is short, and none is skipped.
  writeProof(ws, 'demo', prove);
  ws.env.ATELIER_PROVE_BUDGET = '0';
  let r;
  try { r = sprintCheck(ws, 'demo', 'tester'); } finally { delete ws.env.ATELIER_PROVE_BUDGET; }
  assert.match(r.out, new RegExp(`MORE TO RUN: the tests pass, and ${prove.length - 2} rule\\(s\\)`));
  assert.ok(!r.ok);
  r = sprintCheck(ws, 'demo', 'tester');
  assert.match(r.out, new RegExp(`broke ${prove.length - 1} rule\\(s\\) on purpose[^]*1 cannot be broken safely by code[^]*${prove[0]}`));
  assert.match(sprintCheck(ws, 'demo', 'code-reviewer').out, new RegExp(`REFUSED[^]*does not name ${prove[0]}\\.`));
  const rel = 'reports/build/sprints/SL-01/code-reviewer-r1.md';
  const text = raw(`demo/${rel}`).replace(/(## The QA Engineer's tests\n+)/, `$1${prove[0]}: read, and its test would fail if the rule were broken.\n\n`);
  ws.write(`demo/${rel}`, text);
  assert.ok(ws.run('sprint', 'demo', 'check', '--agent', 'code-reviewer', '--report', rel).ok);

  // The whole product: what the sprint showed stands, and is not run again.
  assert.match(ws.must('submit', 'demo', 'build'), new RegExp(`broke ${prove.length - 1} rule`));
  const proof = ws.read('demo/reports/build/run-proof.json');
  assert.equal(proof.runs[0].broken.rules, prove.length - 1);
  assert.deepEqual(proof.runs[0].broken.left_to_review.map((x) => x.id), [prove[0]]);
  // Nobody writes that record but the orchestrator.
  assert.ok(denied(ws.guard('edit', { tool_input: { file_path: path.join(ws.root, 'demo/reports/build/breaks-proof.json') } })));
  assert.ok(denied(ws.guard('bash', { tool_input: { command: 'echo {} > workshop/demo/reports/build/breaks-proof.json' } })));

  // What it cost, and which checks found something, is counted as it happens.
  const c = JSON.parse(ws.must('costs', 'demo', '--json'));
  const broken = c.code_checks.find((x) => x.check === 'each rule broken on purpose');
  assert.ok(broken.found_something >= 1 && broken.ran > broken.found_something, 'the test that checked nothing, and the runs after it');
  const spec = c.phases.find((x) => x.phase === 'spec');
  assert.equal(spec.makers, 1);
  assert.ok(spec.checkers >= 2);
  assert.equal(c.agent_runs, c.phases.reduce((n, x) => n + x.makers + x.checkers, 0));
  assert.match(ws.must('costs', 'demo'), /By phase:[^]*nothing is skipped because of these numbers/);
  assert.ok(denied(ws.guard('bash', { tool_input: { command: 'echo {} >> workshop/demo/costs.jsonl' } })));
  assert.ok(denied(ws.guard('edit', { tool_input: { file_path: path.join(ws.root, 'demo/costs.jsonl') } })));
});
