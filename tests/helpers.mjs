// Helpers shared by the tests of the orchestrator and the hook guard.
// No dependencies beyond Node itself (18 or later).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const PLUGIN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WORKSHOP = path.join(PLUGIN, 'scripts', 'workshop.mjs');
const GUARD = path.join(PLUGIN, 'scripts', 'guard.mjs');
// A product begun before the guidebook existed: the example as it stood then.
const EXAMPLE_SPEC = path.join(PLUGIN, 'tests', 'fixtures', 'spec-before-guidebook.json');
const F = await import('./design-fixture.mjs');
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

function workspace(under = os.tmpdir()) {
  const dir = fs.mkdtempSync(path.join(under, 'pf-test-'));
  // The key that signs the user's messages lives outside the project.
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-home-'));
  const env = { ...process.env, ATELIER_HOME: home };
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
    const put = (rel, content) => { const file = path.join(solutionDir, rel); if (fs.existsSync(file)) return; fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, content); };
    if (STAGES.includes(stage) && hasList(solutionDir, stageId)) put(phaseListFile(stageId), JSON.stringify(usualList(solutionDir, stageId), null, 2));
    if (STAGES.includes(stage) && stageId !== 'build') put(`reports/${stageId}/${makersOf(stage)[0]}-r${state.stages[stageId].round}.md`, MAKER_REPORT(stageId, makersOf(stage)[0], state.stages[stageId].round));    // The fixtures are a few lines long and name few ids. A maker that leaves
    // an id out of a phase lists it with its reason; so does this one, unless
    // the test wrote the gaps itself.
    const listFile = path.join(solutionDir, phaseListFile(stageId));
    if (['tasks', 'wireframes', 'prototype', 'architecture'].includes(stageId) && fs.existsSync(listFile)) {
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
      if (next.action === 'step-build') { const r = call('step', slug, 'submit'); if (r.status !== 0) { if (process.env.DEBUG_STEPS) console.error(r.stderr); return; } }
      else if (next.action === 'step-check') {
        const file = path.join(dir, 'workshop', slug, next.report);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, REPORT(`Step ${next.step.n}`, 'design-auditor', 'pass', next.step.round));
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
    if (stageId === 'wireframes' && applies('wireframes')) fill(solutionDir, example ? F.marksFiles() : F.marksFiles(F.marksFor(meanings())));
    if (stageId === 'visual-system' && applies('visual-system')) {
      if (browser && example) fill(solutionDir, F.lookFiles());
      else if (iface.read_as === 'terminal') fill(solutionDir, F.terminalLook(meanings()));
      stepsThrough(slug);
    }
    if (stageId === 'prototype' && applies('prototype') && iface.phases.prototype.html && example && fs.existsSync(path.join(solutionDir, F.CHOICES)) && blank(path.join(solutionDir, 'design/prototype/openers.json'))) {
      const index = path.join(solutionDir, 'design/prototype/index.html');
      const own = fs.existsSync(index) && fs.readFileSync(index, 'utf8').includes('data-ds');
      const files = F.prototypeFiles();
      if (own) delete files['design/prototype/index.html'];
      fill(solutionDir, files, { always: true });
    }
  };
  const ws = { bare: false, plain: false };
  const run = (...args) => {
    if (args[0] === 'submit' && !ws.bare && !ws.plain && args[1] && args[2]) fixtureFor(args[1], args[2]);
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
  const write = (rel, content) => {
    const file = path.join(root, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content, null, 2));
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
  return Object.assign(ws, { dir, root, home, env, run, must, guard, say, write, read, project, fromElsewhere });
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
    if (next.action === 'step-build') ws.must('step', slug, 'submit');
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
function passAndConfirm(ws, slug, stage) {
  const next = JSON.parse(ws.must('next', slug, '--json'));
  assert.equal(next.action, 'audit', `expected audits for ${stage}, got ${next.action}`);
  // The orchestrator runs the tests of every build itself before the QA Engineer's pass counts.
  for (const agent of next.waiting) record(ws, slug, stage, agent);
  ws.guard('prompt', { prompt: 'I looked at it. Yes, confirmed.' }); // the user writes
  return ws.must('confirm', slug, stage, '--by', 'Tester', '--words', 'Yes, confirmed.');
}

function confirmSpec(ws, slug) {
  fs.copyFileSync(EXAMPLE_SPEC, path.join(ws.root, slug, 'spec.json'));
  // The confirmations the example spec records are words the user wrote.
  const spec = JSON.parse(fs.readFileSync(EXAMPLE_SPEC, 'utf8'));
  ws.say(spec.goal.confirmed_words);
  for (const a of spec.assumptions) if (a.confirmed_words) ws.say(a.confirmed_words);
  ws.must('begin', slug, 'spec');
  ws.must('submit', slug, 'spec');
  passAndConfirm(ws, slug, 'spec');
}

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

const ALL_COVERS = [['R-01'], ['R-02'], ['R-03'], ['R-04'], ['R-05'], ['EX-01'], ['EX-02'], ['EX-03'], ['EX-04']];
const msgId = (i) => `MSG-${String(i + 1).padStart(2, '0')}`;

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
function confirmDirection(ws, slug, version, extra) {
  ws.must('begin', slug, 'design-direction');
  if (version) writeRules(ws, slug, version, extra);
  // What a thing can mean is this solution's own, whatever rules it starts from.
  else put(ws, slug, { 'design/direction/meanings.json': F.directionFiles()['design/direction/meanings.json'] });
  writeDirection(ws, slug);
  passSteps(ws, slug);
  ws.must('submit', slug, 'design-direction');
  return passAndConfirm(ws, slug, 'design-direction');
}

// Takes a solution with confirmed wireframes through a confirmed visual design system.
function confirmVisual(ws, slug, version, extra) {
  ws.must('begin', slug, 'visual-system');
  if (version) writeLook(ws, slug, version, extra);
  ws.write(`${slug}/design/visual/visual.md`, '# Visual direction\n\n| Component | Used on |\n| --- | --- |\n| Button | every screen |\n');
  passSteps(ws, slug);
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
  put(ws, slug, F.marksFiles());
  ws.must('submit', slug, 'wireframes');
  passAndConfirm(ws, slug, 'wireframes');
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
function toBuild(ws, slug = 'demo', planExtra = {}) {
  ws.must('init', slug, '--name', 'Demo');
  confirmSpec(ws, slug);
  confirmDirection(ws, slug, 1);
  confirmTasks(ws, slug);
  confirmWireframes(ws, slug);
  confirmVisual(ws, slug, 2);
  ws.must('begin', slug, 'prototype');
  put(ws, slug, F.prototypeFiles());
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
  ids.push('RK-01');
  ws.write(`${slug}/architecture/build-plan.json`, { risks: [RISK], stack: 'node', code_paths: ['app'], test_paths: ['tests'], test_command: 'node --test', test_report: { format: 'tap' }, run_command: 'node app/main.js', setup_command: 'node -e 0', deploy_guide: 'app/DEPLOY.md', tokens_path: 'app/tokens.css', messages_path: 'app/messages.json', settings_path: 'app/settings.json', interface: F.PLAN_INTERFACE, slices: [{ id: 'SL-01', name: 'all', covers: ids, places: ['PL-01'], depends_on: [], done_when: 'done' }], not_in_code: [], release: RELEASE, ...inFolders(withPlaces(typeof planExtra === 'function' ? planExtra(ids) : planExtra)) });
  ws.must('submit', slug, 'architecture');
  passAndConfirm(ws, slug, 'architecture');
  ws.must('begin', slug, 'build');
  return ids;
}

// Writes a build that names every id in a source file and in a test, with the tester's proof.
function writeBuild(ws, slug, ids) {
  const all = [...ids, ...ALL_COVERS.map((_, i) => msgId(i))];
  ws.project('app/DEPLOY.md', 'Deployment guide. '.repeat(30));
  ws.project('app/main.js', all.map((id) => `// ${id}`).join('\n') + '\n');
  ws.project('tests/main.test.js', all.map((id) => `// ${id}`).join('\n') + '\n');
  for (const [rel, content] of Object.entries(F.productFiles())) ws.project(rel, content);
}

// The fingerprint of the hand-in that waits for its checks or its audits.
const handIn = (ws, slug) => JSON.parse(ws.must('next', slug, '--json')).hand_in;

// The QA Engineer's tests: one per id, each named with the id it proves.
function writeProof(ws, slug, ids) {
  ws.project('tests/spec-tests/spec.test.js', F.specTests(ids));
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
};
