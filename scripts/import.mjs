// Importing a product that was not built by the workshop: what the orchestrator
// itself checks. The product's files are listed with their fingerprints
// before the first step, and compared before and after every step, so that
// import changes nothing of the product. The survey's claims are checked by
// running the product's own commands. Every fact read from the code names
// the file and the line it was read from. No dependencies beyond Node itself.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { listFiles, sha256, isInside, isRuntimeFile, exists, AUDIT_TESTS_DIRNAME, TOOL_DIRS, OLDER_ROOTS } from './lib.mjs';

const slash = (p) => p.split(path.sep).join('/');
const text = (v) => (typeof v === 'string' ? v.trim() : '');
const arr = (v) => (Array.isArray(v) ? v : []);

// Every file of the product: the project's files outside the workshop
// workspace, without what tools and runs leave behind.
// A folder named vendor, dist, build or coverage is left out at the top of
// the project, where tools put their output. Deeper down the name is also an
// ordinary word (a module for insurance coverage, a build of a product): it
// is part of the product there, unless the project's git repository does not
// hold it, which is how a tool's output inside a package is told apart.
const OUTPUT_NAMES = new Set(['vendor', 'dist', 'build', 'coverage']);
export function productFiles(projectDir, rootDir) {
  const out = new Map();
  const r = spawnSync('git', ['ls-files', '-z', '--cached'], { cwd: projectDir, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  const tracked = r.status === 0 ? new Set(r.stdout.split('\0').filter(Boolean)) : null;
  // Records that one of the first versions of Atelier left in the project are no part of the product.
  const older = OLDER_ROOTS.filter((n) => exists(path.join(projectDir, n.dir, n.marker))).map((n) => path.join(projectDir, n.dir));
  for (const file of listFiles(projectDir, { topOnly: true })) {
    if (isInside(rootDir, file) || isRuntimeFile(file) || older.some((dir) => isInside(dir, file))) continue;
    const rel = slash(path.relative(projectDir, file));
    if (tracked && !tracked.has(rel) && rel.split('/').slice(1, -1).some((seg) => OUTPUT_NAMES.has(seg))) continue;
    out.set(rel, file);
  }
  return out;
}

export function fingerprints(projectDir, rootDir) {
  const out = {};
  for (const [rel, file] of productFiles(projectDir, rootDir)) out[rel] = sha256(fs.readFileSync(file));
  return out;
}

// What differs from the baseline. Files inside `free` folders may be added
// (the safety net); files inside `ignore` folders that did not exist at the
// baseline are leftovers of a run.
export function productDrift(projectDir, rootDir, baseline, { free = [], ignore = [] } = {}) {
  const now = fingerprints(projectDir, rootDir);
  const within = (list, rel) => list.some((dir) => rel === dir || rel.startsWith(`${dir.replace(/\/+$/, '')}/`));
  const changed = [];
  const removed = [];
  const added = [];
  for (const [rel, digest] of Object.entries(baseline.files || {})) {
    if (!(rel in now)) removed.push(rel);
    else if (now[rel] !== digest) changed.push(rel);
  }
  for (const rel of Object.keys(now)) if (!(rel in (baseline.files || {})) && !within(free, rel) && !within(ignore, rel)) added.push(rel);
  return { changed, removed, added, clean: !changed.length && !removed.length && !added.length };
}

export function driftLines(drift, commit) {
  const names = (label, list) => (list.length ? ` ${label}: ${list.slice(0, 12).join(', ')}${list.length > 12 ? ` and ${list.length - 12} more` : ''}.` : '');
  const back = commit ? ` Put them back as they were (for a changed or removed file: git checkout ${commit.slice(0, 12)} -- <file>; a file that was added is deleted)` : ' Put them back as they were';
  return `${names('Changed', drift.changed)}${names('Removed', drift.removed)}${names('Added', drift.added)}${back}, then run the command again.`;
}

// Runs one of the product's own commands, as the product's README would.
// With `keep`, what the command printed is returned whole (never saved with the record).
export function runCommand(command, cwd, timeoutSeconds, { keep = false } = {}) {
  const started = Date.now();
  const r = spawnSync(command, { cwd, shell: true, encoding: 'utf8', timeout: timeoutSeconds * 1000, maxBuffer: 32 * 1024 * 1024, env: { ...process.env, CI: '1' } });
  const output = `${r.stdout || ''}${r.stderr || ''}`.trim().split('\n');
  const timedOut = Boolean(r.error && r.error.code === 'ETIMEDOUT');
  return { command, ok: r.status === 0 && !r.error, exit: r.status, timed_out: timedOut, seconds: Math.round((Date.now() - started) / 1000), tail: output.slice(-25).join('\n').slice(-3000), error: r.error && !timedOut ? String(r.error.message) : undefined, at: new Date().toISOString(), ...(keep ? { output: String(r.stdout || '') } : {}) };
}

export const runTimeout = () => {
  const n = parseInt(process.env.ATELIER_RUN_TIMEOUT || '', 10);
  return Number.isFinite(n) && n > 0 ? n : 900;
};

// The values of the product's local settings files (.env and the like). A
// secret is named in the survey, never copied: no file an import writes may
// hold one of these values.
export function secretValues(projectDir, rootDir) {
  const values = new Set();
  for (const file of listFiles(projectDir)) {
    if (isInside(rootDir, file) || !/^\.env(\..+)?$/i.test(path.basename(file)) || /\.(example|sample|dist|template)$/i.test(file)) continue;
    let content = '';
    try { content = fs.readFileSync(file, 'utf8'); } catch { continue; }
    for (const line of content.split(/\r?\n/)) {
      const m = line.match(/^\s*(?:export\s+)?[A-Za-z_][A-Za-z0-9_.-]*\s*=\s*(.*)$/);
      if (!m) continue;
      const value = m[1].trim().replace(/^(['"])(.*)\1$/, '$2');
      if (value.length >= 12 && !/^(true|false|localhost|development|production)$/i.test(value) && /[A-Za-z]/.test(value) && /\d/.test(value)) values.add(value);
    }
  }
  return [...values];
}

export function filesHolding(files, values) {
  const out = [];
  if (!values.length) return out;
  for (const file of files) {
    let content = '';
    try { content = fs.readFileSync(file, 'utf8'); } catch { continue; }
    if (values.some((v) => content.includes(v))) out.push(file);
  }
  return out;
}

// The survey, import/survey.json: what the product is and whether it can be imported.
export function surveyProblems(survey, projectDir, rootDir, baseline) {
  const problems = [];
  if (!survey) return ['import/survey.json is missing or is not a JSON object.'];
  const inProject = (p) => { const abs = path.resolve(projectDir, p); return abs !== projectDir && isInside(projectDir, abs) && !isInside(rootDir, abs); };
  for (const key of ['product', 'summary', 'stack', 'data']) if (!text(survey[key])) problems.push(`"${key}" is empty: ${{ product: 'the product\'s name', summary: 'what the product does, in two or three plain sentences', stack: 'the language, framework and database it is built with', data: 'where its data lives and whether people work with it today' }[key]}.`);
  const paths = (key, needed) => {
    const list = survey[key];
    if (!Array.isArray(list) || (needed && !list.length)) { problems.push(`"${key}" must be a list of folders or files of the product${needed ? ', with at least one entry' : ''}.`); return; }
    for (const p of list) {
      if (typeof p !== 'string' || !p.trim() || !inProject(p)) problems.push(`"${key}" entry "${p}" must be inside the project, outside the workshop workspace, and not the project root.`);
      else if (!exists(path.resolve(projectDir, p))) problems.push(`"${key}" entry "${p}" does not exist.`);
      else if (path.relative(projectDir, path.resolve(projectDir, p)).split(path.sep).some((seg) => TOOL_DIRS.has(seg))) problems.push(`"${key}" entry "${p}" lies in a folder that belongs to a tool, which holds what the tool put there, never the product's own code.`);
    }
  };
  paths('code_paths', true);
  paths('test_paths', false);
  const net = text(survey.net_path).replace(/\/+$/, '');
  if (!net) problems.push(`"net_path" must name the one new folder the safety-net tests will go in, ending in "${AUDIT_TESTS_DIRNAME}", for example "tests/${AUDIT_TESTS_DIRNAME}". It is the only place of the product an import adds to.`);
  else if (!inProject(net) || net.split('/').includes('..') || path.basename(net) !== AUDIT_TESTS_DIRNAME) problems.push(`"net_path" ("${net}") must be a folder inside the project whose name is "${AUDIT_TESTS_DIRNAME}".`);
  else if (Object.keys((baseline && baseline.files) || {}).some((rel) => rel.startsWith(`${net}/`))) problems.push(`"net_path" ("${net}") already held files before the import started. The safety net goes in a folder of its own, so that it can be told apart and taken away.`);
  for (const key of ['can_start', 'can_run_tests']) if (typeof survey[key] !== 'boolean') problems.push(`"${key}" must be true or false: ${key === 'can_start' ? 'can the product be started here' : 'can tests be run here'}.`);
  if ((survey.can_start === false || survey.can_run_tests === false) && !text(survey.cannot_reason)) problems.push('"cannot_reason" must say plainly why the product cannot be started or its tests cannot be run here.');
  if (!text(survey.setup_command)) problems.push('"setup_command" must say how a clean copy of the code is made ready to run.');
  if (survey.can_start && !text(survey.start_command)) problems.push('"start_command" must say how the product is started.');
  if (survey.tests_pass !== null && typeof survey.tests_pass !== 'boolean') problems.push('"tests_pass" must be true, false, or null when the product has no tests of its own.');
  if (typeof survey.tests_pass === 'boolean' && !text(survey.test_command)) problems.push('"test_command" must say how the product\'s own tests are run, since "tests_pass" says there are some.');
  if (survey.ignore_paths !== undefined) {
    if (!Array.isArray(survey.ignore_paths) || survey.ignore_paths.some((p) => typeof p !== 'string' || !p.trim())) problems.push('"ignore_paths" must be a list of the folders or files that starting the product or running its tests leaves behind.');
    else for (const p of survey.ignore_paths) {
      const dir = p.replace(/\/+$/, '');
      if (!inProject(dir)) problems.push(`"ignore_paths" entry "${p}" must be inside the project.`);
      else if (Object.keys((baseline && baseline.files) || {}).some((rel) => rel === dir || rel.startsWith(`${dir}/`))) problems.push(`"ignore_paths" entry "${p}" held files before the import started. Only what a run leaves behind may be listed: a file of the product is never ignored.`);
    }
  }
  if (!Array.isArray(survey.processes) || !survey.processes.length) problems.push('"processes" must list the processes the product carries out, each in a few plain words.');
  if (!Array.isArray(survey.screens)) problems.push('"screens" must list the screens or pages the product has (an empty list for a product without any).');
  for (const s of arr(survey.secrets)) {
    if (!s || typeof s !== 'object' || !text(s.name) || !text(s.where)) problems.push('Every entry of "secrets" names a secret and where it is kept: { "name": "...", "where": "..." }.');
    else if (Object.keys(s).some((k) => !['name', 'where', 'used_for'].includes(k))) problems.push(`Secret "${s.name}" carries more than its name and where it is kept. A secret is named, never copied.`);
  }
  if (!Array.isArray(survey.secrets)) problems.push('"secrets" must list the secrets the product needs by name (an empty list when it needs none). A secret is named, never copied.');
  if (!['import', 'blocked'].includes(survey.verdict)) problems.push('"verdict" must be "import" or "blocked".');
  if (survey.verdict === 'blocked' && !arr(survey.blockers).some((b) => text(b))) problems.push('A "blocked" verdict lists what blocks the import in "blockers", in plain words.');
  if (survey.verdict === 'import' && survey.can_run_tests === false) problems.push('The verdict is "import" while tests cannot be run here. The safety net is made of tests that must run: without it a product can be read, not imported. The verdict is "blocked", with the reason.');
  const est = survey.estimate;
  if (!est || typeof est !== 'object' || !(Number(est.agent_runs) > 0) || !text(est.note)) problems.push('"estimate" must give the cost of the import: { "agent_runs": <number>, "note": "what makes it more or less" }.');
  return problems;
}

// The process as found: every numbered item of the spec says where it comes
// from. "code": the file and line it was read from. "user": the note that
// holds the user's words.
export function asFoundProblems(spec, projectDir, rootDir, solutionDir) {
  const problems = [];
  const lineCounts = new Map();
  const linesOf = (abs) => {
    if (!lineCounts.has(abs)) { try { lineCounts.set(abs, fs.readFileSync(abs, 'utf8').split('\n').length); } catch { lineCounts.set(abs, 0); } }
    return lineCounts.get(abs);
  };
  const check = (item, where) => {
    if (!item || typeof item !== 'object' || !text(item.id)) return;
    if (item.origin === 'code') {
      const ev = arr(item.evidence);
      if (!ev.length) { problems.push(`${item.id} is marked "from the code" but names no evidence: [{ "file": "...", "line": <n> }].`); return; }
      for (const e of ev) {
        const file = e && text(e.file);
        const abs = file ? path.resolve(projectDir, file) : '';
        if (!file || !isInside(projectDir, abs) || isInside(rootDir, abs) || !exists(abs) || !fs.statSync(abs).isFile()) problems.push(`${item.id}: evidence file "${file || ''}" is not a file of the product.`);
        else if (!Number.isInteger(e.line) || e.line < 1 || e.line > linesOf(abs)) problems.push(`${item.id}: evidence line ${e.line} is not a line of ${file} (it has ${linesOf(abs)}).`);
      }
    } else if (!((where || '').startsWith('transition') ? item.origin : item.from) || typeof ((where || '').startsWith('transition') ? item.origin : item.from) !== 'object') {
      problems.push(`${item.id}${where ? ` (${where})` : ''} does not say where it comes from: "origin": "code" with evidence, or "from": { "note": "notes/<file>.md", "words": "<the user's words, as that note quotes them>" } for what the user said.`);
    }
  };
  for (const section of ['actors', 'entities', 'events', 'workflows', 'rules', 'records', 'exceptions', 'config', 'outcomes', 'extensions']) for (const item of arr(spec[section])) check(item, section);
  for (const w of arr(spec.workflows)) for (const s of arr(w && w.steps)) check(s, `step of ${w.id}`);
  for (const e of arr(spec.entities)) for (const t of arr(e && e.transitions)) check(t, `transition of ${e.id}`);
  // Behaviour that looks odd is put to the user as "intended or bug?", with
  // where it was seen. It is listed, never fixed here.
  for (const q of arr(spec.open_questions)) {
    if (q && q.kind === 'intended-or-bug' && !arr(q.evidence).length) problems.push(`${q.id} asks "intended or bug?" but does not say where the behaviour was seen (evidence: file and line).`);
  }
  return problems;
}
