// The guidebook: one set of walks that grows with the phases. These tests
// hold its layers to each other, follow its routes for real (in a shell and
// in a browser), keep the user's marks, and catch up a product that was
// begun before the guidebook existed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  F, passSteps, BUILDER_REPORT, workspace, passAndConfirm, record, writeRules, setProfile, LOOK, changelog, nextOf, mustProve, sprintHandIn, sprintCheck, MAKER_REPORT,
  confirmSpec, confirmDirection, confirmTasks, confirmVisual, writeTexts, put, denied, ALL_COVERS, msgId, RISK, RELEASE, passSprints,
} from './helpers.mjs';
import * as X from './todo-fixture.mjs';

const G = await import('../scripts/guidebook.mjs');
const { findBrowser } = await import('../scripts/checks.mjs');
const S = 'todo';
const clone = (v) => JSON.parse(JSON.stringify(v));
const asRead = (data) => ({ ...data, problem: null });
const quoted = (spec) => X.quotesOf(spec).map((words) => ({ rel: 'notes/01-intake.md', words }));

test('the examples hold: every statement says where it comes from, and the walks, the task steps and the process fit each other', () => {
  for (const [spec, walks, tasks] of [[X.leaveSpec(), X.leaveWalks(), X.leaveTasks()], [X.todoSpec(), X.todoWalks(), X.TODO_TASKS]]) {
    assert.deepEqual(G.originProblems(spec, quoted(spec)), []);
    assert.deepEqual(G.walksProblems(spec, asRead(walks)), []);
    assert.deepEqual(G.tasksProblems(spec, asRead(walks), asRead(tasks)), []);
    const counts = G.originCounts(spec);
    assert.ok(counts.user > 0 && counts.proposed > 0, JSON.stringify(counts));
  }
});

test('a statement marked as the user\'s words must be in their notes, and a proposal must say why', () => {
  const spec = X.todoSpec();
  const quotes = quoted(spec);
  const theirs = spec.rules.find((r) => r.from.note);
  theirs.from.words = 'tasks older than a month are deleted';
  assert.match(G.originProblems(spec, quotes).join('\n'), new RegExp(`${theirs.id} is marked as the user's words, and "tasks older than a month are deleted" is not in any quotation`));
  theirs.from = { proposed: 'Obvious.' };
  assert.match(G.originProblems(spec, quotes).join('\n'), new RegExp(`${theirs.id} is marked as proposed, and "Obvious." does not say why`));
  delete theirs.from;
  assert.match(G.originProblems(spec, quotes).join('\n'), new RegExp(`${theirs.id} does not say where it comes from`));
  // A note with no quotation of theirs gives nothing to mark as theirs.
  assert.match(G.originProblems(X.todoSpec(), []).join('\n'), /that note holds no quotation of theirs/);
});

test('the walks cover the process: every step, branch, refusal and exception has its example, told with people of the cast', () => {
  const spec = X.todoSpec();
  const problems = (change) => { const w = X.todoWalks(); change(w); return G.walksProblems(spec, asRead(w)).join('\n'); };
  assert.match(problems((w) => { w.walks = w.walks.filter((x) => x.id !== 'WK-02'); }), /No walk goes from S-01 to S-03[\s\S]*No walk passes S-03/);
  assert.match(problems((w) => { w.walks = w.walks.filter((x) => x.id !== 'WK-03'); }), /No walk shows rule R-01 refusing/);
  assert.match(problems((w) => { w.walks = w.walks.filter((x) => x.id !== 'WK-05'); }), /No walk shows exception EX-02/);
  assert.match(problems((w) => { w.walks = w.walks.filter((x) => x.id !== 'WK-07'); }), /W-03 has no walk in which nothing goes wrong/);
  assert.match(problems((w) => { w.walks[0].steps[1].step = 'S-05'; }), /WK-01, step 2: "S-05" is not a step of W-01/);
  assert.match(problems((w) => { w.walks[0].steps.pop(); }), /WK-01 stops at S-01, and the workflow goes on from there/);
  assert.match(problems((w) => { w.walks[0].steps[0].who = 'P-09'; }), /a person does this step, and "who" names nobody of the cast/);
  assert.match(problems((w) => { w.walks[0].steps[0].tells = 'Noted.'; }), /"tells" does not say what happens at this step in this example/);
  assert.match(problems((w) => { w.cast = []; }), /Nobody of the cast plays A-01/);
});

test('the task steps cover every step a person does, rank the tasks, and hold a path for what goes wrong in a walk', () => {
  const spec = X.todoSpec();
  const walks = asRead(X.todoWalks());
  const problems = (change) => { const t = clone(X.TODO_TASKS); change(t); return G.tasksProblems(spec, walks, asRead(t)).join('\n'); };
  assert.match(problems((t) => { t.tasks.pop(); }), /No task step covers S-05/);
  assert.match(problems((t) => { t.tasks[1].priority = 1; }), /TK-02 and TK-01 both have priority 1 for A-01/);
  assert.match(problems((t) => { delete t.tasks[0].costs; }), /TK-01 does not say "costs"/);
  assert.match(problems((t) => { t.tasks[0].paths.shift(); }), /WK-03, step 1: R-01 happens at S-01, and no task that covers S-01 has a path for it/);
  assert.match(problems((t) => { t.tasks[0].steps[0].id = 'step-1'; }), /The steps of a task read TK-01.1, TK-01.2 and so on/);
  // The walks laid over the tasks: each walk as the task steps a person goes through.
  const resolved = Object.fromEntries(G.resolveAll(spec, walks, X.TODO_TASKS.tasks).map((r) => [r.walk.id, [r.kind, ...r.human_steps.map((s) => s.id)]]));
  assert.deepEqual(resolved['WK-01'], ['normal', 'TK-01.1', 'TK-02.1']);
  assert.deepEqual(resolved['WK-03'], ['refusal', 'TK-01.1', 'TK-01.A1']);
  assert.deepEqual(resolved['WK-04'], ['exception', 'TK-01.1', 'TK-02.1', 'TK-02.A1']);
  assert.deepEqual(resolved['WK-06'], ['normal']); // the clock does it: nothing for a person to do
  // The document the user reads is written from the same file.
  const doc = G.renderTasksDoc(spec, X.TODO_TASKS.tasks);
  assert.match(doc, /TK-01 Note a task/);
  assert.match(doc, /### When R-01 happens at step 1\n\n1\. Reads that a task needs a text/);
});

test('the user\'s results are read from their own message, line by line', () => {
  const results = G.parseResults(`${G.RESULTS_OPENING} Todo\n- WK-01 [1a2b3c4d] works\n- WK-02 [5e6f7a8b] wrong, step 3: the button should say Send\n* wk-03 [00ff00ff] wrong\nWK-04 works\nthanks`);
  assert.deepEqual(results, [
    { walk: 'WK-01', digest: '1a2b3c4d', mark: 'works', step: null, comment: '' },
    { walk: 'WK-02', digest: '5e6f7a8b', mark: 'wrong', step: 3, comment: 'the button should say Send' },
    { walk: 'WK-03', digest: '00ff00ff', mark: 'wrong', step: null, comment: '' },
  ]);
});

// A folder that holds the layers of the to-do list up to the wireframes.
function layers() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-guide-'));
  const put = (rel, content) => { const f = path.join(dir, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, typeof content === 'string' ? content : JSON.stringify(content, null, 2)); };
  const meanings = [{ id: 'act', kind: 'action' }, { id: 'refused', kind: 'feedback' }, { id: 'state', kind: 'state' }];
  put('walks.json', X.todoWalks());
  put('design/tasks.json', X.TODO_TASKS);
  put('design/wireframes/marks.json', X.todoMarks(meanings));
  put('design/wireframes/guide.json', X.TODO_PLACES);
  put('design/wireframes/messages.json', X.todoWording());
  put('design/direction/messages.json', X.todoCatalog());
  put('design/direction/interface.json', X.INTERFACE);
  const spec = X.todoSpec();
  const walks = G.readWalks(dir);
  const due = G.resolveAll(spec, walks, X.TODO_TASKS.tasks).filter((r) => r.human_steps.length);
  const route = (rel, data) => { put(rel, data); return G.readRoute(path.join(dir, rel), rel); };
  return { dir, put, spec, walks, due, route };
}

test('phase 4 says where each task step happens, with marks that show there and the message a refusal ends with', () => {
  const { dir, put, spec, walks } = layers();
  const problems = (change) => { const p = clone(X.TODO_PLACES); change(p); put('design/wireframes/guide.json', p); return G.placesProblems(dir, spec, walks, X.TODO_TASKS.tasks, G.readPlaces(dir)).join('\n'); };
  assert.equal(problems(() => {}), '');
  assert.match(problems((p) => { p.steps.pop(); }), /TK-04\.1 .* has no entry: nothing says where it happens/);
  assert.match(problems((p) => { p.steps[0].at.state = 'busy'; }), /TK-01\.1: "at" names the state "busy" of PL-01, which that place does not have/);
  assert.match(problems((p) => { p.steps[0].uses = ['MK-06']; }), /TK-01\.1: it uses MK-06, which does not show in PL-01 in the state "default"/);
  assert.match(problems((p) => { p.steps[0].uses = []; }), /TK-01\.1: "uses" names nothing the person acts on/);
  assert.match(problems((p) => { delete p.steps[1].then.message; }), /TK-01: on the path for R-01, no step shows the message that speaks for it \(MSG-01\)/);
  assert.match(problems((p) => { p.steps[1].then.state = 'default'; }), /should show MSG-01, and no mark of that place shows that message there/);
  assert.match(problems((p) => { p.steps.push({ ...p.steps[0], task_step: 'TK-09.1' }); }), /An entry is for "TK-09\.1", which is not a step of any task/);
});

test('a route is one entry for each task step of its walk, in actions the orchestrator can follow', () => {
  const { due, route } = layers();
  const problems = (kind, data) => G.routeProblems(route('route.json', data), due, kind, 'route.json').join('\n');
  assert.equal(problems('terminal', X.todoTerminalRoute()), '');
  assert.equal(problems('browser', X.todoPageRoute()), '');
  const change = (base, fn) => { const r = clone(base); fn(r); return r; };
  assert.match(problems('browser', change(X.todoPageRoute(), (r) => { delete r.start; })), /names no "start"/);
  assert.match(problems('browser', change(X.todoPageRoute(), (r) => { r.walks.shift(); })), /WK-01 \(Noor notes a task for Friday and ticks it off\) has no route/);
  assert.match(problems('browser', change(X.todoPageRoute(), (r) => { r.walks[0].steps.pop(); })), /WK-01: its route goes through TK-01\.1, and the walk goes through TK-01\.1, TK-02\.1/);
  assert.match(problems('browser', change(X.todoPageRoute(), (r) => { delete r.walks[0].steps[0].do[0].value; })), /WK-01, TK-01\.1: an action "fill" has no "value"/);
  assert.match(problems('browser', change(X.todoPageRoute(), (r) => { r.walks[0].steps[1].do = []; })), /WK-01, TK-02\.1: "do" holds no action/);
  assert.match(problems('browser', X.todoTerminalRoute()), /runs a command, and this product is read in a browser/);
  assert.match(problems('terminal', X.todoPageRoute()), /this product is used by commands/);
});

test('the orchestrator follows every walk in a shell: it reads the place and the message the program prints, and holds them to phase 4', () => {
  const { dir, put, due, route } = layers();
  const follow = () => G.followRoute({ solutionDir: dir, level: 'build', route: route('checks/guidebook.json', X.todoTerminalRoute()), due, kind: 'terminal', cwd: dir });
  for (const [rel, content] of Object.entries(X.todoUi())) put(rel, content);
  put('build/todo.js', X.todoCli());
  const good = follow();
  assert.deepEqual(good.problems, []);
  assert.deepEqual(good.record.walks.map((w) => [w.id, w.ok]), due.map((r) => [r.walk.id, true]));
  const wk4 = good.record.walks.find((w) => w.id === 'WK-04');
  assert.deepEqual(wk4.steps[0].actions.map((a) => a.command), ['node build/todo.js reset', 'node build/todo.js add Buy milk', 'node build/todo.js add Pay the rent']);
  assert.equal(wk4.steps[0].actions[2].printed, '[ ] Buy milk\n[ ] Pay the rent');
  assert.deepEqual(wk4.steps[2].shows, { place: 'PL-01', place_name: 'The list', state: 'reopened', message: 'MSG-02', message_text: 'Reopened: Pay the rent' });
  // The words of a message are those of phase 4, not the builder's.
  put('build/todo.js', X.todoCli({ refusal: 'No.' }));
  assert.deepEqual(follow().problems, ['WK-03, TK-01.A1: Message MSG-01 reads "No.", and it is worded "A task needs a text.".']);
  // So is the state the person ends in.
  put('build/todo.js', X.todoCli({ plainReopen: true }));
  assert.match(follow().problems.join('\n'), /WK-04, TK-02\.A1: After this step the person should be at The list \(PL-01, state "reopened"\), as phase 4 has it, and what came out says it is PL-01, state "default"/);
  // And what the route itself expects to be printed.
  put('build/todo.js', X.todoCli().replace("'[x] '", "'[done] '"));
  assert.match(follow().problems.join('\n'), /WK-01, TK-02\.1: "node build\/todo\.js done Call the dentist" did not print "\[x\] Call the dentist"/);
});

test('the orchestrator follows every walk in a browser, at each window size, and writes down the names of what it clicked', { skip: findBrowser() ? false : 'no browser on this machine' }, () => {
  const { dir, put, due, route } = layers();
  const sizes = [{ width: 1280, height: 800, kind: 'desktop', touch: false }, { width: 390, height: 844, kind: 'phone', touch: true }];
  const follow = (routeData = X.todoPageRoute()) => G.followRoute({ solutionDir: dir, level: 'prototype', route: route('design/prototype/guide.json', routeData), due, kind: 'browser', sizes, cwd: dir });
  put('design/prototype/index.html', X.todoPage());
  const good = follow();
  assert.deepEqual(good.problems, []);
  const wk4 = good.record.walks.find((w) => w.id === 'WK-04');
  // The instructions come from the page: the label of the field, the text of the button.
  assert.deepEqual(wk4.steps[0].actions.map((a) => [a.kind, a.label, a.value]), [['fill', 'New task', 'Buy milk'], ['click', 'Save', undefined], ['fill', 'New task', 'Pay the rent'], ['click', 'Save', undefined]]);
  assert.deepEqual(wk4.steps[2].actions.map((a) => a.label), ['Reopen Pay the rent']);
  assert.equal(wk4.steps[2].shows.message_text, 'Reopened: Pay the rent');
  // A picture of each action, with the thing outlined.
  for (const a of wk4.steps.flatMap((s) => s.actions)) assert.ok(fs.statSync(path.join(dir, G.SHOTS_DIR, 'prototype', a.shot)).size > 2000, a.shot);
  assert.deepEqual(good.record.sizes, ['1280x800', '390x844']);

  // A message worded otherwise than phase 4 has it.
  put('design/prototype/index.html', X.todoPage({ refusal: 'Please type something.' }));
  assert.match(follow().problems.join('\n'), /WK-03, TK-01\.A1 \(in a window of 1280x800\): After this step message MSG-01 reads "Please type something\.", and it is worded "A task needs a text\."/);
  // A button nobody could be told to press.
  put('design/prototype/index.html', X.todoPage({ nameless: true }));
  assert.match(follow().problems.join('\n'), /The thing at "#save" has no name a person could be told/);
  // On a phone the closed tasks are behind a button: the same route fails there, and one with the phone's own way passes.
  put('design/prototype/index.html', X.todoPage({ phoneMenu: true }));
  assert.match(follow().problems.join('\n'), /WK-04, TK-02\.A1 \(in a window of 390x844\): "#reopen-pay-the-rent" is on the page and cannot be seen, so a person cannot click it/);
  assert.deepEqual(follow(X.todoPageRoute({ phoneMenu: true })).problems, []);
  // A route that names something that is not there.
  put('design/prototype/index.html', X.todoPage());
  const off = X.todoPageRoute();
  off.walks[0].steps[1].do = [{ click: '#finish' }];
  assert.match(follow(off).problems.join('\n'), /WK-01, TK-02\.1 \(in a window of 1280x800\): Nothing on the page answers to "#finish", so there is nothing to click/);
});

// ---------- a whole product, from its first note to its rollout ----------

// The user checks walks on the page and pastes what "Copy my results" gives them.
const book = (ws) => JSON.parse(ws.must('guidebook', S, '--json'));
const results = (ws, marks) => {
  const digests = Object.fromEntries(book(ws).walks.map((w) => [w.id, w.digest]));
  return `${G.RESULTS_OPENING} Todo\n${Object.entries(marks).map(([id, m]) => `- ${id} [${digests[id]}] ${m}`).join('\n')}`;
};
const auditsPass = (ws, stage) => { const next = nextOf(ws, S); assert.equal(next.action, 'audit', `expected audits for ${stage}, got ${next.action}`); for (const agent of next.waiting) record(ws, S, stage, agent); };

test('a product without screens gets its guidebook layer by layer, the user marks it, and every sprint is checked by following its walks', () => {
  const ws = workspace();
  const put = (rel, content) => ws.write(`${S}/${rel}`, content);
  const report = (stage, maker) => put(`reports/${stage}/${maker}-r1.md`, MAKER_REPORT(stage, maker));
  const page = (stage) => fs.readFileSync(path.join(ws.root, S, `review/${stage}/index.html`), 'utf8');
  ws.bare = true;

  // Phase 1. Every statement says whether the user said it; the walks come with the spec.
  ws.must('init', S, '--name', 'Todo');
  const spec = X.todoSpec();
  spec.solution.slug = S;
  spec.technology.platform = 'A terminal on the one computer this person works at.';
  spec.technology.interface = X.INTERFACE.interface;
  ws.say(spec.goal.confirmed_words);
  for (const a of spec.assumptions) if (a.confirmed_words) ws.say(a.confirmed_words);
  ws.say(`What I do today:\n${X.quotesOf(spec).join('\n')}`);
  put('notes/01-intake.md', X.notesOf(spec));
  put('spec.json', spec);
  ws.must('begin', S, 'spec');
  report('spec', 'spec-writer');
  assert.match(ws.run('submit', S, 'spec').out, /The guidebook cannot take the layer of "spec" \(the walks against the process\):[\s\S]*walks\.json is missing/);
  const walks = X.todoWalks();
  put('walks.json', { ...walks, walks: walks.walks.filter((w) => w.id !== 'WK-03') });
  assert.match(ws.run('submit', S, 'spec').out, /No walk shows rule R-01 refusing/);
  put('walks.json', walks);
  // Nothing is marked as the user's words that they did not write.
  const invented = clone(spec);
  invented.rules.find((r) => r.from.note).from.words = 'tasks older than a month are deleted';
  put('spec.json', invented);
  assert.match(ws.run('submit', S, 'spec').out, /where each statement comes from[\s\S]*is not in any quotation of notes\/01-intake\.md/);
  put('spec.json', spec);
  const handed = ws.must('submit', S, 'spec');
  auditsPass(ws, 'spec');

  // The guidebook opens the review page, and stands on a page of its own.
  assert.match(nextOf(ws, S).action, /confirm/);
  const first = page('spec');
  assert.match(first, /Guidebook/);
  assert.match(first, /Noor notes a task for Friday and ticks it off/);
  assert.match(first, /On the train, Noor notes/);
  assert.ok(fs.existsSync(path.join(ws.root, S, 'guidebook/index.html')));
  const b1 = book(ws);
  assert.equal(b1.walks.length, 7);
  assert.ok(b1.walks.every((w) => w.level === 'spec'));
  assert.deepEqual(b1.ten_minutes, ['WK-01', 'WK-06', 'WK-07']);
  assert.match(ws.must('guidebook', S), /WK-03 {2}Noor saves a task with no text {2}\[phase 1: passed by the auditors, waits for you; not checked\]/);

  // Nobody marks a walk for the user: the marks are read from their own message.
  assert.match(ws.run('guidebook', S, 'record').out, /Nothing the user wrote holds guidebook results/);
  ws.say(results(ws, { 'WK-01': 'works', 'WK-02': 'works', 'WK-03': 'wrong, step 1: I would rather it asked me for the text again' }));
  const recorded = ws.must('guidebook', S, 'record');
  assert.match(recorded, /Recorded from the user's own message: 2 walk\(s\) work, 1 wrong/);
  assert.match(recorded, /WRONG WK-03, step 1 \(Noor saves a task with no text\): "I would rather it asked me for the text again"/);
  assert.match(ws.must('guidebook', S, 'record'), /already on record/);
  // A walk they marked as wrong blocks the confirmation, whatever they say next.
  ws.say('Yes, confirmed.');
  const blocked = ws.run('confirm', S, 'spec', '--by', 'Tester', '--words', 'Yes, confirmed.');
  assert.ok(!blocked.ok);
  assert.match(blocked.out, /WK-03/);
  assert.match(blocked.out, /wrong/);
  // The mark is taken back in their own words only.
  assert.ok(!ws.run('guidebook', S, 'withdraw', 'WK-03', '--by', 'Tester', '--words', 'It is fine after all.').ok);
  ws.say('It is fine after all.');
  assert.match(ws.must('guidebook', S, 'withdraw', 'WK-03', '--by', 'Tester', '--words', 'It is fine after all.'), /The mark on WK-03 \("wrong"\) is taken back/);
  ws.say('Yes, confirmed.');
  assert.match(ws.must('confirm', S, 'spec', '--by', 'Tester', '--words', 'Yes, confirmed.'), /2 of the 7 walk/);
  assert.deepEqual(ws.read(`${S}/state.json`).stages.spec.confirmed.walks, { checked: 2, of: 7 });
  // Results pasted from a page that is out of date are not taken for the walk as it is now.
  ws.say(`${G.RESULTS_OPENING} Todo\n- WK-04 [00000000] works`);
  assert.match(ws.must('guidebook', S, 'record'), /Not recorded, because the guidebook has moved on[\s\S]*WK-04: it changed after the page they marked it on was made/);
  // Nobody writes into the guidebook's own folder.
  assert.ok(denied(ws.guard('edit', { tool_input: { file_path: path.join(ws.root, S, 'guidebook/index.html') } })));
  assert.ok(handed.length > 0);

  // Phase 2.
  const refusing = spec.rules.filter((r) => r.refuses === true).map((r) => r.id);
  assert.deepEqual([...refusing, ...spec.exceptions.map((e) => e.id)], X.TODO_COVERS);
  ws.must('begin', S, 'design-direction');
  writeRules(ws, S, 1);
  const model = F.meaningsFor(spec, { target: 0 });
  put('design/direction/meanings.json', model);
  put('design/direction/interface.json', X.INTERFACE);
  put('design/direction/commands.md', '# What each command does when it is refused, and when there is nothing to list\n');
  put('design/direction/messages.json', X.todoCatalog());
  put('lists/design-direction.json', X.list('design-direction', [
    ['conduct', 'design/direction/commands.md', 'What a command prints when R-01 refuses it, and when the list is empty.'],
    ['words', 'design/direction/system/content-guide.md', 'One word for a task and for each of its states, as the glossary has them.'],
    ['messages', 'design/direction/messages.json', 'What A-01 must be told at each refusal and each exception.'],
    ['form', 'design/direction/interface.json', 'A terminal: the form of each design phase follows from it.'],
  ]));
  report('design-direction', 'design-lead');
  passSteps(ws, S);
  ws.must('submit', S, 'design-direction');
  passAndConfirm(ws, S, 'design-direction');
  // A phase that adds no layer still shows the walks, with what this phase decides for them.
  assert.match(page('design-direction'), /What is decided here is how the product behaves and speaks everywhere/);

  // Phase 3. The task steps are a file the orchestrator can hold to the walks; the document is written from it.
  ws.must('begin', S, 'tasks');
  put('lists/tasks.json', X.list('tasks', [['tasks', 'design/tasks.md', 'What A-01 comes to the terminal to get done, command by command.']], { leaves_out: [{ answers: 'places', why: 'A-01 does every task from the one prompt they are already at, as technology.interface says, so there is no way between places to design.' }] }));
  report('tasks', 'solution-designer');
  assert.match(ws.run('submit', S, 'tasks').out, /The guidebook cannot take the layer of "tasks"[\s\S]*design\/tasks\.json is missing/);
  const short = clone(X.TODO_TASKS);
  short.tasks[0].paths.shift();
  put('design/tasks.json', short);
  assert.match(ws.run('submit', S, 'tasks').out, /WK-03, step 1: R-01 happens at S-01, and no task that covers S-01 has a path for it/);
  put('design/tasks.json', X.TODO_TASKS);
  ws.must('submit', S, 'tasks');
  assert.match(fs.readFileSync(path.join(ws.root, S, 'design/tasks.md'), 'utf8'), /TK-02 Tick a task off/);
  auditsPass(ws, 'tasks');
  const b3 = book(ws);
  assert.ok(b3.walks.filter((w) => w.id !== 'WK-06').every((w) => w.level === 'tasks'));
  assert.deepEqual(b3.ten_minutes, ['WK-01']);
  // What they checked as a story has gone deeper since: it is theirs to check again, and it does not block.
  const wk1 = b3.marks.find((m) => m.id === 'WK-01');
  assert.equal(wk1.current, false);
  assert.equal(wk1.deeper, true);
  assert.match(page('tasks'), /Types the task, with a day if it has one, and saves it/);
  ws.say('Yes, confirmed.');
  assert.match(ws.must('confirm', S, 'tasks', '--by', 'Tester', '--words', 'Yes, confirmed.'), /0 of the 7 walk/);

  // Phase 4. Where each task step happens, and what shows after it.
  ws.must('begin', S, 'wireframes');
  put('design/wireframes/session.md', `# Session\n\n## TK-01 Note a task\n\n\`\`\`\n$ todo add "Call the dentist"\nNoted: Call the dentist\n\`\`\`\n\n${Object.keys(X.TODO_WORDING).join(' ')}\n`);
  put('design/wireframes/messages.json', X.todoWording());
  put('design/wireframes/marks.json', X.todoMarks(model.meanings));
  put('lists/wireframes.json', X.list('wireframes', [
    ['meets', 'design/wireframes/session.md', 'What A-01 types for each task and what the program prints back.'],
    ['wording', 'design/wireframes/messages.json', 'The exact line printed at each refusal and exception.'],
    ['states', 'design/wireframes/session.md', 'What is printed for a list with nothing in it, with one task, and with more than fits the window.'],
  ]));
  report('wireframes', 'solution-designer');
  assert.match(ws.run('submit', S, 'wireframes').out, /The guidebook cannot take the layer of "wireframes"[\s\S]*design\/wireframes\/guide\.json is missing/);
  const lost = clone(X.TODO_PLACES);
  delete lost.steps[1].then.message;
  put('design/wireframes/guide.json', lost);
  assert.match(ws.run('submit', S, 'wireframes').out, /on the path for R-01, no step shows the message that speaks for it/);
  put('design/wireframes/guide.json', X.TODO_PLACES);
  ws.must('submit', S, 'wireframes');
  passAndConfirm(ws, S, 'wireframes');
  assert.match(page('wireframes'), /A task needs a text\./);
  assert.ok(book(ws).walks.filter((w) => w.id !== 'WK-06').every((w) => w.level === 'wireframes'));

  // Phase 5.
  ws.must('begin', S, 'visual-system');
  setProfile(ws);
  fs.appendFileSync(path.join(ws.root, 'profile.md'), '\nWhat people know it by: every line it prints starts with todo>\n');
  ws.write(`${LOOK(S)}/look.json`, { version: 2, brand: { 'the prompt': { value: 'every line it prints starts with todo>', source: 'profile.md' } }, changelog: changelog(S, 2) });
  for (const [rel, content] of Object.entries(F.terminalLook(model.meanings))) put(rel, content);
  put('design/visual/output.md', '# Printed text\n\nOne fact per line, the state first. A late task starts with the late mark.\n');
  put('lists/visual-system.json', X.list('visual-system', [
    ['presents', ['design/visual/system/look.json', 'design/visual/output.md'], 'How the printed lines are ordered and marked.'],
    ['recognisable', 'design/visual/system/look.json', 'The prompt, which the user already shows under this name.'],
    ['used', 'design/visual/system/components.json', 'The one thing the transcript uses: a line of output, in one variant per meaning.'],
  ]));
  report('visual-system', 'design-lead');
  assert.equal(passSteps(ws, S).action, 'work');
  ws.must('submit', S, 'visual-system');
  passAndConfirm(ws, S, 'visual-system');

  // Phase 6 does not apply: the guidebook has no layer there, and asks for none.
  ws.must('begin', S, 'prototype');
  put('design/prototype/does-not-apply.md', `# Why this phase does not apply\n\n${X.INTERFACE.answers.prototype.why}\n`);
  report('prototype', 'ui-designer');
  ws.must('submit', S, 'prototype');
  passAndConfirm(ws, S, 'prototype');

  // Phase 7.
  ws.must('begin', S, 'architecture');
  const ids = [];
  for (const w of spec.workflows) for (const st of w.steps) ids.push(st.id);
  for (const key of ['rules', 'records', 'exceptions']) for (const x of spec[key]) ids.push(x.id);
  for (const e of spec.entities) for (const t of e.transitions || []) ids.push(t.id);
  ids.push(...X.RISKS.map((r) => r.id));
  put('architecture/architecture.md', `# How it is built\n\nOne program. The tasks are one file in the home folder.\n\nWhere each is enforced: ${[...spec.entities.map((e) => e.id), ...ids].join(', ')}.\n`);
  put('architecture/build-plan.json', { stack: 'node', code_paths: ['build'], test_paths: ['checks'], test_command: 'node --test', test_report: { format: 'tap' }, interface: F.terminalInterface('build', 'checks'), run_command: 'node build/todo.js', setup_command: 'node -e 0', deploy_guide: 'build/INSTALL.md', messages_path: 'build/messages.json', rules_in: ['build/rules.json'], risks: X.RISKS, slices: [{ id: 'SL-01', name: 'note, list and tick off', covers: ids, places: ['PL-01'], depends_on: [], done_when: 'A-01 can note a task and tick it off.' }], not_in_code: [], release: X.RELEASE });
  put('lists/architecture.json', X.list('architecture', [
    ['plan', 'architecture/build-plan.json', 'One slice: the whole program is small enough to be built and proven at once.'],
    ['risks', 'architecture/build-plan.json', 'Losing the file of tasks, and a pasted text that breaks it.'],
    ['enforced', 'architecture/architecture.md', 'Where the one program enforces each rule before it writes.'],
    ['kept', 'architecture/architecture.md', 'One file of tasks in the home folder, and how long a finished task stays in it.'],
  ]));
  report('architecture', 'architect');
  ws.must('submit', S, 'architecture');
  passAndConfirm(ws, S, 'architecture');

  // Phase 8. The QA Engineer writes the route through the product, among its tests,
  // and the orchestrator follows it at every sprint: nobody reports that a walk works.
  ws.must('begin', S, 'build');
  const msgs = Object.keys(X.TODO_WORDING);
  const inData = spec.rules.find((r) => r.refuses === false).id;
  const marksOf = [...ids.filter((id) => id !== inData), ...msgs].map((id) => `// ${id}`).join('\n');
  const program = (options) => `${marksOf}\n${X.todoCli(options)}`;
  ws.project('build/INSTALL.md', 'How to install it on your own computer. '.repeat(20));
  ws.project('build/todo.js', program({ refusal: 'No.' }));
  ws.project('build/rules.json', JSON.stringify({ [inData]: { days: 30 } }));
  ws.project('checks/todo.test.js', ids.map((id) => `// ${id}`).join('\n') + '\n');
  // The program prints every line through the one component of the design system, with its mark and its message.
  for (const [rel, content] of Object.entries(X.todoUi(model.meanings))) ws.project(rel, content);
  let wrong = true;
  while (nextOf(ws, S).action === 'sprint-build') {
    sprintHandIn(ws, S);
    ws.project('checks/spec-tests/spec.test.js', F.specTests(mustProve(ws, S)));
    ws.project('checks/spec-tests/guidebook.json', JSON.stringify(X.todoTerminalRoute(), null, 2));
    if (wrong) {
      const failed = sprintCheck(ws, S, 'tester');
      assert.match(failed.out, /WK-03, TK-01\.A1: Message MSG-01 reads "No\.", and it is worded "A task needs a text\."/);
      ws.project('build/todo.js', program());
      wrong = false;
      ws.write(`${S}/reports/build/sprints/SL-01/builder-r2.md`, BUILDER_REPORT('SL-01', 2));
      ws.must('sprint', S, 'submit');
    }
    for (const agent of ['tester', 'code-reviewer']) { const r = sprintCheck(ws, S, agent); assert.ok(r.ok, r.out); }
  }
  const proven = ws.must('submit', S, 'build');
  assert.match(proven, /PASSED: the whole product/);
  const made = ws.read(`${S}/guidebook/build.json`);
  assert.deepEqual(made.walks.map((w) => [w.id, w.ok]), ['WK-01', 'WK-02', 'WK-03', 'WK-04', 'WK-05', 'WK-07'].map((id) => [id, true]));
  auditsPass(ws, 'build');
  // The guide the user reads is written from what the orchestrator did and saw.
  const last = page('build');
  assert.match(last, /node build\/todo\.js add Buy milk/);
  assert.match(last, /Reopened: Pay the rent/);
  const b8 = book(ws);
  assert.ok(b8.walks.filter((w) => w.id !== 'WK-06').every((w) => w.level === 'build'), JSON.stringify(b8.walks));
  // They try it, and mark every walk as working.
  ws.say(results(ws, Object.fromEntries(b8.walks.map((w) => [w.id, 'works']))));
  assert.match(ws.must('guidebook', S, 'record'), /7 walk\(s\) work, 0 wrong/);
  ws.say('Yes, confirmed.');
  assert.match(ws.must('confirm', S, 'build', '--by', 'Tester', '--words', 'Yes, confirmed.'), /7 of the 7 walk/);
});

// ---------- a product with screens, up to the prototype ----------

// The leave request of the examples, drawn as one place in three states. Each
// refusal and each exception has a mark that shows its message there.
const LEAVE_MESSAGES = Object.fromEntries(ALL_COVERS.map((covers, i) => [covers[0], msgId(i)]));
const leaveMarks = () => {
  const marks = clone(F.MARKS);
  let n = marks.places[0].marks.length;
  for (const [id, message] of Object.entries(LEAVE_MESSAGES)) {
    if (marks.places[0].marks.some((m) => m.message === message)) continue;
    marks.places[0].marks.push({ id: `MK-${String(++n).padStart(2, '0')}`, meaning: id.startsWith('R-') ? 'refused' : 'trouble', in: [id.startsWith('R-') ? 'refused' : 'failed'], message });
  }
  return marks;
};
// Where each task step happens: a step of a path ends with the person being told.
const leavePlaces = (tasks) => ({ steps: tasks.tasks.flatMap((t) => [
  ...t.steps.map((st) => ({ task_step: st.id, at: { place: 'PL-01', state: 'default' }, uses: ['MK-01'], then: { place: 'PL-01', state: 'default' } })),
  ...(t.paths || []).flatMap((p) => p.steps.map((st) => { const state = p.when.startsWith('R-') ? 'refused' : 'failed'; return { task_step: st.id, at: { place: 'PL-01', state: 'default' }, uses: ['MK-01'], then: { place: 'PL-01', state, message: LEAVE_MESSAGES[p.when] } }; })),
]) });
// The prototype is one page for each state; a click moves to the page the walk comes to next.
const MOVES = '<script>document.addEventListener("click", (e) => { const next = location.hash.slice(1).split(",").filter(Boolean); if (e.target.closest("button") && next.length) location.href = next[0] + ".html#" + next.slice(1).join(","); });</script>';
const leavePrototype = () => F.prototypeFiles({ head: MOVES, change: leaveThings });
// `product`: the same walks through the built product, which is one page that takes its state from its address.
const leaveRoute = (spec, walks, tasks, places, { product = false } = {}) => {
  const then = new Map(places.steps.map((e) => [e.task_step, e.then.state]));
  const pageOf = (state) => (state === 'default' ? 'index' : state);
  const first = product ? 'app/pages/request.html?state=default' : 'design/prototype/index.html';
  return { start: first, walks: G.resolveAll(spec, asRead(walks), tasks.tasks).filter((r) => r.human_steps.length).map((r) => ({
    walk: r.walk.id,
    start: `${first}#${r.human_steps.map((st) => (product ? then.get(st.id) : pageOf(then.get(st.id)))).join(',')}`,
    steps: r.human_steps.map((st) => ({ task_step: st.id, do: [{ click: '[data-mark=MK-01]' }] })),
  })) };
};
const PRODUCT_MOVES = '<script>document.addEventListener("click", (e) => { const next = location.hash.slice(1).split(",").filter(Boolean); if (e.target.closest("button") && next.length) location.href = "request.html?state=" + next[0] + "#" + next.slice(1).join(","); });</script>';
const leaveThings = (list, state) => {
  const marks = leaveMarks().places[0].marks;
  const more = marks.filter((m) => m.message && !['MK-05', 'MK-06'].includes(m.id) && m.in.includes(state)).map((m) => ({ ds: 'notice', variant: state === 'refused' ? 'refusal' : 'fault', mark: m.id, message: m.message, text: F.WORDING(m.message) }));
  return [...list.slice(0, 2), ...more, ...list.slice(2)];
};

test('a product with screens: by phase 6 the orchestrator has clicked through every walk in the prototype, and the guide says what to click', { skip: findBrowser() ? false : 'no browser on this machine' }, () => {
  const ws = workspace();
  const slug = 'leave';
  const put = (rel, content) => ws.write(`${slug}/${rel}`, content);
  const page = (stage) => fs.readFileSync(path.join(ws.root, slug, `review/${stage}/index.html`), 'utf8');
  const levels = () => JSON.parse(ws.must('guidebook', slug, '--json')).walks.map((w) => w.level);
  const [spec, walks, tasks] = [X.leaveSpec(), X.leaveWalks(), X.leaveTasks()];
  ws.must('init', slug, '--name', 'Leave');
  ws.say(spec.goal.confirmed_words);
  for (const a of spec.assumptions) if (a.confirmed_words) ws.say(a.confirmed_words);
  ws.say(`How it goes today:\n${X.quotesOf(spec).join('\n')}`);
  put('notes/01-intake.md', X.notesOf(spec));
  put('spec.json', spec);
  put('walks.json', walks);
  ws.must('begin', slug, 'spec');
  ws.must('submit', slug, 'spec');
  passAndConfirm(ws, slug, 'spec');
  // Each statement of the story says whose it is.
  assert.match(page('spec'), /your words/);
  assert.match(page('spec'), /proposed/);
  confirmDirection(ws, slug, 1);
  put('design/tasks.json', tasks);
  confirmTasks(ws, slug);

  ws.must('begin', slug, 'wireframes');
  put('design/wireframes/index.html', '<!doctype html><title>Leave request</title><main data-place="PL-01" data-task="TK-01"><h1>Leave request</h1></main>');
  writeTexts(ws, slug);
  put('design/wireframes/marks.json', leaveMarks());
  const places = leavePlaces(tasks);
  put('design/wireframes/guide.json', places);
  ws.must('submit', slug, 'wireframes');
  passAndConfirm(ws, slug, 'wireframes');
  // In phase 4 the guide takes the user to the page of each step and says what they use there.
  assert.match(page('wireframes'), /design\/wireframes\/index\.html/);
  confirmVisual(ws, slug, 2);

  ws.must('begin', slug, 'prototype');
  ws.plain = true; // the prototype below is this test's own
  for (const [rel, content] of Object.entries(leavePrototype())) put(rel, content);
  put('design/usability-test.md', '# Test\n');
  assert.match(ws.run('submit', slug, 'prototype').out, /The guidebook cannot take the layer of "prototype" \(every walk followed in the prototype\):[\s\S]*design\/prototype\/guide\.json is missing/);
  // A route that does not end where phase 4 says the person ends: the UI Designer cannot move the goal.
  const route = leaveRoute(spec, walks, tasks, places);
  const astray = clone(route);
  astray.walks[0].start = 'design/prototype/index.html#refused';
  put('design/prototype/guide.json', astray);
  const refused = ws.run('submit', slug, 'prototype').out;
  assert.match(refused, /WK-01, TK-01\.1 \(in a window of \d+x\d+\): After this step the person should now be on Leave request \(PL-01, state "default"\), as the wireframes have it, and what shows is PL-01, state "refused"/);
  put('design/prototype/guide.json', route);
  const handed = ws.must('submit', slug, 'prototype');
  assert.match(handed, new RegExp(`The orchestrator followed every walk through the prototype itself \\(${route.walks.length} walk\\(s\\), at \\d window size\\(s\\)\\)`));
  passAndConfirm(ws, slug, 'prototype');
  // Click by click, from what the orchestrator found on the pages, with a picture of each click.
  const guide = page('prototype');
  assert.match(guide, /Click <strong>Ask for leave<\/strong>\./);
  assert.match(guide, /You should see/);
  assert.match(guide, /Wording of MSG-01\./);
  assert.match(guide, /src="data:image\/jpeg;base64,/);
  assert.ok(levels().filter((l) => l === 'prototype').length === route.walks.length, levels().join(' '));
  const record = ws.read(`${slug}/guidebook/prototype.json`);
  assert.equal(record.walks.length, route.walks.length);
  assert.ok(record.walks.every((w) => w.ok));
});

// ---------- a product begun before the guidebook ----------

// A leave request product that was confirmed through its build before the guidebook existed.
function builtBefore(ws, slug) {
  ws.must('init', slug, '--name', 'Demo');
  confirmSpec(ws, slug);
  confirmDirection(ws, slug, 1);
  confirmTasks(ws, slug);
  ws.must('begin', slug, 'wireframes');
  ws.write(`${slug}/design/wireframes/index.html`, '<!doctype html><title>Leave request</title><main data-place="PL-01" data-task="TK-01"><h1>Leave request</h1></main>');
  writeTexts(ws, slug);
  ws.write(`${slug}/design/wireframes/marks.json`, leaveMarks());
  ws.must('submit', slug, 'wireframes');
  passAndConfirm(ws, slug, 'wireframes');
  confirmVisual(ws, slug, 2);
  ws.must('begin', slug, 'prototype');
  ws.plain = true;
  for (const [rel, content] of Object.entries(leavePrototype())) ws.write(`${slug}/${rel}`, content);
  ws.write(`${slug}/design/usability-test.md`, '# Test\n');
  ws.must('submit', slug, 'prototype');
  passAndConfirm(ws, slug, 'prototype');
  ws.must('begin', slug, 'architecture');
  ws.write(`${slug}/architecture/architecture.md`, '# Architecture\n');
  ws.write(`${slug}/architecture/data-model.md`, '# Data\n');
  const spec = ws.read(`${slug}/spec.json`);
  const ids = [];
  for (const w of spec.workflows) for (const st of w.steps) ids.push(st.id);
  for (const key of ['rules', 'records', 'exceptions']) for (const x of spec[key]) ids.push(x.id);
  for (const e of spec.entities) for (const t of e.transitions || []) ids.push(t.id);
  ids.push(RISK.id);
  ws.write(`${slug}/architecture/build-plan.json`, { risks: [RISK], stack: 'node', code_paths: ['app'], test_paths: ['tests'], test_command: 'node --test', test_report: { format: 'tap' }, run_command: 'node app/main.js', setup_command: 'node -e 0', deploy_guide: 'app/DEPLOY.md', tokens_path: 'app/tokens.css', messages_path: 'app/messages.json', settings_path: 'app/settings.json', interface: F.PLAN_INTERFACE, slices: [{ id: 'SL-01', name: 'all', covers: ids, places: ['PL-01'], depends_on: [], done_when: 'done' }], not_in_code: [], release: RELEASE });
  ws.must('submit', slug, 'architecture');
  passAndConfirm(ws, slug, 'architecture');
  ws.must('begin', slug, 'build');
  const all = [...ids, ...ALL_COVERS.map((_, i) => msgId(i))];
  ws.project('app/DEPLOY.md', 'Deployment guide. '.repeat(30));
  ws.project('app/main.js', all.map((id) => `// ${id}`).join('\n') + '\n');
  ws.project('tests/main.test.js', all.map((id) => `// ${id}`).join('\n') + '\n');
  for (const [rel, content] of Object.entries(F.productFiles({ head: PRODUCT_MOVES, change: leaveThings }))) ws.project(rel, content);
  passSprints(ws, slug);
  ws.must('submit', slug, 'build');
  passAndConfirm(ws, slug, 'build');
}

test('a product confirmed through its build before the guidebook is caught up to click-by-click instructions on the product, and no phase is opened again', { skip: findBrowser() ? false : 'no browser on this machine' }, () => {
  const ws = workspace();
  const slug = 'demo';
  builtBefore(ws, slug);
  const before = ws.read(`${slug}/state.json`);
  const confirmedAt = (state) => Object.fromEntries(Object.entries(state.stages).map(([id, st]) => [id, [st.status, st.confirmed && st.confirmed.at]]));
  const spec = ws.read(`${slug}/spec.json`);
  const [walks, tasks] = [X.leaveWalks(), X.leaveTasks()];
  const places = leavePlaces(tasks);
  const edit = (file) => denied(ws.guard('edit', { tool_input: { file_path: file } }));
  const levels = () => JSON.parse(ws.must('guidebook', slug, '--json')).walks.map((w) => w.level);

  ws.must('guidebook', slug, 'open', 'spec');
  ws.write(`${slug}/walks.json`, walks);
  for (const agent of ['spec-auditor', 'domain-guardian']) ws.write(`${slug}/reports/guidebook/${agent}.md`, VERDICT(agent));
  assert.match(ws.must('guidebook', slug, 'add', 'spec'), /Next: guidebook demo open tasks/);
  // One layer at a time, in the order of the phases.
  assert.match(ws.run('guidebook', slug, 'open', 'wireframes').out, /The task steps come before this layer: guidebook demo open tasks/);
  ws.must('guidebook', slug, 'open', 'tasks');
  ws.write(`${slug}/design/tasks.json`, tasks);
  assert.match(ws.run('guidebook', slug, 'open', 'wireframes').out, /The layer of "tasks" is open and not added yet/);
  assert.match(ws.must('guidebook', slug, 'add', 'tasks'), /Next: guidebook demo open wireframes/);

  // Phase 4: where each step happens, held to the marks the user confirmed.
  assert.ok(edit(path.join(ws.root, slug, 'design/wireframes/guide.json')));
  ws.must('guidebook', slug, 'open', 'wireframes');
  assert.ok(!edit(path.join(ws.root, slug, 'design/wireframes/guide.json')));
  assert.ok(edit(path.join(ws.root, slug, 'design/wireframes/marks.json')));
  const off = clone(places);
  off.steps[0].uses = ['MK-05'];
  ws.write(`${slug}/design/wireframes/guide.json`, off);
  assert.match(ws.run('guidebook', slug, 'add', 'wireframes').out, /The layer of "wireframes" does not hold \(where each task step happens\):[\s\S]*it uses MK-05, which does not show in PL-01 in the state "default"/);
  ws.write(`${slug}/design/wireframes/guide.json`, places);
  assert.match(ws.must('guidebook', slug, 'add', 'wireframes'), /Next: guidebook demo open prototype/);

  // Phase 6: the orchestrator follows every walk through the prototype the user confirmed.
  ws.must('guidebook', slug, 'open', 'prototype');
  const route = leaveRoute(spec, walks, tasks, places);
  const astray = clone(route);
  astray.walks[0].start = 'design/prototype/index.html#refused';
  ws.write(`${slug}/design/prototype/guide.json`, astray);
  assert.match(ws.run('guidebook', slug, 'add', 'prototype').out, /The layer of "prototype" does not hold \(every walk followed in the prototype\):[\s\S]*WK-01, TK-01\.1/);
  ws.write(`${slug}/design/prototype/guide.json`, route);
  const proto = ws.must('guidebook', slug, 'add', 'prototype');
  assert.match(proto, /The orchestrator followed every walk through the prototype itself/);
  assert.match(proto, /Next: guidebook demo open build/);

  // Phase 8: the route is the QA Engineer's, among its tests; nothing else of the product may change.
  const productRoute = path.join(ws.dir, 'tests/spec-tests/guidebook.json');
  assert.ok(edit(productRoute));
  assert.match(ws.must('guidebook', slug, 'open', 'build'), /one new file: tests\/spec-tests\/guidebook\.json/);
  assert.ok(!edit(productRoute));
  assert.ok(edit(path.join(ws.dir, 'tests/spec-tests/spec.test.js')));
  assert.ok(edit(path.join(ws.dir, 'app/main.js')));
  ws.project('tests/spec-tests/guidebook.json', JSON.stringify(leaveRoute(spec, walks, tasks, places, { product: true }), null, 2));
  const main = fs.readFileSync(path.join(ws.dir, 'app/main.js'), 'utf8');
  ws.project('app/main.js', `${main}// a fix slipped in on the way\n`);
  assert.match(ws.run('guidebook', slug, 'add', 'build').out, /Files of the product changed while the route was written/);
  ws.project('app/main.js', main);
  assert.match(ws.must('guidebook', slug, 'add', 'build'), /Every confirmed phase has its layer/);

  // Every phase stands exactly as the user confirmed it, and the guide now goes down to the clicks on the product.
  const after = ws.read(`${slug}/state.json`);
  assert.deepEqual(confirmedAt(after), confirmedAt(before));
  assert.equal(nextOf(ws, slug).action, 'begin');
  assert.ok(levels().filter((l) => l === 'build').length === route.walks.length, levels().join(' '));
  assert.ok(edit(productRoute));
  const page = fs.readFileSync(path.join(ws.root, slug, 'guidebook/index.html'), 'utf8');
  assert.match(page, /Click <strong>Ask for leave<\/strong>\./);
  assert.match(page, / · on the product/);
  // The next phase goes on as it would have.
  ws.must('begin', slug, 'rollout');
});

const VERDICT = (agent) => `# The walks, read by ${agent}\n\n${'Each walk was read against the confirmed spec, step by step, and against the notes of the user. '.repeat(4)}\n\nVerdict: pass\n`;

test('a product begun before the guidebook is asked nothing, and is caught up one confirmed phase at a time without reopening any', () => {
  const ws = workspace();
  const slug = 'demo';
  ws.must('init', slug, '--name', 'Demo');
  confirmSpec(ws, slug);
  confirmDirection(ws, slug, 1);
  confirmTasks(ws, slug);
  // Nothing was asked of it on the way, and its review pages have no guidebook.
  assert.doesNotMatch(fs.readFileSync(path.join(ws.root, slug, 'review/tasks/index.html'), 'utf8'), /Guidebook/);
  assert.match(ws.run('guidebook', slug).out, /was begun before the guidebook existed[\s\S]*guidebook demo open spec/);
  assert.match(ws.run('guidebook', slug, 'open', 'tasks').out, /The walks come first: guidebook demo open spec/);

  // The confirmed spec stays locked, except for the one new file.
  const file = (rel) => path.join(ws.root, slug, rel);
  const write = (rel) => ws.guard('edit', { tool_input: { file_path: file(rel) } });
  assert.ok(denied(write('walks.json')));
  assert.match(ws.must('guidebook', slug, 'open', 'spec'), /"spec" stays confirmed and locked, except for one new file: demo\/walks\.json/);
  assert.ok(!denied(write('walks.json')));
  assert.ok(denied(write('spec.json')));
  assert.match(ws.run('guidebook', slug, 'add', 'spec').out, /walks\.json is not written yet/);
  const walks = X.leaveWalks();
  ws.write(`${slug}/walks.json`, { ...walks, walks: walks.walks.slice(1) });
  assert.match(ws.run('guidebook', slug, 'add', 'spec').out, /The layer of "spec" does not hold \(the walks against the process\)/);
  ws.write(`${slug}/walks.json`, walks);
  // Nobody judges walks they wrote: the two auditors of phase 1 read them first.
  assert.match(ws.run('guidebook', slug, 'add', 'spec').out, /Its report is missing: reports\/guidebook\/spec-auditor\.md/);
  ws.write(`${slug}/reports/guidebook/spec-auditor.md`, VERDICT('spec-auditor'));
  ws.write(`${slug}/reports/guidebook/domain-guardian.md`, VERDICT('domain-guardian').replace('Verdict: pass', 'Verdict: fail'));
  assert.match(ws.run('guidebook', slug, 'add', 'spec').out, /did not pass the walks/);
  ws.write(`${slug}/reports/guidebook/domain-guardian.md`, VERDICT('domain-guardian'));
  // Catching up changes nothing the user confirmed.
  const specFile = file('spec.json');
  const before = fs.readFileSync(specFile, 'utf8');
  fs.writeFileSync(specFile, before.replace('"workshop_spec": 3', '"workshop_spec": 4'));
  assert.match(ws.run('guidebook', slug, 'add', 'spec').out, /changes nothing else of what the user confirmed\. These differ: spec\.json/);
  fs.writeFileSync(specFile, before);
  const added = ws.must('guidebook', slug, 'add', 'spec');
  assert.match(added, /The layer of "spec" holds and is part of that phase now/);
  assert.match(added, /Next: guidebook demo open tasks/);
  // Every phase is still confirmed, and the walks are locked with the spec now.
  const state = ws.read(`${slug}/state.json`);
  assert.deepEqual(['spec', 'design-direction', 'tasks'].map((id) => state.stages[id].status), ['confirmed', 'confirmed', 'confirmed']);
  assert.equal(nextOf(ws, slug).action, 'begin');
  assert.ok(denied(write('walks.json')));
  const shown = JSON.parse(ws.must('guidebook', slug, '--json'));
  assert.equal(shown.walks.length, walks.walks.length);
  assert.ok(shown.walks.every((w) => w.level === 'spec'));

  // The tasks: the same tasks the user confirmed, with their steps written down.
  assert.match(ws.must('guidebook', slug, 'open', 'tasks'), /one new file: demo\/design\/tasks\.json/);
  assert.match(ws.run('guidebook', slug, 'open', 'spec').out, /already there/);
  ws.write(`${slug}/design/tasks.json`, X.leaveTasks());
  const lastLayer = ws.must('guidebook', slug, 'add', 'tasks');
  assert.match(lastLayer, /Every confirmed phase has its layer/);
  assert.match(lastLayer, /To add it: guidebook demo open origins/);
  assert.ok(JSON.parse(ws.must('guidebook', slug, '--json')).walks.some((w) => w.level === 'tasks'));
  // What is left: which statements of phase 1 the user said, and which the team proposed.
  // Only the marks are added to the confirmed spec; code compares the rest with what was confirmed.
  assert.ok(denied(write('spec.json')));
  assert.match(ws.must('guidebook', slug, 'open', 'origins'), /One thing may be added to demo\/spec\.json/);
  assert.ok(!denied(write('spec.json')));
  assert.ok(denied(write('walks.json')));
  const marked = X.leaveSpec();
  const confirmed = ws.read(`${slug}/spec.json`);
  // The marked example is the confirmed spec with its marks, and nothing else.
  ws.write(`${slug}/spec.json`, { ...marked, solution: confirmed.solution });
  ws.write(`${slug}/notes/01-intake.md`, X.notesOf(marked));
  assert.match(ws.run('guidebook', slug, 'add', 'origins').out, /quotes the user with words that are in no message of theirs/);
  ws.say(`How it goes today:\n${X.quotesOf(marked).join('\n')}`);
  // A statement reworded on the way is not a mark.
  const reworded = clone({ ...marked, solution: confirmed.solution });
  reworded.rules[0].statement = `${reworded.rules[0].statement} Unless a supervisor says otherwise.`;
  ws.write(`${slug}/spec.json`, reworded);
  assert.match(ws.run('guidebook', slug, 'add', 'origins').out, /The spec differs from the one the user confirmed in more than its marks: R-01/);
  // Nor is a quotation that is not in the notes.
  const invented = clone({ ...marked, solution: confirmed.solution });
  invented.rules.find((r) => r.from.note).from.words = 'nobody may take more than five days';
  ws.write(`${slug}/spec.json`, invented);
  assert.match(ws.run('guidebook', slug, 'add', 'origins').out, /is not in any quotation of notes\/01-intake\.md/);
  ws.write(`${slug}/spec.json`, { ...marked, solution: confirmed.solution });
  // Whether a quotation says what its statement says is read by the Domain Expert, not by who marked it.
  assert.match(ws.run('guidebook', slug, 'add', 'origins').out, /Its report is missing: reports\/guidebook\/origins-domain-guardian\.md/);
  ws.write(`${slug}/reports/guidebook/origins-domain-guardian.md`, VERDICT('domain-guardian'));
  const origins = ws.must('guidebook', slug, 'add', 'origins');
  assert.match(origins, /Every statement of phase 1 now says where it comes from: \d+ in the user's own words, \d+ proposed by the team\. No statement changed, and the phase stays confirmed/);
  assert.deepEqual(['spec', 'design-direction', 'tasks'].map((id) => ws.read(`${slug}/state.json`).stages[id].status), ['confirmed', 'confirmed', 'confirmed']);
  assert.ok(denied(write('spec.json')));
  assert.match(fs.readFileSync(file('guidebook/index.html'), 'utf8'), /your words/);
  assert.match(ws.run('guidebook', slug, 'open', 'origins').out, /already says where each statement comes from/);
  // The phase that comes next adds its own layer when it is handed in.
  ws.must('begin', slug, 'wireframes');
  ws.write(`${slug}/design/wireframes/index.html`, '<!doctype html><title>wireframes</title>');
  writeTexts(ws, slug);
  put(ws, slug, F.marksFiles());
  assert.match(ws.run('submit', slug, 'wireframes').out, /The guidebook cannot take the layer of "wireframes"[\s\S]*guide\.json is missing/);
});

test('the reference examples and the page stand together: a guidebook page is one file that opens anywhere', () => {
  const { dir, spec } = layers();
  const read = G.readGuidebook(path.join(dir, '..'), dir, spec);
  assert.equal(read.walks.length, 7);
  const html = G.guidebookPage({ name: 'Todo', pageStyle: '', html: G.guidebookHtml({ solutionDir: dir, slug: S, name: 'Todo', book: read, marks: {}, labelOf: () => ({ text: 'phase 4: being worked on', cls: 'building' }) }) });
  assert.match(html, /^<!doctype html>/i);
  assert.match(html, /Copy my results/);
  assert.match(html, /Noor ticks off the wrong task/);
  assert.match(html, /The list/);
  assert.doesNotMatch(html, /<script[^>]+src=|<link[^>]+href=/i);
});
