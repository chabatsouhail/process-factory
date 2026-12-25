// What keeps the record honest: a record the orchestrator did not sign, what
// the user confirmed file by file, and the files no open work may touch.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { note as noteCost } from '../costs.mjs';
import { openRepo } from '../git.mjs';
import {
  comparePart, exists, findQuoted, firstOpenStage, idsOf, importing, inIgnored, isRuntimeFile, latestVersion, listFiles, LOCKS_DIRNAME, PART_NAMES,
  partDir, phaseName, plainWords, readJson, readPartLock, readTurn, RULES, saveState, SET_ASIDE, sha256, signedState, stageArtifacts, stageDef, stageIndex,
  stateMarker, trustedMessages, versionDir, writeFileAtomic, writeJson,
} from '../lib.mjs';
import { live } from './base.mjs';
import { now, refuse } from './core.mjs';
import { listed } from './handin.mjs';
import { short } from './rerun.mjs';
import { lockDiff } from './saving.mjs';
import { requireHooks, unchecked } from './versions.mjs';

// ---------- a record the orchestrator did not sign ----------
// A record is either one the orchestrator signed, or it waits for the user.
// The moment a record was first refused is kept outside the project, beside
// the keys: only words the user wrote after it can take the record back.
export const refusedNote = (solutionDir) => `${stateMarker(solutionDir)}.refused`;
export function noteRefused(rootDir, solutionDir) {
  let sha = '';
  try { sha = sha256(fs.readFileSync(path.join(solutionDir, 'state.json'))); } catch { /* no file */ }
  try { const kept = readJson(refusedNote(solutionDir)); if (kept && kept.sha === sha) return { ...kept, fresh: false }; } catch { /* first time */ }
  const rec = { sha, at: now(), turn: rootDir ? readTurn(rootDir) : null };
  try { fs.mkdirSync(path.dirname(refusedNote(solutionDir)), { recursive: true, mode: 0o700 }); writeJson(refusedNote(solutionDir), rec); } catch { /* asked again next time */ }
  return { ...rec, fresh: true };
}
export const lastEntry = (state) => (Array.isArray(state.history) && state.history.length ? state.history[state.history.length - 1] : null);
// The copies of the record that this machine signed itself and can still
// vouch for, newest first: the one from before the last command, and the last save.
export function signedCopies(rootDir, solutionDir) {
  const file = path.join(solutionDir, 'state.json');
  const found = [];
  const take = (where, text) => { const state = text ? signedState(text) : null; if (state) found.push({ where, text, state, at: (lastEntry(state) || {}).at || '' }); };
  try { take('the copy from before the last command (state.json.bak)', fs.readFileSync(`${file}.bak`, 'utf8')); } catch { /* none */ }
  try { const repo = openRepo(rootDir); if (repo) { const r = repo.git(['show', `HEAD:./${repo.rel(file)}`]); if (r.status === 0) take('the last save (the last commit of this copy)', r.stdout); } } catch { /* no repository */ }
  return found.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
}
// What a record says differently from the one last vouched for, phase by phase.
export function recordDiff(vouched, state) {
  const lines = [];
  const unvouched = [];
  for (const id of idsOf(state)) {
    const a = vouched && vouched.stages && vouched.stages[id];
    const b = state.stages[id];
    if (!b) continue;
    const conf = (st) => (st && st.confirmed ? `confirmed by ${st.confirmed.by} on ${String(st.confirmed.at).slice(0, 10)}: "${String(st.confirmed.words).slice(0, 120)}"` : 'not confirmed');
    const was = a ? `${a.status}, round ${a.round}, ${conf(a)}` : 'not on record';
    const is = `${b.status}, round ${b.round}, ${conf(b)}`;
    const audits = (st) => JSON.stringify(((st && st.audits) || []).map((x) => [x.agent, x.verdict, x.digest]));
    if (was !== is || audits(a) !== audits(b) || (a && a.digest) !== b.digest) lines.push(`${phaseName(id)}: was ${was}; now reads ${is}${audits(a) !== audits(b) ? '; the audits on record differ' : ''}`);
    if (b.confirmed && JSON.stringify(a && a.confirmed) !== JSON.stringify(b.confirmed)) unvouched.push(id);
  }
  const n = (s) => (Array.isArray(s && s.history) ? s.history.length : 0);
  if (vouched && n(vouched) !== n(state)) lines.push(`The history holds ${n(state)} entries, against ${n(vouched)} in the last record the orchestrator can vouch for.`);
  if (vouched && JSON.stringify(vouched.agreed || {}) !== JSON.stringify(state.agreed || {})) lines.push('What the user agreed to on the review page differs.');
  if (vouched && JSON.stringify(vouched.questions || []) !== JSON.stringify(state.questions || [])) lines.push('The questions and their answers differ.');
  return { lines, unvouched };
}
export const wordsKey = (words) => sha256(plainWords(words));
// Are these words in something the user wrote? Without any record of their
// messages nothing can be checked: that is refused, unless the user switched
// the check off for this project.
export function wordsAreTheirs(ctx, words) {
  const trusted = trustedMessages(ctx.rootDir);
  if (ctx.state.accepted_words.includes(wordsKey(words))) return true;
  if (trusted === null) { requireHooks(ctx); return unchecked(ctx); }
  const key = wordsKey(words);
  if (ctx.state.accepted_words.includes(key)) return true;
  if (trusted.problem || !findQuoted(trusted.messages, words, null)) return false;
  ctx.state.accepted_words.push(key);
  return true;
}
export function solutions(rootDir) {
  if (!exists(rootDir)) return [];
  return fs.readdirSync(rootDir).filter((d) => !d.includes(SET_ASIDE) && exists(path.join(rootDir, d, 'state.json'))).sort();
}
// Is this the folder of a product made with another version of Atelier?
export function otherVersion(solutionDir) {
  try { return JSON.parse(fs.readFileSync(path.join(solutionDir, 'state.json'), 'utf8')).rules !== RULES; } catch { return false; }
}
export function log(state, event, stage, detail) {
  state.history.push({ at: now(), event, stage, detail: detail || '' });
}
// What the work cost, for the record alone: an agent's run that was handed
// in, and a check code made with how many things it found.
export const ranAgent = (ctx, phase, agent, as, more = {}) => live.dryRun || noteCost(ctx.solutionDir, { phase, agent, as, ...more });
export const ranCheck = (ctx, phase, check, found, more = {}) => live.dryRun || noteCost(ctx.solutionDir, { phase, check, found: Number(found) || 0, ...more });
export const counted = (verdict, counts) => ({ sent_back: verdict !== 'pass', blocking: counts.blocking, major: counts.major, minor: counts.minor });
export function loadSpec(solutionDir) {
  const file = path.join(solutionDir, 'spec.json');
  if (!exists(file)) refuse('spec.json is missing.');
  try { return readJson(file); } catch (e) { refuse(`spec.json is not valid JSON: ${e.message}`); }
}
// A stage of the pipeline this solution is on: the nine phases, or the five
// steps of an import while it is being imported.
export function requireStage(ctx, id) {
  const ids = idsOf(ctx.state);
  if (!ids.includes(id)) refuse(`Unknown stage "${id}". ${importing(ctx.state) ? `${ctx.slug} is being imported. Its steps in order` : 'Stages in order'}: ${ids.join(' > ')}.`);
  return stageDef(id);
}
// The one stage that may be worked on now. Everything else is refused.
export function requireCurrent(ctx, stageId, verb) {
  const open = firstOpenStage(ctx.rootDir, ctx.solutionDir, ctx.state);
  if (!open) refuse(`Every stage is confirmed. To change something, reopen the earliest stage it touches.`);
  if (open.reason === 'system-changed' && stageIndex(stageId) >= open.index) refuse(systemChangedMessage(ctx));
  if (open.id !== stageId) {
    const where = stageIndex(stageId) < open.index
      ? `Stage "${stageId}" is confirmed and locked. To change it, run: reopen ${ctx.slug} ${stageId} --reason "..."`
      : `Stage order is enforced. "${open.id}" must be confirmed by the user before "${stageId}" can ${verb}.`;
    refuse(where);
  }
  if (open.reason === 'drift') refuse(driftMessage(ctx, stageId));
  return open;
}
// What the latest published version changes in the parts of the design
// system this solution is designed against. `parts` holds the parts with a
// breaking change; `rules` says whether the rules are among them.
export function systemChanges(ctx) {
  const latest = latestVersion(ctx.rootDir);
  const parts = [];
  for (const part of PART_NAMES) {
    const lock = readPartLock(ctx.solutionDir, part);
    if (!lock || !Number.isInteger(lock.version) || lock.version >= latest) continue;
    const cmp = comparePart(part, partDir(ctx.solutionDir, part), versionDir(ctx.rootDir, latest, part));
    if (cmp.kind === 'breaking') parts.push({ part, lock, what: cmp.changes.filter((c) => c.breaking).map((c) => c.what) });
  }
  return { latest, parts, rules: parts.some((p) => p.part === 'rules') };
}
export function systemChangedMessage(ctx) {
  const { latest, parts, rules } = systemChanges(ctx);
  const what = parts.flatMap((p) => p.what);
  const on = parts.length ? Math.min(...parts.map((p) => p.lock.version)) : '?';
  const listed = `${what.slice(0, 8).join('; ')}${what.length > 8 ? `; and ${what.length - 8} more` : ''}`;
  const reach = rules
    ? 'Interaction patterns, content rules, the name, the tone or the languages changed, so taking it reruns this solution from the design direction on.'
    : 'Only the look changed, so taking it reruns this solution from the prototype stage on. Its design direction, tasks, wireframes and visual design system stage stand.';
  return `Design system version ${latest} is published. It changes or removes things that ${ctx.slug} was designed against (version ${on}): ${listed}. ${reach} The user decides: "take-version ${ctx.slug} --by <name> --words \"<their reply>\"", or "keep-pin ${ctx.slug} --by <name> --words \"<their reply>\"" to stay on version ${on}. ${ctx.slug} waits until they do.`;
}
export function driftMessage(ctx, stageId) {
  const diff = lockDiff(ctx.rootDir, ctx.solutionDir, stageId);
  const names = (label, list) => (list.length ? ` ${label}: ${list.slice(0, 8).join(', ')}${list.length > 8 ? ` and ${list.length - 8} more` : ''}.` : '');
  const what = diff ? `${names('Changed', diff.changed)}${names('Added', diff.added)}${names('Removed', diff.removed)}` : '';
  const back = diff ? `put them back as confirmed with: restore ${ctx.slug} ${stageId}` : 'restore them';
  return `Files of stage "${stageId}" changed after the user confirmed it.${what} Tell the user, then either ${back}, or run: reopen ${ctx.slug} ${stageId} --reason "..." (later stages will then run again).`;
}
// ---------- what the user confirmed, file by file ----------
// At confirmation the orchestrator keeps a list of the stage's files with
// their digests and a copy of each, in <slug>/locks/<stage>/. A later change
// can then be named, and put back without version control. For the build the
// copy is also the previous release, which the next build must upgrade from.

export function lockedFiles(rootDir, solutionDir, stageId) {
  const art = stageArtifacts(rootDir, solutionDir, stageId);
  const build = stageId === 'build';
  const out = new Map();
  for (const rel of [...art.rels].sort()) {
    for (const file of listFiles(path.resolve(art.base, rel), { topOnly: build })) {
      if (build && (inIgnored(art, file) || isRuntimeFile(file))) continue;
      out.set(path.relative(art.base, file).split(path.sep).join('/'), file);
    }
  }
  return { base: art.base, files: out };
}
// Where a new workspace goes: the current folder, unless that folder is not in a
// git repository and holds exactly one (a cloud session starts one folder above
// the repository it works on).
export function projectFolder(cwd) {
  if (spawnSync('git', ['rev-parse', '--is-inside-work-tree'], { cwd, encoding: 'utf8' }).status === 0) return cwd;
  let repos = [];
  try { repos = fs.readdirSync(cwd, { withFileTypes: true }).filter((d) => d.isDirectory() && exists(path.join(cwd, d.name, '.git'))).map((d) => path.join(cwd, d.name)); } catch { /* unreadable: stay here */ }
  return repos.length === 1 ? repos[0] : cwd;
}
// ---------- files of phases that are not open ----------
// The hooks stop an agent's file tools from writing where no phase is open.
// A shell command can still write anywhere. So at every command that moves
// work the orchestrator looks itself: the files of every phase after the open
// one, and every report it recorded, are what they were when it last looked.
export const UNTOUCHED_FILE = `${LOCKS_DIRNAME}/untouched.json`;
export const KEPT_REPORTS = `${LOCKS_DIRNAME}/reports`;
export const KEPT_FILES = `${LOCKS_DIRNAME}/kept`;
// Puts back what changed where no work is open. Returns what it did.
export function restoreUntouched(ctx, d) {
  const kept = readUntouched(ctx);
  const done = { back: [], removed: [], lost: [] };
  if (d.stage === 'reports') {
    for (const rel of [...d.changed, ...d.removed]) {
      const from = path.join(ctx.solutionDir, KEPT_REPORTS, rel);
      if (!exists(from) || sha256(fs.readFileSync(from)) !== kept.reports[rel]) { done.lost.push(rel); continue; }
      fs.mkdirSync(path.dirname(path.join(ctx.solutionDir, rel)), { recursive: true });
      fs.copyFileSync(from, path.join(ctx.solutionDir, rel));
      done.back.push(rel);
    }
    return done;
  }
  const { base } = lockedFiles(ctx.rootDir, ctx.solutionDir, d.stage);
  for (const rel of d.added) { fs.rmSync(path.join(base, rel), { force: true }); done.removed.push(rel); }
  for (const rel of [...d.changed, ...d.removed]) {
    const from = path.join(ctx.solutionDir, KEPT_FILES, kept.stages[d.stage][rel]);
    if (!exists(from) || sha256(fs.readFileSync(from)) !== kept.stages[d.stage][rel]) { done.lost.push(rel); continue; }
    fs.mkdirSync(path.dirname(path.join(base, rel)), { recursive: true });
    fs.copyFileSync(from, path.join(base, rel));
    done.back.push(rel);
  }
  return done;
}
export function laterStages(ctx) {
  const open = firstOpenStage(ctx.rootDir, ctx.solutionDir, ctx.state);
  const ids = idsOf(ctx.state);
  return open ? ids.slice(open.index + 1) : [];
}
export const stageManifest = (ctx, stageId) => Object.fromEntries([...lockedFiles(ctx.rootDir, ctx.solutionDir, stageId).files].map(([rel, file]) => [rel, sha256(fs.readFileSync(file))]));
export function readUntouched(ctx) {
  const file = path.join(ctx.solutionDir, UNTOUCHED_FILE);
  if (!ctx.state.untouched || !exists(file)) return null;
  const body = fs.readFileSync(file);
  // The list is kept beside the state, and the state holds its fingerprint.
  if (sha256(body) !== ctx.state.untouched) return null;
  try { return JSON.parse(body); } catch { return null; }
}
export function untouchedDiff(ctx) {
  if (importing(ctx.state)) return [];
  const kept = readUntouched(ctx);
  if (!kept) return [];
  const out = [];
  for (const id of laterStages(ctx)) {
    const was = kept.stages[id];
    if (!was) continue;
    const is = stageManifest(ctx, id);
    const added = Object.keys(is).filter((rel) => !(rel in was));
    const changed = Object.keys(is).filter((rel) => rel in was && was[rel] !== is[rel]);
    const removed = Object.keys(was).filter((rel) => !(rel in is));
    if (added.length || changed.length || removed.length) out.push({ stage: id, added, changed, removed });
  }
  const reports = { stage: 'reports', added: [], changed: [], removed: [] };
  for (const [rel, digest] of Object.entries(kept.reports || {})) {
    const file = path.join(ctx.solutionDir, rel);
    if (!exists(file)) reports.removed.push(rel);
    else if (sha256(fs.readFileSync(file)) !== digest) reports.changed.push(rel);
  }
  if (reports.changed.length || reports.removed.length) out.push(reports);
  return out;
}
export function untouchedMessage(ctx, diff) {
  const names = (label, list) => (list.length ? ` ${label}: ${short(list)}.` : '');
  const lines = diff.map((d) => `${d.stage === 'reports' ? 'Reports the orchestrator recorded' : `Phase "${d.stage}", which is not open`}:${names('added', d.added)}${names('changed', d.changed)}${names('removed', d.removed)}`);
  return `Files changed where no work is open, by something other than the orchestrator:\n- ${lines.join('\n- ')}\nNothing goes on until they are as they were. Put them back with: restore ${ctx.slug} ${diff[0].stage}${diff.length > 1 ? ' (then the others)' : ''}. If the user says they are right as they stand: accept-files ${ctx.slug} --by <name> --words "<their reply>". A phase is changed by reopening it, never around the orchestrator.`;
}
// When a change outside the open work was first seen: only words the user
// wrote after that moment can accept it.
export function changeSeen(ctx, diff) {
  const key = sha256(JSON.stringify(diff.map((d) => [d.stage, d.added, d.changed, d.removed])));
  const kept = ctx.state.change_seen;
  if (kept && kept.key === key) return { ...kept, fresh: false };
  ctx.state.change_seen = { key, at: now(), turn: readTurn(ctx.rootDir) };
  saveState(ctx.solutionDir, ctx.state);
  return { ...ctx.state.change_seen, fresh: true };
}
// What stands now becomes what the next command compares with.
export function settleUntouched(ctx, { accept = false } = {}) {
  if (!ctx || !ctx.solutionDir || !ctx.state || importing(ctx.state) || !exists(path.join(ctx.solutionDir, 'state.json'))) return;
  const before = readUntouched(ctx);
  const later = laterStages(ctx);
  const reports = {};
  for (const [rel, digest] of Object.entries((before && before.reports) || {})) {
    const file = path.join(ctx.solutionDir, rel);
    reports[rel] = accept && exists(file) ? sha256(fs.readFileSync(file)) : digest;
    if (accept && !exists(file)) delete reports[rel];
  }
  for (const rel of ctx.newReports || []) { try { reports[rel] = sha256(fs.readFileSync(path.join(ctx.solutionDir, rel))); } catch { /* gone already */ } }
  const next = { stages: Object.fromEntries(later.map((id) => [id, stageManifest(ctx, id)])), reports };
  const body = JSON.stringify(next, null, 2) + '\n';
  if (ctx.state.untouched === sha256(body) && exists(path.join(ctx.solutionDir, UNTOUCHED_FILE))) return;
  // A copy of each of those files is kept, by its fingerprint, so that
  // "restore" can put it back. Copies nothing names any more are dropped.
  const store = path.join(ctx.solutionDir, KEPT_FILES);
  fs.mkdirSync(store, { recursive: true });
  const wanted = new Set();
  for (const id of later) for (const [rel, file] of lockedFiles(ctx.rootDir, ctx.solutionDir, id).files) {
    const digest = next.stages[id][rel];
    wanted.add(digest);
    if (!exists(path.join(store, digest))) fs.copyFileSync(file, path.join(store, digest));
  }
  for (const name of fs.readdirSync(store)) if (!wanted.has(name)) fs.rmSync(path.join(store, name), { force: true });
  writeFileAtomic(path.join(ctx.solutionDir, UNTOUCHED_FILE), body);
  ctx.state.untouched = sha256(body);
  saveState(ctx.solutionDir, ctx.state);
}
// A report the orchestrator recorded is kept as it was, with a copy.
export function keepReport(ctx, rel) {
  const from = path.join(ctx.solutionDir, rel);
  const to = path.join(ctx.solutionDir, KEPT_REPORTS, rel);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
  (ctx.newReports || (ctx.newReports = [])).push(rel);
}
// The commands that move work. The others only read, or put things right.
export const MOVES_WORK = new Set(['begin', 'submit', 'audit', 'confirm', 'sprint', 'step', 'generate', 'prove', 'export', 'run', 'edition', 'endorse', 'take-version', 'keep-pin']);
// These leave things as the next command should find them.
export const SETTLES = new Set(['reopen', 'restore', 'accept-files', 'init', 'import']);
