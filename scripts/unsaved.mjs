// The files of a project that git holds no copy of, as a takeover finds them.
//
// Git keeps every version of the files it tracks, so those need no guard.
// What git does not track has no second copy: the data the product stores
// when people use it (a local database), a settings file, anything a tool or
// a person left in the project. When a takeover starts, those files are
// listed, with their size and time. Nothing is copied. The list is what the
// hooks check a change against while the user chose to have such files left
// as they are, and what shows them, when they are back, which of those files
// were changed or deleted while they were away.
//
// The list lives in the user's home folder, beside the key that signs their
// messages: outside the project, where no agent writes.
import fs from 'node:fs';
import path from 'node:path';
import { keyDir, sha256, readJson, writeJson, TOOL_DIRS, TURN_FILE, MESSAGES_FILE, LOCK_FILE, TAKEOVER_FILE, AWAY_PAGE } from './lib.mjs';
import { openRepo, switchedOff } from './git.mjs';

// Folders that a tool fills and fills again: never anybody's data. A local
// database that a tool keeps for the product (.wrangler) is data, and is listed.
const REMADE = new Set([...TOOL_DIRS].filter((d) => d !== '.wrangler').concat(['dist', 'coverage']));

const listFile = (rootDir, n) => path.join(keyDir(), 'takeovers', sha256(path.resolve(path.dirname(rootDir))).slice(0, 16), `takeover-${n}.json`);

// The orchestrator's own untracked records change with every message and
// every run: they are its working files.
function ownRecord(rootDir, project, rel) {
  const inRoot = path.relative(rootDir, path.join(project, ...rel.split('/'))).split(path.sep);
  if (inRoot[0] === '..') return false;
  if (inRoot.length === 1) return [TURN_FILE, MESSAGES_FILE, LOCK_FILE, TAKEOVER_FILE, AWAY_PAGE].includes(inRoot[0]);
  return inRoot[1] === 'run' || inRoot[1] === LOCK_FILE || (inRoot.length === 2 && ['state.json', 'state.json.bak', 'run.json', 'exports.json'].includes(inRoot[1]));
}

function walk(dir, rel, into) {
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    if (REMADE.has(e.name)) continue;
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) walk(path.join(dir, e.name), r, into);
    else if (e.isFile()) into.add(r);
  }
}

// Every file of the project that git holds no copy of, as it stands now:
// the files git does not track, and tracked files with changes that no
// commit holds. Paths are relative to the project, with forward slashes.
export function unsavedFiles(rootDir) {
  const project = path.dirname(rootDir);
  const found = new Set();
  const repo = openRepo(rootDir);
  // Without git nothing tells a source file from a file that has no second copy.
  if (!repo) throw new Error('this project is not a git repository, so nothing tells the files git would hold from the others');
  {
    const list = (args) => { const r = repo.git([...args, '-z']); return r.status === 0 ? String(r.stdout || '').split('\0').filter(Boolean) : null; };
    const others = list(['ls-files', '--others']) || [];
    // Tracked files that differ from the last commit; where there is no commit yet, every tracked file.
    const edited = list(['diff', '--name-only', '--relative', 'HEAD']) || list(['ls-files']) || [];
    for (const rel of [...others, ...edited]) {
      const clean = rel.replace(/\/+$/, '');
      if (clean.split('/').some((seg) => REMADE.has(seg))) continue;
      const abs = path.join(project, ...clean.split('/'));
      let stat = null;
      try { stat = fs.lstatSync(abs); } catch { continue; }
      // A folder with a repository of its own is listed as one entry.
      if (stat.isDirectory()) walk(abs, clean, found);
      else if (stat.isFile()) found.add(clean);
    }
  }
  return [...found].filter((rel) => !ownRecord(rootDir, project, rel)).sort();
}

// Saves tracked files with changes that no commit holds, once, as the
// takeover starts, so that git holds the work as the user left it.
export function saveAsLeft(rootDir, n) {
  if (switchedOff('ATELIER_COMMIT')) return 'Saving to git is switched off, so files with changes that no commit holds count as files git holds no copy of.';
  const repo = openRepo(rootDir);
  if (!repo) return '';
  if (repo.git(['add', '-u', '--', '.']).status !== 0) return 'Git refused to stage the unsaved changes, so those files count as files git holds no copy of.';
  if (repo.git(['diff', '--cached', '--quiet']).status === 0) return '';
  const r = repo.git(['commit', '-q', '-m', `Takeover ${n} starts: the work as the user left it`]);
  return r.status === 0 ? 'Changes to tracked files that no commit held were committed as the user left them.' : 'Git refused to commit the unsaved changes, so those files count as files git holds no copy of.';
}

// Lists the files git holds no copy of, as the takeover starts.
export function startList(rootDir, n) {
  const project = path.dirname(rootDir);
  const files = {};
  for (const rel of unsavedFiles(rootDir)) {
    try { const stat = fs.statSync(path.join(project, ...rel.split('/'))); files[rel] = { size: stat.size, mtime: stat.mtimeMs }; } catch { /* gone meanwhile */ }
  }
  const file = listFile(rootDir, n);
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  writeJson(file, { takeover: n, project, started_at: new Date().toISOString(), files });
  return Object.keys(files);
}

export function readList(rootDir, n) {
  try { return readJson(listFile(rootDir, n)); } catch { return null; }
}

// Which of the listed files were changed or deleted since. Once the
// takeover has ended the answer is fixed: the first call after it decides.
// Returns [{ path, what }] or null when no list was made on this machine.
export function touchedSince(rootDir, n, { close = false } = {}) {
  const list = readList(rootDir, n);
  if (!list) return null;
  if (Array.isArray(list.touched)) return list.touched;
  const project = path.dirname(rootDir);
  const touched = [];
  for (const [rel, seen] of Object.entries(list.files || {})) {
    let stat = null;
    try { stat = fs.statSync(path.join(project, ...rel.split('/'))); } catch { /* deleted */ }
    if (!stat || !stat.isFile()) touched.push({ path: rel, what: 'deleted' });
    else if (stat.size !== seen.size || stat.mtimeMs !== seen.mtime) touched.push({ path: rel, what: 'changed' });
  }
  if (close) writeJson(listFile(rootDir, n), { ...list, closed_at: new Date().toISOString(), touched });
  return touched;
}
