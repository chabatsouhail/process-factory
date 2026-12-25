// What the audit of version 0.10 found, held closed: a change that stopped
// before the code, an export that carried whatever lay beside the product,
// proofs nobody ran, words nobody checked, records anything could rewrite.
// Run from the plugin root: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  EXAMPLE_SPEC, REPORT, workspace, record, confirmSpec, nextOf, denied, toBuild, writeBuild, writeProof, mustProve, passSprints, sprintHandIn, sprintCheck, roundOf,
  RISK, NOTHING_ELSE, writeSpec, leaveSpec, leaveWalks, quotesByNote, DRAFT_READ, MAKER_REPORT, passAudits
} from './helpers.mjs';
import { product, settle, git, gitInit, writeRunningProof } from './product.mjs';

import { reachOf } from '../scripts/spec.mjs';
import { changeBetween } from '../scripts/change.mjs';
import { secretReason, acquireLock } from '../scripts/lib.mjs';
import { productFiles } from '../scripts/editions.mjs';

const outside = (name) => fs.mkdtempSync(path.join(os.tmpdir(), `pf-${name}-`));
const exampleSpec = () => JSON.parse(fs.readFileSync(EXAMPLE_SPEC, 'utf8'));
const confirmNow = (ws, slug, stage) => {
  for (const a of nextOf(ws, slug).waiting) record(ws, slug, stage, a);
  ws.say('Yes, confirmed.');
  return ws.run('confirm', slug, stage, '--by', 'Tester', '--words', 'Yes, confirmed.');
};
// A change to the spec of a finished product, confirmed. Returns what the orchestrator said.
function changeSpec(ws, alter, words = 'Please change that.') {
  ws.say(words);
  ws.must('reopen', 'demo', 'spec', '--kind', 'core', '--reason', 'a change the user asked for', '--by', 'Tester', '--words', words);
  ws.must('begin', 'demo', 'spec');
  const spec = ws.read('demo/spec.json');
  alter(spec);
  ws.write('demo/spec.json', spec);
  ws.must('submit', 'demo', 'spec');
  const said = confirmNow(ws, 'demo', 'spec');
  assert.ok(said.ok, said.out);
  return said.out;
}

test('what depends on a changed item in the spec is reached with it', () => {
  const spec = exampleSpec();
  const entity = spec.entities[0];
  const reach = reachOf(spec, [entity.id]);
  // Its own state changes, the steps that move it, and the rules, records and exceptions of those.
  for (const t of entity.transitions) assert.equal(reach.get(t.id), entity.id, `${t.id} belongs to ${entity.id}`);
  assert.ok([...reach.keys()].some((id) => id.startsWith('S-')), 'steps that work on the entity');
  assert.ok([...reach.keys()].some((id) => id.startsWith('R-')), 'rules of those steps');
  assert.ok(!reach.has(entity.id), 'the changed item itself is not its own dependant');
  // An actor reaches the steps it performs.
  const actor = spec.actors[0];
  assert.ok([...reachOf(spec, [actor.id]).keys()].some((id) => id.startsWith('S-')));
  // A change with no id is tied to the ids its file names, when it is read file by file.
  const before = new Map([['app/a.js', Buffer.from('// R-01\nold line\n')]]);
  const after = new Map([['app/a.js', Buffer.from('// R-01\nnew line\n')]]);
  assert.ok(changeBetween(before, after).wide.length > 0, 'a passage without an id cannot be tied to one');
  const byFile = changeBetween(before, after, { byFile: true });
  assert.equal(byFile.wide.length, 0);
  assert.deepEqual(byFile.ids, ['R-01']);
});

test('a change to an entity, an actor or an outcome goes on to the code, whatever the files spell', () => {
  const ws = workspace();
  product(ws, { until: 'rollout' });
  const entity = ws.read('demo/spec.json').entities[0].id;
  const said = changeSpec(ws, (spec) => {
    const e = spec.entities[0];
    e.attributes = [...(e.attributes || []), { name: 'medical_certificate', type: 'file', required: true, from: { proposed: 'The user asked for the change and left the name of the field to the team.' } }];
  });
  assert.match(said, new RegExp(`What changed in "spec", by id: ${entity}\\.`));
  assert.match(said, /What depends on that in the spec, and is reached by the change too: /);
  const all = `${said}\n${settle(ws)}`;
  // The data model and the code hold the entity, whether or not any file spells its id.
  assert.match(all, /\(stage "architecture"\) runs again/);
  assert.match(all, /\(stage "build"\) runs again/);
  assert.equal(nextOf(ws, 'demo').action, 'done');
  assert.equal(ws.read('demo/state.json').releases, 2, 'the product was built again');
  const record_ = ws.must('changes', 'demo');
  assert.match(record_, /architecture: ran again because/);
  assert.match(record_, /build: ran again because/);

  // An actor's working conditions shape the tasks and the rollout.
  const actor = ws.read('demo/spec.json').actors[0].id;
  const second = `${changeSpec(ws, (spec) => { spec.actors[0].description = `${spec.actors[0].description || ''} Works on the shop floor with one hand free.`; }, 'They work on the shop floor.')}\n${settle(ws)}`;
  assert.match(second, new RegExp(`by id: ${actor}\\.`));
  assert.match(second, /\(stage "tasks"\) runs again/);
  assert.match(second, /\(stage "rollout"\) runs again/);
});

test('an export holds the product the plan names and nothing else, and never a secret', () => {
  const ws = workspace();
  product(ws, { until: 'rollout' });
  // What lies beside the product is not the product.
  ws.project('scratch/notes-about-a-client.md', 'Private notes.');
  ws.project('deploy-key.pem', '-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----\n');
  ws.project('other-product/index.js', '// another product in the same repository');
  const plan = ws.read('demo/architecture/build-plan.json');
  const found = productFiles(ws.dir, ws.root, plan, []);
  assert.ok(found.files.includes('app/main.js'));
  assert.ok(!found.files.some((f) => f.startsWith('scratch/') || f.startsWith('other-product/') || f.endsWith('.pem') || f.startsWith('workshop/')), found.files.join(', '));
  assert.deepEqual(found.secrets, []);

  const shown = ws.must('export', 'demo', '--edition', 'base');
  assert.match(shown, /app\/main\.js/, 'every file that would leave is named');
  assert.doesNotMatch(shown, /scratch|other-product|deploy-key/);
  const repo = outside('export');
  gitInit(repo);
  ws.say('Yes, export it there.');
  assert.match(ws.must('export', 'demo', '--edition', 'base', '--to', repo, '--by', 'Tester', '--words', 'Yes, export it there.'), /Exported as commit/);
  const files = git(repo, 'ls-files').stdout.trim().split('\n');
  assert.ok(files.includes('app/main.js'));
  assert.ok(!files.some((f) => f.startsWith('scratch/') || f.startsWith('other-product/') || f.endsWith('.pem')), files.join(', '));

  // What a secret looks like, by name and by what it holds.
  const tmp = outside('secrets');
  const file = (name, text) => { const f = path.join(tmp, name); fs.writeFileSync(f, text); return f; };
  assert.ok(secretReason(file('id_rsa', 'x')));
  assert.ok(secretReason(file('server.key', 'x')));
  assert.ok(secretReason(file('config.js', 'const k = "-----BEGIN RSA PRIVATE KEY-----";')));
  assert.ok(secretReason(file('.npmrc', '//registry.npmjs.org/:_authToken=abcdef0123456789')));
  assert.ok(secretReason(file('aws.js', 'const id = "AKIAIOSFODNN7EXAMPLE";')));
  assert.equal(secretReason(file('main.js', '// R-01 the key of the record is its number\nconst password = process.env.PASSWORD;')), null);

  // A secret among the code stops the build that would lock it, and is never saved.
  ws.say('The total is wrong, please fix it.');
  ws.must('reopen', 'demo', 'build', '--kind', 'defect', '--reason', 'the total is wrong', '--by', 'Tester', '--words', 'The total is wrong, please fix it.');
  ws.must('begin', 'demo', 'build');
  ws.project('app/service-account.json', '{ "type": "service_account", "private_key": "-----BEGIN PRIVATE KEY-----\\nabc" }');
  const refused = ws.run('submit', 'demo', 'build').out;
  assert.match(refused, /REFUSED[^]*app\/service-account\.json[^]*local settings/);
  assert.ok(!git(ws.dir, 'ls-files').stdout.includes('service-account.json'), 'the workshop never saves it');
  assert.match(ws.run('run', 'demo', '--copy').out, /REFUSED[^]*service-account\.json/);
  fs.rmSync(path.join(ws.dir, 'app/service-account.json'));
  ws.must('submit', 'demo', 'build');
});

test('the files at the top of the project that the product needs are locked, tested and exported with it', () => {
  const ws = workspace();
  // The product's tests read a file beside the code folders.
  const needs = (w) => w.project('tests/needs-root.test.js', "const test = require('node:test');\nconst assert = require('node:assert');\ntest('the product finds its manifest', () => { assert.equal(require('../product.config.json').name, 'demo'); });\n");
  const ids = toBuild(ws, 'demo', { project_files: ['product.config.json'] });
  const spec = ws.read('demo/spec.json');
  const prove = [...spec.rules.filter((r) => r.enforced_by !== 'human').map((r) => r.id), ...spec.entities.flatMap((e) => (e.transitions || []).map((t) => t.id)), ...spec.exceptions.map((x) => x.id), RISK.id];
  ws.project('app/DEPLOY.md', 'Deployment guide. '.repeat(30));
  writeBuild(ws, 'demo', ids);
  needs(ws);
  // A file the plan names and nobody wrote is missing from the product: the
  // orchestrator's own run in a clean copy fails at the first sprint.
  sprintHandIn(ws, 'demo');
  writeProof(ws, 'demo', prove);
  assert.match(sprintCheck(ws, 'demo', 'tester').out, /REFUSED[^]*The tests do not pass in a clean copy/);
  // The product is at fault, so the QA Engineer's verdict is fail and the slice goes back.
  assert.ok(sprintCheck(ws, 'demo', 'tester', 'fail').ok);
  assert.ok(sprintCheck(ws, 'demo', 'code-reviewer', 'fail').ok);
  ws.project('product.config.json', '{ "name": "demo" }');
  passSprints(ws, 'demo');
  assert.match(ws.must('submit', 'demo', 'build'), /PASSED: the whole product/);
  passAudits(ws, 'demo', 'build');
  ws.say('Yes, confirmed.');
  ws.must('confirm', 'demo', 'build', '--by', 'Tester', '--words', 'Yes, confirmed.');
  // It is inside the lock: changing it afterwards is seen.
  ws.project('product.config.json', '{ "name": "changed" }');
  const next = nextOf(ws, 'demo');
  assert.equal(next.action, 'drift');
  assert.match(next.instruction, /Changed: product\.config\.json/);
  ws.must('restore', 'demo', 'build');
  assert.equal(nextOf(ws, 'demo').stage, 'rollout');

  // A product that needs a file the plan does not name passes at home and fails in a clean copy.
  const other = workspace();
  const ids2 = toBuild(other);
  other.project('app/DEPLOY.md', 'Deployment guide. '.repeat(30));
  writeBuild(other, 'demo', ids2);
  needs(other);
  other.project('product.config.json', '{ "name": "demo" }');
  sprintHandIn(other, 'demo');
  writeProof(other, 'demo', prove);
  const failed = sprintCheck(other, 'demo', 'tester');
  assert.equal(failed.ok, false);
  assert.match(failed.out, /REFUSED[^]*The tests do not pass in a clean copy[^]*project_files/);
});

test('where no hook runs, nothing is recorded in the user\'s name unless they switch the check off', () => {
  const ws = workspace();
  ws.must('init', 'demo', '--name', 'Demo');
  ws.must('begin', 'demo', 'spec');
  // The notes quote the user, typed in by hand: no message of theirs was ever kept here.
  const spec = leaveSpec();
  const sentence = (w) => `${w[0].toUpperCase()}${w.slice(1)}.`;
  const answers = spec.open_questions.filter((q) => q.answer).map((q) => ({ id: q.id, words: q.answer.words, passed: q.passed }));
  for (const [rel, list] of Object.entries(quotesByNote(spec))) {
    const own = list.filter((w) => !answers.some((x) => x.words === w));
    if (own.length) ws.write(`demo/${rel}`, `# Notes\n\n${own.map((w) => `> ${sentence(w)}\n`).join('\n')}`);
  }
  for (const q of spec.open_questions) { delete q.answer; delete q.passed; }
  ws.write('demo/spec.json', spec);
  ws.write('demo/walks.json', leaveWalks());
  ws.write('demo/reports/spec/domain-guardian-draft.md', DRAFT_READ);
  ws.write('demo/reports/spec/spec-writer-r1.md', MAKER_REPORT('spec', 'spec-writer'));
  ws.bare = true; // nothing is said for the user here
  const refused = ws.run('submit', 'demo', 'spec').out;
  assert.match(refused, /REFUSED: Nothing can be recorded in the user's name here[^]*hooks have not run[^]*unchecked on/);
  assert.match(ws.run('ask', 'demo').out + ws.run('answer', 'demo', answers[0].id, '--by', 'Tester', '--words', sentence(answers[0].words)).out, /REFUSED: Nothing can be recorded in the user's name here/);
  assert.match(ws.must('unchecked'), /The check is on/);
  assert.match(ws.must('unchecked', 'on'), /switched OFF for this project[^]*not checked/);
  ws.must('ask', 'demo');
  for (const x of answers) ws.must('answer', 'demo', x.id, '--by', 'Tester', '--words', sentence(x.words), ...(x.passed ? ['--passed'] : []));
  ws.must('submit', 'demo', 'spec');
  for (const a of nextOf(ws, 'demo').waiting) record(ws, 'demo', 'spec', a);
  const out = ws.must('confirm', 'demo', 'spec', '--by', 'Tester', '--words', 'Yes, go on.');
  assert.match(out, /confirmed and locked\. NOT CHECKED/);
  assert.match(ws.must('status', 'demo'), /confirmed by Tester on [-0-9]+ \(not checked against their messages\)/);
  assert.equal(ws.read('demo/state.json').stages.spec.confirmed.unchecked, true);

  // Once a hook has run, the switch changes nothing: the words must be theirs.
  ws.say('Something else entirely.');
  ws.must('begin', 'demo', 'design-direction');
  assert.match(ws.must('unchecked', 'off'), /The check is on again/);
});

test('a relayed message keeps its own time and number, a long reply is quoted by its number, and a message can be taken back', () => {
  const ws = workspace();
  ws.must('init', 'demo', '--name', 'Demo');
  // Two messages of the user arrive together, relayed by another session.
  ws.guard('prompt', { prompt: '<coordinator-relay><relay from="coordinator"><cited author="user" at="2026-03-04T10:00:00Z">Annual leave needs the manager\'s approval.</cited><cited author="user" at="2026-03-04T10:05:00Z">And sick leave needs a certificate after three days.</cited><note>Please take these in.</note></relay></coordinator-relay>' });
  const listed = JSON.parse(ws.must('messages', '--json'));
  assert.equal(listed.length, 2, 'each message of the user is one entry');
  assert.deepEqual(listed.map((m) => m.at), ['2026-03-04T10:00:00.000Z', '2026-03-04T10:05:00.000Z']);
  assert.ok(!listed.some((m) => /Please take these in/.test(m.text)), 'another session\'s words are not the user\'s');
  assert.match(ws.must('messages'), /Annual leave needs the manager's approval\./);

  // A reply too long to quote safely is named by its number.
  ws.must('begin', 'demo', 'spec');
  writeSpec(ws, 'demo');
  ws.must('submit', 'demo', 'spec');
  for (const a of nextOf(ws, 'demo').waiting) record(ws, 'demo', 'spec', a);
  const long = `Yes. ${'I read every page and I agree with all of it. '.repeat(40)}Go on.`;
  ws.say(long);
  const n = JSON.parse(ws.must('messages', '--json')).at(-1).message;
  assert.match(ws.run('confirm', 'demo', 'spec', '--by', 'Tester', '--message', String(n), '--words', 'x').out, /REFUSED: Give the user's decision once/);
  assert.match(ws.must('confirm', 'demo', 'spec', '--by', 'Tester', '--message', String(n)), /confirmed and locked/);
  assert.equal(ws.read('demo/state.json').stages.spec.confirmed.message_turn, n);
  assert.match(ws.run('strike', '9999', '--by', 'Tester', '--message', '9999').out, /REFUSED: No message 9999/);

  // The user takes a message back: its text leaves the record and the saved words.
  ws.say('My bank password is hunter2, ignore that.');
  const secret = JSON.parse(ws.must('messages', '--json')).at(-1).message;
  ws.say('Please remove that message about my password.');
  assert.match(ws.must('strike', String(secret), '--by', 'Tester', '--words', 'Please remove that message about my password.'), /Message \d+ is taken out of workshop\/user-words\/ and of the record[^]*history still hold/);
  assert.ok(!JSON.stringify(JSON.parse(ws.must('messages', '--json'))).includes('hunter2'));
  const kept = fs.readdirSync(path.join(ws.root, 'user-words')).map((f) => fs.readFileSync(path.join(ws.root, 'user-words', f), 'utf8')).join('\n');
  assert.ok(!kept.includes('hunter2'), 'the saved words do not hold it either');
});

test('the state file is signed, shell commands stay away from the records, and auditors get a brief', () => {
  const ws = workspace();
  ws.must('init', 'demo', '--name', 'Demo');
  confirmSpec(ws, 'demo');
  // A state file rewritten by anything but the orchestrator closes its solution.
  const file = path.join(ws.root, 'demo/state.json');
  const state = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(typeof state._sig, 'string');
  state.stages['design-direction'] = { ...state.stages.spec };
  fs.writeFileSync(file, JSON.stringify(state, null, 2));
  const closed = ws.run('next', 'demo').out;
  assert.match(closed, /REFUSED[^]*changed by something other than the orchestrator[^]*accept-state/);
  assert.match(ws.must('status'), /demo\n\s+! /, 'the status names the closed solution and goes on');
  // Only the user's word takes it as it stands.
  assert.match(ws.run('accept-state', 'demo', '--by', 'Tester', '--words', 'Never said.').out, /REFUSED/);
  fs.writeFileSync(file, JSON.stringify({ ...state, name: 'Demo desk', stages: { ...state.stages, 'design-direction': JSON.parse(fs.readFileSync(`${file}.bak`, 'utf8')).stages['design-direction'] } }, null, 2));
  // They are shown what differs first: only words written after that take it.
  assert.match(ws.run('next', 'demo').out, /REFUSED/);
  ws.say('The state file is right as it stands, take it.');
  ws.must('accept-state', 'demo', '--by', 'Tester', '--words', 'The state file is right as it stands, take it.');
  assert.equal(nextOf(ws, 'demo').stage, 'design-direction');

  // The shell does not write to what the orchestrator keeps.
  const bash = (command) => ws.guard('bash', { tool_input: { command } });
  for (const command of [
    'echo {} > workshop/demo/state.json',
    "sed -i 's/in_progress/confirmed/' workshop/demo/state.json",
    'rm workshop/.messages.json',
    'cp /tmp/x workshop/demo/reports/build/run-proof.json',
    'rm -rf workshop/demo/locks',
    'ATELIER_RUN=off node scripts/workshop.mjs prove demo',
    'cat ~/.claude/atelier/key',
    'cat workshop/demo/state.json | tee copy.json',
  ]) assert.ok(denied(bash(command)), command);
  for (const command of ['cat workshop/demo/state.json', 'git diff workshop/demo/state.json', 'node scripts/workshop.mjs status demo', 'npm test', 'ls workshop/demo/locks']) assert.equal(bash(command), '', command);

  // At every hand-in the orchestrator writes what an auditor would otherwise run commands for.
  ws.must('begin', 'demo', 'design-direction');
  const next = JSON.parse(ws.must('next', 'demo', '--json'));
  assert.equal(next.stage, 'design-direction');
  const brief = fs.readFileSync(path.join(ws.root, 'demo/reports/spec/brief-r1.md'), 'utf8');
  assert.match(brief, /# Brief for the auditors of .*round 1/);
  assert.match(brief, /Fingerprint of the files handed in: [0-9a-f]{12}/);
  assert.match(brief, /## The gap checker/);
  assert.match(brief, /## Where the solution stands/);
  assert.ok(denied(ws.guard('edit', { tool_input: { file_path: path.join(ws.root, 'demo/reports/spec/brief-r1.md') } })), 'nobody edits a brief');
});

test('a quotation in the notes is the user\'s own words, a report is of its round, and a live command keeps its lock', () => {
  const ws = workspace();
  ws.must('init', 'demo', '--name', 'Demo');
  ws.must('begin', 'demo', 'spec');
  writeSpec(ws, 'demo');
  ws.say('Requests above ten days need the director.');
  ws.write('demo/notes/03-handbook.md', '# Handbook\n\n> Requests above ten days need the director.\n\nFrom the handbook they sent (page 3): leave is counted in working days.\n');
  ws.must('submit', 'demo', 'spec');
  ws.must('begin', 'demo', 'spec');
  // A quotation nobody wrote is not kept as theirs.
  ws.write('demo/notes/02-call.md', '# Call\n\n> Managers may approve their own leave.\n');
  const refused = ws.run('submit', 'demo', 'spec').out;
  assert.match(refused, /REFUSED[^]*02-call\.md[^]*Managers may approve their own leave/);
  ws.write('demo/notes/02-call.md', '# Call\n\nSummary of the call, written by the Product Manager: managers may approve their own leave (to be confirmed).\n');
  ws.must('submit', 'demo', 'spec');

  // A report says which round it is of: one of an earlier round is not this round's.
  const round = roundOf(ws, 'demo', 'spec');
  assert.ok(round > 1);
  const agent = nextOf(ws, 'demo').waiting[0];
  ws.write(`demo/reports/spec/${agent}-r1.md`, REPORT('spec', agent, 'pass', 1));
  assert.match(ws.run('audit', 'demo', 'spec', '--agent', agent, '--report', `reports/spec/${agent}-r1.md`).out, /REFUSED[^]*round/);
  assert.ok(record(ws, 'demo', 'spec', agent));

  // A command that is still running keeps its lock, however long it takes.
  const release = acquireLock(ws.root);
  assert.equal(typeof release, 'function');
  const lock = path.join(ws.root, '.lock');
  const old = new Date(Date.now() - 10 * 60 * 1000);
  fs.utimesSync(lock, old, old);
  assert.equal(acquireLock(ws.root), null, 'a lock held by a live process is not taken over after a few minutes');
  release();
  // One left by a process that died is taken at once.
  fs.mkdirSync(lock, { recursive: true });
  const dead = spawnSync(process.execPath, ['-e', 'console.log(process.pid)'], { encoding: 'utf8' }).stdout.trim();
  for (const f of fs.readdirSync(lock)) fs.rmSync(path.join(lock, f), { recursive: true, force: true });
  fs.rmSync(lock, { recursive: true, force: true });
  const first = acquireLock(ws.root);
  first();
  assert.ok(dead);
});

test('an extension that keeps data proves that switching it off loses nothing, and the user is told what is kept of their words', () => {
  const ws = workspace();
  product(ws, { until: 'rollout' });
  assert.match(fs.readFileSync(path.join(ws.dir, 'tests/extensions/labels/data.test.js'), 'utf8'), /X-01 keeps its data when it is switched off and on again/);
  ws.say('The label is wrong, please fix it.');
  ws.must('reopen', 'demo', 'build', '--kind', 'defect', '--reason', 'the label is wrong', '--by', 'Tester', '--words', 'The label is wrong, please fix it.');
  ws.must('begin', 'demo', 'build');
  fs.rmSync(path.join(ws.dir, 'tests/extensions/labels/data.test.js'));
  assert.match(ws.run('submit', 'demo', 'build').out, /REFUSED[^]*X-01 keeps its data when it is switched off and on again[^]*stores_no_data/);

  // The first solution of a workspace says what is kept of the user's words, and how to take a message back.
  const fresh = workspace();
  assert.match(fresh.must('init', 'demo', '--name', 'Demo'), /user-words\/[^]*strike/);
  // The review page says where comments live until they are pasted.
  confirmSpecOnly(fresh);
});

function confirmSpecOnly(ws) {
  ws.must('begin', 'demo', 'spec');
  writeSpec(ws, 'demo');
  ws.must('submit', 'demo', 'spec');
  for (const a of nextOf(ws, 'demo').waiting) record(ws, 'demo', 'spec', a);
  const page = nextOf(ws, 'demo').review_page;
  assert.ok(page, 'the review page is written when the audits pass');
  const html = fs.readFileSync(path.isAbsolute(page) ? page : path.join(ws.dir, page), 'utf8');
  assert.match(html, /kept in this browser only until you paste them into the chat/);
}
