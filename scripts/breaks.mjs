// Does each test fail when the rule it names is broken? A test can run, pass
// and check nothing. So the orchestrator breaks each rule on purpose, in a
// copy of the product, and runs the tests: a test named with that rule must
// then fail. Nobody judges this.
//
// How a rule is broken without stopping the product from running is known to
// whoever wrote its code: the Software Engineer writes it down, in the file
// breaks.json at the top of a test folder, for every id a test must prove.
// The QA Engineer never sees a way to make its own tests look good there,
// because the file is handed in before its tests are written, and the
// Software Engineer gains nothing by a break that breaks nothing: the tests
// then pass, and the sprint is refused.
//
//   { "breaks": [
//     { "id": "R-03", "file": "app/rules.js", "find": "if (days > left)", "replace": "if (false)",
//       "effect": "A request for more days than are left is accepted." },
//     { "id": "RK-02", "cannot": "The backup is made by the host, so no line of the code holds it." } ] }
//
// An id that code cannot break safely says why. It is left to the Senior
// Software Engineer, by name, and the user is told.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { sha256, isInside, AUDIT_TESTS_DIRNAME } from './lib.mjs';
import { testResults, namesId } from './checks.mjs';

export const BREAKS_FILE = 'breaks.json';
// A break changes one decision, not a file.
const FIND_MAX = 600;
const MIN_WHY = 20;
const list = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim()) : []);
const text = (v) => (typeof v === 'string' ? v : '');
export const BREAKS_HELP = `${BREAKS_FILE}, at the top of a test folder of the build plan (an extension's in its own tests folder) and never in ${AUDIT_TESTS_DIRNAME}/, reads { "breaks": [{ "id": "R-03", "file": "<the code file that enforces it>", "find": "<the exact piece of code that does>", "replace": "<the same piece with the rule taken out, so that the product still runs>", "effect": "<what the product then lets happen>" }] }. An id that no change to the code can break safely says so instead: { "id": "RK-02", "cannot": "<why>" }.`;

// Every entry the test folders hold: [{ ...entry, from }], and what is wrong with the files.
export function readBreaks(cwd, plan) {
  const folders = [...list(plan.test_paths), ...(Array.isArray(plan.extensions) ? plan.extensions : []).map((x) => text(x && x.tests).trim()).filter(Boolean)].filter((dir) => !dir.split(/[\\/]/).includes(AUDIT_TESTS_DIRNAME));
  const entries = [];
  const problems = [];
  let files = 0;
  for (const dir of new Set(folders)) {
    const rel = path.join(dir, BREAKS_FILE).split(path.sep).join('/');
    let body;
    try { body = fs.readFileSync(path.resolve(cwd, rel), 'utf8'); } catch { continue; }
    files++;
    let data;
    try { data = JSON.parse(body); } catch (e) { problems.push(`${rel} is not valid JSON (${e.message}).`); continue; }
    if (!data || !Array.isArray(data.breaks)) { problems.push(`${rel} holds no "breaks" list.`); continue; }
    for (const x of data.breaks) if (x && typeof x === 'object' && !Array.isArray(x)) entries.push({ ...x, id: text(x.id).trim(), from: rel });
  }
  return { entries, problems, files };
}

// What is wrong with the entries of these ids, and the ids as they stand:
// { problems, breaks: [entry], left: [{ id, why }] }.
export function checkBreaks(cwd, plan, ids) {
  const { entries, problems } = readBreaks(cwd, plan);
  const out = { problems: [...problems], breaks: [], left: [] };
  const lacking = [];
  const code = list(plan.code_paths).map((p) => path.resolve(cwd, p));
  const generated = ['tokens_path', 'messages_path', 'settings_path'].map((k) => text(plan[k]).trim()).filter(Boolean).map((p) => path.resolve(cwd, p));
  for (const id of ids) {
    const mine = entries.filter((x) => x.id === id);
    if (!mine.length) { lacking.push(id); continue; }
    if (mine.length > 1) { out.problems.push(`${id} is listed ${mine.length} times (${[...new Set(mine.map((x) => x.from))].join(', ')}). Each id has one entry.`); continue; }
    const x = mine[0];
    const say = (what) => out.problems.push(`${id}, in ${x.from}: ${what}`);
    if (x.cannot !== undefined) {
      if (text(x.cannot).trim().length < MIN_WHY) say('"cannot" says in a full sentence why no change to the code can break it safely. The Senior Software Engineer and the user read it.');
      else out.left.push({ id, why: text(x.cannot).trim() });
      continue;
    }
    const file = path.resolve(cwd, text(x.file).trim() || '.');
    if (!text(x.file).trim() || !code.some((dir) => isInside(dir, file)) || generated.includes(file)) { say(`"file" ("${text(x.file)}") names the code file that enforces it, inside a code folder, and none the orchestrator writes.`); continue; }
    let content;
    try { content = fs.readFileSync(file, 'utf8'); } catch { say(`"${x.file}" is not there.`); continue; }
    if (!namesId(id, content)) { say(`"${x.file}" does not name ${id}, so it is not the place that enforces it.`); continue; }
    const [find, replace] = [text(x.find), typeof x.replace === 'string' ? x.replace : null];
    if (!find.trim() || replace === null || find === replace) { say('it needs "find", the exact piece of code that enforces the rule, and "replace", another piece in its place.'); continue; }
    if (find.length > FIND_MAX || replace.length > FIND_MAX) { say(`a break changes one decision, not a file: "find" and "replace" hold at most ${FIND_MAX} characters each.`); continue; }
    const times = content.split(find).length - 1;
    if (times !== 1) { say(`"find" stands ${times ? `${times} times` : 'nowhere'} in ${x.file}. It is copied exactly, and long enough to stand there once.`); continue; }
    if (text(x.effect).trim().length < MIN_WHY) { say('"effect" says in a full sentence what the product lets happen once the rule is broken.'); continue; }
    out.breaks.push({ ...x, file: path.relative(cwd, file).split(path.sep).join('/'), find, replace });
  }
  if (lacking.length) out.problems.push(`No entry says how to break ${lacking.join(', ')}.`);
  return out;
}

// A break that held stands as long as nothing it rests on changed: the entry,
// the code file it changes, the tests named with the id and the test command.
export function breakKey(cwd, plan, entry, checkerTests) {
  let code = '';
  try { code = fs.readFileSync(path.resolve(cwd, entry.file), 'utf8'); } catch { /* another key */ }
  return sha256(JSON.stringify([entry.id, entry.file, entry.find, entry.replace, sha256(code), String(plan.test_command), checkerTests.filter((t) => namesId(entry.id, t)).map((t) => sha256(t)).sort()]));
}

// ---------- the copy, put back after every run ----------
// A run leaves things behind: a database, a report, compiled files. Before
// the next rule is broken the copy is as it was. Installed packages are not
// looked at: they are large, and no test writes there.
const INSTALLED = new Set(['node_modules', '.git', '.venv', 'venv']);
function walk(dir, base = dir, out = new Map()) {
  for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
    if (INSTALLED.has(d.name)) continue;
    const p = path.join(dir, d.name);
    if (d.isDirectory()) walk(p, base, out);
    else if (d.isFile()) { const st = fs.statSync(p); out.set(path.relative(base, p), { size: st.size, mtime: st.mtimeMs, st }); }
  }
  return out;
}
export function snapshot(dir) {
  const kept = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-kept-'));
  const files = walk(dir);
  for (const rel of files.keys()) { const to = path.join(kept, rel); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(path.join(dir, rel), to); }
  return {
    putBack() {
      const now = walk(dir);
      for (const rel of now.keys()) if (!files.has(rel)) fs.rmSync(path.join(dir, rel), { force: true });
      for (const [rel, was] of files) {
        const is = now.get(rel);
        if (is && is.size === was.size && is.mtime === was.mtime) continue;
        const to = path.join(dir, rel);
        fs.mkdirSync(path.dirname(to), { recursive: true });
        fs.copyFileSync(path.join(kept, rel), to);
        fs.utimesSync(to, was.st.atime, was.st.mtime);
        // Kept as the file system rounds it, so that it is not put back each time.
        was.mtime = fs.statSync(to).mtimeMs;
      }
    },
    drop() { fs.rmSync(kept, { recursive: true, force: true }); },
  };
}

// ---------- breaking ----------
// What a run with one rule broken shows. `before` are the tests as they
// passed, `after` as they ran with the rule broken.
export function verdictOf(id, before, after) {
  const passed = before.filter((t) => t.ok && !t.skipped);
  const mine = passed.filter((t) => namesId(id, t.name));
  const others = passed.filter((t) => !namesId(id, t.name));
  const now = (t) => after.filter((a) => a.name === t.name);
  const fell = mine.filter((t) => now(t).some((a) => !a.ok && !a.skipped)).map((t) => t.name);
  const gone = mine.filter((t) => !now(t).length);
  const standing = others.filter((t) => now(t).some((a) => a.ok && !a.skipped));
  if (fell.length && others.length && !standing.length) return { ok: false, why: 'the break stops the whole product: no test passes any more, so it does not show that the test checks this rule. The Software Engineer gives a break that takes out this rule alone.' };
  if (fell.length) return { ok: true, fell, others_fell: others.length - standing.length, others: others.length };
  if (gone.length) return { ok: false, why: 'the break stops its test from running at all, so nothing says whether the test checks the rule. The Software Engineer gives a break after which the product still runs.' };
  return { ok: false, passes: true, why: `with the rule broken, ${mine.map((t) => `"${t.name}"`).join(', ') || 'its test'} still passes` };
}

// Breaks each rule in turn in the copy at `cwd` and runs the tests. `run`
// runs the plan's test command there, `setup` its setup command first.
// Stops starting new ones when `until` has passed, after at least one.
// Returns { results: [{ id, ok, why, ... }], left: how many were not reached, problem }.
export function breakEach({ cwd, plan, breaks, before, kept, run, setup, until }) {
  const results = [];
  let rebuild = false; // a product that is compiled shows a break only after its setup ran again
  const report = plan.test_report && text(plan.test_report.path).trim() ? path.resolve(cwd, plan.test_report.path.trim()) : null;
  const go = (first) => {
    if (report) fs.rmSync(report, { force: true });
    if (first) { const s = setup(); if (!s.ok) return { problem: 'the product cannot be set up any more with the rule broken, so the break is no safe one. The Software Engineer gives a break after which the product still runs.' }; }
    const r = run();
    if (r.timed_out) return { problem: 'with the rule broken the tests did not come to an end. The Software Engineer gives a break after which the product still runs.' };
    const read = testResults(plan, cwd, r.output);
    return read.problem ? { problem: 'the break stops the tests from running at all. The Software Engineer gives a break after which the product still runs.' } : { tests: read.tests };
  };
  for (const x of breaks) {
    if (results.length && Date.now() > until) break;
    const started = Date.now();
    const attempt = (first) => {
      kept.putBack();
      const file = path.join(cwd, x.file);
      const content = fs.readFileSync(file, 'utf8');
      if (content.split(x.find).length !== 2) return { ok: false, why: `"find" does not stand once in ${x.file} of a clean copy.` };
      fs.writeFileSync(file, content.split(x.find).join(x.replace));
      const r = go(first);
      return r.problem ? { ok: false, why: r.problem } : verdictOf(x.id, before, r.tests);
    };
    let v = attempt(rebuild);
    if (!v.ok && v.passes && !rebuild && text(plan.setup_command).trim()) { const again = attempt(true); if (!again.passes) { v = again; rebuild = true; } }
    results.push({ id: x.id, file: x.file, effect: x.effect, ...v, seconds: Math.round((Date.now() - started) / 1000) });
  }
  kept.putBack();
  // With everything put back the tests pass again. If not, something a run
  // left behind makes them fail, and no failure above says anything.
  let problem = null;
  if (results.some((r) => r.ok)) {
    const r = go(rebuild);
    const ids = results.filter((x) => x.ok).map((x) => x.id);
    const bad = r.tests ? r.tests.find((t) => !t.ok && !t.skipped && ids.some((id) => namesId(id, t.name))) : null;
    if (r.problem || bad) problem = `With every rule put back, ${bad ? `"${bad.name}" still fails` : 'the tests do not run'} in the same copy, so a test fails for what an earlier run left behind (data on a server, a file outside the product, a port still in use), and nothing shows that it checks its rule. The QA Engineer makes its tests clean up after themselves.`;
  }
  return { results, left: breaks.length - results.length, problem };
}
