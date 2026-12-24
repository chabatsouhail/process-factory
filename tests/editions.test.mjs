// Extensions, editions, trying an edition and exporting one.
// Run from the plugin root: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { workspace, record, nextOf, EXAMPLE_SPEC } from './helpers.mjs';
import { product, specWithExtensions, git, gitInit, writeRunningProof } from './product.mjs';
import { checkSpec, specWith, withRequired, setProblems } from '../scripts/spec.mjs';

const outside = (name) => fs.mkdtempSync(path.join(os.tmpdir(), `pf-${name}-`));
const PRO = { edition: 'pro', name: 'Pro', for: ['Acme Logistics'], extensions: ['X-01', 'X-02'], settings: { 'C-01': 7 }, notes: 'Pilot site.' };
const yes = (ws, words = 'Yes, export it there.') => { ws.say(words); return words; };
// What an edition holds is the user's decision: their words are recorded for exactly what is written.
function agree(ws, edition, slug = 'demo') {
  const words = `Yes, ${edition} holds what I want.`;
  ws.say(words);
  return ws.must('edition', slug, edition, '--by', 'Tester', '--words', words);
}

// A defect is corrected in the shared code and confirmed: the product is one release further.
function fixDefect(ws, slug = 'demo') {
  ws.say('The total is wrong, please fix it.');
  ws.must('reopen', slug, 'build', '--kind', 'defect', '--reason', 'the total is wrong', '--by', 'Tester', '--words', 'The total is wrong, please fix it.');
  ws.must('begin', slug, 'build');
  fs.appendFileSync(path.join(ws.dir, 'app/main.js'), '// R-01 corrected\n');
  ws.must('submit', slug, 'build');
  writeRunningProof(ws, slug);
  ws.must('prove', slug);
  for (const a of nextOf(ws, slug).waiting) record(ws, slug, 'build', a);
  ws.say('Yes, confirmed.');
  return ws.must('confirm', slug, 'build', '--by', 'Tester', '--words', 'Yes, confirmed.');
}

test('an extension may need another one or exclude one, and nothing else ties two extensions together', () => {
  const spec = specWithExtensions();
  assert.equal(checkSpec(spec).ok, true);
  assert.deepEqual(withRequired(spec, ['X-02']), ['X-01', 'X-02']);
  assert.deepEqual(specWith(spec, ['X-02']).extensions.map((x) => x.id), ['X-01', 'X-02'], 'an extension is never taken without what it needs');
  assert.match(setProblems(spec, ['X-02']).join(' '), /Label archive \(X-02\) needs Carrier labels \(X-01\)/);
  assert.match(setProblems(spec, ['X-01', 'X-03']).join(' '), /cannot be used together/);
  assert.deepEqual(setProblems(spec, ['X-01', 'X-02']), []);
  const errors = (change) => { const s = specWithExtensions(); change(s); return checkSpec(s).errors.map((e) => e.message).join('\n'); };
  // The core never depends on an extension.
  assert.match(errors((s) => { s.config[0].used_by = ['R-21']; }), /extension/i);
  // An extension depends on another only when it says so.
  assert.match(errors((s) => { s.rules.find((r) => r.id === 'R-23').applies_to = ['S-01']; s.config.push({ id: 'C-09', name: 'n', description: 'd', default: 1, used_by: ['R-21'], extension: 'X-03' }); }), /unless X-03 says that it needs X-01/);
  assert.match(errors((s) => { s.extensions[0].requires = ['X-02']; }), /may not go in a circle/);
  assert.match(errors((s) => { s.extensions[1].excludes = ['X-01']; }), /Cannot be used at all/);
  assert.match(errors((s) => { s.extensions[0].requires = ['X-77']; }), /"requires" names "X-77"/);
});

test('editions: Base is fixed in every product, and an edition is checked against the spec', () => {
  const ws = workspace();
  product(ws, { until: 'build' });
  const out = ws.must('run', 'demo');
  assert.match(out, /No edition has been chosen for trying yet, so it is Base/);
  assert.match(out, /base: /);
  // Base has no file and its name cannot be taken, in any spelling.
  ws.write('demo/editions/base.json', { edition: 'base', name: 'Mine', for: [], extensions: ['X-01'], settings: {} });
  assert.match(ws.must('run', 'demo', '--edition', 'base', '--json'), /"extensions": \[\]/, 'Base stays the core alone');
  fs.rmSync(path.join(ws.root, 'demo/editions/base.json'));
  ws.write('demo/editions/main.json', { edition: 'main', name: 'BASE', for: [], extensions: [], settings: {} });
  assert.match(ws.run('run', 'demo', '--edition', 'main').out, /REFUSED[^]*Base/);
  ws.write('demo/editions/main.json', { edition: 'main', name: 'Main', for: [], extensions: ['X-02'], settings: {} });
  assert.match(ws.run('run', 'demo', '--edition', 'main').out, /needs Carrier labels \(X-01\), which is not included/);
  ws.write('demo/editions/main.json', { edition: 'main', name: 'Main', for: [], extensions: ['X-01', 'X-03'], settings: {} });
  assert.match(ws.run('run', 'demo', '--edition', 'main').out, /cannot be used together/);
  ws.write('demo/editions/main.json', { edition: 'main', name: 'Main', for: [], extensions: ['X-09'], settings: { 'C-77': 1 } });
  const bad = ws.run('run', 'demo', '--edition', 'main').out;
  assert.match(bad, /X-09/);
  assert.match(bad, /C-77/);
  fs.rmSync(path.join(ws.root, 'demo/editions/main.json'));
  ws.write('demo/editions/pro.json', PRO);
  assert.match(ws.must('run', 'demo', '--edition', 'Pro'), /Chosen for trying, and kept until it is changed/);
  assert.equal(ws.read('demo/run.json').edition, 'pro');
  // An edition somebody wrote is not yet one the user agreed to, and one nobody tested is said to be so.
  assert.match(ws.must('status', 'demo'), /Edition Pro \(for Acme Logistics\): extensions X-01, X-02; 1 setting\(s\) differ from the standard; WRITTEN, AND THE USER HAS NOT AGREED TO IT IN THEIR OWN WORDS YET[^;]*; NOT TESTED SINCE IT OR THE PRODUCT CHANGED \(prove demo\); never exported/);
  assert.match(ws.run('edition', 'demo', 'pro', '--by', 'Tester', '--words', 'Never said.').out, /REFUSED/);
  assert.match(agree(ws, 'pro'), /Edition "Pro" is recorded as it stands[^]*Run now: prove demo/);
  ws.must('prove', 'demo');
  assert.match(ws.must('status', 'demo'), /Edition Pro \(for Acme Logistics\): extensions X-01, X-02; 1 setting\(s\) differ from the standard; never exported/);
  // The agreement is for what was written: a changed edition is asked about again.
  ws.write('demo/editions/pro.json', { ...PRO, extensions: ['X-01'] });
  assert.match(ws.must('status', 'demo'), /Edition Pro[^\n]*CHANGED SINCE TESTER AGREED/);
});

test('run: the chosen edition is remembered, copied exactly, tested, and a trial change touches no edition', () => {
  const ws = workspace();
  product(ws, { until: 'build' });
  ws.write('demo/editions/pro.json', PRO);
  ws.must('run', 'demo', '--edition', 'pro');
  let r = JSON.parse(ws.must('run', 'demo', '--copy', '--json'));
  assert.equal(r.edition, 'pro');
  assert.equal(r.tests.ok, true, 'the tests ran in the copy and passed');
  const copy = path.join(ws.root, 'demo/run/product');
  assert.ok(fs.existsSync(path.join(copy, 'app/extensions/labels/index.js')) && fs.existsSync(path.join(copy, 'app/extensions/archive/index.js')));
  assert.ok(!fs.existsSync(path.join(copy, 'app/extensions/paper')) && !fs.existsSync(path.join(copy, 'tests/extensions/paper')), 'an extension the edition leaves out is not in the copy');
  assert.ok(!fs.existsSync(path.join(copy, 'workshop')), 'nor is the workshop\'s folder');
  assert.equal(JSON.parse(fs.readFileSync(path.join(copy, 'app/settings.json'), 'utf8')).settings['C-01'], 7, 'the copy holds the edition\'s own value');
  assert.equal(JSON.parse(fs.readFileSync(path.join(ws.dir, 'app/settings.json'), 'utf8')).settings['C-01'], 3, 'and the product keeps the standard one');
  assert.doesNotMatch(fs.readFileSync(path.join(copy, 'app/messages.json'), 'utf8'), /MSG-12/, 'the wording of a message that only an absent extension uses stays behind');
  assert.equal(git(ws.dir, 'check-ignore', '-q', 'workshop/demo/run/product/app/main.js').status, 0, 'the copy is not offered to git');
  // A trial with one extension more or less: refused when the spec rules it out, and never written to the edition.
  assert.match(ws.run('run', 'demo', '--on', 'X-03').out, /REFUSED[^]*cannot be used together/);
  assert.match(ws.run('run', 'demo', '--off', 'X-01').out, /REFUSED[^]*needs Carrier labels/);
  assert.match(ws.must('run', 'demo', '--off', 'X-02'), /edition "Pro", with Label archive \(X-02\) turned off for this trial/);
  assert.deepEqual(ws.read('demo/editions/pro.json'), PRO);
  ws.must('run', 'demo', '--copy');
  assert.ok(!fs.existsSync(path.join(copy, 'app/extensions/archive')));
  // Choosing the edition again drops the trial change.
  ws.must('run', 'demo', '--edition', 'pro');
  assert.deepEqual(JSON.parse(ws.must('run', 'demo', '--json')).extensions, ['X-01', 'X-02']);
});

test('run locally: a folder the user names is remembered, kept up to date after a change, and never overwritten blindly', () => {
  const ws = workspace();
  product(ws, { until: 'rollout' });
  ws.write('demo/editions/pro.json', PRO);
  ws.must('run', 'demo', '--edition', 'pro');
  const folder = path.join(outside('local'), 'demo-pro');
  assert.match(ws.must('run', 'demo', '--copy', '--to', folder), /This folder is remembered/);
  assert.equal(ws.read('demo/run.json').folder, folder);
  assert.ok(fs.existsSync(path.join(folder, 'app/main.js')) && !fs.existsSync(path.join(folder, 'app/extensions/paper')));
  // A change made through the build reaches the folder when it is confirmed.
  assert.match(fixDefect(ws), /The folder for trying \(.*demo-pro\) is up to date with this: edition "Pro"/);
  assert.match(fs.readFileSync(path.join(folder, 'app/main.js'), 'utf8'), /corrected/);
  // Files changed there by hand are named before anything is overwritten.
  fs.appendFileSync(path.join(folder, 'app/main.js'), '// my own edit\n');
  fs.writeFileSync(path.join(folder, 'notes.txt'), 'mine');
  const stop = ws.run('run', 'demo', '--copy');
  assert.match(stop.out, /REFUSED: Files in .* were changed by hand since the copy was made: notes\.txt \(added\), app\/main\.js \(changed\)/);
  assert.match(fs.readFileSync(path.join(folder, 'app/main.js'), 'utf8'), /my own edit/, 'nothing was written');
  ws.must('run', 'demo', '--copy', '--replace');
  assert.doesNotMatch(fs.readFileSync(path.join(folder, 'app/main.js'), 'utf8'), /my own edit/);
  assert.ok(!fs.existsSync(path.join(folder, 'notes.txt')));
  // Only an empty folder or one an earlier run made is written to.
  const other = outside('other');
  fs.writeFileSync(path.join(other, 'thesis.txt'), 'important');
  assert.match(ws.run('run', 'demo', '--copy', '--to', other).out, /REFUSED: The folder .* holds 1 file\(s\) that no earlier run of demo put there/);
  assert.match(ws.run('run', 'demo', '--copy', '--to', path.join(ws.dir, 'inside')).out, /inside the product's own repository/);
  assert.match(ws.run('run', 'demo', '--copy', '--to', '/nowhere/at/all').out, /cannot be reached from here/);
  // The whole product with its standard settings runs from the project's own folder.
  ws.write('demo/editions/full.json', { edition: 'full', name: 'Full', for: [], extensions: ['X-01', 'X-02'], settings: {} });
  fs.rmSync(path.join(ws.root, 'demo/run.json'));
  ws.must('run', 'demo', '--edition', 'base');
  assert.doesNotMatch(ws.must('run', 'demo', '--copy'), /runs directly from there/, 'Base leaves the extensions out, so it is a copy');
});

test('export: shown first, on the user\'s word, tested, clean, and a destination is updated only when it holds an older release of the same edition', () => {
  const ws = workspace();
  product(ws, { until: 'rollout' });
  ws.write('demo/editions/pro.json', PRO);
  ws.write('demo/editions/basic.json', { edition: 'basic', name: 'Basic', for: ['Secret Client Ltd'], extensions: ['X-03'], settings: {}, notes: 'private' });
  ws.project('app/.env', 'PASSWORD=hunter2');
  const repo = outside('client-repo');
  gitInit(repo);
  const to = (...extra) => ['export', 'demo', '--edition', 'pro', '--to', repo, ...extra];
  assert.match(ws.run('export', 'demo').out, /REFUSED: An export is of one edition/);
  // Not before the user was shown exactly this, and not without their own words after that.
  assert.match(ws.run(...to('--by', 'Tester', '--words', 'Yes, export it there.')).out, /the user has not agreed to it in their own words yet/);
  agree(ws, 'pro');
  assert.match(ws.run(...to('--by', 'Tester', '--words', 'Yes, export it there.')).out, /has not been shown this edition yet/);
  const shown = ws.must('export', 'demo', '--edition', 'pro');
  assert.match(shown, /without the folders .*paper/);
  assert.match(shown, /this edition has not been exported before/);
  assert.match(shown, /every phase confirmed/);
  assert.match(ws.run(...to('--by', 'Tester', '--words', 'Yes, export it there.')).out, /must quote the user's own message/);
  yes(ws);
  assert.match(ws.must(...to('--by', 'Tester', '--words', 'Yes, export it there.')), /release 1, tests passed in a copy\. It was empty: this is its first export\. Exported as commit [0-9a-f]{7,}/);
  // What left: the edition and nothing else.
  const files = git(repo, 'ls-files').stdout.trim().split('\n');
  assert.ok(files.includes('app/main.js') && files.includes('app/extensions/labels/index.js') && files.includes('.workshop-export.json'));
  assert.ok(!files.some((f) => f.startsWith('workshop/') || f.includes('paper') || f.endsWith('.env')), files.join(', '));
  const everything = files.map((f) => fs.readFileSync(path.join(repo, f), 'utf8')).join('\n');
  assert.deepEqual(everything.match(/Basic|Secret Client|hunter2|\bX-03|R-23|private|Paper forms/g), null, 'no other edition, no unused extension, nothing private');
  const marker = JSON.parse(fs.readFileSync(path.join(repo, '.workshop-export.json'), 'utf8'));
  assert.deepEqual([marker.product, marker.edition, marker.release, marker.extensions, marker.settings['C-01']], ['demo', 'pro', 1, ['X-01', 'X-02'], 7]);
  assert.equal(git(repo, 'rev-list', '--count', 'HEAD').stdout.trim(), '1', 'none of the product\'s history went along');
  assert.equal(ws.read('demo/exports.json')[0].release, 1);
  assert.match(ws.must('status', 'demo'), /Edition Pro[^\n]*exported at release 1, up to date/);
  const again = () => { ws.must('export', 'demo', '--edition', 'pro'); yes(ws); return ws.run(...to('--by', 'Tester', '--words', 'Yes, export it there.')); };
  // The same content: up to date, nothing touched.
  assert.match(again().out, /already holds exactly this \(release 1.*It is up to date, and nothing was changed/);
  assert.equal(git(repo, 'rev-list', '--count', 'HEAD').stdout.trim(), '1');
  // A later change: status says which export misses it, and the export updates the repository.
  fixDefect(ws);
  assert.match(ws.must('status', 'demo'), /Edition Pro[^\n]*EXPORTED AT RELEASE 1, the product is at release 2/);
  // Files changed there by hand stop it, and are listed.
  fs.appendFileSync(path.join(repo, 'app/main.js'), '// hot fix at the client\n');
  git(repo, 'commit', '-qam', 'hot fix');
  const stopped = again();
  assert.match(stopped.out, /REFUSED: Files in the repository at .* were changed by hand after the last export was put there: app\/main\.js \(changed\)/);
  git(repo, 'revert', '--no-edit', 'HEAD');
  const updated = again();
  assert.match(updated.out, /It held release 1 and is updated\. Exported as commit/);
  assert.match(fs.readFileSync(path.join(repo, 'app/main.js'), 'utf8'), /corrected/);
  assert.match(ws.must('status', 'demo'), /Edition Pro[^\n]*exported at release 2, up to date/);
  // Another edition never goes to the same place.
  ws.must('export', 'demo', '--edition', 'base');
  yes(ws);
  assert.match(ws.run('export', 'demo', '--edition', 'base', '--to', repo, '--by', 'Tester', '--words', 'Yes, export it there.').out, /holds an export of product "demo", edition "pro", not of "demo", edition "base"/);
  // A destination that is ahead of this project stops it.
  const m = JSON.parse(fs.readFileSync(path.join(repo, '.workshop-export.json'), 'utf8'));
  fs.writeFileSync(path.join(repo, '.workshop-export.json'), JSON.stringify({ ...m, release: 9 }, null, 2));
  git(repo, 'commit', '-qam', 'ahead');
  assert.match(again().out, /holds release 9 of this edition, which is newer than release 2 of this project/);
});

test('export to a folder follows the same rules, and a trial copy and a delivery are kept apart', () => {
  const ws = workspace();
  product(ws, { until: 'rollout' });
  const folder = path.join(outside('delivery'), 'base');
  const run = (target) => { ws.must('export', 'demo', '--edition', 'base'); yes(ws); return ws.run('export', 'demo', '--edition', 'base', '--to', target, '--by', 'Tester', '--words', 'Yes, export it there.'); };
  assert.match(run(folder).out, /It was empty: this is its first export\. Exported to the folder /);
  assert.ok(fs.existsSync(path.join(folder, 'app/main.js')) && !fs.existsSync(path.join(folder, 'app/extensions')) && !fs.existsSync(path.join(folder, 'workshop')));
  assert.match(run(folder).out, /already holds exactly this/);
  fs.writeFileSync(path.join(folder, 'extra.txt'), 'x');
  assert.match(run(folder).out, /changed by hand after the last export was put there: extra\.txt \(added\)/);
  fs.rmSync(path.join(folder, 'extra.txt'));
  fixDefect(ws);
  assert.match(run(folder).out, /It held release 1 and is updated\. Exported to the folder/);
  // Something else lives there: refused.
  const taken = outside('taken');
  fs.writeFileSync(path.join(taken, 'report.docx'), 'x');
  assert.match(run(taken).out, /holds something else: 1 file\(s\) \(report\.docx\) and no record of an earlier export/);
  assert.match(run('/nowhere/at/all').out, /cannot be reached from here[^]*add the repository or the folder to the project/);
  assert.match(run(path.join(ws.dir, 'out')).out, /product's own repository/);
  // run never writes into a delivery, and export never into a trial copy.
  assert.match(ws.run('run', 'demo', '--copy', '--to', folder).out, /holds an export, which is a delivery/);
  const trial = path.join(outside('trial'), 't');
  ws.must('run', 'demo', '--copy', '--to', trial);
  assert.match(run(trial).out, /is a copy that "run" made for trying, not a delivery/);
  // Only a product whose phases are all confirmed leaves.
  ws.say('Change the notice rule.');
  ws.must('reopen', 'demo', 'spec', '--kind', 'core', '--reason', 'the notice rule changes', '--by', 'Tester', '--words', 'Change the notice rule.');
  assert.match(ws.must('export', 'demo', '--edition', 'base'), /NOT EXPORTABLE YET/);
  yes(ws);
  assert.match(ws.run('export', 'demo', '--edition', 'base', '--to', folder, '--by', 'Tester', '--words', 'Yes, export it there.').out, /is not confirmed\. Only a product whose phases are all confirmed is exported/);
});

test('an extension that an edition still includes cannot leave the product, and every edition is proven before the build is confirmed', () => {
  const ws = workspace();
  product(ws, { until: 'submitted' });
  ws.write('demo/editions/pro.json', PRO);
  const proof = ws.must('prove', 'demo');
  assert.match(proof, /the core alone, without any extension/);
  assert.match(proof, /the core with extension X-02 and what it needs \(X-01\)/);
  assert.match(proof, /edition "Pro", as recorded/);
  // A test of the core that needs an extension fails the copy without it, and the build cannot pass.
  fs.writeFileSync(path.join(ws.dir, 'tests/core-needs-labels.test.js'), "const test = require('node:test');\ntest('core', () => { require('../app/extensions/labels/index.js'); });\n");
  assert.match(ws.run('prove', 'demo').out, /FAILED: the core alone[^]*REFUSED: The build is not proven/);
  fs.rmSync(path.join(ws.dir, 'tests/core-needs-labels.test.js'));
  ws.must('prove', 'demo');
  for (const a of nextOf(ws, 'demo').waiting) record(ws, 'demo', 'build', a);
  ws.say('Yes, confirmed.');
  ws.must('confirm', 'demo', 'build', '--by', 'Tester', '--words', 'Yes, confirmed.');
  // The extension is taken out of the spec while Pro still includes it.
  ws.say('Drop the label archive.');
  ws.must('reopen', 'demo', 'spec', '--kind', 'extension', '--reason', 'the label archive goes', '--by', 'Tester', '--words', 'Drop the label archive.');
  ws.must('begin', 'demo', 'spec');
  const spec = ws.read('demo/spec.json');
  spec.extensions = spec.extensions.filter((x) => x.id !== 'X-02');
  spec.rules = spec.rules.filter((r) => r.id !== 'R-22');
  ws.write('demo/spec.json', spec);
  ws.must('submit', 'demo', 'spec');
  for (const a of nextOf(ws, 'demo').waiting) record(ws, 'demo', 'spec', a);
  ws.say('Yes, confirmed.');
  assert.match(ws.run('confirm', 'demo', 'spec', '--by', 'Tester', '--words', 'Yes, confirmed.').out, /REFUSED[^]*pro\.json[^]*X-02/);
});
