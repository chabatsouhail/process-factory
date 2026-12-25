// Phase 1 as it goes since the audit of 0.22: the orchestrator says at every
// moment what comes next, a rework is held to its findings, the count of
// failed audits is of failures in a row, and a product says which rules it
// was started under. A project made with an older Atelier is imported like
// any other code.
// Run from the plugin root: node --test tests/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  REPORT, MAKER_REPORT, DRAFT_READ, workspace, record, nextOf, writeSpec, leaveSpec, clone, passAudits,
} from './helpers.mjs';
import { existingProduct } from './imported.mjs';
import { git } from './product.mjs';
import { productFiles } from '../scripts/import.mjs';

const wait = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const sentence = (w) => `${w[0].toUpperCase()}${w.slice(1)}.`;

test('in phase 1 the orchestrator says what comes next: the work, the draft read, the one message, the answers, the hand-in', () => {
  const ws = workspace();
  ws.must('init', 'demo', '--name', 'Demo');
  ws.must('begin', 'demo', 'spec');
  ws.bare = true;
  let next = nextOf(ws, 'demo');
  assert.equal(next.action, 'work');
  assert.match(next.instruction, /Dispatch [^\n]*Business Analyst[^\n]*for stage "spec"[^]*run next again: it says whether the user is asked first, or the phase is handed in/);

  // The Business Analyst writes the draft with its questions, and reports.
  const full = leaveSpec();
  const answers = full.open_questions.filter((q) => q.answer).map((q) => ({ id: q.id, words: q.answer.words, passed: q.passed }));
  const draft = clone(full);
  for (const q of draft.open_questions) { delete q.answer; delete q.passed; }
  writeSpec(ws, 'demo', { spec: draft });
  ws.write('demo/reports/spec/spec-writer-r1.md', MAKER_REPORT('spec', 'spec-writer'));
  // Before the user is asked anything, a fresh Domain Expert reads the draft.
  next = nextOf(ws, 'demo');
  assert.equal(next.action, 'draft-read');
  assert.match(next.instruction, /reports\/spec\/domain-guardian-draft\.md is not there[^]*Then run next again/);
  assert.match(ws.run('submit', 'demo', 'spec').out, /REFUSED/, 'a spec with open questions is not handed in');
  ws.write('demo/reports/spec/domain-guardian-draft.md', DRAFT_READ);
  // Then the one message that asks them, written by the orchestrator.
  next = nextOf(ws, 'demo');
  assert.equal(next.action, 'ask');
  assert.deepEqual(next.questions, answers.map((x) => x.id));
  const message = ws.must('ask', 'demo');
  assert.match(message, /Post this to the user as it is[^]*----- message for the user -----\nHere is what I understood\. Tell me what is wrong or missing\./);
  for (const q of draft.open_questions) assert.ok(message.includes(q.question), `the message asks ${q.id}`);
  // Until they answer, nothing else is done, and nothing they wrote before counts.
  next = nextOf(ws, 'demo');
  assert.equal(next.action, 'answers');
  assert.match(ws.run('answer', 'demo', answers[0].id, '--by', 'Tester', '--words', 'We lose track of who is on leave.').out, /REFUSED/);
  ws.say(answers.map((x) => sentence(x.words)).join('\n'));
  for (const x of answers) ws.must('answer', 'demo', x.id, '--by', 'Tester', '--words', sentence(x.words), ...(x.passed ? ['--passed'] : []));
  // Their answers go back to the Business Analyst before anything is handed in.
  next = nextOf(ws, 'demo');
  assert.equal(next.action, 'work');
  assert.match(next.instruction, new RegExp(`The user answered ${answers.map((x) => x.id).join(', ')} \\(notes/answers\\.md\\)`));
  wait(30);
  ws.write('demo/reports/spec/spec-writer-r1.md', `${MAKER_REPORT('spec', 'spec-writer')}\nWorked the answers in.\n`);
  next = nextOf(ws, 'demo');
  assert.equal(next.action, 'work');
  assert.match(next.instruction, /no question waits for the user\. Run: submit demo spec/);
  ws.must('submit', 'demo', 'spec');
  assert.equal(nextOf(ws, 'demo').action, 'audit');
});

test('a rework is held to its findings, and the count of failed audits is of failures in a row', () => {
  const ws = workspace();
  ws.must('init', 'demo', '--name', 'Demo');
  ws.must('begin', 'demo', 'spec');
  writeSpec(ws, 'demo');
  ws.must('submit', 'demo', 'spec');
  record(ws, 'demo', 'spec', 'spec-auditor', 'fail');
  record(ws, 'demo', 'spec', 'domain-guardian');
  assert.equal(ws.read('demo/state.json').stages.spec.fails, 1);

  // Round 2 adds a statement that answers no finding.
  const spec = ws.read('demo/spec.json');
  const added = { id: 'AS-90', statement: 'A request older than a year is archived and can no longer be changed.', about: [], from: { proposed: 'Old requests should not be reopened by mistake.' } };
  const grown = clone(spec);
  grown.assumptions.push(added);
  ws.write('demo/spec.json', grown);
  let r = ws.run('submit', 'demo', 'spec');
  assert.ok(!r.ok);
  assert.match(r.out, /REFUSED: This hand-in answers a failed audit, and it adds statements that answer no finding:\n- AS-90 is new and says neither which finding it answers nor that the user said it/);
  // A finding that no failed report holds is no answer either.
  grown.assumptions[grown.assumptions.length - 1] = { ...added, answers: 'spec-auditor F-7' };
  ws.write('demo/spec.json', grown);
  assert.match(ws.run('submit', 'demo', 'spec').out, /AS-90 says it answers "spec-auditor F-7", and no report that failed round 1 holds that finding \(spec-auditor: F-1\)/);
  grown.assumptions[grown.assumptions.length - 1] = { ...added, answers: 'spec-auditor F-1' };
  ws.write('demo/spec.json', grown);
  const handed = ws.must('submit', 'demo', 'spec');
  // The auditors are told what this hand-in added, changed and removed.
  const brief = fs.readFileSync(path.join(ws.root, 'demo/reports/spec/brief-r2.md'), 'utf8');
  assert.match(brief, /AS-90/);
  assert.ok(handed.length > 0);

  // Sent back again: two in a row, and the maker is dispatched with more effort.
  record(ws, 'demo', 'spec', 'spec-auditor', 'fail');
  record(ws, 'demo', 'spec', 'domain-guardian');
  assert.equal(ws.read('demo/state.json').stages.spec.fails, 2);
  let next = nextOf(ws, 'demo');
  assert.equal(next.dispatch.raised, true);
  assert.match(next.instruction, /This work was sent back 2 times, so dispatch the Business Analyst with effort "/);
  // Once the auditors pass, the count starts again: a later round is not a third failure.
  ws.must('submit', 'demo', 'spec');
  passAudits(ws, 'demo', 'spec');
  assert.equal(ws.read('demo/state.json').stages.spec.fails, 0);
  // The user brings something new while it waits for their yes: a round of its own, at the usual effort.
  ws.say('One more thing. Requests for more than ten days need the director.');
  ws.must('begin', 'demo', 'spec');
  next = nextOf(ws, 'demo');
  assert.equal(next.dispatch.raised, false);
  assert.equal(ws.read('demo/state.json').stages.spec.fails, 0);
});

test('a product says which rules it was started under, and one made with another version of Atelier is not carried on', () => {
  const ws = workspace();
  ws.must('init', 'demo', '--name', 'Demo');
  const state = ws.read('demo/state.json');
  assert.equal(state.rules, 5);
  // The spec carries the format of those rules: a number inside it switches nothing off.
  ws.must('begin', 'demo', 'spec');
  const spec = writeSpec(ws, 'demo');
  ws.bare = true;
  ws.write('demo/reports/spec/spec-writer-r1.md', MAKER_REPORT('spec', 'spec-writer'));
  for (const old of [3, 4, undefined]) {
    ws.write('demo/spec.json', { ...spec, workshop_spec: old });
    assert.match(ws.run('submit', 'demo', 'spec').out, /The spec of this workshop is written in format 5: "workshop_spec": 5/, String(old));
  }
});

test('a project made with an older Atelier is imported like any other code: its old records are set aside unread', () => {
  const ws = workspace();
  existingProduct(ws);
  // What an older Atelier left: a workshop with a product under the old rules, and a folder of the first versions.
  const old = { workshop_state: 1, slug: 'leave', name: 'Leave desk', created_at: '2026-11-02T10:00:00.000Z', stages: { spec: { status: 'confirmed', round: 2, audits: [], confirmed: { by: 'Somebody', at: '2026-11-03T10:00:00.000Z', words: 'ok' } } }, history: [] };
  ws.project('workshop/.workshop-root', 'atelier workspace. Do not delete.\n');
  ws.project('workshop/leave/state.json', JSON.stringify(old, null, 2));
  ws.project('workshop/leave/spec.json', JSON.stringify({ workshop_spec: 3, goal: { statement: 'Old goal', confirmed_words: 'ok' } }, null, 2));
  ws.project('factory/.factory-root', 'factory\n');
  ws.project('factory/leave/state.json', '{ "factory_state": 1 }\n');
  git(ws.dir, 'add', '-A');
  git(ws.dir, 'commit', '-qm', 'with what an older Atelier left');

  // It is named for what it is, and nothing of it is read or continued.
  const status = ws.run('status');
  assert.match(status.out, /leave was made with another version of Atelier[^]*import leave --name/);
  let r = ws.run('next', 'leave');
  assert.ok(!r.ok);
  assert.match(r.out, /REFUSED: leave was made with another version of Atelier, and this version does not carry such a product on[^]*are not read[^]*import leave --name "<its name>"/);
  assert.ok(!ws.run('begin', 'leave', 'spec').ok);
  assert.match(ws.run('init', 'leave', '--name', 'Leave desk').out, /REFUSED: Solution "leave" already exists/);

  // The import takes the code as it is today and sets the old records aside, whole.
  const out = ws.must('import', 'leave', '--name', 'Leave desk');
  assert.match(out, /workshop\/leave\/ held the records of a product made with another version of Atelier\. They are set aside, whole and unread, in workshop\/leave\.older-atelier\//);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(ws.root, 'leave.older-atelier/state.json'), 'utf8')), old);
  const fresh = ws.read('leave/state.json');
  assert.deepEqual([fresh.rules, fresh.pipeline], [5, 'import']);
  assert.notEqual(ws.read('leave/spec.json').workshop_spec, 3);
  const next = nextOf(ws, 'leave');
  assert.equal(next.word, 'import step');
  assert.match(ws.must('next', 'leave'), /^Import step 1 of 5:/m);
  assert.equal(next.phase, 1);
  // What was set aside is no product of this workshop, and no file of the first versions counts as code.
  assert.doesNotMatch(ws.must('status'), /older-atelier/);
  const files = [...productFiles(ws.dir, ws.root).keys()];
  assert.ok(files.includes('src/leave.js'));
  assert.ok(!files.some((f) => f.startsWith('factory/') || f.startsWith('workshop/')), files.join(' '));
});
