// Fixed questions, the product's own answers, enforced. Each phase is held to
// the list its maker wrote for this product, every report says what else the
// product needs, the architecture names the product's own risks, and a rule
// kept in a data file counts where the plan says so.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  workspace, confirmSpec, confirmDirection, passAndConfirm, toBuild, writeBuild, writeProof, mustProve,
  sprintHandIn, sprintCheck, nextOf, usualList, MAKER_REPORT, NOTHING_ELSE, REPORT, RISK, FILLER, ALL_COVERS, msgId,
  confirmTasks, confirmWireframes, writeLook, LOOK,
} from './helpers.mjs';

const LIST = 'demo/lists/tasks.json';
const need = (answers, file, text = 'Every task of the two actors, step by step, with what happens when a step fails.') => ({ need: text, answers, in: [file] });

function toTasks(ws) {
  ws.must('init', 'demo', '--name', 'Demo');
  confirmSpec(ws, 'demo');
  confirmDirection(ws, 'demo', 1);
  ws.must('begin', 'demo', 'tasks');
  // The tasks name every step a person does and every exception, as the hand-in asks.
  const spec = ws.read('demo/spec.json');
  const human = new Set(spec.actors.filter((x) => x.kind === 'human').map((x) => x.id));
  const named = [...spec.workflows.flatMap((w) => w.steps).filter((x) => human.has(x.actor)).map((x) => x.id), ...spec.exceptions.map((x) => x.id)];
  ws.write('demo/design/tasks.md', `# Tasks\n\n## TK-01 Ask for leave and decide on it\n\nSteps and exceptions: ${named.join(', ')}.\n`);
  ws.bare = true;
  ws.write('demo/reports/tasks/solution-designer-r1.md', MAKER_REPORT('tasks', 'solution-designer'));
}

test('a phase is handed in with the list of what this product needs from it, and is held to that list', () => {
  const ws = workspace();
  toTasks(ws);
  // No list at all.
  assert.match(ws.run('submit', 'demo', 'tasks').out, /lists\/tasks\.json/);
  // A question of the phase that the list neither answers nor leaves out.
  ws.write(LIST, { phase: 'tasks', needs: [need('tasks', 'design/tasks.md')] });
  assert.match(ws.run('submit', 'demo', 'tasks').out, /"places"/);
  // Left out without a reason, and a question a script reads cannot be left out at all.
  ws.write(LIST, { phase: 'tasks', needs: [need('tasks', 'design/tasks.md')], leaves_out: [{ answers: 'places', why: 'No.' }] });
  assert.match(ws.run('submit', 'demo', 'tasks').out, /places/);
  ws.write(LIST, { phase: 'tasks', needs: [need('places', 'design/tasks.md', 'Where each task is done and how many actions it takes to get there.')], leaves_out: [{ answers: 'tasks', why: 'This product has one actor who does one thing, so there is nothing to break down.' }] });
  assert.match(ws.run('submit', 'demo', 'tasks').out, /"tasks" cannot be left out/);
  // A file the list names that is not there, and one that belongs to another phase.
  ws.write(LIST, { phase: 'tasks', needs: [need('tasks', 'design/tasks.md'), need('places', 'design/tasks/map.md', 'Where each task is done and how many actions it takes to get there.')] });
  assert.match(ws.run('submit', 'demo', 'tasks').out, /design\/tasks\/map\.md.*missing or empty/s);
  ws.write(LIST, { phase: 'tasks', needs: [need('tasks', 'design/tasks.md'), need('places', 'architecture/map.md', 'Where each task is done and how many actions it takes to get there.')] });
  assert.match(ws.run('submit', 'demo', 'tasks').out, /is not a file of this phase/);
  // The product's own file name, its own question, and a question left out with its reason: accepted.
  ws.write('demo/design/tasks/map.md', '# Where each task is done\n');
  ws.write('demo/design/tasks/handover.md', '# Handing a request over\n');
  ws.write(LIST, {
    phase: 'tasks',
    needs: [need('tasks', 'design/tasks.md'), need('places', 'design/tasks/map.md', 'Where each task is done and how many actions it takes to get there.'), need('handover', 'design/tasks/handover.md', 'What a manager needs in front of them when a colleague hands a request over.')],
    own_questions: [{ id: 'handover', question: 'What does a manager need in front of them when a request is handed over halfway?' }],
  });
  ws.must('submit', 'demo', 'tasks');
  // The user sees the list on the review page, with the question each need answers.
  passAndConfirm(ws, 'demo', 'tasks');
  const page = fs.readFileSync(path.join(ws.root, 'demo/review/tasks/index.html'), 'utf8');
  assert.match(page, /What this product needs here/);
  assert.match(page, /What does a manager need in front of them when a request is handed over halfway\?/);
  assert.match(page, /Where each task is done and how many actions/);
});

test('a question may be left out only with a reason, and the reason is shown to the user', () => {
  const ws = workspace();
  toTasks(ws);
  ws.write(LIST, { phase: 'tasks', needs: [need('tasks', 'design/tasks.md')], leaves_out: [{ answers: 'places', why: 'A-01 does one task from one place, as S-01 says, so there is no way between tasks to design.' }] });
  ws.must('submit', 'demo', 'tasks');
  passAndConfirm(ws, 'demo', 'tasks');
  const page = fs.readFileSync(path.join(ws.root, 'demo/review/tasks/index.html'), 'utf8');
  assert.match(page, /A-01 does one task from one place/);
});

test('every report says what else this product needs: a maker\'s, an auditor\'s, a sprint\'s', () => {
  const ws = workspace();
  toTasks(ws);
  ws.write(LIST, usualListFor(ws, 'tasks'));
  const report = 'demo/reports/tasks/solution-designer-r1.md';
  // No report, a report without the section, "Nothing" without a reason, a point without evidence.
  fs.rmSync(path.join(ws.root, report));
  assert.match(ws.run('submit', 'demo', 'tasks').out, /solution-designer-r1\.md/);
  const body = '# tasks, by solution-designer, round 1\n\n## For the user\n\nThe tasks are written down.\n';
  ws.write(report, body);
  assert.match(ws.run('submit', 'demo', 'tasks').out, /What else this product needs/);
  ws.write(report, `${body}\n## What else this product needs\n\nNothing.\n`);
  assert.match(ws.run('submit', 'demo', 'tasks').out, /What else this product needs/);
  ws.write(report, `${body}\n## What else this product needs\n\nIt should probably also be nice to use for everybody who comes to it.\n`);
  assert.match(ws.run('submit', 'demo', 'tasks').out, /What else this product needs/);
  // A point with its evidence is accepted, and shown to the user.
  ws.write(report, `${body}\n## What else this product needs\n\nA manager who is away has nobody to pass a request to: S-03 names one manager and no stand-in. The tasks do not have it; it is put to the user as a question.\n`);
  ws.must('submit', 'demo', 'tasks');
  // An auditor's report without the section is refused.
  const bare = REPORT('tasks', 'design-auditor').replace(NOTHING_ELSE, '');
  ws.write('demo/reports/tasks/design-auditor-r1.md', bare);
  assert.match(ws.run('audit', 'demo', 'tasks', '--agent', 'design-auditor', '--report', 'reports/tasks/design-auditor-r1.md').out, /What else this product needs/);
  passAndConfirm(ws, 'demo', 'tasks');
  const page = fs.readFileSync(path.join(ws.root, 'demo/review/tasks/index.html'), 'utf8');
  assert.match(page, /A manager who is away has nobody to pass a request to/);
});

function usualListFor(ws, stage) { return usualList(path.join(ws.root, 'demo'), stage); }

test('a sprint is handed in and checked only with what else the product needs', () => {
  const ws = workspace();
  const ids = toBuild(ws);
  writeBuild(ws, 'demo', ids);
  const { sprint } = nextOf(ws, 'demo');
  const rel = `demo/reports/build/sprints/${sprint.id}/builder-r${sprint.round}.md`;
  ws.write(rel, `# Build sprint ${sprint.id}, by builder, round ${sprint.round}\n\n## For the user\n\nYou can now open a case and see it move to its next state.\n\n## Done\n\n${FILLER}\n`);
  assert.match(ws.run('sprint', 'demo', 'submit').out, /What else this product needs/);
  sprintHandIn(ws, 'demo');
  writeProof(ws, 'demo', mustProve(ws, 'demo'));
  const check = `reports/build/sprints/${sprint.id}/tester-r${sprint.round}.md`;
  ws.write(`demo/${check}`, REPORT(`Build sprint ${sprint.id}`, 'tester').replace(NOTHING_ELSE, ''));
  assert.match(ws.run('sprint', 'demo', 'check', '--agent', 'tester', '--report', check).out, /What else this product needs/);
  assert.ok(sprintCheck(ws, 'demo', 'tester').ok);
});

test('the architecture names what could harm the user or their data in this product, and each risk is built and proven like a rule', () => {
  const ws = workspace();
  // A plan without risks is refused at the architecture.
  let refused = '';
  try { toBuild(ws, 'demo', { risks: undefined }); } catch (e) { refused = String(e.message); }
  assert.match(refused, /risks/);
  assert.match(refused, /could harm/);
  // A risk that no slice covers, and one that names no place where it is prevented.
  const plan = ws.read('demo/architecture/build-plan.json');
  ws.write('demo/architecture/build-plan.json', { ...plan, risks: [RISK, { id: 'RK-02', harm: 'A manager decides a request that is not theirs, and the employee is refused by the wrong person.', prevented_by: 'The decision checks the manager of the request before it is recorded.' }] });
  assert.match(ws.run('submit', 'demo', 'architecture').out, /RK-02/);
  ws.write('demo/architecture/build-plan.json', { ...plan, risks: [{ id: 'RK-01', harm: RISK.harm, prevented_by: '' }] });
  assert.match(ws.run('submit', 'demo', 'architecture').out, /prevented/);
  ws.write('demo/architecture/build-plan.json', { ...plan, risks: [RISK] });
  ws.must('submit', 'demo', 'architecture');
  passAndConfirm(ws, 'demo', 'architecture');
  // The user sees the risks at the architecture.
  const page = fs.readFileSync(path.join(ws.root, 'demo/review/architecture/index.html'), 'utf8');
  assert.match(page, /Risks/);
  assert.match(page, /Every decision is written to the database before the screen says it was taken/);
  // In the build, a risk that is in no code and no test stops the sprint.
  ws.must('begin', 'demo', 'build');
  const ids = plan.slices[0].covers;
  writeBuild(ws, 'demo', ids.filter((id) => id !== 'RK-01'));
  const trace = JSON.parse(ws.must('trace', 'demo', '--json'));
  assert.ok(trace.must_prove.includes('RK-01'));
  assert.deepEqual(trace.gaps.build.risks_not_in_code, ['RK-01']);
  assert.deepEqual(trace.gaps.build.risks_not_in_tests, ['RK-01']);
  assert.throws(() => sprintHandIn(ws, 'demo'), /No entry says how to break RK-01/);
  writeBuild(ws, 'demo', ids);
  sprintHandIn(ws, 'demo');
  writeProof(ws, 'demo', mustProve(ws, 'demo').filter((id) => id !== 'RK-01'));
  assert.match(sprintCheck(ws, 'demo', 'tester').out, /RK-01/);
});

test('a rule kept in a settings or data file counts as built when the plan names that file', () => {
  const ws = workspace();
  const ids = toBuild(ws);
  writeBuild(ws, 'demo', ids.filter((id) => id !== 'R-02'));
  ws.project('app/rules.json', JSON.stringify({ 'R-02': { days: 30 } }));
  // Without rules_in, an id in a data file is not the rule in code.
  assert.deepEqual(JSON.parse(ws.must('trace', 'demo', '--json')).gaps.build.rules_not_in_code, ['R-02'], 'an id in a data file is not the rule in code');
  const plan = ws.read('demo/architecture/build-plan.json');
  // The plan is confirmed, so the check is made on the trace with the plan as the architecture would write it.
  fs.writeFileSync(path.join(ws.root, 'demo/architecture/build-plan.json'), JSON.stringify({ ...plan, rules_in: ['app/rules.json'] }, null, 2));
  const trace = JSON.parse(ws.run('trace', 'demo', '--json').out);
  assert.deepEqual(trace.gaps.build.rules_not_in_code, [], 'R-02 is in a file the plan lists under rules_in');
});

test('a folder is read by what the plan says it is, not by its name', () => {
  const ws = workspace();
  // The product's own code lives in a folder called build, its tests in one called dist.
  const ids = toBuild(ws, 'demo', { code_paths: ['build'], test_paths: ['dist'], deploy_guide: 'build/DEPLOY.md', tokens_path: 'build/tokens.css', messages_path: 'build/messages.json', settings_path: 'build/settings.json', run_command: 'node build/main.js' });
  const all = [...ids, ...ALL_COVERS.map((_, i) => msgId(i))];
  ws.project('build/DEPLOY.md', 'Deployment guide. '.repeat(30));
  ws.project('build/main.js', all.map((id) => `// ${id}`).join('\n') + '\n');
  ws.project('dist/main.test.js', all.map((id) => `// ${id}`).join('\n') + '\n');
  ws.must('generate', 'demo');
  const trace = JSON.parse(ws.must('trace', 'demo', '--json'));
  assert.equal(Object.values(trace.gaps.build).flat().length, 0, JSON.stringify(trace.gaps.build));
  // A folder that belongs to a tool is still refused: what is in it is the tool's.
  const ws2 = workspace();
  let refused = '';
  try { toBuild(ws2, 'demo', { code_paths: ['node_modules'] }); } catch (e) { refused = String(e.message); }
  assert.match(refused, /node_modules/);
});

test('a change is recorded under the words the Product Manager gives it, whatever they are', () => {
  const ws = workspace();
  ws.must('init', 'demo', '--name', 'Demo');
  confirmSpec(ws, 'demo');
  confirmDirection(ws, 'demo', 1);
  ws.say('It must also work in Arabic from now on.');
  const out = ws.must('reopen', 'demo', 'design-direction', '--kind', 'new language', '--reason', 'Arabic is added as an interface language', '--by', 'Tester', '--words', 'It must also work in Arabic from now on.');
  assert.match(out, /design-direction/);
  assert.match(ws.must('changes', 'demo'), /new language/);
});

test('the look names what makes this product recognisable, under names of its own', () => {
  const ws = workspace();
  ws.must('init', 'demo', '--name', 'Demo');
  confirmSpec(ws, 'demo');
  confirmDirection(ws, 'demo', 1);
  confirmTasks(ws, 'demo');
  confirmWireframes(ws, 'demo');
  ws.must('begin', 'demo', 'visual-system');
  writeLook(ws, 'demo', 2);
  ws.write('demo/design/visual/visual.md', '# Visual direction\n\n| Component | Used on |\n| --- | --- |\n| Button | every screen |\n');
  const look = ws.read(`${LOOK('demo')}/look.json`);
  // A look that names nothing is refused.
  ws.write(`${LOOK('demo')}/look.json`, { ...look, brand: {} });
  assert.match(ws.run('submit', 'demo', 'visual-system').out, /recognisable/);
  // A fact of the product's own, without where the user said it, is refused like any brand fact.
  ws.write(`${LOOK('demo')}/look.json`, { ...look, brand: { 'the stamp on every receipt': { value: 'a round stamp with the shop name', source: '' } } });
  assert.match(ws.run('submit', 'demo', 'visual-system').out, /the stamp on every receipt/);
  // Named in the profile in the user's words, it stands, with no logo, colours or typefaces beside it, and the user sees it under its own name.
  ws.write(`${LOOK('demo')}/look.json`, { ...look, brand: { 'the stamp on every receipt': { value: 'a round stamp with the shop name', source: 'profile.md' } } });
  assert.match(ws.run('submit', 'demo', 'visual-system').out, /is not in profile\.md as written/);
  fs.appendFileSync(path.join(ws.root, 'profile.md'), '\nWhat people know us by: a round stamp with the shop name\n');
  ws.must('submit', 'demo', 'visual-system');
  passAndConfirm(ws, 'demo', 'visual-system');
  const page = fs.readFileSync(path.join(ws.root, 'demo/review/visual-system/index.html'), 'utf8');
  assert.match(page, /What makes it recognisable/);
  assert.match(page, /the stamp on every receipt/i);
});
