// One product, several editions. An extension is an optional part of the
// product. An edition is a named list of extensions and setting values: it
// can be for one client, for several, or a package such as "Basic" or "Pro".
// Each edition is one small file. Every extension lives in a folder of its
// own, apart from the shared code, so the product can be copied without it:
// that is how the orchestrator shows that the core works with no extension,
// and with each extension alone. An edition can be copied for a trial run,
// and exported into a repository or a folder of its own. The
// edition "Base" is the core alone and exists in every product. No dependencies beyond Node itself.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { listFiles, sha256, isInside, isRuntimeFile, exists, readJson, writeJson, secretReason, declaredNotSecret } from './lib.mjs';
import { extensionOwners, setProblems } from './spec.mjs';

export const EDITIONS_DIRNAME = 'editions';
// The one edition every product has from the start: the core alone, with the
// standard settings. It has no file, so it cannot be renamed, deleted or
// given extensions, and no other edition may take its name.
export const BASE = 'base';
export const BASE_NAME = 'Base';
export const EXPORT_MARKER = '.workshop-export.json';
export const EXPORT_MARKERS = [EXPORT_MARKER, '.factory-export.json']; // the second is what exports made before version 0.14 hold
// The mark of a copy that "run" made for trying. It is never a delivery.
export const RUN_MARKER = '.workshop-run.json';
export const RUN_MARKERS = [RUN_MARKER, '.factory-run.json'];
const EDITION_KEYS = ['edition', 'name', 'for', 'extensions', 'settings', 'notes'];

const slash = (p) => p.split(path.sep).join('/');
const arr = (v) => (Array.isArray(v) ? v : []);
const text = (v) => (typeof v === 'string' ? v.trim() : '');

export const editionFile = (solutionDir, id) => path.join(solutionDir, EDITIONS_DIRNAME, `${id}.json`);

export function listEditions(solutionDir) {
  let names = [];
  try { names = fs.readdirSync(path.join(solutionDir, EDITIONS_DIRNAME)); } catch { return []; }
  return names.filter((n) => /^[a-z0-9][a-z0-9-]*\.json$/.test(n)).map((n) => n.slice(0, -5)).sort();
}

// An edition's file, checked against the spec.
// Returns { problems, edition: { id, name, for, extensions, settings } }.
export function readEdition(solutionDir, id, spec) {
  const file = editionFile(solutionDir, id);
  const rel = `${EDITIONS_DIRNAME}/${id}.json`;
  if (!exists(file)) return { problems: [`${rel} is missing. An edition is one small file: { "edition": "${id}", "name": "...", "for": ["who uses it"], "extensions": [], "settings": {} }.`], edition: null };
  let data;
  try { data = readJson(file); } catch (e) { return { problems: [`${rel} is not valid JSON: ${e.message}`], edition: null }; }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { problems: [`${rel} must be a JSON object.`], edition: null };
  const problems = [];
  for (const k of Object.keys(data)) if (!EDITION_KEYS.includes(k)) problems.push(`${rel} has an unknown entry "${k}". An edition file holds: ${EDITION_KEYS.join(', ')}.`);
  if (data.edition !== id) problems.push(`${rel} says "edition": "${data.edition}". It must be "${id}", like the file's name.`);
  if (id === BASE || text(data.name).toLowerCase() === BASE) problems.push(`"${BASE_NAME}" is the fixed name of the edition that holds the core alone, in every product. This edition needs another name.`);
  if (!text(data.name)) problems.push(`${rel} has no "name": the edition's name as people write it.`);
  if (data.for !== undefined && (!Array.isArray(data.for) || data.for.some((x) => !text(x)))) problems.push(`${rel}: "for" must be a list of the clients this edition is for, by name (an empty list for a package nobody uses yet).`);
  const extensions = new Map(arr(spec.extensions).map((x) => [x.id, x]));
  const config = new Map(arr(spec.config).map((c) => [c.id, c]));
  if (data.extensions !== undefined && !Array.isArray(data.extensions)) problems.push(`${rel}: "extensions" must be a list of extension ids.`);
  const mine = [...new Set(arr(data.extensions))];
  for (const x of mine) if (!extensions.has(x)) problems.push(`${rel} names extension "${x}", which the spec does not have. Its extensions: ${[...extensions.keys()].join(', ') || 'none'}. A new extension is added to the product first, as a change.`);
  for (const p of setProblems(spec, mine.filter((x) => extensions.has(x)))) problems.push(`${rel}: ${p}`);
  if (data.settings !== undefined && (!data.settings || typeof data.settings !== 'object' || Array.isArray(data.settings))) problems.push(`${rel}: "settings" must be an object of setting id and value.`);
  const settings = data.settings && typeof data.settings === 'object' && !Array.isArray(data.settings) ? data.settings : {};
  for (const [key, value] of Object.entries(settings)) {
    const c = config.get(key);
    if (!c) { problems.push(`${rel} sets "${key}", which is not a setting of the spec. Its settings: ${[...config.keys()].join(', ') || 'none'}. A new setting is added to the product first, as a change.`); continue; }
    if (text(c.extension) && !mine.includes(text(c.extension))) problems.push(`${rel} sets ${key}, a setting of extension ${text(c.extension)}, which this edition does not include.`);
    if (value === null || typeof value === 'object') problems.push(`${rel}: the value of ${key} must be a number, a text or true/false.`);
    else if (c.default !== undefined && c.default !== null && typeof c.default !== 'object' && typeof value !== typeof c.default) problems.push(`${rel}: ${key} (${c.name}) is ${typeof c.default === 'number' ? 'a number' : typeof c.default === 'boolean' ? 'true or false' : 'a text'} in the spec (standard value ${JSON.stringify(c.default)}), and the edition gives ${JSON.stringify(value)}.`);
  }
  return { problems, edition: { id, name: text(data.name), for: arr(data.for).map(text).filter(Boolean), extensions: mine.sort(), settings, notes: text(data.notes) } };
}

// The value of every setting for a setup: the edition's own value, or the
// standard one. Settings of an extension that is off are left out.
export function settingsFor(spec, extensions, own = {}) {
  const out = {};
  for (const c of arr(spec.config)) {
    if (!c || !c.id) continue;
    if (text(c.extension) && !extensions.includes(text(c.extension))) continue;
    out[c.id] = Object.prototype.hasOwnProperty.call(own, c.id) ? own[c.id] : (c.default ?? null);
  }
  return out;
}

// The folders of the build plan that hold each extension: id -> { code, tests }.
export function extensionFolders(plan) {
  const out = new Map();
  for (const x of arr(plan && plan.extensions)) if (x && typeof x.id === 'string') out.set(x.id, { code: text(x.code).replace(/\/+$/, ''), tests: text(x.tests).replace(/\/+$/, '') });
  return out;
}

function gitFiles(projectDir) {
  const r = spawnSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: projectDir, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (r.status !== 0) return null;
  return r.stdout.split('\0').filter(Boolean);
}

// The files of the product, for a copy without the extensions named in
// `missing`. A copy holds what the build plan names and nothing else: the
// files under its code and test folders, and the single files it lists under
// "project_files". Whatever else lies in the project (another product, a
// key, a tool's settings, the workshop's own folder) is never part of it.
// Left out as well: local settings files, logs, databases, what the plan
// lists under "ignore_paths", and the folders of the missing extensions.
// `secrets` names the files that look like a key, a token or a password
// store, with the reason: a copy that would hold one is not made.
export function productFiles(projectDir, rootDir, plan, missing = []) {
  const folders = extensionFolders(plan);
  const out = [];
  for (const x of missing) { const f = folders.get(x); if (f) { if (f.code) out.push(f.code); if (f.tests) out.push(f.tests); } }
  const under = (dirs, rel) => dirs.some((dir) => rel === dir || rel.startsWith(`${dir}/`));
  const clean = (list) => arr(list).filter((p) => typeof p === 'string' && p.trim()).map((p) => slash(path.relative(projectDir, path.resolve(projectDir, p.trim()))));
  const dirs = [...clean(plan && plan.code_paths), ...clean(plan && plan.test_paths)];
  const single = new Set(clean(plan && plan.project_files));
  const ignored = clean(plan && plan.ignore_paths);
  const tracked = gitFiles(projectDir);
  const listed = tracked || dirs.flatMap((dir) => listFiles(path.resolve(projectDir, dir), { topOnly: true }).map((f) => slash(path.relative(projectDir, f))));
  const allowed = declaredNotSecret(projectDir, plan);
  const files = [];
  const secrets = [];
  const declared = [];
  for (const rel of [...new Set([...listed, ...single])].sort()) {
    if (!single.has(rel) && !under(dirs, rel)) continue;
    const abs = path.resolve(projectDir, rel);
    if (isInside(rootDir, abs) || isRuntimeFile(abs) || under(out, rel) || under(ignored, rel) || EXPORT_MARKERS.includes(rel) || RUN_MARKERS.includes(rel)) continue;
    let st;
    try { st = fs.statSync(abs); } catch { continue; }
    if (!st.isFile()) continue;
    const why = secretReason(abs);
    if (why && allowed.has(abs)) declared.push({ rel, why, reason: allowed.get(abs) });
    else if (why) { secrets.push({ rel, why }); continue; }
    files.push(rel);
  }
  return { files, leftOut: out, secrets, declared };
}

export const secretLines = (secrets) => secrets.map((x) => `${x.rel} (${x.why})`);

// Every file under a folder, also those the workshop does not read elsewhere
// (a folder named build or dist is part of a copy if the product holds it).
export function allFiles(dir) {
  const out = [];
  const walk = (p) => {
    for (const d of fs.readdirSync(p, { withFileTypes: true })) {
      if (d.name === '.git') continue;
      const child = path.join(p, d.name);
      if (d.isDirectory()) walk(child); else if (d.isFile()) out.push(child);
    }
  };
  if (exists(dir)) walk(dir);
  return out.sort();
}

// The fingerprint of every file of a folder, without the export marker.
export function fileDigests(dir) {
  return Object.fromEntries(allFiles(dir).map((f) => slash(path.relative(dir, f))).filter((rel) => !EXPORT_MARKERS.includes(rel)).map((rel) => [rel, sha256(fs.readFileSync(path.join(dir, rel)))]));
}

// One fingerprint of a folder's files, without the export marker.
export function treeDigest(dir) {
  return sha256(allFiles(dir).map((f) => slash(path.relative(dir, f))).filter((rel) => !EXPORT_MARKERS.includes(rel)).map((rel) => `${rel}\0${sha256(fs.readFileSync(path.join(dir, rel)))}`).join('\n'));
}

// Copies the product into `dest` without the extensions named in `missing`.
// `generated` gives the files the orchestrator writes for this setup (the
// settings with their values): [{ rel, content }]. With a marker, the copy
// records what it is, with the fingerprint of its content.
// A copy is never made while a file of the product looks like a secret:
// `secrets` then names them and nothing is written.
export function copyWithout({ projectDir, rootDir, plan, missing, dest, generated = [], marker = null }) {
  const { files, leftOut, secrets, declared } = productFiles(projectDir, rootDir, plan, missing);
  if (secrets.length) return { files: 0, list: [], leftOut, secrets, declared };
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(dest, { recursive: true });
  for (const rel of files) {
    const to = path.join(dest, rel);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(path.join(projectDir, rel), to);
    try { fs.chmodSync(to, fs.statSync(path.join(projectDir, rel)).mode); } catch { /* the content is what counts */ }
  }
  for (const g of generated) {
    const to = path.join(dest, g.rel);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.writeFileSync(to, g.content);
  }
  if (marker) writeJson(path.join(dest, EXPORT_MARKER), { ...marker, content: treeDigest(dest), files: fileDigests(dest) });
  const list = [...new Set([...files, ...generated.map((g) => g.rel)])].sort();
  return { files: list.length, list, leftOut, secrets: [], declared };
}

// ---------- export into a repository or a folder of its own ----------
// The destination is a repository or a folder the user added to the project
// and named. Both follow the same rules. It takes an export only when it is
// empty, or when it holds an earlier export of this product in the same
// edition, not newer than this one, with nothing changed there by hand.
// Anything else is refused, and nothing is written. In a repository an
// export is a new commit on top: history is kept, nothing is forced.

const git = (cwd, args, timeout = 120000) => spawnSync('git', args, { cwd, encoding: 'utf8', timeout, maxBuffer: 64 * 1024 * 1024 });
const out = (r) => String((r && r.stdout) || '').trim();
const why = (r) => String((r && (r.stderr || r.stdout)) || (r && r.error && r.error.message) || '').trim().split('\n').filter((l) => !/^(To |hint:|remote:\s*$)/.test(l))[0] || 'no reason given';
const HOW_TO_ADD = 'Tell the user how to add it: in a Claude project, add the repository or the folder to the project (project settings, repositories or folders) and ask again; on their own computer, give the path of a folder that exists, or of a new one inside a folder that exists.';

// Where the export goes: a folder (the top of a git repository, or a plain
// folder), or a clone the orchestrator makes of a repository's address.
function openTarget(target, projectDir) {
  const looksLikeAddress = /^(https?:\/\/|git@|ssh:\/\/|file:\/\/)/.test(target) || /\.git$/.test(target);
  const local = path.resolve(projectDir, target);
  if (!looksLikeAddress || exists(local)) {
    if (exists(local) && !fs.statSync(local).isDirectory()) return { problem: `"${target}" is a file, not a folder. Nothing was written.` };
    if (isInside(local, projectDir) || isInside(projectDir, local)) return { problem: `"${target}" is the product's own repository, or inside it, or holds it. An export goes to a repository or a folder of its own. Nothing was written.` };
    if (!exists(local)) {
      if (!exists(path.dirname(local))) return { problem: `"${target}" cannot be reached from here: neither it nor the folder it would be in exists. Nothing was written. ${HOW_TO_ADD}` };
      return { dir: local, repository: false, fresh: true };
    }
    const top = git(local, ['rev-parse', '--show-toplevel']);
    const repository = top.status === 0 && fs.realpathSync(out(top)) === fs.realpathSync(local);
    return { dir: local, repository };
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-export-'));
  const r = git(projectDir, ['clone', '-q', target, dir], 180000);
  if (r.status !== 0) return { problem: `The repository ${target} cannot be reached from here (${why(r).slice(0, 200)}). Nothing was written. ${HOW_TO_ADD}` };
  return { dir, repository: true, cloned: true };
}

// What stands in the way of exporting to `target`, or what it holds. Writes nothing.
export function targetProblem({ target, projectDir, product, edition, release }) {
  const opened = openTarget(target, projectDir);
  if (opened.problem) return { problem: opened.problem };
  const { dir, repository } = opened;
  const place = `The ${repository ? 'repository' : 'folder'} at "${target}"`;
  if (opened.fresh) return { dir, repository, present: [], update: false, fresh: true };
  if (repository) {
    const dirty = out(git(dir, ['status', '--porcelain']));
    if (dirty) return { problem: `${place} holds work that is not committed (${dirty.split('\n').slice(0, 5).map((l) => l.trim()).join('; ')}). Nothing was written. Someone is working there: tell the user.` };
  }
  const hasCommits = repository && git(dir, ['rev-parse', '--verify', '-q', 'HEAD']).status === 0;
  const present = allFiles(dir).map((f) => slash(path.relative(dir, f)));
  if (!present.length) return hasCommits ? { problem: `${place} has a history but no files and no record of an earlier export. Nothing was written. Tell the user.` } : { dir, repository, present, update: false };
  if (RUN_MARKERS.some((m) => exists(path.join(dir, m)))) return { problem: `${place} is a copy that "run" made for trying, not a delivery. Nothing was written. A copy for trying and an export are kept apart: name another folder.` };
  let before = null;
  try { before = readJson(path.join(dir, EXPORT_MARKERS.find((m) => exists(path.join(dir, m))) || EXPORT_MARKER)); } catch { before = null; }
  if (!before) return { problem: `${place} holds something else: ${present.length} file(s) (${present.slice(0, 5).join(', ')}${present.length > 5 ? ', …' : ''}) and no record of an earlier export from the workshop. Nothing was written. An export goes to an empty place, or to one that holds an earlier export of the same product in the same edition.` };
  if (before.product !== product || before.edition !== edition) return { problem: `${place} holds an export of product "${before.product}", edition "${before.edition}", not of "${product}", edition "${edition}". Nothing was written. Each edition has a place of its own.` };
  if (before.content && treeDigest(dir) !== before.content) {
    const now = fileDigests(dir);
    const was = before.files && typeof before.files === 'object' ? before.files : null;
    const listed = was ? [...Object.keys(now).filter((rel) => !(rel in was)).map((rel) => `${rel} (added)`), ...Object.keys(was).filter((rel) => !(rel in now)).map((rel) => `${rel} (removed)`), ...Object.keys(now).filter((rel) => rel in was && was[rel] !== now[rel]).map((rel) => `${rel} (changed)`)] : [];
    return { problem: `Files in ${place.replace(/^The/, 'the')} were changed by hand after the last export was put there${listed.length ? `: ${listed.slice(0, 20).join(', ')}${listed.length > 20 ? ` and ${listed.length - 20} more` : ''}` : ''}. Nothing was written, so that nobody's work is lost. Tell the user: what was changed there is brought into the product first, as a change, or put back.` };
  }
  if (Number.isInteger(before.release) && Number.isInteger(release) && before.release > release) return { problem: `${place} holds release ${before.release} of this edition, which is newer than release ${release} of this project. Nothing was written. Tell the user: this copy of the project is behind, or the wrong project is open.` };
  return { dir, repository, present, update: true, holds: before };
}

export function deliver({ target, projectDir, source, product, edition, release, title }) {
  const checked = targetProblem({ target, projectDir, product, edition, release });
  if (checked.problem) return { ok: false, line: checked.problem };
  const { dir, present, repository } = checked;
  const kind = repository ? 'repository' : 'folder';
  const refuse = (line) => ({ ok: false, kind, line });
  // The same edition with the same content: already up to date, nothing is touched.
  const incoming = readJson(path.join(source, EXPORT_MARKER));
  if (checked.update && checked.holds.content === incoming.content) return { ok: true, same: true, kind, dir, line: `That ${kind} already holds exactly this (release ${checked.holds.release ?? '?'}, exported ${String(checked.holds.exported_at || '').slice(0, 10)}). It is up to date, and nothing was changed.` };
  const was = checked.update ? `It held release ${checked.holds.release ?? '?'} and is updated. ` : 'It was empty: this is its first export. ';
  for (const rel of present) fs.rmSync(path.join(dir, rel), { force: true });
  for (const file of allFiles(source)) {
    const to = path.join(dir, path.relative(source, file));
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(file, to);
    try { fs.chmodSync(to, fs.statSync(file).mode); } catch { /* the content is what counts */ }
  }
  // Folders that are empty now go, so that the place holds exactly the export.
  const prune = (p) => { for (const d of fs.readdirSync(p, { withFileTypes: true })) if (d.isDirectory() && d.name !== '.git') { prune(path.join(p, d.name)); try { fs.rmdirSync(path.join(p, d.name)); } catch { /* not empty */ } } };
  prune(dir);
  if (!repository) return { ok: true, kind, dir, line: `${was}Exported to the folder ${dir} (${allFiles(dir).length} files).` };
  let r = git(dir, ['add', '-A', '-f', '.']);
  if (r.status !== 0) return refuse(`git could not take the files in that repository (${why(r).slice(0, 200)}).`);
  r = git(dir, ['-c', 'user.name=atelier', '-c', 'user.email=atelier@localhost', 'commit', '-q', '-m', title]);
  if (r.status !== 0) return refuse(`git refused the commit in that repository (${why(r).slice(0, 200)}).`);
  const sha = out(git(dir, ['rev-parse', '--short', 'HEAD']));
  const remotes = out(git(dir, ['remote'])).split('\n').filter(Boolean);
  if (!remotes.length) return { ok: true, kind, dir, sha, pushed: false, line: `${was}Exported as commit ${sha} in ${target}. That repository has no remote, so nothing was pushed.` };
  const remote = remotes.includes('origin') ? 'origin' : remotes[0];
  const branch = out(git(dir, ['symbolic-ref', '--short', '-q', 'HEAD'])) || 'main';
  const p = git(dir, ['push', '-q', remote, `HEAD:refs/heads/${branch}`], 180000);
  if (p.status !== 0) return { ok: true, kind, dir, sha, pushed: false, line: `${was}Exported as commit ${sha} in ${target}, but NOT PUSHED to ${remote}, branch ${branch}: ${why(p).slice(0, 240)}. The commit is in that copy only. Nothing was forced. Tell the user.` };
  return { ok: true, kind, dir, sha, pushed: true, line: `${was}Exported as commit ${sha} and pushed to ${remote}, branch ${branch}, of that repository.` };
}

export { extensionOwners, setProblems };
