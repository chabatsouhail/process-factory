// Saving the work to git after every step.
import fs from 'node:fs';
import path from 'node:path';
import { commitAndPush, openRepo, productBranch, switchedOff } from '../git.mjs';
import {
  AWAY_PAGE, declaredNotSecret, DESIGN_SYSTEM_DIRNAME, exists, importing, loadBuildPlan, LOCKS_DIRNAME, markerOf, netPath, readJson, ROOT_MARKER,
  secretReason, SET_ASIDE, sha256, stageArtifacts, TAKEOVER_FILE, WORDS_DIRNAME, WORKSPACE_FILE, writeJson,
} from '../lib.mjs';
import { live } from './base.mjs';
import { now } from './core.mjs';
import { lockedFiles, settleUntouched } from './record.mjs';

// ---------- saving ----------
// The work is saved to the project's git repository, when there is one, after
// every command that changes a solution: after every agent's work is handed
// in or recorded, after every sprint, and when the user confirms a phase.
// Each save is one commit of the solution's folder, the shared design system,
// the user's words, and from the build on the code and the tests (never a
// local settings file, a log or a database), pushed to the product's branch.
// A save of work the user has not confirmed says so in its title. A save
// never stops the workshop: when it cannot be made, the reason is one line.
export function saveWork(ctx, title, body, { quiet = false, withBuild = false } = {}) {
  // What is saved holds the record of the files no open phase may change, as it stands now.
  settleUntouched(ctx);
  if (switchedOff('ATELIER_COMMIT')) return null;
  const repo = openRepo(ctx.rootDir);
  if (!repo) return quiet ? null : 'Not committed: this project is not a git repository. After "git init", the work is saved by itself: every step, and every confirmed phase.';
  productBranch(ctx.rootDir, repo); // kept in the workspace file, so that it is part of this save
  const { git, rel, project } = repo;
  const whole = [ctx.solutionDir, path.join(ctx.rootDir, DESIGN_SYSTEM_DIRNAME), path.join(ctx.rootDir, WORDS_DIRNAME), path.join(ctx.rootDir, 'profile.md'), path.join(ctx.rootDir, '.gitignore'), path.join(ctx.rootDir, markerOf(ctx.rootDir) || ROOT_MARKER), path.join(ctx.rootDir, WORKSPACE_FILE), path.join(ctx.rootDir, TAKEOVER_FILE), path.join(ctx.rootDir, AWAY_PAGE), ...fs.readdirSync(ctx.rootDir).filter((d) => d.includes(SET_ASIDE)).map((d) => path.join(ctx.rootDir, d))].filter((p) => p && exists(p)).map(rel);
  const fail = (r) => `Not committed: git refused (${String(r.stderr || r.stdout || (r.error && r.error.message) || '').trim().split('\n')[0].slice(0, 200)}).${quiet ? '' : ' The confirmation stands.'} Commit the project yourself.`;
  let r = git(['add', '-A', '--', ...whole]);
  if (r.status !== 0) return fail(r);
  const paths = [...whole];
  let withheld = '';
  // During an import the one thing added to the product is the safety net.
  const net = ctx.solutionDir && ctx.state && importing(ctx.state) ? netPath(ctx.solutionDir) : null;
  if (net && exists(path.join(project, net))) {
    r = git(['add', '-A', '--', net]);
    if (r.status !== 0) return fail(r);
    paths.push(net);
  }
  if (withBuild && ctx.solutionDir) {
    const art = stageArtifacts(ctx.rootDir, ctx.solutionDir, 'build');
    const dirs = art.rels.map((x) => rel(path.resolve(art.base, x))).filter((x) => x && !x.startsWith('..') && exists(path.join(project, x)));
    // A file that looks like a key or a password is never saved to git.
    const held = buildSecrets(ctx).map((x) => x.rel);
    let files = [...lockedFiles(ctx.rootDir, ctx.solutionDir, 'build').files.values()].map(rel).filter((x) => !x.startsWith('..') && !held.includes(x));
    if (held.length) withheld = ` NOT SAVED, because ${held.length > 1 ? 'they look' : 'it looks'} like a secret: ${held.slice(0, 8).join(', ')}${held.length > 8 ? ` and ${held.length - 8} more` : ''}. Tell the user.`;
    if (dirs.length && files.length) {
      const ignored = git(['check-ignore', '-z', '--stdin'], files.join('\0'));
      const skip = new Set(String(ignored.stdout || '').split('\0').filter(Boolean));
      files = files.filter((f) => !skip.has(f));
      if (files.length) {
        r = git(['add', '--pathspec-from-file=-', '--pathspec-file-nul'], files.join('\0'));
        if (r.status !== 0) return fail(r);
      }
      // A folder git knows nothing of cannot be named to it.
      const known = dirs.filter((d) => String(git(['ls-files', '--', d]).stdout || '').trim());
      if (known.length) {
        r = git(['add', '-u', '--', ...known]);
        if (r.status !== 0) return fail(r);
        paths.push(...known);
      }
    }
  }
  const saved = commitAndPush(ctx.rootDir, repo, paths, title.replace(/\s+/g, ' '), body);
  return saved.line || withheld ? `${saved.line || ''}${withheld}`.trim() : null;
}
// A command that changed a solution asks for a save. It is made once the
// command has finished, and its one line is the last thing printed.
export function checkpoint(ctx, what) { live.pendingSave = { ctx, what }; }
export function runPendingSave() {
  if (!live.pendingSave) return;
  const { ctx, what } = live.pendingSave;
  live.pendingSave = null;
  try {
    const name = (ctx.state && ctx.state.name) || ctx.slug || 'workshop';
    const built = Boolean(ctx.state && ctx.state.stages && ctx.state.stages.build && ctx.state.stages.build.status !== 'pending');
    const line = saveWork(ctx, `${name}: ${what} (not confirmed)`, `Saved by Atelier so that no work is lost${ctx.slug ? ` (solution "${ctx.slug}")` : ''}. The user has not confirmed this work yet.`, { quiet: true, withBuild: built });
    // With --json the answer on standard output stays one JSON document.
    const say = process.argv.includes('--json') ? console.error : console.log;
    if (line) say(line);
  } catch (e) { (process.argv.includes('--json') ? console.error : console.log)(`Not saved to git: ${e.message}`); }
}
// The files of the build that look like a key, a token or a password store,
// and that the confirmed build plan does not list under "not_secrets".
export function buildSecrets(ctx) {
  const projectDir = path.dirname(ctx.rootDir);
  const allowed = declaredNotSecret(projectDir, loadBuildPlan(ctx.solutionDir) || {});
  const out = [];
  for (const [rel, file] of lockedFiles(ctx.rootDir, ctx.solutionDir, 'build').files) {
    if (allowed.has(file)) continue;
    const why = secretReason(file);
    if (why) out.push({ rel, why });
  }
  return out;
}
export const SECRET_HELP = 'A secret never lies in the code: the product reads it from its local settings (a .env file, which is never saved, copied or exported) and the release guide names it. Take the file out of the code and test folders. Only if it holds no secret (a public test fixture), the Solution Architect lists it under "not_secrets" in the build plan with the reason, which the user sees before every export.';
export const lockDir = (solutionDir, stageId) => path.join(solutionDir, LOCKS_DIRNAME, stageId);
export function sealFiles(rootDir, solutionDir, stageId) {
  const { files } = lockedFiles(rootDir, solutionDir, stageId);
  const dir = lockDir(solutionDir, stageId);
  fs.rmSync(dir, { recursive: true, force: true });
  const manifest = {};
  for (const [rel, file] of files) {
    const content = fs.readFileSync(file);
    manifest[rel] = sha256(content);
    const to = path.join(dir, 'files', rel);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.writeFileSync(to, content);
  }
  writeJson(path.join(dir, 'manifest.json'), { stage: stageId, at: now(), files: manifest });
}
// What differs from the confirmed files. Null when no list was kept (a stage
// confirmed before the orchestrator kept one).
export function lockDiff(rootDir, solutionDir, stageId) {
  let manifest;
  try { manifest = readJson(path.join(lockDir(solutionDir, stageId), 'manifest.json')).files; } catch { return null; }
  if (!manifest || typeof manifest !== 'object') return null;
  const { base, files } = lockedFiles(rootDir, solutionDir, stageId);
  const diff = { added: [], changed: [], removed: [], base };
  for (const [rel, file] of files) {
    if (!(rel in manifest)) diff.added.push(rel);
    else if (sha256(fs.readFileSync(file)) !== manifest[rel]) diff.changed.push(rel);
  }
  for (const rel of Object.keys(manifest)) if (!files.has(rel)) diff.removed.push(rel);
  return diff;
}
