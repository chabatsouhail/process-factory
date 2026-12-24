// Tests for the orchestrator and the hook guard: the pipeline and the design system.
// Run every test file from the plugin root:
//   node --test tests/*.test.mjs
// No dependencies beyond Node itself (18 or later).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  EXAMPLE_SPEC, FILLER, REPORT, SYS, LOOK, ALL_COVERS, msgId, changelog,
  RELEASE, workspace, record, passAndConfirm, confirmSpec, setProfile, writeRules, writeLook, writeDirection, confirmDirection, confirmVisual,
  confirmTasks, writeTexts, confirmWireframes, nextOf, denied, passSprints, writeBreaks,
  RISK, NOTHING_ELSE, F, put, passSteps, STEP_WHY, BUILDER_REPORT,
} from './helpers.mjs';

test('the pipeline has nine stages, with the visual design system between wireframes and prototype', () => {
  const ws = workspace();
  const out = ws.must('stages');
  const ids = [...out.matchAll(/\(stage "([a-z-]+)"/g)].map((m) => m[1]);
  assert.deepEqual(ids, ['spec', 'design-direction', 'tasks', 'wireframes', 'visual-system', 'prototype', 'architecture', 'build', 'rollout', 'survey', 'process-found', 'design-found', 'architecture-found', 'rollout-found']);
  const titles = [...out.matchAll(/^(\d)\. (.+?) \(stage/gm)].map((m) => m[2]);
  assert.deepEqual(titles, ['Discovery and Requirements', 'UX and Content Guidelines', 'Task Analysis and Information Architecture', 'Wireframing', 'Visual Design', 'UI Design and Prototyping', 'Solution Architecture', 'Development and Testing', 'Rollout and Adoption', 'Survey', 'Process as found', 'Design as found', 'Architecture as found and safety net', 'Rollout as found']);
  const block = (n) => out.split(/^(?=\d\. )/m)[n - 1];
  // Every role is shown with its title and the agent that plays it.
  assert.match(block(2), /Maker: Head of Design \(agent "design-lead"\)\.\n\s+Auditors: Design QA Analyst \(agent "design-auditor"\), UX Researcher \(agent "usability-auditor"\), Domain Expert \(agent "domain-guardian"\)\./);
  assert.match(block(3), /Maker: UX Designer \(agent "solution-designer"\)[\s\S]*UX Researcher \(agent "usability-auditor"\)/, 'the UX Researcher audits the tasks');
  assert.match(block(6), /Maker: UI Designer \(agent "ui-designer"\)/, 'the prototype has its own maker');
  assert.match(block(8), /Maker: Software Engineer \(agent "builder"\)[\s\S]*QA Engineer \(agent "tester"\), Senior Software Engineer \(agent "code-reviewer"\), UX Researcher \(agent "usability-auditor"\)[\s\S]*In sprints, one per slice/);
});

test('init creates the place for published versions and a brand section in the profile', () => {
  const ws = workspace();
  ws.must('init', 'demo', '--name', 'Demo');
  assert.ok(fs.existsSync(path.join(ws.root, 'design-system', 'versions')));
  assert.deepEqual(ws.read('design-system/index.json').versions, []);
  assert.match(fs.readFileSync(path.join(ws.root, 'profile.md'), 'utf8'), /## Brand/);
  assert.match(ws.must('system'), /nothing published yet/);
});

test('design direction gates: rules, name and tone, version and messages, and no look yet', () => {
  const ws = workspace();
  ws.must('init', 'demo', '--name', 'Demo');
  confirmSpec(ws, 'demo');
  assert.equal(nextOf(ws, 'demo').stage, 'design-direction');
  assert.ok(!ws.run('begin', 'demo', 'tasks').ok, 'tasks cannot begin before design direction');
  assert.match(ws.must('begin', 'demo', 'design-direction'), /builds version 1/);
  assert.equal(fs.existsSync(path.join(ws.root, SYS('demo'), 'tokens.json')), false, 'the direction holds no tokens');

  // The solution's own copy is open while the direction is in progress. The published versions never are,
  // and the look cannot be written before its stage.
  assert.equal(ws.guard('edit', { tool_input: { file_path: path.join(ws.root, SYS('demo'), 'patterns.json') } }), '');
  assert.ok(denied(ws.guard('edit', { tool_input: { file_path: path.join(ws.root, 'design-system', 'versions', 'v1', 'rules', 'patterns.json') } })));
  assert.ok(denied(ws.guard('edit', { tool_input: { file_path: path.join(ws.root, LOOK('demo'), 'tokens.json') } })));

  // The empty template is refused: no step of the design system stands, and the name and the tone have no value.
  ws.plain = true;
  writeDirection(ws, 'demo');
  let r = ws.run('submit', 'demo', 'design-direction');
  assert.ok(!r.ok);
  assert.match(r.out, /Step 1 of 6 \(Principles\) is not confirmed/);

  // An unconfirmed assumption about the tone is refused. The look's brand facts are not asked for here.
  writeRules(ws, 'demo');
  passSteps(ws, 'demo');
  const sys = ws.read(`${SYS('demo')}/system.json`);
  delete sys.brand.tone.confirmed_words;
  ws.write(`${SYS('demo')}/system.json`, sys);
  r = ws.run('submit', 'demo', 'design-direction');
  assert.ok(!r.ok);
  assert.match(r.out, /ASK USER brand tone/);
  assert.doesNotMatch(r.out, /colours|logo|typefaces/);

  // A refusing rule without its message is refused: the step that holds the catalog no longer stands, and cannot be handed in.
  writeRules(ws, 'demo');
  writeDirection(ws, 'demo', { messages: [['R-01'], ['EX-01'], ['EX-02'], ['EX-03'], ['EX-04']] });
  r = ws.run('submit', 'demo', 'design-direction');
  assert.ok(!r.ok);
  assert.match(r.out, /Step 2 of 6 \(Interaction and content\) is no longer what the Product Manager confirmed: its files, or the step it builds on, changed/);
  assert.match(ws.run('step', 'demo', 'submit').out, /REFUSED: Step 2 of 6 \(Interaction and content\) is not ready:[^]*rules without message: R-02, R-03, R-04, R-05/);

  // Nobody numbers the version: rules that claim to be version 2 become version 1, the first.
  writeDirection(ws, 'demo');
  writeRules(ws, 'demo', 2);
  passSteps(ws, 'demo');

  // The orchestrator writes the pin and publishes on the user's yes.
  assert.match(ws.must('submit', 'demo', 'design-direction'), /becomes version 1/);
  assert.equal(ws.read(`${SYS('demo')}/system.json`).version, 1);
  assert.deepEqual(ws.read(`${SYS('demo')}/system.json`).changelog, [{ version: 1, solution: 'demo', summary: 'the first version' }]);
  assert.equal(ws.read('demo/design/direction/system-lock.json').version, 1);
  assert.equal(fs.existsSync(path.join(ws.root, 'design-system', 'versions', 'v1')), false, 'nothing is published before the user confirms');
  assert.match(passAndConfirm(ws, 'demo', 'design-direction'), /version 1 is published/);
  assert.equal(ws.read('design-system/versions/v1/rules/system.json').version, 1);
  assert.equal(ws.read('design-system/versions/v1/look/look.json').version, 0, 'version 1 has no look yet');
  assert.equal(ws.read('design-system/index.json').versions[0].kind, 'first');
  assert.equal(nextOf(ws, 'demo').stage, 'tasks');
  assert.ok(denied(ws.guard('edit', { tool_input: { file_path: path.join(ws.root, SYS('demo'), 'patterns.json') } })), 'the copy is locked with its stage');

  // Message ids are known to the trace, not strays.
  assert.deepEqual(JSON.parse(ws.must('trace', 'demo', '--json')).unknown_ids, {});
});

test('the visual design system comes after the wireframes: look, brand facts, version', () => {
  const ws = workspace();
  ws.must('init', 'demo', '--name', 'Demo');
  confirmSpec(ws, 'demo');
  confirmDirection(ws, 'demo', 1);
  confirmTasks(ws, 'demo');
  assert.ok(!ws.run('begin', 'demo', 'visual-system').ok, 'the look waits for the wireframes');
  confirmWireframes(ws, 'demo');
  assert.equal(nextOf(ws, 'demo').stage, 'visual-system');
  assert.ok(!ws.run('begin', 'demo', 'prototype').ok, 'the prototype waits for the look');
  assert.match(ws.must('begin', 'demo', 'visual-system'), /has no look yet[\s\S]*as version 2/);
  assert.equal(ws.guard('edit', { tool_input: { file_path: path.join(ws.root, LOOK('demo'), 'tokens.json') } }), '');
  assert.ok(denied(ws.guard('edit', { tool_input: { file_path: path.join(ws.root, SYS('demo'), 'patterns.json') } })), 'the rules stay locked');

  // The empty template is refused: no step of the look stands, and nothing makes the product recognisable.
  ws.plain = true;
  ws.write('demo/design/visual/visual.md', '# Visual direction\n');
  let r = ws.run('submit', 'demo', 'visual-system');
  assert.ok(!r.ok);
  assert.match(r.out, /Step 3 of 6 \(Component list\) is not confirmed/);

  // An unconfirmed assumption about a brand fact of the look is refused.
  writeLook(ws, 'demo');
  passSteps(ws, 'demo');
  const look = ws.read(`${LOOK('demo')}/look.json`);
  delete look.brand.typefaces.confirmed_words;
  ws.write(`${LOOK('demo')}/look.json`, look);
  r = ws.run('submit', 'demo', 'visual-system');
  assert.ok(!r.ok);
  assert.match(r.out, /ASK USER brand typefaces/);

  // Nobody numbers the version. The first look is version 2, whatever its file says: version 1 was the rules.
  writeLook(ws, 'demo', 1);
  passSteps(ws, 'demo');
  assert.match(ws.must('submit', 'demo', 'visual-system'), /becomes version 2/);
  assert.equal(ws.read(`${LOOK('demo')}/look.json`).version, 2);
  // The orchestrator wrote what each mark becomes, and the preview.
  assert.ok(Object.keys(ws.read('demo/design/visual/choices.json')).length > 0);
  assert.ok(fs.existsSync(path.join(ws.root, LOOK('demo'), 'preview/index.html')));
  assert.ok(denied(ws.guard('edit', { tool_input: { file_path: path.join(ws.root, 'demo/design/visual/choices.json') } })), 'nobody edits what the orchestrator computed');
  assert.equal(ws.read('demo/design/visual/system-lock.json').version, 2);
  assert.match(passAndConfirm(ws, 'demo', 'visual-system'), /version 2 is published \(it only adds/);
  assert.equal(ws.read('design-system/versions/v2/look/tokens.json').primitive.blue[700], '#1d4ed8');
  assert.equal(ws.read('design-system/versions/v2/rules/system.json').version, 1, 'the rules are carried over unchanged');
  assert.equal(nextOf(ws, 'demo').stage, 'prototype');
  assert.ok(denied(ws.guard('edit', { tool_input: { file_path: path.join(ws.root, LOOK('demo'), 'tokens.json') } })), 'the look is locked with its stage');
  assert.match(ws.must('system'), /demo: rules version 1 \(current\); look version 2 \(current\)/);
});

test('a draft in one solution never touches another, and an additive version interrupts nobody', () => {
  const ws = workspace();
  ws.must('init', 'one', '--name', 'One');
  ws.must('init', 'two', '--name', 'Two');
  for (const slug of ['one', 'two']) confirmSpec(ws, slug);
  confirmDirection(ws, 'one', 1);
  ws.must('begin', 'one', 'tasks');

  // Two starts from version 1 and drafts a change. One carries on.
  assert.match(ws.must('begin', 'two', 'design-direction'), /starts from published version 1/);
  writeRules(ws, 'two', 2, { patterns: F.MORE_PATTERNS });
  writeDirection(ws, 'two');
  passSteps(ws, 'two');
  assert.equal(nextOf(ws, 'one').action, 'work');
  ws.must('submit', 'two', 'design-direction');
  assert.equal(nextOf(ws, 'one').action, 'work');

  // Published as additive: One is still not interrupted, and keeps its own files.
  assert.match(passAndConfirm(ws, 'two', 'design-direction'), /version 2 is published \(it only adds/);
  assert.equal(ws.read('design-system/index.json').versions[1].kind, 'additive');
  assert.equal(nextOf(ws, 'one').action, 'work');
  assert.doesNotMatch(fs.readFileSync(path.join(ws.root, SYS('one'), 'patterns.json'), 'utf8'), /keep-what-was-typed/);
  assert.match(ws.must('system'), /one: rules version 1 \(older; version 2 only adds to it\)/);
});

test('a version that changes the look asks the user, and taking it reruns from the prototype', () => {
  const ws = workspace();
  ws.must('init', 'one', '--name', 'One');
  ws.must('init', 'two', '--name', 'Two');
  for (const slug of ['one', 'two']) confirmSpec(ws, slug);
  confirmDirection(ws, 'one', 1);
  confirmTasks(ws, 'one');
  confirmWireframes(ws, 'one');
  confirmVisual(ws, 'one', 2);
  ws.must('begin', 'one', 'prototype');

  // Two reuses the rules as they are, and changes a colour in its visual design system stage.
  confirmDirection(ws, 'two');
  confirmTasks(ws, 'two');
  confirmWireframes(ws, 'two');
  assert.match(ws.must('begin', 'two', 'visual-system'), /starts from published version 2/);
  writeLook(ws, 'two', 3, F.otherLook('#b91c1c'));
  ws.write('two/design/visual/visual.md', '# Visual direction\n');
  passSteps(ws, 'two');
  ws.must('submit', 'two', 'visual-system');
  assert.match(passAndConfirm(ws, 'two', 'visual-system'), /their user decides to take it or keep their version: one/);

  let next = nextOf(ws, 'one');
  assert.equal(next.action, 'design-system-changed');
  assert.match(next.instruction, /token color\.action changed/);
  assert.match(next.instruction, /from the prototype stage on/);
  assert.match(ws.run('submit', 'one', 'prototype').out, /Design system version 3 is published/, 'the refusal says what is going on');

  // Neither choice can be recorded before the user has written.
  assert.match(ws.run('keep-pin', 'one', '--by', 'T', '--words', 'keep').out, /has not written since/);
  assert.match(ws.run('take-version', 'one', '--by', 'T', '--words', 'take').out, /has not written since/);

  // Keeping: One goes on, on its own copy of version 2.
  ws.guard('prompt', { prompt: 'No change for now. Stay on version 2.' });
  ws.must('keep-pin', 'one', '--by', 'Tester', '--words', 'Stay on version 2.');
  assert.equal(nextOf(ws, 'one').stage, 'prototype');
  assert.equal(ws.read(`${LOOK('one')}/tokens.json`).primitive.blue[700], '#1d4ed8');
  assert.match(ws.must('system'), /one: rules version \d \(current\); look version 2 \(older, kept by the user\)/);

  // Adopting later: everything up to the visual design system stands, the prototype runs again.
  assert.match(ws.run('take-version', 'one', '--by', 'Tester', '--words', 'Take version 3.').out, /must quote the user's own message/, 'words the user did not write are refused');
  ws.guard('prompt', { prompt: 'OK, take version 3.' });
  assert.match(ws.must('take-version', 'one', '--by', 'Tester', '--words', 'Take version 3.'), /from the prototype on/);
  assert.equal(ws.read(`${LOOK('one')}/tokens.json`).primitive.blue[700], '#b91c1c');
  assert.equal(ws.read('one/design/visual/system-lock.json').version, 3);
  assert.equal(ws.read('one/design/direction/system-lock.json').version, 1, 'the rules were not touched');
  const rows = JSON.parse(ws.must('status', 'one', '--json'))[0].stages;
  assert.deepEqual(rows.slice(0, 5).map((r) => r.valid), [true, true, true, true, true]);
  assert.equal(rows[5].status, 'stale');
  next = nextOf(ws, 'one');
  assert.equal(next.stage, 'prototype');
  assert.equal(next.action, 'begin');
});

test('a version that changes patterns reopens the design direction on taking it', () => {
  const ws = workspace();
  ws.must('init', 'one', '--name', 'One');
  ws.must('init', 'two', '--name', 'Two');
  for (const slug of ['one', 'two']) confirmSpec(ws, slug);
  confirmDirection(ws, 'one', 1);
  confirmTasks(ws, 'one');
  ws.must('begin', 'two', 'design-direction');
  writeRules(ws, 'two', 2, { patterns: F.OTHER_PATTERNS });
  writeDirection(ws, 'two');
  passSteps(ws, 'two');
  ws.must('submit', 'two', 'design-direction');
  passAndConfirm(ws, 'two', 'design-direction');
  assert.match(nextOf(ws, 'one').instruction, /from the design direction on/);
  ws.guard('prompt', { prompt: 'Take it.' });
  assert.match(ws.must('take-version', 'one', '--by', 'Tester', '--words', 'Take it.'), /design-direction > tasks/);
  const next = nextOf(ws, 'one');
  assert.equal(next.stage, 'design-direction');
  // The steps of the design system run again on the version taken.
  assert.equal(next.action, 'step-build');
  assert.match(fs.readFileSync(path.join(ws.root, SYS('one'), 'patterns.json'), 'utf8'), /The answer on a page of its own/, 'the copy now holds version 2');
});

test('two drafts at once: the second is brought onto the first before it can be confirmed', () => {
  const ws = workspace();
  ws.must('init', 'one', '--name', 'One');
  ws.must('init', 'two', '--name', 'Two');
  ws.must('init', 'three', '--name', 'Three');
  for (const slug of ['one', 'two', 'three']) confirmSpec(ws, slug);
  confirmDirection(ws, 'one', 1);
  for (const slug of ['two', 'three']) {
    ws.must('begin', slug, 'design-direction');
    writeRules(ws, slug, 2, { patterns: F.morePatterns(`pattern-of-${slug}`) });
    writeDirection(ws, slug);
    passSteps(ws, slug);
    ws.must('submit', slug, 'design-direction');
  }
  passAndConfirm(ws, 'two', 'design-direction');
  const next = nextOf(ws, 'three');
  ws.write('three/reports/design-direction/a-r1.md', REPORT('design-direction', next.waiting[0]));
  let r = ws.run('audit', 'three', 'design-direction', '--agent', next.waiting[0], '--verdict', 'pass', '--report', 'reports/design-direction/a-r1.md', '--blocking', '0', '--major', '0', '--minor', '0');
  assert.ok(!r.ok);
  assert.match(r.out, /version 2 was published while/);
  ws.must('begin', 'three', 'design-direction');
  r = ws.run('submit', 'three', 'design-direction');
  assert.match(r.out, /Design system version 2 was published by "two" after this draft was started on version 1, and the draft changes or removes things of it/);
});

test('a solution from the seven-stage pipeline gains the new stages and reruns what follows', () => {
  const ws = workspace();
  ws.must('init', 'old', '--name', 'Old');
  confirmSpec(ws, 'old');
  // Make the workspace look like it was written by the seven-stage pipeline,
  // with tasks waiting in audit, screens already drawn and an older profile.
  const state = ws.read('old/state.json');
  delete state.stages['design-direction'];
  delete state.stages['visual-system'];
  state.stages.tasks = { ...state.stages.tasks, status: 'submitted', round: 1, digest: 'x', base: 'y' };
  ws.write('old/state.json', state);
  ws.fromElsewhere();
  ws.write('old/design/prototype/index.html', '<!doctype html><title>confirmed earlier</title>');
  fs.rmSync(path.join(ws.root, 'design-system'), { recursive: true });
  ws.write('profile.md', '# Workshop profile\n\n- Stack: PHP\n');

  const rows = JSON.parse(ws.must('status', 'old', '--json'))[0].stages;
  assert.equal(rows[0].valid, true, 'the confirmed spec stays confirmed');
  assert.equal(rows[1].id, 'design-direction');
  assert.equal(rows[1].status, 'pending');
  assert.equal(rows[2].status, 'stale', 'the stage that was in audit runs again');
  assert.equal(rows[4].id, 'visual-system');
  const next = nextOf(ws, 'old');
  assert.equal(next.stage, 'design-direction');
  assert.match(next.instruction, /derive the direction from them/);
  assert.match(fs.readFileSync(path.join(ws.root, 'profile.md'), 'utf8'), /PHP[\s\S]*## Brand/, 'the older profile gains a Brand section');

  ws.must('begin', 'old', 'design-direction');
  assert.ok(fs.existsSync(path.join(ws.root, SYS('old'), 'system.json')), 'begin seeds the solution\'s copy');
  assert.ok(ws.read('old/state.json').history.some((h) => h.event === 'pipeline-updated'));
});

// The design system as versions before 0.4.0 kept it: one folder, rules and look together.
function writeWholeSystem(dir, slug) {
  const file = (rel, content) => { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), typeof content === 'string' ? content : JSON.stringify(content, null, 2)); };
  file('system.json', {
    version: 1,
    brand: {
      name: { value: 'Demo', source: 'profile.md' },
      logo: { value: 'none', source: 'profile.md' },
      colours: { value: 'blue and white', source: 'profile.md' },
      typefaces: { value: 'system default', source: 'assumption', confirmed_words: 'Yes, the default typeface is fine.' },
      tone: { value: 'plain and direct', source: 'profile.md' },
    },
    interface_languages: ['en'],
    changelog: changelog(slug, 1),
  });
  file('tokens.json', { color: { primary: '#1d4ed8' }, space: { 1: '4px' } });
  file('components.md', '# Components\n\n## Button\nThe one way to act.\n');
  file('patterns.md', '# Patterns\n\n## Refused action\nSay what happened, then what to do.\n');
  file('content-guide.md', '# Content guide\n\n## Voice\nPlain and direct.\n');
  file('preview/index.html', '<!doctype html><title>preview</title>');
}

test('a design system kept as one live folder becomes a published version, and its solutions stay confirmed', () => {
  const ws = workspace();
  ws.must('init', 'demo', '--name', 'Demo');
  confirmSpec(ws, 'demo');
  confirmDirection(ws, 'demo', 1);
  confirmTasks(ws, 'demo');
  // Put the workspace back into the earliest layout: the system as one live
  // folder, no copy in the solution, the direction confirmed without it.
  const live = path.join(ws.root, 'design-system');
  fs.rmSync(live, { recursive: true });
  writeWholeSystem(live, 'demo');
  fs.rmSync(path.join(ws.root, SYS('demo')), { recursive: true });
  ws.write('demo/design/direction/system-lock.json', { version: 1, digest: 'the-old-kind-of-digest' });
  const state = ws.read('demo/state.json');
  delete state.stages['visual-system'];
  ws.write('demo/state.json', state);
  ws.fromElsewhere();

  const rows = JSON.parse(ws.must('status', 'demo', '--json'))[0].stages;
  assert.deepEqual(rows.slice(0, 3).map((r) => r.valid), [true, true, true], 'nothing confirmed is lost');
  assert.equal(ws.read('design-system/versions/v1/rules/system.json').version, 1);
  assert.equal(ws.read('design-system/versions/v1/look/look.json').brand.colours.value, 'blue and white');
  assert.equal(fs.existsSync(path.join(live, 'system.json')), false);
  assert.equal(ws.read(`${SYS('demo')}/system.json`).version, 1);
  assert.equal(ws.read(`${LOOK('demo')}/tokens.json`).color.primary, '#1d4ed8');
  assert.equal(nextOf(ws, 'demo').stage, 'wireframes');
});

test('a solution whose design direction held the whole system keeps its work and gains the visual stage', () => {
  const ws = workspace();
  ws.must('init', 'demo', '--name', 'Demo');
  confirmSpec(ws, 'demo');
  confirmDirection(ws, 'demo', 1);
  confirmTasks(ws, 'demo');
  confirmWireframes(ws, 'demo');
  // Put the workspace back into the eight-stage layout: published versions and
  // the solution's copy hold rules and look together, the direction holds the
  // visual direction and the solution's tokens, and the prototype is under way.
  const v1 = path.join(ws.root, 'design-system', 'versions', 'v1');
  fs.rmSync(v1, { recursive: true });
  writeWholeSystem(v1, 'demo');
  fs.rmSync(path.join(ws.root, SYS('demo')), { recursive: true });
  writeWholeSystem(path.join(ws.root, SYS('demo')), 'demo');
  fs.rmSync(path.join(ws.root, 'demo/design/visual'), { recursive: true, force: true });
  ws.write('demo/design/direction/visual.md', '# Visual direction\n');
  ws.write('demo/design/direction/tokens.json', { color: { highlight: '#fde047' } });
  ws.write('demo/design/direction/system-lock.json', { version: 1, digest: 'digest-of-the-whole-copy' });
  const profile = path.join(ws.root, 'profile.md');
  fs.writeFileSync(profile, fs.readFileSync(profile, 'utf8').replace('Tone of voice: open', 'Tone of voice: plain and direct'));
  const state = ws.read('demo/state.json');
  delete state.stages['visual-system'];
  delete state.accepted_words; // a state from before confirmations were checked against the user's messages
  state.stages.prototype = { ...state.stages.prototype, status: 'in_progress', round: 1 };
  ws.write('demo/state.json', state);
  ws.fromElsewhere();

  const rows = JSON.parse(ws.must('status', 'demo', '--json'))[0].stages;
  assert.deepEqual(rows.slice(0, 4).map((r) => r.valid), [true, true, true, true], 'direction, tasks and wireframes stand');
  assert.equal(rows[4].id, 'visual-system');
  assert.equal(rows[4].status, 'pending');
  assert.equal(rows[5].status, 'stale', 'the prototype runs again after the new stage');

  // The look moved out of the direction, with the visual direction and the solution's tokens.
  assert.equal(fs.existsSync(path.join(ws.root, SYS('demo'), 'tokens.json')), false);
  assert.equal(ws.read(`${SYS('demo')}/system.json`).brand.colours, undefined);
  assert.equal(ws.read(`${LOOK('demo')}/look.json`).brand.colours.value, 'blue and white');
  assert.equal(ws.read(`${LOOK('demo')}/tokens.json`).color.primary, '#1d4ed8');
  assert.ok(fs.existsSync(path.join(ws.root, 'demo/design/visual/visual.md')));
  assert.equal(ws.read('demo/design/visual/tokens.json').color.highlight, '#fde047');
  assert.equal(ws.read('design-system/versions/v1/look/look.json').version, 1);
  assert.equal(ws.read('demo/design/visual/system-lock.json').version, 1);

  // The new stage starts from the look the solution already had, and publishes nothing new.
  const next = nextOf(ws, 'demo');
  assert.equal(next.stage, 'visual-system');
  assert.match(next.instruction, /already has a look/);
  assert.match(ws.must('begin', 'demo', 'visual-system'), /was written before the design system had its six layers[^]*tokens\.json \(every value is now a primitive, and every name a semantic token that points at it/);
  // Every name the flat tokens had stays, so nothing generated from them changes its name.
  const moved = ws.read(`${LOOK('demo')}/tokens.json`);
  assert.equal(moved.primitive.color.primary, '#1d4ed8');
  assert.equal(moved.semantic.color.primary.value, '{primitive.color.primary}');
  assert.equal(moved.semantic.color.highlight.value, '{primitive.color.highlight}', 'the solution\'s own token is a token of the system now');
  assert.ok(!fs.existsSync(path.join(ws.root, 'demo/design/visual/tokens.json')), 'and its own file is gone');
  // The phase cannot be handed in on the old look alone: the steps of the design system are built on it.
  ws.plain = true;
  assert.match(ws.run('submit', 'demo', 'visual-system').out, /REFUSED[^]*Step 3 of 6 \(Component list\) is not confirmed/);
  // The Head of Design builds them, keeping every token the old look had and saying what each is for.
  const said = (t) => ({ ...t, foundation: 'colour', means: 'A colour the earlier look already had.', use_when: 'Where the earlier screens used it.', never_when: 'For anything new: the tokens made for this look serve that.' });
  const kept = { color: { primary: said(moved.semantic.color.primary), highlight: said(moved.semantic.color.highlight) }, space: { 1: { ...said(moved.semantic.space[1]), foundation: 'spacing' } } };
  const tokens = { primitive: { ...F.TOKENS.primitive, color: moved.primitive.color, space: moved.primitive.space }, semantic: { ...F.TOKENS.semantic, color: { ...F.TOKENS.semantic.color, ...kept.color }, space: { ...F.TOKENS.semantic.space, ...kept.space } }, component: F.TOKENS.component };
  writeLook(ws, 'demo', 2, { tokens });
  // A token the published look held stays, used here or not: another product may use it. The solution's own token that nothing uses is taken out.
  assert.throws(() => passSteps(ws, 'demo'), /Step 6 of 6[^]*These tokens are used by no component, serve no meaning and arrange nothing: semantic\.color\.highlight\./);
  delete tokens.semantic.color.highlight;
  delete tokens.primitive.color.highlight;
  writeLook(ws, 'demo', 2, { tokens });
  passSteps(ws, 'demo');
  assert.match(ws.must('submit', 'demo', 'visual-system'), /becomes version 2/);
  assert.match(passAndConfirm(ws, 'demo', 'visual-system'), /version 2 is published \(it only adds/);
  assert.equal(nextOf(ws, 'demo').stage, 'prototype');
  assert.deepEqual(ws.read('design-system/index.json').versions.map((v) => v.version), [1, 2]);
});

test('message wording is written with the wireframes, and tokens and wording are generated', () => {
  const ws = workspace();
  ws.must('init', 'demo', '--name', 'Demo');
  confirmSpec(ws, 'demo');
  confirmDirection(ws, 'demo', 1);
  confirmTasks(ws, 'demo');

  // Wireframes: every message needs its wording in every language.
  ws.must('begin', 'demo', 'wireframes');
  ws.write('demo/design/wireframes/index.html', '<!doctype html><title>wireframes</title>');
  writeTexts(ws, 'demo', 3);
  let r = ws.run('submit', 'demo', 'wireframes');
  assert.ok(!r.ok);
  assert.match(r.out, /Message MSG-04 has no wording in "en"/);
  writeTexts(ws, 'demo');
  const extra = ws.read('demo/design/wireframes/messages.json');
  extra.messages['MSG-77'] = { en: 'Not in the catalog.' };
  ws.write('demo/design/wireframes/messages.json', extra);
  assert.match(ws.run('submit', 'demo', 'wireframes').out, /words MSG-77, which the catalog/);
  writeTexts(ws, 'demo');
  ws.must('submit', 'demo', 'wireframes');
  passAndConfirm(ws, 'demo', 'wireframes');
  // The wording file does not count as a screen showing the message.
  assert.equal(JSON.parse(ws.must('trace', 'demo', '--json')).gaps.wireframes.messages.length, ALL_COVERS.length);

  // Prototype: a token file of its own is refused, and the generated files are the orchestrator's, whatever stood there.
  confirmVisual(ws, 'demo', 2);
  ws.must('begin', 'demo', 'prototype');
  put(ws, 'demo', F.prototypeFiles());
  ws.write('demo/design/usability-test.md', '# Test\n');
  ws.write('demo/design/prototype/tokens.json', { color: { highlight: '#fde047' } });
  assert.match(ws.run('submit', 'demo', 'prototype').out, /REFUSED: design\/prototype\/tokens\.json adds tokens for the prototype alone\. Every look value comes from the design system/);
  fs.rmSync(path.join(ws.root, 'demo/design/prototype/tokens.json'));
  ws.write('demo/design/prototype/tokens.css', ':root { --color-action: red; }');
  assert.match(ws.must('generate', 'demo'), /Wrote design\/prototype\/tokens\.css/);
  const css = fs.readFileSync(path.join(ws.root, 'demo/design/prototype/tokens.css'), 'utf8');
  assert.match(css, /--color-action: var\(--primitive-blue-700\);/);
  assert.match(css, /--primitive-blue-700: #1d4ed8;/);
  // A hand-edited copy does not survive the hand-in: the orchestrator writes it again before it reads the prototype.
  ws.write('demo/design/prototype/tokens.css', ':root { --color-action: red; }');
  ws.must('submit', 'demo', 'prototype');
  assert.equal(fs.readFileSync(path.join(ws.root, 'demo/design/prototype/tokens.css'), 'utf8'), css);
  passAndConfirm(ws, 'demo', 'prototype');

  // Architecture: the build plan names where both generated files go.
  ws.must('begin', 'demo', 'architecture');
  ws.write('demo/architecture/architecture.md', '# Architecture\n');
  ws.write('demo/architecture/data-model.md', '# Data\n');
  const spec = ws.read('demo/spec.json');
  const ids = [];
  for (const w of spec.workflows) for (const st of w.steps) ids.push(st.id);
  for (const key of ['rules', 'records', 'exceptions']) for (const x of spec[key]) ids.push(x.id);
  for (const e of spec.entities) for (const t of e.transitions || []) ids.push(t.id);
  ids.push(RISK.id);
  const plan = { risks: [RISK], stack: 'node', code_paths: ['app'], test_paths: ['tests'], test_command: 'node --test', run_command: 'node app/main.js', setup_command: 'node -e 0', deploy_guide: 'app/DEPLOY.md', tokens_path: 'app/tokens.css', slices: [{ id: 'SL-01', name: 'all', covers: ids, depends_on: [], done_when: 'done' }], not_in_code: [] };
  ws.write('demo/architecture/build-plan.json', plan);
  assert.match(ws.run('submit', 'demo', 'architecture').out, /"messages_path" must name/);
  assert.match(ws.run('submit', 'demo', 'architecture').out, /"settings_path" must name/, 'the spec has settings, so the plan names the file that holds them');
  ws.write('demo/architecture/build-plan.json', { ...plan, messages_path: 'app/messages.json', settings_path: 'app/settings.json' });
  // What "ready to release" means is decided for this product, in the plan.
  assert.match(ws.run('submit', 'demo', 'architecture').out, /The build plan has no "release"[\s\S]*reaches_users: Where do the people who use it get it/);
  const full = { ...plan, messages_path: 'app/messages.json', settings_path: 'app/settings.json' };
  ws.write('demo/architecture/build-plan.json', { ...full, release: { ...RELEASE, answers: { ...RELEASE.answers, when_it_fails: { applies: false } } } });
  assert.match(ws.run('submit', 'demo', 'architecture').out, /"release\.answers\.when_it_fails" is not answered for this product/, 'a question that does not apply says why');
  const released = { ...full, release: { ...RELEASE, answers: { ...RELEASE.answers, when_it_fails: { applies: false, why: 'It runs only while its one user looks at it, and they see it stop.' } } } };
  ws.write('demo/architecture/build-plan.json', released);
  // What lets the orchestrator check the product itself: how each test reports, where the interface lives and how it is opened, and which slice builds each place.
  r = ws.run('submit', 'demo', 'architecture');
  assert.match(r.out, /"test_report" says how the test command reports each single test/);
  assert.match(r.out, /The build plan has no "interface"/);
  assert.match(r.out, /No slice builds place PL-01/);
  const checked = { ...released, test_report: { format: 'tap' }, slices: [{ ...plan.slices[0], places: ['PL-01'] }] };
  ws.write('demo/architecture/build-plan.json', { ...checked, test_report: { format: 'junit' }, interface: { ...F.PLAN_INTERFACE, components: 'lib/ui', open: { kind: 'terminal', openers: 'app/openers.json' } } });
  r = ws.run('submit', 'demo', 'architecture');
  assert.match(r.out, /"test_report" with the format "junit" names the file the test command writes/);
  assert.match(r.out, /"interface\.components" \("lib\/ui"\) must be a folder inside one of the interface paths/);
  assert.match(r.out, /"interface\.open\.kind" is "terminal", and the design direction says the product is read as "browser"/);
  assert.match(r.out, /"interface\.open\.openers" \("app\/openers\.json"\) must be a file inside one of the test_paths: the QA Engineer writes it/);
  ws.write('demo/architecture/build-plan.json', { ...checked, interface: F.PLAN_INTERFACE });
  ws.must('submit', 'demo', 'architecture');
  passAndConfirm(ws, 'demo', 'architecture');

  // Build: interface code that is not built from the design system is refused at the hand-in of the sprint.
  ws.must('begin', 'demo', 'build');
  const project = (rel, content) => { const f = path.join(ws.dir, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, content); };
  project('app/DEPLOY.md', 'Deployment guide. '.repeat(30));
  project('app/main.js', ids.map((id) => `// ${id}`).join('\n') + '\n');
  project('tests/main.test.js', ids.map((id) => `// ${id}`).join('\n') + '\n');
  ws.write('demo/reports/build/sprints/SL-01/builder-r1.md', BUILDER_REPORT('SL-01'));
  writeBreaks(ws, 'demo');
  r = ws.run('sprint', 'demo', 'submit');
  assert.match(r.out, /cannot be handed in: the interface code does not follow the design system\.[^]*The component "button" is built nowhere in the components folder, and marks of the wireframes resolve to it\.[^]*Mark MK-01 \(action "ask-leave"\) stands nowhere in the interface code/);
  // The generated files are written by the orchestrator at every hand-in: nobody has to remember to.
  for (const [rel, content] of Object.entries(F.productFiles())) project(rel, content);
  project('app/messages.json', JSON.stringify({ messages: { 'MSG-02': { en: 'Retyped by hand.' } } }));
  passSprints(ws, 'demo');
  const generated = JSON.parse(fs.readFileSync(path.join(ws.dir, 'app/messages.json'), 'utf8'));
  assert.equal(generated.messages['MSG-02'].en, 'Wording of MSG-02.');
  assert.deepEqual(generated.languages, ['en']);
  assert.match(fs.readFileSync(path.join(ws.dir, 'app/tokens.css'), 'utf8'), /--color-action: var\(--primitive-blue-700\);/);
  assert.match(fs.readFileSync(path.join(ws.dir, 'app/components.css'), 'utf8'), /\[data-ds="button"\]/);
  ws.must('submit', 'demo', 'build');
  // The generated file does not count as the code using a message.
  assert.ok(JSON.parse(ws.must('trace', 'demo', '--json')).gaps.build.messages_not_in_code.includes(msgId(ALL_COVERS.length - 1)));
});

test('after a failed round, auditors who passed are carried, except the domain guardian', () => {
  const ws = workspace();
  ws.must('init', 'demo', '--name', 'Demo');
  confirmSpec(ws, 'demo');
  confirmDirection(ws, 'demo', 1);
  confirmTasks(ws, 'demo');
  ws.must('begin', 'demo', 'wireframes');
  ws.write('demo/design/wireframes/index.html', '<!doctype html><title>wireframes</title>');
  writeTexts(ws, 'demo');
  ws.must('submit', 'demo', 'wireframes');
  record(ws, 'demo', 'wireframes', 'design-auditor');
  record(ws, 'demo', 'wireframes', 'domain-guardian');
  assert.match(record(ws, 'demo', 'wireframes', 'usability-auditor', 'fail'), /These audit again: usability-auditor, domain-guardian\./);

  ws.write('demo/design/wireframes/index.html', '<!doctype html><title>wireframes, fixed</title>');
  assert.match(ws.must('submit', 'demo', 'wireframes'), /carried, not audited again: design-auditor/);
  const next = nextOf(ws, 'demo');
  assert.deepEqual(next.waiting, ['usability-auditor', 'domain-guardian']);
  assert.deepEqual(next.carried, ['design-auditor']);
  record(ws, 'demo', 'wireframes', 'usability-auditor');
  record(ws, 'demo', 'wireframes', 'domain-guardian');
  assert.equal(nextOf(ws, 'demo').action, 'confirm');

  // A change the user asks for starts a fresh round: everyone audits.
  ws.must('begin', 'demo', 'wireframes');
  ws.must('submit', 'demo', 'wireframes');
  assert.equal(nextOf(ws, 'demo').waiting.length, 3);
});

test('the rollout needs a guide for every human actor', () => {
  const ws = workspace();
  ws.must('init', 'demo', '--name', 'Demo');
  fs.copyFileSync(EXAMPLE_SPEC, path.join(ws.root, 'demo', 'spec.json'));
  ws.write('demo/rollout/guides/front-desk.md', '# Guide for A-01\n');
  const trace = JSON.parse(ws.must('trace', 'demo', '--json'));
  assert.deepEqual(trace.gaps.rollout.actors_without_guide, ['A-02', 'A-03']);
});

test('an audit is read from the auditor\'s report, not from the command', () => {
  const ws = workspace();
  ws.must('init', 'demo', '--name', 'Demo');
  confirmSpec(ws, 'demo');
  ws.must('begin', 'demo', 'design-direction');
  writeRules(ws, 'demo', 1);
  writeDirection(ws, 'demo');
  ws.must('submit', 'demo', 'design-direction');
  const auditors = nextOf(ws, 'demo').waiting;
  const [first, second] = auditors;
  const file = `reports/design-direction/${first}-r1.md`;
  const audit = (...extra) => ws.run('audit', 'demo', 'design-direction', '--agent', first, '--report', file, ...extra);

  // The report fails the stage. Saying "pass" on the command changes nothing.
  ws.write(`demo/${file}`, REPORT('design-direction', first, 'fail'));
  let r = audit('--verdict', 'pass', '--blocking', '0', '--major', '0', '--minor', '0');
  assert.ok(!r.ok);
  assert.match(r.out, /--verdict pass \(the report says fail\)/);
  assert.match(r.out, /--blocking 0 \(the report says 1\)/);

  // A report whose numbers hide a finding it lists is refused.
  ws.write(`demo/${file}`, REPORT('design-direction', first, 'fail').replace('Verdict: fail\nFindings: 1 blocking', 'Verdict: pass\nFindings: 0 blocking'));
  r = audit();
  assert.ok(!r.ok);
  assert.match(r.out, /states 0 blocking finding\(s\) but lists 1/);

  // A report without the two lines, or written by somebody else, is refused.
  ws.write(`demo/${file}`, `# design-direction audit by ${first}, round 1\n\nAll good.\n${FILLER}\n`);
  assert.match(audit().out, /has no line "Verdict:/);
  ws.write(`demo/${file}`, REPORT('design-direction', second));
  assert.match(audit().out, new RegExp(`written by "${second}", not by "${first}"`));

  // With nothing but the agent and the report, the report's verdict is recorded.
  ws.write(`demo/${file}`, REPORT('design-direction', first, 'fail'));
  assert.match(audit().out, new RegExp(`${first} says fail`));
  const entry = ws.read('demo/state.json').stages['design-direction'].audits.find((a) => a.agent === first);
  assert.equal(entry.verdict, 'fail');
  assert.equal(entry.blocking, 1);
  assert.equal(entry.summary, 'The refusal has no way out');
  // The count of what the checks found has it too, once: the refused reports are not counted.
  const mine = JSON.parse(ws.must('costs', 'demo', '--json')).checkers.filter((x) => x.agent === first && x.phase === 'design-direction');
  assert.deepEqual(mine.map((x) => [x.sent_back, x.blocking]), [[1, 1]]);
});

test('a confirmation must quote what the user wrote after the audits passed', () => {
  const ws = workspace();
  ws.must('init', 'demo', '--name', 'Demo');
  fs.copyFileSync(EXAMPLE_SPEC, path.join(ws.root, 'demo', 'spec.json'));
  ws.guard('edit', { tool_input: { file_path: path.join(ws.root, 'demo', 'spec.json') } }); // hooks are running
  const example = JSON.parse(fs.readFileSync(EXAMPLE_SPEC, 'utf8'));
  for (const words of [example.goal.confirmed_words, ...example.assumptions.map((a) => a.confirmed_words)]) ws.say(words); // what the spec records as confirmed
  ws.guard('prompt', { prompt: 'Yes, go ahead and start.' }); // written before anything was audited
  ws.must('begin', 'demo', 'spec');
  ws.must('submit', 'demo', 'spec');
  for (const agent of nextOf(ws, 'demo').waiting) record(ws, 'demo', 'spec', agent);
  const confirm = (words) => ws.run('confirm', 'demo', 'spec', '--by', 'Tester', '--words', words);

  // An earlier yes does not count, and neither do the lead's own words.
  assert.match(confirm('Yes, go ahead').out, /has not written since/);
  ws.guard('prompt', { prompt: 'What does the second rule mean for\nthe night shift?' });
  let r = confirm('Yes, go ahead');
  assert.ok(!r.ok);
  assert.match(r.out, /must quote the user's own message/);
  assert.match(r.out, /Their latest message reads: "What does the second rule mean for the night shift\?"/);
  assert.ok(!confirm('Yes').ok);

  // Their real answer is accepted, quoted in part, whatever the punctuation.
  ws.guard('prompt', { prompt: 'Thanks. “Yes — I confirm the spec.” Carry on.' });
  assert.ok(!confirm('Yes, I confirm everything').ok);
  r = confirm('yes, I confirm the spec');
  assert.ok(r.ok, r.out);
  assert.equal(ws.read('demo/state.json').stages.spec.confirmed.message_turn, 6);

  // The record of what the user wrote belongs to the orchestrator.
  assert.ok(denied(ws.guard('edit', { tool_input: { file_path: path.join(ws.root, '.messages.json') } })));
});
