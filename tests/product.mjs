// A whole product with extensions, built with tests that really run, for the
// tests of editions, run and export. No dependencies beyond Node itself.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  EXAMPLE_SPEC, SCREENS, RELEASE, ALL_COVERS, msgId, record, handIn, passAndConfirm, confirmTasks, confirmVisual, writeRules, writeTexts, nextOf, sprintHandIn, sprintCheck, mustProve,
  RISK, NOTHING_ELSE, F, put, passSteps, WIREFRAME_PAGE, writePrototype, leaveMarks, leavePlaces, leaveRoute, built, passAudits } from './helpers.mjs';

const EXTENSIONS = [
  { id: 'X-01', name: 'Carrier labels', description: 'Prints a label for the carrier.' },
  { id: 'X-02', name: 'Label archive', description: 'Keeps every printed label.', requires: ['X-01'] },
  { id: 'X-03', name: 'Paper forms', description: 'Prints the request on paper.', excludes: ['X-01'] },
];
const FOLDER = { 'X-01': 'labels', 'X-02': 'archive', 'X-03': 'paper' };
const EXT_RULE = { 'X-01': 'R-21', 'X-02': 'R-22', 'X-03': 'R-23' };

function specWithExtensions() {
  const spec = JSON.parse(fs.readFileSync(EXAMPLE_SPEC, 'utf8'));
  spec.extensions = JSON.parse(JSON.stringify(EXTENSIONS)).map((x) => ({ ...x, from: { proposed: `The team proposes ${x.name} as an extension, so that a client can have it or not.` } }));
  // What an extension adds is care its own code takes: proposed by the team, and no walk of the core tells it.
  for (const x of EXTENSIONS) spec.rules.push({ id: EXT_RULE[x.id], statement: `What ${x.name} checks.`, kind: 'validation', refuses: false, applies_to: ['S-01'], enforced_by: 'system', care: true, variability: 'extension', extension: x.id, from: { proposed: `${x.name} is an extension, and this is the check its own code makes.` } });
  return spec;
}

const git = (cwd, ...args) => spawnSync('git', args, { cwd, encoding: 'utf8' });
function gitInit(dir) {
  git(dir, 'init', '-q', '-b', 'main');
  git(dir, 'config', 'user.name', 'Tester');
  git(dir, 'config', 'user.email', 'tester@example.invalid');
  git(dir, 'config', 'commit.gpgsign', 'false');
}

const TEST_FILE = (ids) => F.specTests(ids);
const COVERS = [...ALL_COVERS, ['R-21'], ['R-22'], ['R-23']];

// The files of the product: shared code, one folder per extension, tests that run.
function writeProduct(ws, slug, coreIds) {
  const messages = COVERS.map((c, i) => ({ id: msgId(i), covers: c }));
  const owner = (id) => Object.keys(EXT_RULE).find((x) => EXT_RULE[x] === id);
  ws.project('app/DEPLOY.md', 'Deployment guide. '.repeat(30));
  ws.project('app/main.js', [...coreIds, ...messages.filter((m) => !owner(m.covers[0])).map((m) => m.id)].map((id) => `// ${id}`).join('\n') + '\n');
  ws.project('tests/main.test.js', TEST_FILE(coreIds));
  for (const x of EXTENSIONS) {
    const mine = [EXT_RULE[x.id], ...messages.filter((m) => owner(m.covers[0]) === x.id).map((m) => m.id)];
    ws.project(`app/extensions/${FOLDER[x.id]}/index.js`, mine.map((id) => `// ${id}`).join('\n') + '\n');
    ws.project(`tests/extensions/${FOLDER[x.id]}/spec-tests/spec.test.js`, TEST_FILE([EXT_RULE[x.id]]));
    ws.project(`tests/extensions/${FOLDER[x.id]}/data.test.js`, `const test = require('node:test');\ntest('${x.id} keeps its data when it is switched off and on again', () => {});\n`);
  }
  for (const [rel, content] of Object.entries(F.productFiles())) ws.project(rel, content);
}

function writeRunningProof(ws, slug) {
  const ids = mustProve(ws, slug);
  const owner = (id) => Object.keys(EXT_RULE).find((x) => EXT_RULE[x] === id);
  const core = ids.filter((id) => !owner(id));
  ws.project('tests/spec-tests/spec.test.js', TEST_FILE(core));
  // The walks of the guidebook through the product, among the QA Engineer's tests.
  if (!fs.existsSync(path.join(ws.dir, 'tests/spec-tests/guidebook.json'))) ws.project('tests/spec-tests/guidebook.json', JSON.stringify(leaveRoute(ws.read(`${slug}/spec.json`), ws.read(`${slug}/walks.json`), ws.read(`${slug}/design/tasks.json`), undefined, { product: true }), null, 2));
}

// A product with three extensions, in a git repository, confirmed up to and
// including `until` ("build" or "rollout").
const product = built('product', function product(ws, { slug = 'demo', until = 'rollout' } = {}) {
  gitInit(ws.dir);
  ws.must('init', slug, '--name', 'Demo');
  const spec = specWithExtensions();
  ws.write(`${slug}/spec.json`, spec);
  ws.must('begin', slug, 'spec');
  ws.must('submit', slug, 'spec');
  passAndConfirm(ws, slug, 'spec');
  ws.must('begin', slug, 'design-direction');
  writeRules(ws, slug, 1, { refused: Object.values(EXT_RULE) });
  for (const f of ['interaction.md', 'content-guide.md']) ws.write(`${slug}/design/direction/${f}`, `# ${f}\n`);
  ws.write(`${slug}/design/direction/interface.json`, SCREENS);
  ws.write(`${slug}/design/direction/messages.json`, { languages: ['en'], messages: COVERS.map((covers, i) => ({ id: msgId(i), covers, says: 'What happened and what to do.' })) });
  passSteps(ws, slug);
  ws.must('submit', slug, 'design-direction');
  passAndConfirm(ws, slug, 'design-direction');
  confirmTasks(ws, slug);
  ws.must('begin', slug, 'wireframes');
  ws.write(`${slug}/design/wireframes/index.html`, WIREFRAME_PAGE);
  writeTexts(ws, slug, COVERS.length);
  put(ws, slug, F.marksFiles(leaveMarks()));
  ws.write(`${slug}/design/wireframes/guide.json`, leavePlaces(ws.read(`${slug}/design/tasks.json`)));
  ws.must('submit', slug, 'wireframes');
  passAndConfirm(ws, slug, 'wireframes');
  confirmVisual(ws, slug, 2);
  ws.must('begin', slug, 'prototype');
  writePrototype(ws, slug);
  ws.must('submit', slug, 'prototype');
  passAndConfirm(ws, slug, 'prototype');
  ws.must('begin', slug, 'architecture');
  ws.write(`${slug}/architecture/architecture.md`, '# Architecture\n');
  ws.write(`${slug}/architecture/data-model.md`, '# Data\n');
  const ids = [];
  for (const w of spec.workflows) for (const st of w.steps) ids.push(st.id);
  for (const key of ['rules', 'records', 'exceptions']) for (const x of spec[key]) if (!x.extension) ids.push(x.id);
  for (const e of spec.entities) for (const t of e.transitions || []) ids.push(t.id);
  ids.push(RISK.id);
  ws.write(`${slug}/architecture/build-plan.json`, {
    risks: [RISK], stack: 'node', code_paths: ['app'], test_paths: ['tests'], test_command: 'node --test', test_report: { format: 'tap' }, run_command: 'node app/main.js', setup_command: 'node -e 0', deploy_guide: 'app/DEPLOY.md',
    tokens_path: 'app/tokens.css', messages_path: 'app/messages.json', settings_path: 'app/settings.json', interface: F.PLAN_INTERFACE,
    extensions: EXTENSIONS.map((x) => ({ id: x.id, code: `app/extensions/${FOLDER[x.id]}`, tests: `tests/extensions/${FOLDER[x.id]}` })),
    slices: [{ id: 'SL-01', name: 'core', covers: ids, places: ['PL-01'], depends_on: [], done_when: 'done' }, ...EXTENSIONS.map((x, i) => ({ id: `SL-0${i + 2}`, name: x.name, covers: [EXT_RULE[x.id]], depends_on: ['SL-01'], done_when: 'done' }))],
    not_in_code: [], release: RELEASE,
  });
  ws.must('submit', slug, 'architecture');
  passAndConfirm(ws, slug, 'architecture');
  ws.must('begin', slug, 'build');
  writeProduct(ws, slug, ids);
  while (nextOf(ws, slug).action === 'sprint-build') {
    sprintHandIn(ws, slug);
    writeRunningProof(ws, slug);
    for (const agent of ['tester', 'code-reviewer']) { const r = sprintCheck(ws, slug, agent); assert.ok(r.ok, `sprint check by ${agent} failed:\n${r.out}`); }
  }
  ws.must('submit', slug, 'build');
  if (until === 'submitted') return ids;
  passAudits(ws, slug, 'build');
  ws.say('Yes, confirmed.');
  ws.must('confirm', slug, 'build', '--by', 'Tester', '--words', 'Yes, confirmed.');
  if (until === 'build') return ids;
  ws.must('begin', slug, 'rollout');
  for (const f of ['rollout-plan.md', 'hypercare.md', 'full-deployment.md']) ws.write(`${slug}/rollout/${f}`, `# ${f}\n`);
  for (const a of spec.actors) ws.write(`${slug}/rollout/guides/${a.id}.md`, `# Guide for ${a.id}\n`);
  ws.must('submit', slug, 'rollout');
  passAndConfirm(ws, slug, 'rollout');
  return ids;
});

export { EXTENSIONS, FOLDER, EXT_RULE, specWithExtensions, git, gitInit, product, writeProduct, writeRunningProof, TEST_FILE };

// Works every phase that a running change makes run again, without altering
// its files, to the end. Returns what the orchestrator said at each confirmation.
function settle(ws, slug = 'demo') {
  const said = [];
  for (let i = 0; i < 12; i++) {
    const next = nextOf(ws, slug);
    if (next.action !== 'begin') break;
    ws.must('begin', slug, next.stage);
    if (next.stage === 'build') {
      while (nextOf(ws, slug).action === 'sprint-build') {
        sprintHandIn(ws, slug);
        writeRunningProof(ws, slug);
        for (const agent of ['tester', 'code-reviewer']) { const r = sprintCheck(ws, slug, agent); assert.ok(r.ok, r.out); }
      }
    }
    ws.must('submit', slug, next.stage);

    said.push(passAndConfirm(ws, slug, next.stage));
  }
  return said.join('\n');
}

export { settle };
