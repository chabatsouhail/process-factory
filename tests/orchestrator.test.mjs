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

const REPORT = (stage, agent) => `# ${stage} audit by ${agent}, round 1\n\nVerdict: pass\nFindings: 0 blocking, 0 major, 0 minor\n\n## Checked\n${'Every criterion of the checklist was checked against the files with evidence. '.repeat(4)}\n`;

// Passes every auditor of the current round and records the user's yes.
function passAndConfirm(ws, slug, stage) {
  const next = JSON.parse(ws.must('next', slug, '--json'));
  assert.equal(next.action, 'audit', `expected audits for ${stage}, got ${next.action}`);
  for (const agent of next.waiting) {
    ws.write(`${slug}/reports/${stage}/${agent}-r1.md`, REPORT(stage, agent));
    ws.must('audit', slug, stage, '--agent', agent, '--verdict', 'pass', '--report', `reports/${stage}/${agent}-r1.md`, '--blocking', '0', '--major', '0', '--minor', '0', '--summary', 'ok');
  }
  ws.guard('prompt', {}); // the user writes
  ws.must('confirm', slug, stage, '--by', 'Tester', '--words', 'Yes, confirmed.');
}

function confirmSpec(ws, slug) {
  fs.copyFileSync(EXAMPLE_SPEC, path.join(ws.root, slug, 'spec.json'));
  ws.must('begin', slug, 'spec');
  ws.must('submit', slug, 'spec');
  passAndConfirm(ws, slug, 'spec');
}

function writeDesignSystem(ws, version = 1) {
  ws.write('design-system/system.json', {
    version,
    brand: {
      name: { value: 'Demo', source: 'profile.md' },
      logo: { value: 'none', source: 'profile.md' },
      colours: { value: 'blue and white', source: 'profile.md' },
      typefaces: { value: 'system default', source: 'assumption', confirmed_words: 'Yes, the default typeface is fine.' },
      tone: { value: 'plain and direct', source: 'profile.md' },
    },
    interface_languages: ['en'],
    changelog: [{ version, summary: 'test' }],
  });
  ws.write('design-system/tokens.json', { color: { primary: '#1d4ed8' } });
  for (const f of ['components.md', 'patterns.md', 'content-guide.md']) ws.write(`design-system/${f}`, `# ${f}\n`);
  ws.write('design-system/preview/index.html', '<!doctype html><title>preview</title>');
}

function writeDirection(ws, slug, { messages } = {}) {
  for (const f of ['interaction.md', 'visual.md', 'content-guide.md']) ws.write(`${slug}/design/direction/${f}`, `# ${f}\n`);
  const all = [['R-01'], ['R-02'], ['R-03'], ['R-04'], ['R-05'], ['EX-01'], ['EX-02'], ['EX-03'], ['EX-04']];
  ws.write(`${slug}/design/direction/messages.json`, {
    languages: ['en'],
    messages: (messages || all).map((covers, i) => ({ id: `MSG-${String(i + 1).padStart(2, '0')}`, covers, text: { en: 'What happened. What to do.' } })),
  });
  const sys = JSON.parse(ws.must('system', '--json'));
  ws.write(`${slug}/design/direction/system-lock.json`, { version: sys.version, digest: sys.digest });
}

test('the pipeline has eight stages with design direction second', () => {
  const ws = workspace();
  const out = ws.must('stages');
  const ids = out.trim().split('\n').map((l) => l.split(/\s+/)[0]);
  assert.deepEqual(ids, ['spec', 'design-direction', 'tasks', 'wireframes', 'prototype', 'architecture', 'build', 'rollout']);
  assert.match(out, /design-direction .*Maker: design-lead\. Auditors: usability-auditor, domain-guardian\./);
  for (const stage of ['tasks', 'wireframes', 'prototype', 'build', 'rollout']) assert.match(out, new RegExp(`^${stage} .*Auditors: .*design-lead`, 'm'));
});

test('init creates the shared design system and a brand section in the profile', () => {
  const ws = workspace();
  ws.must('init', 'demo', '--name', 'Demo');
  for (const f of ['system.json', 'tokens.json', 'components.md', 'patterns.md', 'content-guide.md', 'preview/index.html']) {
    assert.ok(fs.existsSync(path.join(ws.root, 'design-system', f)), f);
  }
  assert.equal(ws.read('design-system/system.json').version, 0);
  assert.match(fs.readFileSync(path.join(ws.root, 'profile.md'), 'utf8'), /## Brand/);
});

test('design direction gates: system, brand facts, pin and messages', () => {
  const ws = workspace();
  ws.must('init', 'demo', '--name', 'Demo');
  confirmSpec(ws, 'demo');
  assert.equal(JSON.parse(ws.must('next', 'demo', '--json')).stage, 'design-direction');
  assert.ok(!ws.run('begin', 'demo', 'tasks').ok, 'tasks cannot begin before design direction');
  ws.must('begin', 'demo', 'design-direction');

  // While the direction is in progress, the guard lets the design system be edited.
  assert.equal(ws.guard('edit', { tool_input: { file_path: path.join(ws.root, 'design-system', 'tokens.json') } }), '');

  // An empty system (version 0) is refused.
  writeDirection(ws, 'demo');
  let r = ws.run('submit', 'demo', 'design-direction');
  assert.ok(!r.ok);
  assert.match(r.out, /version/);

  // An unconfirmed brand assumption is refused.
  writeDesignSystem(ws);
  const sys = ws.read('design-system/system.json');
  delete sys.brand.typefaces.confirmed_words;
  ws.write('design-system/system.json', sys);
  writeDirection(ws, 'demo');
  r = ws.run('submit', 'demo', 'design-direction');
  assert.ok(!r.ok);
  assert.match(r.out, /ASK USER brand typefaces/);

  // A refusing rule without its message is refused.
  writeDesignSystem(ws);
  writeDirection(ws, 'demo', { messages: [['R-01'], ['EX-01'], ['EX-02'], ['EX-03'], ['EX-04']] });
  r = ws.run('submit', 'demo', 'design-direction');
  assert.ok(!r.ok);
  assert.match(r.out, /rules without message: R-02, R-03, R-04, R-05/);

  // A stale pin is refused.
  writeDirection(ws, 'demo');
  ws.write('design-system/components.md', '# components, changed after pinning\n');
  r = ws.run('submit', 'demo', 'design-direction');
  assert.ok(!r.ok);
  assert.match(r.out, /does not match the design system/);

  writeDirection(ws, 'demo');
  ws.must('submit', 'demo', 'design-direction');
  passAndConfirm(ws, 'demo', 'design-direction');
  assert.equal(JSON.parse(ws.must('next', 'demo', '--json')).stage, 'tasks');

  // Message ids are known to the trace, not strays.
  assert.deepEqual(JSON.parse(ws.must('trace', 'demo', '--json')).unknown_ids, {});
});

test('a changed design system asks the user to adopt it or keep the pin', () => {
  const ws = workspace();
  ws.must('init', 'demo', '--name', 'Demo');
  confirmSpec(ws, 'demo');
  ws.must('begin', 'demo', 'design-direction');
  writeDesignSystem(ws);
  writeDirection(ws, 'demo');
  ws.must('submit', 'demo', 'design-direction');
  passAndConfirm(ws, 'demo', 'design-direction');

  // Outside a direction stage the guard keeps the system closed.
  assert.match(ws.guard('edit', { tool_input: { file_path: path.join(ws.root, 'design-system', 'tokens.json') } }), /"permissionDecision":"deny"/);

  // A shell change still shows up, as a decision for the user.
  writeDesignSystem(ws, 2);
  let next = JSON.parse(ws.must('next', 'demo', '--json'));
  assert.equal(next.action, 'design-system-changed');
  assert.ok(!ws.run('begin', 'demo', 'tasks').ok);
  assert.ok(!ws.run('keep-pin', 'demo').ok, 'keeping the pin needs the user\'s words');

  ws.must('keep-pin', 'demo', '--by', 'Tester', '--words', 'Stay on version 1.');
  next = JSON.parse(ws.must('next', 'demo', '--json'));
  assert.equal(next.stage, 'tasks');
  assert.match(ws.must('system'), /demo: pinned to version 1 \(older, kept by the user\)/);

  // A further change asks again.
  ws.write('design-system/patterns.md', '# patterns v3\n');
  assert.equal(JSON.parse(ws.must('next', 'demo', '--json')).action, 'design-system-changed');

  // Adopting reopens the direction.
  ws.must('reopen', 'demo', 'design-direction', '--reason', 'adopt version 3');
  next = JSON.parse(ws.must('next', 'demo', '--json'));
  assert.equal(next.stage, 'design-direction');
  assert.equal(next.action, 'work');
});

test('the version must rise when another solution confirmed the same version', () => {
  const ws = workspace();
  ws.must('init', 'one', '--name', 'One');
  ws.must('init', 'two', '--name', 'Two');
  for (const slug of ['one', 'two']) confirmSpec(ws, slug);
  ws.must('begin', 'one', 'design-direction');
  writeDesignSystem(ws);
  writeDirection(ws, 'one');
  ws.must('submit', 'one', 'design-direction');
  passAndConfirm(ws, 'one', 'design-direction');

  ws.must('begin', 'two', 'design-direction');
  ws.write('design-system/components.md', '# components with a new one\n');
  writeDirection(ws, 'two');
  const r = ws.run('submit', 'two', 'design-direction');
  assert.ok(!r.ok);
  assert.match(r.out, /Raise the version/);
  writeDesignSystem(ws, 2);
  ws.write('design-system/components.md', '# components with a new one\n');
  writeDirection(ws, 'two');
  ws.must('submit', 'two', 'design-direction');
});

test('a solution from the seven-stage pipeline gains design direction and reruns what follows', () => {
  const ws = workspace();
  ws.must('init', 'old', '--name', 'Old');
  confirmSpec(ws, 'old');
  // Make the state look like it was written by the seven-stage pipeline,
  // with tasks waiting in audit.
  const state = ws.read('old/state.json');
  delete state.stages['design-direction'];
  state.stages.tasks = { ...state.stages.tasks, status: 'submitted', round: 1, digest: 'x', base: 'y' };
  ws.write('old/state.json', state);
  fs.rmSync(path.join(ws.root, 'design-system'), { recursive: true });

  const out = ws.must('status', 'old', '--json');
  const rows = JSON.parse(out)[0].stages;
  assert.equal(rows[0].id, 'spec');
  assert.equal(rows[0].valid, true, 'the confirmed spec stays confirmed');
  assert.equal(rows[1].id, 'design-direction');
  assert.equal(rows[1].status, 'pending');
  assert.equal(rows[2].status, 'stale', 'the stage that was in audit runs again');
  assert.equal(JSON.parse(ws.must('next', 'old', '--json')).stage, 'design-direction');

  ws.must('begin', 'old', 'design-direction');
  assert.ok(fs.existsSync(path.join(ws.root, 'design-system', 'system.json')), 'begin creates the missing design system');
  assert.ok(ws.read('old/state.json').history.some((h) => h.event === 'pipeline-updated'));
});

test('the rollout needs a guide for every human actor', () => {
  const ws = workspace();
  ws.must('init', 'demo', '--name', 'Demo');
  fs.copyFileSync(EXAMPLE_SPEC, path.join(ws.root, 'demo', 'spec.json'));
  ws.write('demo/rollout/guides/front-desk.md', '# Guide for A-01\n');
  const trace = JSON.parse(ws.must('trace', 'demo', '--json'));
  assert.deepEqual(trace.gaps.rollout.actors_without_guide, ['A-02', 'A-03']);
});
