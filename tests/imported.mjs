// An existing product, built without the workshop, and the files of its
// import. For the tests of importing a product.
import fs from 'node:fs';
import path from 'node:path';
import { EXAMPLE_SPEC, passAndConfirm, writeSpec } from './helpers.mjs';
import { gitInit, git, TEST_FILE } from './product.mjs';

const SURVEY = {
  product: 'Leave desk', summary: 'Employees ask for leave and supervisors decide.', stack: 'Node', data: 'A JSON file.',
  code_paths: ['src'], test_paths: ['test'], net_path: 'test/spec-tests', can_start: true, can_run_tests: true, cannot_reason: '',
  setup_command: 'node -e 0', start_command: 'node src/leave.js', start_check: '', tests_pass: true, test_command: 'node --test', ignore_paths: [],
  processes: ['Asking for leave'], screens: ['Request form'], secrets: [{ name: 'API_KEY', where: '.env', used_for: 'the mail service' }],
  verdict: 'import', blockers: [], estimate: { agent_runs: 17, note: 'Small product.' },
};

// The product as it stands before anyone from the workshop touches it.
function existingProduct(ws) {
  gitInit(ws.dir);
  ws.project('.gitignore', '.env\n');
  ws.project('.env', 'API_KEY=sk-live-4f9a8b7c6d5e4f3a2b1c\n');
  ws.project('src/leave.js', Array.from({ length: 40 }, (_, i) => `// line ${i + 1} of the leave desk`).join('\n') + '\n');
  ws.project('test/leave.test.js', TEST_FILE(['the desk']));
  git(ws.dir, 'add', '-A');
  git(ws.dir, 'commit', '-qm', 'the product as it is');
}

// The example spec, with where every item was found.
function specAsFound() {
  const spec = JSON.parse(fs.readFileSync(EXAMPLE_SPEC, 'utf8'));
  const found = (x, i) => { x.origin = 'code'; x.evidence = [{ file: 'src/leave.js', line: (i % 40) + 1 }]; };
  let n = 0;
  for (const key of ['actors', 'entities', 'events', 'workflows', 'rules', 'records', 'exceptions', 'config', 'outcomes']) for (const x of spec[key] || []) found(x, n++);
  for (const w of spec.workflows) for (const s of w.steps) found(s, n++);
  for (const e of spec.entities) for (const t of e.transitions || []) found(t, n++);
  // A product as found has no question waiting: what looks wrong is listed for the user, not asked here.
  spec.open_questions = [];
  return spec;
}

// Takes an existing product through all five steps of its import.
function importAll(ws, slug = 'leave') {
  existingProduct(ws);
  ws.must('import', slug, '--name', 'Leave desk');
  ws.must('begin', slug, 'survey');
  ws.write(`${slug}/import/survey.md`, '# Survey\n');
  ws.write(`${slug}/import/survey.json`, SURVEY);
  ws.must('submit', slug, 'survey');
  ws.say('Yes, go on.');
  ws.must('confirm', slug, 'survey', '--by', 'Tester', '--words', 'Yes, go on.');
  ws.must('begin', slug, 'process-found');
  // What was found is marked as found; what the user said about it is quoted from their own messages.
  const spec = writeSpec(ws, slug, { spec: specAsFound(), walks: null });
  ws.must('submit', slug, 'process-found');
  passAndConfirm(ws, slug, 'process-found');
  ws.must('begin', slug, 'design-found');
  for (const f of ['direction/as-found.md', 'visual/as-found.md', 'tasks.md', 'information-architecture.md', 'wireframes/as-found.md', 'prototype/as-found.md']) ws.write(`${slug}/design/${f}`, `# ${f}\n`);
  ws.must('submit', slug, 'design-found');
  passAndConfirm(ws, slug, 'design-found');
  ws.must('begin', slug, 'architecture-found');
  for (const f of ['architecture.md', 'data-model.md', 'standards.md']) ws.write(`${slug}/architecture/${f}`, `# ${f}\n`);
  const ids = [];
  for (const w of spec.workflows) for (const st of w.steps) ids.push(st.id);
  for (const key of ['rules', 'records', 'exceptions']) for (const x of spec[key]) ids.push(x.id);
  for (const e of spec.entities) for (const t of e.transitions || []) ids.push(t.id);
  ws.write(`${slug}/architecture/build-plan.json`, { stack: 'node', code_paths: ['src'], test_paths: ['test'], test_command: 'node --test', run_command: 'node src/leave.js', setup_command: 'node -e 0', slices: [{ id: 'SL-01', name: 'the product as found', covers: ids, depends_on: [], done_when: 'it exists', as_found: true }], not_in_code: [] });
  ws.project('test/spec-tests/net.test.js', TEST_FILE(JSON.parse(ws.must('trace', slug, '--json')).must_prove));
  ws.must('submit', slug, 'architecture-found');
  passAndConfirm(ws, slug, 'architecture-found');
  ws.must('begin', slug, 'rollout-found');
  ws.write(`${slug}/rollout/as-found.md`, '# Rollout as found\n');
  ws.must('submit', slug, 'rollout-found');
  passAndConfirm(ws, slug, 'rollout-found');
}

export { SURVEY, existingProduct, specAsFound, importAll };
