// How the factory saves to git. Used by the orchestrator (after every command
// that changes a solution) and by the prompt hook (the user's words, the
// moment they arrive). No dependencies beyond Node itself.
//
// One branch per product: every session saves to the same branch on the
// remote, whatever branch its own copy has checked out, so that a new session
// finds all the work, confirmed or not. Nothing is ever forced.
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { WORKSPACE_FILE, readWorkspace, writeJson } from './lib.mjs';

export const switchedOff = (name) => /^(off|0|false|no)$/i.test(process.env[name] || '');
const out = (r) => String((r && r.stdout) || '').trim();
const firstLine = (r) => String((r && (r.stderr || r.stdout)) || (r && r.error && r.error.message) || '').trim().split('\n').filter((l) => !/^(To |hint:|remote:\s*$)/.test(l))[0] || 'no reason given';

// The repository a workspace lives in, or null when there is none.
export function openRepo(rootDir) {
  const project = path.dirname(rootDir);
  const git = (args, input, timeout = 120000) => spawnSync('git', args, { cwd: project, input, encoding: 'utf8', timeout, maxBuffer: 64 * 1024 * 1024 });
  const top = git(['rev-parse', '--show-toplevel']);
  if (top.error || top.status !== 0) return null;
  const rel = (abs) => path.relative(project, abs).split(path.sep).join('/');
  return { project, git, rel };
}

export function remoteOf(repo) {
  const remotes = out(repo.git(['remote'])).split('\n').map((x) => x.trim()).filter(Boolean);
  if (!remotes.length) return null;
  return remotes.includes('origin') ? 'origin' : remotes.length === 1 ? remotes[0] : null;
}

export const currentBranch = (repo) => out(repo.git(['symbolic-ref', '--short', '-q', 'HEAD'])) || null;

// The branch every session of this workspace saves to. Chosen once and kept
// in the workspace file: the branch the user named, else the repository's
// default branch (the one a new session starts from), else the branch that
// is checked out.
export function productBranch(rootDir, repo, { record = true } = {}) {
  const kept = readWorkspace(rootDir);
  if (typeof kept.branch === 'string' && kept.branch.trim()) return kept.branch.trim();
  const remote = remoteOf(repo);
  let branch = null;
  if (remote) {
    const head = out(repo.git(['symbolic-ref', '-q', '--short', `refs/remotes/${remote}/HEAD`]));
    if (head.startsWith(`${remote}/`)) branch = head.slice(remote.length + 1);
    for (const name of ['main', 'master']) if (!branch && repo.git(['rev-parse', '--verify', '-q', `refs/remotes/${remote}/${name}`]).status === 0) branch = name;
  }
  if (!branch) branch = currentBranch(repo);
  if (branch && record) { try { writeJson(path.join(rootDir, WORKSPACE_FILE), { ...kept, branch }); } catch { /* a folder that cannot be written */ } }
  return branch;
}

// Is everything this copy holds already on the remote, as far as this copy knows?
function nothingToPush(repo, remote, branches) {
  return branches.some((b) => b && repo.git(['rev-parse', '--verify', '-q', `refs/remotes/${remote}/${b}`]).status === 0 && out(repo.git(['rev-list', '--count', `refs/remotes/${remote}/${b}..HEAD`])) === '0');
}

// Pushes what this copy holds to the product's branch. When that branch
// refuses (a session that may only push its own branch, a protected branch,
// newer work from another session), the work goes to this copy's own branch
// instead, so that it is on the server either way, and the line says so.
// Returns '' when there was nothing to do, else one line that starts with a space.
export function pushWork(rootDir, repo, { quietWhenCurrent = false } = {}) {
  if (switchedOff('PROCESS_FACTORY_PUSH')) return '';
  const remotes = out(repo.git(['remote'])).split('\n').map((x) => x.trim()).filter(Boolean);
  if (!remotes.length) return quietWhenCurrent ? '' : ' Not pushed: this repository has no remote.';
  const remote = remoteOf(repo);
  if (!remote) return ' Not pushed: the repository has several remotes and none is named origin. Push it yourself.';
  const own = currentBranch(repo);
  const branch = productBranch(rootDir, repo);
  if (!branch) return ' Not pushed: no branch is checked out and the workspace names none. Run: branch <name>';
  if (quietWhenCurrent && nothingToPush(repo, remote, [branch, own])) return '';
  const attempt = (to) => {
    let r;
    for (let i = 0; i < 2; i++) {
      r = repo.git(['push', '-q', remote, `HEAD:refs/heads/${to}`], undefined, 90000);
      if (r.status === 0) { repo.git(['update-ref', `refs/remotes/${remote}/${to}`, 'HEAD']); return null; }
      if (!/timed? ?out|could not resolve|connection|network|503|502|504/i.test(String(r.stderr || ''))) break;
    }
    return firstLine(r).slice(0, 240);
  };
  const why = attempt(branch);
  if (why === null) return ` Pushed to ${remote}, branch ${branch}.`;
  const behind = /non-fast-forward|fetch first|rejected.*behind|tip of your current branch is behind/i.test(why);
  const hint = behind ? ` Another session saved newer work to ${branch}. Run "sync" to bring it in before going on: one session at a time works on a product.` : '';
  if (own && own !== branch) {
    const whyOwn = attempt(own);
    if (whyOwn === null) return ` NOT PUSHED to ${remote}, branch ${branch}: ${why}. Pushed to branch ${own} instead, so the work is on the server, but a new session will not find it on ${branch} until that branch has it.${hint} Tell the user.`;
  }
  return ` NOT PUSHED to ${remote}, branch ${branch}: ${why}. The commit is in this copy only, and is lost if this machine is.${hint} Tell the user, and push it once the cause is settled: the next save tries again.`;
}

// Commits exactly the given paths (already added by the caller) and pushes.
// Returns { line, committed }.
export function commitAndPush(rootDir, repo, paths, title, body) {
  const fail = (r) => ({ committed: false, line: `Not committed: git refused (${firstLine(r).slice(0, 200)}). Commit the project yourself.` });
  if (repo.git(['diff', '--cached', '--quiet', '--', ...paths]).status === 0) return { committed: false, line: pushWork(rootDir, repo, { quietWhenCurrent: true }).trim() };
  const r = repo.git(['commit', '-q', '-m', title, '-m', body, '--', ...paths]);
  if (r.status !== 0) return fail(r);
  const sha = out(repo.git(['rev-parse', '--short', 'HEAD']));
  return { committed: true, sha, line: `Committed to git as ${sha}: "${title}".${pushWork(rootDir, repo)}` };
}

// The prompt hook's part: commit one file, now, and push without waiting.
// Silent, and never in the way of the message it serves.
export function saveFileNow(rootDir, file, title) {
  if (switchedOff('PROCESS_FACTORY_COMMIT')) return;
  const repo = openRepo(rootDir);
  if (!repo) return;
  const rel = repo.rel(file);
  if (!rel || rel.startsWith('..')) return;
  if (repo.git(['add', '--', rel], undefined, 8000).status !== 0) return;
  if (repo.git(['diff', '--cached', '--quiet', '--', rel]).status === 0) return;
  if (repo.git(['commit', '-q', '-m', title, '--', rel], undefined, 8000).status !== 0) return;
  if (switchedOff('PROCESS_FACTORY_PUSH')) return;
  const remote = remoteOf(repo);
  const branch = productBranch(rootDir, repo, { record: false });
  if (!remote || !branch) return;
  try {
    const child = spawn('git', ['push', '-q', remote, `HEAD:refs/heads/${branch}`], { cwd: repo.project, detached: true, stdio: 'ignore' });
    child.on('error', () => {});
    child.unref();
  } catch { /* the next save pushes it */ }
}

// Brings this copy up to the product's branch: the first thing a new session
// does. Fast-forward only: two copies that both hold work the other lacks are
// never merged by the factory.
export function syncWork(rootDir, repo) {
  const remote = remoteOf(repo);
  if (!remote) return { ok: true, line: 'This repository has no remote (or several, none named origin), so there is nothing to bring in. The work is in this copy.' };
  const branch = productBranch(rootDir, repo);
  if (!branch) return { ok: false, line: 'No branch is checked out and the workspace names none. Run: branch <name>' };
  const f = repo.git(['fetch', '-q', remote, branch], undefined, 90000);
  if (f.status !== 0) {
    if (/couldn't find remote ref|not found/i.test(String(f.stderr || ''))) return { ok: true, line: `Branch ${branch} is not on ${remote} yet. The first save puts it there.${pushWork(rootDir, repo, { quietWhenCurrent: true })}` };
    return { ok: false, line: `Could not reach ${remote} for branch ${branch}: ${firstLine(f).slice(0, 240)}. This copy may be behind. Tell the user before going on.` };
  }
  const theirs = out(repo.git(['rev-parse', 'FETCH_HEAD']));
  const ours = out(repo.git(['rev-parse', 'HEAD']));
  if (theirs === ours) return { ok: true, line: `This copy is up to date with ${remote}, branch ${branch}.` };
  const isAncestor = (a, b) => repo.git(['merge-base', '--is-ancestor', a, b]).status === 0;
  if (isAncestor(theirs, ours)) return { ok: true, line: `This copy holds work that ${branch} does not have yet.${pushWork(rootDir, repo) || ' Pushing is switched off.'}` };
  if (isAncestor(ours, theirs)) {
    const n = out(repo.git(['rev-list', '--count', `${ours}..${theirs}`]));
    const m = repo.git(['merge', '-q', '--ff-only', 'FETCH_HEAD']);
    if (m.status !== 0) return { ok: false, line: `Branch ${branch} holds ${n} newer save(s), and this copy could not take them: ${firstLine(m).slice(0, 240)}. Files here were changed without being saved. Tell the user: nothing goes on until this copy is brought up to ${branch}.` };
    return { ok: true, line: `Brought in ${n} newer save(s) from ${remote}, branch ${branch}. This copy now holds all the work, confirmed or not.` };
  }
  return { ok: false, line: `This copy and branch ${branch} each hold work the other lacks: two sessions worked on the product at once. The factory does not merge them by itself. Tell the user. To settle it: "git merge ${remote}/${branch}" in the project, keeping for each solution the state file of the side that is further along, then run "sync" again.` };
}
