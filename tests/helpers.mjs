// Helpers shared by the tests of the orchestrator and the hook guard.
// No dependencies beyond Node itself (18 or later).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import { reportAuthor, keepReceipt } from '../scripts/lib.mjs';

const PLUGIN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WORKSHOP = path.join(PLUGIN, 'scripts', 'workshop.mjs');
const GUARD = path.join(PLUGIN, 'scripts', 'guard.mjs');
// The product every test starts from: the leave requests of the examples.
const REF = path.join(PLUGIN, 'skills', 'process-spec', 'reference');
const EXAMPLE_SPEC = path.join(REF, 'example-spec.json');
const refJson = (name) => JSON.parse(fs.readFileSync(path.join(REF, name), 'utf8'));
const leaveSpec = () => refJson('example-spec.json');
const leaveWalks = () => refJson('example-walks.json');
const leaveTasks = () => refJson('example-tasks.json');
const F = await import('./design-fixture.mjs');
const G = await import(path.join(PLUGIN, 'scripts', 'guidebook.mjs'));
const { STAGES, stageDef, makersOf, hasList, phaseListFile, phaseQuestions, interfaceAnswers, WHAT_ELSE } = await import(path.join(PLUGIN, 'scripts', 'lib.mjs'));

// The section every report ends with.
const NOTHING_ELSE = `## ${WHAT_ELSE}\n\nNothing. The spec, the notes and the files of this phase were read against the instructions, and they name nothing the instructions leave out.\n`;
const MAKER_REPORT = (stage, maker, round = 1) => `# ${stage}, by ${maker}, round ${round}\n\n## For the user\n\nThis phase holds what the confirmed phases before it call for, and each decision in it is written down with its reason.\n\n## Decisions\n\nNone beyond what the files say.\n\n${NOTHING_ELSE}`;
// Where a maker that follows the usual layout keeps the answer to each question of a phase.
const USUAL = {
  conduct: ['design/direction/interaction.md', 'design/direction/system/patterns.json'], words: ['design/direction/content-guide.md', 'design/direction/system/content-guide.md'],
  messages: ['design/direction/messages.json'], form: ['design/direction/interface.json', 'design/direction/messages.json'],
  tasks: ['design/tasks.md'], places: ['design/information-architecture.md'],
  meets: ['@open'], wording: ['design/wireframes/messages.json'], states: ['@open'],
  presents: ['design/visual/system/look.json'], recognisable: ['design/visual/system/look.json'], used: ['design/visual/visual.md'],
  try: ['@open'], trial: ['design/usability-test.md'],
  plan: ['architecture/build-plan.json'], risks: ['architecture/build-plan.json'], enforced: ['architecture/architecture.md'], kept: ['architecture/data-model.md'],
  first: ['rollout/rollout-plan.md'], watch: ['rollout/hypercare.md'], everyone: ['rollout/full-deployment.md'], help: ['rollout/guides'],
};
// The list of a phase, as a maker would write it for the files that are there.
function usualList(solutionDir, stageId) {
  const open = (interfaceAnswers(solutionDir).phases[stageId] || {}).open;
  const there = (rel) => { const abs = path.join(solutionDir, rel); return fs.existsSync(abs) && (fs.statSync(abs).isDirectory() ? fs.readdirSync(abs).length > 0 : fs.readFileSync(abs, 'utf8').trim().length > 0); };
  const list = { phase: stageId, needs: [], leaves_out: [] };
  for (const q of phaseQuestions(stageId)) {
    const candidates = USUAL[q.id].map((rel) => (rel === '@open' ? open : rel));
    const rel = candidates.find(there);
    if (rel || q.fixed) list.needs.push({ need: `What the product needs for "${q.id}".`, answers: q.id, in: [rel || candidates[0]] });
    else list.leaves_out.push({ answers: q.id, why: 'This product has no object for this question.' });
  }
  return list;
}

// The receipt the guard keeps when an agent wrote its own report with its file tools.
function receipt(home, file, rel) {
  const author = reportAuthor(rel);
  if (!author) return;
  const before = process.env.ATELIER_HOME;
  process.env.ATELIER_HOME = home;
  try { keepReceipt(file, { agent_type: `atelier:${author}`, model: 'test-model', effort: { level: 'high' } }); } finally { if (before === undefined) delete process.env.ATELIER_HOME; else process.env.ATELIER_HOME = before; }
}

// What the Head of Design writes before the first step of the design system:
// the list of the phase and, at phase 2, what the interface is. A list written
// here is written again at the hand-in, for the files that are there by then.
const EARLY_LISTS = new Set();
function beforeTheSteps(dir, slug, next) {
  const solutionDir = path.join(dir, 'workshop', slug);
  for (const rel of next.before_steps) {
    const file = path.join(solutionDir, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (rel === phaseListFile(next.stage)) { fs.writeFileSync(file, JSON.stringify(usualList(solutionDir, next.stage), null, 2)); EARLY_LISTS.add(file); }
    else fs.writeFileSync(file, JSON.stringify(SCREENS, null, 2));
  }
}

function workspace(under = os.tmpdir()) {
  const dir = fs.mkdtempSync(path.join(under, 'pf-test-'));
  // The key that signs the user's messages lives outside the project.
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-home-'));
  // The Claude Code these tests stand for tells the guard which agent makes a call.
  const env = { ...process.env, ATELIER_HOME: home, ATELIER_CLAUDE_VERSION: '2.1.358' };
  // A product's own tests, run by the orchestrator, are not a part of this test run.
  delete env.NODE_TEST_CONTEXT;
  // A maker hands in with its list of the phase and its report. Unless a test
  // wrote them itself, or asks for a bare hand-in (ws.bare = true), they are
  // written here the way a maker would for the files that are there.
  const handInPapers = (slug, stageId) => {
    const solutionDir = path.join(dir, 'workshop', slug);
    const stage = stageDef(stageId);
    let state;
    try { state = JSON.parse(fs.readFileSync(path.join(solutionDir, 'state.json'), 'utf8')); } catch { return; }
    if (!stage || !state.stages || !state.stages[stageId]) return;
    const put = (rel, content) => { const file = path.join(solutionDir, rel); if (fs.existsSync(file)) return; fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, content); receipt(home, file, rel); };
    const early = path.join(solutionDir, phaseListFile(stageId));
    if (EARLY_LISTS.has(early)) { EARLY_LISTS.delete(early); fs.rmSync(early, { force: true }); }
    if (STAGES.includes(stage) && hasList(solutionDir, stageId)) put(phaseListFile(stageId), JSON.stringify(usualList(solutionDir, stageId), null, 2));
    if (STAGES.includes(stage) && stageId !== 'build') put(`reports/${stageId}/${makersOf(stage)[0]}-r${state.stages[stageId].round}.md`, MAKER_REPORT(stageId, makersOf(stage)[0], state.stages[stageId].round));    // The fixtures are a few lines long and name few ids. A maker that leaves
    // an id out of a phase lists it with its reason; so does this one, unless
    // the test wrote the gaps itself.
    const listFile = path.join(solutionDir, phaseListFile(stageId));
    if (['tasks', 'wireframes', 'prototype', 'architecture', 'rollout'].includes(stageId) && fs.existsSync(listFile)) {
      let list = null;
      try { list = JSON.parse(fs.readFileSync(listFile, 'utf8')); } catch { /* the test wrote a broken list on purpose */ }
      if (list && typeof list === 'object' && list.gaps === undefined) {
        const r = spawnSync(process.execPath, [WORKSHOP, 'trace', slug, '--json'], { cwd: dir, encoding: 'utf8', env });
        let gaps = {};
        try { gaps = JSON.parse(r.stdout).gaps[stageId] || {}; } catch { /* no trace yet */ }
        const ids = [...new Set(Object.values(gaps).flat())];
        if (ids.length) fs.writeFileSync(listFile, JSON.stringify({ ...list, gaps: ids.map((id) => ({ id, why: 'This small fixture does not draw it: it is shown the same way as the ones it does draw.' })) }, null, 2));
      }
    }
  };
  // The design system of the fixture: what a Head of Design, a UX Designer and
  // a UI Designer would have made for the example spec. A test that is about
  // something else gets it wherever it wrote nothing of its own, and its steps
  // are taken through their checks (ws.bare = true, or ws.plain = true, leaves all of that out).
  const blank = (file) => { try { const t = fs.readFileSync(file, 'utf8').trim(); if (!t) return true; if (!file.endsWith('.json')) return !/^##\s/m.test(t); const d = JSON.parse(t); return Object.values(d).every((v) => (Array.isArray(v) ? !v.length : v && typeof v === 'object' ? !Object.keys(v).length : false)); } catch { return true; } };
  const fill = (solutionDir, files, { always = false } = {}) => { for (const [rel, content] of Object.entries(files)) { const file = path.join(solutionDir, rel); if (always || blank(file)) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, content); } } };
  const call = (...args) => spawnSync(process.execPath, [WORKSHOP, ...args], { cwd: dir, encoding: 'utf8', env });
  const stepsThrough = (slug) => {
    for (let i = 0; i < 40; i++) {
      let next;
      try { next = JSON.parse(call('next', slug, '--json').stdout); } catch { return; }
      if (next.action === 'work' && next.before_steps) beforeTheSteps(dir, slug, next);
      else if (next.action === 'step-build') { const r = call('step', slug, 'submit'); if (r.status !== 0) { if (process.env.DEBUG_STEPS) console.error(r.stderr); return; } }
      else if (next.action === 'step-check') {
        const file = path.join(dir, 'workshop', slug, next.report);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, REPORT(`Step ${next.step.n}`, 'design-auditor', 'pass', next.step.round));
        receipt(home, file, next.report);
        if (call('step', slug, 'check', '--agent', 'design-auditor', '--report', next.report).status !== 0) return;
      } else if (next.action === 'step-confirm') { if (call('step', slug, 'confirm', '--why', STEP_WHY).status !== 0) return; }
      else return;
    }
  };
  const fixtureFor = (slug, stageId) => {
    const solutionDir = path.join(dir, 'workshop', slug);
    if (!fs.existsSync(path.join(solutionDir, 'state.json'))) return;
    let spec = null;
    try { spec = JSON.parse(fs.readFileSync(path.join(solutionDir, 'spec.json'), 'utf8')); } catch { return; }
    const example = spec.goal && spec.goal.statement === JSON.parse(fs.readFileSync(EXAMPLE_SPEC, 'utf8')).goal.statement;
    const iface = interfaceAnswers(solutionDir);
    const applies = (id) => iface.phases[id].applies;
    const browser = iface.read_as === 'browser';
    const meanings = () => { try { return JSON.parse(fs.readFileSync(path.join(solutionDir, 'design/direction/meanings.json'), 'utf8')).meanings; } catch { return []; } };
    if (stageId === 'design-direction') {
      const files = F.directionFiles();
      if (!example) files['design/direction/meanings.json'] = JSON.stringify(F.meaningsFor(spec, { target: browser ? 44 : 0 }), null, 2);
      fill(solutionDir, files);
      stepsThrough(slug);
    }
    if (stageId === 'tasks' && example) fill(solutionDir, { 'design/tasks.json': JSON.stringify(leaveTasks(), null, 2) });
    if (stageId === 'wireframes' && applies('wireframes')) {
      fill(solutionDir, example ? F.marksFiles(leaveMarks()) : F.marksFiles(F.marksFor(meanings())));
      if (example && fs.existsSync(path.join(solutionDir, 'design/tasks.json'))) fill(solutionDir, { 'design/wireframes/guide.json': JSON.stringify(leavePlaces(JSON.parse(fs.readFileSync(path.join(solutionDir, 'design/tasks.json'), 'utf8'))), null, 2) });
    }
    if (stageId === 'visual-system' && applies('visual-system')) {
      if (browser && example) fill(solutionDir, F.lookFiles());
      else if (iface.read_as === 'terminal') fill(solutionDir, F.terminalLook(meanings()));
      stepsThrough(slug);
    }
    if (stageId === 'prototype' && applies('prototype') && iface.phases.prototype.html && example && fs.existsSync(path.join(solutionDir, F.CHOICES)) && blank(path.join(solutionDir, 'design/prototype/openers.json'))) {
      const index = path.join(solutionDir, 'design/prototype/index.html');
      const own = fs.existsSync(index) && fs.readFileSync(index, 'utf8').includes('data-ds');
      const files = leavePrototype();
      if (own) delete files['design/prototype/index.html'];
      fill(solutionDir, files, { always: true });
      const read = (rel) => JSON.parse(fs.readFileSync(path.join(solutionDir, rel), 'utf8'));
      if (!fs.existsSync(path.join(solutionDir, 'design/prototype/guide.json'))) fill(solutionDir, { 'design/prototype/guide.json': JSON.stringify(leaveRoute(spec, read('walks.json'), read('design/tasks.json')), null, 2) });
    }
  };
  // Phase 1 as it really goes, for a test that wrote a spec and is about
  // something else: the user says what the spec quotes, their words are copied
  // into the notes, and each answer is recorded from their reply.
  const phaseOne = (slug) => {
    const solutionDir = path.join(dir, 'workshop', slug);
    let spec = null;
    let state = null;
    try { spec = JSON.parse(fs.readFileSync(path.join(solutionDir, 'spec.json'), 'utf8')); state = JSON.parse(fs.readFileSync(path.join(solutionDir, 'state.json'), 'utf8')); } catch { return; }
    if (state.pipeline === 'import' || !state.stages.spec || state.stages.spec.status !== 'in_progress') return;
    const example = spec.goal && spec.goal.statement === leaveSpec().goal.statement;
    const walksFile = path.join(solutionDir, 'walks.json');
    writeSpec(ws, slug, { spec, walks: fs.existsSync(walksFile) ? null : example ? leaveWalks() : null, recorded: state.asked || {} });
  };
  const ws = { bare: false, plain: false };
  const run = (...args) => {
    if (args[0] === 'submit' && !ws.bare && !ws.plain && args[1] && args[2]) fixtureFor(args[1], args[2]);
    if (args[0] === 'submit' && !ws.bare && args[2] === 'spec' && args[1] && !args.includes('--dry')) phaseOne(args[1]);
    if (args[0] === 'submit' && !ws.bare && args[1] && args[2]) handInPapers(args[1], args[2]);
    const r = spawnSync(process.execPath, [WORKSHOP, ...args], { cwd: dir, encoding: 'utf8', env });
    return { ok: r.status === 0, out: r.stdout + r.stderr };
  };
  const must = (...args) => {
    const r = run(...args);
    assert.ok(r.ok, `workshop ${args.join(' ')} failed:\n${r.out}`);
    return r.out;
  };
  const guard = (mode, input) => {
    const r = spawnSync(process.execPath, [GUARD, mode], { cwd: dir, input: JSON.stringify({ cwd: dir, ...input }), encoding: 'utf8', env });
    return r.stdout;
  };
  // The user writes a message.
  const say = (prompt) => guard('prompt', { prompt });
  const root = path.join(dir, 'workshop');
  // A file as an agent's own file tool writes it. A report gets the receipt
  // the guard keeps when the agent it names wrote it; writeRaw writes one as
  // anybody else would, around the guard, and leaves none.
  const writeRaw = (rel, content) => {
    const file = path.join(root, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content, null, 2));
    return file;
  };
  const write = (rel, content) => {
    const file = writeRaw(rel, content);
    const author = reportAuthor(rel.split('/').slice(1).join('/'));
    if (!author) return;
    const before = process.env.ATELIER_HOME;
    process.env.ATELIER_HOME = home;
    try { keepReceipt(file, { agent_type: `atelier:${author}`, model: 'test-model', effort: { level: 'high' } }); } finally { if (before === undefined) delete process.env.ATELIER_HOME; else process.env.ATELIER_HOME = before; }
  };
  const read = (rel) => JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8'));
  const project = (rel, content) => { const f = path.join(dir, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, content); };
  // The state files as an earlier version of the plugin, or another machine, left them:
  // this machine has not signed them, so they are taken as they are.
  // An earlier version also kept no record of the files that no open phase may change.
  const fromElsewhere = () => {
    fs.rmSync(path.join(home, 'states'), { recursive: true, force: true });
    for (const d of fs.readdirSync(root, { withFileTypes: true })) {
      const file = path.join(root, d.name, 'state.json');
      if (!d.isDirectory() || !fs.existsSync(file)) continue;
      const state = JSON.parse(fs.readFileSync(file, 'utf8'));
      delete state.untouched;
      fs.writeFileSync(file, JSON.stringify(state, null, 2));
      for (const rel of ['locks/untouched.json', 'locks/kept', 'locks/reports']) fs.rmSync(path.join(root, d.name, rel), { recursive: true, force: true });
    }
  };
  // What a test does itself, outside the helpers below that build a product,
  // ends the trail those helpers can be replayed from (see `built`).
  const own = (fn) => (...args) => { if (!ws._depth) ws._trail = null; return fn(...args); };
  const tracked = (...args) => {
    if (ws._depth) return run(...args);
    const first = ws._trail && !ws._trail.length && args.length === 4 && args[0] === 'init' && args[2] === '--name' && untouched(ws);
    const r = run(...args);
    if (first && r.ok) { ws._trail.push(['init', args[1], args[3]]); ws._print = printOf(ws); } else ws._trail = null;
    return r;
  };
  const trackedMust = (...args) => { const r = tracked(...args); assert.ok(r.ok, `workshop ${args.join(' ')} failed:\n${r.out}`); return r.out; };
  Object.assign(ws, { dir, root, home, env, run: tracked, must: trackedMust, guard: own(guard), say: own(say), write: own(write), writeRaw: own(writeRaw), read, project: own(project), fromElsewhere: own(fromElsewhere), _trail: [], _depth: 0 });
  ws._print = printOf(ws);
  return ws;
}

// ---------- a product built once per test file ----------
// Most tests are about one thing that happens late: a build, a change, an
// export. The phases before it are the same every time, so the helpers that
// take a product through them (confirmSpec, toBuild, product, ...) do the work
// once per test file and every later test starts from a copy of the files and
// of the keys. A copy is taken only while nothing but those helpers touched
// the workspace: anything the test did itself, through `ws` or straight on the
// files, ends that, and the helper then does the work for real.
const TEMPLATES = new Map();
const sha = (text) => crypto.createHash('sha256').update(text).digest('hex');
function filesUnder(dir) {
  const out = [];
  const walk = (d) => { let entries = []; try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; } for (const e of entries) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else out.push(f); } };
  walk(dir);
  return out.sort();
}
const printOf = (ws) => sha(JSON.stringify([ws.dir, ws.home].map((d) => filesUnder(d).map((f) => { const st = fs.lstatSync(f); return [path.relative(d, f), st.size, Math.floor(st.mtimeMs)]; }))));
const untouched = (ws) => ws._trail !== null && printOf(ws) === ws._print;
// The keys folder names what it keeps by the place of the file: a copy at
// another place gets the same records under its own names.
function rekey(from, to, home) {
  const move = (sub, rel, n, ext = '') => { const [a, b] = [from, to].map((d) => path.join(home, sub, sha(path.resolve(d, rel)).slice(0, n) + ext)); if (a !== b && fs.existsSync(a)) fs.renameSync(a, b); };
  move('workspaces', 'workshop', 24);
  move('waiting', '', 24, '.json');
  move('takeovers', '', 16);
  const root = path.join(to, 'workshop');
  let names = [];
  try { names = fs.readdirSync(root, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name); } catch { /* no workshop yet */ }
  for (const name of names) move('states', path.join('workshop', name), 24);
  for (const f of filesUnder(root)) if (f.includes(`${path.sep}reports${path.sep}`)) move('reports', path.relative(to, f), 32, '.json');
}
const emptyDir = (d) => { for (const e of fs.readdirSync(d)) fs.rmSync(path.join(d, e), { recursive: true, force: true }); };
function built(name, fn) {
  return (ws, ...args) => {
    if (ws._depth) return fn(ws, ...args);
    let key = null;
    if (untouched(ws) && !args.some((a) => typeof a === 'function')) {
      try { key = JSON.stringify([ws._trail, name, args, ws.bare, ws.plain], (k, v) => { if (typeof v === 'function') throw new Error('not a value'); return v; }); } catch { key = null; }
    }
    const t = key && TEMPLATES.get(key);
    if (t) {
      for (const [d, kept] of [[ws.dir, t.dir], [ws.home, t.home]]) { emptyDir(d); fs.cpSync(kept, d, { recursive: true, preserveTimestamps: true }); }
      rekey(t.from, ws.dir, ws.home);
      ws._trail.push([name, args]);
      ws._print = printOf(ws);
      return t.result === undefined ? undefined : JSON.parse(t.result);
    }
    ws._depth++;
    let result;
    try { result = fn(ws, ...args); } finally { ws._depth--; }
    if (key) {
      const keep = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-built-'));
      for (const [d, sub] of [[ws.dir, 'dir'], [ws.home, 'home']]) fs.cpSync(d, path.join(keep, sub), { recursive: true, preserveTimestamps: true });
      TEMPLATES.set(key, { from: ws.dir, dir: path.join(keep, 'dir'), home: path.join(keep, 'home'), result: result === undefined ? undefined : JSON.stringify(result) });
      ws._trail.push([name, args]);
      ws._print = printOf(ws);
    } else ws._trail = null;
    return result;
  };
}
process.on('exit', () => { for (const t of TEMPLATES.values()) { try { fs.rmSync(path.dirname(t.dir), { recursive: true, force: true }); } catch { /* left to the system */ } } });

const ALL_COVERS = [['R-01'], ['R-02'], ['R-03'], ['R-04'], ['R-05'], ['EX-01'], ['EX-02'], ['EX-03'], ['EX-04']];
const msgId = (i) => `MSG-${String(i + 1).padStart(2, '0')}`;

// ---------- the leave requests, drawn and built ----------
const clone = (v) => JSON.parse(JSON.stringify(v));
// One place in three states. Each refusal and each exception has a mark that shows its message there.
const LEAVE_MESSAGES = Object.fromEntries(ALL_COVERS.map((covers, i) => [covers[0], msgId(i)]));
const leaveMarks = () => clone(F.MARKS);
// Where each task step happens: a step of a path ends with the person being told.
const leavePlaces = (tasks = leaveTasks()) => ({ steps: tasks.tasks.flatMap((t) => [
  ...t.steps.map((st) => ({ task_step: st.id, at: { place: 'PL-01', state: 'default' }, uses: ['MK-01'], then: { place: 'PL-01', state: 'default' } })),
  ...(t.paths || []).flatMap((p) => p.steps.map((st) => { const state = p.when.startsWith('R-') ? 'refused' : 'failed'; return { task_step: st.id, at: { place: 'PL-01', state: 'default' }, uses: ['MK-01'], then: { place: 'PL-01', state, message: LEAVE_MESSAGES[p.when] } }; })),
]) });
const { MOVES, PRODUCT_MOVES } = F;
const leaveThings = (list) => list;
const leavePrototype = () => F.prototypeFiles();
const leaveProduct = (extra = {}) => F.productFiles(extra);
// `product`: the same walks through the built product, which is one page that takes its state from its address.
const leaveRoute = (spec = leaveSpec(), walks = leaveWalks(), tasks = leaveTasks(), places = leavePlaces(tasks), { product = false } = {}) => {
  const then = new Map(places.steps.map((e) => [e.task_step, e.then.state]));
  const pageOf = (state) => (state === 'default' ? 'index' : state);
  const first = product ? 'app/pages/request.html?state=default' : 'design/prototype/index.html';
  return { start: first, walks: G.resolveAll(spec, { ...walks, problem: null }, tasks.tasks).filter((r) => r.human_steps.length).map((r) => ({
    walk: r.walk.id,
    start: `${first}#${r.human_steps.map((st) => (product ? then.get(st.id) : pageOf(then.get(st.id)))).join(',')}`,
    steps: r.human_steps.map((st) => ({ task_step: st.id, do: [{ click: '[data-mark=MK-01]' }] })),
  })) };
};
const WIREFRAME_PAGE = '<!doctype html><title>Leave request</title><main data-place="PL-01" data-task="TK-01"><h1>Leave request</h1></main>';

// ---------- what the user said, and how it reaches the files ----------
// Every quotation a spec holds, by the note it names: { 'notes/01-intake.md': [words] }.
function quotesByNote(spec) {
  const out = {};
  const visit = (v) => { if (Array.isArray(v)) v.forEach(visit); else if (v && typeof v === 'object') { if (typeof v.note === 'string' && typeof v.words === 'string') (out[v.note] ||= new Set()).add(v.words); Object.values(v).forEach(visit); } };
  visit(spec);
  return Object.fromEntries(Object.entries(out).map(([k, set]) => [k, [...set]]));
}
const quotesOf = (spec) => Object.entries(quotesByNote(spec)).flatMap(([rel, list]) => list.map((words) => ({ rel, words })));
const sentence = (w) => `${w[0].toUpperCase()}${w.slice(1)}.`;
const DRAFT_READ = `# Draft read of spec by domain-guardian\n\n${'The draft was read against the notes for what only the user can know and the draft does not ask. '.repeat(3)}\n\nVerdict: ask\n`;
// The number of the user's latest message.
const turnOf = (ws) => Number(fs.readFileSync(path.join(ws.root, '.turn'), 'utf8').trim());
// Phase 1 as it really goes: the user says what they want, their words are
// copied into a note, the draft is read, they are asked once, and each answer
// is recorded from their reply. Leaves the spec ready to hand in.
function writeSpec(ws, slug, { spec = leaveSpec(), walks = leaveWalks(), recorded = {}, say = (t) => ws.say(t) } = {}) {
  const plain = (t) => String(t).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const inNote = (rel) => { try { return ` ${plain(fs.readFileSync(path.join(ws.root, slug, rel), 'utf8'))} `; } catch { return ' '; } };
  const byNote = quotesByNote(spec);
  const answers = new Map((spec.open_questions || []).filter((q) => q.answer && !(recorded[q.id] && recorded[q.id].answer)).map((q) => [q.id, { words: q.answer.words, passed: q.passed }]));
  const answeredPlain = new Set((spec.open_questions || []).filter((q) => q.answer).map((q) => plain(q.answer.words)));
  const answered = { has: (w) => answeredPlain.has(plain(w)) };
  const draft = clone(spec);
  // What the example files under the answers without its being one stands in a note of its own.
  const move = (v) => { if (Array.isArray(v)) v.forEach(move); else if (v && typeof v === 'object') { if (v.note === 'notes/answers.md' && typeof v.words === 'string' && !answered.has(v.words)) v.note = 'notes/02-more.md'; Object.values(v).forEach(move); } };
  move(draft);
  for (const [rel, list] of Object.entries(byNote)) {
    const to = (w) => (rel === 'notes/answers.md' ? 'notes/02-more.md' : rel);
    const first = list.filter((w) => !(rel === 'notes/answers.md' && answered.has(w)) && !inNote(to(w)).includes(` ${plain(w)} `));
    if (!first.length) continue;
    say(first.map(sentence).join('\n'));
    ws.must('quote', slug, '--message', String(turnOf(ws)), '--to', to());
  }
  for (const q of draft.open_questions || []) if (answers.has(q.id)) { delete q.answer; delete q.passed; }
  ws.write(`${slug}/spec.json`, draft);
  if (walks) ws.write(`${slug}/walks.json`, walks);
  if (!answers.size) return draft;
  if (!Object.keys(recorded).length) ws.write(`${slug}/reports/spec/domain-guardian-draft.md`, DRAFT_READ);
  ws.must('ask', slug);
  say([...answers.values()].map((a) => sentence(a.words)).join('\n'));
  for (const [id, a] of answers) ws.must('answer', slug, id, '--by', 'Tester', '--words', sentence(a.words), ...(a.passed ? ['--passed'] : []));
  return ws.read(`${slug}/spec.json`);
}

const FILLER = 'Every criterion of the checklist was checked against the files with evidence. '.repeat(4);
// The Senior Software Engineer reviews the QA Engineer's tests too, and says so.
const TESTS_REVIEW = `## The QA Engineer's tests\n\nEach test was read against the rule it names: it would fail if that rule were broken. The orchestrator's own run of them passed.\n\n`;
const REPORT = (stage, agent, verdict = 'pass', round = 1) => (verdict === 'pass'
  ? `# ${stage} audit by ${agent}, round ${round}\n\nVerdict: pass\nFindings: 0 blocking, 0 major, 0 minor\n\n## Checked\n${FILLER}\n\n${agent === 'code-reviewer' ? TESTS_REVIEW : ''}${NOTHING_ELSE}`
  : `# ${stage} audit by ${agent}, round ${round}\n\nVerdict: ${verdict}\nFindings: 1 blocking, 0 major, 0 minor\n\n## Checked\n${FILLER}\n\n## Findings\n\n### F-1 (blocking) The refusal has no way out\n${FILLER}\n\n${agent === 'code-reviewer' ? TESTS_REVIEW : ''}${NOTHING_ELSE}`);

// Writes files given as { <path inside the solution>: <content> }.
const put = (ws, slug, files) => { for (const [rel, content] of Object.entries(files)) ws.write(`${slug}/${rel}`, content); };
// Takes every step of the design system that is due through its three
// checks: the orchestrator's, the Design QA Analyst's, the Product Manager's.
const STEP_WHY = 'It says what this product needs here in the words of the spec, and nothing in it goes beyond what the user asked for.';
function passSteps(ws, slug) {
  for (let i = 0; i < 40; i++) {
    const next = JSON.parse(ws.must('next', slug, '--json'));
    if (next.action === 'work' && next.before_steps && !ws.bare) beforeTheSteps(ws.dir, slug, next);
    else if (next.action === 'step-build') ws.must('step', slug, 'submit');
    else if (next.action === 'step-check') {
      ws.write(`${slug}/${next.report}`, REPORT(`Step ${next.step.n}`, 'design-auditor', 'pass', next.step.round));
      ws.must('step', slug, 'check', '--agent', 'design-auditor', '--report', next.report);
    } else if (next.action === 'step-confirm') ws.must('step', slug, 'confirm', '--why', STEP_WHY);
    else return next;
  }
  throw new Error('the steps of the design system did not come to an end');
}

// The round a stage is in.
const roundOf = (ws, slug, stage) => ws.read(`${slug}/state.json`).stages[stage].round;

// Records one auditor's audit. The verdict and counts are in the report, which is of the round at hand.
function record(ws, slug, stage, agent, verdict = 'pass') {
  const round = roundOf(ws, slug, stage);
  ws.write(`${slug}/reports/${stage}/${agent}-r${round}.md`, REPORT(stage, agent, verdict, round));
  return ws.must('audit', slug, stage, '--agent', agent, '--report', `reports/${stage}/${agent}-r${round}.md`);
}

// Passes every auditor of the current round and records the user's yes.
// Every auditor of the round passes, in the order the orchestrator dispatches them:
// at the build the Senior Software Engineer comes after the QA Engineer.
function passAudits(ws, slug, stage) {
  for (let i = 0; i < 4; i++) {
    const next = JSON.parse(ws.must('next', slug, '--json'));
    if (next.action !== 'audit' || !next.waiting.length) return;
    for (const agent of next.waiting) record(ws, slug, stage, agent);
  }
}
function passAndConfirm(ws, slug, stage) {
  const next = JSON.parse(ws.must('next', slug, '--json'));
  assert.equal(next.action, 'audit', `expected audits for ${stage}, got ${next.action}`);
  passAudits(ws, slug, stage);
  ws.guard('prompt', { prompt: 'I looked at it. Yes, confirmed.' }); // the user writes
  return ws.must('confirm', slug, stage, '--by', 'Tester', '--words', 'Yes, confirmed.');
}

const confirmSpec = built('confirmSpec', function confirmSpec(ws, slug, given = {}) {
  ws.must('begin', slug, 'spec');
  writeSpec(ws, slug, given);
  ws.must('submit', slug, 'spec');
  passAndConfirm(ws, slug, 'spec');
});

const SYS = (slug) => `${slug}/design/direction/system`;
const LOOK = (slug) => `${slug}/design/visual/system`;
const changelog = (slug, version) => [{ version, solution: slug, summary: `version ${version}` }];

// Writes the rules of the design system into the solution's own copy.
// The brand facts the user gave, in the profile.
function setProfile(ws) {
  const file = path.join(ws.root, 'profile.md');
  const text = fs.readFileSync(file, 'utf8')
    .replace('Name as shown to users: open', 'Name as shown to users: Demo')
    .replace('Logo (file path): open', 'Logo (file path): none')
    .replace('Colours: open', 'Colours: blue and white');
  fs.writeFileSync(file, text);
}

function writeRules(ws, slug, version = 1, { patterns, refused } = {}) {
  setProfile(ws);
  ws.say('Yes, plain and direct is right.');
  ws.write(`${SYS(slug)}/system.json`, {
    version,
    brand: {
      name: { value: 'Demo', source: 'profile.md' },
      tone: { value: 'plain and direct', source: 'assumption', confirmed_words: 'Yes, plain and direct is right.' },
    },
    interface_languages: ['en'],
    changelog: changelog(slug, version),
  });
  put(ws, slug, F.directionFiles({ patterns, refused }));
}

// Writes the look of the design system into the solution's own copy.
function writeLook(ws, slug, version = 2, extra = {}) {
  setProfile(ws);
  ws.say('Yes, the default typeface is fine.');
  ws.write(`${LOOK(slug)}/look.json`, {
    version,
    brand: {
      logo: { value: 'none', source: 'profile.md' },
      colours: { value: 'blue and white', source: 'profile.md' },
      typefaces: { value: 'system default', source: 'assumption', confirmed_words: 'Yes, the default typeface is fine.' },
    },
    changelog: changelog(slug, version),
  });
  put(ws, slug, F.lookFiles(extra));
}


// The interface of a product with screens, and the form of its three design phases.
const SCREENS = {
  interface: 'Employees and their managers use it in a browser, on a laptop or a phone: they fill in forms and read lists.',
  answers: {
    wireframes: { form: 'grey-box screens as HTML pages', why: 'People meet this product as pages in a browser, so the pages are drawn.', open: 'design/wireframes/index.html' },
    'visual-system': { form: 'a component preview as an HTML page', why: 'The look of pages is judged by looking at their components.', open: 'design/visual/system/preview/index.html' },
    prototype: { form: 'a clickable HTML prototype', why: 'Clicking through the pages is the closest thing to using the product.', open: 'design/prototype/index.html' },
  },
};
const RELEASE = {
  what: 'A web application the company hosts for its own employees.',
  answers: {
    reaches_users: 'Employees open its address in their browser; a release is put on the host by the person who runs it.',
    first_use: 'An administrator account and the list of employees, entered by the person who runs it.',
    data_safety: 'In a database on the host, backed up every night and kept through every update.',
    update_and_rollback: 'A new release replaces the files and migrates the data; the last release and its backup are kept to go back.',
    when_it_fails: 'The person who runs it reads the log on the host, and users see a message that says what to do.',
  },
};

const RISK = { id: 'RK-01', harm: 'A request that was decided is lost when the host fails, and the employee does not know where they stand.', prevented_by: 'Every decision is written to the database before the screen says it was taken.' };

function writeDirection(ws, slug, { messages, iface = SCREENS } = {}) {
  if (iface) ws.write(`${slug}/design/direction/interface.json`, iface);
  for (const f of ['interaction.md', 'content-guide.md']) ws.write(`${slug}/design/direction/${f}`, `# ${f}\n`);
  ws.write(`${slug}/design/direction/messages.json`, {
    languages: ['en'],
    messages: (messages || ALL_COVERS).map((covers, i) => ({ id: msgId(i), covers, says: 'What happened and what to do.' })),
  });
}

// Takes a solution with a confirmed spec through a confirmed design direction.
// With a version, it writes rules of its own; without, it keeps what begin put there.
const confirmDirection = built('confirmDirection', function confirmDirection(ws, slug, version, extra) {
  ws.must('begin', slug, 'design-direction');
  if (version) writeRules(ws, slug, version, extra);
  // What a thing can mean is this solution's own, whatever rules it starts from.
  else put(ws, slug, { 'design/direction/meanings.json': F.directionFiles()['design/direction/meanings.json'] });
  writeDirection(ws, slug);
  passSteps(ws, slug);
  ws.must('submit', slug, 'design-direction');
  return passAndConfirm(ws, slug, 'design-direction');
});

// Takes a solution with confirmed wireframes through a confirmed visual design system.
const confirmVisual = built('confirmVisual', function confirmVisual(ws, slug, version, extra) {
  ws.must('begin', slug, 'visual-system');
  if (version) writeLook(ws, slug, version, extra);
  ws.write(`${slug}/design/visual/visual.md`, '# Visual direction\n\n| Component | Used on |\n| --- | --- |\n| Button | every screen |\n');
  passSteps(ws, slug);
  ws.must('submit', slug, 'visual-system');
  return passAndConfirm(ws, slug, 'visual-system');
});

const confirmTasks = built('confirmTasks', function confirmTasks(ws, slug, tasks = leaveTasks()) {
  ws.must('begin', slug, 'tasks');
  if (!fs.existsSync(path.join(ws.root, slug, 'design/tasks.json'))) ws.write(`${slug}/design/tasks.json`, tasks);
  ws.write(`${slug}/design/information-architecture.md`, '# IA\n');
  ws.must('submit', slug, 'tasks');
  passAndConfirm(ws, slug, 'tasks');
});

function writeTexts(ws, slug, n = ALL_COVERS.length) {
  ws.write(`${slug}/design/wireframes/messages.json`, { messages: Object.fromEntries(Array.from({ length: n }, (_, i) => [msgId(i), { en: `Wording of ${msgId(i)}.` }])) });
}

const confirmWireframes = built('confirmWireframes', function confirmWireframes(ws, slug) {
  ws.must('begin', slug, 'wireframes');
  ws.write(`${slug}/design/wireframes/index.html`, WIREFRAME_PAGE);
  writeTexts(ws, slug);
  put(ws, slug, F.marksFiles(leaveMarks()));
  ws.write(`${slug}/design/wireframes/guide.json`, leavePlaces(ws.read(`${slug}/design/tasks.json`)));
  ws.must('submit', slug, 'wireframes');
  passAndConfirm(ws, slug, 'wireframes');
});

// The prototype of the leave requests, with the route of every walk through it.
function writePrototype(ws, slug) {
  put(ws, slug, leavePrototype());
  ws.write(`${slug}/design/prototype/guide.json`, leaveRoute(ws.read(`${slug}/spec.json`), ws.read(`${slug}/walks.json`), ws.read(`${slug}/design/tasks.json`)));
  ws.write(`${slug}/design/usability-test.md`, '# Test\n');
}

const nextOf = (ws, slug) => JSON.parse(ws.must('next', slug, '--json'));
const denied = (out) => /"permissionDecision":"deny"/.test(out);


// A test that sets its own slices says nothing about places: the first slice builds the one place.
const withPlaces = (extra) => (Array.isArray(extra.slices) && extra.slices.length && !extra.slices.some((x) => x.places) ? { ...extra, slices: extra.slices.map((x, i) => (i === 0 ? { ...x, places: ['PL-01'] } : x)) } : extra);
// A test that names its own code and test folders gets the interface of the plan in them.
const inFolders = (extra) => {
  if (extra.interface || !(extra.code_paths || extra.test_paths)) return extra;
  const [code, tests] = [(extra.code_paths || ['app'])[0], (extra.test_paths || ['tests'])[0]];
  return { ...extra, interface: { paths: [`${code}/pages`, `${code}/components`], components: `${code}/components`, components_css: `${code}/components.css`, open: { kind: 'browser', openers: `${tests}/spec-tests/openers.json` } } };
};
// Takes a new solution to a build in progress, with a build plan that covers the whole spec.
const toBuild = built('toBuild', function toBuild(ws, slug = 'demo', planExtra = {}) {
  ws.must('init', slug, '--name', 'Demo');
  confirmSpec(ws, slug);
  confirmDirection(ws, slug, 1);
  confirmTasks(ws, slug);
  confirmWireframes(ws, slug);
  confirmVisual(ws, slug, 2);
  ws.must('begin', slug, 'prototype');
  writePrototype(ws, slug);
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
  ids.push('RK-01');
  ws.write(`${slug}/architecture/build-plan.json`, { risks: [RISK], stack: 'node', code_paths: ['app'], test_paths: ['tests'], test_command: 'node --test', test_report: { format: 'tap' }, run_command: 'node app/main.js', setup_command: 'node -e 0', deploy_guide: 'app/DEPLOY.md', tokens_path: 'app/tokens.css', messages_path: 'app/messages.json', settings_path: 'app/settings.json', interface: F.PLAN_INTERFACE, slices: [{ id: 'SL-01', name: 'all', covers: ids, places: ['PL-01'], depends_on: [], done_when: 'done' }], not_in_code: [], release: RELEASE, ...inFolders(withPlaces(typeof planExtra === 'function' ? planExtra(ids) : planExtra)) });
  ws.must('submit', slug, 'architecture');
  passAndConfirm(ws, slug, 'architecture');
  ws.must('begin', slug, 'build');
  return ids;
});

// Writes a build that names every id in a source file and in a test, with the tester's proof.
function writeBuild(ws, slug, ids) {
  const all = [...ids, ...ALL_COVERS.map((_, i) => msgId(i))];
  ws.project('app/DEPLOY.md', 'Deployment guide. '.repeat(30));
  ws.project('app/main.js', all.map((id) => `// ${id}`).join('\n') + '\n');
  ws.project('tests/main.test.js', all.map((id) => `// ${id}`).join('\n') + '\n');
  for (const [rel, content] of Object.entries(leaveProduct())) ws.project(rel, content);
}

// The fingerprint of the hand-in that waits for its checks or its audits.
const handIn = (ws, slug) => JSON.parse(ws.must('next', slug, '--json')).hand_in;

// The QA Engineer's tests: one per id, each named with the id it proves.
function writeProof(ws, slug, ids) {
  ws.project('tests/spec-tests/spec.test.js', F.specTests(ids));
  const plan = ws.read(`${slug}/architecture/build-plan.json`);
  // The same walks through the product, among the QA Engineer's tests.
  if (plan.test_paths && plan.test_paths[0] === 'tests' && fs.existsSync(path.join(ws.dir, 'app/pages')) && !fs.existsSync(path.join(ws.dir, 'tests/spec-tests/guidebook.json'))) ws.project('tests/spec-tests/guidebook.json', JSON.stringify(leaveRoute(ws.read(`${slug}/spec.json`), ws.read(`${slug}/walks.json`), ws.read(`${slug}/design/tasks.json`), undefined, { product: true }), null, 2));
}

// ---------- sprints of the build ----------

const SPRINT_REPORT = (slice, agent, round = 1, verdict = 'pass') => REPORT(`Build sprint ${slice}`, agent, verdict, round);
const BUILDER_REPORT = (slice, round = 1) => `# Build sprint ${slice}, by builder, round ${round}\n\n## For the user\n\nYou can now open a case and see it move to its next state. Start the product with \`npm start\` and open the first screen.\n\n## Done\n\n${FILLER}\n\n${NOTHING_ELSE}`;

// What the system must prove with a test: rules it enforces, transitions, exceptions.
const mustProve = (ws, slug) => JSON.parse(ws.must('trace', slug, '--json')).must_prove;

// How each rule is broken on purpose, as the Software Engineer writes it down.
function writeBreaks(ws, slug) {
  const plan = ws.read(`${slug}/architecture/build-plan.json`);
  const code = {};
  const walk = (rel) => { for (const d of fs.readdirSync(path.join(ws.dir, rel), { withFileTypes: true })) { const p = `${rel}/${d.name}`; if (d.isDirectory()) walk(p); else code[p] = fs.readFileSync(path.join(ws.dir, p), 'utf8'); } };
  for (const p of plan.code_paths) if (fs.existsSync(path.join(ws.dir, p))) walk(p);
  for (const k of ['tokens_path', 'messages_path', 'settings_path']) delete code[plan[k]];
  const extension = (file) => (plan.extensions || []).find((x) => file.startsWith(`${x.code}/`));
  for (const [rel, content] of Object.entries(F.breaksFor(mustProve(ws, slug), code, (file) => (extension(file) ? extension(file).tests : plan.test_paths[0])))) ws.project(rel, content);
}

// The Software Engineer hands in the slice that is due.
function sprintHandIn(ws, slug) {
  const next = nextOf(ws, slug);
  assert.equal(next.action, 'sprint-build', `expected a sprint to build, got ${next.action}`);
  ws.write(`${slug}/reports/build/sprints/${next.sprint.id}/builder-r${next.sprint.round}.md`, BUILDER_REPORT(next.sprint.id, next.sprint.round));
  writeBreaks(ws, slug);
  ws.must('sprint', slug, 'submit');
  return next.sprint;
}

// One checker reports on the slice that waits for its check.
function sprintCheck(ws, slug, agent, verdict = 'pass') {
  const { sprint } = nextOf(ws, slug);
  const rel = `reports/build/sprints/${sprint.id}/${agent}-r${sprint.round}.md`;
  ws.write(`${slug}/${rel}`, SPRINT_REPORT(sprint.id, agent, sprint.round, verdict));
  return ws.run('sprint', slug, 'check', '--agent', agent, '--report', rel);
}

// Runs every sprint that is left to a pass. The build is written before.
function passSprints(ws, slug = 'demo') {
  let last = '';
  while (nextOf(ws, slug).action === 'sprint-build') {
    sprintHandIn(ws, slug);
    writeProof(ws, slug, mustProve(ws, slug));
    for (const agent of ['tester', 'code-reviewer']) {
      const r = sprintCheck(ws, slug, agent);
      assert.ok(r.ok, `sprint check by ${agent} failed:\n${r.out}`);
      last = r.out;
    }
  }
  return last;
}

export {
  F, put, passSteps, withPlaces, STEP_WHY, TESTS_REVIEW, SPRINT_REPORT, BUILDER_REPORT, mustProve, writeBreaks, sprintHandIn, sprintCheck, passSprints,
  SCREENS, RELEASE, RISK, NOTHING_ELSE, MAKER_REPORT, usualList, PLUGIN, WORKSHOP, GUARD, EXAMPLE_SPEC, FILLER, REPORT, roundOf, handIn, SYS, LOOK, ALL_COVERS, msgId, changelog,
  workspace, record, passAndConfirm, confirmSpec, setProfile, writeRules, writeLook, writeDirection, confirmDirection, confirmVisual,
  confirmTasks, writeTexts, confirmWireframes, nextOf, denied, toBuild, writeBuild, writeProof,
  leaveSpec, leaveWalks, leaveTasks, leaveMarks, leavePlaces, leavePrototype, leaveProduct, leaveRoute, leaveThings, WIREFRAME_PAGE, MOVES, PRODUCT_MOVES,
  quotesByNote, quotesOf, writeSpec, writePrototype, turnOf, DRAFT_READ, clone, built, passAudits, beforeTheSteps,
};
