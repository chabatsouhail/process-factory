// The workshop takes any software solution, and a product that was started
// when its folder still had the earlier name carries on in it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { workspace, nextOf, PLUGIN } from './helpers.mjs';
import { product, gitInit } from './product.mjs';
import { checkSpec, emptySpec, refusingRules } from '../scripts/spec.mjs';

test('a to-do list for one person is a complete process, with no company in it', () => {
  const spec = {
    ...emptySpec('To-do list', 'todo'),
    wider: {
      stops: { nothing: 'Writing a task down and ticking it off cannot go wrong for the person: asked, they named nothing.' },
      always: { nothing: 'Asked what must hold the whole time, the person named nothing beyond the two steps.' },
      situation: { found: ['A-01'] },
    },
    solution: { name: 'Todo', slug: 'todo', summary: 'Keeps the things one person wants to do.', current_process: 'Paper notes that get lost.', target_process: 'The person writes and ticks off; the list keeps everything.', out_of_scope: [] },
    goal: { problem: 'Notes get lost.', statement: 'Nothing I note is forgotten.', success_measures: ['No task missed in a week'], confirmed_words: 'Yes, that is it.' },
    technology: { platform: 'mobile', platform_reason: 'The phone is always at hand', interface: 'One person, on a phone screen, by touch: they type a task and tick it off, and get the list back.', devices: ['phone'], stack: 'open', hosting: 'open', ui_language: 'en', constraints: [], source: 'the user' },
    outcomes: [{ id: 'O-01', statement: 'Every noted task is done or dropped on purpose', measures: ['Open tasks past their day'] }],
    actors: [{ id: 'A-01', name: 'Me', kind: 'human', goals: ['Forget nothing'], work_context: 'On the phone, between other things' }],
    entities: [{
      id: 'E-01', name: 'Task', attributes: [{ name: 'text', type: 'text', required: true }],
      states: [{ name: 'open', initial: true }, { name: 'done', final: true }],
      transitions: [{ id: 'T-01', from: 'open', to: 'done', by: 'S-02' }],
    }],
    events: [{ id: 'EV-01', name: 'Something to do comes to mind', kind: 'user' }],
    workflows: [{
      id: 'W-01', name: 'Keep the list', outcome: 'O-01', trigger: 'EV-01',
      steps: [
        { id: 'S-01', name: 'Note it', actor: 'A-01', action: 'Writes the task down', entity: 'E-01', next: ['S-02'] },
        { id: 'S-02', name: 'Tick it off', actor: 'A-01', action: 'Marks the task as done', entity: 'E-01', transition: 'T-01', next: [] },
      ],
    }],
  };
  const { errors, blockers } = checkSpec(spec);
  assert.deepEqual(errors, []);
  assert.deepEqual(blockers, []);
  // Phase 1 decides whether the product has an interface, in plain words.
  const none = checkSpec({ ...spec, technology: { ...spec.technology, interface: '' } }).errors;
  assert.ok(none.some((e) => e.where === 'technology.interface' && /does anyone or anything interact with this product, who or what, and how do they give it something and get something back/.test(e.message)));
  // Phase 1 asks three questions beyond the steps. Each is answered by items of the spec, or by "nothing" with the reason.
  const unasked = checkSpec({ ...spec, wider: { ...spec.wider, stops: { found: [] } } }).errors;
  assert.ok(unasked.some((e) => e.where === 'wider.stops' && /What could stop each step from going as described, and what happens then\?/.test(e.message)));
  assert.ok(checkSpec({ ...spec, wider: { ...spec.wider, always: { nothing: 'no' } } }).errors.some((e) => e.where === 'wider.always'), 'nothing needs its reason');
  assert.ok(checkSpec({ ...spec, wider: { ...spec.wider, situation: { found: ['S-01'] } } }).errors.some((e) => /not one of this spec's actors/.test(e.message)), 'an answer is an item that can hold it');
  // A rule the system enforces says whether it can refuse an action. No list of kinds decides it.
  const rule = { id: 'R-01', statement: 'A task has a text.', kind: 'tidiness', applies_to: ['S-01'], enforced_by: 'system', variability: 'core' };
  assert.ok(checkSpec({ ...spec, rules: [rule] }).errors.some((e) => e.where === 'R-01' && /whether it can refuse/.test(e.message)));
  assert.deepEqual(checkSpec({ ...spec, rules: [{ ...rule, refuses: true }] }).errors, []);
  assert.deepEqual(refusingRules({ rules: [{ ...rule, refuses: true }, { ...rule, id: 'R-02', kind: 'validation', refuses: false }, { ...rule, id: 'R-03', kind: 'permission' }] }), ['R-01', 'R-03'], 'an earlier spec is read by its kinds');
  // A spec written before that question existed is still read.
  assert.deepEqual(checkSpec({ ...spec, workshop_spec: 1, technology: { ...spec.technology, interface: '' } }).errors, []);
  // The two worked examples, one person and a company, are both whole.
  for (const name of ['example-todo.json', 'example-spec.json']) {
    const example = JSON.parse(fs.readFileSync(path.join(PLUGIN, 'skills/process-spec/reference', name), 'utf8'));
    const checked = checkSpec(example);
    assert.deepEqual([name, checked.errors, checked.blockers], [name, [], []]);
    assert.ok(example.technology.interface.length > 40);
  }
  // The name may be Todo; a fact may not.
  assert.ok(checkSpec({ ...spec, goal: { ...spec.goal, problem: 'todo' } }).errors.some((e) => /Placeholder/.test(e.message)));
});

test('a product started under the earlier folder name carries on in that folder', () => {
  const ws = workspace();
  gitInit(ws.dir);
  product(ws, { until: 'rollout' });
  const old = path.join(ws.dir, 'factory');
  fs.renameSync(ws.root, old);
  fs.renameSync(path.join(old, '.workshop-root'), path.join(old, '.factory-root'));
  assert.equal(nextOf(ws, 'demo').action, 'done');
  // The hooks guard it like any other.
  const denied = (out) => /"permissionDecision":\s*"deny"/.test(out);
  assert.ok(denied(ws.guard('edit', { tool_input: { file_path: path.join(old, 'demo/state.json') } })));
  assert.ok(denied(ws.guard('edit', { tool_input: { file_path: path.join(old, '.factory-root') } })));
  assert.ok(denied(ws.guard('bash', { tool_input: { command: 'rm -rf factory/demo/locks' } })));
  // What the user writes and what comes next land in the same folder.
  const said = () => fs.readdirSync(path.join(old, 'user-words')).map((f) => fs.readFileSync(path.join(old, 'user-words', f), 'utf8')).join('\n');
  ws.say('One more thought about the old folder.');
  assert.match(said(), /One more thought about the old folder\./);
  assert.match(ws.must('init', 'second', '--name', 'Second'), /kept word for word in factory\/user-words\//);
  assert.ok(fs.existsSync(path.join(old, 'second/state.json')) && !fs.existsSync(ws.root), 'no second folder is made beside it');
  // An export made at that time is known again, and holds the same thing.
  const to = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pf-old-')), 'base');
  const send = () => { ws.must('export', 'demo', '--edition', 'base'); ws.say('Yes, export it there.'); return ws.run('export', 'demo', '--edition', 'base', '--to', to, '--by', 'Tester', '--words', 'Yes, export it there.').out; };
  assert.match(send(), /this is its first export/);
  assert.ok(!fs.existsSync(path.join(to, 'factory')));
  fs.renameSync(path.join(to, '.workshop-export.json'), path.join(to, '.factory-export.json'));
  assert.match(send(), /already holds exactly this/);
  assert.match(ws.run('run', 'demo', '--copy', '--to', to).out, /holds an export, which is a delivery/);
});
