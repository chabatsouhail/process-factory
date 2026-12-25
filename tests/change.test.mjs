// A change reruns only what it touches, and an existing product is imported
// without changing a file of it.
// Run from the plugin root: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { workspace, record, nextOf, passAndConfirm, denied, PLUGIN, writeSpec } from './helpers.mjs';
import { product, settle, git, TEST_FILE } from './product.mjs';
import { SURVEY, existingProduct, specAsFound, importAll } from './imported.mjs';
import { REPORT } from './helpers.mjs';

const confirmNow = (ws, slug, stage) => {
  for (const a of nextOf(ws, slug).waiting) record(ws, slug, stage, a);
  ws.say('Yes, confirmed.');
  return ws.run('confirm', slug, stage, '--by', 'Tester', '--words', 'Yes, confirmed.');
};

test('a change reruns the phases it touches and keeps the others, each with its evidence', () => {
  const ws = workspace();
  product(ws, { until: 'rollout' });
  ws.say('Cancelling must be possible until the day before.');
  // A label for the change and the user's words are part of the record. The
  // label is the Product Manager's own word: what decides the work is the
  // phase reopened, the earliest one the change affects.
  assert.match(ws.run('reopen', 'demo', 'spec', '--kind', 'Not a label!', '--reason', 'x').out, /REFUSED[^]*earliest phase this change affects/);
  ws.must('reopen', 'demo', 'spec', '--kind', 'core', '--reason', 'the cancel rule changes', '--by', 'Tester', '--words', 'Cancelling must be possible until the day before.');
  ws.must('begin', 'demo', 'spec');
  const spec = ws.read('demo/spec.json');
  spec.rules.find((r) => r.id === 'R-05').statement = 'An approved request can be cancelled until the day before its start date.';
  ws.write('demo/spec.json', spec);
  ws.must('submit', 'demo', 'spec');
  const first = confirmNow(ws, 'demo', 'spec').out;
  assert.match(first, /What changed in "spec", by id: [^.]*R-05\./);
  assert.match(first, /\(stage "design-direction"\) runs again: its files name what changed: R-05/);
  const said = settle(ws);
  for (const kept of ['wireframes', 'visual-system', 'prototype', 'rollout']) assert.match(said, new RegExp(`\\(stage "${kept}"\\) does not run again: its \\d+ file\\(s\\) are byte for byte what Tester confirmed on [-0-9]+ \\(fingerprint [0-9a-f]{12}\\), none of them names any of the 1 id\\(s\\) that changed`), `${kept} keeps its confirmation, on evidence`);
  // The tasks name the rule where it refuses, so the change brings them back.
  assert.match(said, /\(stage "tasks"\) runs again: its files name what changed: R-05/);
  for (const again of ['architecture', 'build']) assert.match(said, new RegExp(`\\(stage "${again}"\\) runs again: its files name what changed: R-05`));
  assert.equal(nextOf(ws, 'demo').action, 'done');
  const state = ws.read('demo/state.json');
  assert.equal(state.releases, 2, 'the build ran again, so the product is one release further');
  // The record of the change says all of it afterwards.
  const record_ = ws.must('changes', 'demo');
  assert.match(record_, /Change 1, started [-0-9]+ at "spec", finished/);
  assert.match(record_, /why: \[core\] the cancel rule changes \(the user: "Cancelling must be possible until the day before\."\)/);
  assert.match(record_, /wireframes: did not run again\. its \d+ file\(s\) are byte for byte/);
  assert.match(record_, /build: ran again because its files name what changed: R-05/);

  // A phase that is looked at again and not changed touches nothing.
  ws.must('reopen', 'demo', 'architecture', '--reason', 'a second look');
  ws.must('begin', 'demo', 'architecture');
  ws.must('submit', 'demo', 'architecture');
  const none = confirmNow(ws, 'demo', 'architecture').out;
  assert.match(none, /What changed in "architecture", by id: nothing\./);
  assert.match(none, /\(stage "build"\) does not run again/);
  assert.match(none, /\(stage "rollout"\) does not run again/);
  assert.equal(ws.read('demo/state.json').releases, 2);

  // The user can have every later phase run all the same.
  ws.must('reopen', 'demo', 'architecture', '--reason', 'run it all', '--full');
  ws.must('begin', 'demo', 'architecture');
  ws.must('submit', 'demo', 'architecture');
  assert.match(confirmNow(ws, 'demo', 'architecture').out, /every later phase was asked to run again[^]*\(stage "build"\) runs again/);
  assert.match(settle(ws), /\(stage "rollout"\) runs again/);

  // A change that cannot be tied to an id reaches every later phase.
  ws.must('reopen', 'demo', 'tasks', '--reason', 'the wording of a task');
  ws.must('begin', 'demo', 'tasks');
  ws.write('demo/design/information-architecture.md', '# IA\n\nA paragraph that names no id at all.\n');
  ws.must('submit', 'demo', 'tasks');
  const wide = confirmNow(ws, 'demo', 'tasks').out;
  assert.match(wide, /cannot be tied to ids alone[^]*so every phase after it runs again/);
  assert.match(wide, /\(stage "wireframes"\) runs again/);
});

test('something added to the spec makes every phase that lacks it run again', () => {
  const ws = workspace();
  product(ws, { until: 'rollout' });
  ws.say('Add a rule for part-time staff.');
  ws.must('reopen', 'demo', 'spec', '--kind', 'a law changed', '--reason', 'a rule for part-time staff', '--by', 'Tester', '--words', 'Add a rule for part-time staff.');
  ws.must('begin', 'demo', 'spec');
  const spec = ws.read('demo/spec.json');
  spec.rules.push({ id: 'R-09', statement: 'Part-time staff ask in half days.', kind: 'validation', refuses: true, applies_to: ['S-01'], enforced_by: 'system', variability: 'core', source: 'HR officer', from: { proposed: 'The user asked for a rule for part-time staff and left its wording to the team.' } });
  ws.write('demo/spec.json', spec);
  // A rule that refuses is shown refusing in a walk of its own.
  const walks = ws.read('demo/walks.json');
  const like = walks.walks.find((w) => w.id === 'WK-04');
  walks.walks.push({ ...like, id: 'WK-99', name: 'A part-time employee asks for a single hour', goal: like.goal, steps: [{ step: 'S-01', who: 'P-01', tells: 'Amina, who works part time, asks for one hour off. The request is not sent.', refused_by: 'R-09' }] });
  ws.write('demo/walks.json', walks);
  ws.must('submit', 'demo', 'spec');
  const out = confirmNow(ws, 'demo', 'spec').out;
  assert.match(out, /What changed in "spec", by id: R-09, WK-99\./);
  assert.match(out, /\(stage "design-direction"\) runs again/, 'a rule that can refuse needs its message');
  assert.doesNotMatch(out, /design-direction"\) does not run again/);
});

test('import: five steps record a product as found, no file of it changes, and it can be taken away again', () => {
  const ws = workspace();
  existingProduct(ws);
  const before = git(ws.dir, 'ls-files').stdout;
  // Work that is not committed would be lost in the comparison: refused.
  ws.project('src/draft.js', '// not committed\n');
  assert.match(ws.run('import', 'leave', '--name', 'Leave desk').out, /REFUSED/);
  fs.rmSync(path.join(ws.dir, 'src/draft.js'));
  assert.match(ws.must('import', 'leave', '--name', 'Leave desk'), /3 file\(s\) of the product are on record with their fingerprints, at commit [0-9a-f]{12}[^]*Five steps: survey > process-found > design-found > architecture-found > rollout-found/);
  assert.match(ws.run('import', 'second', '--name', 'Second').out, /REFUSED/, 'one product per import');

  // The edit guard locks the product from the first minute.
  const edit = (file) => ws.guard('edit', { tool_input: { file_path: path.join(ws.dir, file) } });
  assert.ok(denied(edit('src/leave.js')), 'the product is locked');
  assert.ok(denied(edit('workshop/leave/import/baseline.json')), 'and so is the record of it');

  // Step 1: the survey says what is true, and the orchestrator runs the product to check.
  ws.must('begin', 'leave', 'survey');
  ws.write('leave/import/survey.md', '# Survey\n');
  ws.write('leave/import/survey.json', { ...SURVEY, test_command: 'node -e "process.exit(1)"' });
  assert.match(ws.run('submit', 'leave', 'survey').out, /REFUSED/, 'a survey that says the tests pass when they do not is refused');
  ws.write('leave/import/survey.json', { ...SURVEY, secrets: [{ name: 'API_KEY', where: '.env', used_for: 'sk-live-4f9a8b7c6d5e4f3a2b1c' }] });
  assert.match(ws.run('submit', 'leave', 'survey').out, /REFUSED[^]*secret/i, 'a secret is named, never copied');
  ws.write('leave/import/survey.json', SURVEY);
  // A file of the product that changed stops the step.
  fs.appendFileSync(path.join(ws.dir, 'src/leave.js'), '// improved\n');
  assert.match(ws.run('submit', 'leave', 'survey').out, /REFUSED[^]*src\/leave\.js/);
  git(ws.dir, 'checkout', '--', 'src/leave.js');
  const surveyed = ws.must('submit', 'leave', 'survey');
  assert.match(surveyed, /passed the orchestrator's own checks/);
  assert.match(surveyed, /about 17 agent runs[^]*The user can stop here/);
  assert.equal(nextOf(ws, 'leave').action, 'confirm', 'no auditor: the orchestrator checked it by running');
  ws.say('Yes, go on.');
  ws.must('confirm', 'leave', 'survey', '--by', 'Tester', '--words', 'Yes, go on.');

  // Step 2: every fact says where it comes from, and the file and line are real.
  ws.must('begin', 'leave', 'process-found');
  // What is the user's own is written as their words, as in any phase 1; what was read from the code names its file and line.
  writeSpec(ws, 'leave', { spec: specAsFound(), walks: null });
  const spec = ws.read('leave/spec.json');
  const wrong = JSON.parse(JSON.stringify(spec));
  wrong.rules[0].evidence = [{ file: 'src/leave.js', line: 4000 }];
  ws.write('leave/spec.json', wrong);
  // Handed in as it stands: the helpers that complete a hand-in stay out of it.
  ws.bare = true;
  assert.match(ws.run('submit', 'leave', 'process-found').out, /REFUSED[^]*R-01/);
  delete wrong.rules[0].origin;
  delete wrong.rules[0].from;
  ws.write('leave/spec.json', wrong);
  assert.match(ws.run('submit', 'leave', 'process-found').out, /REFUSED[^]*R-01/);
  ws.bare = false;
  ws.write('leave/spec.json', spec);
  assert.match(ws.must('submit', 'leave', 'process-found'), /item\(s\) are marked "from the code", each with the file and line it was read from/);
  passAndConfirm(ws, 'leave', 'process-found');

  // Step 3: the design is described, nothing is redrawn.
  ws.must('begin', 'leave', 'design-found');
  for (const f of ['direction/as-found.md', 'visual/as-found.md', 'tasks.md', 'information-architecture.md', 'wireframes/as-found.md', 'prototype/as-found.md']) ws.write(`leave/design/${f}`, `# ${f}\n`);
  ws.must('submit', 'leave', 'design-found');
  passAndConfirm(ws, 'leave', 'design-found');

  // Step 4: the architecture as it stands, and the safety net, the one place that is added to.
  ws.must('begin', 'leave', 'architecture-found');
  assert.ok(denied(edit('src/leave.js')), 'the product stays locked');
  assert.ok(!denied(edit('test/spec-tests/net.test.js')), 'the safety net can be written now');
  for (const f of ['architecture.md', 'data-model.md', 'standards.md']) ws.write(`leave/architecture/${f}`, `# ${f}\n`);
  const ids = [];
  for (const w of spec.workflows) for (const st of w.steps) ids.push(st.id);
  for (const key of ['rules', 'records', 'exceptions']) for (const x of spec[key]) ids.push(x.id);
  for (const e of spec.entities) for (const t of e.transitions || []) ids.push(t.id);
  const plan = { stack: 'node', code_paths: ['src'], test_paths: ['test'], test_command: 'node --test', run_command: 'node src/leave.js', setup_command: 'node -e 0', slices: [{ id: 'SL-01', name: 'the product as found', covers: ids, depends_on: [], done_when: 'it exists', as_found: true }], not_in_code: [] };
  ws.write('leave/architecture/build-plan.json', plan);
  const prove = JSON.parse(ws.must('trace', 'leave', '--json')).must_prove;
  ws.project('test/spec-tests/net.test.js', `const test = require('node:test');\nconst assert = require('node:assert');\ntest('${prove[0]} holds', () => { assert.fail('not what the product does'); });\n`);
  assert.match(ws.run('submit', 'leave', 'architecture-found').out, /REFUSED/, 'a safety net that fails on the untouched product is refused');
  ws.project('test/spec-tests/net.test.js', TEST_FILE(prove.slice(1)));
  assert.match(ws.run('submit', 'leave', 'architecture-found').out, new RegExp(`REFUSED[^]*${prove[0]}`), 'every rule, transition and exception has its test');
  ws.project('test/spec-tests/net.test.js', TEST_FILE(prove));
  ws.must('submit', 'leave', 'architecture-found');
  passAndConfirm(ws, 'leave', 'architecture-found');

  // Step 5, and the product stands like one the workshop built.
  ws.must('begin', 'leave', 'rollout-found');
  ws.write('leave/rollout/as-found.md', '# Rollout as found\n');
  ws.must('submit', 'leave', 'rollout-found');
  assert.match(passAndConfirm(ws, 'leave', 'rollout-found'), /imported/i);
  const state = ws.read('leave/state.json');
  assert.ok(state.imported);
  assert.equal(state.releases, 1, 'the existing code counts as one finished release');
  for (const s of ['spec', 'design-direction', 'tasks', 'wireframes', 'visual-system', 'prototype', 'architecture', 'build', 'rollout']) { assert.equal(state.stages[s].status, 'confirmed'); assert.equal(state.stages[s].confirmed.as_found, true); }
  assert.equal(nextOf(ws, 'leave').action, 'done');
  assert.match(ws.must('status', 'leave'), /recorded as found, confirmed by Tester/);
  assert.equal(git(ws.dir, 'diff', '--stat', 'HEAD', '--', 'src', 'test/leave.test.js').stdout, '', 'no file of the product changed');
  // Base exists from the start, and the imported product can be tried.
  assert.match(ws.must('run', 'leave'), /so it is Base/);

  // One command takes the import away again, on the user's word.
  assert.match(ws.run('import', 'leave', 'undo', '--by', 'Tester', '--words', 'Take it away.').out, /REFUSED/);
  ws.say('Take it away.');
  ws.must('import', 'leave', 'undo', '--by', 'Tester', '--words', 'Take it away.');
  assert.ok(!fs.existsSync(path.join(ws.root, 'leave')) && !fs.existsSync(path.join(ws.dir, 'test/spec-tests')));
  assert.equal(git(ws.dir, 'ls-files', 'src', 'test').stdout, before.split('\n').filter((f) => /^(src|test)\//.test(f)).join('\n') + '\n');
});

test('after an import a change goes through the build, and the safety net must still pass', () => {
  const ws = workspace();
  importAll(ws);
  ws.say('The balance check lets one day too many through. Fix it.');
  ws.must('reopen', 'leave', 'build', '--kind', 'defect', '--reason', 'the balance check is off by one', '--by', 'Tester', '--words', 'The balance check lets one day too many through. Fix it.');
  assert.match(ws.must('begin', 'leave', 'build'), /No slice of the build plan needs building\. The Software Engineer makes the change/);
  assert.ok(!denied(ws.guard('edit', { tool_input: { file_path: path.join(ws.dir, 'src/leave.js') } })), 'the product can be changed now, through the build');
  fs.appendFileSync(path.join(ws.dir, 'src/leave.js'), '// R-01 corrected\n');
  // The orchestrator runs the product's tests itself at the hand-in.
  assert.match(ws.must('submit', 'leave', 'build'), /PASSED: the whole product/);
  // The change broke something the product did before: the orchestrator's own run shows it, and the QA Engineer cannot pass.
  const net = path.join(ws.dir, 'test/spec-tests/net.test.js');
  const held = fs.readFileSync(net, 'utf8');
  fs.writeFileSync(net, `${held}test('what the product did before', () => { throw new Error('no longer'); });\n`);
  assert.match(ws.run('prove', 'leave').out, /FAILED: the whole product[^]*REFUSED: The build is not proven/);
  ws.write('leave/reports/build/tester-r2.md', REPORT('build', 'tester').replace('round 1', 'round 2'));
  assert.match(ws.run('audit', 'leave', 'build', '--agent', 'tester', '--report', 'reports/build/tester-r2.md').out, /REFUSED[^]*The orchestrator's own run failed for the whole product/);
  fs.writeFileSync(net, held);
  assert.match(ws.must('prove', 'leave'), /PASSED: the whole product/);
  // An import that has been changed since can no longer be taken away.
  ws.say('Take it away.');
  assert.match(ws.run('import', 'leave', 'undo', '--by', 'Tester', '--words', 'Take it away.').out, /REFUSED/);
});

test('the commands the user has are build, run, export, import, status, takeover, guidebook and design-system, and nothing else', () => {
  const skills = fs.readdirSync(path.join(PLUGIN, 'skills')).sort();
  assert.deepEqual(skills, ['build', 'design-method', 'design-system', 'export', 'guidebook', 'import', 'process-spec', 'run', 'status', 'takeover', 'workshop-rules']);
  for (const s of ['import', 'build', 'export', 'run', 'status', 'takeover', 'guidebook', 'design-system']) assert.match(fs.readFileSync(path.join(PLUGIN, 'skills', s, 'SKILL.md'), 'utf8'), new RegExp(`^---\\nname: ${s}\\n`));
  const read = (dir) => fs.readdirSync(path.join(PLUGIN, dir), { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? read(path.join(dir, d.name)) : [path.join(dir, d.name)]));
  for (const file of [...read('skills'), ...read('agents'), ...read('scripts'), 'README.md']) {
    const text = fs.readFileSync(path.join(PLUGIN, file), 'utf8');
    assert.doesNotMatch(text, /(atelier|startup|process-factory):(start|learn|client|adopt)\b|process[- ]factory(?!` to)|start skill|clients\/|writeZip|\.zip\b(?!`\.| and select|\. It then)/, `${file} still speaks of a command or a file that is gone`);
  }
});

test('the workshop speaks of any interface, a release by kind of product, and a takeover the user starts', () => {
  const text = (rel) => fs.readFileSync(path.join(PLUGIN, rel), 'utf8');
  const read = (dir) => fs.readdirSync(path.join(PLUGIN, dir), { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? read(path.join(dir, d.name)) : [path.join(dir, d.name)]));
  // Earlier names and the wording of one kind of product are gone from what agents and the user read.
  for (const file of [...read('skills'), ...read('agents'), 'README.md']) {
    assert.doesNotMatch(text(file), /Project Manager|Implementation Manager|Business Analysis|ready to deploy|deployment guide|go-live|selective deployment/i, `${file} still uses an earlier name`);
  }
  // Phase 1 decides whether the product has an interface, by asking, not by picking from a list.
  const method = text('skills/process-spec/SKILL.md');
  assert.match(method, /Does anyone or anything interact with this product\?\n- Who or what\?\n- How do they give it something, and how do they get something back\?/);
  assert.match(method, /How people manage today is always asked/);
  assert.match(method, /reference\/example-todo\.json/);
  const rules = text('skills/workshop-rules/SKILL.md');
  assert.match(rules, /An interface is any point where someone, or something, exchanges with the product/);
  assert.match(rules, /illustrations and not a complete list/);
  assert.match(rules, /Auditors check the answer, not the format/);
  assert.match(rules, /who gets what\?/);
  // The Domain Expert keeps its name and brings the field as questions.
  const expert = text('agents/domain-guardian.md');
  assert.match(expert, /^description: "Domain Expert of Atelier\./m);
  assert.match(expert, /as questions for the user and never as facts/);
  assert.match(expert, /That knowledge is never a fact of this product/);
  assert.match(expert, /In the audit rounds you bring no new question of the field: the user was asked/);
  // The takeover: one question, Custom Instructions only when they wrote some, Restricted always recommended.
  const takeover = text('skills/takeover/SKILL.md');
  const at = (s) => { const i = takeover.indexOf(s); assert.ok(i > 0, s); return i; };
  assert.ok(at('only when they wrote instructions: **Custom Instructions**') < at('- **Full Permissions**: nothing waits for you') && at('- **Full Permissions**: nothing waits for you') < at('- **Restricted Permissions**: exporting, putting the product online'));
  assert.match(takeover, /\*\*This is the recommended choice, every time\.\*\*/);
  assert.match(takeover, /what is deleted there cannot be brought back/);
  assert.match(takeover, /Never recommend Custom Instructions or Full Permissions/);
  assert.match(takeover, /Never open an account or spend money, unless their own words/);
  assert.match(takeover, /Never erase git history in a takeover, whatever they chose or wrote/);
  assert.match(takeover, /the information the product stores when people use it, in its database or wherever that product keeps it\. Source files, specs and designs are never data/);
  assert.doesNotMatch(takeover + text('README.md') + text('skills/build/SKILL.md'), /Default Permissions(?!" is gone)|delete-old-data|backup/i);
  assert.match(takeover, /Their first message ends it/);
  assert.match(takeover, /never skip an auditor, overrule one, or soften a verdict/);
});
