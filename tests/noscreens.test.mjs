// A product that resembles none of the examples: one program, typed into a
// terminal, on one person's own computer. No screen, no server, no database,
// no host. Its code lives in a folder called build, one of its rules in a data
// file, its help inside the product, and what makes it recognisable is its
// prompt. It goes through every gate of the nine phases with file names and
// answers of its own, which the list of each phase names.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  PLUGIN, workspace, passAndConfirm, writeRules, setProfile, LOOK, changelog, nextOf, mustProve, sprintHandIn, sprintCheck, MAKER_REPORT,
} from './helpers.mjs';

const TODO_SPEC = path.join(PLUGIN, 'skills', 'process-spec', 'reference', 'example-todo.json');
const S = 'todo';

const INTERFACE = {
  interface: 'One person uses it in a terminal on their own computer: they type a command with its arguments and read the lines it prints back.',
  answers: {
    wireframes: { form: 'an annotated transcript of every command, what is typed and what comes back, in every state', why: 'What this person meets is text in a terminal, so the text itself is what they can judge.', open: 'design/wireframes/session.md' },
    'visual-system': { form: 'the rules for the printed text: order, alignment, the marks that set a late task apart', why: 'It presents itself through how its lines are laid out and marked, not through colours on a page.', open: 'design/visual/output.md' },
    prototype: { applies: false, why: 'Nothing is exchanged before the first command runs, so there is nothing to try that the transcript of phase 4 does not already show in full.' },
  },
};

const RELEASE = {
  what: 'One program the person installs on their own computer and runs from a terminal.',
  answers: {
    reaches_users: 'They copy the folder and run the install command from the release guide; nothing is hosted.',
    first_use: 'Nothing: the first command makes the file that holds the tasks.',
    data_safety: 'The tasks are one file in their home folder, written whole on every change, with the last version kept beside it.',
    update_and_rollback: 'A new release replaces the program and reads the same file; the release before stays in a folder beside it.',
    when_it_fails: 'The command prints what went wrong and what to do, and ends with a code a script can read.',
  },
};

const RISKS = [
  { id: 'RK-01', harm: 'The file of tasks (E-01) is cut off halfway when the computer loses power during a write, and A-01 loses every task.', prevented_by: 'build/store.js writes a new file and renames it over the old one, so one of the two is always whole.' },
  { id: 'RK-02', harm: 'A task text that A-01 pastes holds a line break, and the next read takes it for two tasks.', prevented_by: 'build/store.js refuses a text with a line break before it is written.' },
];

const list = (phase, needs, extra = {}) => ({ phase, needs: needs.map(([answers, file, need]) => ({ answers, in: [].concat(file), need })), ...extra });

test('a product with no screen, no server and no database goes through all nine phases with answers and file names of its own', () => {
  const ws = workspace();
  const put = (rel, content) => ws.write(`${S}/${rel}`, content);
  const report = (stage, maker) => put(`reports/${stage}/${maker}-r1.md`, MAKER_REPORT(stage, maker));
  ws.bare = true; // every list and report below is this product's own

  // Phase 1. The to-do list of the examples, used from a terminal.
  ws.must('init', S, '--name', 'Todo');
  const spec = JSON.parse(fs.readFileSync(TODO_SPEC, 'utf8'));
  spec.solution.slug = S;
  spec.technology.platform = 'A terminal on the one computer this person works at.';
  spec.technology.interface = INTERFACE.interface;
  put('spec.json', spec);
  ws.say(spec.goal.confirmed_words);
  for (const a of spec.assumptions) if (a.confirmed_words) ws.say(a.confirmed_words);
  ws.must('begin', S, 'spec');
  report('spec', 'spec-writer');
  ws.must('submit', S, 'spec');
  passAndConfirm(ws, S, 'spec');
  const specPage = fs.readFileSync(path.join(ws.root, S, 'review/spec/index.html'), 'utf8');
  assert.match(specPage, /What could stop each step from going as described/);

  // Phase 2. What it does in each situation is kept in a file about commands; its words are the shared guide's.
  const refusing = spec.rules.filter((r) => r.refuses === true).map((r) => r.id);
  const covers = [...refusing, ...spec.exceptions.map((e) => e.id)];
  ws.must('begin', S, 'design-direction');
  writeRules(ws, S, 1);
  put('design/direction/interface.json', INTERFACE);
  put('design/direction/commands.md', '# What each command does when it is refused, and when there is nothing to list\n');
  put('design/direction/messages.json', { languages: ['en'], messages: covers.map((id, i) => ({ id: `MSG-0${i + 1}`, covers: [id], says: 'What happened and what to do.' })) });
  put('lists/design-direction.json', list('design-direction', [
    ['conduct', 'design/direction/commands.md', 'What a command prints when R-01 refuses it, and when the list is empty.'],
    ['words', 'design/direction/system/content-guide.md', 'One word for a task and for each of its states, as the glossary has them.'],
    ['messages', 'design/direction/messages.json', 'What A-01 must be told at each refusal and each exception.'],
    ['form', 'design/direction/interface.json', 'A terminal: the form of each design phase follows from it.'],
  ]));
  report('design-direction', 'design-lead');
  ws.must('submit', S, 'design-direction');
  passAndConfirm(ws, S, 'design-direction');

  // Phase 3. One actor, one place: where tasks are done is left out, with the reason.
  ws.must('begin', S, 'tasks');
  put('design/tasks.md', '# Tasks\n\n## TK-01 Note a task\nA-01. S-01.\n');
  put('lists/tasks.json', list('tasks', [['tasks', 'design/tasks.md', 'What A-01 comes to the terminal to get done, command by command.']], { leaves_out: [{ answers: 'places', why: 'A-01 does every task from the one prompt they are already at, as technology.interface says, so there is no way between places to design.' }] }));
  report('tasks', 'solution-designer');
  ws.must('submit', S, 'tasks');
  passAndConfirm(ws, S, 'tasks');

  // Phase 4. A transcript, not a page.
  ws.must('begin', S, 'wireframes');
  put('design/wireframes/session.md', `# Session\n\n## TK-01 Note a task\n\n\`\`\`\n$ todo add "Call the bank"\nNoted: Call the bank\n\`\`\`\n\n${covers.map((_, i) => `MSG-0${i + 1}`).join(' ')}\n`);
  put('design/wireframes/messages.json', { messages: Object.fromEntries(covers.map((_, i) => [`MSG-0${i + 1}`, { en: `Wording of message ${i + 1}.` }])) });
  put('lists/wireframes.json', list('wireframes', [
    ['meets', 'design/wireframes/session.md', 'What A-01 types for each task and what the program prints back.'],
    ['wording', 'design/wireframes/messages.json', 'The exact line printed at each refusal and exception.'],
    ['states', 'design/wireframes/session.md', 'What is printed for a list with nothing in it, with one task, and with more than fits the window.'],
  ]));
  report('wireframes', 'solution-designer');
  assert.doesNotMatch(ws.run('submit', S, 'wireframes').out, /index\.html/);
  passAndConfirm(ws, S, 'wireframes');

  // Phase 5. What makes it recognisable is its prompt: no logo, no colours, no typefaces, no preview page.
  ws.must('begin', S, 'visual-system');
  setProfile(ws);
  fs.appendFileSync(path.join(ws.root, 'profile.md'), '\nWhat people know it by: every line it prints starts with todo>\n');
  ws.write(`${LOOK(S)}/look.json`, { version: 2, brand: { 'the prompt': { value: 'every line it prints starts with todo>', source: 'profile.md' } }, changelog: changelog(S, 2) });
  ws.write(`${LOOK(S)}/tokens.json`, { line: { width: '72' }, mark: { late: '!' } });
  ws.write(`${LOOK(S)}/components.md`, '# Components\n\n## A line of output\nOne fact per line, the state first.\n');
  put('design/visual/output.md', '# Printed text\n\nOne fact per line, the state first. A late task starts with the late mark.\n');
  put('lists/visual-system.json', list('visual-system', [
    ['presents', ['design/visual/system/look.json', 'design/visual/output.md'], 'How the printed lines are ordered and marked.'],
    ['recognisable', 'design/visual/system/look.json', 'The prompt, which the user already shows under this name.'],
    ['used', 'design/visual/system/components.md', 'The one thing the transcript uses: a line of output, in its three states.'],
  ]));
  report('visual-system', 'design-lead');
  const visual = ws.run('submit', S, 'visual-system');
  assert.ok(visual.ok, visual.out);
  assert.doesNotMatch(visual.out, /preview|logo|colours|typefaces/);
  passAndConfirm(ws, S, 'visual-system');
  assert.match(fs.readFileSync(path.join(ws.root, S, 'review/visual-system/index.html'), 'utf8'), /the prompt/i);

  // Phase 6 does not apply, and says why.
  ws.must('begin', S, 'prototype');
  put('design/prototype/does-not-apply.md', `# Why this phase does not apply\n\n${INTERFACE.answers.prototype.why}\n`);
  report('prototype', 'ui-designer');
  ws.must('submit', S, 'prototype');
  passAndConfirm(ws, S, 'prototype');

  // Phase 7. No data model file: what is kept is one file, described with the rest. Code in build/, tests in checks/, a rule in a data file.
  ws.must('begin', S, 'architecture');
  put('architecture/architecture.md', '# How it is built\n\nOne program. The tasks are one file in the home folder.\n');
  const ids = [];
  for (const w of spec.workflows) for (const st of w.steps) ids.push(st.id);
  for (const key of ['rules', 'records', 'exceptions']) for (const x of spec[key]) ids.push(x.id);
  for (const e of spec.entities) for (const t of e.transitions || []) ids.push(t.id);
  ids.push(...RISKS.map((r) => r.id));
  const plan = { stack: 'node', code_paths: ['build'], test_paths: ['checks'], test_command: 'node --test', run_command: 'node build/todo.js', setup_command: 'node -e 0', deploy_guide: 'build/INSTALL.md', messages_path: 'build/messages.json', rules_in: ['build/rules.json'], risks: RISKS, slices: [{ id: 'SL-01', name: 'note, list and tick off', covers: ids, depends_on: [], done_when: 'A-01 can note a task and tick it off.' }], not_in_code: [], release: RELEASE };
  put('architecture/build-plan.json', plan);
  put('lists/architecture.json', list('architecture', [
    ['plan', 'architecture/build-plan.json', 'One slice: the whole program is small enough to be built and proven at once.'],
    ['risks', 'architecture/build-plan.json', 'Losing the file of tasks, and a pasted text that breaks it.'],
    ['enforced', 'architecture/architecture.md', 'Where the one program enforces each rule before it writes.'],
    ['kept', 'architecture/architecture.md', 'One file of tasks in the home folder, and how long a finished task stays in it.'],
  ]));
  report('architecture', 'architect');
  const arch = ws.run('submit', S, 'architecture');
  assert.ok(arch.ok, arch.out);
  passAndConfirm(ws, S, 'architecture');
  assert.match(fs.readFileSync(path.join(ws.root, S, 'review/architecture/index.html'), 'utf8'), /writes a new file and renames it over the old one/);

  // Phase 8. One rule is held in a data file the plan names; everything else in code.
  ws.must('begin', S, 'build');
  const msgs = covers.map((_, i) => `MSG-0${i + 1}`);
  const inData = spec.rules.find((r) => r.refuses === false).id;
  ws.project('build/INSTALL.md', 'How to install it on your own computer. '.repeat(20));
  ws.project('build/todo.js', [...ids.filter((id) => id !== inData), ...msgs].map((id) => `// ${id}`).join('\n') + '\n');
  ws.project('build/rules.json', JSON.stringify({ [inData]: { days: 30 } }));
  ws.project('checks/todo.test.js', ids.map((id) => `// ${id}`).join('\n') + '\n');
  ws.must('generate', S);
  const trace = JSON.parse(ws.must('trace', S, '--json'));
  assert.equal(Object.values(trace.gaps.build).flat().length, 0, JSON.stringify(trace.gaps.build));
  assert.ok(RISKS.every((r) => trace.must_prove.includes(r.id)));
  while (nextOf(ws, S).action === 'sprint-build') {
    sprintHandIn(ws, S);
    const proven = mustProve(ws, S);
    ws.project('checks/spec-tests/spec.test.js', `const test = require('node:test');\n${proven.map((id) => `test('${id} holds', () => {});`).join('\n')}\n`);
    ws.write(`${S}/reports/build/proof.json`, { hand_in: nextOf(ws, S).hand_in, command: 'node --test', passed: proven.length, failed: 0, proven: proven.map((id) => ({ id, file: 'checks/spec-tests/spec.test.js', test: `${id} holds` })) });
    for (const agent of ['tester', 'code-reviewer']) { const r = sprintCheck(ws, S, agent); assert.ok(r.ok, r.out); }
  }
  ws.must('submit', S, 'build');
  const proven = mustProve(ws, S);
  ws.write(`${S}/reports/build/proof.json`, { hand_in: nextOf(ws, S).hand_in, command: 'node --test', passed: proven.length, failed: 0, proven: proven.map((id) => ({ id, file: 'checks/spec-tests/spec.test.js', test: `${id} holds` })) });
  passAndConfirm(ws, S, 'build');

  // Phase 9. One person: one page for the start and the watch, and the help is what the program prints.
  ws.must('begin', S, 'rollout');
  put('rollout/first-week.md', '# The first week\n\nA-01 starts on a day they choose and notes what bothers them.\n');
  put('rollout/help-text.md', `# What "todo help" prints, for A-01\n\nTK-01 Note a task. ${msgs.join(' ')}\n`);
  put('lists/rollout.json', list('rollout', [
    ['first', 'rollout/first-week.md', 'The one user starts on a day they choose, with the tasks they had on paper typed in.'],
    ['watch', 'rollout/first-week.md', 'They note what bothers them for a week; a lost task is corrected at once.'],
    ['help', 'rollout/help-text.md', 'A-01 reads help in the terminal, where they are when they need it.'],
  ], { leaves_out: [{ answers: 'everyone', why: 'A-01 is the only person who gets it, as the actors of the spec say, so there is nobody after the first release.' }] }));
  report('rollout', 'rollout-planner');
  const rollout = ws.run('submit', S, 'rollout');
  assert.ok(rollout.ok, rollout.out);
  assert.doesNotMatch(rollout.out, /rollout-plan\.md|hypercare\.md|full-deployment\.md|guides/);
  passAndConfirm(ws, S, 'rollout');
  assert.equal(nextOf(ws, S).action, 'done');
  // The review page of the last phase shows what was left out and why.
  assert.match(fs.readFileSync(path.join(ws.root, S, 'review/rollout/index.html'), 'utf8'), /A-01 is the only person who gets it/);
});
