// What the audit of version 0.22 found could not be proven, held closed:
// who wrote a report, which record the orchestrator signed, what the user
// saw before they decided, and what a new project needs before it starts.
// Run from the plugin root: node --test tests/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  REPORT, workspace, record, confirmSpec, nextOf, denied, writeSpec, leaveSpec, DRAFT_READ, passAudits, writeRules, writeDirection, passSteps,
} from './helpers.mjs';
import { product } from './product.mjs';

const specInAudit = (ws) => {
  ws.must('init', 'demo', '--name', 'Demo');
  ws.must('begin', 'demo', 'spec');
  writeSpec(ws, 'demo');
  ws.must('submit', 'demo', 'spec');
};

test('a report counts only when the agent it names wrote it, in its own run, and nothing changed it since', () => {
  const ws = workspace();
  specInAudit(ws);
  const rel = 'reports/spec/spec-auditor-r1.md';
  const file = path.join(ws.root, 'demo', rel);
  const call = (who) => ({ tool_name: 'Write', tool_input: { file_path: file, content: REPORT('spec', 'spec-auditor') }, ...who });
  const audit = () => ws.run('audit', 'demo', 'spec', '--agent', 'spec-auditor', '--report', rel);

  // The guard refuses the main conversation and every other agent.
  assert.match(ws.guard('edit', call({})), /is the report of the Lead Business Analyst \(agent \\"spec-auditor\\"\)[^]*This call comes from the main conversation/);
  assert.match(ws.guard('edit', call({ agent_id: 'a1', agent_type: 'atelier:spec-writer' })), /This call comes from the agent \\"spec-writer\\"/);
  assert.match(ws.guard('edit', call({ agent_id: 'a1', agent_type: 'general-purpose' })), /This call comes from/);
  assert.ok(!denied(ws.guard('edit', call({ agent_id: 'a2', agent_type: 'atelier:spec-auditor' }))));
  // No shell command writes one either; reading it, or giving it to the orchestrator, is no write.
  const bash = (command) => ws.guard('bash', { tool_name: 'Bash', tool_input: { command } });
  assert.match(bash(`cat > ${file} <<'X'\nVerdict: pass\nX`), /names the report of an agent/);
  assert.match(bash(`cp /tmp/r.md workshop/demo/${rel}`), /names the report of an agent/);
  assert.ok(!denied(bash(`cat workshop/demo/${rel}`)));
  assert.ok(!denied(bash(`node scripts/workshop.mjs audit demo spec --agent spec-auditor --report ${rel}`)));
  assert.match(bash(`node scripts/workshop.mjs audit demo spec --agent spec-auditor --report ${rel} && echo x > workshop/demo/${rel}`), /names the report of an agent/);

  // Written around the guard, it has no receipt and is not taken.
  ws.writeRaw(`demo/${rel}`, REPORT('spec', 'spec-auditor'));
  let r = audit();
  assert.ok(!r.ok);
  assert.match(r.out, /REFUSED: Report reports\/spec\/spec-auditor-r1\.md is not taken: no agent wrote it through the guard on this machine[^]*Dispatch a fresh Lead Business Analyst/);
  // Written by the agent it names: the guard keeps the receipt after the write, with the model and effort it ran at.
  ws.guard('wrote', call({ agent_id: 'a2', agent_type: 'atelier:spec-auditor', model: 'model-x', effort: { level: 'medium' } }));
  // Changed afterwards by anything else, it is no longer that agent's report.
  fs.appendFileSync(file, '\nA line added later.\n');
  r = audit();
  assert.match(r.out, /is not taken: it was changed after its agent wrote it/);
  // A receipt of another agent does not make it this one's.
  ws.writeRaw(`demo/${rel}`, `${REPORT('spec', 'spec-auditor')}\nRewritten by another agent.\n`);
  ws.guard('wrote', call({ agent_id: 'a3', agent_type: 'atelier:domain-guardian' }));
  assert.match(audit().out, /is not taken: it was changed after its agent wrote it/);
  ws.guard('wrote', call({ agent_id: 'a2', agent_type: 'atelier:spec-auditor', model: 'model-x', effort: { level: 'medium' } }));
  r = audit();
  assert.ok(r.ok, r.out);
  const kept = ws.read('demo/state.json').stages.spec.audits.find((x) => x.agent === 'spec-auditor');
  assert.equal(kept.verdict, 'pass');
  assert.match(ws.must('costs', 'demo'), /Lead Business Analyst at spec: 1 run\(s\)[^\n]*\(ran at model-x, medium effort\)/);
});

test('the draft read of phase 1 and a maker\'s report are held to the same proof', () => {
  const ws = workspace();
  ws.must('init', 'demo', '--name', 'Demo');
  ws.must('begin', 'demo', 'spec');
  const spec = leaveSpec();
  ws.bare = true;
  // The draft read written by the conversation itself does not open the questions.
  ws.say('We lose track of who is on leave.');
  for (const q of spec.open_questions) { delete q.answer; delete q.passed; }
  ws.writeRaw('demo/spec.json', spec);
  ws.writeRaw('demo/reports/spec/domain-guardian-draft.md', DRAFT_READ);
  assert.match(ws.run('ask', 'demo').out, /REFUSED: Report reports\/spec\/domain-guardian-draft\.md is not taken: no agent wrote it through the guard/);
});

test('a new project is not started on a Claude Code that cannot say which agent makes a call', () => {
  const ws = workspace();
  const old = { ...ws.env, ATELIER_CLAUDE_VERSION: '2.1.200 (Claude Code)' };
  ws.env.ATELIER_CLAUDE_VERSION = '2.1.200 (Claude Code)';
  const r = ws.run('init', 'demo', '--name', 'Demo');
  assert.ok(!r.ok);
  assert.match(r.out, /REFUSED: Atelier needs Claude Code 2\.1\.358 or newer, and this is 2\.1\.200/);
  assert.ok(!fs.existsSync(path.join(ws.root, 'demo')));
  ws.env.ATELIER_CLAUDE_VERSION = '2.2.0';
  ws.must('init', 'demo', '--name', 'Demo');
  assert.ok(old);
});

test('what the user wrote before the workshop existed is on record when it starts', () => {
  const ws = workspace();
  ws.say('I want a small tool for leave requests. Operators ask on their phone, the supervisor answers.');
  ws.say('Everything has to be in French.');
  assert.ok(!fs.existsSync(ws.root), 'nothing is written into a project that has no workshop');
  ws.must('init', 'demo', '--name', 'Demo');
  const kept = JSON.parse(ws.must('messages', '--json'));
  assert.deepEqual(kept.map((m) => m.text), ['I want a small tool for leave requests. Operators ask on their phone, the supervisor answers.', 'Everything has to be in French.']);
  // They can be quoted like any other message of theirs.
  ws.must('quote', 'demo', '--message', String(kept[1].message), '--to', 'notes/01-intake.md');
  assert.match(fs.readFileSync(path.join(ws.root, 'demo/notes/01-intake.md'), 'utf8'), /> Everything has to be in French\./);
  // Only the last three wait, and only for this folder.
  const other = workspace();
  for (const t of ['One.', 'Two.', 'Three.', 'Four.']) other.say(`${t} This is a message of some length.`);
  other.must('init', 'demo', '--name', 'Demo');
  assert.equal(JSON.parse(other.must('messages', '--json')).length, 3);
});

test('a record the orchestrator did not sign is shown before it is taken, and what it confirms waits for the user', () => {
  const ws = workspace();
  ws.must('init', 'demo', '--name', 'Demo');
  confirmSpec(ws, 'demo');
  const file = path.join(ws.root, 'demo', 'state.json');
  const good = fs.readFileSync(file, 'utf8');
  const forge = () => { const st = JSON.parse(good); st.stages.spec.confirmed.by = 'Somebody else'; st.stages.spec.confirmed.words = 'All good.'; fs.writeFileSync(file, JSON.stringify(st, null, 2)); };

  // Changed by something else: nothing goes on, and the only repairs named are the orchestrator's own.
  forge();
  let r = ws.run('next', 'demo');
  assert.ok(!r.ok);
  assert.match(r.out, /REFUSED: The progress record of demo was changed by something other than the orchestrator[^]*restore demo state[^]*accept-state demo/);
  assert.doesNotMatch(r.out, /state\.json\.bak|git checkout|copy it over/);
  assert.ok(denied(ws.guard('edit', { tool_input: { file_path: path.join(ws.root, 'demo', 'design', 'x.md') } })));
  // The orchestrator puts back the newest record it signed.
  assert.match(ws.must('restore', 'demo', 'state'), /again the newest one the orchestrator signed itself[^]*state\.json\.refused/);
  assert.equal(nextOf(ws, 'demo').stage, 'design-direction');
  assert.equal(ws.read('demo/state.json').stages.spec.confirmed.by, 'Tester');

  // Or the user takes the record as it stands, after seeing what differs.
  forge();
  ws.say('Yes, the record is right as it stands.');
  r = ws.run('accept-state', 'demo', '--by', 'Tester', '--words', 'Yes, the record is right as it stands.');
  assert.ok(!r.ok);
  assert.match(r.out, /differs in this:\n- Phase 1[^\n]*was confirmed, round 1, confirmed by Tester[^\n]*now reads confirmed, round 1, confirmed by Somebody else[^\n]*"All good\."/);
  assert.match(r.out, /REFUSED: This change is reported only now, so nothing the user wrote before can be about it/);
  r = ws.run('accept-state', 'demo');
  assert.match(r.out, /REFUSED: Taking a record that something else changed is the user's decision/);
  ws.say('I saw the difference. Take the record as it is.');
  const taken = ws.must('accept-state', 'demo', '--by', 'Tester', '--words', 'Take the record as it is.');
  assert.match(taken, /reads as confirmed in it, and the orchestrator never recorded that confirmation: it counts as not endorsed/);
  // The confirmation it holds is nobody's yet: shown as such, and theirs to keep in their own words.
  assert.match(ws.must('status', 'demo'), /reads as confirmed by Somebody else in a record the orchestrator did not sign, NOT ENDORSED YET/);
  assert.match(ws.run('endorse', 'demo', 'spec', '--by', 'Tester', '--words', 'Take the record as it is.').out, /REFUSED/, 'the words that took the record do not keep the phase');
  ws.say('Keep phase one as it is confirmed there.');
  assert.match(ws.must('endorse', 'demo', 'spec', '--by', 'Tester', '--words', 'Keep phase one as it is confirmed there.'), /Kept by Tester, in their own words/);
  assert.doesNotMatch(ws.must('status', 'demo'), /NOT ENDORSED YET/);
});

test('files changed where no work is open are accepted only on words written after the change was shown', () => {
  const ws = workspace();
  ws.must('init', 'demo', '--name', 'Demo');
  confirmSpec(ws, 'demo');
  // Something changes a file of a phase that is not open.
  ws.writeRaw('demo/design/tasks.md', '# Tasks written out of turn\n');
  ws.say('Yes, keep those files.');
  let r = ws.run('accept-files', 'demo', '--by', 'Tester', '--words', 'Yes, keep those files.');
  assert.ok(!r.ok);
  assert.match(r.out, /REFUSED: This change is reported only now, so nothing the user wrote before can be about it[^]*design\/tasks\.md[^]*only words they write after seeing it accept the files/);
  r = ws.run('accept-files', 'demo', '--by', 'Tester', '--words', 'Yes, keep those files.');
  assert.ok(!r.ok, 'still the words from before');
  ws.say('I looked at it. Keep the tasks file.');
  assert.match(ws.must('accept-files', 'demo', '--by', 'Tester', '--words', 'Keep the tasks file.'), /Accepted on Tester's word/);
  // Another change afterwards is a new one.
  ws.writeRaw('demo/design/tasks.md', '# Tasks written out of turn, again\n');
  assert.match(ws.run('accept-files', 'demo', '--by', 'Tester', '--words', 'Keep the tasks file.').out, /REFUSED: This change is reported only now/);
});

test('a walk through a product without screens is followed on the product itself, and every step expects something', async () => {
  const G = await import('../scripts/guidebook.mjs');
  const due = [{ walk: { id: 'WK-01', name: 'Note a task and tick it off' }, human_steps: [{ id: 'TK-01.1' }, { id: 'TK-02.1' }] }];
  const app = 'node build/todo.js';
  const run = (command, extra = {}) => ({ run: command, ...extra });
  const route = (first, second) => ({ walks: new Map([['WK-01', { walk: 'WK-01', steps: [{ task_step: 'TK-01.1', do: first }, { task_step: 'TK-02.1', do: second }] }]]) });
  const problems = (r, more = {}) => G.routeProblems(r, due, 'terminal', 'The route', { command: app, expect: { 'TK-02.1': { place: 'PL-01', state: 'done' } }, ...more });
  const good = route([run(`${app} add Call the dentist`, { expect: 'Call the dentist' })], [run(`${app} done Call the dentist`)]);
  assert.deepEqual(problems(good), []);
  // A command that is not the product's proves nothing about the product.
  assert.match(problems(route([run('echo Call the dentist', { expect: 'Call the dentist' })], [run(`${app} done Call the dentist`)])).join('\n'), /WK-01, TK-01\.1: an action runs "echo Call the dentist", which does not begin with the product's own command, "node build\/todo\.js"/);
  assert.match(problems(route([run('cat data/tasks.json', { expect: 'Call the dentist' })], [run(`${app} done Call the dentist`)])).join('\n'), /does not begin with the product's own command/);
  assert.match(problems(route([run(`${app}x add Call`, { expect: 'Call' })], [run(`${app} done Call`)])).join('\n'), /does not begin with the product's own command/);
  // A step of which nothing is expected checks nothing.
  assert.match(problems(route([run(`${app} add Call the dentist`)], [run(`${app} done Call the dentist`)])).join('\n'), /WK-01, TK-01\.1: nothing is expected of this step, so following it would prove nothing/);
  // The plan names the command a person types.
  assert.match(problems(good, { command: null }).join('\n'), /The route cannot be followed: the build plan names no "run_command"/);
  // A product read in a browser is not followed by commands.
  assert.match(G.routeProblems({ start: 'index.html', walks: good.walks }, due, 'browser', 'The route').join('\n'), /runs a command, and this product is read in a browser/);
});

test('the verdicts on a build stand for the tests that were run and read: the QA Engineer first, and again when a test changes', () => {
  const ws = workspace();
  product(ws, { until: 'submitted' });
  // The Senior Software Engineer reviews the QA Engineer's tests, so it is dispatched after that verdict.
  let next = nextOf(ws, 'demo');
  assert.ok(!next.waiting.includes('code-reviewer'));
  assert.deepEqual(next.later, ['code-reviewer']);
  ws.write('demo/reports/build/code-reviewer-r1.md', REPORT('build', 'code-reviewer'));
  assert.match(ws.run('audit', 'demo', 'build', '--agent', 'code-reviewer', '--report', 'reports/build/code-reviewer-r1.md').out, /REFUSED: The Senior Software Engineer audits the build after the QA Engineer/);
  passAudits(ws, 'demo', 'build');
  assert.equal(nextOf(ws, 'demo').action, 'confirm');

  // A test is emptied while the build waits for the user's yes.
  const test = path.join(ws.dir, 'tests/spec-tests/spec.test.js');
  const before = fs.readFileSync(test, 'utf8');
  fs.writeFileSync(test, before.replace(/\(\) => \{[^}]*\}/g, '() => {}') + '\n// emptied after the verdicts\n');
  ws.say('Yes, confirmed.');
  let r = ws.run('confirm', 'demo', 'build', '--by', 'Tester', '--words', 'Yes, confirmed.');
  assert.ok(!r.ok);
  assert.match(r.out, /REFUSED: The QA Engineer's tests changed after [^\n]*reported on them, so those verdicts no longer hold: a verdict stands for the tests that were run and read, and for no others/);
  // Both read the tests again, the QA Engineer first; the three others keep their verdicts.
  next = nextOf(ws, 'demo');
  assert.deepEqual([next.action, next.waiting, next.later], ['audit', ['tester'], ['code-reviewer']]);
  // And a pass needs the orchestrator's own run of the tests as they stand now.
  ws.write('demo/reports/build/tester-r1.md', REPORT('build', 'tester'));
  r = ws.run('audit', 'demo', 'build', '--agent', 'tester', '--report', 'reports/build/tester-r1.md');
  assert.ok(!r.ok);
  assert.match(r.out, /REFUSED: The QA Engineer's pass cannot be recorded without the orchestrator's own run of the tests as they stand/);
  fs.writeFileSync(test, before);
  ws.must('prove', 'demo');
  passAudits(ws, 'demo', 'build');
  assert.equal(nextOf(ws, 'demo').action, 'confirm');
  ws.say('Yes, confirmed now.');
  ws.must('confirm', 'demo', 'build', '--by', 'Tester', '--words', 'Yes, confirmed now.');
});

test('at the hand-in of phase 9 the orchestrator tries the confirmed build in a clean copy, for the Release Manager who has no shell', () => {
  const ws = workspace();
  product(ws, { until: 'build' });
  const spec = ws.read('demo/spec.json');
  ws.must('begin', 'demo', 'rollout');
  for (const f of ['rollout-plan.md', 'hypercare.md', 'full-deployment.md']) ws.write(`demo/rollout/${f}`, `# ${f}\n`);
  for (const a of spec.actors) ws.write(`demo/rollout/guides/${a.id}.md`, `# Guide for ${a.id}\n`);
  ws.must('submit', 'demo', 'rollout');
  const run = ws.read('demo/reports/rollout/release-run.json');
  assert.equal(run.ok, true);
  assert.equal(run.test_command, 'node --test');
  assert.ok(run.files > 3);
  const brief = fs.readFileSync(path.join(ws.root, 'demo/reports/rollout/brief-r1.md'), 'utf8');
  assert.match(brief, /## The confirmed build, tried in a clean copy\n\nAt this hand-in the orchestrator copied the confirmed build \(\d+ files, fingerprint [0-9a-f]+\) into an empty folder outside the project and ran "node -e 0", then "node --test" there: PASSED/);
  assert.match(brief, /You have no shell: do not say you ran anything/);
  // Nobody writes that result by hand.
  assert.ok(denied(ws.guard('edit', { tool_input: { file_path: path.join(ws.root, 'demo/reports/rollout/release-run.json') } })));
  // The Release Manager's text no longer asks it to run anything.
  const agent = fs.readFileSync(new URL('../agents/release-auditor.md', import.meta.url), 'utf8');
  assert.doesNotMatch(agent, /in a temporary copy|run the tests there|Follow the release guide yourself/i);
});

test('in phases 2 and 5 next and the instructions agree: what comes before the steps, the steps, what is missing, the hand-in', () => {
  const ws = workspace();
  ws.must('init', 'demo', '--name', 'Demo');
  confirmSpec(ws, 'demo');
  ws.must('begin', 'demo', 'design-direction');
  // Before the first step: what this product needs from the phase, and what its interface is.
  let next = nextOf(ws, 'demo');
  assert.equal(next.action, 'work');
  assert.deepEqual(next.before_steps, ['lists/design-direction.json', 'design/direction/interface.json']);
  assert.match(next.instruction, /Before the first step of the design system in this phase, the Head of Design writes lists\/design-direction\.json and design\/direction\/interface\.json[^]*for that only[^]*nothing of a step yet/);
  assert.match(ws.run('step', 'demo', 'submit').out, /REFUSED: No step of "design-direction" is handed in before lists\/design-direction\.json and design\/direction\/interface\.json are written/);
  writeRules(ws, 'demo', 1);
  writeDirection(ws, 'demo');
  next = nextOf(ws, 'demo');
  assert.deepEqual(next.before_steps, ['lists/design-direction.json'], 'the interface is written, the list is not');
  // The steps, one at a time; then the hand-in, since nothing of the phase is missing.
  next = passSteps(ws, 'demo');
  assert.equal(next.action, 'work');
  assert.match(next.instruction, /All 2 steps of the design system in this phase are confirmed, and every file the phase must hold is there\. Run: submit demo design-direction/);
  // A file of the phase that is missing is named, and the Head of Design is dispatched for it.
  const guide = path.join(ws.root, 'demo/design/direction/content-guide.md');
  const kept = fs.readFileSync(guide, 'utf8');
  fs.rmSync(guide);
  next = nextOf(ws, 'demo');
  assert.match(next.instruction, /Dispatch [^\n]*Head of Design[^\n]*All 2 steps of the design system in this phase are confirmed\. The Head of Design now finishes the other files of the phase \("After the steps are confirmed" in its instructions\): still missing design\/direction\/content-guide\.md/);
  fs.writeFileSync(guide, kept);
  ws.must('submit', 'demo', 'design-direction');
  // The two texts say the same.
  const skill = fs.readFileSync(new URL('../skills/build/SKILL.md', import.meta.url), 'utf8');
  assert.match(skill, /Before the first step of a phase, `next` has you dispatch the Head of Design for what comes before the steps/);
  assert.match(skill, /When none is missing it tells you to run `submit <slug> <stage>`/);
  assert.match(fs.readFileSync(new URL('../agents/design-lead.md', import.meta.url), 'utf8'), /Before the steps, at the start of the phase[^]*After the steps are confirmed/);
});
