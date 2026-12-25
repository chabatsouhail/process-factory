// The guidebook: one set of walks that grows with the phases. These tests
// hold its layers to each other, follow its routes for real (in a shell and
// in a browser), and keep the user's marks and answers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  F, passSteps, BUILDER_REPORT, workspace, passAndConfirm, record, writeRules, setProfile, LOOK, changelog, nextOf, mustProve, sprintHandIn, sprintCheck, MAKER_REPORT,
  confirmSpec, confirmDirection, confirmTasks, confirmVisual, writeTexts, put, denied, ALL_COVERS, msgId, RISK, RELEASE, passSprints, WIREFRAME_PAGE,
  leaveMarks, leavePlaces, leavePrototype, leaveRoute, leaveThings, MOVES, PRODUCT_MOVES, writeSpec, quotesByNote, quotesOf, passAudits,
} from './helpers.mjs';
import * as X from './todo-fixture.mjs';
import * as PT from '../scripts/points.mjs';

const G = await import('../scripts/guidebook.mjs');
const { findBrowser } = await import('../scripts/checks.mjs');
const S = 'todo';
const clone = (v) => JSON.parse(JSON.stringify(v));
const asRead = (data) => ({ ...data, problem: null });

test('the examples hold: every statement says where it comes from, and the walks, the task steps and the process fit each other', () => {
  for (const [spec, walks, tasks] of [[X.leaveSpec(), X.leaveWalks(), X.leaveTasks()], [X.todoSpec(), X.todoWalks(), X.TODO_TASKS]]) {
    assert.deepEqual(PT.pointsProblems(spec, quotesOf(spec)), []);
    assert.deepEqual(PT.questionsProblems(spec, quotesOf(spec)), []);
    assert.deepEqual(G.walksProblems(spec, asRead(walks)), []);
    assert.deepEqual(G.tasksProblems(spec, asRead(walks), asRead(tasks)), []);
    const counts = PT.countsOf(PT.standing(spec, {}));
    assert.ok(counts.said > 0 && counts.proposed > 0 && counts.said + counts.proposed === counts.total, JSON.stringify(counts));
  }
});

test('every statement of phase 1 is a point: marked as the user\'s words, which must be in their notes, or as a proposal, which must say why', () => {
  const spec = X.todoSpec();
  const quotes = quotesOf(spec);
  const problems = (change) => { const s = X.todoSpec(); change(s); return PT.pointsProblems(s, quotes).join('\n'); };
  const theirs = spec.rules.find((r) => r.from.note).id;
  const rule = (s) => s.rules.find((r) => r.id === theirs);
  assert.match(problems((s) => { rule(s).from.words = 'tasks older than a month are deleted'; }), new RegExp(`${theirs} is marked as the user's words, and "tasks older than a month are deleted" is not in any quotation`));
  assert.match(problems((s) => { rule(s).from.words = 'the task'; }), new RegExp(`${theirs} is marked as the user's words, and "words" quotes fewer than 3 words`));
  assert.match(problems((s) => { rule(s).from = { proposed: 'Obvious.' }; }), new RegExp(`${theirs} is marked as proposed, and "Obvious." does not say why`));
  assert.match(problems((s) => { delete rule(s).from; }), new RegExp(`${theirs} does not say where it comes from`));
  // Not only the numbered items: the goal, a measure, what is left out, where it runs, a step, a state change, a field, a term.
  assert.match(problems((s) => { delete s.goal.from; }), /goal does not say where it comes from/);
  assert.match(problems((s) => { delete s.goal.success_measures[0].from; }), /M-01 does not say where it comes from/);
  assert.match(problems((s) => { delete s.technology.from.platform; }), /technology\.platform does not say where it comes from/);
  assert.match(problems((s) => { delete s.workflows[0].steps[0].from; }), /S-01 does not say where it comes from/);
  assert.match(problems((s) => { delete s.entities[0].transitions[0].origin; }), /T-01 does not say where it comes from/);
  assert.match(problems((s) => { delete s.entities[0].attributes[0].from; }), /E-01\.\w+ does not say where it comes from/);
  assert.match(problems((s) => { delete s.glossary[0].from; }), /glossary\.[\w-]+ does not say where it comes from/);
  assert.match(problems((s) => { s.technology.from.colour = { proposed: 'x' }; }), /"technology\.from" names "colour"/);
  assert.match(problems((s) => { s.workshop_spec = 4; }), /written in format 5/);
  // What the team adds to a statement of the user is a point of its own, and says why.
  assert.match(problems((s) => { rule(s).adds = [{ says: 'At most 200 characters.', why: 'ok' }]; }), new RegExp(`${theirs.replace('-', '\\-')}\\+1 is added by the team, and "ok" does not say why`));
  // Care any sound build takes is the team's, never the user's words.
  assert.match(problems((s) => { rule(s).care = true; }), new RegExp(`${theirs} is marked as care any sound build takes \\("care": true\\) and as the user's words`));
  // A note with no quotation of theirs gives nothing to mark as theirs.
  assert.match(PT.pointsProblems(X.todoSpec(), []).join('\n'), /that note holds no quotation of theirs/);
});

test('where a point stands is worked out from the user\'s answers, and a reworded point is open again', () => {
  const spec = X.todoSpec();
  const p = PT.pointsOf(spec).find((x) => PT.originOf(x).kind === 'proposed' && !x.care);
  const said = PT.pointsOf(spec).find((x) => PT.originOf(x).kind === 'said');
  assert.equal(PT.standingOf(said, {}).state, 'said');
  assert.equal(PT.standingOf(p, {}).state, 'proposed');
  assert.equal(PT.standingOf(p, { [p.key]: { answer: 'agree', digest: p.digest } }).state, 'agreed');
  assert.equal(PT.standingOf(p, { [p.key]: { answer: 'change', digest: p.digest, comment: 'No.' } }).state, 'asked');
  const later = PT.standingOf(p, { [p.key]: { answer: 'agree', digest: '00000000' } });
  assert.equal(later.state, 'proposed', 'they agreed to other words');
  assert.ok(later.changed_since);
  // The fingerprint is of what the point says, not of where it comes from.
  const again = X.todoSpec();
  const same = PT.pointsOf(again).find((x) => x.key === p.key);
  (same.item || again.technology.from)[same.item ? 'from' : same.field] = { proposed: 'Another reason, which changes nothing of what it says.' };
  assert.equal(PT.pointsOf(again).find((x) => x.key === p.key).digest, p.digest);
  // What the brief gives the auditors: the widest gap between a quotation and its statement first, and numbers nobody said.
  const wide = X.todoSpec();
  const r = wide.rules.find((x) => x.from.note);
  r.statement = `${r.statement} A task older than 30 days is deleted after 2 warnings.`;
  const gaps = PT.gapRows(wide);
  assert.ok(gaps.every((g, i) => !i || gaps[i - 1].new_words >= g.new_words), 'the widest gap first');
  assert.ok(gaps.find((g) => g.key === r.id).new_words >= PT.gapRows(X.todoSpec()).find((g) => g.key === r.id).new_words + 4);
  assert.deepEqual(PT.numbersNotSaid(wide).find((x) => x.key === r.id).numbers.sort(), ['2', '30']);
  // Between two hand-ins: what was added, changed, removed.
  const before = PT.digestsOf(X.todoSpec());
  wide.rules.push({ id: 'R-77', statement: 'New.', from: { proposed: 'x' } });
  wide.glossary.pop();
  const diff = PT.pointsDiff(before, wide);
  assert.deepEqual([diff.added, diff.changed, diff.removed.length], [['R-77'], [r.id], 1]);
});

test('a question is a fact asked open or a fork told as stories, and at most three forks are open', () => {
  const quotes = quotesOf(X.todoSpec());
  const problems = (change) => { const s = X.todoSpec(); change(s.open_questions); return PT.questionsProblems(s, quotes).join('\n'); };
  const fact = { id: 'Q-50', kind: 'fact', question: 'How many tasks do you keep at a time?' };
  const fork = (id) => ({ id, kind: 'fork', question: 'You noted the wrong day. What then?', options: [{ label: 'Change it', story: 'Noor opens the task and types the right day over the wrong one.' }, { label: 'Note it again', story: 'Noor drops the task and notes it again with the right day.' }] });
  assert.equal(problems((q) => { q.push(fact, fork('Q-51')); }), '');
  assert.match(problems((q) => { q.push({ ...fact, kind: undefined }); }), /Q-50 does not say what kind of question it is/);
  assert.match(problems((q) => { q.push({ ...fact, question: 'Number of tasks.' }); }), /Q-50 is not written as a question/);
  assert.match(problems((q) => { q.push({ ...fact, options: fork('x').options }); }), /Q-50 is a fact only the user knows, and it offers answers/);
  assert.match(problems((q) => { q.push({ ...fork('Q-51'), options: fork('x').options.slice(0, 1) }); }), /Q-51 is a fork with 1 option/);
  assert.match(problems((q) => { const f = fork('Q-51'); f.options[0].story = 'She edits it.'; q.push(f); }), /Q-51: an option needs a "label" of a few words and a "story"/);
  assert.match(problems((q) => { q.push(fork('Q-51'), fork('Q-52'), fork('Q-53'), fork('Q-54')); }), /4 forks are open \(Q-51, Q-52, Q-53, Q-54\)\. At most 3/);
  assert.match(problems((q) => { q.push({ ...fact, answer: { note: 'notes/answers.md', words: 'about a dozen I would say' } }); }), /Q-50: its answer "about a dozen I would say" is not in any quotation/);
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
const auditsPass = (ws, stage) => { const next = nextOf(ws, S); assert.equal(next.action, 'audit', `expected audits for ${stage}, got ${next.action}`); passAudits(ws, S, stage); };

test('a product with no screen, no server and no database goes through all nine phases in its own form: its guidebook grows layer by layer, the user marks it, and every sprint is checked by following its walks', () => {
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
  ws.must('begin', S, 'spec');
  // The user says what they want, is asked once, and answers: the orchestrator copies their words.
  writeSpec(ws, S, { spec, walks: null });
  Object.assign(spec, ws.read(`${S}/spec.json`));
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
  // Nor is an answer the orchestrator did not record from their reply.
  const answered = clone(spec);
  answered.open_questions.push({ id: 'Q-09', kind: 'fact', question: 'How many tasks do you keep at a time?', answer: { note: 'notes/01-intake.md', words: spec.goal.from.words } });
  put('spec.json', answered);
  assert.match(ws.run('submit', S, 'spec').out, /ASK USER Q-09: spec\.json holds an answer the orchestrator did not record/);
  put('spec.json', spec);
  // The checks of the hand-in can be run beforehand, and record nothing.
  assert.match(ws.must('submit', S, 'spec', '--dry'), /nothing was recorded/i);
  assert.equal(ws.read(`${S}/state.json`).stages.spec.status, 'in_progress');
  const handed = ws.must('submit', S, 'spec');
  auditsPass(ws, 'spec');

  // The guidebook opens the review page, and stands on a page of its own.
  assert.match(nextOf(ws, S).action, /confirm/);
  const first = page('spec');
  assert.match(first, /Guidebook/);
  assert.match(first, /Noor notes a task for Friday and ticks it off/);
  assert.match(first, /On the train, Noor notes/);
  // It opens with what is needed from the user: every proposal, one by one, and the care folded together.
  assert.match(first, /What we need from you/);
  const standing = PT.standing(spec, {});
  const proposals = standing.filter((x) => x.state === 'proposed');
  assert.ok(proposals.length > 5 && proposals.some((x) => x.care));
  for (const x of proposals.slice(0, 3)) assert.ok(first.includes(`[${x.digest}]`) || first.includes(x.digest), `${x.key} can be answered on the page`);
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
  // Their answers to the proposals come in the same message: agreed to exactly the text they read, or a change asked.
  const [one, two, three] = proposals.filter((x) => !x.care);
  ws.say(`${G.RESULTS_OPENING} Todo\n- ${one.key} [${one.digest}] agree\n- ${two.key} [${two.digest}] change: Not like that, keep it for a week.\n- ${three.key} [00000000] agree`);
  const answers = ws.must('guidebook', S, 'record');
  assert.match(answers, new RegExp(`CHANGE ${two.key.replace(/[.+]/g, '\\$&')}[^\\n]*"Not like that, keep it for a week\\."`));
  const agreed = ws.read(`${S}/state.json`).agreed;
  assert.deepEqual([agreed[one.key].answer, agreed[two.key].answer, agreed[three.key]], ['agree', 'change', undefined], 'an answer to other words is not taken');
  const now = Object.fromEntries(PT.standing(spec, agreed).map((x) => [x.key, x.state]));
  assert.deepEqual([now[one.key], now[two.key], now[three.key]], ['agreed', 'asked', 'proposed']);
  // The mark is taken back in their own words only.
  assert.ok(!ws.run('guidebook', S, 'withdraw', 'WK-03', '--by', 'Tester', '--words', 'It is fine after all.').ok);
  ws.say('It is fine after all.');
  assert.match(ws.must('guidebook', S, 'withdraw', 'WK-03', '--by', 'Tester', '--words', 'It is fine after all.'), /The mark on WK-03 \("wrong"\) is taken back/);
  // A change they asked for stands in the way of the confirmation until they see the statement again.
  ws.say('Yes, confirmed.');
  const asked = ws.run('confirm', S, 'spec', '--by', 'Tester', '--words', 'Yes, confirmed.');
  assert.ok(!asked.ok);
  assert.match(asked.out, new RegExp(two.key.replace(/[.+]/g, '\\$&')));
  ws.say(`${G.RESULTS_OPENING} Todo\n- ${two.key} [${two.digest}] agree`);
  ws.must('guidebook', S, 'record');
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
  // Its components take the properties of a terminal, not of a page, and no preview page is written.
  assert.equal(passSteps(ws, S).action, 'work');
  assert.ok(!fs.existsSync(path.join(ws.root, LOOK(S), 'preview')));
  assert.deepEqual([...new Set(ws.read(`${S}/design/visual/choices.json`).choices.map((c) => `${c.component}/${c.variant}`))].sort(), [...new Set(model.meanings.map((m) => `line/${m.id}`))].sort());
  const visual = ws.run('submit', S, 'visual-system');
  assert.ok(visual.ok, visual.out);
  assert.doesNotMatch(visual.out, /preview|logo|colours|typefaces/);
  passAndConfirm(ws, S, 'visual-system');
  assert.match(page('visual-system'), /the prompt/i);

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
  assert.match(page('architecture'), /writes a new file and renames it over the old one/);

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
  assert.equal(ws.read(`${S}/reports/build/read.json`).read_as, 'terminal');

  // Phase 9. One person: one page for the start and the watch, and the help is what the program prints.
  ws.must('begin', S, 'rollout');
  put('rollout/first-week.md', '# The first week\n\nA-01 starts on a day they choose and notes what bothers them.\n');
  put('rollout/help-text.md', `# What "todo help" prints, for A-01\n\n${X.TODO_TASKS.tasks.map((t) => `${t.id} ${t.name}.`).join(' ')} ${msgs.join(' ')}\n`);
  // The help quotes a message as the product words it.
  put('lists/rollout.json', X.list('rollout', [['first', 'rollout/first-week.md', 'x'.repeat(40)], ['watch', 'rollout/first-week.md', 'y'.repeat(40)], ['help', 'rollout/help-text.md', 'z'.repeat(40)]], { leaves_out: [{ answers: 'everyone', why: 'A-01 is the only person who gets it, as the actors of the spec say, so there is nobody after the first release.' }] }));
  report('rollout', 'rollout-planner');
  assert.match(ws.run('submit', S, 'rollout').out, /REFUSED[^]*rollout\/help-text\.md names MSG-01 without its wording: “A task needs a text\.”/);
  put('rollout/help-text.md', `# What "todo help" prints, for A-01\n\n${X.TODO_TASKS.tasks.map((t) => `${t.id} ${t.name}.`).join(' ')} ${Object.entries(X.TODO_WORDING).map(([id, text]) => `${id}: “${text}”`).join(' ')}\n`);
  put('lists/rollout.json', X.list('rollout', [
    ['first', 'rollout/first-week.md', 'The one user starts on a day they choose, with the tasks they had on paper typed in.'],
    ['watch', 'rollout/first-week.md', 'They note what bothers them for a week; a lost task is corrected at once.'],
    ['help', 'rollout/help-text.md', 'A-01 reads help in the terminal, where they are when they need it.'],
  ], { leaves_out: [{ answers: 'everyone', why: 'A-01 is the only person who gets it, as the actors of the spec say, so there is nobody after the first release.' }] }));
  report('rollout', 'rollout-planner');
  const rollout = ws.run('submit', S, 'rollout');
  assert.ok(rollout.ok, rollout.out);
  assert.doesNotMatch(rollout.out, /rollout-plan\.md|hypercare\.md|full-deployment\.md/);
  passAndConfirm(ws, S, 'rollout');
  assert.equal(nextOf(ws, S).action, 'done');
  // The review page of the last phase shows what was left out and why.
  assert.match(page('rollout'), /A-01 is the only person who gets it/);

  // The product changes afterwards. What they tried was another product: no walk
  // counts as followed in it any more, and every mark is one of an earlier version.
  const marked = book(ws);
  assert.ok(marked.marks.filter((m) => m.id !== 'WK-06').every((m) => m.mark === 'works' && m.current), JSON.stringify(marked.marks));
  fs.appendFileSync(path.join(ws.dir, 'build/todo.js'), '\n// changed after they tried it\n');
  const changed = book(ws);
  assert.ok(changed.walks.filter((w) => w.id !== 'WK-06').every((w) => w.level !== 'build'), JSON.stringify(changed.walks));
  assert.ok(changed.marks.filter((m) => m.id !== 'WK-06').every((m) => m.mark === 'works' && m.current === false && m.changed.includes('build')), JSON.stringify(changed.marks));
  assert.match(fs.readFileSync(path.join(ws.dir, changed.page), 'utf8'), /You marked this works on an earlier version\./);
});

// ---------- a product with screens, up to the prototype ----------

// The leave request of the examples, drawn as one place in three states. Each
// refusal and each exception has a mark that shows its message there.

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
