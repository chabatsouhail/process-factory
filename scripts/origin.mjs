// The first time a machine sees a solution it has no signature of its own to
// check the progress record against: a new session in the cloud, a fresh
// clone. The record is then compared with the last one saved on the server
// (GitHub), which no change made on this machine reaches.
//
// What this cannot see: a false record that was already saved there. The
// history of the repository shows who saved it, and when.
import fs from 'node:fs';
import path from 'node:path';
import { sha256, exists, stateMarker } from './lib.mjs';
import { openRepo, remoteOf, productBranch, currentBranch } from './git.mjs';

const seenFile = (solutionDir) => `${stateMarker(solutionDir)}.seen`;
const canon = (text) => { try { const s = JSON.parse(text); delete s._sig; return JSON.stringify(s); } catch { return null; } };
const FETCH_MS = 45000;
const EARLIER = 300; // how many earlier saves are looked through

export const recordFile = (solutionDir) => path.join(solutionDir, 'state.json');
export const signedHere = (solutionDir) => exists(stateMarker(solutionDir));
export function markSeen(solutionDir) {
  try { fs.mkdirSync(path.dirname(seenFile(solutionDir)), { recursive: true, mode: 0o700 }); fs.writeFileSync(seenFile(solutionDir), sha256(fs.readFileSync(recordFile(solutionDir)))); } catch { /* compared again next time */ }
}
function seen(solutionDir) {
  try { return fs.readFileSync(seenFile(solutionDir), 'utf8') === sha256(fs.readFileSync(recordFile(solutionDir))); } catch { return false; }
}

// One fetch for a command, however many solutions it looks at.
const servers = new Map();
function server(rootDir) {
  if (servers.has(rootDir)) return servers.get(rootDir);
  const repo = openRepo(rootDir);
  const remote = repo && remoteOf(repo);
  const branch = repo && productBranch(rootDir, repo, { record: false });
  const s = { repo, remote, branch, tips: [], reached: false, why: '' };
  if (remote && branch) {
    const tip = (ref) => String(repo.git(['rev-parse', '--verify', '-q', `${ref}^{commit}`]).stdout || '').trim();
    for (const b of new Set([branch, currentBranch(repo)].filter(Boolean))) {
      const f = repo.git(['fetch', '-q', remote, b], undefined, FETCH_MS);
      const gone = f.status !== 0 && /couldn't find remote ref|not found in upstream/i.test(String(f.stderr || ''));
      if (b === branch) { s.reached = f.status === 0 || gone; if (!s.reached) s.why = String(f.stderr || (f.error && f.error.message) || '').trim().split('\n')[0].slice(0, 160); }
      const id = f.status === 0 ? tip('FETCH_HEAD') : gone ? '' : tip(`refs/remotes/${remote}/${b}`);
      if (id) s.tips.push({ branch: b, id });
    }
  }
  servers.set(rootDir, s);
  return s;
}

// How the record on this machine stands to the saved one:
//   { ok: true, note }                 the same, or nothing to compare it with (the note says so)
//   { ok: false, kind, ... }           'behind' an earlier save, or 'differs' from every one
export function compareWithSaved(rootDir, solutionDir) {
  if (signedHere(solutionDir) || seen(solutionDir)) return { ok: true, note: '' };
  const name = path.basename(solutionDir);
  const here = canon((() => { try { return fs.readFileSync(recordFile(solutionDir), 'utf8'); } catch { return ''; } })());
  if (here === null) return { ok: true, note: '' }; // damaged: told by whoever reads it
  const s = server(rootDir);
  const pass = (note = '') => { markSeen(solutionDir); return { ok: true, note }; };
  const alone = `The progress record of ${name} was not made on this machine, and there is no saved copy to compare it with`;
  if (!s.repo) return pass(`${alone}: this project is not a git repository. It is taken as it stands.`);
  const rel = s.repo.rel(recordFile(solutionDir));
  const at = (id) => { const r = s.repo.git(['show', `${id}:./${rel}`]); return r.status === 0 ? canon(r.stdout) : null; };
  const saved = s.tips.map((t) => ({ ...t, body: at(t.id) })).filter((t) => t.body !== null);
  const where = s.remote ? `${s.remote}, branch ${s.branch}` : 'the last commit';
  const unreached = s.remote && !s.reached ? ` ${s.remote} could not be reached (${s.why || 'no reason given'}), so it was compared with what this machine fetched from there last.` : '';
  if (saved.some((t) => t.body === here)) return pass(unreached && `The progress record of ${name} is the saved one.${unreached}`);
  if (!saved.length) {
    // Never saved on the server: the last commit is all there is.
    const head = at('HEAD');
    if (head === null) return pass(`${alone}. It is taken as it stands.`);
    if (head === here) return pass(s.remote ? `The progress record of ${name} is not on ${where} yet, so it was compared with the last commit of this copy only.${unreached}` : '');
    return { ok: false, kind: 'differs', where: 'the last commit of this copy', source: 'HEAD', rel };
  }
  const main = saved.find((t) => t.branch === s.branch) || saved[0];
  const log = String(s.repo.git(['log', `-${EARLIER}`, '--format=%H', main.id, '--', `./${rel}`]).stdout || '').split('\n').filter(Boolean);
  const head = String(s.repo.git(['rev-parse', 'HEAD']).stdout || '').trim();
  const earlier = log.some((id) => at(id) === here);
  return { ok: false, kind: earlier ? 'behind' : 'differs', can_sync: earlier && head !== main.id && at('HEAD') === here, where, source: main.id, rel, unreached };
}

// The record as it was last saved, put back. What stood here is kept beside it.
export function takeSaved(rootDir, solutionDir) {
  const c = compareWithSaved(rootDir, solutionDir);
  if (c.ok) return null;
  const s = server(rootDir);
  const r = s.repo.git(['show', `${c.source}:./${c.rel}`]);
  if (r.status !== 0 || canon(r.stdout) === null) return null;
  fs.copyFileSync(recordFile(solutionDir), `${recordFile(solutionDir)}.bak`);
  fs.writeFileSync(recordFile(solutionDir), r.stdout);
  markSeen(solutionDir);
  return c;
}

// Asked by the hooks, which do not wait for a server: does a record still
// have to be compared before anything is written on the strength of it?
export function notComparedYet(rootDir, solutionDir) {
  if (signedHere(solutionDir) || seen(solutionDir)) return false;
  const repo = openRepo(rootDir);
  return Boolean(repo && remoteOf(repo));
}
