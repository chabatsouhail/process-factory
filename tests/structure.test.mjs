// Tests for how the work is organized: the roles and their agents, the build
// in sprints, the review page of every phase, and how the work is saved.
// Run every test file from the plugin root:
//   node --test tests/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import {
  PLUGIN, WORKSHOP, GUARD, FILLER, REPORT, ALL_COVERS, msgId,
  workspace, record, passAndConfirm, confirmSpec, confirmDirection, confirmVisual, writeTexts, nextOf, denied,
  toBuild, writeProof, mustProve, sprintHandIn, sprintCheck, SPRINT_REPORT, BUILDER_REPORT,
  RISK, NOTHING_ELSE, F, put, passSteps,
} from './helpers.mjs';
import { STAGES, ROLES, SPRINT_CHECKERS, roleTitle } from '../scripts/lib.mjs';

const frontmatter = (file) => Object.fromEntries((fs.readFileSync(file, 'utf8').match(/^---\n([\s\S]*?)\n---/) || ['', ''])[1].split('\n').map((l) => l.match(/^([a-z-]+):\s*(.*)$/)).filter(Boolean).map((m) => [m[1], m[2].replace(/^"|"$/g, '')]));
const page = (ws, stage, slug = 'demo') => fs.readFileSync(path.join(ws.root, slug, 'review', stage, 'index.html'), 'utf8');

test('every role of the pipeline has its agent, its title and a model that fits the job', () => {
  const used = new Set(STAGES.flatMap((s) => [s.maker, ...s.auditors]));
  const files = fs.readdirSync(path.join(PLUGIN, 'agents')).filter((f) => f.endsWith('.md')).map((f) => f.slice(0, -3));
  assert.deepEqual([...used].sort(), files.sort(), 'the agents folder holds exactly the agents the pipeline dispatches');
  for (const id of used) {
    const file = path.join(PLUGIN, 'agents', `${id}.md`);
    const fm = frontmatter(file);
    assert.equal(fm.name, id);
    assert.ok(ROLES[id], `${id} has no title`);
    const text = fs.readFileSync(file, 'utf8');
    assert.ok(text.includes(ROLES[id]), `agents/${id}.md never says it is the ${ROLES[id]}`);
    assert.ok(fm.description.startsWith(`${ROLES[id]} of Atelier`), `the description of ${id} starts with its title, so the user sees who is working`);
    // What it says it does is what the pipeline gives it.
    const makes = STAGES.filter((s) => s.maker === id).map((s) => s.id);
    const audits = STAGES.filter((s) => s.auditors.includes(id)).map((s) => s.id);
    for (const stage of [...makes, ...audits]) assert.ok(new RegExp(`(\`|--stage [^\\n]*\\b)${stage}\\b`).test(text) || /--stage <[^>|]*stage[^>|]*>/.test(text) || text.includes('reports/<stage>/brief-r<round>.md'), `agents/${id}.md has nothing for the stage "${stage}"`);
    assert.ok(['fable', 'opus', 'sonnet'].includes(fm.model), `${id} names a model`);
  }
  // An auditor that only reads has no shell: what it would run, the orchestrator hands it as a brief.
  for (const id of ['spec-auditor', 'domain-guardian', 'design-auditor', 'architecture-auditor', 'release-auditor']) {
    const file = path.join(PLUGIN, 'agents', `${id}.md`);
    assert.doesNotMatch(frontmatter(file).tools, /Bash/, `${id} only reads`);
    const text = fs.readFileSync(file, 'utf8');
    assert.match(text, /brief-r<round>\.md/);
    assert.doesNotMatch(text, /workshop\.mjs/);
  }
  // Every auditor is told that its first report of a round stands.
  for (const id of new Set(STAGES.flatMap((s) => s.auditors))) assert.match(fs.readFileSync(path.join(PLUGIN, 'agents', `${id}.md`), 'utf8'), /Your first report of a round stands/, id);
  // The one who proves the product is not weaker than the one who builds it.
  assert.equal(frontmatter(path.join(PLUGIN, 'agents', 'tester.md')).model, frontmatter(path.join(PLUGIN, 'agents', 'builder.md')).model);
  // The prototype has its own maker; the UX Designer keeps tasks and wireframes.
  assert.deepEqual(STAGES.filter((s) => s.maker === 'ui-designer').map((s) => s.id), ['prototype']);
  assert.deepEqual(STAGES.filter((s) => s.maker === 'solution-designer').map((s) => s.id), ['tasks', 'wireframes']);
  // The UX Researcher is at every phase where an operator's work takes shape or can be used.
  assert.deepEqual(STAGES.filter((s) => s.auditors.includes('usability-auditor')).map((s) => s.id), ['design-direction', 'tasks', 'wireframes', 'visual-system', 'prototype', 'build']);
  const researcher = fs.readFileSync(path.join(PLUGIN, 'agents', 'usability-auditor.md'), 'utf8');
  assert.match(researcher, /notes\//, 'the UX Researcher reads what the user said');
  assert.match(researcher, /usability-test\.md/, 'and checks the test script');
  assert.match(researcher, /results/i, 'and the results of tests with real users');
  assert.doesNotMatch(fs.readFileSync(path.join(PLUGIN, 'agents', 'design-auditor.md'), 'utf8'), /usability-test\.md/, 'the test script has one checker');
  // The version in the manifest is the one the README describes.
  const version = JSON.parse(fs.readFileSync(path.join(PLUGIN, '.claude-plugin', 'plugin.json'), 'utf8')).version;
  assert.match(fs.readFileSync(path.join(PLUGIN, 'README.md'), 'utf8'), new RegExp(`\\b${version.replace(/\./g, '\\.')}\\b`));
  // The guides name every phase by the title the user sees.
  for (const doc of ['README.md', 'skills/build/SKILL.md', 'skills/workshop-rules/SKILL.md']) {
    const text = fs.readFileSync(path.join(PLUGIN, doc), 'utf8');
    for (const s of STAGES) assert.ok(text.includes(s.title), `${doc} never names the phase "${s.title}"`);
  }
});

// Two slices: the first half of what the spec holds, then the rest.
const twoSlices = (ids) => {
  const half = Math.ceil(ids.length / 2);
  return { slices: [
    { id: 'SL-01', name: 'open a case', covers: ids.slice(0, half), depends_on: [], done_when: 'a case can be opened' },
    { id: 'SL-02', name: 'close a case', covers: ids.slice(half), depends_on: ['SL-01'], done_when: 'a case can be closed' },
  ] };
};
const code = (ws, ids, messages = false) => {
  const all = [...ids, ...(messages ? ALL_COVERS.map((_, i) => msgId(i)) : [])].map((id) => `// ${id}`).join('\n') + '\n';
  ws.project('app/main.js', all);
  ws.project('tests/main.test.js', all);
  // The place the wireframes mark, built from the components of the design system.
  for (const [rel, content] of Object.entries(F.productFiles())) if (!fs.existsSync(path.join(ws.dir, rel))) ws.project(rel, content);
  ws.must('generate', 'demo');
};

test('the build runs in sprints: one slice at a time, checked before the next, and audited whole at the end', () => {
  const ws = workspace();
  const ids = toBuild(ws, 'demo', twoSlices);
  const half = Math.ceil(ids.length / 2);
  const prove = mustProve(ws, 'demo');
  const proveOf = (covers) => prove.filter((id) => covers.includes(id));

  let next = nextOf(ws, 'demo');
  assert.equal(next.action, 'sprint-build');
  assert.deepEqual({ id: next.sprint.id, n: next.sprint.n, total: next.sprint.total, round: next.sprint.round }, { id: 'SL-01', n: 1, total: 2, round: 1 });
  assert.match(next.instruction, /Software Engineer \(agent "builder"\) for this slice only/);
  assert.match(ws.must('next', 'demo'), /Phase 8 of 9: Development and Testing[\s\S]*Sprint: 1 of 2, slice SL-01 "open a case", round 1/);

  // Nothing is handed in without code, nor without the engineer's note for the user.
  assert.match(ws.run('sprint', 'demo', 'submit').out, /hold no files yet/);
  code(ws, ids.slice(0, half));
  assert.match(ws.run('sprint', 'demo', 'submit').out, /cannot be handed in without the Software Engineer's sprint report, reports\/build\/sprints\/SL-01\/builder-r1\.md/);
  assert.match(ws.run('sprint', 'demo', 'check', '--agent', 'tester', '--report', 'x.md').out, /is not handed in yet/);
  sprintHandIn(ws, 'demo');
  assert.match(ws.run('sprint', 'demo', 'submit').out, /already handed in and waits for its checks: QA Engineer \(agent "tester"\), Senior Software Engineer \(agent "code-reviewer"\)/);
  next = nextOf(ws, 'demo');
  assert.equal(next.action, 'sprint-check');
  assert.deepEqual(next.waiting, SPRINT_CHECKERS);

  // Only the two checkers check a sprint, each from its own report on this slice.
  ws.write('demo/reports/build/sprints/SL-01/design-lead-r1.md', SPRINT_REPORT('SL-01', 'design-lead'));
  assert.match(ws.run('sprint', 'demo', 'check', '--agent', 'design-lead', '--report', 'reports/build/sprints/SL-01/design-lead-r1.md').out, /does not check a sprint/);
  ws.write('demo/reports/build/sprints/SL-01/tester-r1.md', SPRINT_REPORT('SL-02', 'tester'));
  assert.match(ws.run('sprint', 'demo', 'check', '--agent', 'tester', '--report', 'reports/build/sprints/SL-01/tester-r1.md').out, /does not name the slice in its first heading/);
  ws.write('demo/reports/build/tester-r1.md', SPRINT_REPORT('SL-01', 'tester'));
  assert.match(ws.run('sprint', 'demo', 'check', '--agent', 'tester', '--report', 'reports/build/tester-r1.md').out, /must be a real report saved under reports\/build\/sprints\/SL-01\//);
  assert.match(ws.run('audit', 'demo', 'build', '--agent', 'tester', '--report', 'reports/build/tester-r1.md').out, /REFUSED/, 'the audit of the whole product waits for the last sprint');

  // The QA Engineer proves what this slice covers, and no more is asked of it yet.
  assert.match(sprintCheck(ws, 'demo', 'tester').out, /The QA Engineer's pass cannot be recorded[^]*No test that ran and passed proves/);
  writeProof(ws, 'demo', proveOf(ids.slice(0, half)));
  assert.match(sprintCheck(ws, 'demo', 'tester').out, /Recorded: tester says pass\. The orchestrator ran its tests in a clean copy: they pass, and each id of the slice is proven by a test named with it \(reports\/build\/sprints\/SL-01\/run-r1\.json\)\. The orchestrator broke \d+ rule\(s\) on purpose, one at a time, and each time a test named with that rule failed\. Still to report: Senior Software Engineer/);
  assert.match(sprintCheck(ws, 'demo', 'tester').out, /already reported on this round of the sprint/);

  // Code changed after the hand-in is not what was checked.
  const main = fs.readFileSync(path.join(ws.dir, 'app/main.js'), 'utf8');
  ws.project('app/main.js', `${main}// slipped in\n`);
  assert.match(sprintCheck(ws, 'demo', 'code-reviewer').out, /The code changed after Sprint 1 of 2/);
  ws.project('app/main.js', main);

  // A failed check is fixed before any other slice is touched, and both check the fix.
  assert.match(sprintCheck(ws, 'demo', 'code-reviewer', 'fail').out, /failed its check\. The Software Engineer \(agent "builder"\) fixes the findings in reports\/build\/sprints\/SL-01\/code-reviewer-r1\.md before any other slice is touched/);
  next = nextOf(ws, 'demo');
  assert.deepEqual([next.action, next.sprint.id, next.sprint.round], ['sprint-build', 'SL-01', 2]);
  assert.match(next.instruction, /code-reviewer-r1\.md/);
  assert.match(ws.run('submit', 'demo', 'build').out, /Sprint 1 of 2 .* has not passed \(0 of 2 done\)/);
  ws.write('demo/reports/build/sprints/SL-01/builder-r2.md', BUILDER_REPORT('SL-01', 2));
  assert.match(ws.run('sprint', 'demo', 'submit').out, /Nothing in the code or the tests changed since Sprint 1 of 2/);
  ws.project('app/main.js', `${main}// the fix\n`);
  sprintHandIn(ws, 'demo');
  assert.deepEqual(nextOf(ws, 'demo').waiting, SPRINT_CHECKERS, 'the pass of the first round is not carried');
  assert.ok(sprintCheck(ws, 'demo', 'tester').ok);
  assert.equal(ws.read('demo/reports/build/sprints/SL-01/run-r2.json').ok, true, 'the tests are run again for the fix');
  const passed = sprintCheck(ws, 'demo', 'code-reviewer').out;

  // The user gets a note that asks for nothing, and the next sprint starts by itself.
  assert.match(passed, /Sprint 1 of 2 \(slice SL-01 "open a case"\) passed: 1 of 2 sprints done\./);
  assert.match(passed, /Tell the user now, in a short note that asks for nothing[\s\S]*builder-r2\.md[\s\S]*workshop\/demo\/review\/build\/index\.html[\s\S]*Do not wait for a reply: the next sprint starts by itself\. Next: Sprint 2 of 2/);
  let html = page(ws, 'build');
  assert.match(html, /1 of 2 sprints done/);
  assert.match(html, /You can now open a case and see it move to its next state/, 'what works now is on the page, from the engineer\'s note');
  assert.match(html, /Sent back in round 1: code-reviewer/);
  assert.match(html, /not proven yet/, 'what the second slice must prove is shown as open');
  assert.match(ws.must('status', 'demo'), /8\. Development and Testing \(build\) .*1 of 2 sprints passed/);
  assert.match(ws.must('sprint', 'demo'), /x  1\. SL-01 open a case: passed, round 2[\s\S]*>  2\. SL-02 close a case: not started/);

  // The second slice: what it covers must be in the code, and the proof is cumulative.
  next = nextOf(ws, 'demo');
  assert.deepEqual([next.action, next.sprint.id, next.sprint.round], ['sprint-build', 'SL-02', 1]);
  ws.project('app/more.js', '// the second slice, without its ids yet\n');
  ws.write('demo/reports/build/sprints/SL-02/builder-r1.md', BUILDER_REPORT('SL-02', 1));
  assert.match(ws.run('sprint', 'demo', 'submit').out, /REFUSED[^]*No entry says how to break T-01/, 'a rule nobody can break yet is not in the code');
  const firstTests = fs.readFileSync(path.join(ws.dir, 'tests/main.test.js'), 'utf8');
  code(ws, ids);
  ws.project('tests/main.test.js', firstTests);
  sprintHandIn(ws, 'demo');
  // Its ids are in the code and in breaks.json, and in no test: that is no proof.
  assert.match(sprintCheck(ws, 'demo', 'tester').out, /cannot pass while what its slice covers is not traceable in code and tests/);
  assert.match(sprintCheck(ws, 'demo', 'code-reviewer', 'fail').out, /checks a sprint after the QA Engineer/);
  ws.write('demo/reports/build/sprints/SL-02/tester-r1.md', SPRINT_REPORT('SL-02', 'tester', 1, 'fail'));
  assert.match(ws.must('sprint', 'demo', 'check', '--agent', 'tester', '--report', 'reports/build/sprints/SL-02/tester-r1.md'), /Recorded: tester says fail/);
  assert.match(sprintCheck(ws, 'demo', 'code-reviewer', 'fail').out, /failed its check/);
  code(ws, ids, true);
  sprintHandIn(ws, 'demo');
  writeProof(ws, 'demo', prove);
  assert.ok(sprintCheck(ws, 'demo', 'tester').ok);
  assert.match(sprintCheck(ws, 'demo', 'code-reviewer').out, /2 of 2 sprints done[\s\S]*every sprint has passed\. Next: submit demo build, and every auditor of the phase checks the whole product once/);

  // After the last sprint: the whole product, every auditor, once. Then the user.
  next = nextOf(ws, 'demo');
  assert.equal(next.action, 'work');
  assert.match(next.instruction, /Every sprint has passed \(2 of 2\)\. Run: submit demo build/);
  assert.match(ws.run('sprint', 'demo', 'submit').out, /Every sprint has passed/);
  ws.project('app/DEPLOY.md', 'Deployment guide. '.repeat(30));
  ws.must('submit', 'demo', 'build');
  next = nextOf(ws, 'demo');
  // The Senior Software Engineer reads the QA Engineer's tests, so it is dispatched after that verdict.
  assert.deepEqual(next.waiting, ['tester', 'usability-auditor', 'design-auditor', 'domain-guardian']);
  assert.deepEqual(next.later, ['code-reviewer']);
  writeProof(ws, 'demo', prove);
  ws.must('prove', 'demo');
  for (const a of next.waiting) record(ws, 'demo', 'build', a);
  next = nextOf(ws, 'demo');
  assert.deepEqual([next.action, next.waiting], ['audit', ['code-reviewer']]);
  record(ws, 'demo', 'build', 'code-reviewer');
  next = nextOf(ws, 'demo');
  assert.equal(next.action, 'confirm');
  assert.equal(next.review_page, 'workshop/demo/review/build/index.html');
  html = page(ws, 'build');
  assert.match(html, /2 of 2 sprints done/);
  assert.match(html, /Every auditor has passed this phase\. It waits for your confirmation\./);
  assert.doesNotMatch(html, /not proven yet/);
  assert.match(html, /From this phase on, edge cases are tested for real/);
  ws.say('I tried it. Yes, confirmed.');
  ws.must('confirm', 'demo', 'build', '--by', 'Tester', '--words', 'Yes, confirmed.');

  // A build that is only reworked keeps its sprints; a new run after an upstream change runs them again.
  ws.must('reopen', 'demo', 'build', '--reason', 'a defect found in the pilot');
  assert.equal(ws.read('demo/state.json').stages.build.sprints['SL-01'].status, 'passed');
  ws.must('reopen', 'demo', 'architecture', '--reason', 'the plan changes', '--full');
  ws.must('submit', 'demo', 'architecture');
  passAndConfirm(ws, 'demo', 'architecture');
  ws.must('begin', 'demo', 'build');
  assert.deepEqual(ws.read('demo/state.json').stages.build.sprints, {});
  assert.equal(nextOf(ws, 'demo').sprint.id, 'SL-01');
});

test('a sprint that finds a fault in an earlier phase sends the work back there', () => {
  const ws = workspace();
  const ids = toBuild(ws, 'demo', twoSlices);
  code(ws, ids);
  sprintHandIn(ws, 'demo');
  ws.write('demo/reports/build/sprints/SL-01/code-reviewer-r1.md', `# Build sprint SL-01 audit by code-reviewer, round 1\n\nVerdict: upstream (target: architecture)\nFindings: 1 blocking, 0 major, 0 minor\n\n## Checked\n${FILLER}\n\n## Findings\n\n### F-1 (blocking) The data model cannot hold what the slice needs\n${FILLER}\n\n## The QA Engineer's tests\n\nEach test was read against the rule it names. The orchestrator's own run of them passed.\n\n${NOTHING_ELSE}`);
  writeProof(ws, 'demo', mustProve(ws, 'demo'));
  assert.ok(sprintCheck(ws, 'demo', 'tester').ok);
  assert.match(ws.must('sprint', 'demo', 'check', '--agent', 'code-reviewer', '--report', 'reports/build/sprints/SL-01/code-reviewer-r1.md'), /Upstream change needed\. Stage "architecture" is reopened/);
  const next = nextOf(ws, 'demo');
  assert.equal(next.stage, 'architecture');
  assert.match(ws.run('sprint', 'demo', 'submit').out, /REFUSED/);
});

test('every phase gets a review page made from its files, and nobody edits it', () => {
  const ws = workspace();
  ws.must('init', 'demo', '--name', 'Demo');
  confirmSpec(ws, 'demo');
  const spec = ws.read('demo/spec.json');

  // Phase 1: the process can be walked step by step, and where each statement comes from is on the page.
  let html = page(ws, 'spec');
  assert.match(html, /<title>Demo: Discovery and Requirements<\/title>/);
  assert.match(html, /Confirmed by Tester on \d{4}-\d\d-\d\d: “Yes, confirmed\.”/, 'the page is written again at the confirmation');
  for (const label of ['The goal', 'Walk the process', 'Roles', 'Record lifecycle', 'Rules', 'Exceptions', 'Where it all comes from', 'How it was checked']) assert.ok(html.includes(`data-label="${label}"`), `no tab "${label}"`);
  const step = spec.workflows[0].steps[0];
  assert.ok(html.includes(`data-title="${step.id} ${step.name}"`), 'every step is a card');
  assert.ok(html.includes(spec.exceptions[0].name) && html.includes(spec.rules[0].statement.slice(0, 40).replace(/&/g, '&amp;')));
  assert.match(html, /<svg [^>]*aria-label="Lifecycle of /, 'the lifecycle is drawn');
  assert.match(html, /In this phase the edge cases were checked on paper[\s\S]*From phase 8 on, each one is proven by a test that runs\./);
  for (const a of STAGES[0].auditors) assert.ok(html.includes(`data-title="${roleTitle(a)}"`), `no card for the ${roleTitle(a)}`);
  assert.match(html, /Every criterion of the checklist was checked against the files with evidence\./, 'what each auditor checked comes from its report');
  assert.match(html, /Copy my comments/);

  // Nobody writes these pages by hand.
  const file = path.join(ws.root, 'demo/review/spec/index.html');
  const out = ws.guard('edit', { tool_input: { file_path: file } });
  assert.ok(denied(out));
  assert.match(out, /written by the orchestrator from the files of each phase/);

  // Phase 3: the tasks can be flipped through by role, each with its edge cases;
  // and what an auditor sent back, and that it was fixed, is on the page.
  confirmDirection(ws, 'demo', 1);
  const human = spec.actors.find((a) => a.kind === 'human');
  const ex = spec.exceptions[0];
  ws.must('begin', 'demo', 'tasks');
  ws.write('demo/design/tasks.md', `# Tasks\n\nWhat each role gets done.\n\n## TK-01 Open a case (${human.id})\n\n1. Fill in the form.\n2. Send it.\n\nWhen ${ex.id} happens, the form says why.\n\n## TK-02 Close a case\n\n- Check the record.\n`);
  ws.write('demo/design/information-architecture.md', '# App map\n\n## Sections\n\n| Section | Holds |\n| --- | --- |\n| Cases | every case |\n');
  ws.must('submit', 'demo', 'tasks');
  assert.deepEqual(nextOf(ws, 'demo').waiting, ['design-auditor', 'usability-auditor', 'domain-guardian']);
  record(ws, 'demo', 'tasks', 'design-auditor');
  record(ws, 'demo', 'tasks', 'domain-guardian');
  record(ws, 'demo', 'tasks', 'usability-auditor', 'fail');
  assert.ok(!fs.existsSync(path.join(ws.root, 'demo/review/tasks/index.html')), 'no page while the audits have not passed');
  ws.must('begin', 'demo', 'tasks');
  ws.write('demo/design/tasks.md', fs.readFileSync(path.join(ws.root, 'demo/design/tasks.md'), 'utf8') + '\n## TK-03 Find a case\n\n- Search by name.\n');
  ws.must('submit', 'demo', 'tasks');
  for (const agent of nextOf(ws, 'demo').waiting) {
    ws.write(`demo/reports/tasks/${agent}-r2.md`, REPORT('tasks', agent).replace('round 1', 'round 2'));
    ws.must('audit', 'demo', 'tasks', '--agent', agent, '--report', `reports/tasks/${agent}-r2.md`);
  }
  let next = nextOf(ws, 'demo');
  assert.equal(next.action, 'confirm');
  assert.equal(next.review_page, 'workshop/demo/review/tasks/index.html');
  assert.match(next.message, /Open this page to look at it, try it and comment on it: workshop\/demo\/review\/tasks\/index\.html/);
  html = page(ws, 'tasks');
  // The cards are the tasks of design/tasks.json: the text beside it is written from them.
  for (const t of ws.read('demo/design/tasks.json').tasks.map((k) => `${k.id} ${k.name}`)) assert.ok(html.includes(`data-title="${t}`), `no card for ${t}`);
  assert.ok(html.includes(`data-tags="${human.name}"`), 'a task is tagged with the role that does it');
  assert.ok(html.includes('Edge cases in this task') && html.includes(ex.name), 'the exceptions a task names are spelled out');
  assert.match(html, /This task names no exception of the process\./);
  assert.match(html, /Round 1: sent back[\s\S]*F-1 \(blocking\) The refusal has no way out[\s\S]*Reworked, and passed by the same auditor in round 2\./);
  assert.match(html, /Every auditor has passed this phase\. It waits for your confirmation\./);
  ws.say('Yes, confirmed.');
  ws.must('confirm', 'demo', 'tasks', '--by', 'Tester', '--words', 'Yes, confirmed.');

  // Phase 4: the wireframes are inside the page, clickable, with their styles.
  ws.must('begin', 'demo', 'wireframes');
  ws.write('demo/design/wireframes/wire.css', '.box { border: 1px solid #999; }');
  ws.write('demo/design/wireframes/index.html', '<!doctype html><title>All screens</title><link rel="stylesheet" href="wire.css"><a href="cases/new.html">New case</a>');
  ws.write('demo/design/wireframes/cases/new.html', '<!doctype html><title>New case</title><link rel="stylesheet" href="../wire.css"><body data-task="TK-01"><main data-place="PL-01"><a href="../index.html">Back</a></main><script>var s = "</script" + ">";</script></body>');
  writeTexts(ws, 'demo');
  ws.must('submit', 'demo', 'wireframes');
  passAndConfirm(ws, 'demo', 'wireframes');
  html = page(ws, 'wireframes');
  const screens = JSON.parse(html.match(/<div class="screens"[^>]*><script type="application\/json">([\s\S]*?)<\/script>/)[1]);
  assert.deepEqual(screens.names.map((n) => [n.name, n.title, n.task]), [['index.html', 'All screens', ''], ['cases/new.html', 'New case', 'TK-01']]);
  assert.match(screens.files['cases/new.html'], /<style>[\s\S]*\.box \{ border: 1px solid #999; \}/, 'a screen carries its stylesheet');
  assert.match(screens.files['index.html'], /pfNav/, 'links between screens work inside the page');
  assert.ok(html.includes('Wording of MSG-01.'), 'the wording of every message is listed');

  // The page of any phase can be written again, and all of them are listed.
  assert.match(ws.must('review', 'demo', 'spec'), /Wrote workshop\/demo\/review\/spec\/index\.html/);
  const index = fs.readFileSync(path.join(ws.root, 'demo/review/index.html'), 'utf8');
  assert.match(index, /<a href="wireframes\/index\.html">Wireframing<\/a>/);
  assert.match(index, /Rollout and Adoption <span class="pill ">not started/);

  // A file the page cannot make sense of never stops the phase.
  confirmVisual(ws, 'demo', 2);
  ws.must('begin', 'demo', 'prototype');
  ws.write('demo/design/prototype/index.html', '<!doctype html><title>prototype</title>');
  ws.write('demo/design/usability-test.md', '# Test\n\n## Tasks to give\n\n- [ ] Open a case\n- [x] Close it\n');
  ws.must('generate', 'demo');
  ws.must('submit', 'demo', 'prototype');
  fs.mkdirSync(path.join(ws.root, 'demo/review/prototype/index.html'), { recursive: true });
  const confirmed = passAndConfirm(ws, 'demo', 'prototype');
  assert.match(confirmed, /The review page of "prototype" could not be written/);
  assert.equal(ws.read('demo/state.json').stages.prototype.status, 'confirmed');
});

// A repository with a remote whose default branch is main, as a cloud thread
// has it: cloned one folder below where the session starts, on its own branch.
function product() {
  const above = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-product-'));
  const remote = path.join(above, 'remote.git');
  spawnSync('git', ['init', '-q', '--bare', '-b', 'main', remote]);
  const seed = path.join(above, 'seed');
  const g = (cwd, ...args) => spawnSync('git', args, { cwd, encoding: 'utf8' });
  const identity = (cwd) => { g(cwd, 'config', 'user.name', 'Tester'); g(cwd, 'config', 'user.email', 'tester@example.invalid'); g(cwd, 'config', 'commit.gpgsign', 'false'); };
  fs.mkdirSync(seed);
  g(seed, 'init', '-q', '-b', 'main');
  identity(seed);
  fs.writeFileSync(path.join(seed, 'README.md'), '# The product\n');
  g(seed, 'add', '.');
  g(seed, 'commit', '-q', '-m', 'Start');
  g(seed, 'push', '-q', remote, 'main');
  // A session: its own clone, on a branch of its own.
  const session = (name) => {
    const home = fs.mkdtempSync(path.join(above, `${name}-`));
    const dir = path.join(home, 'product');
    g(home, 'clone', '-q', remote, dir);
    identity(dir);
    g(dir, 'checkout', '-q', '-b', `claude/${name}`);
    const env = { ...process.env, ATELIER_HOME: fs.mkdtempSync(path.join(os.tmpdir(), 'pf-home-')) };
    const run = (...args) => { const r = spawnSync(process.execPath, [WORKSHOP, ...args], { cwd: home, encoding: 'utf8', env }); return { ok: r.status === 0, out: r.stdout + r.stderr }; };
    const must = (...args) => { const r = run(...args); assert.ok(r.ok, `workshop ${args.join(' ')} failed:\n${r.out}`); return r.out; };
    const say = (prompt) => spawnSync(process.execPath, [GUARD, 'prompt'], { cwd: home, input: JSON.stringify({ cwd: home, prompt }), encoding: 'utf8', env });
    const root = path.join(dir, 'workshop');
    const write = (rel, content) => { const f = path.join(root, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, typeof content === 'string' ? content : JSON.stringify(content, null, 2)); };
    const read = (rel) => JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8'));
    const guard = (mode, input) => spawnSync(process.execPath, [GUARD, mode], { cwd: home, input: JSON.stringify({ cwd: home, ...input }), encoding: 'utf8', env }).stdout;
    return { home, dir, root, env, run, must, say, write, read, guard, git: (...args) => g(dir, ...args) };
  };
  const on = (branch) => spawnSync('git', ['log', '--format=%s', branch], { cwd: remote, encoding: 'utf8' }).stdout.trim().split('\n').filter(Boolean);
  const pushed = async (branch, title) => { for (let i = 0; i < 100 && !on(branch).includes(title); i++) await new Promise((r) => setTimeout(r, 100)); return on(branch); };
  return { above, remote, session, on, pushed };
}

test('one branch per product: every session saves there, unconfirmed work included, and a new session goes on from it', async () => {
  const { remote, session, on, pushed } = product();
  const a = session('thread-a');
  a.must('init', 'demo', '--name', 'Demo');
  assert.equal(a.read('workspace.json').branch, 'main', 'the product\'s branch is the repository\'s default branch, not the session\'s own');
  assert.ok(denied(a.guard('edit', { tool_input: { file_path: path.join(a.root, 'workspace.json') } })));

  // What the user writes is on the server at once, before any agent has run.
  a.say('The clinic loses a referral a week. That is what it must fix.');
  const first = await pushed('main', 'The user wrote (message 1)');
  assert.ok(first.includes('The user wrote (message 1)'), first.join('\n'));
  assert.ok(first.includes('Demo: solution created (not confirmed)'));

  // Work in progress is saved after every step, on the product's branch, and says it is not confirmed.
  a.write('demo/notes/01.md', 'The clinic loses a referral a week.\n');
  const begun = a.must('begin', 'demo', 'spec');
  assert.match(begun, /Committed to git as [0-9a-f]+: "Demo: phase 1 spec started, round 1 \(not confirmed\)"\. Pushed to origin, branch main\./);
  assert.equal(on('main')[0], 'Demo: phase 1 spec started, round 1 (not confirmed)');
  assert.equal(spawnSync('git', ['branch', '--list', 'claude/*'], { cwd: remote, encoding: 'utf8' }).stdout.trim(), '', 'no branch per session');

  // A new session, on another machine and another branch of its own, finds it all.
  const b = session('thread-b');
  const synced = b.must('sync');
  assert.match(synced, /up to date with origin, branch main/);
  assert.match(synced, /This copy has branch "claude\/thread-b" checked out\. The workshop saves to "main" all the same/);
  assert.match(synced, /demo: Phase 1 of 9, Discovery and Requirements, in progress \(work the user has not confirmed yet; it carries on from here\)\. Run: next demo/);
  assert.ok(fs.existsSync(path.join(b.root, 'demo/notes/01.md')));
  assert.match(fs.readFileSync(path.join(b.root, 'user-words', fs.readdirSync(path.join(b.root, 'user-words'))[0]), 'utf8'), /The clinic loses a referral a week\. That is what it must fix\./);
  b.write('demo/notes/02.md', 'Said in the second session.\n');
  assert.match(b.must('save', 'demo', '--note', 'notes of the second session'), /"Demo: notes of the second session \(not confirmed\)"\. Pushed to origin, branch main\./);

  // The first session is now behind: its save does not overwrite, and it is told to sync.
  a.write('demo/notes/03.md', 'Said in the first session, meanwhile.\n');
  const behind = a.must('save', 'demo');
  assert.match(behind, /NOT PUSHED to origin, branch main: .*Pushed to branch claude\/thread-a instead[\s\S]*Another session saved newer work to main\. Run "sync"/);
  assert.ok(on('claude/thread-a').length > 0, 'the work is on the server either way');
  const clash = a.run('sync');
  assert.ok(!clash.ok);
  assert.match(clash.out, /each hold work the other lacks: two sessions worked on the product at once\. The workshop does not merge them by itself\. Tell the user\./);

  // Behind without work of its own, a session just takes what is new.
  const c = session('thread-c');
  b.write('demo/notes/04.md', 'More.\n');
  b.must('save', 'demo');
  c.git('reset', '-q', '--hard', 'HEAD~1');
  assert.match(c.must('sync'), /Brought in \d+ newer save\(s\) from origin, branch main/);
  assert.ok(fs.existsSync(path.join(c.root, 'demo/notes/04.md')));

  // The user can name another branch, and every later save goes there.
  assert.match(c.must('branch', 'product'), /Every session of this workspace now saves to branch "product"/);
  c.write('demo/notes/05.md', 'On the product branch.\n');
  assert.match(c.must('save', 'demo'), /Pushed to origin, branch product\./);
  assert.match(c.must('branch'), /saves to branch "product" \(this copy has "claude\/thread-c" checked out\)/);
});

test('on a new machine the progress record is compared with the one last saved on the server', () => {
  const { remote, session, on } = product();
  const a = session('thread-a');
  a.must('init', 'demo', '--name', 'Demo');
  a.write('demo/notes/01.md', 'The clinic loses a referral a week.\n');
  a.must('begin', 'demo', 'spec');
  const file = (s) => path.join(s.root, 'demo/state.json');
  const forge = (s) => { const st = JSON.parse(fs.readFileSync(file(s), 'utf8')); st.stages.spec.status = 'ready'; fs.writeFileSync(file(s), JSON.stringify(st, null, 2)); };

  // The saved one is taken without a word, and nothing is written for it.
  const b = session('thread-b');
  const spec = { tool_input: { file_path: path.join(b.root, 'demo/spec.json') } };
  assert.match(b.guard('edit', spec), /has not been compared with the last saved one yet[^"]*sync/, 'nothing is written before the record is checked');
  assert.doesNotMatch(b.must('next', 'demo'), /progress record/);
  // Nothing but the task the orchestrator wrote for the maker, which is saved with the next step.
  assert.equal(b.git('status', '--porcelain').stdout.trim(), '?? workshop/demo/reports/');
  assert.deepEqual(fs.readdirSync(path.join(b.root, 'demo/reports/spec')), ['task-spec-writer-r1.md']);
  assert.ok(!denied(b.guard('edit', spec)));
  // Changed on this machine, before it ever wrote one of its own: also after it was compared once.
  const good = fs.readFileSync(file(b), 'utf8');
  forge(b);
  assert.match(b.run('next', 'demo').out, /REFUSED: The progress record of demo on this machine is not the one last saved \(origin, branch main\)[^]*restore demo state/);
  assert.ok(denied(b.guard('edit', spec)));
  assert.match(b.run('status').out, /is not the one last saved/);
  // Committed there too, it is still not the saved one.
  b.git('commit', '-qam', 'forged');
  assert.match(b.run('begin', 'demo', 'spec').out, /REFUSED: The progress record of demo/);
  assert.match(b.must('restore', 'demo', 'state'), /is the last saved one again/);
  assert.equal(fs.readFileSync(file(b), 'utf8'), good);
  b.must('next', 'demo');

  // An earlier save is not a forgery: the copy is behind, and sync settles it.
  a.write('demo/notes/02.md', 'More.\n');
  a.must('begin', 'demo', 'spec');
  const d = session('thread-d');
  d.git('reset', '-q', '--hard', 'HEAD~1');
  assert.match(d.run('next', 'demo').out, /is an earlier one than the last saved[^]*Run: sync/);
  d.must('sync');
  d.must('next', 'demo');
  // The record alone put back is one.
  const e = session('thread-e');
  fs.writeFileSync(file(e), good);
  assert.match(e.run('next', 'demo').out, /the record alone was put back to an earlier state/);

  // The server cannot be reached: said, and compared with what was fetched last.
  const f = session('thread-f');
  fs.renameSync(remote, `${remote}.away`);
  assert.match(f.must('next', 'demo'), /is the saved one\. origin could not be reached/);
  fs.renameSync(`${remote}.away`, remote);

  // The user can say that the one here is right.
  const c = session('thread-c');
  forge(c);
  // What they wrote before the change was shown is not about it.
  c.say('Yes, that record is right.');
  let r = c.run('accept-state', 'demo', '--by', 'Tester', '--words', 'Yes, that record is right.');
  assert.ok(!r.ok);
  assert.match(r.out, /Against the last save[^]*differs in this:\n- [^\n]*Discovery and Requirements[^\n]*\n[^]*REFUSED: This change is reported only now/);
  assert.ok(!c.run('next', 'demo').ok);
  r = c.run('accept-state', 'demo', '--by', 'Tester', '--words', 'Yes, that record is right.');
  assert.match(r.out, /REFUSED/, 'still the words from before');
  c.say('I have read the differences. Take the record as it stands here.');
  assert.match(c.run('accept-state', 'demo', '--by', 'Tester', '--words', 'take the record').out, /a piece cut out of what the user wrote/);
  c.must('accept-state', 'demo', '--by', 'Tester', '--words', 'Take the record as it stands here.');
  c.must('status', 'demo');
  assert.ok(on('main').length > 2);
});

test('a session that may only push its own branch still gets the work onto the server, and says so', () => {
  const { remote, session, on } = product();
  // The server accepts only the session's own branch, as a cloud thread may be set up.
  fs.writeFileSync(path.join(remote, 'hooks', 'pre-receive'), '#!/bin/sh\nwhile read old new ref; do case "$ref" in refs/heads/claude/*) ;; *) echo "refusing $ref: this session may only push its own branch" >&2; exit 1 ;; esac; done\n', { mode: 0o755 });
  const a = session('thread-a');
  const out = a.must('init', 'demo', '--name', 'Demo');
  assert.match(out, /NOT PUSHED to origin, branch main: .*Pushed to branch claude\/thread-a instead, so the work is on the server, but a new session will not find it on main until that branch has it\. Tell the user\./);
  assert.equal(on('claude/thread-a')[0], 'Demo: solution created (not confirmed)');
  assert.deepEqual(on('main'), ['Start']);
});

test('the names the user sees are the professional ones, everywhere the workshop speaks', () => {
  const ws = workspace();
  ws.must('init', 'demo', '--name', 'Demo');
  const next = nextOf(ws, 'demo');
  assert.deepEqual([next.phase, next.title], [1, 'Discovery and Requirements']);
  assert.equal(next.maker_title, 'Business Analyst');
  assert.equal(next.stage, 'spec', 'the stage ids that files and commands use did not change');
  const status = ws.must('status', 'demo');
  STAGES.forEach((s, i) => assert.ok(status.includes(`${i + 1}. ${s.title} (${s.id})`), `status does not name phase ${i + 1}`));
  assert.match(ws.must('help'), /sprint <slug> submit/);
});
