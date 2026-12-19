// Tests for the orchestrator and the hook guard. Run from the plugin root:
//   node --test tests/
// No dependencies beyond Node itself (18 or later).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const PLUGIN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FACTORY = path.join(PLUGIN, 'scripts', 'factory.mjs');
const GUARD = path.join(PLUGIN, 'scripts', 'guard.mjs');
const EXAMPLE_SPEC = path.join(PLUGIN, 'skills', 'process-spec', 'reference', 'example-spec.json');

function workspace() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-test-'));
  const run = (...args) => {
    const r = spawnSync(process.execPath, [FACTORY, ...args], { cwd: dir, encoding: 'utf8' });
    return { ok: r.status === 0, out: r.stdout + r.stderr };
  };
  const must = (...args) => {
    const r = run(...args);
    assert.ok(r.ok, `factory ${args.join(' ')} failed:\n${r.out}`);
    return r.out;
  };
  const guard = (mode, input) => {
    const r = spawnSync(process.execPath, [GUARD, mode], { cwd: dir, input: JSON.stringify({ cwd: dir, ...input }), encoding: 'utf8' });
    return r.stdout;
  };
  const root = path.join(dir, 'factory');
  const write = (rel, content) => {
    const file = path.join(root, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content, null, 2));
  };
  const read = (rel) => JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8'));
  return { dir, root, run, must, guard, write, read };
}

const FILLER = 'Every criterion of the checklist was checked against the files with evidence. '.repeat(4);
const REPORT = (stage, agent, verdict = 'pass') => (verdict === 'pass'
  ? `# ${stage} audit by ${agent}, round 1\n\nVerdict: pass\nFindings: 0 blocking, 0 major, 0 minor\n\n## Checked\n${FILLER}\n`
  : `# ${stage} audit by ${agent}, round 1\n\nVerdict: ${verdict}\nFindings: 1 blocking, 0 major, 0 minor\n\n## Checked\n${FILLER}\n\n## Findings\n\n### F-1 (blocking) The refusal has no way out\n${FILLER}\n`);

// Records one auditor's audit. The verdict and counts are in the report.
function record(ws, slug, stage, agent, verdict = 'pass') {
  ws.write(`${slug}/reports/${stage}/${agent}-r1.md`, REPORT(stage, agent, verdict));
  return ws.must('audit', slug, stage, '--agent', agent, '--report', `reports/${stage}/${agent}-r1.md`);
}

// Passes every auditor of the current round and records the user's yes.
function passAndConfirm(ws, slug, stage) {
  const next = JSON.parse(ws.must('next', slug, '--json'));
  assert.equal(next.action, 'audit', `expected audits for ${stage}, got ${next.action}`);
  for (const agent of next.waiting) record(ws, slug, stage, agent);
  ws.guard('prompt', { prompt: 'I looked at it. Yes, confirmed.' }); // the user writes
  return ws.must('confirm', slug, stage, '--by', 'Tester', '--words', 'Yes, confirmed.');
}

function confirmSpec(ws, slug) {
  fs.copyFileSync(EXAMPLE_SPEC, path.join(ws.root, slug, 'spec.json'));
  ws.must('begin', slug, 'spec');
  ws.must('submit', slug, 'spec');
  passAndConfirm(ws, slug, 'spec');
}

const SYS = (slug) => `${slug}/design/direction/system`;
const LOOK = (slug) => `${slug}/design/visual/system`;
const changelog = (slug, version) => [{ version, solution: slug, summary: `version ${version}` }];

// Writes the rules of the design system into the solution's own copy.
function writeRules(ws, slug, version = 1, { patterns } = {}) {
  ws.write(`${SYS(slug)}/system.json`, {
    version,
    brand: {
      name: { value: 'Demo', source: 'profile.md' },
      tone: { value: 'plain and direct', source: 'assumption', confirmed_words: 'Yes, plain and direct is right.' },
    },
    interface_languages: ['en'],
    changelog: changelog(slug, version),
  });
  ws.write(`${SYS(slug)}/patterns.md`, patterns || '# Patterns\n\n## Refused action\nSay what happened, then what to do.\n');
  ws.write(`${SYS(slug)}/content-guide.md`, '# Content guide\n\n## Voice\nPlain and direct.\n');
}

// Writes the look of the design system into the solution's own copy.
function writeLook(ws, slug, version = 2, { tokens, components } = {}) {
  ws.write(`${LOOK(slug)}/look.json`, {
    version,
    brand: {
      logo: { value: 'none', source: 'profile.md' },
      colours: { value: 'blue and white', source: 'profile.md' },
      typefaces: { value: 'system default', source: 'assumption', confirmed_words: 'Yes, the default typeface is fine.' },
    },
    changelog: changelog(slug, version),
  });
  ws.write(`${LOOK(slug)}/tokens.json`, tokens || { color: { primary: '#1d4ed8' }, space: { 1: '4px' } });
  ws.write(`${LOOK(slug)}/components.md`, components || '# Components\n\n## Button\nThe one way to act.\n');
  ws.write(`${LOOK(slug)}/preview/index.html`, '<!doctype html><title>preview</title>');
}

const ALL_COVERS = [['R-01'], ['R-02'], ['R-03'], ['R-04'], ['R-05'], ['EX-01'], ['EX-02'], ['EX-03'], ['EX-04']];
const msgId = (i) => `MSG-${String(i + 1).padStart(2, '0')}`;

function writeDirection(ws, slug, { messages } = {}) {
  for (const f of ['interaction.md', 'content-guide.md']) ws.write(`${slug}/design/direction/${f}`, `# ${f}\n`);
  ws.write(`${slug}/design/direction/messages.json`, {
    languages: ['en'],
    messages: (messages || ALL_COVERS).map((covers, i) => ({ id: msgId(i), covers, says: 'What happened and what to do.' })),
  });
}

// Takes a solution with a confirmed spec through a confirmed design direction.
// With a version, it writes rules of its own; without, it keeps what begin put there.
function confirmDirection(ws, slug, version, extra) {
  ws.must('begin', slug, 'design-direction');
  if (version) writeRules(ws, slug, version, extra);
  writeDirection(ws, slug);
  ws.must('submit', slug, 'design-direction');
  return passAndConfirm(ws, slug, 'design-direction');
}

// Takes a solution with confirmed wireframes through a confirmed visual design system.
function confirmVisual(ws, slug, version, extra) {
  ws.must('begin', slug, 'visual-system');
  if (version) writeLook(ws, slug, version, extra);
  ws.write(`${slug}/design/visual/visual.md`, '# Visual direction\n\n| Component | Used on |\n| --- | --- |\n| Button | every screen |\n');
  ws.must('submit', slug, 'visual-system');
  return passAndConfirm(ws, slug, 'visual-system');
}

function confirmTasks(ws, slug) {
  ws.must('begin', slug, 'tasks');
  ws.write(`${slug}/design/tasks.md`, '# Tasks\n');
  ws.write(`${slug}/design/information-architecture.md`, '# IA\n');
  ws.must('submit', slug, 'tasks');
  passAndConfirm(ws, slug, 'tasks');
}

function writeTexts(ws, slug, n = ALL_COVERS.length) {
  ws.write(`${slug}/design/wireframes/messages.json`, { messages: Object.fromEntries(Array.from({ length: n }, (_, i) => [msgId(i), { en: `Wording of ${msgId(i)}.` }])) });
}

function confirmWireframes(ws, slug) {
  ws.must('begin', slug, 'wireframes');
  ws.write(`${slug}/design/wireframes/index.html`, '<!doctype html><title>wireframes</title>');
  writeTexts(ws, slug);
  ws.must('submit', slug, 'wireframes');
  passAndConfirm(ws, slug, 'wireframes');
}

const nextOf = (ws, slug) => JSON.parse(ws.must('next', slug, '--json'));
const denied = (out) => /"permissionDecision":"deny"/.test(out);

test('the pipeline has nine stages, with the visual design system between wireframes and prototype', () => {
  const ws = workspace();
  const out = ws.must('stages');
  const ids = out.trim().split('\n').map((l) => l.split(/\s+/)[0]);
  assert.deepEqual(ids, ['spec', 'design-direction', 'tasks', 'wireframes', 'visual-system', 'prototype', 'architecture', 'build', 'rollout']);
  assert.match(out, /design-direction .*Maker: design-lead\. Auditors: design-auditor, usability-auditor, domain-guardian\./);
  assert.match(out, /visual-system .*Maker: design-lead\. Auditors: design-auditor, usability-auditor, domain-guardian\./);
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
  assert.equal(ws.guard('edit', { tool_input: { file_path: path.join(ws.root, SYS('demo'), 'patterns.md') } }), '');
  assert.ok(denied(ws.guard('edit', { tool_input: { file_path: path.join(ws.root, 'design-system', 'versions', 'v1', 'rules', 'patterns.md') } })));
  assert.ok(denied(ws.guard('edit', { tool_input: { file_path: path.join(ws.root, LOOK('demo'), 'tokens.json') } })));

  // The empty template (version 0) is refused.
  writeDirection(ws, 'demo');
  let r = ws.run('submit', 'demo', 'design-direction');
  assert.ok(!r.ok);
  assert.match(r.out, /version/);

  // An unconfirmed assumption about the tone is refused. The look's brand facts are not asked for here.
  writeRules(ws, 'demo');
  const sys = ws.read(`${SYS('demo')}/system.json`);
  delete sys.brand.tone.confirmed_words;
  ws.write(`${SYS('demo')}/system.json`, sys);
  r = ws.run('submit', 'demo', 'design-direction');
  assert.ok(!r.ok);
  assert.match(r.out, /ASK USER brand tone/);
  assert.doesNotMatch(r.out, /colours|logo|typefaces/);

  // A refusing rule without its message is refused.
  writeRules(ws, 'demo');
  writeDirection(ws, 'demo', { messages: [['R-01'], ['EX-01'], ['EX-02'], ['EX-03'], ['EX-04']] });
  r = ws.run('submit', 'demo', 'design-direction');
  assert.ok(!r.ok);
  assert.match(r.out, /rules without message: R-02, R-03, R-04, R-05/);

  // First rules that claim to be version 2 are refused.
  writeDirection(ws, 'demo');
  writeRules(ws, 'demo', 2);
  r = ws.run('submit', 'demo', 'design-direction');
  assert.ok(!r.ok);
  assert.match(r.out, /Set "version" to 1/);

  // The orchestrator writes the pin and publishes on the user's yes.
  writeRules(ws, 'demo');
  assert.match(ws.must('submit', 'demo', 'design-direction'), /becomes version 1/);
  assert.equal(ws.read('demo/design/direction/system-lock.json').version, 1);
  assert.equal(fs.existsSync(path.join(ws.root, 'design-system', 'versions', 'v1')), false, 'nothing is published before the user confirms');
  assert.match(passAndConfirm(ws, 'demo', 'design-direction'), /version 1 is published/);
  assert.equal(ws.read('design-system/versions/v1/rules/system.json').version, 1);
  assert.equal(ws.read('design-system/versions/v1/look/look.json').version, 0, 'version 1 has no look yet');
  assert.equal(ws.read('design-system/index.json').versions[0].kind, 'first');
  assert.equal(nextOf(ws, 'demo').stage, 'tasks');
  assert.ok(denied(ws.guard('edit', { tool_input: { file_path: path.join(ws.root, SYS('demo'), 'patterns.md') } })), 'the copy is locked with its stage');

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
  assert.ok(denied(ws.guard('edit', { tool_input: { file_path: path.join(ws.root, SYS('demo'), 'patterns.md') } })), 'the rules stay locked');

  // The empty template is refused.
  ws.write('demo/design/visual/visual.md', '# Visual direction\n');
  let r = ws.run('submit', 'demo', 'visual-system');
  assert.ok(!r.ok);
  assert.match(r.out, /still the empty template/);

  // An unconfirmed assumption about a brand fact of the look is refused.
  writeLook(ws, 'demo');
  const look = ws.read(`${LOOK('demo')}/look.json`);
  delete look.brand.typefaces.confirmed_words;
  ws.write(`${LOOK('demo')}/look.json`, look);
  r = ws.run('submit', 'demo', 'visual-system');
  assert.ok(!r.ok);
  assert.match(r.out, /ASK USER brand typefaces/);

  // The first look is version 2: version 1 was the rules.
  writeLook(ws, 'demo', 1);
  assert.match(ws.run('submit', 'demo', 'visual-system').out, /Set "version" to 2/);
  writeLook(ws, 'demo');
  assert.match(ws.must('submit', 'demo', 'visual-system'), /becomes version 2/);
  assert.equal(ws.read('demo/design/visual/system-lock.json').version, 2);
  assert.match(passAndConfirm(ws, 'demo', 'visual-system'), /version 2 is published \(it only adds/);
  assert.equal(ws.read('design-system/versions/v2/look/tokens.json').color.primary, '#1d4ed8');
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
  writeRules(ws, 'two', 2, { patterns: '# Patterns\n\n## Refused action\nSay what happened, then what to do.\n\n## Working offline\nKeep what was typed.\n' });
  writeDirection(ws, 'two');
  assert.equal(nextOf(ws, 'one').action, 'work');
  ws.must('submit', 'two', 'design-direction');
  assert.equal(nextOf(ws, 'one').action, 'work');

  // Published as additive: One is still not interrupted, and keeps its own files.
  assert.match(passAndConfirm(ws, 'two', 'design-direction'), /version 2 is published \(it only adds/);
  assert.equal(ws.read('design-system/index.json').versions[1].kind, 'additive');
  assert.equal(nextOf(ws, 'one').action, 'work');
  assert.doesNotMatch(fs.readFileSync(path.join(ws.root, SYS('one'), 'patterns.md'), 'utf8'), /Working offline/);
  assert.match(ws.must('system'), /one: rules version 1 \(older; version 2 only adds to it\)/);
});

test('a version that changes the look asks the user, and adopting it reruns from the prototype', () => {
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
  writeLook(ws, 'two', 3, { tokens: { color: { primary: '#b91c1c' }, space: { 1: '4px' } } });
  ws.write('two/design/visual/visual.md', '# Visual direction\n');
  ws.must('submit', 'two', 'visual-system');
  assert.match(passAndConfirm(ws, 'two', 'visual-system'), /their user decides to adopt it or keep their version: one/);

  let next = nextOf(ws, 'one');
  assert.equal(next.action, 'design-system-changed');
  assert.match(next.instruction, /token color\.primary changed/);
  assert.match(next.instruction, /from the prototype stage on/);
  assert.match(ws.run('submit', 'one', 'prototype').out, /Design system version 3 is published/, 'the refusal says what is going on');

  // Neither choice can be recorded before the user has written.
  assert.match(ws.run('keep-pin', 'one', '--by', 'T', '--words', 'keep').out, /has not written since/);
  assert.match(ws.run('adopt', 'one', '--by', 'T', '--words', 'adopt').out, /has not written since/);

  // Keeping: One goes on, on its own copy of version 2.
  ws.guard('prompt', { prompt: 'No change for now. Stay on version 2.' });
  ws.must('keep-pin', 'one', '--by', 'Tester', '--words', 'Stay on version 2.');
  assert.equal(nextOf(ws, 'one').stage, 'prototype');
  assert.equal(ws.read(`${LOOK('one')}/tokens.json`).color.primary, '#1d4ed8');
  assert.match(ws.must('system'), /one: rules version \d \(current\); look version 2 \(older, kept by the user\)/);

  // Adopting later: everything up to the visual design system stands, the prototype runs again.
  assert.match(ws.run('adopt', 'one', '--by', 'Tester', '--words', 'Take version 3.').out, /must quote the user's own message/, 'words the user did not write are refused');
  ws.guard('prompt', { prompt: 'OK, take version 3.' });
  assert.match(ws.must('adopt', 'one', '--by', 'Tester', '--words', 'Take version 3.'), /from the prototype on/);
  assert.equal(ws.read(`${LOOK('one')}/tokens.json`).color.primary, '#b91c1c');
  assert.equal(ws.read('one/design/visual/system-lock.json').version, 3);
  assert.equal(ws.read('one/design/direction/system-lock.json').version, 1, 'the rules were not touched');
  const rows = JSON.parse(ws.must('status', 'one', '--json'))[0].stages;
  assert.deepEqual(rows.slice(0, 5).map((r) => r.valid), [true, true, true, true, true]);
  assert.equal(rows[5].status, 'stale');
  next = nextOf(ws, 'one');
  assert.equal(next.stage, 'prototype');
  assert.equal(next.action, 'begin');
});

test('a version that changes patterns reopens the design direction on adopting', () => {
  const ws = workspace();
  ws.must('init', 'one', '--name', 'One');
  ws.must('init', 'two', '--name', 'Two');
  for (const slug of ['one', 'two']) confirmSpec(ws, slug);
  confirmDirection(ws, 'one', 1);
  confirmTasks(ws, 'one');
  ws.must('begin', 'two', 'design-direction');
  writeRules(ws, 'two', 2, { patterns: '# Patterns\n\n## Refused action\nA different rule.\n' });
  writeDirection(ws, 'two');
  ws.must('submit', 'two', 'design-direction');
  passAndConfirm(ws, 'two', 'design-direction');
  assert.match(nextOf(ws, 'one').instruction, /from the design direction on/);
  ws.guard('prompt', { prompt: 'Take it.' });
  assert.match(ws.must('adopt', 'one', '--by', 'Tester', '--words', 'Take it.'), /design-direction > tasks/);
  const next = nextOf(ws, 'one');
  assert.equal(next.stage, 'design-direction');
  assert.equal(next.action, 'work');
  assert.match(fs.readFileSync(path.join(ws.root, SYS('one'), 'patterns.md'), 'utf8'), /A different rule/, 'the copy now holds version 2');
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
    writeRules(ws, slug, 2, { patterns: `# Patterns\n\n## Refused action\nSay what happened, then what to do.\n\n## ${slug}\nNew.\n` });
    writeDirection(ws, slug);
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
  assert.match(r.out, /Set "version" to 3/);
  assert.match(r.out, /published by "two"/);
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
  ws.write('old/design/prototype/index.html', '<!doctype html><title>confirmed earlier</title>');
  fs.rmSync(path.join(ws.root, 'design-system'), { recursive: true });
  ws.write('profile.md', '# Factory profile\n\n- Stack: PHP\n');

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
  const state = ws.read('demo/state.json');
  delete state.stages['visual-system'];
  state.stages.prototype = { ...state.stages.prototype, status: 'in_progress', round: 1 };
  ws.write('demo/state.json', state);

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
  ws.must('begin', 'demo', 'visual-system');
  assert.match(ws.must('submit', 'demo', 'visual-system'), /pinned to published design system version 1 for its look/);
  passAndConfirm(ws, 'demo', 'visual-system');
  assert.equal(nextOf(ws, 'demo').stage, 'prototype');
  assert.deepEqual(ws.read('design-system/index.json').versions.map((v) => v.version), [1]);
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

  // Prototype: its tokens file is generated, and a hand-edited one is refused.
  confirmVisual(ws, 'demo', 2);
  ws.must('begin', 'demo', 'prototype');
  ws.write('demo/design/prototype/index.html', '<!doctype html><title>prototype</title>');
  ws.write('demo/design/usability-test.md', '# Test\n');
  ws.write('demo/design/prototype/tokens.json', { color: { highlight: '#fde047' } });
  ws.write('demo/design/prototype/tokens.css', ':root { --color-primary: red; }');
  assert.match(ws.run('submit', 'demo', 'prototype').out, /Run: generate demo/);
  assert.match(ws.must('generate', 'demo'), /Wrote design\/prototype\/tokens\.css/);
  const css = fs.readFileSync(path.join(ws.root, 'demo/design/prototype/tokens.css'), 'utf8');
  assert.match(css, /--color-primary: #1d4ed8;/);
  assert.match(css, /--color-highlight: #fde047;/, 'tokens added at the prototype are included');
  assert.match(css, /--space-1: 4px;/);
  ws.must('submit', 'demo', 'prototype');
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
  const plan = { stack: 'node', code_paths: ['app'], test_paths: ['tests'], test_command: 'npm test', run_command: 'npm start', setup_command: 'npm ci', deploy_guide: 'app/DEPLOY.md', tokens_path: 'app/tokens.css', slices: [{ id: 'SL-01', name: 'all', covers: ids, depends_on: [], done_when: 'done' }], not_in_code: [] };
  ws.write('demo/architecture/build-plan.json', plan);
  assert.match(ws.run('submit', 'demo', 'architecture').out, /"messages_path" must name/);
  ws.write('demo/architecture/build-plan.json', { ...plan, messages_path: 'app/messages.json' });
  ws.must('submit', 'demo', 'architecture');
  passAndConfirm(ws, 'demo', 'architecture');

  // Build: both files come from generate, and a retyped message is refused.
  ws.must('begin', 'demo', 'build');
  const project = (rel, content) => { const f = path.join(ws.dir, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, content); };
  project('app/DEPLOY.md', 'Deployment guide. '.repeat(30));
  project('app/main.js', '// code\n');
  project('tests/main.test.js', '// tests\n');
  assert.match(ws.run('submit', 'demo', 'build').out, /app\/tokens\.css, app\/messages\.json/);
  ws.must('generate', 'demo');
  const generated = JSON.parse(fs.readFileSync(path.join(ws.dir, 'app/messages.json'), 'utf8'));
  assert.equal(generated.messages['MSG-02'].en, 'Wording of MSG-02.');
  assert.deepEqual(generated.languages, ['en']);
  ws.must('submit', 'demo', 'build');
  ws.must('begin', 'demo', 'build');
  project('app/messages.json', JSON.stringify({ ...generated, messages: { ...generated.messages, 'MSG-02': { en: 'Retyped by hand.' } } }, null, 2) + '\n');
  assert.match(ws.run('submit', 'demo', 'build').out, /not what the design system and the message wording produce: app\/messages\.json/);
  // The generated file does not count as the code using a message.
  assert.equal(JSON.parse(ws.must('trace', 'demo', '--json')).gaps.build.messages_not_in_code.length, ALL_COVERS.length);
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
  record(ws, 'demo', 'wireframes', 'design-lead');
  record(ws, 'demo', 'wireframes', 'domain-guardian');
  assert.match(record(ws, 'demo', 'wireframes', 'usability-auditor', 'fail'), /These audit again: usability-auditor, domain-guardian\./);

  ws.write('demo/design/wireframes/index.html', '<!doctype html><title>wireframes, fixed</title>');
  assert.match(ws.must('submit', 'demo', 'wireframes'), /carried, not audited again: design-auditor, design-lead/);
  const next = nextOf(ws, 'demo');
  assert.deepEqual(next.waiting, ['usability-auditor', 'domain-guardian']);
  assert.deepEqual(next.carried, ['design-auditor', 'design-lead']);
  record(ws, 'demo', 'wireframes', 'usability-auditor');
  record(ws, 'demo', 'wireframes', 'domain-guardian');
  assert.equal(nextOf(ws, 'demo').action, 'confirm');

  // A change the user asks for starts a fresh round: everyone audits.
  ws.must('begin', 'demo', 'wireframes');
  ws.must('submit', 'demo', 'wireframes');
  assert.equal(nextOf(ws, 'demo').waiting.length, 4);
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
});

test('a confirmation must quote what the user wrote after the audits passed', () => {
  const ws = workspace();
  ws.must('init', 'demo', '--name', 'Demo');
  fs.copyFileSync(EXAMPLE_SPEC, path.join(ws.root, 'demo', 'spec.json'));
  ws.guard('edit', { tool_input: { file_path: path.join(ws.root, 'demo', 'spec.json') } }); // hooks are running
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
  assert.equal(ws.read('demo/state.json').stages.spec.confirmed.message_turn, 3);

  // The record of what the user wrote belongs to the orchestrator.
  assert.ok(denied(ws.guard('edit', { tool_input: { file_path: path.join(ws.root, '.messages.json') } })));
});
