// The design system built in steps, what code decides at a hand-in, and the
// files no open work may touch. Every fault here is planted on purpose: the
// orchestrator must refuse it, and say the same thing when asked again.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  workspace, nextOf, record, passAndConfirm, confirmSpec, confirmDirection, confirmTasks, confirmWireframes, confirmVisual,
  writeRules, writeLook, writeDirection, writeTexts, usualList, put, passSteps, F, REPORT, STEP_WHY, WIREFRAME_PAGE, leaveTasks, leavePlaces, beforeTheSteps, writePrototype, RISK, RELEASE,
} from './helpers.mjs';
import { phaseListFile } from '../scripts/lib.mjs';

const STEP_REPORT = (n, round, verdict = 'pass', agent = 'design-auditor') => REPORT(`Step ${n}`, agent, verdict, round);
const stepCheck = (ws, n, round, verdict = 'pass', agent = 'design-auditor') => {
  const rel = `reports/design-direction/steps/step-${n}-r${round}.md`;
  ws.write(`demo/${rel}`, STEP_REPORT(n, round, verdict, agent));
  return ws.run('step', 'demo', 'check', '--agent', agent, '--report', rel);
};

test('a step of the design system: one builds it, another checks it, a third confirms it, and work that keeps coming back gets more', () => {
  const ws = workspace();
  ws.must('init', 'demo', '--name', 'Demo');
  confirmSpec(ws, 'demo');
  ws.must('begin', 'demo', 'design-direction');
  ws.plain = true;
  writeRules(ws, 'demo');
  writeDirection(ws, 'demo');

  // Before the first step, the Head of Design writes what the phase rests on: the list and the interface.
  let next = nextOf(ws, 'demo');
  assert.equal(next.action, 'work');
  assert.deepEqual(next.before_steps, ['lists/design-direction.json']);
  assert.match(ws.run('step', 'demo', 'submit').out, /REFUSED: No step of "design-direction" is handed in before/);
  beforeTheSteps(ws.dir, 'demo', next);
  // The first step is built first, by the Head of Design, at its own setting.
  next = nextOf(ws, 'demo');
  assert.deepEqual([next.action, next.step.n], ['step-build', 1]);
  assert.deepEqual([next.dispatch.agent, next.dispatch.effort, next.dispatch.model, next.dispatch.raised], ['design-lead', 'high', 'opus', false]);
  assert.match(next.instruction, /Dispatch the Head of Design \(agent "design-lead"\) for this step only/);

  // Nothing is checked or confirmed before it is handed in, and the phase waits for its steps.
  assert.match(stepCheck(ws, 1, 1).out, /is not handed in/);
  assert.match(ws.run('step', 'demo', 'confirm', '--why', STEP_WHY).out, /is not handed in[^]*decides on a step after the Design QA Analyst passed it/);
  assert.match(ws.run('submit', 'demo', 'design-direction').out, /Step 1 of 6 \(Principles\) is not confirmed/);
  ws.must('step', 'demo', 'submit');
  assert.match(ws.run('step', 'demo', 'submit').out, /already handed in and waits for the Design QA Analyst/);

  // Its maker does not check it, and neither does anybody but the Design QA Analyst.
  assert.match(stepCheck(ws, 1, 1, 'pass', 'design-lead').out, /is checked by the Design QA Analyst \(agent "design-auditor"\)\. Its maker never checks it/);
  assert.match(stepCheck(ws, 1, 1, 'pass', 'usability-auditor').out, /is checked by the Design QA Analyst/);
  // The report is of this step and this round, and is the checker's own.
  ws.write('demo/reports/design-direction/steps/step-1-r1.md', STEP_REPORT(2, 1));
  assert.match(ws.run('step', 'demo', 'check', '--agent', 'design-auditor', '--report', 'reports/design-direction/steps/step-1-r1.md').out, /does not name the step in its first heading/);
  ws.write('demo/reports/design-direction/steps/step-1-r1.md', STEP_REPORT(1, 2));
  assert.match(ws.run('step', 'demo', 'check', '--agent', 'design-auditor', '--report', 'reports/design-direction/steps/step-1-r1.md').out, /says it is of round 2, and this hand-in of the step is round 1/);
  ws.write('demo/reports/design-direction/step-1-r1.md', STEP_REPORT(1, 1));
  assert.match(ws.run('step', 'demo', 'check', '--agent', 'design-auditor', '--report', 'reports/design-direction/step-1-r1.md').out, /must be a real report saved under reports\/design-direction\/steps\//);
  // The Product Manager does not confirm what was not checked.
  assert.match(ws.run('step', 'demo', 'confirm', '--why', STEP_WHY).out, /handed in and waits for the Design QA Analyst/);

  // A failed check sends it back, and the same files cannot be handed in again.
  assert.match(stepCheck(ws, 1, 1, 'fail').out, /failed its check/);
  next = nextOf(ws, 'demo');
  assert.deepEqual([next.action, next.step.n, next.dispatch.raised], ['step-build', 1, false]);
  assert.match(next.instruction, /sent back by the Design QA Analyst: give it the report, reports\/design-direction\/steps\/step-1-r1\.md/);
  assert.match(ws.run('step', 'demo', 'submit').out, /Nothing in .*principles\.md changed since Step 1 of 6 \(Principles\) was sent back/);
  const principles = path.join(ws.root, 'demo', 'design/direction/system/principles.md');
  const revise = (word) => fs.writeFileSync(principles, fs.readFileSync(principles, 'utf8').replace(/\s*$/, `\n\nRevised ${word}.\n`));
  revise('once');
  ws.must('step', 'demo', 'submit');
  assert.match(stepCheck(ws, 1, 2).out, /passed its check\. Now you, the Product Manager/);

  // The Product Manager decides with a reason the user can read, and can send it back too.
  assert.match(ws.run('step', 'demo', 'confirm', '--why', 'ok').out, /confirmed with the reason, in full sentences/);
  assert.match(ws.run('step', 'demo', 'back', '--why', 'no').out, /sent back with the reason, in full sentences/);
  ws.must('step', 'demo', 'back', '--why', 'The second principle repeats the first one, and nothing says what comes first when two of them pull apart.');
  // Sent back twice: more effort. The orchestrator says so, nobody has to remember it.
  next = nextOf(ws, 'demo');
  assert.deepEqual([next.action, next.dispatch.sent_back, next.dispatch.effort, next.dispatch.model, next.dispatch.raised], ['step-build', 2, 'xhigh', 'opus', true]);
  assert.match(next.instruction, /sent back by the Product Manager: "The second principle repeats the first one/);
  assert.match(next.instruction, /This work was sent back 2 times, so dispatch the Head of Design with effort "xhigh" for this run\./);
  revise('twice');
  ws.must('step', 'demo', 'submit');
  // This hand-in answers what the step was sent back for, so its check is held to that:
  // a major point is either an earlier one that is not fixed or comes from what changed.
  const r3 = 'reports/design-direction/steps/step-1-r3.md';
  const major = (kind) => STEP_REPORT(1, 3).replace('Findings: 0 blocking, 0 major, 0 minor', 'Findings: 0 blocking, 1 major, 0 minor').replace('Verdict: pass', 'Verdict: fail').replace('## Checked', `## Findings\n\n### F-1 (major) The third principle has no object\n${kind}It names no task and no person of the spec, so nobody can tell when it is broken.\n\n## Checked`);
  const check3 = (kind) => { ws.write(`demo/${r3}`, major(kind)); return ws.run('step', 'demo', 'check', '--agent', 'design-auditor', '--report', r3).out; };
  assert.match(check3(''), /F-1 \(major\) has no "Kind:" line/);
  assert.match(check3('Kind: not fixed: F-1\n'), /round 2 was sent back by the Product Manager, not by a finding of yours/);
  assert.match(check3('Kind: from the rework: design/tokens.css\n'), /names no file of this step/);
  assert.match(check3('Kind: from the rework: principles.md\n'), /failed its check/);
  // Sent back three times: a stronger model as well.
  next = nextOf(ws, 'demo');
  assert.deepEqual([next.dispatch.sent_back, next.dispatch.effort, next.dispatch.model], [3, 'xhigh', 'fable']);
  assert.match(next.instruction, /sent back 3 times, so dispatch the Head of Design with effort "xhigh" and the model "fable" for this run\./);
  revise('three times');
  ws.must('step', 'demo', 'submit');
  assert.ok(stepCheck(ws, 1, 4).ok);
  // The files that were checked are the files that are confirmed.
  revise('behind the checker');
  assert.match(ws.run('step', 'demo', 'confirm', '--why', STEP_WHY).out, /changed after it was checked\. Run: step demo submit again/);
  ws.must('step', 'demo', 'submit');
  assert.ok(stepCheck(ws, 1, 5).ok);
  ws.must('step', 'demo', 'confirm', '--why', STEP_WHY);

  // The next step is built on the confirmed one, and the phase goes to its auditors only when every step stands.
  next = nextOf(ws, 'demo');
  assert.deepEqual([next.action, next.step.n], ['step-build', 2]);
  assert.match(ws.run('submit', 'demo', 'design-direction').out, /Step 2 of 6 \(Interaction and content\) is not confirmed/);
  passSteps(ws, 'demo');
  assert.equal(nextOf(ws, 'demo').action, 'work');

  // A confirmed step is opened again by number, with a reason, and only what builds on it runs again.
  assert.match(ws.run('step', 'demo', 'reopen', '4', '--why', 'The spacing is too tight for a phone.').out, /"4" is not a step of "design-direction"\. Its steps: 1 \(Principles\), 2 \(Interaction and content\)/);
  assert.match(ws.run('step', 'demo', 'reopen', '1').out, /reopened with the reason/);
  assert.match(ws.must('step', 'demo', 'reopen', '1', '--why', 'The user said that speed matters more than completeness here.'), /Step 1 \(Principles\) is open again\. Once it is confirmed with other content, only what builds on it runs again: 2 \(Interaction and content\)/);
  assert.match(ws.run('step', 'demo', 'reopen', '1', '--why', 'Once more, for the same reason as before.').out, /is not confirmed, so there is nothing to reopen/);
  revise('after the user spoke');
  passSteps(ws, 'demo');
  const steps = ws.read('demo/state.json').stages['design-direction'].steps;
  assert.ok(Object.values(steps).every((s) => s.status === 'confirmed'), 'both steps stand again');
  assert.ok(Object.values(steps).find((s) => s.round >= 2 && s !== steps[Object.keys(steps)[0]]), 'the step that builds on the reopened one was checked again');

  // The user reads the Product Manager's reasons when they confirm the phase.
  ws.must('submit', 'demo', 'design-direction');
  for (const agent of nextOf(ws, 'demo').waiting) record(ws, 'demo', 'design-direction', agent);
  next = nextOf(ws, 'demo');
  assert.equal(next.action, 'confirm');
  assert.match(next.message, /The steps of the design system were confirmed for you while the phase was built, for these reasons:\n- step 1, [^\n]*It says what this product needs here in the words of the spec/);
});

test('a phase that leaves an id of the spec out is refused, unless it says which and why, and the user is shown it', () => {
  const WHY = 'This first release shows it on the same form as the step before it.';
  {
    // Phase 7 names every entity, rule, state change, record and exception. One it does not name is a gap.
    const ws = workspace();
    ws.must('init', 'demo', '--name', 'Demo');
    confirmSpec(ws, 'demo');
    confirmDirection(ws, 'demo', 1);
    confirmTasks(ws, 'demo');
    confirmWireframes(ws, 'demo');
    confirmVisual(ws, 'demo', 2);
    ws.must('begin', 'demo', 'prototype');
    writePrototype(ws, 'demo');
    ws.must('submit', 'demo', 'prototype');
    passAndConfirm(ws, 'demo', 'prototype');
    const sol = path.join(ws.root, 'demo');
    const list = (gaps) => ws.write(`demo/${phaseListFile('architecture')}`, { ...usualList(sol, 'architecture'), gaps });
    ws.must('begin', 'demo', 'architecture');
    ws.write('demo/architecture/architecture.md', '# Architecture\n');
    ws.write('demo/architecture/data-model.md', '# Data\n');
    const spec = ws.read('demo/spec.json');
    const covers = [...spec.workflows.flatMap((w) => w.steps.map((st) => st.id)), ...['rules', 'records', 'exceptions'].flatMap((k) => spec[k].map((x) => x.id)), ...spec.entities.flatMap((e) => (e.transitions || []).map((t) => t.id)), 'RK-01'];
    ws.write('demo/architecture/build-plan.json', { risks: [RISK], stack: 'node', code_paths: ['app'], test_paths: ['tests'], test_command: 'node --test', test_report: { format: 'tap' }, run_command: 'node app/main.js', setup_command: 'node -e 0', deploy_guide: 'app/DEPLOY.md', tokens_path: 'app/tokens.css', messages_path: 'app/messages.json', settings_path: 'app/settings.json', interface: F.PLAN_INTERFACE, slices: [{ id: 'SL-01', name: 'all', covers, places: ['PL-01'], depends_on: [], done_when: 'done' }], not_in_code: [], release: RELEASE });
    list([]);
    let r = ws.run('submit', 'demo', 'architecture');
    assert.match(r.out, /REFUSED: "architecture" leaves these ids of the spec out, and nothing says why:\n {2}entities: E-01, E-02\n/);
    assert.match(r.out, /lists\/architecture\.json: "gaps": \[\{ "id": "<the id>", "why": "<the reason>" \}\]/);
    const ids = [...new Set(Object.values(JSON.parse(ws.must('trace', 'demo', '--json')).gaps.architecture).flat())];
    assert.deepEqual(ids.slice(0, 2), ['E-01', 'E-02']);
    // A gap without a real reason is no gap that was listed, and one that is missing from the list still blocks.
    list(ids.map((id) => ({ id, why: 'no' })));
    assert.match(ws.run('submit', 'demo', 'architecture').out, /leaves these ids of the spec out/);
    list(ids.slice(1).map((id) => ({ id, why: WHY })));
    r = ws.run('submit', 'demo', 'architecture');
    assert.match(r.out, new RegExp(`leaves these ids of the spec out, and nothing says why:\\n {2}entities: ${ids[0]}\\n`));
    // Listed with its reason, each is passed on to the auditors, and to the user at the confirmation.
    list(ids.map((id) => ({ id, why: WHY })));
    assert.match(ws.must('submit', 'demo', 'architecture'), new RegExp(`Left out by the maker, each with its reason, for the auditors to judge and the user to see: ${ids[0]} \\(${WHY.replace(/\./g, '\\.')}\\)`));
    for (const agent of nextOf(ws, 'demo').waiting) record(ws, 'demo', 'architecture', agent);
    const next = nextOf(ws, 'demo');
    assert.equal(next.action, 'confirm');
    assert.deepEqual(next.gaps_left.map((g) => g.id), ids);
    assert.match(next.message, new RegExp(`Left out of this phase on purpose\\. Say whether you agree with each:\\n- ${ids[0]}: `));
  }
  const ws = workspace();
  ws.must('init', 'demo', '--name', 'Demo');
  confirmSpec(ws, 'demo');
  confirmDirection(ws, 'demo', 1);
  const sol = path.join(ws.root, 'demo');
  const list = (stage, gaps) => ws.write(`demo/${phaseListFile(stage)}`, { ...usualList(sol, stage), gaps });

  // From phase 3 on a reason does not excuse what a walk needs: the guidebook
  // holds every step and every exception of the walks.
  ws.must('begin', 'demo', 'tasks');
  ws.write('demo/design/tasks.md', '# Tasks\n');
  ws.write('demo/design/information-architecture.md', '# IA\n');
  const short = leaveTasks();
  short.tasks = short.tasks.slice(0, -1);
  ws.write('demo/design/tasks.json', short);
  list('tasks', [{ id: 'EX-01', why: WHY }]);
  const r = ws.run('submit', 'demo', 'tasks');
  assert.match(r.out, /REFUSED: The guidebook cannot take the layer of "tasks"[^]*EX-01 is dealt with by A-03, and no task of theirs has a path for it/);
  ws.write('demo/design/tasks.json', leaveTasks());
  list('tasks', []);
  ws.must('submit', 'demo', 'tasks');
  passAndConfirm(ws, 'demo', 'tasks');

  // Wireframes without marks are not wireframes, and a mark means something the direction knows.
  ws.must('begin', 'demo', 'wireframes');
  ws.plain = true;
  ws.write('demo/design/wireframes/index.html', WIREFRAME_PAGE);
  writeTexts(ws, 'demo');
  list('wireframes', []);
  assert.match(ws.run('submit', 'demo', 'wireframes').out, /REFUSED: The wireframes are not ready: the marks do not hold\.\n- design\/wireframes\/marks\.json is missing[^]*A mark says what a thing means\. It names no component: code computes that\./);
  const wrong = JSON.parse(JSON.stringify(F.MARKS));
  wrong.places[0].marks[0].meaning = 'no-such-meaning';
  put(ws, 'demo', F.marksFiles(wrong));
  assert.match(ws.run('submit', 'demo', 'wireframes').out, /the marks do not hold\.[^]*no-such-meaning/);
  const picked = JSON.parse(JSON.stringify(F.MARKS));
  picked.places[0].marks[0].component = 'button';
  put(ws, 'demo', F.marksFiles(picked));
  assert.match(ws.run('submit', 'demo', 'wireframes').out, /the marks do not hold\.[^]*Mark MK-01 says "component"\. A mark holds "id", "meaning", "weight", "in", "message" and nothing else: the component and its variant are computed from the meaning by the choosing rules\./);
  // And a message that speaks for an exception is shown where the person meets it.
  const strip = (x) => JSON.parse(JSON.stringify(x, (k, v) => (k === 'message' && v === 'MSG-09' ? undefined : v)));
  put(ws, 'demo', F.marksFiles(strip(F.MARKS)));
  ws.write('demo/design/wireframes/guide.json', strip(leavePlaces(ws.read('demo/design/tasks.json'))));
  assert.match(ws.run('submit', 'demo', 'wireframes').out, /REFUSED: The guidebook cannot take the layer of "wireframes"[^]*on the path for EX-04, no step shows the message that speaks for it \(MSG-09\)/);
});

test('files that no open work may touch are watched, put back, or taken as they stand only on the user\'s word', () => {
  const ws = workspace();
  ws.must('init', 'demo', '--name', 'Demo');
  confirmSpec(ws, 'demo');
  confirmDirection(ws, 'demo', 1);
  ws.must('begin', 'demo', 'tasks');
  assert.equal(nextOf(ws, 'demo').action, 'work');

  // A file written into a phase that is not open yet, around the orchestrator.
  ws.write('demo/design/wireframes/index.html', '<!doctype html><title>early</title>');
  let next = nextOf(ws, 'demo');
  assert.equal(next.action, 'files-changed');
  assert.deepEqual(next.changed.map((d) => [d.stage, d.added]), [['wireframes', ['design/wireframes/index.html']]]);
  assert.match(next.instruction, /Files changed where no work is open, by something other than the orchestrator:\n- Phase "wireframes", which is not open: added: design\/wireframes\/index\.html\.\nNothing goes on until they are as they were\. Put them back with: restore demo wireframes/);
  // Nothing that moves the work goes on.
  ws.write('demo/design/tasks.md', '# Tasks\n');
  ws.write('demo/design/information-architecture.md', '# IA\n');
  for (const args of [['submit', 'demo', 'tasks'], ['begin', 'demo', 'tasks'], ['generate', 'demo']]) assert.match(ws.run(...args).out, /REFUSED: Files changed where no work is open/, args.join(' '));
  assert.ok(ws.run('status', 'demo').ok, 'reading is still allowed');
  assert.match(ws.must('restore', 'demo', 'wireframes'), /design\/wireframes\/index\.html/);
  assert.ok(!fs.existsSync(path.join(ws.root, 'demo/design/wireframes/index.html')), 'the file that was not there is gone');
  assert.equal(nextOf(ws, 'demo').action, 'work');

  // A report the orchestrator recorded is rewritten after the fact.
  const report = 'reports/spec/spec-auditor-r1.md';
  const was = fs.readFileSync(path.join(ws.root, 'demo', report), 'utf8');
  ws.write(`demo/${report}`, was.replace('0 blocking', '0 blocking (rewritten)'));
  next = nextOf(ws, 'demo');
  assert.equal(next.action, 'files-changed');
  assert.match(next.instruction, /Reports the orchestrator recorded: changed: reports\/spec\/spec-auditor-r1\.md\./);
  assert.match(ws.run('submit', 'demo', 'tasks').out, /REFUSED: Files changed where no work is open/);
  ws.must('restore', 'demo', 'reports');
  assert.equal(fs.readFileSync(path.join(ws.root, 'demo', report), 'utf8'), was, 'the report reads as it was recorded');
  // A recorded report that was deleted comes back the same way.
  fs.rmSync(path.join(ws.root, 'demo', report));
  assert.match(nextOf(ws, 'demo').instruction, /Reports the orchestrator recorded: removed: reports\/spec\/spec-auditor-r1\.md\./);
  ws.must('restore', 'demo', 'reports');
  assert.equal(fs.readFileSync(path.join(ws.root, 'demo', report), 'utf8'), was);

  // Taken as they stand: only on words the user wrote.
  ws.write('demo/design/wireframes/sketch.md', '# A sketch the user made by hand\n');
  assert.equal(nextOf(ws, 'demo').action, 'files-changed');
  assert.ok(!ws.run('accept-files', 'demo', '--by', 'Tester', '--words', 'Keep my sketch, it is right as it stands.').ok, 'words nobody wrote are not the user\'s');
  ws.say('Keep my sketch, it is right as it stands.');
  ws.must('accept-files', 'demo', '--by', 'Tester', '--words', 'Keep my sketch, it is right as it stands.');
  assert.equal(nextOf(ws, 'demo').action, 'work');
  assert.ok(fs.existsSync(path.join(ws.root, 'demo/design/wireframes/sketch.md')));
  ws.must('submit', 'demo', 'tasks');
});

test('in a takeover, a note that cites a message the user wrote before is not the user coming back', () => {
  const ws = workspace();
  ws.must('init', 'demo', '--name', 'Demo');
  confirmSpec(ws, 'demo');
  const first = 'Annual leave needs the manager approval, that is the rule.';
  const cite = (note) => ws.guard('prompt', { prompt: `<coordinator-relay><relay from="coordinator"><cited author="user" at="2026-03-04T10:00:00Z">${first}</cited><note>${note}</note></relay></coordinator-relay>` });
  cite('context');
  ws.say('Take over while I am away.');
  ws.say('Chose "Restricted Permissions" on the decision card asking "How should I take over while you are away?"');
  ws.must('takeover', 'start', '--by', 'Tester', '--choice', 'restricted');
  const running = () => ws.run('takeover', 'status').out;
  const before = running();
  // The same old message, cited again, and a note with no words of the user at all.
  cite('Reminder of what they said about leave.');
  assert.equal(running(), before, 'the takeover runs on');
  ws.guard('prompt', { prompt: '<coordinator-relay><relay from="coordinator"><note>How is it going?</note></relay></coordinator-relay>' });
  assert.equal(running(), before);
  // A message the user really wrote ends it.
  ws.say('I am back.');
  assert.notEqual(running(), before);
});

// ---------- planted faults ----------
const swap = (mark, f) => (list) => list.map((t) => (t.mark === mark ? f(t) : t));
const onLoad = (body) => `<script>addEventListener('DOMContentLoaded', () => { ${body} });</script>`;
// Three of each kind. `says` is what the refusal must name.
const FAULTS = [
  // A value put together while the product runs: no source line holds it.
  ['a colour assembled by a script', { head: onLoad("document.querySelector('[data-mark=MK-01]').style.background = '#' + 'ff' + '0000';") }, /PL-01, state "default": <button> "Ask for leave" \(button, primary\): its background-color is rgb\(255, 0, 0\), and the design system gives it rgb\(29, 78, 216\) \(#1d4ed8\)\./],
  ['a style rule inserted by a script', { head: onLoad("const s = document.createElement('style'); s.textContent = '[data-ds=status]{color:rgb(' + [1, 2, 3].join(',') + ')}'; document.head.appendChild(s);") }, /<p> "Submitted" \(status, plain\): its color is rgb\(1, 2, 3\), and the design system gives it rgb\(17, 24, 39\) \(#111827\)\./],
  ['a size computed from a number', { head: onLoad("document.querySelector('[data-ds=title]').style.fontSize = (7 * 3) + 'px';") }, /<h1> "Leave request" \(title, place\): its font-size is 21px, and the design system gives it 24px \(1\.5rem\)\./],
  // A token or a variant of the system, used for something it does not mean.
  ['a step that cannot be taken back, shown as the main action', { change: swap('MK-03', (t) => ({ ...t, variant: 'primary' })) }, /Mark MK-03 \(action "reject"\) shows as button, primary\. The choosing rules give it button, final \(question 1: Can it never be taken back\?\)\./],
  ['a refusal shown as a fault', { change: swap('MK-05', (t) => ({ ...t, variant: 'fault' })) }, /PL-01, state "refused": Mark MK-05 \(feedback "refused"\) shows as notice, fault\. The choosing rules give it notice, refusal \(question 1: Did a rule refuse what was asked\?\)\./],
  ['the token of a final step on an action that can be undone', { head: '<style>[data-mark=MK-02]{background-color:var(--color-final)}</style>' }, /design\/prototype\/index\.html:4: --color-final is used outside a component\. A place arranges components with the spacing, sizing and layout tokens; every other value belongs to a component, which the design system styles\./],
  // A component rebuilt from plain parts.
  ['a plain button', { change: swap('MK-01', () => '<button type="button" class="go" data-mark="MK-01">Ask for leave</button>') }, /<button\.go> "Ask for leave" shows text and is no component of the design system, and stands in none\./],
  ['a block that acts as a button', { change: swap('MK-02', () => '<div role="button" tabindex="0" data-mark="MK-02">Approve</div>') }, /Mark MK-02 \(action "approve"\) shows as no component\. The choosing rules give it button, secondary/],
  ['a notice made of a paragraph', { change: swap('MK-05', () => `<p class="error" data-mark="MK-05" data-message="MSG-01">${F.WORDING('MSG-01')}</p>`) }, /<p\.error> "Wording of MSG-01\." shows text and is no component of the design system/],
  // The look of a library.
  ['a style sheet from elsewhere', { head: '<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap@5/dist/css/bootstrap.min.css">' }, /design\/prototype\/index\.html:4: A style sheet is loaded from outside the product\. The look comes from the design system alone\./],
  ['the values of a library, copied in', { head: '<style>.btn-primary{background:#0d6efd;border-radius:6px;padding:6px 12px}</style>' }, /design\/prototype\/index\.html:4: Background is given the literal #0d6efd\. Every look value is a token of the design system/],
  ['a typeface from elsewhere', { head: "<style>@import url('https://fonts.googleapis.com/css2?family=Roboto');body{font-family:Roboto,sans-serif}</style>" }, /A style sheet is loaded from outside the product/],
];

test('twelve planted faults in what is shown are each refused, with the same words when asked again, and the clean prototype passes', () => {
  const ws = workspace();
  ws.must('init', 'demo', '--name', 'Demo');
  confirmSpec(ws, 'demo');
  confirmDirection(ws, 'demo', 1);
  confirmTasks(ws, 'demo');
  confirmWireframes(ws, 'demo');
  confirmVisual(ws, 'demo', 2);
  ws.must('begin', 'demo', 'prototype');
  ws.write('demo/design/usability-test.md', '# Test\n');
  ws.plain = true;
  for (const [name, fault, says] of FAULTS) {
    put(ws, 'demo', F.prototypeFiles({ change: fault.change, head: fault.head || '' }));
    const first = ws.run('submit', 'demo', 'prototype');
    assert.ok(!first.ok, `${name}: handed in`);
    assert.match(first.out, /^REFUSED: The prototype does not follow the design system\. The orchestrator read its files and opened every place in every state:/, name);
    assert.match(first.out, says, name);
    assert.match(first.out, /The UI Designer \(agent "ui-designer"\) corrects the prototype\. A value, a component or a variant that is lacking is added to the design system by the Head of Design \(agent "design-lead"\), never worked around\./, name);
    assert.equal(ws.run('submit', 'demo', 'prototype').out, first.out, `${name}: the second verdict is the first`);
  }
  // Every finding is in a file, for the maker who gets it back.
  const checks = ws.read('demo/reports/prototype/checks-r1.json');
  assert.ok(JSON.stringify(checks).includes('A style sheet is loaded from outside the product'));
  // The same prototype without a fault is handed in.
  writePrototype(ws, 'demo');
  assert.match(ws.must('submit', 'demo', 'prototype'), /Stage "prototype" submitted/);
  assert.deepEqual(nextOf(ws, 'demo').waiting, ['design-auditor', 'usability-auditor', 'domain-guardian']);
});

test('an exception is one of two kinds and names something real, or it is refused', () => {
  const ws = workspace();
  ws.must('init', 'demo', '--name', 'Demo');
  confirmSpec(ws, 'demo');
  confirmDirection(ws, 'demo', 1);
  confirmTasks(ws, 'demo');
  confirmWireframes(ws, 'demo');
  ws.must('begin', 'demo', 'visual-system');
  writeLook(ws, 'demo', 2);
  ws.write('demo/design/visual/visual.md', '# Visual direction\n\n| Component | Used on |\n| --- | --- |\n| Button | every screen |\n');
  passSteps(ws, 'demo');
  const spec = ws.read('demo/spec.json');
  const entity = spec.entities.find((e) => (e.attributes || []).length);
  const real = `${entity.id}.${entity.attributes[0].name}`;
  const BAD = [
    ['something the system lacks, called an exception', [{ kind: 'addition', what: 'a date picker', why: 'the request needs dates' }], /design\/visual\/exceptions\.json: an exception is one of two kinds:[^]*Anything else that is lacking is added to the design system by the Head of Design\./],
    ['a value of an attribute the spec does not have', [{ kind: 'data', attribute: `${entity.id}.favourite_colour`, property: 'background-color' }], new RegExp(`design/visual/exceptions\\.json: "${entity.id}\\.favourite_colour" is not an attribute of the spec\\.`)],
    ['content embedded from nobody', [{ kind: 'embedded' }], /design\/visual\/exceptions\.json: content embedded from someone else names the outside service \("service"\)\./],
  ];
  for (const [name, exceptions, says] of BAD) {
    ws.write('demo/design/visual/exceptions.json', { exceptions });
    const first = ws.run('submit', 'demo', 'visual-system');
    assert.ok(!first.ok, `${name}: handed in`);
    assert.match(first.out, says, name);
    assert.equal(ws.run('submit', 'demo', 'visual-system').out, first.out, `${name}: the second verdict is the first`);
  }
  // A value the person supplies, held by an attribute of the spec, is a real one.
  ws.write('demo/design/visual/exceptions.json', { exceptions: [{ kind: 'data', attribute: real, property: 'background-color' }] });
  assert.match(ws.must('submit', 'demo', 'visual-system'), /Stage "visual-system" submitted/);
});
