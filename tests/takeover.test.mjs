// While the user is away the Product Manager can stand in for them. A
// takeover starts on their own message, never skips an audit, ends with
// their next message, and leaves every phase it confirmed theirs to keep.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  EXAMPLE_SPEC, workspace, record, confirmSpec, writeRules, writeDirection, nextOf, denied,
  RISK, NOTHING_ELSE,
} from './helpers.mjs';
import { product } from './product.mjs';

const WHY = 'Their goal is a visible decision within two working days, and this phase does nothing but serve it; every auditor passed it and nothing they wrote speaks against it.';
const PICK = (choice) => `Chose "${choice}" on the decision card asking "How should I take over while you are away?"`;

function atDirection(ws) {
  ws.must('init', 'demo', '--name', 'Demo');
  confirmSpec(ws, 'demo');
  ws.must('begin', 'demo', 'design-direction');
  writeRules(ws, 'demo', 1);
  writeDirection(ws, 'demo');
  ws.must('submit', 'demo', 'design-direction');
}
const passAll = (ws, stage) => { for (const agent of nextOf(ws, 'demo').waiting) record(ws, 'demo', stage, agent); };

test('a takeover starts only on the user\'s own request, with the choice they made and the permissions they named', () => {
  const ws = workspace();
  atDirection(ws);
  assert.match(ws.run('takeover', 'start', '--by', 'Tester', '--choice', 'default').out, /starts only when the user asks for one/);
  assert.match(ws.run('confirm', 'demo', 'design-direction', '--for-user', '--why', WHY).out, /Nobody confirms a phase before every auditor has passed it, in a takeover as on any other day/);
  assert.match(ws.run('takeover', 'decide', 'demo', '--kind', 'choice', '--text', 'Something decided for them.', '--why', 'Nobody asked for a takeover at all.').out, /No takeover is running/);
  ws.say('/atelier:takeover you can export the Basic edition to the folder I added, and do whatever you need otherwise');
  assert.match(ws.run('takeover', 'start', '--by', 'Tester', '--choice', 'maybe').out, /--choice says which of the two the user picked/);
  assert.match(ws.run('takeover', 'start', '--by', 'Tester', '--choice', 'custom').out, /Custom Instructions needs the instructions/);
  assert.match(ws.run('takeover', 'start', '--by', 'Tester', '--choice', 'default', '--instructions', 'May export the Basic edition.').out, /Default Permissions is the takeover as it stands, with nothing added/);
  // A permission is the user's own words, from the message that started it.
  assert.match(ws.run('takeover', 'start', '--by', 'Tester', '--choice', 'custom', '--instructions', 'May export.', '--allow-export', 'export everything you like').out, /is not in them/);
  // The pick on the card arrives as a message of theirs, and the command must agree with it.
  ws.say(PICK('Default Permissions'));
  assert.match(ws.run('takeover', 'start', '--by', 'Tester', '--choice', 'custom', '--instructions', 'May export the Basic edition.', '--allow-export', 'you can export the Basic edition').out, /The user picked "Default Permissions"/);
  const out = ws.must('takeover', 'start', '--by', 'Tester', '--choice', 'default');
  assert.match(out, /Takeover 1 has started, for Tester/);
  assert.match(out, /It ends with their next message/);
  assert.match(ws.run('takeover', 'start', '--by', 'Tester', '--choice', 'default').out, /already running/);
  const status = ws.must('takeover', 'status');
  assert.match(status, /Takeover 1 is running/);
  assert.match(status, /Default Permissions/);
  // The record is the orchestrator's alone.
  assert.ok(denied(ws.guard('edit', { tool_input: { file_path: path.join(ws.root, 'takeover.json') } })));
  assert.ok(denied(ws.guard('bash', { tool_input: { command: 'echo {} > workshop/takeover.json' } })));
  assert.equal(ws.read('takeover.json').active.allow.length, 0, 'a general "do whatever you need" allows none of the three things that wait');
});

test('custom instructions hold for one takeover: what was allowed by name, kept for the user, and asked to be noted', () => {
  const ws = workspace();
  atDirection(ws);
  ws.say('/atelier:takeover you can export the Basic edition to the folder I added. Don\'t confirm questions about pricing until I come back, and keep note of any changes to the login.');
  ws.say(PICK('Custom Instructions'));
  const out = ws.must('takeover', 'start', '--by', 'Tester', '--choice', 'custom', '--instructions', 'May export the Basic edition. Leaves pricing open. Notes changes to the login.',
    '--allow-export', 'you can export the Basic edition', '--leave', 'pricing', '--note-on', 'the login');
  assert.match(out, /Takeover 1 has started/);
  assert.match(out, /how far the work can get with those subjects left open/);
  const tk = ws.read('takeover.json').active;
  assert.deepEqual([tk.choice, tk.choice_checked, tk.allow.map((a) => a.what), tk.leave, tk.note_on], ['custom', true, ['export'], ['pricing'], ['the login']]);
  assert.match(ws.run('takeover', 'waiting', 'demo', '--what', 'export', '--text', 'The Basic edition is ready to export.').out, /allowed .* by name for this takeover, so it does not wait/);
  ws.must('takeover', 'waiting', 'demo', '--what', 'online', '--text', 'The hosting account is not opened: that step is theirs.');
  ws.must('takeover', 'note', 'demo', '--text', 'The login now asks for the employee number first.');
  ws.say('I am back.');
  const report = ws.must('takeover', 'report');
  assert.match(report, /What they asked to have noted:\n\s+- \[demo\] The login now asks for the employee number first\./);
  assert.match(report, /Waiting for them:\n\s+- \[demo\] The hosting account is not opened/);
  // The next takeover starts with nothing of this one.
  ws.say('/atelier:takeover');
  ws.say(PICK('Default Permissions'));
  ws.must('takeover', 'start', '--by', 'Tester', '--choice', 'default');
  const next = ws.read('takeover.json').active;
  assert.deepEqual([next.n, next.allow, next.leave, next.note_on, next.instructions], [2, [], [], [], '']);
});

test('in a takeover every auditor still passes first, decisions are recorded as made for the user, and their next message ends it', () => {
  const ws = workspace();
  atDirection(ws);
  ws.say('/atelier:takeover');
  ws.say(PICK('Default Permissions'));
  ws.must('takeover', 'start', '--by', 'Tester', '--choice', 'default');

  // No audit is skipped: with one auditor still out, nothing is confirmed.
  const waiting = nextOf(ws, 'demo').waiting;
  assert.ok(waiting.length > 1);
  for (const agent of waiting.slice(1)) record(ws, 'demo', 'design-direction', agent);
  assert.equal(nextOf(ws, 'demo').action, 'audit');
  assert.ok(!ws.run('confirm', 'demo', 'design-direction', '--for-user', '--why', WHY).ok);
  // A fail from an auditor is not overruled either.
  record(ws, 'demo', 'design-direction', waiting[0], 'fail');
  assert.ok(!ws.run('confirm', 'demo', 'design-direction', '--for-user', '--why', WHY).ok);
  assert.notEqual(nextOf(ws, 'demo').action, 'confirm-for-user');
  ws.must('begin', 'demo', 'design-direction');
  ws.must('submit', 'demo', 'design-direction');
  passAll(ws, 'design-direction');

  const next = nextOf(ws, 'demo');
  assert.equal(next.action, 'confirm-for-user');
  assert.match(next.instruction, /reread/i);
  // The user's words cannot be made up, and a reason is owed.
  assert.ok(!ws.run('confirm', 'demo', 'design-direction', '--by', 'Tester', '--words', 'Yes, confirmed.').ok);
  assert.match(ws.run('confirm', 'demo', 'design-direction', '--for-user', '--why', 'Looks fine.').out, /needs the reason they would say yes/);
  assert.match(ws.run('confirm', 'demo', 'design-direction', '--for-user', '--why', WHY, '--by', 'Tester', '--words', 'Yes').out, /Give a decision once/);
  ws.must('confirm', 'demo', 'design-direction', '--for-user', '--why', WHY);
  const c = ws.read('demo/state.json').stages['design-direction'].confirmed;
  assert.deepEqual([c.takeover.n, c.takeover.why, c.takeover.endorsed], [1, WHY, null]);
  assert.match(c.by, /Product Manager for Tester/);
  assert.match(fs.readFileSync(path.join(ws.root, 'demo/review/design-direction/index.html'), 'utf8'), /Confirmed for you by the Product Manager[^<]*Not endorsed yet/);

  // A question an agent raised is decided for them, marked as what it is.
  ws.must('begin', 'demo', 'tasks');
  ws.write('demo/design/tasks.md', '# Tasks\n');
  ws.write('demo/design/information-architecture.md', '# IA\n');
  ws.write('demo/reports/tasks/solution-designer-r1.md', '# Tasks by solution-designer, round 1\n\n## Done\n\nThe tasks.\n\n## Domain questions\n\nMay a supervisor see the leave requests of other teams?\n\n## For the user\n\nThe tasks are ready.\n\n' + NOTHING_ELSE);
  ws.must('submit', 'demo', 'tasks');
  passAll(ws, 'tasks');
  const q = nextOf(ws, 'demo');
  assert.equal(q.action, 'questions');
  assert.match(q.instruction, /Decide each for Tester/);
  const id = q.questions[0].id;
  assert.match(ws.run('answer', 'demo', id, '--decided', 'No.').out, /records the answer, what sort of answer it is, and why/);
  ws.must('answer', 'demo', id, '--decided', 'No: a supervisor sees only their own team.', '--kind', 'assumption', '--why', 'It is the most cautious answer, and it is built as a setting so that it can be widened.', '--touches', 'personal-data');
  ws.must('takeover', 'decide', 'demo', '--kind', 'choice', '--text', 'The list of requests is sorted by start date.', '--why', 'They never said, and it matches how they speak of upcoming leave.');
  assert.equal(nextOf(ws, 'demo').action, 'confirm-for-user');
  ws.must('confirm', 'demo', 'tasks', '--for-user', '--why', WHY);
  const status = ws.must('status', 'demo');
  assert.match(status, /TAKEOVER 1 IS RUNNING/);

  // Their first message ends it, whatever it says.
  ws.say('Morning. Where are we?');
  const after = ws.run('begin', 'demo', 'wireframes');
  assert.match(after.out, /TAKEOVER 1 HAS ENDED: Tester wrote again/);
  assert.match(ws.run('takeover', 'decide', 'demo', '--kind', 'choice', '--text', 'One more thing decided for them.', '--why', 'It would have been convenient to decide this too.').out, /No takeover is running/);
  ws.write('demo/design/wireframes/index.html', '<!doctype html><title>wireframes</title>');
  ws.write('demo/design/wireframes/messages.json', { messages: Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`MSG-0${i + 1}`, { en: 'Wording.' }])) });
  ws.must('submit', 'demo', 'wireframes');
  passAll(ws, 'wireframes');
  assert.equal(nextOf(ws, 'demo').action, 'confirm', 'after their return a phase waits for their own yes again');
  assert.match(ws.run('confirm', 'demo', 'wireframes', '--for-user', '--why', WHY).out, /No takeover is running/);

  // What they see first: riskiest first, on one page and in the report.
  const report = ws.must('takeover', 'report');
  assert.match(report, /2\. Assumptions that bear on money, law, safety or personal data:\n\s+- \[demo\] DQ-01: [^\n]*supervisor see the leave requests[^\n]*\(bears on: personal-data\)/);
  assert.match(report, /4\. Choices[^\n]*:\n\s+- \[demo\] The list of requests is sorted by start date\./);
  assert.match(report, /5\. Phases confirmed for them[^\n]*:\n\s+- \[demo\] [^\n]*UX and Content Guidelines/);
  const page = fs.readFileSync(path.join(ws.root, 'while-you-were-away.html'), 'utf8');
  assert.match(page, /<h1>While you were away<\/h1>/);
  assert.ok(page.indexOf('Assumptions about money, law, safety or personal data') < page.indexOf('Choices'));
  assert.match(page, /yours to keep or reopen/);

  // Keeping a phase takes their own words, written since.
  assert.match(ws.run('status', 'demo').out, /not endorsed|endorse/i);
  assert.ok(!ws.run('endorse', 'demo', 'tasks', '--by', 'Tester', '--words', 'Keep the tasks as they are.').ok, 'words they did not write keep nothing');
  ws.say('Keep the tasks as they are.');
  assert.match(ws.must('endorse', 'demo', 'tasks', '--by', 'Tester', '--words', 'Keep the tasks as they are.'), /Still waiting for their word: design-direction/);
  ws.say('And keep the guidelines too.');
  assert.match(ws.must('endorse', 'demo', '--all', '--by', 'Tester', '--words', 'And keep the guidelines too.'), /Every phase confirmed for them is kept/);
  const kept = ws.read('demo/state.json').stages.tasks.confirmed.takeover.endorsed;
  assert.deepEqual([kept.by, kept.words], ['Tester', 'Keep the tasks as they are.']);
});

test('a mark of a takeover in the spec counts only while that takeover runs', () => {
  const ws = workspace();
  ws.must('init', 'demo', '--name', 'Demo');
  const spec = JSON.parse(fs.readFileSync(EXAMPLE_SPEC, 'utf8'));
  for (const a of spec.assumptions) if (a.confirmed_words) ws.say(a.confirmed_words);
  spec.goal.confirmed_words = '';
  spec.goal.takeover = { n: 1, kind: 'choice', why: 'Their notes speak of nothing but late answers and wrong balances.' };
  ws.write('demo/spec.json', spec);
  ws.must('begin', 'demo', 'spec');
  assert.match(ws.run('submit', 'demo', 'spec').out, /marked as decided for the user in takeover 1, and no such takeover is running/);
  ws.say('/atelier:takeover');
  ws.say(PICK('Default Permissions'));
  ws.must('takeover', 'start', '--by', 'Tester', '--choice', 'default');
  ws.must('submit', 'demo', 'spec');
  for (const agent of nextOf(ws, 'demo').waiting) record(ws, 'demo', 'spec', agent);
  ws.must('confirm', 'demo', 'spec', '--for-user', '--why', WHY);
  ws.say('Back again.');
  assert.match(ws.must('takeover', 'report'), /1\. The goal chosen for them:\n\s+- \[demo\]/);
});

test('nothing confirmed for the user is exported until they have kept it, unless they allowed that export by name', () => {
  const ws = workspace();
  product(ws, { until: 'build' });
  ws.say('/atelier:takeover');
  ws.say(PICK('Default Permissions'));
  ws.must('takeover', 'start', '--by', 'Tester', '--choice', 'default');
  ws.must('begin', 'demo', 'rollout');
  const spec = ws.read('demo/spec.json');
  for (const f of ['rollout-plan.md', 'hypercare.md', 'full-deployment.md']) ws.write(`demo/rollout/${f}`, `# ${f}\n`);
  for (const a of spec.actors) ws.write(`demo/rollout/guides/${a.id}.md`, `# Guide for ${a.id}\n`);
  ws.must('submit', 'demo', 'rollout');
  for (const agent of nextOf(ws, 'demo').waiting) record(ws, 'demo', 'rollout', agent);
  ws.must('confirm', 'demo', 'rollout', '--for-user', '--why', WHY);
  const to = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pf-tk-')), 'base');

  // During the takeover an export waits for them.
  assert.match(ws.must('export', 'demo', '--edition', 'base'), /NOT EXPORTABLE YET: A takeover is running, and exporting waits for Tester/);
  assert.match(ws.run('export', 'demo', '--edition', 'base', '--to', to, '--by', 'Tester', '--words', 'Yes').out, /exporting waits for Tester/);
  assert.equal(nextOf(ws, 'demo').action, 'done');

  // Back, and not endorsed: still nothing leaves.
  ws.say('I am back. Export the base edition there.');
  ws.must('export', 'demo', '--edition', 'base');
  ws.say('Yes, export it there.');
  assert.match(ws.run('export', 'demo', '--edition', 'base', '--to', to, '--by', 'Tester', '--words', 'Yes, export it there.').out, /confirmed for the user during a takeover and is not endorsed yet/);
  assert.ok(!fs.existsSync(to));
  assert.equal(nextOf(ws, 'demo').action, 'endorse');
  ws.say('Keep the rollout as it is.');
  ws.must('endorse', 'demo', 'rollout', '--by', 'Tester', '--words', 'Keep the rollout as it is.');
  ws.must('export', 'demo', '--edition', 'base');
  ws.say('Yes, export it there now.');
  assert.match(ws.must('export', 'demo', '--edition', 'base', '--to', to, '--by', 'Tester', '--words', 'Yes, export it there now.'), /this is its first export/);

  // Allowed by name for one takeover: that export goes out while they are away.
  const second = path.join(path.dirname(to), 'second');
  ws.must('export', 'demo', '--edition', 'base');
  ws.say('/atelier:takeover you can export the base edition again while I am out');
  ws.say(PICK('Custom Instructions'));
  ws.must('takeover', 'start', '--by', 'Tester', '--choice', 'custom', '--instructions', 'May export the base edition.', '--allow-export', 'you can export the base edition again');
  ws.must('export', 'demo', '--edition', 'base');
  ws.must('export', 'demo', '--edition', 'base', '--to', second);
  assert.ok(fs.existsSync(path.join(second, 'app/main.js')));
  ws.say('Thanks.');
  assert.match(ws.must('takeover', 'report'), /Done because they allowed it by name/);
});
