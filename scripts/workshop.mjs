#!/usr/bin/env node
// atelier orchestrator. It owns the stage order, the audit gates, the
// user confirmations and the locks. Agents do the work; this script decides
// what may happen next. No dependencies beyond Node itself.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  ROOT_DIRNAME, ROOT_MARKER, markerOf, STAGES, STAGE_IDS, IMPORT_STEPS, pipelineOf, idsOf, importing, stageDef, makersOf, phaseWord, stageIndex, sha256, readJson, writeJson, exists,
  findRoot, rootsFor, listFiles, stageArtifacts, currentDigest, loadBuildPlan, loadState, saveState, emptyStage,
  chainOf, stageValidity, firstOpenStage, readTurn, readMessages, findQuoted, readAuditReport, isInside, SKIP_DIRS,
  DESIGN_SYSTEM_DIRNAME, DIRECTION_STAGE, VISUAL_STAGE, VERSIONS_DIRNAME, SYSTEM_INDEX, SYSTEM_PARTS, PART_NAMES, partOfStage,
  MESSAGE_TEXTS, PROTOTYPE_TOKENS, designSystemDir, versionDir, partDir, partDigest, digestPaths,
  publishedVersions, latestVersion, readSystemIndex, readManifest, readPartLock, comparePart, compareSystems, partPinHolds,
  LOCKS_DIRNAME, acquireLock, Damaged, inIgnored, isRuntimeFile, specTestsDigest, trustedMessages, messagesAfter, plainWords, asTyped,
  SPRINT_CHECKERS, REVIEW_DIRNAME, WORDS_DIRNAME, WORKSPACE_FILE, readWorkspace, writeFileAtomic, roleTitle, who, whoAll, phaseName, USER_ROLE,
  IMPORT_DIRNAME, NET_STEP, readSurvey, netPath, AUDIT_TESTS_DIRNAME, GUIDE_LAYERS,
  secretReason, declaredNotSecret, Tampered, forgetStateSignature, TURN_FILE, MESSAGES_FILE,
  INTERFACE_FILE, DESIGN_PHASES, DESIGN_PHASE_IDS, interfaceAnswers, requiredFiles, notApplicableFile,
  phaseListFile, phaseQuestions, hasList, readPhaseList, WHAT_ELSE, whatElseProblem, brandKeys, TOOL_DIRS,
  TAKEOVER_FILE, AWAY_PAGE, TAKEOVER_WAITS, TAKEOVER_TOUCHES, TAKEOVER_CHOICES, NEVER_IN_TAKEOVER, CHOICE_LIFTS, liftsOf, choiceName, DATA_MEANS, allowedIn, takeoverStanding, unendorsedStages, LEAD_ROLE,
} from './lib.mjs';
import { checkSpec, renderSpec, emptySpec, specIds, refusingRules, extensionOwners, withRequired, reachOf, takeoverMark, takeoverMarks, TAKEOVER_KINDS } from './spec.mjs';
import { switchedOff, openRepo, productBranch, currentBranch, commitAndPush, syncWork } from './git.mjs';
import { COSTS_FILE, note as noteCost, readCosts, sumCosts } from './costs.mjs';
import { compareWithSaved, takeSaved, signedHere } from './origin.mjs';
import { startList, saveAsLeft, touchedSince } from './unsaved.mjs';
import { renderReview, renderReviewIndex, renderAway, STYLE as REVIEW_STYLE } from './review.mjs';
import { renderSystemPage } from './system-page.mjs';
import * as G from './guidebook.mjs';
import { changeBetween, idsIn } from './change.mjs';
import { fingerprints, productDrift, driftLines, runCommand, runTimeout, secretValues, filesHolding, surveyProblems, asFoundProblems } from './import.mjs';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import * as D from './design.mjs';
import { keysInReach, reachLines } from './reach.mjs';
import { screenSizes, sizeLabel } from './screens.mjs';
import { BREAKS_FILE, BREAKS_HELP, readBreaks, checkBreaks, breakKey, breakEach, snapshot } from './breaks.mjs';
import { testResults, provenBy, checkerTestTexts, packModel, sourceCheck, readOpeners, runningCheck, namesId, browserProblem } from './checks.mjs';
import {
  EDITIONS_DIRNAME, BASE, BASE_NAME, listEditions, readEdition, editionFile, settingsFor, setProblems, fileDigests, allFiles, extensionFolders, copyWithout, productFiles, secretLines, targetProblem, deliver, RUN_MARKER, RUN_MARKERS, EXPORT_MARKER, EXPORT_MARKERS,
} from './editions.mjs';

const MAX_ROUNDS_BEFORE_ESCALATION = 3;
const MIN_DEPLOY_GUIDE_CHARS = 300;
// A reason someone will read and rely on is more than a word or two.
const MIN_REASON_CHARS = 20;
const MIN_WHY_CHARS = 60;
const MIN_REPORT_BYTES = 200;
// Before tokens had three groups a solution could add tokens of its own here.
// Such a file still counts for a look that was confirmed in that form.
const SOLUTION_TOKENS = 'design/visual/tokens.json';
const PROTOTYPE_OVERLAY = 'design/prototype/tokens.json';
const PLUGIN_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// A change is sorted by one question: which is the earliest phase it
// affects? That phase is the one reopened. --kind is a label the Product
// Manager may add for the record, in its own words.
const CHANGE_LABEL = /^[a-z][a-z0-9 -]{1,39}$/;

class Refusal extends Error {}
const refuse = (msg) => { throw new Refusal(msg); };

function parseArgs(argv) {
  const pos = [];
  const opt = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) opt[key] = true;
      else { opt[key] = next; i++; }
    } else pos.push(a);
  }
  return { pos, opt };
}

const now = () => new Date().toISOString();

// The workspace a command works on: named with --root, at or above the current
// folder, or the only one below it (a session opened above the project).
function workspaceRoot(opt) {
  if (opt.root) return path.resolve(opt.root);
  const found = rootsFor(process.cwd());
  if (found.length > 1) refuse(`Several workshop workspaces lie below ${process.cwd()}: ${found.join(', ')}. Run the command from inside the project you mean.`);
  return found[0] || null;
}

function context(opt, slug, { mustExist = true } = {}) {
  const rootDir = workspaceRoot(opt);
  if (!rootDir || !markerOf(rootDir)) {
    if (mustExist) refuse(`No workshop workspace found from ${process.cwd()}. Run "init <slug> --name <name>" in the project folder first.`);
    return { rootDir: rootDir || path.join(process.cwd(), ROOT_DIRNAME) };
  }
  migrateWorkspace(rootDir);
  settleTakeover(rootDir);
  wordsByNumber(rootDir, opt);
  if (!slug) return { rootDir };
  if (!/^[a-z0-9][a-z0-9-]*$/.test(slug)) refuse(`"${slug}" is not a valid solution name. Use lowercase letters, digits and hyphens.`);
  const solutionDir = path.join(rootDir, slug);
  const state = openState(rootDir, solutionDir);
  if (!state && mustExist) refuse(`No solution "${slug}" in ${rootDir}. Known: ${solutions(rootDir).join(', ') || 'none'}.`);
  // A solution from before confirmations were checked against the user's
  // messages keeps the confirmations it already holds.
  if (state && !Array.isArray(state.accepted_words)) state.accepted_words = wordsOnFile(solutionDir);
  const ctx = { rootDir, solutionDir, state, slug };
  if (state) {
    lastCtx = ctx;
    if (MOVES_WORK.has(currentCommand)) { const diff = untouchedDiff(ctx); if (diff.length) refuse(untouchedMessage(ctx, diff)); }
  }
  return ctx;
}

// The user's decision can be given by the number of the message that holds
// it (--message 12) instead of quoting it (--words "..."): their words then
// never pass through a shell, where a quote mark or a dollar sign changes them.
function wordsByNumber(rootDir, opt) {
  if (opt.message === undefined) return;
  if (opt.words !== undefined) refuse('Give the user\'s decision once: --words "<their reply>", or --message <the number of their message>.');
  const n = Number(opt.message);
  const trusted = trustedMessages(rootDir);
  if (!Number.isInteger(n) || !trusted || trusted.problem) refuse(`--message takes the number of a message of the user that is on record here${trusted && trusted.problem ? ', and the record cannot be checked on this machine until they write again' : ''}. See them with: messages`);
  const found = trusted.messages.find((m) => m.turn === n);
  if (!found || !found.text.trim()) refuse(`No message ${opt.message} of the user is on record. See the latest with: messages`);
  opt.words = found.text.trim().replace(/\s+/g, ' ');
  opt.message_turn = n;
}

// A solution's state. A machine that never wrote it compares it first with the
// last one saved on the server; after that its own signature vouches for it.
let recordNotice = '';
class NotTheSaved extends Tampered {}
function openState(rootDir, solutionDir) {
  if (exists(path.join(solutionDir, 'state.json')) && !signedHere(solutionDir)) {
    const c = compareWithSaved(rootDir, solutionDir);
    const slug = path.basename(solutionDir);
    if (!c.ok) throw new NotTheSaved(c.kind === 'behind'
      ? `The progress record of ${slug} on this machine is an earlier one than the last saved (${c.where}).${c.unreached || ''} Nothing goes on from it. ${c.can_sync ? 'Run: sync' : `This is not only a copy that is behind: the record alone was put back to an earlier state. Tell the user. To take the saved one: restore ${slug} state`}`
      : `The progress record of ${slug} on this machine is not the one last saved (${c.where}), and this machine did not write it: something other than the orchestrator changed it, or it was never saved.${c.unreached || ''} Nothing goes on from a record nobody can vouch for. Tell the user. To take the saved one: restore ${slug} state. If the user says the one here is right: accept-state ${slug} --by <name> --words "<their reply>". The other solutions are not affected.`);
    if (c.note) recordNotice = recordNotice ? `${recordNotice}\n${c.note}` : c.note;
  }
  return loadState(solutionDir);
}

// A solution's state, or null when its file is damaged: one damaged solution
// does not stop the others.
function tryState(dir) {
  try { return openState(path.dirname(dir), dir); } catch (e) { if (e instanceof Damaged) return null; throw e; }
}

const wordsKey = (words) => sha256(plainWords(words));

// Every confirmation in the user's words that a solution's files hold now.
function wordsOnFile(solutionDir) {
  const out = [];
  const add = (w) => { if (typeof w === 'string' && plainWords(w)) out.push(wordsKey(w)); };
  try {
    const spec = readJson(path.join(solutionDir, 'spec.json'));
    add((spec.goal || {}).confirmed_words);
    for (const a of Array.isArray(spec.assumptions) ? spec.assumptions : []) add(a && a.confirmed_words);
  } catch { /* no spec yet */ }
  for (const part of PART_NAMES) {
    const sys = readManifest(partDir(solutionDir, part), part);
    for (const fact of Object.values((sys && sys.brand) || {})) add(fact && fact.confirmed_words);
  }
  return out;
}

// Are these words in something the user wrote? Without any record of their
// messages nothing can be checked: that is refused, unless the user switched
// the check off for this project.
function wordsAreTheirs(ctx, words) {
  const trusted = trustedMessages(ctx.rootDir);
  if (ctx.state.accepted_words.includes(wordsKey(words))) return true;
  if (trusted === null) { requireHooks(ctx); return unchecked(ctx); }
  const key = wordsKey(words);
  if (ctx.state.accepted_words.includes(key)) return true;
  if (trusted.problem || !findQuoted(trusted.messages, words, null)) return false;
  ctx.state.accepted_words.push(key);
  return true;
}

function solutions(rootDir) {
  if (!exists(rootDir)) return [];
  return fs.readdirSync(rootDir).filter((d) => exists(path.join(rootDir, d, 'state.json'))).sort();
}

function log(state, event, stage, detail) {
  state.history.push({ at: now(), event, stage, detail: detail || '' });
}

// What the work cost, for the record alone: an agent's run that was handed
// in, and a check code made with how many things it found.
const ranAgent = (ctx, phase, agent, as, more = {}) => noteCost(ctx.solutionDir, { phase, agent, as, ...more });
const ranCheck = (ctx, phase, check, found, more = {}) => noteCost(ctx.solutionDir, { phase, check, found: Number(found) || 0, ...more });
const counted = (verdict, counts) => ({ sent_back: verdict !== 'pass', blocking: counts.blocking, major: counts.major, minor: counts.minor });

function loadSpec(solutionDir) {
  const file = path.join(solutionDir, 'spec.json');
  if (!exists(file)) refuse('spec.json is missing.');
  try { return readJson(file); } catch (e) { refuse(`spec.json is not valid JSON: ${e.message}`); }
}

// A stage of the pipeline this solution is on: the nine phases, or the five
// steps of an import while it is being imported.
function requireStage(ctx, id) {
  const ids = idsOf(ctx.state);
  if (!ids.includes(id)) refuse(`Unknown stage "${id}". ${importing(ctx.state) ? `${ctx.slug} is being imported. Its steps in order` : 'Stages in order'}: ${ids.join(' > ')}.`);
  return stageDef(id);
}

// The one stage that may be worked on now. Everything else is refused.
function requireCurrent(ctx, stageId, verb) {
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
function systemChanges(ctx) {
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

function systemChangedMessage(ctx) {
  const { latest, parts, rules } = systemChanges(ctx);
  const what = parts.flatMap((p) => p.what);
  const on = parts.length ? Math.min(...parts.map((p) => p.lock.version)) : '?';
  const listed = `${what.slice(0, 8).join('; ')}${what.length > 8 ? `; and ${what.length - 8} more` : ''}`;
  const reach = rules
    ? 'Interaction patterns, content rules, the name, the tone or the languages changed, so taking it reruns this solution from the design direction on.'
    : 'Only the look changed, so taking it reruns this solution from the prototype stage on. Its design direction, tasks, wireframes and visual design system stage stand.';
  return `Design system version ${latest} is published. It changes or removes things that ${ctx.slug} was designed against (version ${on}): ${listed}. ${reach} The user decides: "take-version ${ctx.slug} --by <name> --words \"<their reply>\"", or "keep-pin ${ctx.slug} --by <name> --words \"<their reply>\"" to stay on version ${on}. ${ctx.slug} waits until they do.`;
}

function driftMessage(ctx, stageId) {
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

function lockedFiles(rootDir, solutionDir, stageId) {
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
function projectFolder(cwd) {
  if (spawnSync('git', ['rev-parse', '--is-inside-work-tree'], { cwd, encoding: 'utf8' }).status === 0) return cwd;
  let repos = [];
  try { repos = fs.readdirSync(cwd, { withFileTypes: true }).filter((d) => d.isDirectory() && exists(path.join(cwd, d.name, '.git'))).map((d) => path.join(cwd, d.name)); } catch { /* unreadable: stay here */ }
  return repos.length === 1 ? repos[0] : cwd;
}

// ---------- saving ----------
// The work is saved to the project's git repository, when there is one, after
// every command that changes a solution: after every agent's work is handed
// in or recorded, after every sprint, and when the user confirms a phase.
// Each save is one commit of the solution's folder, the shared design system,
// the user's words, and from the build on the code and the tests (never a
// local settings file, a log or a database), pushed to the product's branch.
// A save of work the user has not confirmed says so in its title. A save
// never stops the workshop: when it cannot be made, the reason is one line.
function saveWork(ctx, title, body, { quiet = false, withBuild = false } = {}) {
  // What is saved holds the record of the files no open phase may change, as it stands now.
  settleUntouched(ctx);
  if (switchedOff('ATELIER_COMMIT')) return null;
  const repo = openRepo(ctx.rootDir);
  if (!repo) return quiet ? null : 'Not committed: this project is not a git repository. After "git init", the work is saved by itself: every step, and every confirmed phase.';
  productBranch(ctx.rootDir, repo); // kept in the workspace file, so that it is part of this save
  const { git, rel, project } = repo;
  const whole = [ctx.solutionDir, path.join(ctx.rootDir, DESIGN_SYSTEM_DIRNAME), path.join(ctx.rootDir, WORDS_DIRNAME), path.join(ctx.rootDir, 'profile.md'), path.join(ctx.rootDir, '.gitignore'), path.join(ctx.rootDir, markerOf(ctx.rootDir) || ROOT_MARKER), path.join(ctx.rootDir, WORKSPACE_FILE), path.join(ctx.rootDir, TAKEOVER_FILE), path.join(ctx.rootDir, AWAY_PAGE)].filter((p) => p && exists(p)).map(rel);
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
let pendingSave = null;
function checkpoint(ctx, what) { pendingSave = { ctx, what }; }
function runPendingSave() {
  if (!pendingSave) return;
  const { ctx, what } = pendingSave;
  pendingSave = null;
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
function buildSecrets(ctx) {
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
const SECRET_HELP = 'A secret never lies in the code: the product reads it from its local settings (a .env file, which is never saved, copied or exported) and the release guide names it. Take the file out of the code and test folders. Only if it holds no secret (a public test fixture), the Solution Architect lists it under "not_secrets" in the build plan with the reason, which the user sees before every export.';

const lockDir = (solutionDir, stageId) => path.join(solutionDir, LOCKS_DIRNAME, stageId);

function sealFiles(rootDir, solutionDir, stageId) {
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
function lockDiff(rootDir, solutionDir, stageId) {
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

// ---------- the user's words in the notes ----------
// The notes are the only source of domain facts, so what a note gives as the
// user's own words must be theirs. In a note, a quotation (lines that start
// with ">") is the user speaking, word for word. Each one is looked up in the
// signed record of their messages. One that was found once stays accepted,
// since the record lives on one machine and the notes travel with the
// project. Anything else in a note (what a file they handed over says, a
// summary) is written as plain text and says where it comes from.
const noteKey = (words) => sha256(`note\n${plainWords(words)}`);
function noteQuotes(solutionDir) {
  const out = [];
  const dir = path.join(solutionDir, 'notes');
  for (const file of listFiles(dir).filter((f) => /\.(md|markdown|txt)$/i.test(f))) {
    let text;
    try { text = fs.readFileSync(file, 'utf8'); } catch { continue; }
    let block = [];
    const close = () => { const words = block.join('\n').trim(); if (plainWords(words)) out.push({ rel: path.relative(solutionDir, file).split(path.sep).join('/'), words }); block = []; };
    for (const line of text.split(/\r?\n/)) { const m = line.match(/^\s{0,3}>\s?(.*)$/); if (m) block.push(m[1]); else if (block.length) close(); }
    if (block.length) close();
  }
  return out;
}
function notesProblems(ctx) {
  const quotes = noteQuotes(ctx.solutionDir);
  // A solution from before the notes were checked keeps the quotations it holds.
  if (!Array.isArray(ctx.state.accepted_notes)) { ctx.state.accepted_notes = quotes.map((q) => noteKey(q.words)); return []; }
  const fresh = quotes.filter((q) => !ctx.state.accepted_notes.includes(noteKey(q.words)));
  if (!fresh.length) return [];
  const trusted = trustedMessages(ctx.rootDir);
  if (trusted === null) { requireHooks(ctx); if (unchecked(ctx)) { for (const q of fresh) ctx.state.accepted_notes.push(noteKey(q.words)); return []; } }
  const messages = trusted && !trusted.problem ? trusted.messages : [];
  const problems = [];
  for (const q of fresh) {
    if (findQuoted(messages, q.words, null)) ctx.state.accepted_notes.push(noteKey(q.words));
    else problems.push(`${q.rel} quotes the user with words that are in no message of theirs: "${q.words.replace(/\s+/g, ' ').slice(0, 140)}${q.words.length > 140 ? '…' : ''}"`);
  }
  return problems;
}
const notesHelp = (rootDir) => `In notes/, a quotation (lines that start with ">") is the user's own words, copied from their message without a change: the orchestrator copies it with quote <slug> --message <n> --to notes/<file>.md, so nobody types it again. ${path.basename(rootDir)}/${WORDS_DIRNAME}/ holds every message word for word, with its number. What is not their own words (what a file they handed over says, a summary of a call) is written as plain text that names where it comes from.`;

// ---------- domain questions ----------
// Makers and auditors raise questions only the user can answer, in their
// reports. The orchestrator keeps each one open until the user's answer is
// recorded, and a stage cannot be confirmed while one is open.

function domainQuestionsIn(text) {
  const after = text.split(/^##[ \t]+Domain questions[ \t]*$/mi)[1];
  if (after === undefined) return '';
  const body = after.split(/^#{1,2}[ \t]+\S/m)[0].trim();
  const plain = body.replace(/^[\s>*\-"'“”_.]+/, '').trim();
  if (!plain || (plain.length < 120 && /^(none|no questions?|nothing|n\/a|aucune?)\b/i.test(plain))) return '';
  return body;
}

function registerQuestions(ctx, stageId, from, reportRel, text) {
  const body = domainQuestionsIn(text);
  if (!body) return null;
  const list = ctx.state.questions || (ctx.state.questions = []);
  const round = ctx.state.stages[stageId].round;
  if (list.some((q) => q.report === reportRel && q.round === round && q.stage === stageId)) return null;
  const id = `DQ-${String(list.length + 1).padStart(2, '0')}`;
  list.push({ id, stage: stageId, round, from, report: reportRel, text: body.replace(/\s+/g, ' ').slice(0, 600), at: now(), turn: readTurn(ctx.rootDir), status: 'open' });
  log(ctx.state, 'question', stageId, `${id} from ${from} (${reportRel})`);
  return id;
}

const openQuestions = (state) => (state.questions || []).filter((q) => q.status === 'open');

function questionsNote(ctx) {
  const open = openQuestions(ctx.state);
  if (!open.length) return '';
  const proposed = open.filter((q) => q.proposal);
  const ask = open.filter((q) => !q.proposal);
  const waits = proposed.length ? `\nQuestions the ${roleTitle(QUESTION_CHECKER)} judges before they close:\n${proposed.map((q) => `  ${proposalLine(q).replace('<slug>', ctx.slug)}`).join('\n')}` : '';
  if (!ask.length) return waits;
  return `${waits}\nOpen domain questions (no stage can be confirmed while one is open). Put each to the user in plain words, end your turn, then record their reply with: answer ${ctx.slug} <id> --by <name> --words "<their reply, word for word>"\n${ask.map((q) => `  ${q.id}${q.for_user ? ` (the ${roleTitle(QUESTION_CHECKER)} says it needs the user: ${q.for_user.report})` : ''} from ${q.from} at ${q.stage} (${q.report}): ${q.text.slice(0, 240)}${q.text.length > 240 ? '…' : ''}`).join('\n')}`;
}

// A question closed without the user: the Product Manager proposes it, and a
// fresh Domain Expert, who did not propose it, agrees or does not.
const QUESTION_CHECKER = 'domain-guardian';
const questionReport = (q) => `reports/questions/${q.id}-r${q.proposal.n}.md`;
const proposalLine = (q) => `${q.id}: the ${LEAD_ROLE} proposes to close it without the user, because ${q.proposal.why.replace(/[.\s]+$/, '')}. Dispatch a fresh ${who(QUESTION_CHECKER)} with the question, that reason and the report that raised it (${q.report}). It writes ${questionReport(q)}: first line "# Question ${q.id} by ${QUESTION_CHECKER}, round ${q.proposal.n}", then "Verdict: agree" or "Verdict: disagree", then why, from the spec and the user's own words. Then: answer <slug> ${q.id} --checked`;
function checkSettled(ctx, q) {
  if (!q.proposal) refuse(`Nothing was proposed for ${q.id}. A question that needs nothing from the user is closed in two steps: answer ${ctx.slug} ${q.id} --settled "<why>", then the ${roleTitle(QUESTION_CHECKER)} agrees.`);
  const rel = questionReport(q);
  const file = path.join(ctx.solutionDir, rel);
  if (!exists(file) || fs.statSync(file).size < MIN_REPORT_BYTES) refuse(`${rel} is not there, or too short to be a judgement. ${proposalLine(q).replace('<slug>', ctx.slug)}`);
  const text = fs.readFileSync(file, 'utf8');
  const heading = (text.split(/\r?\n/).find((l) => /^#\s/.test(l)) || '');
  if (!namesId(q.id, heading) || !new RegExp(`\\bby\\s+(?:atelier:)?${QUESTION_CHECKER}\\b`, 'i').test(heading) || !new RegExp(`\\bround\\s+${q.proposal.n}\\b`, 'i').test(heading)) refuse(`${rel} does not open with "# Question ${q.id} by ${QUESTION_CHECKER}, round ${q.proposal.n}". Only the ${roleTitle(QUESTION_CHECKER)}'s own report on this proposal counts.`);
  const verdicts = [...text.matchAll(/^[ \t]*(?:\*\*)?Verdict:(?:\*\*)?[ \t]*(agree|disagree)\b/gmi)].map((m) => m[1].toLowerCase());
  if (verdicts.length !== 1) refuse(`${rel} holds ${verdicts.length ? 'more than one verdict' : 'no line "Verdict: agree" or "Verdict: disagree"'}. The ${roleTitle(QUESTION_CHECKER)} corrects its report. Nobody else edits it.`);
  keepReport(ctx, rel);
  ranAgent(ctx, q.stage, QUESTION_CHECKER, 'checker', { where: q.id, ...counted(verdicts[0] === 'agree' ? 'pass' : 'fail', { blocking: 0, major: 0, minor: 0 }) });
  if (verdicts[0] === 'agree') {
    Object.assign(q, { status: 'settled', reason: q.proposal.why, checked: { by: QUESTION_CHECKER, report: rel, at: now() }, closed_at: now() });
    delete q.proposal;
    log(ctx.state, 'question-settled', q.stage, `${q.id}: ${q.reason} (${QUESTION_CHECKER} agrees, ${rel})`);
    return true;
  }
  q.for_user = { report: rel, at: now(), proposed: q.proposal.why };
  delete q.proposal;
  log(ctx.state, 'question-kept', q.stage, `${q.id}: ${QUESTION_CHECKER} does not agree that it needs nothing from the user (${rel})`);
  return false;
}

// The user's words, put into a file by the orchestrator and not typed again.
const quoted = (text) => String(text).trim().split(/\r?\n/).map((l) => `> ${l}`.trimEnd()).join('\n');
function writeNote(ctx, rel, heading, message, only = null) {
  const file = path.resolve(ctx.solutionDir, 'notes', rel.replace(/^notes\//, ''));
  if (!isInside(path.join(ctx.solutionDir, 'notes'), file) || !/\.md$/i.test(file)) refuse(`"${rel}" is not a note. The user's words go into a .md file in the solution's notes/ folder.`);
  const words = only === null ? message.text.trim() : only;
  const before = exists(file) ? `${fs.readFileSync(file, 'utf8').trimEnd()}\n\n` : `# ${path.basename(file, '.md')}\n\n`;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  writeFileAtomic(file, `${before}## ${heading}\n\nMessage ${message.turn}, ${String(message.at).slice(0, 16).replace('T', ' ')} UTC\n\n${quoted(words)}\n`);
  if (Array.isArray(ctx.state.accepted_notes)) ctx.state.accepted_notes.push(noteKey(words));
  return path.relative(ctx.solutionDir, file).split(path.sep).join('/');
}

// ---------- sprints ----------
// Development and Testing runs in sprints, one per slice of the confirmed
// build plan, in the plan's order. The Software Engineer builds one slice,
// the QA Engineer and the Senior Software Engineer check it, and a fail is
// fixed before the next slice starts. The user gets a note after every sprint
// and confirms nothing until the last one has passed and every auditor of the
// phase has checked the whole product.

const sprintDir = (id) => `reports/build/sprints/${id}`;

function sprintBoard(ctx) {
  const plan = loadBuildPlan(ctx.solutionDir) || {};
  // The code of a product that was imported counts as built: its slice, marked
  // as found, is never built again. Only what a change adds gets a sprint.
  const slices = (Array.isArray(plan.slices) ? plan.slices : []).filter((x) => x && typeof x === 'object' && /^SL-\d{2,}$/.test(String(x.id || '')) && !x.as_found);
  const st = ctx.state.stages.build;
  const kept = st.sprints && typeof st.sprints === 'object' ? st.sprints : {};
  const rows = slices.map((x, i) => {
    const rec = kept[x.id] || {};
    return { n: i + 1, id: x.id, name: String(x.name || ''), places: placesOf(x), fails: rec.fails || 0, covers: Array.isArray(x.covers) ? x.covers.filter((c) => typeof c === 'string') : [], done_when: String(x.done_when || ''), status: rec.status || 'pending', round: rec.round || 0, checks: rec.checks || [], digest: rec.digest || null, submitted_at: rec.submitted_at || null, passed_at: rec.passed_at || null, last_failure: rec.last_failure || null };
  });
  return { rows, total: rows.length, passed: rows.filter((r) => r.status === 'passed').length, current: rows.find((r) => r.status !== 'passed') || null };
}

const sprintLabel = (b, row) => `Sprint ${row.n} of ${b.total} (slice ${row.id}${row.name ? ` "${row.name}"` : ''})`;

function sprintRecord(ctx, id) {
  const st = ctx.state.stages.build;
  if (!st.sprints || typeof st.sprints !== 'object') st.sprints = {};
  if (!st.sprints[id]) st.sprints[id] = { status: 'pending', round: 0, checks: [] };
  return st.sprints[id];
}

// What a slice must show before it passes: its system rules, transitions and
// exceptions in code and in tests, and for the QA Engineer a proving test each.
function sliceDuties(ctx, row) {
  const trace = traceReport(ctx);
  const mine = new Set(row.covers);
  const gaps = Object.fromEntries(Object.entries(trace.gaps.build).filter(([name]) => name !== 'messages_not_in_code').map(([name, list]) => [name, list.filter((id) => mine.has(id))]));
  return { gaps, mustProve: trace.must_prove.filter((id) => mine.has(id)) };
}

function requireSprint(ctx, verb) {
  requireCurrent(ctx, 'build', verb);
  const st = ctx.state.stages.build;
  if (st.status !== 'in_progress') refuse(`Stage "build" is ${st.status.replace('_', ' ')}. Sprints run while it is in progress.`);
  const board = sprintBoard(ctx);
  if (!board.total) refuse('The confirmed build plan lists no slice, so there is no sprint to run.');
  if (!board.current) refuse(`Every sprint has passed. Run: submit ${ctx.slug} build`);
  return { st, board, row: board.current };
}

function sprintSubmit(ctx) {
  const { board, row } = requireSprint(ctx, 'run a sprint');
  requireStandards(ctx);
  // Nothing is generated into folders that hold no work yet.
  if (!currentDigest(ctx.rootDir, ctx.solutionDir, 'build')) refuse('The code and test folders of the build plan hold no files yet, so there is no sprint to hand in.');
  const wrote = writeGenerated(ctx, 'build');
  const digest = currentDigest(ctx.rootDir, ctx.solutionDir, 'build');
  if (row.status === 'checking' && digest === row.digest) refuse(`${sprintLabel(board, row)} is already handed in and waits for its checks: ${whoAll(SPRINT_CHECKERS.filter((a) => !row.checks.some((c) => c.agent === a)))}.`);
  if (row.status === 'building' && row.last_failure && digest === row.digest) refuse(`Nothing in the code or the tests changed since ${sprintLabel(board, row)} failed its check (${row.last_failure.reports.join(', ')}). The ${who('builder')} fixes the findings first.`);
  const secrets = buildSecrets(ctx);
  if (secrets.length) refuse(`The sprint cannot be handed in: ${secrets.length > 1 ? 'these files look' : 'this file looks'} like a secret.\n- ${secretLines(secrets).join('\n- ')}\n${SECRET_HELP}`);
  const rec = sprintRecord(ctx, row.id);
  const round = rec.round + 1;
  const report = `${sprintDir(row.id)}/builder-r${round}.md`;
  const reportFile = path.join(ctx.solutionDir, report);
  if (!exists(reportFile) || fs.statSync(reportFile).size < MIN_REPORT_BYTES) refuse(`${sprintLabel(board, row)} cannot be handed in without the ${roleTitle('builder')}'s sprint report, ${report}. Its "For the user" section says what works now and how to try it: the user's note after the sprint is made from it.`);
  const lackingElse = whatElseProblem(fs.readFileSync(reportFile, 'utf8'));
  if (lackingElse) refuse(`Report ${report} is not complete: ${lackingElse}`);
  // How each rule of the slice is broken on purpose is written before its tests are.
  const how = checkBreaks(path.dirname(ctx.rootDir), loadBuildPlan(ctx.solutionDir) || {}, sliceDuties(ctx, row).mustProve);
  ranCheck(ctx, 'build', 'how each rule is broken is written down', how.problems.length, { where: row.id });
  if (how.problems.length) refuse(`${sprintLabel(board, row)} cannot be handed in: the ${roleTitle('builder')} says how each rule of the slice is broken on purpose, so that the orchestrator can check that its test then fails.\n${listed(how.problems)}\n${BREAKS_HELP}`);
  // The interface code is read last: it is what the checkers would otherwise be sent to find.
  const source = conformSource(ctx, 'build', placesUpTo(ctx, row));
  if (source.applies) ranCheck(ctx, 'build', 'interface code against the design system', source.problems.length, { where: row.id });
  if (source.problems.length) refuse(`${sprintLabel(board, row)} cannot be handed in: the interface code does not follow the design system.\n${listed(source.problems)}\nA value, a component or a variant that is lacking is added to the design system by the ${who('design-lead')}, never worked around.`);
  Object.assign(rec, { status: 'checking', round, digest, submitted_at: now(), checks: [] });
  ranAgent(ctx, 'build', 'builder', 'maker', { where: row.id, round });
  log(ctx.state, 'sprint-submitted', 'build', `${row.id}, round ${round}`);
  const asked = registerQuestions(ctx, 'build', 'builder', report, fs.readFileSync(reportFile, 'utf8'));
  saveState(ctx.solutionDir, ctx.state);
  const brief = writeBrief(ctx, 'build', { digest, round, sprint: row });
  checkpoint(ctx, `phase 8 build, sprint ${row.n} of ${board.total} (${row.id}) built, round ${round}`);
  for (const label of wrote) console.log(`Wrote ${label} from the design system, the message wording and the settings.`);
  if (source.applies) console.log('The orchestrator read the interface code against the design system: every look value is a token, and each component is built once.');
  console.log(`${sprintLabel(board, row)} is handed in (round ${round}, hand-in ${handInMark(digest)}). Give each checker that fingerprint and the orchestrator's brief, ${brief}. First dispatch a fresh ${who('tester')} for this slice: it writes its tests, each named with the id it proves, and how every place of the slice is opened. When its check is recorded, the orchestrator runs those tests itself and opens every place; then dispatch a fresh ${who('code-reviewer')}, who reviews the code and the ${roleTitle('tester')}'s tests. Record each with: sprint ${ctx.slug} check --agent <name> --report ${sprintDir(row.id)}/<name>-r${round}.md`);
  if (asked) console.log(`The ${roleTitle('builder')} raised domain questions in ${report}, kept as ${asked}. They go to the user, and no phase can be confirmed while one is open.`);
}

function sprintCheck(ctx, opt) {
  const { board, row } = requireSprint(ctx, 'be checked');
  if (row.status !== 'checking') refuse(`${sprintLabel(board, row)} is not handed in yet. The ${who('builder')} builds the slice, then: sprint ${ctx.slug} submit`);
  const rec = sprintRecord(ctx, row.id);
  const agent = String(opt.agent || '').replace(/^atelier:/, '');
  if (!SPRINT_CHECKERS.includes(agent)) refuse(`"${agent}" does not check a sprint. A sprint is checked by: ${whoAll(SPRINT_CHECKERS)}. The other auditors of the phase check the whole product after the last sprint.`);
  if (typeof opt.report !== 'string') refuse('A sprint check needs --report <file>: the checker\'s written report.');
  const reportPath = path.resolve(ctx.solutionDir, opt.report);
  const reportRel = path.relative(ctx.solutionDir, reportPath).split(path.sep).join('/');
  if (!isInside(path.join(ctx.solutionDir, sprintDir(row.id)), reportPath) || !exists(reportPath) || fs.statSync(reportPath).size < MIN_REPORT_BYTES) refuse(`Report ${opt.report} must be a real report saved under ${sprintDir(row.id)}/ in the solution folder.`);
  const text = fs.readFileSync(reportPath, 'utf8');
  const read = readAuditReport(text);
  if (read.problems.length) refuse(`Report ${opt.report} cannot be read as an audit: ${read.problems.join('; ')}. The checker (${agent}) corrects its report. Nobody else edits it.`);
  const lackingElse = whatElseProblem(text);
  if (lackingElse) refuse(`Report ${opt.report} is not complete: ${lackingElse} The checker (${agent}) completes its report. Nobody else edits it.`);
  if (read.round !== rec.round) refuse(`Report ${opt.report} says it is of round ${read.round ?? '(none)'}, and this hand-in of the sprint is round ${rec.round}. Each round is checked afresh and gets its own report: "# Build sprint ${row.id} audit by ${agent}, round ${rec.round}".`);
  if (read.agent !== agent) refuse(`Report ${opt.report} says it was written by "${read.agent}", not by "${agent}". Each check is recorded from the checker's own report.`);
  const heading = text.split(/\r?\n/).find((line) => /^#\s/.test(line)) || '';
  if (!new RegExp(`\\b${row.id}\\b`).test(heading)) refuse(`Report ${opt.report} does not name the slice in its first heading. It reads "# Build sprint ${row.id} audit by ${agent}, round ${rec.round}".`);
  for (const key of ['blocking', 'major', 'minor']) {
    if (read.listed[key] !== read.counts[key]) refuse(`Report ${opt.report} states ${read.counts[key]} ${key} finding(s) but lists ${read.listed[key]} under headings like "### F-1 (${key}) title". The checker (${agent}) makes the two agree.`);
  }
  if (currentDigest(ctx.rootDir, ctx.solutionDir, 'build') !== rec.digest) refuse(`The code changed after ${sprintLabel(board, row)} was handed in. Run: sprint ${ctx.slug} submit again, and both checkers check what is there now.`);
  // The Senior Software Engineer reviews the QA Engineer's tests too, so it comes second.
  if (agent === 'code-reviewer' && !rec.checks.some((c) => c.agent === 'tester')) refuse(`The ${roleTitle('code-reviewer')} checks a sprint after the ${roleTitle('tester')}: it reviews the code and the tests the ${roleTitle('tester')} wrote, with the result of the orchestrator's own run of them (${sprintDir(row.id)}/run-r${rec.round}.json). Record the ${roleTitle('tester')}'s check first.`);
  if (agent === 'code-reviewer') { const lack = testsReviewProblem(text, sprintLeft(ctx, row, rec)); if (lack) refuse(`Report ${opt.report} is not complete: ${lack} The checker (${agent}) completes its report. Nobody else edits it.`); }
  const prior = rec.checks.find((c) => c.agent === agent);
  if (prior) refuse(`${agent} already reported on this round of the sprint: ${prior.verdict}, in ${prior.report}. The first verdict of a round stands. A fail is answered by a fix and a new round, never by a second report.`);
  const counts = read.counts;
  let verdict = read.verdict;
  let target = null;
  if (verdict === 'upstream') {
    if (!read.target) refuse(`Report ${opt.report} gives an upstream verdict without naming the stage: "Verdict: upstream (target: <stage>)".`);
    target = requireStage(ctx, read.target);
    if (target.id === 'build') { verdict = 'fail'; target = null; }
  }
  if (verdict === 'pass') {
    if (counts.blocking || counts.major) refuse(`A pass with ${counts.blocking} blocking and ${counts.major} major finding(s) is not a pass. The verdict is fail, or upstream if an earlier stage must change.`);
    const duties = sliceDuties(ctx, row);
    ranCheck(ctx, 'build', 'ids of the spec left out', countGaps(duties.gaps), { where: row.id });
    if (countGaps(duties.gaps)) refuse(`The sprint cannot pass while what its slice covers is not traceable in code and tests:\n${formatGaps(duties.gaps)}\nEach id appears in the code and in a test, or the confirmed build plan lists it under not_in_code with a reason.`);
    const apart = extensionsProblems(ctx);
    if (apart.length) refuse(`The sprint cannot pass while an extension does not stand apart from the shared code:\n- ${apart.join('\n- ')}`);
    if (agent === 'tester') {
      const { problems: off, more } = sprintRun(ctx, row, rec, duties.mustProve, placesUpTo(ctx, row));
      if (more) {
        console.log(`MORE TO RUN: the tests pass, and ${more} rule(s) of this slice are still to be broken on purpose. Each call stops after about ${Math.round(proveBudget() / 60)} minutes so that no command runs too long, and keeps what it has. The check is not recorded yet. Run the same command again now.`);
        process.exitCode = 1;
        return;
      }
      if (off.length) refuse(`The ${roleTitle('tester')}'s pass cannot be recorded. The orchestrator ran the tests itself in a clean copy${conforms(ctx) ? ' and opened every place built so far' : ''}, and (${sprintDir(row.id)}/run-r${rec.round}.json):\n${listed(off)}\nIf a test or the way a place is opened is at fault, the ${roleTitle('tester')} corrects it and its check is recorded again. If the product is, its verdict is fail.`);
    }
  } else if (!counts.blocking && !counts.major) {
    refuse(`A ${verdict} verdict names at least one blocking or major finding.`);
  }
  const entry = { agent, verdict, ...counts, report: reportRel, summary: read.titles.slice(0, 3).join('; ') || (verdict === 'pass' ? 'no blocking or major finding' : 'see the report'), at: now(), round: rec.round };
  if (target) entry.target = target.id;
  rec.checks.push(entry);
  keepReport(ctx, reportRel);
  ranAgent(ctx, 'build', agent, 'checker', { where: row.id, round: rec.round, ...counted(verdict, counts) });
  log(ctx.state, `sprint-check-${verdict}`, 'build', `${row.id} ${agent}: ${entry.summary}`);
  const asked = registerQuestions(ctx, 'build', agent, reportRel, text);
  if (asked) console.log(`${agent} raised domain questions in ${reportRel}, kept as ${asked}. They go to the user, and no phase can be confirmed while one is open.`);
  const waiting = SPRINT_CHECKERS.filter((a) => !rec.checks.some((c) => c.agent === a));
  const saved = (what) => { saveState(ctx.solutionDir, ctx.state); checkpoint(ctx, `phase 8 build, sprint ${row.n} of ${board.total} (${row.id}) ${what}`); };
  if (waiting.length) {
    saved(`checked by ${agent}: ${verdict}`);
    console.log(`Recorded: ${agent} says ${verdict}.${agent === 'tester' && verdict === 'pass' ? ` The orchestrator ran its tests in a clean copy: they pass, and each id of the slice is proven by a test named with it (${sprintDir(row.id)}/run-r${rec.round}.json). ${brokenLine((readRunOf(ctx, row, rec).held || []).length, sprintLeft(ctx, row, rec))}` : ''} Still to report: ${whoAll(waiting)}.`);
    return;
  }
  const ups = rec.checks.filter((c) => c.verdict === 'upstream');
  const fails = rec.checks.filter((c) => c.verdict === 'fail');
  if (ups.length) {
    const earliest = ups.reduce((best, c) => (stageIndex(c.target) < stageIndex(best.target) ? c : best), ups[0]);
    const reason = [...ups, ...fails].map((c) => `${c.agent} at sprint ${row.id}: ${c.summary} (see ${c.report})`).join(' | ');
    const rerun = reopenFrom(ctx, earliest.target, reason, ups.map((c) => c.agent).join(', '));
    saved('found an earlier phase must change');
    console.log(`Upstream change needed. Stage "${earliest.target}" is reopened. ${rerunLine(ctx, rerun)}`);
    console.log(`Reports for the maker of "${earliest.target}": ${[...ups, ...fails].map((c) => c.report).join(', ')}`);
    return;
  }
  if (fails.length) {
    rec.status = 'building';
    rec.fails = (rec.fails || 0) + 1;
    rec.last_failure = { round: rec.round, reports: fails.map((c) => c.report), summary: fails.map((c) => `${c.agent}: ${c.summary}`).join(' | ') };
    saved('failed its check');
    console.log(`${sprintLabel(board, row)} failed its check. The ${who('builder')} fixes the findings in ${rec.last_failure.reports.join(', ')} before any other slice is touched, then: sprint ${ctx.slug} submit. Both checkers check the fix.`);
    if (rec.round >= MAX_ROUNDS_BEFORE_ESCALATION) console.log(`This sprint has now failed ${rec.round} time(s). Tell the user plainly what keeps failing, then carry on unless they decide otherwise.`);
    return;
  }
  rec.status = 'passed';
  rec.passed_at = now();
  log(ctx.state, 'sprint-passed', 'build', `${row.id}, round ${rec.round}`);
  saveState(ctx.solutionDir, ctx.state);
  const page = writeReview(ctx, 'build');
  checkpoint(ctx, `phase 8 build, sprint ${row.n} of ${board.total} (${row.id}) passed`);
  const after = sprintBoard(ctx);
  console.log(`${sprintLabel(board, row)} passed: ${after.passed} of ${after.total} sprints done.`);
  const synced = syncRunFolder(ctx, `sprint ${row.n} of ${board.total}, not confirmed yet`);
  if (synced) console.log(synced);
  let run = {};
  try { run = readJson(path.join(ctx.solutionDir, sprintDir(row.id), `run-r${rec.round}.json`)); } catch { /* no run on record */ }
  const tryIt = run.walks && run.walks.followed.length ? ` How to try it is not yours to write: the orchestrator followed ${run.walks.followed.length} of the ${run.walks.of} walk(s) of the guidebook on the product (${run.walks.followed.join(', ')}), and the guidebook now gives their steps on the product, with a picture of each. Name those walks and say the guidebook is the first tab of that page.` : '';
  console.log(`Tell the user now, in a short note that asks for nothing: what works now, from the "For the user" section of ${sprintDir(row.id)}/builder-r${rec.round}.md${page.rel ? `, and that the review page shows it with the tests that prove each rule: ${page.rel}` : ''}.${tryIt} Do not wait for a reply: ${after.current ? `the next sprint starts by itself. Next: ${sprintLabel(after, after.current)}.` : `every sprint has passed. Next: submit ${ctx.slug} build, and every auditor of the phase checks the whole product once.`}`);
}

// ---------- the guidebook ----------
// One set of walks, written in phase 1, that each later phase adds a layer
// to (guidebook.mjs). The orchestrator holds every layer to the one before
// it, follows the routes of phases 6 and 8 itself, and keeps the user's marks.
// A product begun before the guidebook existed has none until it is caught
// up: nothing here is asked of it before that.
function guideSpec(ctx) { try { return loadSpec(ctx.solutionDir); } catch { return null; } }
function guidebookOn(ctx) {
  if (importing(ctx.state)) return false;
  if (G.hasWalks(ctx.solutionDir)) return true;
  const spec = guideSpec(ctx);
  return Boolean(spec && Number(spec.workshop_spec) >= 4);
}
const guideMarks = (ctx) => (ctx.state.guidebook && ctx.state.guidebook.marks) || {};
function guideBook(ctx) {
  const spec = guideSpec(ctx);
  return spec && !importing(ctx.state) ? G.readGuidebook(ctx.rootDir, ctx.solutionDir, spec) : null;
}
// Where a walk stands, by the phase that added its last layer.
function walkLabel(ctx, w) {
  const st = ctx.state.stages[w.level] || {};
  const n = stageIndex(w.level) + 1;
  if (st.status === 'confirmed') return { text: `confirmed in phase ${n}`, cls: 'passed' };
  if (st.status === 'ready') return { text: `phase ${n}: passed by the auditors, waits for you`, cls: 'checking' };
  if (st.status === 'submitted') return { text: `phase ${n}: with the auditors`, cls: '' };
  return { text: `phase ${n}: being worked on`, cls: 'building' };
}
const GUIDE_NOTES = {
  'design-direction': 'What is decided here is how the product behaves and speaks everywhere: under each refusal and exception below is what the product must tell the person, from the message catalogue of this phase.',
  'visual-system': 'What is decided here is the look. The walks stay as they are; they are followed again, with this look, in the prototype.',
  architecture: 'What is decided here is how the product is built. The walks stay as they are; each sprint of the next phase is checked by following them on the product.',
  rollout: 'What is decided here is how the product reaches its people. Their guides name the walks below.',
};
function guidebookPart(ctx, stageId = null) {
  const book = guideBook(ctx);
  if (!book) return null;
  const html = G.guidebookHtml({ solutionDir: ctx.solutionDir, slug: ctx.slug, name: ctx.state.name || ctx.slug, book, marks: guideMarks(ctx), stageId, labelOf: (w) => walkLabel(ctx, w), note: stageId ? GUIDE_NOTES[stageId] || '' : '' });
  return { book, html, style: G.GUIDE_STYLE, script: G.GUIDE_SCRIPT };
}
function writeGuidebook(ctx) {
  const part = guidebookPart(ctx);
  if (!part) return null;
  const file = path.join(ctx.solutionDir, G.GUIDE_PAGE);
  writeFileAtomic(file, G.guidebookPage({ name: ctx.state.name || ctx.slug, html: part.html, pageStyle: REVIEW_STYLE }));
  return { book: part.book, rel: path.relative(path.dirname(ctx.rootDir), file).split(path.sep).join('/') };
}
// What the Product Manager tells the user to check, written by code.
function guideLines(ctx, book) {
  const stand = new Map(G.standing(book, guideMarks(ctx)).map((s) => [s.id, s]));
  const short = G.shortRoute(book);
  const lines = G.ordered(book).map((w) => {
    const s = stand.get(w.walk.id);
    const mark = !s.mark ? 'not checked' : s.current ? (s.mark === 'works' ? 'works' : `WRONG${s.m.comment ? `: "${s.m.comment}"` : ''}`) : `${s.mark === 'works' ? 'works' : 'WRONG'}, and changed since they checked`;
    return `  ${w.walk.id}  ${String(w.walk.name).trim()}  [${walkLabel(ctx, w).text}; ${mark}]${short.includes(w.walk.id) ? '  (ten-minute route)' : ''}`;
  });
  const c = G.checkedCount(book, guideMarks(ctx));
  return { lines, short, count: c };
}
function guideHint(ctx) {
  if (!guidebookOn(ctx)) return '';
  const book = guideBook(ctx);
  if (!book) return '';
  const { short, count } = guideLines(ctx, book);
  return `\nThe first tab of the review page is the guidebook: ${book.walks.length} walk(s) the user can follow to check this phase, ${count.checked} of them marked as working so far. Tell them to start there, and that with ten minutes the route is ${short.join(', ')}. They mark each walk, press "Copy my results" and paste them into the chat; then run: guidebook ${ctx.slug} record. A walk they mark as wrong blocks the confirmation until it is put right.`;
}

// The layer a phase adds, checked against the layers before it.
// Returns { due, checks: [{ name, problems, help }], notes }.
function guideLayer(ctx, stageId, { catchUp = false } = {}) {
  const out = { due: false, checks: [], notes: [] };
  if (!guidebookOn(ctx) || !G.LAYER_STAGES.includes(stageId)) return out;
  const spec = loadSpec(ctx.solutionDir);
  const answers = interfaceAnswers(ctx.solutionDir);
  if (stageId === 'spec') {
    out.due = true;
    if (Number(spec.workshop_spec) >= 4) out.checks.push({ name: 'where each statement comes from', problems: G.originProblems(spec, noteQuotes(ctx.solutionDir)), help: G.ORIGIN_HELP });
    out.checks.push({ name: 'the walks against the process', problems: G.walksProblems(spec, G.readWalks(ctx.solutionDir)), help: G.WALKS_HELP });
    return out;
  }
  const walks = G.readWalks(ctx.solutionDir);
  const before = walks.problem ? [walks.problem] : G.walksProblems(spec, walks);
  if (before.length) { out.due = true; out.checks.push({ name: 'the walks against the process', problems: [`The walks of phase 1 do not hold, so nothing can be added to them: ${before[0]}${before.length > 1 ? ` (and ${before.length - 1} more)` : ''}`], help: `A product begun before the guidebook gets its walks with: guidebook ${ctx.slug} open spec` }); return out; }
  if (stageId === 'tasks') {
    out.due = true;
    const tasks = G.readTasks(ctx.solutionDir);
    const problems = G.tasksProblems(spec, walks, tasks);
    if (!problems.length && catchUp) {
      // The tasks the user confirmed stay as they read: the new file names the same tasks.
      let doc = '';
      try { doc = fs.readFileSync(path.join(ctx.solutionDir, G.TASKS_DOC), 'utf8'); } catch { /* compared with nothing */ }
      const inDoc = [...new Set([...doc.matchAll(/^#{1,4}\s+(TK-\d{2,})\b/gm)].map((m) => m[1]))].sort();
      const inFile = tasks.tasks.map((t) => t.id).sort();
      if (inDoc.length && JSON.stringify(inDoc) !== JSON.stringify(inFile)) problems.push(`${G.TASKS_DOC}, which the user confirmed, holds the tasks ${inDoc.join(', ')}, and ${G.TASKS_FILE} holds ${inFile.join(', ')}. Catching up adds the steps of the same tasks; it does not change them.`);
    }
    out.checks.push({ name: 'the task steps against the walks', problems, help: G.TASKS_HELP });
    return out;
  }
  const tasks = exists(path.join(ctx.solutionDir, G.TASKS_FILE)) ? G.readTasks(ctx.solutionDir) : null;
  if (!tasks) { out.notes.push(`The guidebook of ${ctx.slug} stops at the story of each walk: its tasks were confirmed before task steps were written down. To take it further: guidebook ${ctx.slug} open tasks`); return out; }
  if (tasks.problem) { out.due = true; out.checks.push({ name: 'the task steps against the walks', problems: [tasks.problem], help: G.TASKS_HELP }); return out; }
  if (stageId === 'wireframes') {
    if (!answers.phases.wireframes.applies) return out;
    out.due = true;
    out.checks.push({ name: 'where each task step happens', problems: G.placesProblems(ctx.solutionDir, spec, walks, tasks.tasks, G.readPlaces(ctx.solutionDir)), help: G.PLACES_HELP });
    return out;
  }
  if (stageId === 'prototype') {
    if (!answers.phases.prototype.applies) return out;
    out.due = true;
    const followed = followWalks(ctx, 'prototype', { cwd: ctx.solutionDir, complete: true });
    out.checks.push({ name: 'every walk followed in the prototype', problems: followed.problems, help: followed.followed ? `The ${roleTitle('ui-designer')} corrects the prototype or the route. What must show after a step comes from the wireframes: if that is what is wrong, it is phase 4 that changes.` : G.ROUTE_HELP });
    if (followed.followed && !followed.problems.length) out.notes.push(`The orchestrator followed every walk through the prototype itself (${followed.count} walk(s)${followed.sizes ? `, at ${followed.sizes} window size(s)` : ''}): after each step it found the place, the state and the message the wireframes name. The instructions in the guidebook are written from what it found.`);
    return out;
  }
  return out;
}
function guideGate(ctx, stageId, opts) {
  const layer = guideLayer(ctx, stageId, opts);
  for (const check of layer.checks) {
    ranCheck(ctx, stageId, `guidebook: ${check.name}`, check.problems.length);
    if (check.problems.length) refuse(`The guidebook cannot take the layer of "${stageId}" (${check.name}):\n${listed(check.problems)}\n${check.help}`);
  }
  return layer;
}
// Follows the routes of a level. complete: every walk must have its route.
function followWalks(ctx, level, { cwd, complete, where = null }) {
  const none = { applies: false, followed: false, problems: [], count: 0 };
  if (!guidebookOn(ctx) || !exists(path.join(ctx.solutionDir, G.TASKS_FILE))) return none;
  const spec = loadSpec(ctx.solutionDir);
  const walks = G.readWalks(ctx.solutionDir);
  const tasks = G.readTasks(ctx.solutionDir);
  if (walks.problem || tasks.problem) return { ...none, applies: true, problems: [walks.problem || tasks.problem] };
  const all = G.resolveAll(spec, walks, tasks.tasks).filter((r) => r.human_steps.length);
  if (!all.length) return none;
  const plan = loadBuildPlan(ctx.solutionDir) || {};
  const rel = level === 'prototype' ? G.PROTOTYPE_ROUTE : G.productRouteRel(plan);
  const file = rel ? (level === 'prototype' ? path.join(ctx.solutionDir, rel) : path.resolve(cwd, rel)) : null;
  const author = roleTitle(level === 'prototype' ? 'ui-designer' : 'tester');
  if (!file || !exists(file)) return complete ? { ...none, applies: true, problems: [`${rel || 'The route through the product'} is missing: the route of every walk through the ${level === 'prototype' ? 'prototype' : 'product'}. The ${author} writes it${level === 'build' ? ', among its tests' : ''}.`] } : none;
  const kind = interfaceAnswers(ctx.solutionDir).read_as || 'terminal';
  const route = G.readRoute(file, rel);
  const due = complete ? all : all.filter((r) => route.walks.has(r.walk.id));
  const off = G.routeProblems(route, due, kind, rel);
  if (off.length) return { ...none, applies: true, problems: off };
  if (!due.length) return none;
  if (runsOff()) return { ...none, applies: true, problems: ['The orchestrator follows every walk itself, and runs are switched off here (ATELIER_RUN). Nobody\'s word stands in for that.'] };
  const sizes = kind === 'browser' ? screenSizes(spec) : [];
  const i = level === 'build' ? planInterface(plan) : null;
  const res = G.followRoute({ solutionDir: ctx.solutionDir, level, route, due, kind, sizes, cwd, start: i ? i.open.start || null : null, base: i ? i.open.base || null : null, wait: i ? i.open.wait : null, timeout: runTimeout() });
  if (res.record) writeJson(path.join(ctx.solutionDir, G.ROUTE_RECORDS[level]), { ...res.record, ...(where ? { where } : {}), routes: Object.fromEntries(due.map((r) => [r.walk.id, sha256(JSON.stringify(route.walks.get(r.walk.id)))])) });
  return { applies: true, followed: Boolean(res.record), problems: res.problems, count: due.length, of: all.length, ids: due.map((r) => r.walk.id), sizes: sizes.length };
}

// ---------- review pages ----------
// When the audits of a phase have passed, and after every sprint, the
// orchestrator writes a page the user can explore: the work as it is about to
// be confirmed, what each auditor checked, what was sent back and fixed. It
// is made from the files, never written by an agent, and it is one file that
// opens anywhere.
function writeReview(ctx, stageId) {
  try {
    let trace = null;
    try { trace = traceReport(ctx); } catch { /* no spec to trace yet */ }
    const dir = path.join(ctx.solutionDir, REVIEW_DIRNAME);
    const file = path.join(dir, stageId, 'index.html');
    // The guidebook opens every review page, and stands on a page of its own too.
    const guidebook = guidebookPart(ctx, stageId);
    if (guidebook) writeGuidebook(ctx);
    writeFileAtomic(file, renderReview({ rootDir: ctx.rootDir, solutionDir: ctx.solutionDir, slug: ctx.slug, state: ctx.state, stageId, trace, guidebook, sprints: stageId === 'build' ? sprintBoard(ctx) : null }));
    writeFileAtomic(path.join(dir, 'index.html'), renderReviewIndex({ solutionDir: ctx.solutionDir, slug: ctx.slug, state: ctx.state }));
    return { rel: path.relative(path.dirname(ctx.rootDir), file).split(path.sep).join('/') };
  } catch (e) {
    return { rel: null, error: `The review page of "${stageId}" could not be written (${e.message}). The phase itself is not affected: show the user the files.` };
  }
}

const reviewPath = (ctx, stageId) => {
  const file = path.join(ctx.solutionDir, REVIEW_DIRNAME, stageId, 'index.html');
  return exists(file) ? path.relative(path.dirname(ctx.rootDir), file).split(path.sep).join('/') : null;
};

// ---------- a change reruns only what it touches ----------
// Reopening a confirmed phase starts a change. Every phase after it that
// stood confirmed keeps that confirmation aside. When a reopened phase is
// confirmed again, the orchestrator compares its files with the copy it kept
// and names what changed, id by id. Then it looks at the phases after it, in
// order. A phase is carried, with its earlier confirmation, only when all of
// this is shown: its own files are byte for byte what the user confirmed,
// none of them names an id that changed, nothing that was added is missing
// from it, and the checks the orchestrator runs on it still hold. The first
// phase that fails one of these runs in full, with its maker, its auditors
// and the user's confirmation, and what it changes is added to the change.
// A change that cannot be tied to an id reaches every phase after it.

function openChange(ctx, targetId, reason, by, kind, full) {
  const { state } = ctx;
  if (importing(state)) return null;
  if (!state.change) state.change = { n: (Array.isArray(state.changes) ? state.changes.length : 0) + 1, opened_at: now(), root: targetId, reasons: [], wide: [], ids: [], steps: [] };
  const change = state.change;
  if (stageIndex(targetId) < stageIndex(change.root)) change.root = targetId;
  change.reasons.push({ stage: targetId, reason, by, kind: kind || null, at: now() });
  if (full) change.wide.push('every later phase was asked to run again');
  return change;
}

function reopenFrom(ctx, targetId, reason, by, { full = false, kind = null } = {}) {
  const { state, solutionDir, rootDir } = ctx;
  const ids = idsOf(state);
  const idx = ids.indexOf(targetId);
  // What stands now, before anything is touched.
  const standing = ids.map((id, i) => stageValidity(rootDir, solutionDir, state, i).valid);
  if (targetId === 'spec' && state.stages.spec.confirmed) {
    // Archive the confirmed version, then open a new draft version.
    const spec = loadSpec(solutionDir);
    const versionsDir = path.join(solutionDir, 'versions');
    fs.mkdirSync(versionsDir, { recursive: true });
    const archived = path.join(versionsDir, `spec.v${spec.version || 1}.json`);
    if (!exists(archived)) fs.copyFileSync(path.join(solutionDir, 'spec.json'), archived);
    spec.version = (spec.version || 1) + 1;
    writeJson(path.join(solutionDir, 'spec.json'), spec);
    fs.writeFileSync(path.join(solutionDir, 'spec.md'), renderSpec(spec, `Reopened as version ${spec.version}. Draft, not yet confirmed.`));
  }
  const change = openChange(ctx, targetId, reason, by, kind, full);
  const rerun = [];
  for (let i = idx; i < ids.length; i++) {
    const st = state.stages[ids[i]];
    // A confirmation that stood is kept aside: the copy of its files is in the locks.
    if (change && standing[i] && !st.previous) st.previous = { ...st.confirmed };
    if (i === idx) {
      st.status = 'in_progress';
      st.round += 1;
      st.reopened = { at: now(), reason, by };
    } else if (st.status !== 'pending') {
      st.status = 'stale';
    }
    if (st.status !== 'pending') rerun.push(ids[i]);
    st.confirmed = null;
    st.audits = [];
    st.carry = null;
    st.ready_turn = null;
  }
  // A reopened design direction or visual design system works on the
  // solution's copy of its part of the system: put it there if it is
  // missing, and move it up to a version that only adds.
  if (partOfStage(targetId)) seedPart(ctx, partOfStage(targetId));
  log(state, 'reopened', targetId, `${by}: ${reason}`);
  return rerun;
}

// What is told after a reopening: which phases may run again.
function rerunLine(ctx, rerun) {
  const later = rerun.slice(1);
  if (!later.length) return 'No later phase has started, so nothing else runs again.';
  if (!ctx.state.change) return `These run again, in order, each with its audits and the user's confirmation: ${rerun.join(' > ')}.`;
  if (ctx.state.change.wide.length) return `Every phase after it runs again, in order, each with its audits and the user's confirmation: ${later.join(' > ')}.`;
  return `After the user confirms it, the orchestrator checks each later phase in order (${later.join(' > ')}): one that the change does not touch keeps its confirmation, shown with the evidence, and one that it touches runs again in full.`;
}

// The files of a stage as the user last confirmed them: path -> content.
function keptFiles(ctx, stageId) {
  const dir = lockDir(ctx.solutionDir, stageId);
  let manifest;
  try { manifest = readJson(path.join(dir, 'manifest.json')).files; } catch { return null; }
  const out = new Map();
  for (const rel of Object.keys(manifest || {})) { try { out.set(rel, fs.readFileSync(path.join(dir, 'files', rel))); } catch { return null; } }
  return out;
}

function filesNow(ctx, stageId) {
  const out = new Map();
  for (const [rel, file] of lockedFiles(ctx.rootDir, ctx.solutionDir, stageId).files) out.set(rel, fs.readFileSync(file));
  return out;
}

// What the files of a stage hold now against the confirmation kept aside.
// Called before the new confirmation is sealed over the old copy.
function stageChange(ctx, stageId) {
  const st = ctx.state.stages[stageId];
  const before = st.previous ? keptFiles(ctx, stageId) : null;
  if (!before) return null;
  if (stageId !== 'build') return changeBetween(before, filesNow(ctx, stageId));
  // In the code a passage without an id counts for the ids its file names.
  // What the deployment reads is told apart: the guide and the project files.
  const diff = changeBetween(before, filesNow(ctx, stageId), { byFile: true });
  const plan = loadBuildPlan(ctx.solutionDir) || {};
  const deploys = new Set([plan.deploy_guide, ...(Array.isArray(plan.project_files) ? plan.project_files : [])].filter((p) => typeof p === 'string' && p.trim()).map((p) => path.relative(path.dirname(ctx.rootDir), path.resolve(path.dirname(ctx.rootDir), p.trim())).split(path.sep).join('/')));
  diff.deployment = [...diff.files.added, ...diff.files.changed, ...diff.files.removed].filter((rel) => deploys.has(rel));
  return diff;
}

// What a change reaches beyond the ids whose own text changed: everything in
// the spec that depends on one of them. A Map of id -> the changed id it is
// reached through, or null when the spec cannot be read.
function changeReach(ctx) {
  try { return reachOf(loadSpec(ctx.solutionDir), ctx.state.change.ids); } catch (e) { if (e instanceof Refusal) return null; throw e; }
}

// A change to one of these reaches a phase whatever its files name: the
// phase is made from that part of the spec as a whole.
const ALWAYS_REACHED = [
  [/^E-\d/, ['architecture', 'build'], (ids) => `${ids.length > 1 ? 'entities' : 'the entity'} ${short(ids)} changed, and the data model and the code hold ${ids.length > 1 ? 'their' : 'its'} fields and states`],
  [/^T-\d/, ['architecture', 'build'], (ids) => `${ids.length > 1 ? 'transitions' : 'the transition'} ${short(ids)} changed, and the state machines and the code enforce ${ids.length > 1 ? 'them' : 'it'}`],
  [/^A-\d/, ['tasks', 'rollout'], (ids) => `${ids.length > 1 ? 'actors' : 'the actor'} ${short(ids)} changed, and the tasks, the guides and the rollout are made for each actor`],
  [/^O-\d/, ['rollout'], (ids) => `${ids.length > 1 ? 'outcomes' : 'the outcome'} ${short(ids)} changed, and the rollout is planned and measured against ${ids.length > 1 ? 'them' : 'it'}`],
];

const short = (list, n = 10) => `${list.slice(0, n).join(', ')}${list.length > n ? ` and ${list.length - n} more` : ''}`;

// Why a later phase must run again in this change, or null when nothing in
// it is touched. With `ahead`, only what can be told before its turn comes.
function touchReason(ctx, stageId, { ahead = false } = {}) {
  const { rootDir, solutionDir, state } = ctx;
  const change = state.change;
  const st = state.stages[stageId];
  const prev = st.previous;
  if (change.wide.length) return `the change reaches every phase after it (${change.wide[0]})`;
  if (!ahead) {
    if (!prev) return 'it has no earlier confirmation to stand on';
    if (currentDigest(rootDir, solutionDir, stageId) !== prev.digest) return 'its own files are not what the user confirmed';
    if (stageId === 'build' && prev.spec_tests !== undefined && specTestsDigest(rootDir, solutionDir) !== prev.spec_tests) return 'the QA Engineer\'s tests are not what the user confirmed';
    const part = partOfStage(stageId);
    if (part && !partPinHolds(rootDir, solutionDir, state, part)) return 'a newer design system changes what it was designed against';
  }
  for (const [pattern, stages, why] of ALWAYS_REACHED) {
    const hit = change.ids.filter((id) => pattern.test(id));
    if (hit.length && stages.includes(stageId)) return why(hit);
  }
  // The code is built from the architecture, and the rollout deploys what the build's guide and project files say.
  const ran = (id) => change.steps.find((x) => x.stage === id && x.decision === 'ran');
  const moved = (step) => (step && step.files ? [...step.files.added, ...step.files.changed, ...step.files.removed] : []);
  if (stageId === 'build' && moved(ran('architecture')).length) return `the architecture changed in this change (${short(moved(ran('architecture')), 4)}), and the code is built from it`;
  if (stageId === 'rollout' && ran('build') && (ran('build').deployment || []).length) return `what the deployment reads changed in the build (${short(ran('build').deployment, 4)})`;
  const reach = changeReach(ctx);
  if (!reach) return 'the spec cannot be read, so nothing can be shown untouched';
  const set = new Set([...change.ids, ...reach.keys()]);
  const named = new Set();
  for (const file of lockedFiles(rootDir, solutionDir, stageId).files.values()) {
    let text;
    try { text = fs.readFileSync(file, 'utf8'); } catch { continue; }
    for (const id of idsIn(text)) if (set.has(id)) named.add(id);
  }
  if (named.size) {
    const direct = [...named].filter((id) => !reach.has(id)).sort();
    const through = [...named].filter((id) => reach.has(id)).sort();
    return direct.length ? `its files name what changed: ${short(direct)}` : `its files name what depends on what changed: ${short(through.map((id) => `${id} (through ${reach.get(id)})`), 6)}`;
  }
  let trace;
  try { trace = traceReport(ctx); } catch { return 'the spec cannot be read, so nothing can be shown untouched'; }
  const lacking = [...new Set(Object.values(trace.gaps[stageId] || {}).flat())].filter((id) => change.ids.includes(id));
  if (lacking.length) return `it does not hold what was added or changed: ${short(lacking)}`;
  const guarded = (check) => { try { return check(); } catch (e) { if (e instanceof Refusal) return [e.message.split('\n')[0]]; throw e; } };
  if (stageId === 'architecture') {
    const off = guarded(() => buildPlanProblems(ctx).problems);
    if (off.length) return `the build plan no longer fits the spec (${off[0]})`;
    const found = asFoundIds(solutionDir).filter((id) => change.ids.includes(id));
    if (found.length) return `the change touches what was recorded as found, which now gets a slice of its own: ${short(found)}`;
  }
  if (stageId === 'prototype' || stageId === 'build') {
    const off = guarded(() => generatedProblems(ctx, stageId));
    if (off.length) return `its generated files would differ now: ${short(off)}`;
  }
  if (stageId === 'build') {
    const off = guarded(() => extensionsProblems(ctx));
    if (off.length) return `its extensions no longer stand apart (${off[0]})`;
  }
  // A product that was imported has no design direction and no look of its
  // own yet. They are made the first time a change touches a screen.
  if (prev && prev.as_found && [DIRECTION_STAGE, VISUAL_STAGE].includes(stageId)) {
    const screens = (stageId === DIRECTION_STAGE ? ['tasks', 'wireframes', 'prototype'] : ['wireframes', 'prototype']).filter((id) => state.stages[id].previous && touchReason(ctx, id, { ahead: true }));
    if (screens.length) return `the change touches screens (${screens.join(', ')}), and this product, recorded as found, has no ${stageId === DIRECTION_STAGE ? 'design direction' : 'look'} of its own yet`;
  }
  return null;
}

// A reopened phase was confirmed again. Adds what it changed to the change,
// then carries or stops at each later phase, in order. Returns what to tell.
function settleChange(ctx, stageId, diff) {
  const { rootDir, solutionDir, state } = ctx;
  const change = state.change;
  if (!change) return [];
  const ids = idsOf(state);
  const st = state.stages[stageId];
  const lines = [];
  const laterWaits = ids.slice(ids.indexOf(stageId) + 1).some((id) => state.stages[id].previous);
  if (diff) {
    change.ids = [...new Set([...change.ids, ...diff.ids])].sort();
    for (const w of diff.wide) change.wide.push(`${stageId}, ${w}`);
    change.steps.push({ stage: stageId, decision: 'ran', changed: diff.ids, files: diff.files, wide: diff.wide, ...(diff.deployment ? { deployment: diff.deployment } : {}), at: now() });
    const reach = changeReach(ctx);
    change.reach = reach ? [...reach.keys()].sort() : [];
  } else if (laterWaits) {
    change.wide.push(`${stageId} had no earlier confirmation to compare with`);
    change.steps.push({ stage: stageId, decision: 'ran', changed: [], files: null, wide: ['no earlier confirmation to compare with'], at: now() });
  }
  delete st.previous;
  if (laterWaits) lines.push(change.wide.length
    ? `What changed in "${stageId}" cannot be tied to ids alone (${change.wide[change.wide.length - 1]}), so every phase after it runs again.`
    : `What changed in "${stageId}", by id: ${diff && diff.ids.length ? short(diff.ids, 20) : 'nothing'}${change.ids.length > (diff ? diff.ids.length : 0) ? `. In this change so far: ${short(change.ids, 20)}` : ''}${(change.reach || []).length ? `. What depends on that in the spec, and is reached by the change too: ${short(change.reach, 20)}` : ''}.`);
  for (let j = ids.indexOf(stageId) + 1; j < ids.length; j++) {
    const id = ids[j];
    const later = state.stages[id];
    if (later.status !== 'stale' || !later.previous) break; // never ran, or already at work: it runs as usual
    const why = touchReason(ctx, id);
    if (why) {
      change.steps.push({ stage: id, decision: 'runs', why, at: now() });
      lines.push(`${phaseName(id)} (stage "${id}") runs again: ${why}.`);
      break;
    }
    const count = lockedFiles(rootDir, solutionDir, id).files.size;
    const evidence = `its ${count} file(s) are byte for byte what ${later.previous.by} confirmed on ${String(later.previous.at).slice(0, 10)} (fingerprint ${String(later.previous.digest).slice(0, 12)}), none of them names any of the ${change.ids.length} id(s) that changed or of the ${(change.reach || []).length} that depend on them in the spec, and nothing that was added is missing from it`;
    later.confirmed = { ...later.previous, base: chainOf(state, j - 1), carried: { change: change.n, at: now(), evidence } };
    later.base = later.confirmed.base;
    later.digest = later.confirmed.digest;
    later.status = 'confirmed';
    delete later.previous;
    change.steps.push({ stage: id, decision: 'carried', evidence, at: now() });
    log(state, 'carried', id, `change ${change.n}: ${evidence}`);
    lines.push(`${phaseName(id)} (stage "${id}") does not run again: ${evidence}.`);
  }
  if (!ids.some((id) => state.stages[id].previous)) {
    change.closed_at = now();
    (state.changes = Array.isArray(state.changes) ? state.changes : []).push(change);
    state.changes = state.changes.slice(-30);
    state.change = null;
  }
  return lines;
}

// Why the stage that is open runs again in the change at hand, if it does.
function runsBecause(ctx, stageId) {
  const change = ctx.state.change;
  if (!change) return '';
  const step = [...change.steps].reverse().find((x) => x.stage === stageId && x.decision === 'runs');
  if (!step) return '';
  return ` It runs again in change ${change.n} because ${step.why}. Tell the maker and every auditor what changed${change.ids.length ? ` (${short(change.ids, 20)})` : ''}: the maker reworks what that touches and leaves the rest as the user confirmed it, and the auditors check the whole phase.`;
}

// The sprints of an earlier build that still stand in a change: those whose
// slice covers nothing that changed. Every other slice is built again.
function keptSprints(ctx, st) {
  const change = ctx.state.change;
  if (!change || change.wide.length || !st.previous || !st.sprints || typeof st.sprints !== 'object') return {};
  const reach = changeReach(ctx);
  if (!reach) return {};
  const set = new Set([...change.ids, ...reach.keys()]);
  const plan = loadBuildPlan(ctx.solutionDir) || {};
  const out = {};
  for (const sl of Array.isArray(plan.slices) ? plan.slices : []) {
    const rec = sl && st.sprints[sl.id];
    if (!rec || rec.status !== 'passed' || set.has(sl.id) || (Array.isArray(sl.covers) ? sl.covers : []).some((c) => set.has(c))) continue;
    out[sl.id] = { ...rec, kept_in_change: change.n };
  }
  return out;
}

function traceReport(ctx) {
  const { rootDir, solutionDir } = ctx;
  const spec = loadSpec(solutionDir);
  const ids = specIds(spec);
  const plan = loadBuildPlan(solutionDir) || {};
  const projectDir = path.dirname(rootDir);
  // Files the orchestrator generates hold every id by construction, so they
  // prove nothing about where an id is used and are left out of the scan.
  const generated = new Set([path.join(solutionDir, MESSAGE_TEXTS), path.join(solutionDir, PROTOTYPE_TOKENS)]);
  for (const key of ['tokens_path', 'messages_path', 'settings_path']) if (typeof plan[key] === 'string' && plan[key].trim()) generated.add(path.resolve(projectDir, plan[key]));
  if (planInterface(plan).components_css) generated.add(path.resolve(projectDir, planInterface(plan).components_css));
  generated.add(path.join(solutionDir, PROTOTYPE_COMPONENTS));
  // The marks say which message a thing shows, and the openers how a place
  // is reached. Neither is the place: the message must show in the wireframe
  // and in the prototype themselves.
  generated.add(path.join(solutionDir, D.MARKS_FILE));
  generated.add(path.join(solutionDir, PROTOTYPE_OPENERS));
  // In the code and the tests an id counts only where it stands in a file
  // that does something: a list of ids in a text or data file proves nothing.
  // A product that keeps rules in a settings or data file says so in its
  // build plan ("rules_in"), and an id in one of those files counts.
  const NOT_SOURCE = /\.(md|txt|csv|json|log|lock)$/i;
  const rulesIn = new Set((Array.isArray(plan.rules_in) ? plan.rules_in : []).filter((p) => typeof p === 'string' && p.trim()).map((p) => path.resolve(projectDir, p.trim())));
  // A phase's own list, and the build plan, name ids by construction too.
  for (const st of STAGES) if (st.questions) generated.add(path.join(solutionDir, phaseListFile(st.id)));
  generated.add(path.join(solutionDir, 'architecture', 'build-plan.json'));
  const scan = (base, rels, source = false) => {
    const found = new Set();
    for (const rel of rels) for (const file of listFiles(path.resolve(base, rel), { topOnly: source })) {
      if (generated.has(file) || (source && NOT_SOURCE.test(file) && !rulesIn.has(file))) continue;
      let content;
      try { content = fs.readFileSync(file, 'utf8'); } catch { continue; }
      for (const m of idsIn(content)) found.add(m);
    }
    return found;
  };
  // Each phase is read where it keeps its work. The help for the people who
  // use the product is whatever the rollout's own list names for that
  // question; a product without such a list keeps it in rollout/guides.
  const of = (id) => STAGES.find((x) => x.id === id).artifacts;
  const help = readPhaseList(solutionDir, 'rollout').filesFor('help');
  const areas = {
    tasks: scan(solutionDir, of('tasks')),
    wireframes: scan(solutionDir, of('wireframes')),
    prototype: scan(solutionDir, of('prototype')),
    guides: scan(solutionDir, help.length ? help : ['rollout/guides']),
    architecture: scan(solutionDir, of('architecture')),
    code: scan(projectDir, (plan.code_paths || []).filter((p) => typeof p === 'string'), true),
    tests: scan(projectDir, (plan.test_paths || []).filter((p) => typeof p === 'string'), true),
  };
  const taskIds = [...areas.tasks].filter((id) => id.startsWith('TK-')).sort();
  const actorKind = new Map((spec.actors || []).map((a) => [a.id, a.kind]));
  const humanSteps = [];
  for (const w of spec.workflows || []) for (const s of w.steps || []) if (actorKind.get(s.actor) === 'human') humanSteps.push(s.id);
  const systemRules = (spec.rules || []).filter((r) => r.enforced_by === 'system' || r.enforced_by === 'both').map((r) => r.id);
  const waived = new Map((plan.not_in_code || []).filter((w) => w && typeof w === 'object').map((w) => [w.id, w.reason || '']));
  // The risks the architecture named for this product, each prevented somewhere.
  const riskIds = planRisks(plan).map((r) => r.id);
  const missing = (list, area) => list.filter((id) => !areas[area].has(id));
  const catalog = loadMessages(solutionDir);
  const messages = catalog.ok ? catalog.messages : [];
  const messageIds = messages.map((m) => m.id);
  const answers = interfaceAnswers(solutionDir).phases;
  const coveredByMessage = new Set(messages.flatMap((m) => m.covers));
  // A message is needed in code unless everything it covers is deliberately not in code.
  const codeMessages = messages.filter((m) => !m.covers.length || !m.covers.every((id) => waived.has(id))).map((m) => m.id);
  const humanActors = (spec.actors || []).filter((a) => a && a.kind === 'human').map((a) => a.id);
  // What an imported product already does, recorded as found, is not held to
  // the standards of a product designed here until a change gives it a slice
  // of its own. Its tests are: the safety net proves every one of them.
  const found = new Set(asFoundIds(solutionDir));
  const fresh = (list) => list.filter((id) => !found.has(id));
  const gaps = {
    'design-direction': {
      rules_without_message: fresh(refusingRules(spec).filter((id) => !coveredByMessage.has(id))),
      exceptions_without_message: fresh(ids.EX.filter((id) => !coveredByMessage.has(id))),
    },
    tasks: { steps_done_by_people: missing(humanSteps, 'tasks'), exceptions: missing(ids.EX, 'tasks') },
    // Every task and every message has its place in the answer of phases 4
    // and 6, whatever form the answer takes: the id stands in its files.
    wireframes: answers.wireframes.applies ? { tasks: missing(taskIds, 'wireframes'), messages: missing(messageIds, 'wireframes') } : {},
    prototype: answers.prototype.applies ? { tasks: missing(taskIds, 'prototype'), messages: missing(messageIds, 'prototype') } : {},
    architecture: { entities: missing(ids.E, 'architecture'), rules: missing(ids.R, 'architecture'), transitions: missing(ids.T, 'architecture'), records: missing(ids.RC, 'architecture'), exceptions: missing(ids.EX, 'architecture') },
    build: {
      rules_not_in_code: fresh(missing(systemRules, 'code').filter((id) => !waived.has(id))),
      rules_not_in_tests: missing(systemRules, 'tests').filter((id) => !waived.has(id)),
      transitions_not_in_code: fresh(missing(ids.T, 'code').filter((id) => !waived.has(id))),
      transitions_not_in_tests: missing(ids.T, 'tests').filter((id) => !waived.has(id)),
      exceptions_not_in_code: fresh(missing(ids.EX, 'code').filter((id) => !waived.has(id))),
      exceptions_not_in_tests: missing(ids.EX, 'tests').filter((id) => !waived.has(id)),
      risks_not_in_code: missing(riskIds, 'code').filter((id) => !waived.has(id)),
      risks_not_in_tests: missing(riskIds, 'tests').filter((id) => !waived.has(id)),
      messages_not_in_code: typeof plan.messages_path === 'string' && plan.messages_path.trim() ? missing(codeMessages, 'code') : [],
    },
    rollout: {
      actors_without_guide: missing(humanActors, 'guides'),
      tasks_not_in_guides: missing(taskIds, 'guides'),
    },
  };
  const known = new Set([...Object.values(ids).flat(), ...taskIds, ...messageIds, ...riskIds]);
  const unknown = {};
  for (const [area, found] of Object.entries(areas)) {
    const strays = [...found].filter((id) => !known.has(id) && !id.startsWith('SL-') && !(area === 'tasks' && id.startsWith('TK-')));
    if (strays.length) unknown[area] = strays.sort();
  }
  // What the QA Engineer's run must prove, id by id.
  const mustProve = [...new Set([...systemRules, ...ids.T, ...ids.EX, ...riskIds])].filter((id) => !waived.has(id));
  return { gaps, unknown_ids: unknown, waived: Object.fromEntries(waived), task_ids: taskIds, must_prove: mustProve, as_found: [...found] };
}

// The Senior Software Engineer reviews the QA Engineer's tests as well as the
// code: its report says so in a section of its own.
const TESTS_REVIEW = 'The QA Engineer\'s tests';
// The rules code cannot break are its to judge, so it names each of them there.
function testsReviewProblem(text, left = []) {
  const after = String(text).split(new RegExp(`^##[ \\t]+${TESTS_REVIEW.replace(/'/g, "['’]")}[ \\t]*$`, 'mi'))[1];
  const body = after === undefined ? '' : after.split(/^#{1,2}[ \t]+\S/m)[0].trim();
  const unnamed = left.filter((x) => !namesId(x.id, body));
  if (body.length >= MIN_WHY_CHARS && unnamed.length) return `its section "## ${TESTS_REVIEW}" does not name ${unnamed.map((x) => x.id).join(', ')}. The orchestrator breaks each rule on purpose and its test must fail; ${unnamed.length > 1 ? 'these' : 'this one'} it cannot break safely, so whether the test would fail is the ${roleTitle('code-reviewer')}'s to say, id by id.`;
  return body.length >= MIN_WHY_CHARS ? null : `it has no section "## ${TESTS_REVIEW}" that says what was found in them: whether each test would fail if the rule it names were broken, and what the orchestrator's run of them showed.`;
}
// What the orchestrator's run of a sprint showed when it broke the rules, and
// the ids it could not break.
function readRunOf(ctx, row, rec) {
  try { return readJson(path.join(ctx.solutionDir, sprintDir(row.id), `run-r${rec.round}.json`)).broken || {}; } catch { return {}; }
}
const sprintLeft = (ctx, row, rec) => readRunOf(ctx, row, rec).left_to_review || [];
// The same for the whole product, from the build plan's test folders as they stand.
function leftToReview(ctx) {
  return checkBreaks(path.dirname(ctx.rootDir), loadBuildPlan(ctx.solutionDir) || {}, breakDuty(ctx).ids).left;
}
// The places built once this slice is: its own and those of the slices before it.
function placesUpTo(ctx, row) {
  const plan = loadBuildPlan(ctx.solutionDir) || {};
  const slices = (Array.isArray(plan.slices) ? plan.slices : []).filter((x) => x && typeof x === 'object');
  const at = slices.findIndex((x) => x.id === row.id);
  return [...new Set(slices.slice(0, at + 1).flatMap(placesOf))];
}
// The checks code makes at a hand-in, written down for the auditors.
function handInChecks(ctx, where, round) {
  // A phase whose question does not apply to this product holds nothing to read.
  if (where === 'prototype' && !interfaceAnswers(ctx.solutionDir).phases.prototype.applies) return { applies: false, problems: [], record: null, rel: null };
  const source = conformSource(ctx, where);
  const running = source.applies && !source.problems.length ? conformRunning(ctx, where) : { problems: [], record: null };
  const rel = `reports/${where}/checks-r${round}.json`;
  const record = { at: now(), applies: source.applies, source: source.findings || [], running: running.record, problems: [...source.problems, ...running.problems] };
  if (source.applies) writeJson(path.join(ctx.solutionDir, rel), record);
  return { applies: source.applies, problems: record.problems, record, rel };
}

// The fingerprint of a hand-in, as people and reports write it.
const HAND_IN_CHARS = 12;
const handInMark = (digest) => String(digest || '').slice(0, HAND_IN_CHARS);

const countGaps = (group) => Object.values(group).reduce((n, list) => n + list.length, 0);

function formatGaps(group) {
  return Object.entries(group).filter(([, list]) => list.length).map(([name, list]) => `  ${name.replace(/_/g, ' ')}: ${list.join(', ')}`).join('\n');
}

// The risks of a build plan that are well formed: [{ id, harm, prevented_by }].
function planRisks(plan) {
  return (Array.isArray(plan && plan.risks) ? plan.risks : []).filter((r) => r && typeof r === 'object' && /^RK-\d{2,}$/.test(String(r.id || '')));
}

// The solution's message catalog, design/direction/messages.json: which
// messages exist, what each must tell the person, and in which languages.
// The wording itself is written at the wireframes stage (MESSAGE_TEXTS).
function loadMessages(solutionDir) {
  const file = path.join(solutionDir, 'design', 'direction', 'messages.json');
  if (!exists(file)) return { ok: false, problems: ['design/direction/messages.json is missing.'], messages: [], languages: [] };
  let data;
  try { data = readJson(file); } catch (e) { return { ok: false, problems: [`design/direction/messages.json is not valid JSON: ${e.message}`], messages: [], languages: [] }; }
  const problems = [];
  const list = data && Array.isArray(data.messages) ? data.messages : null;
  if (!list) return { ok: false, problems: ['design/direction/messages.json must hold a "messages" list.'], messages: [], languages: [] };
  const languages = Array.isArray(data.languages) ? data.languages.filter((l) => typeof l === 'string' && l.trim()) : [];
  if (!languages.length) problems.push('design/direction/messages.json needs "languages": the interface languages of this solution as short codes, for example ["fr", "ar"]. They come from the interface language in the spec.');
  const messages = [];
  const seen = new Set();
  for (const m of list) {
    if (!m || typeof m !== 'object') { problems.push('Every message is an object with an id, a covers list and what it says.'); continue; }
    const id = String(m.id || '');
    if (!/^MSG-\d{2,}$/.test(id)) problems.push(`Message id "${m.id}" should look like MSG-01.`);
    if (seen.has(id)) problems.push(`Message id ${id} is used twice.`);
    seen.add(id);
    const covers = Array.isArray(m.covers) ? m.covers.filter((x) => typeof x === 'string') : [];
    if (!Array.isArray(m.covers)) problems.push(`Message ${id} has no "covers" list of the spec ids it speaks for.`);
    // A catalog written before the wording moved to the wireframes carries "text".
    const legacy = typeof m.text === 'string' ? m.text : m.text && typeof m.text === 'object' ? Object.values(m.text).find((t) => typeof t === 'string' && t.trim()) : '';
    const says = String(m.says || legacy || '').trim();
    if (!says) problems.push(`Message ${id} has no "says": one plain sentence on what it must tell the person (what happened, what to do). The wording itself is written with the wireframes.`);
    messages.push({ id, covers, says });
  }
  return { ok: !problems.length, problems, messages, languages };
}

// The wording of every message, design/wireframes/messages.json: one text per
// message of the catalog and per interface language.
function loadTexts(solutionDir) {
  const catalog = loadMessages(solutionDir);
  const file = path.join(solutionDir, MESSAGE_TEXTS);
  if (!exists(file)) return { ok: false, problems: [`${MESSAGE_TEXTS} is missing. It holds the wording of every message of the catalog.`], texts: {}, languages: catalog.languages };
  let data;
  try { data = readJson(file); } catch (e) { return { ok: false, problems: [`${MESSAGE_TEXTS} is not valid JSON: ${e.message}`], texts: {}, languages: catalog.languages }; }
  const given = data && data.messages && typeof data.messages === 'object' && !Array.isArray(data.messages) ? data.messages : null;
  if (!given) return { ok: false, problems: [`${MESSAGE_TEXTS} must hold "messages": an object with one entry per message id, each with one text per language.`], texts: {}, languages: catalog.languages };
  const problems = [...catalog.problems];
  const texts = {};
  const ids = catalog.messages.map((m) => m.id);
  for (const id of ids) {
    const entry = given[id] && typeof given[id] === 'object' ? given[id] : {};
    texts[id] = {};
    for (const lang of catalog.languages) {
      const t = entry[lang];
      if (typeof t !== 'string' || !t.trim()) problems.push(`Message ${id} has no wording in "${lang}".`);
      else texts[id][lang] = t;
    }
    const extension = Object.keys(entry).filter((l) => !catalog.languages.includes(l));
    if (extension.length) problems.push(`Message ${id} has wording in ${extension.join(', ')}, which the catalog does not list as an interface language.`);
  }
  for (const id of Object.keys(given)) if (!ids.includes(id)) problems.push(`${MESSAGE_TEXTS} words ${id}, which the catalog in design/direction/messages.json does not hold. A new message is added to the catalog first, in the design direction.`);
  return { ok: !problems.length, problems, texts, languages: catalog.languages };
}

// ---------- generated files ----------
// The tokens and the message wording are data. The orchestrator writes them
// into the prototype and the code, and refuses a stage whose copy differs,
// so nobody retypes a colour or a sentence.

function deepMerge(target, source) {
  for (const [k, v] of Object.entries(source || {})) {
    if (v && typeof v === 'object' && !Array.isArray(v)) target[k] = deepMerge(target[k] && typeof target[k] === 'object' && !Array.isArray(target[k]) ? target[k] : {}, v);
    else target[k] = v;
  }
  return target;
}

// The tokens of a solution: the look of the design system it pins. A look
// from before tokens had three groups is one flat list, and may come with
// tokens of the solution's own from that time.
function mergedTokens(solutionDir) {
  const file = path.join(solutionDir, D.TOKENS_FILE);
  let tokens = {};
  if (exists(file)) { try { tokens = readJson(file); } catch (e) { refuse(`${D.TOKENS_FILE} is not valid JSON: ${e.message}`); } }
  if (!D.isFlatTokens(tokens)) return tokens;
  const out = deepMerge({}, tokens);
  for (const rel of [SOLUTION_TOKENS, PROTOTYPE_OVERLAY]) {
    if (!exists(path.join(solutionDir, rel))) continue;
    try { deepMerge(out, readJson(path.join(solutionDir, rel))); } catch (e) { refuse(`${rel} is not valid JSON: ${e.message}`); }
  }
  return out;
}

const GENERATED_NOTE = 'Generated by atelier from the design system. Do not edit: change the design, and the next hand-in writes it again.';

function tokensFile(solutionDir, file) {
  const tokens = mergedTokens(solutionDir);
  return file.endsWith('.json') ? D.tokensJson(tokens, GENERATED_NOTE) : D.tokensCss(tokens, GENERATED_NOTE);
}
// The style sheet of the components, when the design system defines them.
const PROTOTYPE_COMPONENTS = 'design/prototype/components.css';
function componentsFile(ctx) {
  if (!conforms(ctx)) return null;
  const model = solutionModel(ctx);
  return model.components ? D.componentsCss(model.components.components, GENERATED_NOTE) : null;
}

// What the orchestrator generates for a stage: [{ file, label, content }].
function generatedFiles(ctx, stageId) {
  const { rootDir, solutionDir } = ctx;
  if (stageId === 'prototype') {
    // The prototype takes its look from a generated style sheet when it is
    // made of pages that open in a browser. Another form reads the tokens
    // of the design system itself.
    const a = interfaceAnswers(solutionDir).phases.prototype;
    if (!a.applies || !a.html) return [];
    const sheet = componentsFile(ctx);
    return [{ file: path.join(solutionDir, PROTOTYPE_TOKENS), label: PROTOTYPE_TOKENS, content: tokensFile(solutionDir, PROTOTYPE_TOKENS) }, ...(sheet ? [{ file: path.join(solutionDir, PROTOTYPE_COMPONENTS), label: PROTOTYPE_COMPONENTS, content: sheet }] : [])];
  }
  if (stageId !== 'build') return [];
  const plan = loadBuildPlan(solutionDir) || {};
  const projectDir = path.dirname(rootDir);
  const out = [];
  if (typeof plan.tokens_path === 'string' && plan.tokens_path.trim()) out.push({ file: path.resolve(projectDir, plan.tokens_path), label: plan.tokens_path, content: tokensFile(solutionDir, plan.tokens_path) });
  const sheetPath = planInterface(plan).components_css;
  if (sheetPath) { const sheet = componentsFile(ctx); if (sheet) out.push({ file: path.resolve(projectDir, sheetPath), label: sheetPath, content: sheet }); }
  if (typeof plan.messages_path === 'string' && plan.messages_path.trim()) {
    const loaded = loadTexts(solutionDir);
    if (!loaded.ok) refuse(`The message wording is not complete:\n- ${loaded.problems.join('\n- ')}`);
    const messages = Object.fromEntries(Object.keys(loaded.texts).sort().map((id) => [id, loaded.texts[id]]));
    out.push({ file: path.resolve(projectDir, plan.messages_path), label: plan.messages_path, content: messagesContent(loaded.languages, messages) });
  }
  if (typeof plan.settings_path === 'string' && plan.settings_path.trim()) {
    const spec = loadSpec(solutionDir);
    out.push({ file: path.resolve(projectDir, plan.settings_path), label: plan.settings_path, content: settingsContent(spec, settingsFor(spec, (Array.isArray(spec.extensions) ? spec.extensions : []).map((x) => x.id))) });
  }
  return out;
}

// The settings file of the product: every setting of the spec with its value.
// In the product's own code the values are the standard ones. A copy made
// for an edition gets that edition's values, written the same way.
function settingsContent(spec, values) {
  const names = Object.fromEntries((Array.isArray(spec.config) ? spec.config : []).filter((c) => c && c.id in values).map((c) => [c.id, String(c.name || '')]));
  return JSON.stringify({ _note: 'Generated by atelier from the settings of the spec. Do not edit: the standard values are in the spec, and an edition\'s own values in that edition\'s file.', names, settings: values }, null, 2) + '\n';
}

const messagesContent = (languages, messages) => JSON.stringify({ _note: GENERATED_NOTE, languages, messages }, null, 2) + '\n';

function generatedProblems(ctx, stageId) {
  const same = (a, b) => a.replace(/\r\n/g, '\n') === b;
  return generatedFiles(ctx, stageId).filter((g) => !exists(g.file) || fs.statSync(g.file).isDirectory() || !same(fs.readFileSync(g.file, 'utf8'), g.content));
}
// Code writes what it generates, at every hand-in: nobody is asked to
// remember a command, and nobody's edit of a generated file survives.
function writeGenerated(ctx, stageId) {
  const off = generatedProblems(ctx, stageId);
  for (const g of off) { fs.mkdirSync(path.dirname(g.file), { recursive: true }); fs.writeFileSync(g.file, g.content); }
  return off.map((g) => g.label);
}

// ---------- the design system model in the workshop ----------
// The model itself is read by design.mjs. Here it meets the phases: the six
// steps it is built in, what code writes from it, and what code checks
// against it at every hand-in of something a person will meet.

// What the latest published look already holds: another product may use what
// this one does not.
function inheritedLook(ctx) {
  const latest = latestVersion(ctx.rootDir);
  return latest ? D.inheritedFrom(versionDir(ctx.rootDir, latest, 'look')) : new Set();
}
const readAsOf = (ctx) => interfaceAnswers(ctx.solutionDir).read_as || 'browser';
function solutionModel(ctx, spec = loadSpec(ctx.solutionDir)) {
  return D.readModel(ctx.solutionDir, spec, { messages: loadMessages(ctx.solutionDir).messages.map((m) => m.id), readAs: readAsOf(ctx), inherited: inheritedLook(ctx) });
}
// The three checks run for a product whose marks were resolved to
// components. A product whose design was confirmed before marks existed has
// no such file until its design phases run again.
const conforms = (ctx) => exists(path.join(ctx.solutionDir, D.CHOICES_FILE));

// A look or rules from before the model: the files it lacks are added empty,
// and a flat list of tokens is put in three groups under the same names.
function migrateDesign(ctx, part) {
  const dir = partDir(ctx.solutionDir, part);
  const said = [];
  for (const [rel, content] of Object.entries(DESIGN_SYSTEM_TEMPLATE[part])) {
    if (rel === SYSTEM_PARTS[part].manifest || rel === 'tokens.json' || exists(path.join(dir, rel))) continue;
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), content);
    said.push(rel);
  }
  if (part === 'look') {
    const file = path.join(dir, 'tokens.json');
    let tokens = null;
    try { tokens = readJson(file); } catch { /* told at the hand-in */ }
    if (tokens && D.isFlatTokens(tokens)) {
      const overlay = path.join(ctx.solutionDir, SOLUTION_TOKENS);
      if (exists(overlay)) { try { deepMerge(tokens, readJson(overlay)); fs.rmSync(overlay); } catch { /* left for the Head of Design */ } }
      writeJson(file, D.migrateTokens(tokens));
      said.push('tokens.json (every value is now a primitive, and every name a semantic token that points at it: nothing generated from them changes its name)');
    }
  }
  return said.length ? `The ${part} of the design system ${part === 'rules' ? 'were' : 'was'} written before the design system had its six layers. Added or put in the new form in ${SYSTEM_PARTS[part].dir}/: ${said.join('; ')}. The Head of Design fills them in, step by step.` : '';
}

// ---------- the six steps ----------
// Phases 2 and 5 build the design system in steps. Each step is handed in,
// checked by code and then by the Design QA Analyst, and confirmed by the
// Product Manager with a reason, or sent back, before the next one opens.
function stepsApplying(ctx, stageId) {
  if (importing(ctx.state) || !D.stepsOf(stageId).length) return [];
  if (stageId === VISUAL_STAGE && !interfaceAnswers(ctx.solutionDir).phases[VISUAL_STAGE].applies) return [];
  // Components are chosen for marks: a product without marks has none to list.
  const marks = D.has(ctx.solutionDir, D.MARKS_FILE);
  return D.stepsOf(stageId).filter((s) => marks || ![3, 6].includes(s.n));
}
function stepRecord(ctx, step) {
  const st = ctx.state.stages[step.stage];
  if (!st.steps || typeof st.steps !== 'object') st.steps = {};
  if (!st.steps[step.n]) st.steps[step.n] = { status: 'open', round: 0, backs: 0 };
  return st.steps[step.n];
}
function stepCheck(ctx, step) {
  const spec = loadSpec(ctx.solutionDir);
  const catalog = loadMessages(ctx.solutionDir);
  const res = D.checkStep(ctx.solutionDir, spec, step, { messages: catalog.messages.map((m) => m.id), readAs: readAsOf(ctx), hasMarks: D.has(ctx.solutionDir, D.MARKS_FILE), inherited: inheritedLook(ctx) });
  // The step that holds the catalog of messages holds it to the spec: every
  // rule that can refuse and every exception has its message, and no message
  // covers something the spec does not have.
  if (step.files.includes('design/direction/messages.json')) {
    res.problems.push(...catalog.problems);
    const known = new Set(Object.values(specIds(spec)).flat());
    for (const m of catalog.messages) for (const id of m.covers) if (!known.has(id)) res.problems.push(`Message ${m.id} covers unknown id "${id}".`);
    const group = traceReport(ctx).gaps[DIRECTION_STAGE];
    if (countGaps(group)) res.problems.push(`Every system rule that can refuse an action, and every exception, needs its message in messages.json:\n${formatGaps(group)}`);
  }
  return res;
}
// A confirmed step stands while its files are what was confirmed and the
// steps it builds on are the ones it was confirmed on.
function stepStands(ctx, step, digests = new Map()) {
  const rec = stepRecord(ctx, step);
  if (rec.status !== 'confirmed') return false;
  if (!digests.has(step.n)) digests.set(step.n, stepCheck(ctx, step).digest);
  if (digests.get(step.n) !== rec.digest) return false;
  return step.needs.every((n) => { const need = D.stepByKey(n); return stepStands(ctx, need, digests) && (rec.on || {})[n] === stepRecord(ctx, need).digest; });
}
function stepBoard(ctx, stageId) {
  const digests = new Map();
  const rows = stepsApplying(ctx, stageId).map((step) => {
    const rec = stepRecord(ctx, step);
    const stands = stepStands(ctx, step, digests);
    const status = rec.status === 'confirmed' && !stands ? 'changed' : rec.status;
    return { n: step.n, id: step.id, title: step.title, files: step.files, guide: step.guide, status, round: rec.round, backs: rec.backs || 0, check: rec.check || null, confirmed: stands ? rec.confirmed : null, last_failure: rec.last_failure || null };
  });
  return { rows, current: rows.find((r) => r.status !== 'confirmed') || null };
}
const stepLabel = (row) => `Step ${row.n} of ${D.STEPS.length} (${row.title})`;
const stepReport = (stageId, row) => `reports/${stageId}/steps/step-${row.n}-r${row.round}.md`;
function stepsProblems(ctx, stageId) {
  return stepBoard(ctx, stageId).rows.filter((r) => r.status !== 'confirmed').map((r) => `${stepLabel(r)} is ${r.status === 'changed' ? 'no longer what the Product Manager confirmed: its files, or the step it builds on, changed' : 'not confirmed'}. Run: next ${ctx.slug}`);
}
function requireStep(ctx, verb) {
  const open = firstOpenStage(ctx.rootDir, ctx.solutionDir, ctx.state);
  if (!open || !D.stepsOf(open.id).length) refuse(`The design system is built in steps during ${phaseName(DIRECTION_STAGE)} and ${phaseName(VISUAL_STAGE)}. ${open ? `The phase that is open is "${open.id}".` : 'Every phase is confirmed.'}`);
  requireCurrent(ctx, open.id, verb);
  const st = ctx.state.stages[open.id];
  if (st.status !== 'in_progress') refuse(`Stage "${open.id}" is ${st.status.replace('_', ' ')}. Its steps run while it is in progress: begin ${ctx.slug} ${open.id}`);
  const board = stepBoard(ctx, open.id);
  return { stageId: open.id, st, board, row: board.current, step: board.current ? D.stepByKey(board.current.n) : null };
}
// A step whose files are, byte for byte, those of the published design
// system was confirmed when that version was: it stands as it is.
function asPublished(ctx, step) {
  const part = partOfStage(step.stage);
  const P = SYSTEM_PARTS[part];
  const latest = latestVersion(ctx.rootDir);
  if (!latest || !step.files.every((f) => f.startsWith(`${P.dir}/`))) return null;
  const same = step.files.every((f) => {
    const [mine, theirs] = [path.join(ctx.solutionDir, f), path.join(versionDir(ctx.rootDir, latest, part), f.slice(P.dir.length + 1))];
    return exists(mine) && exists(theirs) && sha256(fs.readFileSync(mine)) === sha256(fs.readFileSync(theirs));
  });
  return same ? latest : null;
}
const stepOn = (ctx, step) => Object.fromEntries(step.needs.map((n) => [n, stepRecord(ctx, D.stepByKey(n)).digest]));

function stepSubmit(ctx) {
  const { stageId, row, step } = requireStep(ctx, 'hand in a step');
  if (!row) refuse(`Every step of "${stageId}" is confirmed. The Head of Design finishes the phase, then: submit ${ctx.slug} ${stageId}`);
  const rec = stepRecord(ctx, step);
  const res = stepCheck(ctx, step);
  ranCheck(ctx, stageId, 'files of a design system step', res.problems.length, { where: `step ${step.n}` });
  if (res.problems.length) refuse(`${stepLabel(row)} is not ready:\n- ${res.problems.slice(0, 40).join('\n- ')}${res.problems.length > 40 ? `\n- and ${res.problems.length - 40} more` : ''}`);
  if (['submitted', 'checked'].includes(rec.status) && rec.digest === res.digest) refuse(`${stepLabel(row)} is already handed in and waits for ${rec.status === 'submitted' ? `the ${roleTitle('design-auditor')}` : `the ${LEAD_ROLE}`}. Run: next ${ctx.slug}`);
  if (rec.status === 'back' && rec.digest === res.digest) refuse(`Nothing in ${step.files.join(', ')} changed since ${stepLabel(row)} was sent back. The ${who('design-lead')} answers what it was sent back for first.`);
  const wrote = step.n === 6 ? writeDesignGenerated(ctx) : [];
  Object.assign(rec, { status: 'submitted', round: rec.round + 1, digest: res.digest, submitted_at: now(), check: null, confirmed: null, on: null });
  const version = asPublished(ctx, step);
  if (!version) ranAgent(ctx, stageId, 'design-lead', 'maker', { where: `step ${step.n}`, round: rec.round });
  if (version) {
    Object.assign(rec, { status: 'confirmed', confirmed: { as_published: version, at: now() }, on: stepOn(ctx, step) });
    log(ctx.state, 'step-as-published', stageId, `step ${step.n}, version ${version}`);
  } else log(ctx.state, 'step-submitted', stageId, `step ${step.n}, round ${rec.round}`);
  saveState(ctx.solutionDir, ctx.state);
  checkpoint(ctx, `${phaseWord(stageId)} ${stageIndex(stageId) + 1} ${stageId}, step ${step.n} ${version ? 'stands as published' : 'handed in'}`);
  for (const w of wrote) console.log(`Wrote ${w}`);
  if (version) { console.log(`${stepLabel(row)} is, byte for byte, what design system version ${version} holds, and the orchestrator's checks pass for ${ctx.slug}: it is confirmed as it stands. Run: next ${ctx.slug}`); return; }
  const report = stepReport(stageId, { ...row, round: rec.round });
  console.log(`${stepLabel(row)} is handed in (round ${rec.round}) and passed the orchestrator's own checks. Dispatch a fresh ${who('design-auditor')} for this step only: it reads ${step.files.join(', ')} and writes ${report} ("# Step ${step.n} audit by design-auditor, round ${rec.round}"). Record it with: step ${ctx.slug} check --agent design-auditor --report ${report}`);
}

function stepChecked(ctx, opt) {
  const { stageId, row, step } = requireStep(ctx, 'have a step checked');
  if (!row || row.status !== 'submitted') refuse(`${row ? stepLabel(row) : 'No step'} is not handed in. Run: next ${ctx.slug}`);
  const rec = stepRecord(ctx, step);
  const agent = String(opt.agent || '').replace(/^atelier:/, '');
  if (agent !== 'design-auditor') refuse(`A step of the design system is checked by the ${who('design-auditor')}. Its maker never checks it, and neither does the ${LEAD_ROLE}, who confirms it afterwards.`);
  if (typeof opt.report !== 'string') refuse('A step check needs --report <file>: the checker\'s written report.');
  const reportPath = path.resolve(ctx.solutionDir, opt.report);
  const reportRel = path.relative(ctx.solutionDir, reportPath).split(path.sep).join('/');
  if (!isInside(path.join(ctx.solutionDir, 'reports', stageId, 'steps'), reportPath) || !exists(reportPath) || fs.statSync(reportPath).size < MIN_REPORT_BYTES) refuse(`Report ${opt.report} must be a real report saved under reports/${stageId}/steps/ in the solution folder.`);
  const text = fs.readFileSync(reportPath, 'utf8');
  const read = readAuditReport(text);
  if (read.problems.length) refuse(`Report ${opt.report} cannot be read as an audit: ${read.problems.join('; ')}. The checker corrects its report. Nobody else edits it.`);
  if (read.agent !== agent) refuse(`Report ${opt.report} says it was written by "${read.agent}", not by "${agent}".`);
  if (read.round !== rec.round) refuse(`Report ${opt.report} says it is of round ${read.round ?? '(none)'}, and this hand-in of the step is round ${rec.round}. Its first heading reads "# Step ${step.n} audit by design-auditor, round ${rec.round}".`);
  const heading = text.split(/\r?\n/).find((line) => /^#\s/.test(line)) || '';
  if (!new RegExp(`\\bstep ${step.n}\\b`, 'i').test(heading)) refuse(`Report ${opt.report} does not name the step in its first heading. It reads "# Step ${step.n} audit by design-auditor, round ${rec.round}".`);
  for (const key of ['blocking', 'major', 'minor']) if (read.listed[key] !== read.counts[key]) refuse(`Report ${opt.report} states ${read.counts[key]} ${key} finding(s) but lists ${read.listed[key]} under headings like "### F-1 (${key}) title".`);
  if (stepCheck(ctx, step).digest !== rec.digest) refuse(`The files of ${stepLabel(row)} changed after it was handed in. Run: step ${ctx.slug} submit again, and the checker reads what is there now.`);
  const pass = read.verdict === 'pass';
  if (pass && (read.counts.blocking || read.counts.major)) refuse(`A pass with ${read.counts.blocking} blocking and ${read.counts.major} major finding(s) is not a pass.`);
  if (!pass && !read.counts.blocking && !read.counts.major) refuse(`A ${read.verdict} verdict names at least one blocking or major finding.`);
  rec.check = { agent, verdict: pass ? 'pass' : 'fail', report: reportRel, summary: read.titles.slice(0, 3).join('; ') || (pass ? 'no blocking or major finding' : 'see the report'), at: now(), round: rec.round };
  keepReport(ctx, reportRel);
  if (pass) rec.status = 'checked';
  else { rec.status = 'back'; rec.backs = (rec.backs || 0) + 1; rec.last_failure = { round: rec.round, by: agent, report: reportRel, summary: rec.check.summary }; }
  ranAgent(ctx, stageId, agent, 'checker', { where: `step ${step.n}`, round: rec.round, ...counted(rec.check.verdict, read.counts) });
  log(ctx.state, `step-check-${rec.check.verdict}`, stageId, `step ${step.n}: ${rec.check.summary}`);
  const asked = registerQuestions(ctx, stageId, agent, reportRel, text);
  saveState(ctx.solutionDir, ctx.state);
  checkpoint(ctx, `${phaseWord(stageId)} ${stageIndex(stageId) + 1} ${stageId}, step ${step.n} checked: ${rec.check.verdict}`);
  if (asked) console.log(`${agent} raised domain questions in ${reportRel}, kept as ${asked}. They go to the user, and no phase can be confirmed while one is open.`);
  console.log(pass
    ? `${stepLabel(row)} passed its check. Now you, the ${LEAD_ROLE}, read the step and the report (${reportRel}) and decide: step ${ctx.slug} confirm --why "<why it serves this product, in full sentences>", or step ${ctx.slug} back --why "<what must change>".`
    : `${stepLabel(row)} failed its check (${reportRel}). The ${who('design-lead')} answers every finding, then: step ${ctx.slug} submit. Run: next ${ctx.slug}`);
}

function stepDecide(ctx, opt, confirm) {
  const { stageId, row, step } = requireStep(ctx, confirm ? 'confirm a step' : 'send a step back');
  if (!row || row.status !== 'checked') refuse(`${row ? `${stepLabel(row)} is ${row.status === 'submitted' ? `handed in and waits for the ${roleTitle('design-auditor')}` : 'not handed in'}` : 'No step waits'}. The ${LEAD_ROLE} decides on a step after the ${roleTitle('design-auditor')} passed it. Run: next ${ctx.slug}`);
  const rec = stepRecord(ctx, step);
  const why = typeof opt.why === 'string' ? opt.why.trim() : '';
  if (why.length < MIN_WHY_CHARS) refuse(`A step is ${confirm ? 'confirmed' : 'sent back'} with the reason, in full sentences the user can read later: --why "<${confirm ? 'why this step serves this product as it stands' : 'what must change, and why'}>" (at least ${MIN_WHY_CHARS} characters).`);
  if (stepCheck(ctx, step).digest !== rec.digest) refuse(`The files of ${stepLabel(row)} changed after it was checked. Run: step ${ctx.slug} submit again.`);
  if (confirm) {
    Object.assign(rec, { status: 'confirmed', confirmed: { by: LEAD_ROLE, why, at: now() }, on: stepOn(ctx, step) });
    log(ctx.state, 'step-confirmed', stageId, `step ${step.n}: ${why}`);
  } else {
    Object.assign(rec, { status: 'back', backs: (rec.backs || 0) + 1, last_failure: { round: rec.round, by: LEAD_ROLE, why, summary: why } });
    log(ctx.state, 'step-back', stageId, `step ${step.n}: ${why}`);
  }
  saveState(ctx.solutionDir, ctx.state);
  checkpoint(ctx, `${phaseWord(stageId)} ${stageIndex(stageId) + 1} ${stageId}, step ${step.n} ${confirm ? 'confirmed' : 'sent back'}`);
  console.log(`${stepLabel(row)} is ${confirm ? 'confirmed' : 'sent back'}. Run: next ${ctx.slug}`);
}

// An earlier step is opened again. The steps that build on it run again once
// it is confirmed with other content; the others stand.
function stepReopen(ctx, key, opt) {
  const { stageId } = requireStep(ctx, 'reopen a step');
  const step = D.stepByKey(key);
  if (!step || step.stage !== stageId || !stepsApplying(ctx, stageId).includes(step)) refuse(`"${key}" is not a step of "${stageId}". Its steps: ${stepsApplying(ctx, stageId).map((x) => `${x.n} (${x.title})`).join(', ')}.`);
  const rec = stepRecord(ctx, step);
  if (rec.status !== 'confirmed') refuse(`Step ${step.n} (${step.title}) is not confirmed, so there is nothing to reopen. Run: next ${ctx.slug}`);
  const why = typeof opt.why === 'string' ? opt.why.trim() : '';
  if (why.length < MIN_REASON_CHARS) refuse('A step is reopened with the reason: --why "<what must change>".');
  Object.assign(rec, { status: 'open', confirmed: null, last_failure: { round: rec.round, by: LEAD_ROLE, why, summary: why } });
  log(ctx.state, 'step-reopened', stageId, `step ${step.n}: ${why}`);
  saveState(ctx.solutionDir, ctx.state);
  checkpoint(ctx, `${phaseWord(stageId)} ${stageIndex(stageId) + 1} ${stageId}, step ${step.n} reopened`);
  const after = D.STEPS.filter((x) => x.needs.includes(step.n)).map((x) => `${x.n} (${x.title})`);
  console.log(`Step ${step.n} (${step.title}) is open again.${after.length ? ` Once it is confirmed with other content, only what builds on it runs again: ${after.join(', ')}.` : ' No other step builds on it.'} Run: next ${ctx.slug}`);
}

// What code writes from the model once the components and the choosing rules
// stand: the component each mark resolves to, and the page that shows every
// component in every variant.
function writeDesignGenerated(ctx) {
  const model = solutionModel(ctx);
  if (!model.choices) return [];
  const out = [];
  const put = (rel, content) => { const file = path.join(ctx.solutionDir, rel); if (exists(file) && fs.readFileSync(file, 'utf8') === content) return; fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, content); out.push(rel); };
  put(D.CHOICES_FILE, D.choicesContent(ctx.solutionDir, model.choices.choices));
  if (interfaceAnswers(ctx.solutionDir).phases[VISUAL_STAGE].html) put(`${D.LOOK_DIR}/preview/index.html`, D.previewHtml({ name: ctx.state.name || ctx.slug, components: model.components.components, tokens: model.tokens.tokens, note: GENERATED_NOTE }));
  return out;
}

// ---------- gaps a maker leaves ----------
// An id of the spec that a phase should name and does not is a gap. A gap
// blocks the hand-in unless the maker lists it, with its reason, in the
// phase's own list: "gaps": [{ "id": "...", "why": "..." }]. The user is
// shown each one when they confirm.
function gapsLeft(ctx, stageId, group) {
  const ids = [...new Set(Object.values(group || {}).flat())];
  let given = [];
  try { const data = readJson(path.join(ctx.solutionDir, phaseListFile(stageId))); given = Array.isArray(data.gaps) ? data.gaps : []; } catch { /* no list: nothing is waived */ }
  const listed = given.filter((g) => g && typeof g.id === 'string' && ids.includes(g.id) && String(g.why || '').trim().length >= MIN_REASON_CHARS).map((g) => ({ id: g.id, why: String(g.why).trim() }));
  return { listed, unlisted: ids.filter((id) => !listed.some((g) => g.id === id)) };
}

// ---------- who is dispatched, and how hard it works ----------
// Each agent's file names its model and its effort. Work that was sent back
// twice is given more effort, and work sent back a third time a stronger
// model: the orchestrator says so, nobody has to remember it.
const MODELS = ['haiku', 'sonnet', 'opus', 'fable'];
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];
function dispatchOf(agent, failed = 0) {
  let text = '';
  try { text = fs.readFileSync(path.join(PLUGIN_DIR, 'agents', `${agent}.md`), 'utf8').split(/^---\s*$/m)[1] || ''; } catch { /* an agent without a file keeps its defaults */ }
  const own = (key, list) => { const m = new RegExp(`^${key}:\\s*(\\S+)`, 'm').exec(text); return m && list.includes(m[1]) ? m[1] : null; };
  const up = (list, v) => (v ? list[Math.min(list.indexOf(v) + 1, list.length - 1)] : null);
  const [model, effort] = [own('model', MODELS), own('effort', EFFORTS)];
  return { agent, effort: failed >= 2 ? up(EFFORTS, effort) : effort, model: failed >= 3 ? up(MODELS, model) : model, sent_back: failed, raised: failed >= 2 };
}
const dispatchLine = (d) => (d.raised ? ` This work was sent back ${d.sent_back} times, so dispatch the ${roleTitle(d.agent)} with ${d.effort ? `effort "${d.effort}"` : 'more effort'}${d.sent_back >= 3 && d.model ? ` and the model "${d.model}"` : ''} for this run.` : '');

// ---------- what code checks at a hand-in ----------
const planInterface = (plan) => {
  const i = plan && plan.interface && typeof plan.interface === 'object' && !Array.isArray(plan.interface) ? plan.interface : {};
  const open = i.open && typeof i.open === 'object' ? i.open : {};
  const str = (v) => (typeof v === 'string' && v.trim() ? v.trim() : '');
  return { given: Boolean(plan && plan.interface), paths: (Array.isArray(i.paths) ? i.paths : []).map(str).filter(Boolean), components: str(i.components), components_css: str(i.components_css), open: { kind: str(open.kind), start: str(open.start), base: str(open.base), wait: Number(open.wait) > 0 ? Number(open.wait) : null, openers: str(open.openers) } };
};
// The places a slice of the build plan builds.
const placesOf = (slice) => (Array.isArray(slice && slice.places) ? slice.places.filter((p) => typeof p === 'string') : []);

// The model, packed for the readers, with the choices as they were resolved
// when the visual design system was confirmed.
function conformModel(ctx) {
  const spec = loadSpec(ctx.solutionDir);
  const model = solutionModel(ctx, spec);
  const problems = [];
  if (!model.choices) return { problems: [`${D.CHOICES_FILE} is there, and ${D.COMPONENTS_FILE} or ${D.CHOOSING_FILE} is not: the components cannot be read.`] };
  let made = null;
  try { made = readJson(path.join(ctx.solutionDir, D.CHOICES_FILE)); } catch { /* told below */ }
  if (!made || made.made_from !== D.choicesDigest(ctx.solutionDir) || JSON.stringify(made.choices) !== JSON.stringify(model.choices.choices)) problems.push(`${D.CHOICES_FILE} is not what the marks and the choosing rules give. Nobody edits it: it is computed when the visual design system is handed in.`);
  problems.push(...model.problems);
  const exceptions = D.readExceptions(ctx.solutionDir, spec);
  problems.push(...exceptions.problems);
  const texts = loadTexts(ctx.solutionDir);
  return { problems, model, exceptions, packed: packModel(model, { texts: texts.texts, exceptions, solutionDir: ctx.solutionDir }), names: D.tokenNames(model.tokens.tokens) };
}
const dueOf = (model, places) => {
  const choices = model.choices.choices.filter((c) => !places || places.includes(c.place));
  const states = model.marks.places.filter((p) => !places || places.includes(p.id)).flatMap((p) => p.states.map((s) => ({ place: p.id, state: s })));
  return { choices, states };
};
const findingLine = (f) => `${f.file && f.file !== '.' ? `${f.file}${f.line ? `:${f.line}` : ''}: ` : ''}${f.text.charAt(0).toUpperCase()}${f.text.slice(1)}`;

// Source: every look value in the interface code is a token, and each
// component is built once. `places` limits it to what is built so far.
function conformSource(ctx, where, places = null) {
  if (!conforms(ctx)) return { applies: false, problems: [] };
  const c = conformModel(ctx);
  if (!c.model || c.problems.length) return { applies: true, problems: c.problems };
  const due = dueOf(c.model, places);
  const known = Object.keys(c.packed.components);
  const readAs = readAsOf(ctx);
  let findings;
  if (where === 'prototype') {
    const generated = new Set(generatedFiles(ctx, 'prototype').map((g) => g.file));
    const files = listFiles(path.join(ctx.solutionDir, 'design', 'prototype')).filter((f) => !generated.has(f));
    findings = sourceCheck({ files, base: ctx.solutionDir, components: null, cssNames: c.names, readAs, due: due.choices, exceptions: c.exceptions, known });
  } else {
    const projectDir = path.dirname(ctx.rootDir);
    const plan = loadBuildPlan(ctx.solutionDir) || {};
    const i = planInterface(plan);
    const generated = new Set(generatedFiles(ctx, 'build').map((g) => g.file));
    const files = i.paths.flatMap((p) => listFiles(path.resolve(projectDir, p))).filter((f) => !generated.has(f));
    findings = sourceCheck({ files, base: projectDir, components: path.resolve(projectDir, i.components), cssNames: c.names, readAs, due: due.choices, exceptions: c.exceptions, known });
  }
  return { applies: true, problems: findings.map(findingLine), findings };
}

// Running: code opens every place in every state that is due and reads what
// really shows. `cwd` is where the product runs (a clean copy, for the build).
function conformRunning(ctx, where, { cwd = null, places = null } = {}) {
  if (!conforms(ctx)) return { applies: false, problems: [], record: null };
  const c = conformModel(ctx);
  if (!c.model || c.problems.length) return { applies: true, problems: c.problems, record: null };
  if (runsOff()) return { applies: true, problems: ['The orchestrator opens every place itself and reads what shows, and runs are switched off here (ATELIER_RUN). Nobody\'s word stands in for that.'], record: null };
  const due = dueOf(c.model, places);
  const kind = readAsOf(ctx);
  const sizes = kind === 'browser' ? screenSizes(loadSpec(ctx.solutionDir)) : [];
  let res;
  if (where === 'prototype') {
    const o = readOpeners(path.join(ctx.solutionDir, PROTOTYPE_OPENERS));
    if (o.problem) return { applies: true, problems: [`${PROTOTYPE_OPENERS}: ${o.problem}`], record: null };
    res = runningCheck({ kind, cwd: ctx.solutionDir, openers: o.openers, due: due.states, packed: c.packed, sizes, timeout: runTimeout() });
  } else {
    const plan = loadBuildPlan(ctx.solutionDir) || {};
    const i = planInterface(plan);
    const outside = new Set((Array.isArray(plan.outside_services) ? plan.outside_services : []).map((x) => String((x && x.name) || x || '').trim()));
    const strangers = c.exceptions.embedded.map((e) => e.service).filter((sv) => !outside.has(sv));
    if (strangers.length) return { applies: true, problems: [`${D.EXCEPTIONS_FILE} names content embedded from ${strangers.join(', ')}, and the build plan lists no such outside service ("outside_services": [{ "name": "...", "what": "..." }]).`], record: null };
    const o = readOpeners(path.resolve(cwd, i.open.openers));
    if (o.problem) return { applies: true, problems: [`${i.open.openers}: ${o.problem} The ${roleTitle('tester')} writes it.`], record: null };
    res = runningCheck({ kind, cwd, start: i.open.start || null, base: i.open.base || null, wait: i.open.wait, openers: o.openers, due: due.states, packed: c.packed, sizes, timeout: runTimeout() });
  }
  return { applies: true, problems: res.problems, record: { read_as: kind, ...(sizes.length ? { sizes } : {}), opened: res.places.filter((p) => p.opened).length, of: due.states.length * (sizes.length || 1), places: res.places } };
}
const PROTOTYPE_OPENERS = 'design/prototype/openers.json';
// Said at the start and with every next step, so that a missing browser is
// found by the user on the first day and not by a hand-in on the last.
function browserNote(ctx = null) {
  if (ctx) { const i = interfaceAnswers(ctx.solutionDir); if (i.declared && i.read_as !== 'browser') return ''; }
  const lack = browserProblem();
  return lack ? `NOT READY TO CHECK SCREENS: ${lack} If the product has screens, the orchestrator opens each of them itself from the prototype on, and nothing can be handed in there without it.` : '';
}
const listed = (problems, n = 30) => `- ${problems.slice(0, n).join('\n- ')}${problems.length > n ? `\n- and ${problems.length - n} more` : ''}`;

// ---------- the tests, run by the orchestrator ----------
// What a run must prove for a product built here. What an imported product
// already did is held by its safety net, as found.
function proofDuty(ctx, trace = traceReport(ctx)) {
  const found = new Set(trace.as_found || []);
  return trace.must_prove.filter((id) => !found.has(id));
}
// Which of the product's ids the orchestrator breaks on purpose: every one a
// slice built here covers. What an import recorded as found has nobody who
// knows how to break it safely; its safety net is reviewed by the Senior
// Software Engineer, until a change gives the id a slice of its own.
function breakDuty(ctx, trace = traceReport(ctx)) {
  const plan = loadBuildPlan(ctx.solutionDir) || {};
  const built = new Set((Array.isArray(plan.slices) ? plan.slices : []).filter((x) => x && !x.as_found).flatMap((x) => (Array.isArray(x.covers) ? x.covers : [])));
  const found = new Set(trace.as_found || []);
  const ids = trace.must_prove.filter((id) => built.has(id) || !found.has(id));
  return { ids, asFound: trace.must_prove.filter((id) => !ids.includes(id)) };
}
// Reads the result of every single test of a run and says which ids it proves.
function readRun(plan, cwd, run, ids) {
  const res = testResults(plan, cwd, run.output);
  if (res.problem) return { tests: [], proven: [], unproven: ids.map((id) => ({ id, why: 'no test result could be read' })), problem: res.problem };
  return { tests: res.tests, ...provenBy(res.tests, ids, checkerTestTexts(cwd, plan.test_paths)), problem: null };
}
const unprovenLine = (list) => `No test that ran and passed proves: ${list.slice(0, 20).map((u) => `${u.id} (${u.why})`).join('; ')}${list.length > 20 ? `; and ${list.length - 20} more` : ''}. An id is proven by a test whose name holds it ("R-01 refuses a second request"), which ran and passed. The ${roleTitle('tester')} names its tests so.`;

// The run behind the QA Engineer's pass of a sprint: the tests in a clean
// copy, read test by test, and every place built so far opened and read.
// Then each rule of the slice is broken on purpose, and its test must fail.
// Returns { problems, more }: `more` when the time for one command is up.
function sprintRun(ctx, row, rec, mustProve, places) {
  if (runsOff()) return { problems: ['The orchestrator runs the tests itself before the QA Engineer\'s pass counts, and runs are switched off here (ATELIER_RUN).'], more: 0 };
  const started = Date.now();
  let kept = null;
  let more = 0;
  const plan = loadBuildPlan(ctx.solutionDir) || {};
  const spec = loadSpec(ctx.solutionDir);
  const all = (spec.extensions || []).map((x) => x.id);
  const dest = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-sprint-'));
  const problems = [];
  const record = { at: now(), hand_in: handInMark(rec.digest), command: plan.test_command, ok: false, tests: [], proven: [], unproven: [], read: null, broken: null };
  try {
    copySetup(ctx, { off: [], settings: settingsFor(spec, all) }, dest, null);
    const r = runProduct(dest, plan.setup_command, plan.test_command, true, () => { kept = snapshot(dest); });
    record.seconds = (r.run || r.setup).seconds;
    if (!r.ok) ranCheck(ctx, 'build', 'the tests, run in a clean copy', 1, { where: row.id });
    if (!r.ok) problems.push(`The tests do not pass in a clean copy of the product: ${runLine(r)}\n${COPY_HOLDS} If they pass in the project, the product needs a file the plan does not name: the Solution Architect adds it under "project_files".`);
    else {
      const read = readRun(plan, dest, r.run, mustProve);
      Object.assign(record, { tests: read.tests, proven: read.proven, unproven: read.unproven });
      if (read.problem) problems.push(read.problem);
      else if (read.unproven.length) problems.push(unprovenLine(read.unproven));
      ranCheck(ctx, 'build', 'the tests, run in a clean copy', read.problem ? 1 : read.unproven.length, { where: row.id });
      const shown = conformRunning(ctx, 'build', { cwd: dest, places });
      record.read = shown.record;
      if (shown.record) ranCheck(ctx, 'build', 'screens opened and read at the users\' sizes', shown.problems.length, { where: row.id });
      problems.push(...shown.problems);
      // Every walk the QA Engineer wrote a route for so far is followed on the product.
      if (!problems.length) {
        const walked = followWalks(ctx, 'build', { cwd: dest, complete: false, where: row.id });
        if (walked.applies) ranCheck(ctx, 'build', 'guidebook: walks followed on the product', walked.problems.length, { where: row.id });
        if (walked.applies) record.walks = { followed: walked.ids || [], of: walked.of || 0 };
        if (walked.problems.length) problems.push(`The orchestrator followed the walks of the guidebook on the product, and:\n${listed(walked.problems, 20)}`);
      }
      if (!problems.length) {
        const b = breakRules(ctx, plan, dest, mustProve, read.tests, kept, started);
        record.broken = b.record;
        problems.push(...b.problems);
        more = b.more;
        if (b.problems.length || !more) ranCheck(ctx, 'build', 'each rule broken on purpose', b.problems.length, { where: row.id });
      }
    }
    record.ok = !problems.length;
    record.problems = problems;
  } finally { if (kept) kept.drop(); fs.rmSync(dest, { recursive: true, force: true }); }
  if (more) Object.assign(record, { ok: false, unfinished: `${more} rule(s) still to be broken` });
  writeJson(path.join(ctx.solutionDir, sprintDir(row.id), `run-r${rec.round}.json`), record);
  return { problems, more };
}

// ---------- each rule, broken on purpose ----------
// What held is kept, id by id, with the fingerprint of what it rests on, so
// that a command that ran out of time goes on where it stopped and an
// unchanged rule is not broken again.
const BREAKS_PROOF = 'reports/build/breaks-proof.json';
function readBroken(ctx) {
  try { const d = readJson(path.join(ctx.solutionDir, BREAKS_PROOF)); return d && d.ids && typeof d.ids === 'object' ? d.ids : {}; } catch { return {}; }
}
// Which of these ids are shown, are left to the Senior Software Engineer, or
// are still to be broken, for the files as they stand at `cwd`.
function brokenStanding(ctx, plan, cwd, ids) {
  const checked = checkBreaks(cwd, plan, ids);
  const known = readBroken(ctx);
  const texts = checkerTestTexts(cwd, plan.test_paths);
  const todo = [];
  const held = [];
  for (const x of checked.breaks) {
    const key = breakKey(cwd, plan, x, texts);
    if (known[x.id] && known[x.id].key === key) held.push({ id: x.id, ...known[x.id] });
    else todo.push({ ...x, key });
  }
  return { ...checked, held, todo };
}
function breakRules(ctx, plan, dest, ids, before, kept, started) {
  const s = brokenStanding(ctx, plan, dest, ids);
  if (s.problems.length) return { problems: s.problems.map((p) => `How to break each rule is not written down as it must be: ${p}`).concat([BREAKS_HELP]), more: 0, record: null };
  const limit = runTimeout();
  const out = s.todo.length ? breakEach({ cwd: dest, plan, breaks: s.todo, before, kept, run: () => runCommand(plan.test_command, dest, limit, { keep: true }), setup: () => runCommand(plan.setup_command, dest, limit), until: started + proveBudget() * 1000 }) : { results: [], left: 0, problem: null };
  const held = [...s.held];
  if (!out.problem) {
    const known = readBroken(ctx);
    for (const r of out.results.filter((x) => x.ok)) {
      const { id, ok, ...rest } = r;
      known[id] = { key: s.todo.find((x) => x.id === id).key, at: now(), ...rest };
      held.push({ id, ...known[id] });
    }
    writeJson(path.join(ctx.solutionDir, BREAKS_PROOF), { note: 'Written by the orchestrator: each rule it broke on purpose in a copy, and the tests that then failed.', ids: known });
  }
  const failed = out.results.filter((x) => !x.ok);
  const problems = out.problem ? [out.problem] : failed.map((r) => `${r.id}: ${r.why}${r.passes ? `. The orchestrator broke it in ${r.file} (${String(r.effect).trim()}) and no test noticed. Either the test checks nothing, and the ${roleTitle('tester')} writes it again from the spec, or the break does not break the rule, and the ${roleTitle('builder')} corrects ${BREAKS_FILE}` : ''}`);
  return { problems, more: problems.length ? 0 : out.left, record: { held: held.map(({ id, file, effect, fell, others_fell, others }) => ({ id, file, effect, fell, others_fell, others })), left_to_review: s.left, failed: failed.map(({ id, why }) => ({ id, why })) } };
}
const brokenLine = (n, left) => `${n ? `The orchestrator broke ${n} rule(s) on purpose, one at a time, and each time a test named with that rule failed.` : 'No rule was broken by the orchestrator.'}${left.length ? ` ${left.length} cannot be broken safely by code and are left to the ${roleTitle('code-reviewer')}, who says of each, by its id, whether its test would fail: ${left.map((x) => `${x.id} (${x.why})`).join('; ')}.` : ''}`;

// ---------- files of phases that are not open ----------
// The hooks stop an agent's file tools from writing where no phase is open.
// A shell command can still write anywhere. So at every command that moves
// work the orchestrator looks itself: the files of every phase after the open
// one, and every report it recorded, are what they were when it last looked.
const UNTOUCHED_FILE = `${LOCKS_DIRNAME}/untouched.json`;
const KEPT_REPORTS = `${LOCKS_DIRNAME}/reports`;
const KEPT_FILES = `${LOCKS_DIRNAME}/kept`;
// Puts back what changed where no work is open. Returns what it did.
function restoreUntouched(ctx, d) {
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
function laterStages(ctx) {
  const open = firstOpenStage(ctx.rootDir, ctx.solutionDir, ctx.state);
  const ids = idsOf(ctx.state);
  return open ? ids.slice(open.index + 1) : [];
}
const stageManifest = (ctx, stageId) => Object.fromEntries([...lockedFiles(ctx.rootDir, ctx.solutionDir, stageId).files].map(([rel, file]) => [rel, sha256(fs.readFileSync(file))]));
function readUntouched(ctx) {
  const file = path.join(ctx.solutionDir, UNTOUCHED_FILE);
  if (!ctx.state.untouched || !exists(file)) return null;
  const body = fs.readFileSync(file);
  // The list is kept beside the state, and the state holds its fingerprint.
  if (sha256(body) !== ctx.state.untouched) return null;
  try { return JSON.parse(body); } catch { return null; }
}
function untouchedDiff(ctx) {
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
function untouchedMessage(ctx, diff) {
  const names = (label, list) => (list.length ? ` ${label}: ${short(list)}.` : '');
  const lines = diff.map((d) => `${d.stage === 'reports' ? 'Reports the orchestrator recorded' : `Phase "${d.stage}", which is not open`}:${names('added', d.added)}${names('changed', d.changed)}${names('removed', d.removed)}`);
  return `Files changed where no work is open, by something other than the orchestrator:\n- ${lines.join('\n- ')}\nNothing goes on until they are as they were. Put them back with: restore ${ctx.slug} ${diff[0].stage}${diff.length > 1 ? ' (then the others)' : ''}. If the user says they are right as they stand: accept-files ${ctx.slug} --by <name> --words "<their reply>". A phase is changed by reopening it, never around the orchestrator.`;
}
// What stands now becomes what the next command compares with.
function settleUntouched(ctx, { accept = false } = {}) {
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
function keepReport(ctx, rel) {
  const from = path.join(ctx.solutionDir, rel);
  const to = path.join(ctx.solutionDir, KEPT_REPORTS, rel);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
  (ctx.newReports || (ctx.newReports = [])).push(rel);
}
// The commands that move work. The others only read, or put things right.
const MOVES_WORK = new Set(['begin', 'submit', 'audit', 'confirm', 'sprint', 'step', 'generate', 'prove', 'export', 'run', 'edition', 'endorse', 'take-version', 'keep-pin']);
// These leave things as the next command should find them.
const SETTLES = new Set(['reopen', 'restore', 'accept-files', 'init', 'import']);
let currentCommand = null;
let lastCtx = null;

// ---------- the design system: drafts, versions, pins ----------

function copySystem(from, to) {
  fs.rmSync(to, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.cpSync(from, to, { recursive: true });
}

function writeTemplate(dir, part) {
  fs.rmSync(dir, { recursive: true, force: true });
  for (const [rel, content] of Object.entries(DESIGN_SYSTEM_TEMPLATE[part])) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), content);
  }
}

// Every solution works on its own copy of each part of the design system.
// The stage that owns a part starts from the latest published version of it,
// or from an empty template when nothing is published yet. A copy that is
// still exactly the version the solution pinned moves up by itself to a newer
// version that only adds to it.
function seedPart(ctx, part) {
  const { rootDir, solutionDir } = ctx;
  const P = SYSTEM_PARTS[part];
  const copy = partDir(solutionDir, part);
  const latest = latestVersion(rootDir);
  if (!exists(path.join(copy, P.manifest))) {
    const from = latest ? versionDir(rootDir, latest, part) : null;
    if (from && exists(path.join(from, P.manifest))) copySystem(from, copy);
    else writeTemplate(copy, part);
    ctx.state.system_base = { ...(ctx.state.system_base || {}), [part]: from ? latest : 0 };
    const made = readManifest(copy, part);
    if (made && Number.isInteger(made.version) && made.version >= 1) return `${ctx.slug} starts from published version ${latest} of the design system's ${P.holds}, copied to ${P.dir}/.`;
    return part === 'rules'
      ? `No design system is published in this workspace yet. Its empty rules are in ${P.dir}/: this design direction builds version 1.`
      : `The design system of this workspace has no look yet. An empty one is in ${P.dir}/: this stage builds it, for the components the wireframes use, as version ${latest + 1}.`;
  }
  const lock = readPartLock(solutionDir, part);
  if (lock && latest > lock.version && partDigest(copy) === lock.digest) {
    const cmp = comparePart(part, copy, versionDir(rootDir, latest, part));
    if (cmp.kind === 'additive') {
      copySystem(versionDir(rootDir, latest, part), copy);
      ctx.state.system_base = { ...(ctx.state.system_base || {}), [part]: latest };
      return `${ctx.slug} moved from version ${lock.version} to version ${latest} of the design system's ${P.holds}, which only adds to it.`;
    }
    const kept = ctx.state.design_system_kept;
    if (cmp.kind === 'breaking' && !(kept && kept.version === latest)) return `Note: design system version ${latest} is published and changes things ${ctx.slug} was designed against. The user decides between "take-version" and "keep-pin" before this stage can be submitted.`;
  }
  return '';
}

// Does a file the user wrote hold a brand value? One word of the value that
// carries meaning (three characters or more) must stand in it.
function sourceHolds(file, value) {
  // The value itself, as written, must stand in the user's file: one word of
  // it found somewhere proves nothing.
  const wanted = plainWords(String(value ?? ''));
  if (!wanted) return true;
  let hay = '';
  try { hay = ` ${plainWords(fs.readFileSync(file, 'utf8'))} `; } catch { return false; }
  return hay.includes(` ${wanted} `);
}

// The gates every part of the design system passes before its stage is
// submitted: all its files, brand facts that come from the user, and a
// version number that is honest about what changed. Adds to `problems` and
// returns the pin and whether the part will be published.
function validatePart(ctx, part, problems) {
  const { rootDir, solutionDir } = ctx;
  const P = SYSTEM_PARTS[part];
  const copy = partDir(solutionDir, part);
  // The preview page of the look is asked of a product whose look opens in
  // a browser. Another form names its own file to open (requiredFiles).
  const visual = part === 'look' ? interfaceAnswers(solutionDir).phases[VISUAL_STAGE] : null;
  const asked = P.files.filter((f) => !(visual && !visual.html && f === 'preview/index.html'));
  for (const f of asked) if (!exists(path.join(copy, f))) problems.push(`${P.dir}/${f} is missing.`);
  for (const f of P.files.filter((x) => x.endsWith('.json'))) {
    if (exists(path.join(copy, f))) { try { readJson(path.join(copy, f)); } catch (e) { problems.push(`${P.dir}/${f} is not valid JSON: ${e.message}`); } }
  }
  // A part that differs from every published version becomes the next one.
  // The orchestrator numbers it and writes its changelog line from what the
  // comparison finds: nobody has to get a number right.
  const latest = latestVersion(rootDir);
  const matches = () => publishedVersions(rootDir).filter((n) => partDigest(versionDir(rootDir, n, part)) === partDigest(copy)).pop();
  let sys = readManifest(copy, part);
  if (sys && matches() === undefined) {
    const next = latest + 1;
    const base = (ctx.state.system_base || {})[part] ?? Math.min(Number.isInteger(sys.version) ? sys.version : 0, latest);
    const cmp = latest ? comparePart(part, versionDir(rootDir, latest, part), copy) : { kind: 'first', changes: [] };
    const index = readSystemIndex(rootDir).versions.find((v) => v.version === latest);
    if (latest > base && cmp.kind === 'breaking') problems.push(`Design system version ${latest} was published${index && index.solution ? ` by "${index.solution}"` : ''} after this draft was started on version ${base}, and the draft changes or removes things of it: ${short(cmp.changes.filter((c) => c.breaking).map((c) => c.what), 6)}. The Head of Design brings its changes onto ${DESIGN_SYSTEM_DIRNAME}/${VERSIONS_DIRNAME}/v${latest}/${part}/ first.`);
    const before = latest ? readManifest(versionDir(rootDir, latest, part), part) : null;
    const summary = latest ? (short(cmp.changes.map((c) => c.what), 6) || 'nothing the comparison reads') : 'the first version';
    const changelog = [...(before && Array.isArray(before.changelog) ? before.changelog : []).filter((c) => c && c.version <= latest), { version: next, solution: ctx.slug, summary }];
    if (sys.version !== next || JSON.stringify(sys.changelog) !== JSON.stringify(changelog)) { sys = { ...sys, version: next, changelog }; writeJson(path.join(copy, P.manifest), sys); }
  }
  if (sys) {
    const brand = sys.brand && typeof sys.brand === 'object' ? sys.brand : {};
    // The rules carry a name and a tone. The look carries what makes this
    // product recognisable, named by the product itself: at least one fact.
    const keys = brandKeys(part, sys);
    if (P.ownBrand && !keys.length) problems.push(`${P.manifest} names nothing that makes this product recognisable. Under "brand", name each thing a person would recognise it by (${P.brand.join(', ')} are where most products start; a sound, a way of writing a prompt or a layout of a report are others), each with its value and where the user said it.`);
    for (const key of keys) {
      const fact = brand[key];
      // A brand fact this product's interface has no place for says so, with
      // the reason. Only a product that is not drawn as screens may: screens
      // show all of them.
      if (visual && !visual.html && fact && typeof fact === 'object' && !String(fact.value ?? '').trim() && String(fact.not_used || '').trim().length >= MIN_REASON_CHARS) continue;
      if (!fact || typeof fact !== 'object' || !String(fact.value ?? '').trim()) { problems.push(`Brand fact "${key}" has no value in ${P.manifest}. Brand facts come from the user; if they have none, propose one as an assumption and get their yes.`); continue; }
      const source = String(fact.source || '').trim();
      const abs = path.resolve(rootDir, source || '.');
      const usersFile = Boolean(source) && isInside(rootDir, abs) && exists(abs) && fs.statSync(abs).isFile()
        && (abs === path.join(rootDir, 'profile.md') || path.relative(rootDir, abs).split(path.sep).includes('notes'));
      if (source === 'assumption') {
        if (!String(fact.confirmed_words || '').trim()) problems.push(`ASK USER brand ${key}: "${fact.value}" is an assumption the user has not confirmed in their own words.`);
        else if (!wordsAreTheirs(ctx, fact.confirmed_words)) problems.push(`ASK USER brand ${key}: the words recorded as the user's confirmation ("${String(fact.confirmed_words).trim().slice(0, 120)}") are not in anything they wrote. Record their reply word for word, or ask them.`);
      } else if (!usersFile) {
        problems.push(`Brand fact "${key}" names no source the user wrote ("${source}"). Use "profile.md", a notes file such as "<slug>/notes/01-....md", or "assumption" with confirmed_words.`);
      } else if (!sourceHolds(abs, fact.value)) {
        problems.push(`Brand fact "${key}" ("${String(fact.value).slice(0, 80)}") is not in ${source} as written. A brand fact is the user's: their words go in the profile or the notes first, and the value is taken from there word for word. If they gave none, propose the value as an "assumption" and get their yes.`);
      }
    }
  }
  const digest = partDigest(copy);
  const match = matches();
  let pin = null;
  let publish = false;
  if (match !== undefined) {
    pin = { version: match, digest };
    if (match < latest) {
      const cmp = comparePart(part, copy, versionDir(rootDir, latest, part));
      const kept = ctx.state.design_system_kept;
      if (cmp.kind === 'breaking' && !(kept && kept.version === latest)) problems.push(`ASK USER design system: ${ctx.slug} is on version ${match}, and version ${latest} changes things it was designed against. The user decides: "take-version ${ctx.slug}" or "keep-pin ${ctx.slug}", each with --by and --words.`);
    }
  } else if (sys) {
    pin = { version: latest + 1, digest };
    publish = true;
  }
  return { pin, publish, latest };
}

// The gates of the design direction: the rules of the design system, and a
// catalog entry for every rule that can refuse and every exception.
function validateDirection(ctx) {
  const { solutionDir } = ctx;
  const problems = stepsProblems(ctx, DIRECTION_STAGE);
  const result = validatePart(ctx, 'rules', problems);
  const catalog = loadMessages(solutionDir);
  problems.push(...catalog.problems);
  problems.push(...interfaceAnswers(solutionDir).problems);
  const spec = loadSpec(solutionDir);
  if (!String((spec.technology || {}).ui_language || '').trim()) problems.push('ASK USER interface language: the spec names no interface language, so the languages of the message catalog have no source.');
  const known = new Set(Object.values(specIds(spec)).flat());
  for (const m of catalog.messages) for (const id of m.covers) if (!known.has(id)) problems.push(`Message ${m.id} covers unknown id "${id}".`);
  const group = traceReport(ctx).gaps[DIRECTION_STAGE];
  if (countGaps(group)) problems.push(`Every system rule that can refuse an action, and every exception, needs its message in messages.json:\n${formatGaps(group)}`);
  if (problems.length) refuse(`The design direction is not ready:\n- ${problems.join('\n- ')}`);
  return result;
}

// The gates of the visual design system: the look of the design system, with
// brand facts that come from the user, and the solution's own tokens if any.
function validateVisual(ctx) {
  const { solutionDir } = ctx;
  const problems = [];
  // A product whose presentation question does not apply has no look of its
  // own: nothing is pinned and nothing is published for it.
  if (!interfaceAnswers(solutionDir).phases[VISUAL_STAGE].applies) return null;
  problems.push(...stepsProblems(ctx, VISUAL_STAGE));
  if (exists(path.join(solutionDir, SOLUTION_TOKENS))) problems.push(`${SOLUTION_TOKENS} holds tokens of this solution's own, from before tokens had three groups. A token this product needs is a token of the design system: the Head of Design adds it to ${D.TOKENS_FILE} and takes this file away.`);
  problems.push(...D.readExceptions(solutionDir, loadSpec(solutionDir)).problems);
  // What code makes from the model is written before the look is fingerprinted.
  if (!problems.length) writeDesignGenerated(ctx);
  const result = validatePart(ctx, 'look', problems);
  if (problems.length) refuse(`The visual design system is not ready:\n- ${problems.join('\n- ')}`);
  return result;
}

// A stage that will publish a new version was drafted on top of the version
// that was the latest when it was submitted. If another solution published
// in between, the draft must be brought onto that version first.
function requireSystemBase(ctx, stageId) {
  const part = partOfStage(stageId);
  if (!part) return;
  const pending = ctx.state.stages[stageId].system;
  if (!pending || !pending.publish) return;
  const latest = latestVersion(ctx.rootDir);
  if (latest !== pending.base) refuse(`Design system version ${latest} was published while stage "${stageId}" of ${ctx.slug} was in audit. Run begin, have the Head of Design bring its changes onto ${DESIGN_SYSTEM_DIRNAME}/${VERSIONS_DIRNAME}/v${latest}/${part}/ as version ${latest + 1}, and submit again so every auditor sees it.`);
}

const versionDigest = (rootDir, n) => digestPaths(versionDir(rootDir, n), ['.']);

// Publishes a solution's changed part of the design system as the next
// version. The other part is carried over from the version before. Only the
// orchestrator writes to the published versions, and only here: when the
// user confirms the stage that changed the part.
function publishSystem(ctx, part, by) {
  const { rootDir, solutionDir } = ctx;
  const latest = latestVersion(rootDir);
  const version = latest + 1;
  const dest = versionDir(rootDir, version);
  fs.rmSync(dest, { recursive: true, force: true });
  for (const p of PART_NAMES) {
    const to = path.join(dest, p);
    if (p === part) copySystem(partDir(solutionDir, p), to);
    else if (latest && exists(path.join(versionDir(rootDir, latest, p), SYSTEM_PARTS[p].manifest))) copySystem(versionDir(rootDir, latest, p), to);
    else writeTemplate(to, p);
  }
  const cmp = latest ? compareSystems(versionDir(rootDir, latest), dest) : { kind: 'first', scope: null, changes: [] };
  if (cmp.kind === 'same') cmp.kind = 'additive';
  const sys = readManifest(path.join(dest, part), part) || {};
  const line = (Array.isArray(sys.changelog) ? sys.changelog : []).find((c) => c && c.version === version);
  const index = readSystemIndex(rootDir);
  index.versions.push({ version, part, digest: versionDigest(rootDir, version), solution: ctx.slug, confirmed_by: by, at: now(), turn: readTurn(rootDir), kind: cmp.kind, scope: cmp.kind === 'breaking' ? cmp.scope : null, summary: line ? String(line.summary || '') : '', changes: cmp.changes.map((c) => c.what) });
  writeJson(path.join(designSystemDir(rootDir), SYSTEM_INDEX), index);
  const asked = solutions(rootDir).filter((slug) => {
    if (slug === ctx.slug) return false;
    const dir = path.join(rootDir, slug);
    const st = tryState(dir);
    return st && PART_NAMES.some((p) => st.stages[SYSTEM_PARTS[p].stage].confirmed && !partPinHolds(rootDir, dir, st, p));
  });
  return { version, kind: cmp.kind, asked };
}

// The files of a confirmed stage were changed by the orchestrator itself (a
// newer design system copied in, or a layout brought up to date). Bind the
// stage to its files again, and carry the confirmed stages after it, up to
// `lastIdx`, onto the new chain: their own files did not change and do not
// depend on what did.
function reseal(rootDir, solutionDir, state, stageId, lastIdx) {
  const dirIdx = stageIndex(stageId);
  const d = state.stages[stageId];
  if (!d.confirmed) return;
  let oldChain = chainOf(state, dirIdx);
  const digest = currentDigest(rootDir, solutionDir, stageId);
  d.digest = digest;
  d.confirmed.digest = digest;
  sealFiles(rootDir, solutionDir, stageId);
  for (let i = dirIdx + 1; i < STAGE_IDS.length; i++) {
    const st = state.stages[STAGE_IDS[i]];
    const carried = i <= lastIdx && st.status === 'confirmed' && st.confirmed && st.confirmed.base === oldChain;
    if (carried) {
      const next = chainOf(state, i);
      st.confirmed.base = chainOf(state, i - 1);
      st.base = st.confirmed.base;
      oldChain = next;
      continue;
    }
    // The first stage that is not carried: work in audit or waiting for the
    // user stays valid if it sits right after a carried stage.
    if (i <= lastIdx && (st.status === 'submitted' || st.status === 'ready') && st.base === oldChain) { st.base = chainOf(state, i - 1); lastIdx = i; }
    for (let k = Math.max(i, lastIdx + 1); k < STAGE_IDS.length; k++) {
      const later = state.stages[STAGE_IDS[k]];
      if (['in_progress', 'submitted', 'ready'].includes(later.status)) { later.status = 'stale'; later.audits = []; later.carry = null; later.ready_turn = null; }
    }
    break;
  }
}

// Adopting or keeping a design system version is the user's decision. They
// must have written since that version was published.
// The words recorded for a decision must be words the user wrote, in a
// message of theirs that came after the thing they decide on. This proves
// the words are theirs and recent. It cannot prove what they mean: that
// stays with the lead, and the words are kept so anyone can read them.
// The message counter, or null when the hooks never ran in this workspace.
// A workspace where they did run cannot go without it: a counter or a record
// that disappeared is refused, and comes back with the user's next message.
// Where no hook runs at all, nothing the user wrote is on record, and
// nothing is recorded in their name: the workshop does not take anyone's word
// for what they said. Only the user can switch that check off for a project
// ("unchecked on"), and every confirmation recorded without it says so.
const unchecked = (ctx) => Boolean(readWorkspace(ctx.rootDir).unchecked);
// A product begun before the guidebook is caught up one phase at a time,
// without opening any phase again: "open" lets the layer of one confirmed
// phase be written, and "add" checks it, as a hand-in would, and seals it
// into that phase. Nothing the user confirmed may change on the way: only
// the layer is added. A phase that is still to come adds its layer when it
// is handed in.
const CATCH_UP_AUDITORS = ['spec-auditor', 'domain-guardian'];
function layerFileOf(ctx, stageId) {
  if (stageId !== 'build') return GUIDE_LAYERS[stageId];
  return G.productRouteRel(loadBuildPlan(ctx.solutionDir) || {});
}
// The verdict of a fresh auditor on something added while catching up: one
// report, one line "Verdict: pass" or "Verdict: fail". Nobody judges what they wrote.
function catchUpVerdict(ctx, agent, report, what, fix) {
  const reportFile = path.join(ctx.solutionDir, report);
  if (!exists(reportFile) || fs.statSync(reportFile).size < MIN_REPORT_BYTES) refuse(`The ${what} are checked by a fresh ${who(agent)} before they join what the user confirmed. Its report is missing: ${report}, with one line "Verdict: pass" or "Verdict: fail".`);
  const verdicts = [...fs.readFileSync(reportFile, 'utf8').matchAll(/^[ \t]*(?:\*\*)?Verdict:(?:\*\*)?[ \t]*(pass|fail)\b/gmi)].map((m) => m[1].toLowerCase());
  if (verdicts.length !== 1) refuse(`${report} holds ${verdicts.length ? 'more than one verdict' : 'no line "Verdict: pass" or "Verdict: fail"'}. The ${roleTitle(agent)} corrects its report.`);
  if (verdicts[0] !== 'pass') refuse(`The ${roleTitle(agent)} did not pass the ${what} (${report}). ${fix}, and a fresh ${roleTitle(agent)} reads them again.`);
  ranAgent(ctx, 'spec', agent, 'checker', { where: `guidebook ${what}`, ...counted('pass', { blocking: 0, major: 0, minor: 0 }) });
  keepReport(ctx, report);
  return agent;
}

// Where each statement of phase 1 comes from, for a spec confirmed before
// statements were marked. The Business Analyst adds "from" to every numbered
// item of the confirmed spec, and nothing else: code compares the spec with
// the confirmed one, item by item, with the marks taken away. The quotations
// must be the user's own, in their notes; the Domain Expert reads whether
// each quotation really says what its statement says.
const ORIGINS = 'origins';
const ORIGINS_REPORT = 'reports/guidebook/origins-domain-guardian.md';
const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);
function withoutOrigins(spec) {
  const copy = JSON.parse(JSON.stringify(spec));
  for (const item of G.originItems(copy)) delete item.from;
  delete copy.workshop_spec;
  return JSON.stringify(sorted(copy));
}
function catchUpOrigins(ctx, sub) {
  const g = ctx.state.guidebook;
  const st = ctx.state.stages.spec;
  const maker = roleTitle('spec-writer');
  if (st.status !== 'confirmed') refuse(`"spec" is ${st.status.replace('_', ' ')}, not confirmed. Its statements are marked when it is handed in.`);
  if (!G.hasWalks(ctx.solutionDir) || g.adding === 'spec') refuse(`The walks come first: guidebook ${ctx.slug} open spec`);
  const kept = path.join(lockDir(ctx.solutionDir, 'spec'), 'files', 'spec.json');
  if (!exists(kept)) refuse(`No copy of the spec as the user confirmed it was kept for ${ctx.slug} (it was confirmed by an early version), so nothing can show that only the marks were added. The statements are marked the next time phase 1 is opened.`);
  const confirmed = readJson(kept);
  if (sub === 'open') {
    if (Number(confirmed.workshop_spec) >= 4) refuse(`The spec of ${ctx.slug} already says where each statement comes from.`);
    if (g.adding && g.adding !== ORIGINS) refuse(`The layer of "${g.adding}" is open and not added yet. Finish it first: guidebook ${ctx.slug} add ${g.adding}`);
    if (!stageValidity(ctx.rootDir, ctx.solutionDir, ctx.state, 0).valid && g.adding !== ORIGINS) refuse(`"spec" does not stand as the user confirmed it, so nothing is added to it. See: next ${ctx.slug}`);
    g.adding = ORIGINS;
    log(ctx.state, 'guidebook-open', 'spec', ORIGINS);
    saveState(ctx.solutionDir, ctx.state);
    console.log(`"spec" stays confirmed. One thing may be added to ${ctx.slug}/spec.json: where each numbered statement comes from, and "workshop_spec": 4. Dispatch the ${maker} to add it from the notes, changing no statement, no id and no other word.`);
    console.log(G.ORIGIN_HELP);
    console.log(`What the user said and is in no note cannot be marked as theirs: it is marked as proposed, and the user sees it as such and can say so. Then a fresh ${who('domain-guardian')} reads whether each quotation says what its statement says, and writes ${ORIGINS_REPORT} with one line "Verdict: pass" or "Verdict: fail". Then: guidebook ${ctx.slug} add ${ORIGINS}`);
    return;
  }
  if (g.adding !== ORIGINS) refuse(`Nothing is open for the origins. Start with: guidebook ${ctx.slug} open ${ORIGINS}`);
  const diff = lockDiff(ctx.rootDir, ctx.solutionDir, 'spec');
  const others = diff ? [...diff.changed.filter((x) => x !== 'spec.json'), ...diff.removed, ...diff.added] : [];
  if (others.length) refuse(`Marking where the statements come from changes spec.json and nothing else of what the user confirmed. These differ: ${others.join(', ')}. Put them back: restore ${ctx.slug} spec`);
  let spec;
  try { spec = loadSpec(ctx.solutionDir); } catch (e) { refuse(`spec.json cannot be read: ${e.message}`); }
  if (withoutOrigins(spec) !== withoutOrigins(confirmed)) {
    const was = new Map(G.originItems(confirmed).map((i) => [i.id, JSON.stringify(sorted({ ...i, from: undefined }))]));
    const changed = G.originItems(spec).filter((i) => was.get(i.id) !== JSON.stringify(sorted({ ...i, from: undefined }))).map((i) => i.id);
    refuse(`The spec differs from the one the user confirmed in more than its marks${changed.length ? `: ${changed.slice(0, 12).join(', ')}` : ' (outside its numbered statements, or a statement was added or taken away)'}. Only "from" on each numbered item and "workshop_spec": 4 are added. To see the confirmed spec again: restore ${ctx.slug} spec`);
  }
  if (Number(spec.workshop_spec) !== 4) refuse('The spec says where its statements come from, and not that it does: "workshop_spec": 4.');
  const checks = [
    { name: 'the quotations in the notes are the user\'s own', problems: notesProblems(ctx), help: 'A quotation in a note (a line that starts with ">") is the user speaking, word for word. One they did not write is taken out, and its statement is marked as proposed.' },
    { name: 'where each statement comes from', problems: G.originProblems(spec, noteQuotes(ctx.solutionDir)), help: G.ORIGIN_HELP },
  ];
  for (const check of checks) {
    ranCheck(ctx, 'spec', `guidebook: ${check.name}`, check.problems.length, { where: 'catching up' });
    if (check.problems.length) refuse(`The marks do not hold (${check.name}):\n${listed(check.problems)}\n${check.help}`);
  }
  const audits = [catchUpVerdict(ctx, 'domain-guardian', ORIGINS_REPORT, 'marks', `The ${maker} corrects the marks in spec.json`)];
  reseal(ctx.rootDir, ctx.solutionDir, ctx.state, 'spec', STAGE_IDS.length - 1);
  g.adding = null;
  (g.caught_up ||= {})[ORIGINS] = { at: now(), file: 'spec.json', audits };
  log(ctx.state, 'guidebook-added', 'spec', ORIGINS);
  saveState(ctx.solutionDir, ctx.state);
  const page = writeGuidebook(ctx);
  const committed = saveWork(ctx, `${ctx.state.name || ctx.slug}: where each statement of phase 1 comes from`, `Added by Atelier while catching the guidebook up (solution "${ctx.slug}"). No statement the ${USER_ROLE} confirmed was changed.`);
  const c = G.originCounts(spec);
  console.log(`Every statement of phase 1 now says where it comes from: ${c.user} in the user's own words, ${c.proposed} proposed by the team. No statement changed, and the phase stays confirmed.`);
  if (committed) console.log(committed);
  console.log(`${page ? `The guidebook shows each mark: ${page.rel}. ` : ''}Tell the user the two numbers, and that every statement marked as proposed is one they never said in a note: those are the ones to read first. One that is wrong is theirs to have put right (reopen ${ctx.slug} spec --reason "<their words>").`);
}

function catchUp(ctx, sub, stageId, opt) {
  if (stageId === ORIGINS) return catchUpOrigins(ctx, sub);
  if (!G.LAYER_STAGES.includes(stageId)) refuse(`The guidebook gains a layer in these phases: ${G.LAYER_STAGES.join(', ')}. A spec confirmed before its statements were marked gains them with "${ORIGINS}". Usage: guidebook ${ctx.slug} ${sub} <phase>`);
  const g = ctx.state.guidebook;
  const st = ctx.state.stages[stageId];
  const idx = stageIndex(stageId);
  const rel = layerFileOf(ctx, stageId);
  const maker = roleTitle({ spec: 'spec-writer', tasks: 'solution-designer', wireframes: 'solution-designer', prototype: 'ui-designer', build: 'tester' }[stageId]);
  if (st.status !== 'confirmed') refuse(`"${stageId}" is ${st.status.replace('_', ' ')}, not confirmed. Catching up is for phases the user already confirmed; this one adds its layer of the guidebook when it is handed in.`);
  if (stageId !== 'spec' && !G.hasWalks(ctx.solutionDir)) refuse(`The walks come first: guidebook ${ctx.slug} open spec`);
  if (['wireframes', 'prototype', 'build'].includes(stageId) && !exists(path.join(ctx.solutionDir, G.TASKS_FILE))) refuse(`The task steps come before this layer: guidebook ${ctx.slug} open tasks`);
  if (['wireframes', 'prototype'].includes(stageId) && !interfaceAnswers(ctx.solutionDir).phases[stageId].applies) refuse(`The question of "${stageId}" does not apply to ${ctx.slug}, so the guidebook has no layer there.`);
  if (!rel) refuse('The build plan names no test folder, so there is nowhere for the route through the product.');
  const projectDir = path.dirname(ctx.rootDir);
  const file = stageId === 'build' ? path.resolve(projectDir, rel) : path.join(ctx.solutionDir, rel);
  if (sub === 'open') {
    if (exists(file) && !(g.adding === stageId)) refuse(`${rel} is already there: "${stageId}" has its layer of the guidebook.`);
    if (g.adding && g.adding !== stageId) refuse(`The layer of "${g.adding}" is open and not added yet. Finish it first: guidebook ${ctx.slug} add ${g.adding}`);
    if (!stageValidity(ctx.rootDir, ctx.solutionDir, ctx.state, idx).valid) refuse(`"${stageId}" does not stand as the user confirmed it, so nothing is added to it. See: next ${ctx.slug}`);
    g.adding = stageId;
    log(ctx.state, 'guidebook-open', stageId, rel);
    saveState(ctx.solutionDir, ctx.state);
    console.log(`"${stageId}" stays confirmed and locked, except for one new file: ${stageId === 'build' ? rel : `${ctx.slug}/${rel}`}. Dispatch the ${maker} to write it from what the user confirmed, changing nothing else.`);
    console.log({ spec: G.WALKS_HELP, tasks: G.TASKS_HELP, wireframes: G.PLACES_HELP, prototype: G.ROUTE_HELP, build: G.ROUTE_HELP }[stageId]);
    if (stageId === 'spec') console.log(`The walks are then checked by a fresh ${whoAll(CATCH_UP_AUDITORS)}, each writing reports/guidebook/<agent>.md with one line "Verdict: pass" or "Verdict: fail". Then: guidebook ${ctx.slug} add spec`);
    else console.log(`Then: guidebook ${ctx.slug} add ${stageId} (the orchestrator checks the layer itself${['prototype', 'build'].includes(stageId) ? ', by following every walk' : ''}).`);
    return;
  }
  if (g.adding !== stageId) refuse(`Nothing is open for "${stageId}". Start with: guidebook ${ctx.slug} open ${stageId}`);
  if (!exists(file)) refuse(`${rel} is not written yet. The ${maker} writes it.`);
  // Only the layer was added: everything the user confirmed is byte for byte the same.
  if (stageId === 'build') {
    if (currentDigest(ctx.rootDir, ctx.solutionDir, 'build') !== st.confirmed.digest) refuse(`Files of the product changed while the route was written. Catching up adds ${rel} and nothing else. See what changed: restore ${ctx.slug} build`);
  } else {
    const diff = lockDiff(ctx.rootDir, ctx.solutionDir, stageId);
    const others = diff ? [...diff.changed, ...diff.removed, ...diff.added.filter((x) => x !== rel)] : [];
    if (others.length) refuse(`Catching up adds ${rel} to "${stageId}" and changes nothing else of what the user confirmed. These differ: ${others.join(', ')}. Put them back: restore ${ctx.slug} ${stageId}`);
  }
  const layer = stageId === 'build'
    ? (() => { const followed = followWalks(ctx, 'build', { cwd: projectDir, complete: true, where: 'catching up' }); return { checks: [{ name: 'every walk followed on the product', problems: followed.problems, help: G.ROUTE_HELP }], notes: [] }; })()
    : guideLayer(ctx, stageId, { catchUp: true });
  for (const check of layer.checks) {
    ranCheck(ctx, stageId, `guidebook: ${check.name}`, check.problems.length, { where: 'catching up' });
    if (check.problems.length) refuse(`The layer of "${stageId}" does not hold (${check.name}):\n${listed(check.problems)}\n${check.help}`);
  }
  let audits = [];
  if (stageId === 'spec') {
    // Nobody judges walks they wrote: the two auditors of phase 1 read them.
    audits = CATCH_UP_AUDITORS.map((agent) => catchUpVerdict(ctx, agent, `reports/guidebook/${agent}.md`, 'walks', `The ${maker} corrects ${rel}`));
  }
  if (stageId === 'build') st.confirmed.spec_tests = specTestsDigest(ctx.rootDir, ctx.solutionDir);
  else reseal(ctx.rootDir, ctx.solutionDir, ctx.state, stageId, STAGE_IDS.length - 1);
  g.adding = null;
  (g.caught_up ||= {})[stageId] = { at: now(), file: rel, ...(audits.length ? { audits } : {}) };
  log(ctx.state, 'guidebook-added', stageId, rel);
  saveState(ctx.solutionDir, ctx.state);
  const page = writeGuidebook(ctx);
  const committed = saveWork(ctx, `${ctx.state.name || ctx.slug}: guidebook layer of ${stageId} added`, `Added by Atelier while catching the guidebook up (solution "${ctx.slug}"). Nothing the ${USER_ROLE} confirmed was changed.`, { withBuild: stageId === 'build' });
  console.log(`The layer of "${stageId}" holds and is part of that phase now. The phase stays confirmed as it was: only ${rel} was added.`);
  for (const n of layer.notes) console.log(n);
  if (committed) console.log(committed);
  const next = G.LAYER_STAGES.slice(G.LAYER_STAGES.indexOf(stageId) + 1).find((id) => ctx.state.stages[id].status === 'confirmed' && !exists(id === 'build' ? path.resolve(projectDir, layerFileOf(ctx, id) || '-') : path.join(ctx.solutionDir, GUIDE_LAYERS[id])) && (!DESIGN_PHASES[id] || interfaceAnswers(ctx.solutionDir).phases[id].applies));
  const unmarked = (() => { const sp = guideSpec(ctx); return sp && Number(sp.workshop_spec) < 4; })();
  if (!next && unmarked) console.log(`One thing is left that the guidebook can show: which statements of phase 1 are the user's own words and which the team proposed. To add it: guidebook ${ctx.slug} open ${ORIGINS}`);
  console.log(`${page ? `The guidebook: ${page.rel}. ` : ''}${stageId === 'spec' ? 'Give it to the user now: they read the walks and mark them, and a walk they mark as wrong is theirs to have put right. ' : ''}${next ? `Next: guidebook ${ctx.slug} open ${next}` : 'Every confirmed phase has its layer. The phases still to come add theirs when they are handed in.'}`);
}

function requireHooks(ctx) {
  const turn = readTurn(ctx.rootDir);
  if (turn !== null) { if (ctx.state) ctx.state.hooks_seen = true; return turn; }
  if ((ctx.state && ctx.state.hooks_seen) || readMessages(ctx.rootDir) !== null) refuse(`The count of the user's messages (${path.basename(ctx.rootDir)}/.turn) is missing, though the hooks ran in this workspace before. Nothing can be recorded in the user's name without it. Tell the user and end your turn: their next message brings it back.`);
  if (unchecked(ctx)) return null;
  refuse(`Nothing can be recorded in the user's name here: no message of theirs is on record, because the plugin's hooks have not run in this workspace. Their words cannot be checked, so the workshop does not record them. Tell the user where things stand and end your turn: when the hooks run, their next message is on record and this command goes through. If it is refused again after they have written, the hooks do not run in this place (the plugin is not installed or enabled for this session). Tell them that plainly. Only if they then decide, in their own words, to go on without the check: unchecked on. Every confirmation recorded that way is marked "not checked".`);
}

// `opt` holds the words as the command gave them. Once found, they are replaced
// by the user's own, copied out of their message: what is recorded in their
// name is never what someone typed again.
function requireUserWords(ctx, opt, afterTurn, verb, afterAt) {
  const words = opt.words;
  const turn = readTurn(ctx.rootDir);
  if (turn === null) return null; // the user switched the check off for this project (requireHooks let it through)
  const trusted = trustedMessages(ctx.rootDir);
  if (trusted === null) refuse(`No message of the user is on record in this workspace, so nothing can be recorded in their name. Tell them where things stand and end your turn: their next message is kept.`);
  if (trusted.problem) refuse(`The record of the user's messages is signed, and the key that checks it is not on this machine, so none of it can be trusted. Tell the user where things stand and end your turn: their next message is signed with a new key.`);
  const messages = trusted.messages;
  const found = findQuoted(messages, words, afterTurn, afterAt);
  if (found) { opt.words = (asTyped(found.text, words) || words).trim().replace(/\s+/g, ' '); return found; }
  const recent = messagesAfter(messages, afterTurn, afterAt);
  const last = recent[recent.length - 1];
  const shown = last && last.text.trim() ? ` Their latest message reads: "${last.text.trim().replace(/\s+/g, ' ').slice(0, 300)}".` : ' No message of theirs with words is on record since then.';
  refuse(`--words must quote the user's own message, word for word, and "${String(words).trim().slice(0, 120)}" is not in anything they wrote since they could ${verb}.${shown} Quote the part of their reply that gives the decision. If their reply does not give it, ask them and end your turn.`);
}

function requireUserWrote(ctx, latest, verb, opt) {
  const entry = readSystemIndex(ctx.rootDir).versions.find((v) => v.version === latest);
  const turn = readTurn(ctx.rootDir);
  if (entry && Number.isFinite(entry.turn) && turn !== null && turn <= entry.turn) refuse(`The user has not written since design system version ${latest} was published. Tell them in plain words what changed, end your turn, and ${verb} only with their own reply. Never decide it on their behalf.`);
  if (opt.words !== undefined) requireUserWords(ctx, opt, entry && Number.isFinite(entry.turn) ? entry.turn : null, verb, entry && Number.isFinite(entry.turn) ? entry.at : null);
}

// The ids an imported product already realizes, recorded as found: what the
// slices marked as_found cover.
function asFoundIds(solutionDir) {
  const plan = loadBuildPlan(solutionDir) || {};
  return [...new Set((Array.isArray(plan.slices) ? plan.slices : []).filter((x) => x && x.as_found).flatMap((x) => (Array.isArray(x.covers) ? x.covers : [])))];
}

// Which of the workshop's standards a build plan must name. A product built
// here names them all. A product that was imported is brought to them where a
// change touches it: a standard counts once the plan names it, or once the
// design it is generated from exists.
function planStandards(ctx, plan) {
  const found = Boolean(ctx.state.imported) || importing(ctx.state);
  const named = (k) => typeof plan[k] === 'string' && Boolean(plan[k].trim());
  const has = (rel) => exists(path.join(ctx.solutionDir, rel));
  let settings = 0;
  try { settings = (loadSpec(ctx.solutionDir).config || []).length; } catch { /* no spec yet */ }
  return {
    settings: named('settings_path') || (!found && settings > 0),
    guide: !found || named('deploy_guide'),
    // The code takes its look from a generated tokens file when the product
    // is drawn as pages that open in a browser. Another form may name one.
    tokens: named('tokens_path') || (interfaceAnswers(ctx.solutionDir).phases.prototype.html && (found ? has(`${SYSTEM_PARTS.look.dir}/look.json`) : true)),
    release: !found,
    messages: found ? named('messages_path') || has('design/direction/messages.json') : true,
  };
}

function requireStandards(ctx) {
  const plan = loadBuildPlan(ctx.solutionDir) || {};
  const needs = planStandards(ctx, plan);
  const lacking = [['tokens', 'tokens_path'], ['messages', 'messages_path'], ['settings', 'settings_path']].filter(([k, key]) => needs[k] && !(typeof plan[key] === 'string' && plan[key].trim())).map(([, key]) => key);
  if (lacking.length) refuse(`The confirmed build plan names no ${lacking.join(' and no ')}. The orchestrator generates the design tokens, the message wording and the settings into the code from those paths. Reopen the architecture to add ${lacking.length > 1 ? 'them' : 'it'}: reopen ${ctx.slug} architecture --reason "name ${lacking.join(', ')} in the build plan"`);
}

// What is wrong with the build plan, as a list. Empty when it is ready.
function buildPlanProblems(ctx) {
  const { rootDir, solutionDir } = ctx;
  const file = path.join(solutionDir, 'architecture', 'build-plan.json');
  let plan;
  try { plan = readJson(file); } catch (e) { refuse(`architecture/build-plan.json is not valid JSON: ${e.message}`); }
  if (!plan || typeof plan !== 'object' || Array.isArray(plan)) refuse('architecture/build-plan.json must be a JSON object.');
  const problems = [];
  if (plan.slices !== undefined && !Array.isArray(plan.slices)) { problems.push('"slices" must be a list.'); plan.slices = []; }
  if (plan.not_in_code !== undefined && !Array.isArray(plan.not_in_code)) { problems.push('"not_in_code" must be a list.'); plan.not_in_code = []; }
  if (plan.ignore_paths !== undefined && (!Array.isArray(plan.ignore_paths) || plan.ignore_paths.some((x) => typeof x !== 'string'))) { problems.push('"ignore_paths" must be a list of paths.'); plan.ignore_paths = []; }
  const projectDir = path.dirname(rootDir);
  const checkPaths = (key, needed) => {
    const list = plan[key];
    if (!Array.isArray(list) || (needed && !list.length)) { problems.push(`"${key}" must be a list of folders${needed ? ' with at least one entry' : ''}.`); return; }
    for (const p of list) {
      const abs = path.resolve(projectDir, String(p));
      if (typeof p !== 'string' || !p.trim() || abs === projectDir || !isInside(projectDir, abs)) problems.push(`"${key}" entry "${p}" must be a folder inside the project, not the project root.`);
      else if (isInside(rootDir, abs)) problems.push(`"${key}" entry "${p}" is inside the workshop workspace. Code lives in the project, outside ${path.basename(rootDir)}/.`);
      else if (path.relative(projectDir, abs).split(path.sep).some((seg) => TOOL_DIRS.has(seg))) problems.push(`"${key}" entry "${p}" lies in a folder that belongs to a tool (${path.relative(projectDir, abs).split(path.sep).find((seg) => TOOL_DIRS.has(seg))}), which holds what the tool put there, never the product's own code.`);
    }
  };
  checkPaths('code_paths', true);
  checkPaths('test_paths', true);
  // Single files outside the code and test folders that the product needs to
  // be set up, tested or deployed: a package file at the top of the project,
  // a container file, a pipeline file. They are locked, audited, saved and
  // copied with the build. Nothing else outside the folders ever is.
  const pathDirs = ['code_paths', 'test_paths'].flatMap((k) => (Array.isArray(plan[k]) ? plan[k] : [])).filter((p) => typeof p === 'string' && p.trim()).map((p) => path.resolve(projectDir, p));
  if (plan.project_files !== undefined && !Array.isArray(plan.project_files)) { problems.push('"project_files" must be a list of single files, for example ["package.json", "Dockerfile"].'); plan.project_files = []; }
  for (const p of plan.project_files || []) {
    const abs = path.resolve(projectDir, String(p));
    const rel = path.relative(projectDir, abs).split(path.sep);
    if (typeof p !== 'string' || !p.trim() || abs === projectDir || !isInside(projectDir, abs)) problems.push(`"project_files" entry "${p}" must be a file inside the project.`);
    else if (isInside(rootDir, abs)) problems.push(`"project_files" entry "${p}" is inside the workshop workspace. The workshop's own folder is never part of a product.`);
    else if (rel.includes('.git') || rel.includes('node_modules')) problems.push(`"project_files" entry "${p}" lies in a folder that is never part of a product.`);
    else if (pathDirs.some((dir) => isInside(dir, abs))) problems.push(`"project_files" entry "${p}" already lies inside the code or test folders. List only files outside them.`);
    else if (exists(abs) && fs.statSync(abs).isDirectory()) problems.push(`"project_files" entry "${p}" is a folder. A folder of code or tests goes under code_paths or test_paths; "project_files" names single files, so that nothing rides along unseen.`);
    else if (isRuntimeFile(abs)) problems.push(`"project_files" entry "${p}" is a local settings file, a log or a database. Those are never part of what is built: name its documented example instead (for example ".env.example").`);
  }
  if (plan.not_secrets !== undefined && !Array.isArray(plan.not_secrets)) { problems.push('"not_secrets" must be a list: { "path": "<a file of the product>", "reason": "<why it holds no secret>" }.'); plan.not_secrets = []; }
  for (const x of plan.not_secrets || []) {
    if (!x || typeof x !== 'object' || typeof x.path !== 'string' || !x.path.trim()) { problems.push('Every not_secrets entry is an object with a path and a reason.'); continue; }
    if (String(x.reason || '').trim().length < 12) problems.push(`not_secrets entry "${x.path}" has no reason. It says why a file that looks like a key or a password holds none (a public test fixture, for example): the user reads it before every export.`);
  }
  // Two solutions never share a folder or a file: each build locks its own.
  const mine = [...pathDirs, ...(plan.project_files || []).filter((p) => typeof p === 'string' && p.trim()).map((p) => path.resolve(projectDir, p))];
  for (const other of solutions(rootDir)) {
    if (other === ctx.slug) continue;
    const theirs = loadBuildPlan(path.join(rootDir, other)) || {};
    for (const p of ['code_paths', 'test_paths', 'project_files'].flatMap((k) => (Array.isArray(theirs[k]) ? theirs[k] : [])).filter((x) => typeof x === 'string' && x.trim())) {
      const abs = path.resolve(projectDir, p);
      const clash = mine.find((m) => isInside(m, abs) || isInside(abs, m));
      if (clash) problems.push(`"${path.relative(projectDir, clash)}" overlaps "${p}", which belongs to the solution "${other}". Each solution keeps its code, its tests and its project files to itself.`);
    }
  }
  if (!String(plan.stack || '').trim() || /^open$/i.test(String(plan.stack).trim())) problems.push('"stack" must name the chosen stack.');
  if (!String(plan.test_command || '').trim()) problems.push('"test_command" must say how the tests are run.');
  if (!String(plan.setup_command || '').trim()) problems.push('"setup_command" must say how a clean copy of the code becomes something that runs and can be tested. The run ends with a product that is ready to release.');
  const needs = planStandards(ctx, plan);
  if (needs.release || plan.release !== undefined) problems.push(...releaseProblems(plan));
  const codeDirs = Array.isArray(plan.code_paths) ? plan.code_paths.filter((x) => typeof x === 'string' && x.trim()).map((x) => path.resolve(projectDir, x)) : [];
  const testDirs = Array.isArray(plan.test_paths) ? plan.test_paths.filter((x) => typeof x === 'string' && x.trim()).map((x) => path.resolve(projectDir, x)) : [];
  const insideCode = (rel) => codeDirs.some((dir) => isInside(dir, path.resolve(projectDir, rel)) && path.resolve(projectDir, rel) !== dir);
  const guide = typeof plan.deploy_guide === 'string' ? plan.deploy_guide.trim() : '';
  if (!guide) { if (needs.guide) problems.push('"deploy_guide" must name the release guide the build will write, for example "app/RELEASE.md": every step from a clean copy to the product in the hands of the people who use it.'); }
  else if (!insideCode(guide)) problems.push(`"deploy_guide" ("${guide}") must be a file inside one of the code_paths, so that it is locked and audited with the build.`);
  const tokensPath = typeof plan.tokens_path === 'string' ? plan.tokens_path.trim() : '';
  if (!tokensPath) { if (needs.tokens) problems.push('"tokens_path" must name the file in the code that holds the design tokens of the pinned design system, for example "app/styles/tokens.css". The interface takes colours, type and spacing from it, never as literals.'); }
  else if (!insideCode(tokensPath)) problems.push(`"tokens_path" ("${tokensPath}") must be a file inside one of the code_paths.`);
  else if (!/\.(css|json)$/.test(tokensPath)) problems.push(`"tokens_path" ("${tokensPath}") must end in .css or .json: the orchestrator generates this file from the design system, as CSS custom properties or as JSON.`);
  const messagesPath = typeof plan.messages_path === 'string' ? plan.messages_path.trim() : '';
  if (!messagesPath) { if (needs.messages) problems.push('"messages_path" must name the JSON file in the code that holds the wording of every message, for example "app/messages.json". The orchestrator generates it, and the code reads every message from it by id.'); }
  else if (!insideCode(messagesPath)) problems.push(`"messages_path" ("${messagesPath}") must be a file inside one of the code_paths.`);
  else if (!/\.json$/.test(messagesPath)) problems.push(`"messages_path" ("${messagesPath}") must end in .json.`);
  const settingsPath = typeof plan.settings_path === 'string' ? plan.settings_path.trim() : '';
  if (!settingsPath) { if (needs.settings) problems.push('"settings_path" must name the JSON file in the code that holds the value of every setting of the spec, for example "app/settings.json". The orchestrator generates it with the standard values, and writes an edition\'s own values into a copy made for that edition. The code reads every setting from it by id, never as a literal.'); }
  else if (!insideCode(settingsPath)) problems.push(`"settings_path" ("${settingsPath}") must be a file inside one of the code_paths.`);
  else if (!/\.json$/.test(settingsPath)) problems.push(`"settings_path" ("${settingsPath}") must end in .json.`);
  // How the tests report: the orchestrator reads the result of every test.
  if (!importing(ctx.state) || plan.test_report !== undefined) {
    const t = plan.test_report;
    if (!t || typeof t !== 'object' || !['tap', 'junit'].includes(t.format)) problems.push('"test_report" says how the test command reports each single test: { "format": "tap" } when it prints TAP lines ("ok 1 - R-01 refuses a second request"), or { "format": "junit", "path": "<the JUnit XML file the command writes>" }.');
    else if (t.format === 'junit' && !(typeof t.path === 'string' && t.path.trim())) problems.push('"test_report" with the format "junit" names the file the test command writes ("path").');
  }
  // Where the interface lives and how each place of it is opened, for a
  // product whose marks were resolved to components: the orchestrator reads
  // that code and opens those places itself.
  if (conforms(ctx)) {
    const i = planInterface(plan);
    const readAs = readAsOf(ctx);
    const ask = `"interface" says where the interface code lives and how the orchestrator opens the product: { "paths": ["<the folders that hold interface code>"], "components": "<the one folder where each component of the design system is built>", ${readAs === 'browser' ? '"components_css": "<a style sheet the orchestrator writes from the component definitions>", ' : ''}"open": { "kind": "${readAs}", ${readAs === 'browser' ? '"start": "<the command that starts it, if it must run>", "base": "<the address it then answers at>", ' : ''}"openers": "<the file, inside a test folder, in which the QA Engineer says how each place is brought into each state>" } }.`;
    if (!i.given) problems.push(`The build plan has no "interface". ${ask}`);
    else {
      if (!i.paths.length) problems.push(`"interface.paths" lists no folder. ${ask}`);
      for (const rel of i.paths) if (!codeDirs.some((dir) => isInside(dir, path.resolve(projectDir, rel)))) problems.push(`"interface.paths" entry "${rel}" must lie inside one of the code_paths.`);
      if (!i.components || !i.paths.some((rel) => isInside(path.resolve(projectDir, rel), path.resolve(projectDir, i.components)))) problems.push(`"interface.components" ("${i.components}") must be a folder inside one of the interface paths: each component of the design system is built once, there.`);
      if (i.open.kind !== readAs) problems.push(`"interface.open.kind" is "${i.open.kind}", and the design direction says the product is read as "${readAs}" (${INTERFACE_FILE}).`);
      if (!i.open.openers || !testDirs.some((dir) => isInside(dir, path.resolve(projectDir, i.open.openers)))) problems.push(`"interface.open.openers" ("${i.open.openers}") must be a file inside one of the test_paths: the QA Engineer writes it.`);
      if (i.open.start && !i.open.base) problems.push('"interface.open" names a command that starts the product ("start") and no address it then answers at ("base").');
      if (i.components_css && (readAs !== 'browser' || !insideCode(i.components_css) || !/\.css$/.test(i.components_css))) problems.push(`"interface.components_css" ("${i.components_css}") must be a .css file inside one of the code_paths, for a product read in a browser.`);
    }
    // Every place of the wireframes is built in one slice.
    const places = solutionModel(ctx).marks.places.map((pl) => pl.id);
    const built = (Array.isArray(plan.slices) ? plan.slices : []).flatMap((sl) => placesOf(sl).map((pl) => [pl, sl && sl.id]));
    for (const [pl, sl] of built) if (!places.includes(pl)) problems.push(`Slice ${sl} builds place "${pl}", which the wireframes do not mark.`);
    for (const pl of places) {
      const inSlices = built.filter(([x]) => x === pl).map(([, sl]) => sl);
      if (!inSlices.length) problems.push(`No slice builds place ${pl}. Each place the wireframes mark is named in the "places" of the one slice that builds it, so that the orchestrator opens it from that sprint on.`);
      else if (inSlices.length > 1) problems.push(`Place ${pl} is built in ${inSlices.length} slices (${inSlices.join(', ')}). One slice builds a place.`);
    }
    const outside = new Set((Array.isArray(plan.outside_services) ? plan.outside_services : []).map((x) => String((x && x.name) || '').trim()));
    for (const e of D.readExceptions(solutionDir, loadSpec(solutionDir)).embedded) if (!outside.has(e.service)) problems.push(`The design system lets content from "${e.service}" be embedded (${D.EXCEPTIONS_FILE}), and the build plan lists no such outside service: "outside_services": [{ "name": "${e.service}", "what": "<what it is used for>" }].`);
  }
  const spec = loadSpec(solutionDir);
  const ids = specIds(spec);
  const found = importing(ctx.state);
  // The risks of this product: what could harm the person who uses it or
  // what they keep in it, and where each is prevented. They are the
  // product's own, named by the Solution Architect from the spec, never
  // picked from a list. Each is built in a slice, traced in the code and
  // proven by a test, like a rule.
  const riskAsk = '"risks" names what could harm the person who uses this product, or what they keep in it: [{ "id": "RK-01", "harm": "<who or what is harmed, and how it would happen in this product>", "prevented_by": "<where in the product it is prevented, and how>" }].';
  if (plan.risks !== undefined && !Array.isArray(plan.risks)) { problems.push(`"risks" must be a list. ${riskAsk}`); plan.risks = []; }
  if (!found && !ctx.state.imported && !(plan.risks || []).length) problems.push(`The build plan names no risk. ${riskAsk} A product that keeps anything a person gave it has at least the risk of losing it.`);
  const riskIds = [];
  for (const r of plan.risks || []) {
    const id = String((r && r.id) || '');
    if (!r || typeof r !== 'object' || !/^RK-\d{2,}$/.test(id)) { problems.push(`Risk id "${id}" should look like RK-01.`); continue; }
    if (riskIds.includes(id)) problems.push(`Risk id "${id}" is used twice.`);
    riskIds.push(id);
    if (String(r.harm || '').trim().length < MIN_REASON_CHARS) problems.push(`Risk ${id} does not say the harm: who or what is harmed, and how it would happen in this product.`);
    if (String(r.prevented_by || '').trim().length < MIN_REASON_CHARS) problems.push(`Risk ${id} does not say where it is prevented ("prevented_by": the place in the product, and how).`);
  }
  // Files that are not code but hold rules of the product (a settings file,
  // a table of rates): an id that stands in one counts as being in the code.
  if (plan.rules_in !== undefined && (!Array.isArray(plan.rules_in) || plan.rules_in.some((x) => typeof x !== 'string' || !x.trim()))) { problems.push('"rules_in" must be a list of files: the settings or data files of the product that hold rules, so that an id in one of them counts as being in the code.'); plan.rules_in = []; }
  for (const p of plan.rules_in || []) {
    if (!insideCode(p)) problems.push(`"rules_in" entry "${p}" must be a file inside one of the code_paths.`);
    else if ([tokensPath, messagesPath, settingsPath].includes(p.trim())) problems.push(`"rules_in" entry "${p}" is a file the orchestrator generates. It holds every id by construction, so it proves nothing.`);
  }
  const known = new Set([...Object.values(ids).flat(), ...riskIds]);
  const owner = extensionOwners(spec);
  const covered = new Set();
  if (!Array.isArray(plan.slices) || !plan.slices.length) problems.push('"slices" must list at least one build slice.');
  for (const s of plan.slices || []) {
    if (!s || typeof s !== 'object') { problems.push('Every slice is an object with an id and a covers list.'); continue; }
    if (!/^SL-\d{2,}$/.test(String(s.id || ''))) problems.push(`Slice id "${s.id}" should look like SL-01.`);
    for (const id of Array.isArray(s.covers) ? s.covers : []) { if (!known.has(id)) problems.push(`Slice ${s.id} covers unknown id "${id}".`); covered.add(id); }
    if (found && !s.as_found) problems.push(`Slice ${s.id} is not marked "as_found": true. While a product is imported nothing is built: its slices record what the code already does.`);
    if (!found && s.as_found && !ctx.state.imported) problems.push(`Slice ${s.id} is marked as found, but this product was built here, not imported.`);
    // One sprint builds the standard product or one extension, never a mix.
    const owners = new Set((Array.isArray(s.covers) ? s.covers : []).map((id) => owner.get(id) || 'the standard product'));
    if (owners.size > 1) problems.push(`Slice ${s.id} mixes ${[...owners].join(' and ')}. A slice builds the standard product or one extension, so that each can be built, checked and left out on its own.`);
  }
  for (const w of plan.not_in_code || []) {
    if (!w || typeof w !== 'object') { problems.push('Every not_in_code entry is an object with an id and a reason.'); continue; }
    if (!known.has(w.id)) problems.push(`not_in_code names unknown id "${w.id}".`);
    if (!String(w.reason || '').trim()) problems.push(`not_in_code entry ${w.id} has no reason.`);
    covered.add(w.id);
  }
  const mustCover = [...ids.S, ...ids.R, ...ids.T, ...ids.EX, ...ids.RC, ...riskIds];
  const uncovered = mustCover.filter((id) => !covered.has(id));
  if (uncovered.length) problems.push(`No slice covers: ${uncovered.join(', ')}. Every step, rule, transition, record, exception and risk belongs to a slice or to not_in_code with a reason.`);
  // A change to something recorded as found gives it a slice of its own:
  // from then on it is built, checked and held to the standards like new work.
  if (ctx.state.imported && ctx.state.change) {
    const moved = asFoundIds(solutionDir).filter((id) => ctx.state.change.ids.includes(id));
    if (moved.length) problems.push(`This change touches ${moved.join(', ')}, which a slice marked as found still covers. Move ${moved.length > 1 ? 'them' : 'it'} to a slice of ${moved.length > 1 ? 'their' : 'its'} own, so that the Software Engineer builds the change and the QA Engineer and the Senior Software Engineer check it.`);
  }
  // Every extension of the spec has a code folder and a tests folder of its own.
  const extensions = (Array.isArray(spec.extensions) ? spec.extensions : []).map((x) => x && x.id).filter(Boolean);
  if (plan.extensions !== undefined && !Array.isArray(plan.extensions)) problems.push('"extensions" must be a list: one entry per extension of the spec, { "id": "X-01", "code": "<its own code folder>", "tests": "<its own tests folder>" }.');
  const folders = extensionFolders(plan);
  for (const x of extensions) {
    const f = folders.get(x);
    if (!f || !f.code || !f.tests) { problems.push(`Extension ${x} has no folders in the build plan. Add { "id": "${x}", "code": "<a folder inside the code paths>", "tests": "<a folder inside the test paths>" } to "extensions": everything of the extension lives there and nowhere else, so that the product can be run without it.`); continue; }
    const code = path.resolve(projectDir, f.code);
    const tests = path.resolve(projectDir, f.tests);
    if (!codeDirs.some((dir) => isInside(dir, code) && dir !== code)) problems.push(`The code folder of extension ${x} ("${f.code}") must be a folder inside one of the code_paths, below its top.`);
    if (!testDirs.some((dir) => isInside(dir, tests) && dir !== tests)) problems.push(`The tests folder of extension ${x} ("${f.tests}") must be a folder inside one of the test_paths, below its top.`);
    for (const key of ['deploy_guide', 'tokens_path', 'messages_path', 'settings_path']) if (typeof plan[key] === 'string' && plan[key].trim() && (isInside(code, path.resolve(projectDir, plan[key])) || isInside(tests, path.resolve(projectDir, plan[key])))) problems.push(`"${key}" ("${plan[key]}") lies inside the folder of extension ${x}. It belongs to the shared code: every client's copy needs it.`);
    for (const [y, g] of folders) {
      if (y === x || !g.code || !g.tests) continue;
      const theirs = [path.resolve(projectDir, g.code), path.resolve(projectDir, g.tests)];
      if ([code, tests].some((m) => theirs.some((t) => isInside(m, t) || isInside(t, m))) && x < y) problems.push(`The folders of extensions ${x} and ${y} overlap. Each extension has folders of its own.`);
    }
  }
  for (const x of folders.keys()) if (!extensions.includes(x)) problems.push(`The build plan gives folders to "${x}", which is not an extension of the spec.`);
  if (found) {
    if (extensions.length) problems.push('A product that is imported is recorded as one standard product. An extension is carved out later, by a change, in a folder of its own.');
    const net = netPath(solutionDir);
    if (net && !testDirs.some((dir) => isInside(dir, path.resolve(projectDir, net)))) problems.push(`"test_paths" must hold the safety net: "${net}" (from the survey) is inside none of them.`);
  }
  return { plan, problems };
}

// "Ready to release" is not one list for every product. It is the same
// questions for every product, answered by the Solution Architect for this
// one, in the build plan. An answer is a few plain sentences, or
// { "applies": false, "why": "..." } when the question has no object here.
// The build is finished when every answer is true of the product and the
// release guide says how.
const RELEASE_QUESTIONS = {
  reaches_users: 'Where do the people who use it get it or reach it, and how does a release get there?',
  first_use: 'What must exist before the first person can use it, and who puts it there?',
  data_safety: 'Where does what people put into it live, and how does it survive an update, a mistake, and the loss of the device or the host it is on?',
  update_and_rollback: 'How does a new release replace the one in use, and how is a bad one taken back?',
  when_it_fails: 'How does someone find out that it failed, and where do they look?',
};
function releaseProblems(plan) {
  const rel = plan.release;
  const ask = `"release" says what ready to release means for this product: { "what": "<in one sentence, what is released and to whom>", "answers": { ${Object.keys(RELEASE_QUESTIONS).map((k) => `"${k}": "..."`).join(', ')} } }. Each answer is plain sentences, or { "applies": false, "why": "..." }.`;
  if (!rel || typeof rel !== 'object' || Array.isArray(rel)) return [`The build plan has no "release". ${ask} The questions:\n${Object.entries(RELEASE_QUESTIONS).map(([k, q]) => `    ${k}: ${q}`).join('\n')}`];
  const problems = [];
  if (String(rel.what || '').trim().length < MIN_REASON_CHARS) problems.push('"release.what" must say, in one plain sentence, what is released and to whom. Everything else about being ready follows from it.');
  const answers = rel.answers && typeof rel.answers === 'object' && !Array.isArray(rel.answers) ? rel.answers : {};
  for (const [key, question] of Object.entries(RELEASE_QUESTIONS)) {
    const a = answers[key];
    const none = a && typeof a === 'object' && a.applies === false;
    if (none ? String(a.why || '').trim().length < MIN_REASON_CHARS : String(typeof a === 'string' ? a : '').trim().length < MIN_REASON_CHARS) problems.push(`"release.answers.${key}" is not answered for this product. The question: ${question} Answer in plain sentences, or { "applies": false, "why": "..." } with the reason the user will read.`);
  }
  return problems;
}

function validateBuildPlan(ctx) {
  const { plan, problems } = buildPlanProblems(ctx);
  if (problems.length) refuse(`The build plan is not ready:\n- ${problems.join('\n- ')}`);
  return plan;
}

// ---------- extensions stand apart ----------
// Everything of an extension lives in its own code folder and its own tests
// folder. The shared code never names an extension, an id that belongs to one, or
// an extension's folder: it offers places to plug in and finds whatever extensions
// are present. So a copy without an extension's folders is a whole product, and
// an extension cannot change shared code without it being seen here.
const keepsDataTitle = (x) => `${x} keeps its data when it is switched off and on again`;
function extensionsProblems(ctx, { complete = false } = {}) {
  let spec;
  try { spec = loadSpec(ctx.solutionDir); } catch { return []; }
  const extensions = (Array.isArray(spec.extensions) ? spec.extensions : []).map((x) => x && x.id).filter(Boolean);
  if (!extensions.length) return [];
  const plan = loadBuildPlan(ctx.solutionDir) || {};
  const folders = extensionFolders(plan);
  const owner = extensionOwners(spec);
  const projectDir = path.dirname(ctx.rootDir);
  const art = stageArtifacts(ctx.rootDir, ctx.solutionDir, 'build');
  const generated = new Set(['tokens_path', 'messages_path', 'settings_path'].filter((k) => typeof plan[k] === 'string' && plan[k].trim()).map((k) => path.resolve(projectDir, plan[k])));
  const dirs = [...folders].filter(([x]) => extensions.includes(x)).map(([x, f]) => ({ x, code: f.code ? path.resolve(projectDir, f.code) : null, tests: f.tests ? path.resolve(projectDir, f.tests) : null, tails: [f.code, f.tests].filter(Boolean).map((p) => p.split('/').slice(-2).join('/')) }));
  const extensionOf = (file) => { const d = dirs.find((e) => (e.code && isInside(e.code, file)) || (e.tests && isInside(e.tests, file))); return d ? d.x : null; };
  const problems = [];
  const holds = Object.fromEntries(extensions.map((x) => [x, { code: 0, tests: 0 }]));
  for (const rel of art.rels) for (const file of listFiles(path.resolve(art.base, rel), { topOnly: true })) {
    if (generated.has(file) || inIgnored(art, file) || isRuntimeFile(file)) continue;
    const mine = extensionOf(file);
    if (mine) { const d = dirs.find((e) => e.x === mine); holds[mine][d.code && isInside(d.code, file) ? 'code' : 'tests'] += 1; }
    let content;
    try { content = fs.readFileSync(file, 'utf8'); } catch { continue; }
    if (mine && dirs.find((e) => e.x === mine).tests && isInside(dirs.find((e) => e.x === mine).tests, file) && content.includes(keepsDataTitle(mine))) holds[mine].keeps = true;
    const name = path.relative(projectDir, file).split(path.sep).join('/');
    const allowed = mine ? withRequired(spec, [mine]) : [];
    const strays = idsIn(content).filter((id) => (owner.has(id) && !allowed.includes(owner.get(id))) || (extensions.includes(id) && !allowed.includes(id)));
    if (strays.length) problems.push(mine
      ? `${name} belongs to extension ${mine} and names ${short(strays)}, which belong to another extension. A product can have one without the other, unless the spec says that ${mine} needs it ("requires").`
      : `${name} is shared code and names ${short(strays)}, which belong${strays.length > 1 ? '' : 's'} to an extension. Everything of an extension lives in its own folder.`);
    for (const d of dirs) if (!allowed.includes(d.x)) for (const tail of d.tails) if (content.includes(tail)) problems.push(`${name} ${mine ? `belongs to extension ${mine}` : 'is shared code'} and reaches into the folder of extension ${d.x} ("${tail}"). Shared code never names an extension: it offers a place to plug in, and takes whatever extensions are present.`);
  }
  if (complete) for (const x of extensions) {
    if (!holds[x] || !holds[x].code) problems.push(`The code folder of extension ${x} holds no file.`);
    if (!holds[x] || !holds[x].tests) problems.push(`The tests folder of extension ${x} holds no file.`);
    // Switching an extension off hides what it stored and never deletes it.
    const entry = (Array.isArray(plan.extensions) ? plan.extensions : []).find((e) => e && e.id === x) || {};
    const noData = String(entry.stores_no_data || '').trim().length >= 12;
    if (holds[x] && holds[x].tests && !holds[x].keeps && !noData) problems.push(`No test in the tests folder of extension ${x} has the title "${keepsDataTitle(x)}". Switching an extension off hides what it stored and never deletes it, and one test shows that: it stores something through the extension, runs the product without it, switches it on again and finds what it stored. An extension that stores nothing says so in the build plan instead: "stores_no_data": "<why>" in its entry under "extensions".`);
  }
  return problems.slice(0, 15);
}

// Splits a design system kept as one folder (system.json, tokens.json,
// components.md, patterns.md, content-guide.md, preview/, assets/) into its
// two parts. The same folder always splits into the same two parts, so a
// solution's copy and the published version it was copied from still match.
function splitSystem(flatDir, rulesDir, lookDir) {
  const sys = readManifest(flatDir, 'rules') || {};
  const brand = sys.brand && typeof sys.brand === 'object' ? sys.brand : {};
  const pick = (keys) => Object.fromEntries(keys.filter((k) => brand[k] !== undefined).map((k) => [k, brand[k]]));
  const changelog = Array.isArray(sys.changelog) ? sys.changelog : [];
  const version = Number.isInteger(sys.version) ? sys.version : 0;
  const move = (name, toDir) => {
    if (!exists(path.join(flatDir, name)) || path.join(flatDir, name) === path.join(toDir, name)) return;
    fs.mkdirSync(toDir, { recursive: true });
    fs.rmSync(path.join(toDir, name), { recursive: true, force: true });
    fs.renameSync(path.join(flatDir, name), path.join(toDir, name));
  };
  for (const name of ['tokens.json', 'components.md', 'preview', 'assets']) move(name, lookDir);
  for (const name of ['patterns.md', 'content-guide.md']) move(name, rulesDir);
  fs.rmSync(path.join(flatDir, 'system.json'), { force: true });
  writeJson(path.join(rulesDir, 'system.json'), { version, brand: pick(SYSTEM_PARTS.rules.brand), interface_languages: Array.isArray(sys.interface_languages) ? sys.interface_languages : [], changelog });
  writeJson(path.join(lookDir, 'look.json'), { version, brand: pick(Object.keys(brand).filter((k) => !SYSTEM_PARTS.rules.brand.includes(k))), changelog });
}

// A workspace made by an earlier version of the plugin is brought to the
// current layout the first time the orchestrator reads it.
//   - A profile without a Brand section gains one.
//   - A design system kept as one live folder becomes published version N,
//     and every solution pinned to it gets its own copy.
//   - A design system kept whole in the design direction is split into its
//     rules, which stay there, and its look, which moves to the visual design
//     system stage. Every solution keeps the design direction, tasks and
//     wireframes it had confirmed. The visual design system stage runs next,
//     starting from the look the solution already had.
function migrateWorkspace(rootDir) {
  const profile = path.join(rootDir, 'profile.md');
  if (exists(profile)) {
    const text = fs.readFileSync(profile, 'utf8');
    if (!/^## Brand\b/m.test(text)) fs.writeFileSync(profile, `${text.trimEnd()}\n\n${BRAND_SECTION}`);
  }
  const sysDir = designSystemDir(rootDir);
  const names = ['system.json', 'tokens.json', 'components.md', 'patterns.md', 'content-guide.md', 'preview', 'assets'];
  const flatLock = (solutionDir) => readPartLock(solutionDir, 'rules');
  if (exists(path.join(sysDir, 'system.json'))) {
    const sys = readManifest(sysDir, 'rules') || {};
    const version = Number.isInteger(sys.version) ? sys.version : 0;
    const dest = versionDir(rootDir, version);
    if (version < 1 || exists(dest)) {
      for (const n of names) fs.rmSync(path.join(sysDir, n), { recursive: true, force: true });
    } else {
      fs.mkdirSync(dest, { recursive: true });
      for (const n of names) if (exists(path.join(sysDir, n))) fs.renameSync(path.join(sysDir, n), path.join(dest, n));
      const index = readSystemIndex(rootDir);
      const last = (Array.isArray(sys.changelog) ? sys.changelog : []).find((c) => c && c.version === version) || {};
      index.versions.push({ version, digest: '', solution: String(last.solution || ''), confirmed_by: '', at: now(), turn: null, kind: 'first', scope: null, summary: String(last.summary || 'Carried over from the earlier layout of the design system.'), changes: [] });
      writeJson(path.join(sysDir, SYSTEM_INDEX), index);
      for (const slug of solutions(rootDir)) {
        const solutionDir = path.join(rootDir, slug);
        const lock = flatLock(solutionDir);
        if (!lock || lock.version !== version || exists(path.join(partDir(solutionDir, 'rules'), 'system.json'))) continue;
        copySystem(dest, partDir(solutionDir, 'rules'));
      }
    }
  }
  // Published versions kept whole become versions with two parts.
  let listed = [];
  try { listed = fs.readdirSync(path.join(sysDir, VERSIONS_DIRNAME)); } catch { /* none yet */ }
  const split = [];
  for (const name of listed) {
    const dir = path.join(sysDir, VERSIONS_DIRNAME, name);
    if (!/^v\d+$/.test(name) || !exists(path.join(dir, 'system.json')) || exists(path.join(dir, 'rules'))) continue;
    splitSystem(dir, path.join(dir, 'rules'), path.join(dir, 'look'));
    split.push(parseInt(name.slice(1), 10));
  }
  if (split.length) {
    const index = readSystemIndex(rootDir);
    for (const v of index.versions) if (split.includes(v.version)) v.digest = versionDigest(rootDir, v.version);
    writeJson(path.join(sysDir, SYSTEM_INDEX), index);
  }
  // Solutions whose copy is still whole, inside the design direction.
  for (const slug of solutions(rootDir)) {
    const solutionDir = path.join(rootDir, slug);
    const rules = partDir(solutionDir, 'rules');
    const look = partDir(solutionDir, 'look');
    if (!exists(path.join(rules, 'system.json')) || exists(path.join(look, 'look.json')) || !['tokens.json', 'components.md', 'preview'].some((n) => exists(path.join(rules, n)))) continue;
    const state = tryState(solutionDir);
    if (!state) continue;
    const lock = flatLock(solutionDir);
    splitSystem(rules, rules, look);
    for (const [from, to] of [['design/direction/visual.md', 'design/visual/visual.md'], ['design/direction/tokens.json', SOLUTION_TOKENS]]) {
      if (!exists(path.join(solutionDir, from)) || exists(path.join(solutionDir, to))) continue;
      fs.mkdirSync(path.dirname(path.join(solutionDir, to)), { recursive: true });
      fs.renameSync(path.join(solutionDir, from), path.join(solutionDir, to));
    }
    if (lock && Number.isInteger(lock.version)) for (const part of PART_NAMES) writeJson(path.join(solutionDir, SYSTEM_PARTS[part].lock), { version: lock.version, digest: partDigest(partDir(solutionDir, part)) });
    const st = state.stages[DIRECTION_STAGE];
    if (st.confirmed) reseal(rootDir, solutionDir, state, DIRECTION_STAGE, stageIndex(VISUAL_STAGE) - 1);
    else if (st.status === 'submitted' || st.status === 'ready') { st.status = 'in_progress'; st.audits = []; st.ready_turn = null; }
    const made = readManifest(look, 'look');
    if (made && made.version >= 1) state.stages[VISUAL_STAGE].carried_look = true;
    log(state, 'pipeline-updated', VISUAL_STAGE, `The look of the design system moved out of the design direction into the visual design system stage, after the wireframes. ${slug} keeps its design direction and the look it had, in ${SYSTEM_PARTS.look.dir}/.`);
    saveState(solutionDir, state);
  }
}

// A new solution in a workspace, made if it is not there yet. With the
// pipeline "import", the solution starts on the five steps of an import.
function createSolution(opt, slug, pipeline) {
  const existing = workspaceRoot(opt);
  const rootDir = existing || path.join(projectFolder(process.cwd()), ROOT_DIRNAME);
  const newWorkspace = !markerOf(rootDir);
  if (exists(path.join(rootDir, slug, 'state.json'))) refuse(`Solution "${slug}" already exists. Use "next ${slug}" to continue it.`);
  fs.mkdirSync(rootDir, { recursive: true });
  if (newWorkspace) fs.writeFileSync(path.join(rootDir, ROOT_MARKER), 'atelier workspace. Do not delete.\n');
  const profile = path.join(rootDir, 'profile.md');
  if (!exists(profile)) fs.writeFileSync(profile, PROFILE_TEMPLATE);
  const sysDir = designSystemDir(rootDir);
  fs.mkdirSync(path.join(sysDir, VERSIONS_DIRNAME), { recursive: true });
  if (!exists(path.join(sysDir, SYSTEM_INDEX))) writeJson(path.join(sysDir, SYSTEM_INDEX), { versions: [] });
  const solutionDir = path.join(rootDir, slug);
  const name = typeof opt.name === 'string' ? opt.name : slug;
  for (const d of ['notes', 'reports', REVIEW_DIRNAME, 'design/direction', 'design/visual', 'architecture', 'rollout/guides', EDITIONS_DIRNAME]) fs.mkdirSync(path.join(solutionDir, d), { recursive: true });
  writeJson(path.join(solutionDir, 'spec.json'), emptySpec(name, slug));
  // The record of the user's messages and the counter are this machine's, not the project's.
  const ignore = path.join(rootDir, '.gitignore');
  if (!exists(ignore)) fs.writeFileSync(ignore, '.messages.json\n.turn\n.lock\n*.tmp\nstate.json.bak\n');
  const ids = (pipeline === 'import' ? IMPORT_STEPS : STAGES).map((x) => x.id);
  const state = { workshop_state: 1, slug, name, created_at: now(), stages: Object.fromEntries(ids.map((id) => [id, emptyStage()])), history: [], accepted_words: [], accepted_notes: [], questions: [] };
  if (pipeline) state.pipeline = pipeline;
  if (pipeline === 'import') state.made_workspace = newWorkspace;
  log(state, pipeline === 'import' ? 'import-started' : 'created', ids[0], name);
  saveState(solutionDir, state);
  const repo = openRepo(rootDir);
  const branch = repo ? productBranch(rootDir, repo) : null;
  const lines = [];
  if (branch) lines.push(`Saved to git branch "${branch}" after every step, confirmed or not, whatever branch a session has checked out: every session works from that one branch. To name another: branch <name>`);
  lines.push(`Tell the user once, now: everything they write in this project is kept word for word in ${path.basename(rootDir)}/${WORDS_DIRNAME}/ and saved to the repository with the work, so that nothing they said is lost and every confirmation can be checked against it. Anyone who can read the repository can read it. They can have a message taken out at any time ("strike message <number>").`);
  lines.push(`Profile: ${path.relative(process.cwd(), profile)} (technology and brand facts every solution inherits)`);
  lines.push(`Design system: ${path.relative(process.cwd(), sysDir)} (published versions, shared by every solution; ${latestVersion(rootDir) ? `latest is version ${latestVersion(rootDir)}` : 'none published yet'})`);
  return { ctx: { rootDir, solutionDir, state, slug }, lines, repo };
}

// ---------- import ----------
// A product that was not built here is recorded as found, in five steps.
// Nothing of it is changed: its files were listed with their fingerprints
// before the first step, and every step is compared against that list.

const baselineFile = (solutionDir) => path.join(solutionDir, IMPORT_DIRNAME, 'baseline.json');
function readBaseline(ctx) {
  try { return readJson(baselineFile(ctx.solutionDir)); } catch { refuse(`${IMPORT_DIRNAME}/baseline.json of ${ctx.slug} is missing or damaged: the list of the product's files as they were before the import. Without it nothing can be shown untouched. Take the import away and start it again: import ${ctx.slug} undo --by <name> --words "<their reply>"`); }
  return null;
}

// Refuses when a file of the product differs from before the import, or
// when a file the import wrote holds the value of a secret.
function requireUntouched(ctx, stageId) {
  const projectDir = path.dirname(ctx.rootDir);
  const baseline = readBaseline(ctx);
  const survey = readSurvey(ctx.solutionDir) || {};
  const net = netPath(ctx.solutionDir);
  const free = net && stageIndex(stageId) >= stageIndex(NET_STEP) ? [net] : [];
  const ignore = Array.isArray(survey.ignore_paths) ? survey.ignore_paths.filter((p) => typeof p === 'string' && p.trim()) : [];
  const drift = productDrift(projectDir, ctx.rootDir, baseline, { free, ignore });
  if (!drift.clean) refuse(`An import changes no file of the product, and these are not as they were before it started.${driftLines(drift, baseline.commit)}${net ? ` The only place an import adds to is the safety net, ${net}/, from step ${stageIndex(NET_STEP) + 1} on.` : ''}`);
  const secrets = secretValues(projectDir, ctx.rootDir);
  const written = [...listFiles(ctx.solutionDir), ...(net ? listFiles(path.resolve(projectDir, net)) : [])];
  const holding = filesHolding(written, secrets);
  if (holding.length) refuse(`A secret is named, never copied. These files hold the value of a secret from the product's local settings: ${holding.map((f) => path.relative(projectDir, f)).join(', ')}. Take the value out and name the secret instead.`);
}

const runsOff = () => switchedOff('ATELIER_RUN');

// The product's own commands, run by the orchestrator: setup, then the given one.
// `ready` is called between the two, when the copy is set up and nothing has run.
function runProduct(cwd, setup, command, keep = false, ready = null) {
  const limit = runTimeout();
  const first = setup ? runCommand(setup, cwd, limit) : null;
  if (first && !first.ok) return { ok: false, setup: first, run: null };
  if (ready) ready();
  const run = runCommand(command, cwd, limit, { keep });
  return { ok: run.ok, setup: first, run };
}
const runLine = (r) => { const x = r.run || r.setup; return `"${x.command}" ${x.timed_out ? `did not finish in ${runTimeout()} seconds` : `ended with exit code ${x.exit}`}${x.tail ? `:\n${x.tail.split('\n').slice(-8).join('\n')}` : ''}`; };

// What the orchestrator itself checks when a step of an import is handed in.
function importGates(ctx, stage, notes) {
  const { rootDir, solutionDir } = ctx;
  const projectDir = path.dirname(rootDir);
  requireUntouched(ctx, stage.id);
  const survey = readSurvey(solutionDir);
  if (stage.id === 'survey') {
    const problems = surveyProblems(survey, projectDir, rootDir, readBaseline(ctx));
    if (problems.length) refuse(`The survey is not complete:\n- ${problems.join('\n- ')}`);
    // The survey's claims are checked by running the product's own commands.
    const check = { at: now(), tests: null, start: null };
    if (survey.verdict === 'import') {
      if (runsOff()) refuse('The orchestrator checks a survey by running the product\'s own tests, and runs are switched off here (ATELIER_RUN). A product that cannot be run can be read, not imported.');
      if (typeof survey.tests_pass === 'boolean') {
        const r = runProduct(projectDir, survey.setup_command, survey.test_command);
        check.tests = r;
        if (r.ok !== survey.tests_pass) { writeJson(path.join(solutionDir, IMPORT_DIRNAME, 'survey-check.json'), check); refuse(`The survey says the product's own tests ${survey.tests_pass ? 'pass' : 'fail'}, and when the orchestrator ran them they ${r.ok ? 'passed' : 'did not'}: ${runLine(r)}\nThe Solution Architect corrects the survey to what is true.`); }
      } else {
        const r = runProduct(projectDir, null, survey.setup_command);
        check.setup = r;
        if (!r.ok) { writeJson(path.join(solutionDir, IMPORT_DIRNAME, 'survey-check.json'), check); refuse(`The survey says a clean copy is made ready with its setup command, and when the orchestrator ran it: ${runLine(r)}\nThe Solution Architect corrects the survey to what is true.`); }
      }
      if (typeof survey.start_check === 'string' && survey.start_check.trim()) {
        const r = runProduct(projectDir, null, survey.start_check);
        check.start = r;
        if (!r.ok) { writeJson(path.join(solutionDir, IMPORT_DIRNAME, 'survey-check.json'), check); refuse(`The survey gives a command that shows the product starts ("start_check"), and when the orchestrator ran it: ${runLine(r)}`); }
      }
      // Running must leave the product as it was.
      requireUntouched(ctx, stage.id);
    }
    writeJson(path.join(solutionDir, IMPORT_DIRNAME, 'survey-check.json'), check);
    notes.push(survey.verdict === 'import'
      ? `The orchestrator ran the product's own commands and they did what the survey says${check.tests ? ` (its tests ${check.tests.ok ? 'pass' : 'fail, as the survey says: the failures are listed for the user, not fixed'})` : ' (it has no tests of its own)'}. Estimate for the rest of the import: about ${survey.estimate.agent_runs} agent runs (${survey.estimate.note}). The user can stop here: the survey alone is theirs to keep.`
      : `The survey says this product cannot be imported as it is: ${survey.blockers.join('; ')}. Tell the user. Nothing goes on from here.`);
    return;
  }
  if (!survey) refuse('import/survey.json is missing.');
  if (stage.id === 'process-found') {
    const spec = loadSpec(solutionDir);
    const off = asFoundProblems(spec, projectDir, rootDir, solutionDir);
    if ((spec.extensions || []).length) off.push('A product that is imported is recorded as one standard product. An extension is carved out later, by a change, in a folder of its own.');
    if (off.length) refuse(`The process as found does not say where everything comes from:\n- ${off.slice(0, 40).join('\n- ')}${off.length > 40 ? `\n- and ${off.length - 40} more` : ''}`);
    const fromCode = JSON.stringify(spec).split('"origin":"code"').length - 1;
    notes.push(`${fromCode} item(s) are marked "from the code", each with the file and line it was read from. They stand as found; each is put to the user the first time a change touches it.`);
  }
  if (stage.id === NET_STEP) {
    validateBuildPlan(ctx);
    const net = netPath(solutionDir);
    const plan = loadBuildPlan(solutionDir) || {};
    if (!net || !listFiles(path.resolve(projectDir, net)).length) refuse(`The safety net is missing: ${net || 'the folder the survey names'} holds no tests. The QA Engineer writes tests there that hold what the product does today.`);
    const trace = traceReport(ctx);
    const unproven = [...trace.gaps.build.rules_not_in_tests, ...trace.gaps.build.transitions_not_in_tests, ...trace.gaps.build.exceptions_not_in_tests];
    if (unproven.length) refuse(`The safety net does not hold all of today's behaviour. No test names: ${unproven.join(', ')}. Each rule the system enforces, each transition and each exception gets a test that names it, or an entry in not_in_code with the reason.`);
    if (runsOff()) refuse('The orchestrator runs the safety net itself, and runs are switched off here (ATELIER_RUN).');
    const r = runProduct(projectDir, plan.setup_command, plan.test_command);
    writeJson(path.join(solutionDir, IMPORT_DIRNAME, 'net-check.json'), { at: now(), ...r });
    if (!r.ok) refuse(`The safety net must pass on the product exactly as it is today, and when the orchestrator ran it: ${runLine(r)}\nA test that fails here describes what someone expected, not what the product does. The QA Engineer corrects the test, never the product; behaviour that looks wrong is listed as "intended or bug?".`);
    requireUntouched(ctx, stage.id);
    notes.push(`The orchestrator ran the tests with the safety net on the untouched product: they pass (${r.run.seconds} s). The same tests must pass after every later change.`);
    // From the first change on, the tests are run in a clean copy that holds
    // only what the build plan names. Whether such a copy is whole is found now.
    const dest = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-import-'));
    try {
      const copy = copyWithout({ projectDir, rootDir, plan, missing: [], dest });
      if (copy.secrets.length) refuse(`These files of the product look like a secret, and lie in its code or test folders:\n- ${secretLines(copy.secrets).join('\n- ')}\nAn import changes no file, so they stay where they are. The Solution Architect lists each in the build plan: under "not_secrets" with the reason if it holds no secret, or, if it does, under "ignore_paths", so that it is never locked, saved, copied or exported, and as a gap for the user in architecture/standards.md (a secret is kept among the code). No copy, save or export of the product ever carries a secret.`);
      const c = runProduct(dest, plan.setup_command, plan.test_command);
      if (!c.ok) refuse(`The tests pass in the project but not in a clean copy of what the build plan names (${copy.files} files): ${runLine(c)}\n${COPY_HOLDS} The product needs a file the plan does not name. The Solution Architect adds it under "project_files" (a package file at the top of the project, a lock file, a configuration the tests read). If the product can only be tested with a local file that is never saved (a .env), that is a blocker for the user, listed in architecture/standards.md.`);
      notes.push(`They also pass in a clean copy that holds only what the build plan names (${copy.files} files): that is what every later run, copy and export is made of.`);
    } finally { fs.rmSync(dest, { recursive: true, force: true }); }
  }
}

// The last step of an import was confirmed: the product now stands like one
// the workshop built, with its nine phases confirmed as found.
function completeImport(ctx, by, words, takeover = null) {
  const { rootDir, solutionDir, state } = ctx;
  let baseline = {};
  try { baseline = readJson(baselineFile(solutionDir)); } catch { /* told at the steps */ }
  state.import = { finished_at: now(), by, commit: baseline.commit || null, steps: Object.fromEntries(IMPORT_STEPS.map((x) => [x.id, { confirmed: state.stages[x.id].confirmed, round: state.stages[x.id].round }])) };
  delete state.pipeline;
  state.imported = { at: now(), by };
  state.stages = Object.fromEntries(STAGE_IDS.map((id) => [id, emptyStage()]));
  STAGE_IDS.forEach((id, i) => {
    const st = state.stages[id];
    st.status = 'confirmed';
    st.round = 1;
    st.base = chainOf(state, i - 1);
    st.digest = currentDigest(rootDir, solutionDir, id);
    st.confirmed = { by, words, at: now(), digest: st.digest, base: st.base, round: 1, as_found: true, ...(takeover ? { takeover: { ...takeover } } : {}) };
    if (id === 'build') st.confirmed.spec_tests = specTestsDigest(rootDir, solutionDir);
    sealFiles(rootDir, solutionDir, id);
  });
  state.releases = 1;
  log(state, 'imported-product', 'rollout', `${by}: the nine phases stand as found`);
}

// ---------- proof by the orchestrator's own run ----------
// The QA Engineer's word is never enough: before any build can be confirmed
// the orchestrator runs the tests itself, in a clean copy that holds only
// what the build plan names. So a file the product needs and the plan does
// not name is found here, not after delivery. With extensions it also runs
// them in a copy without any extension and in a copy with each extension
// alone, and in a copy of every edition as recorded. The proof holds for one
// fingerprint of the build's files and for the editions as they stood. It can
// be made again at any time after the build is confirmed, which is how an
// edition that was added or changed later is tested.

const RUN_PROOF = 'reports/build/run-proof.json';
// One call stays well inside the ten minutes a command may take: it stops
// starting new runs after this many seconds, keeps what it has, and the next
// call goes on from there.
const proveBudget = () => { const n = parseInt(process.env.ATELIER_PROVE_BUDGET || '', 10); return Number.isFinite(n) && n >= 0 ? n : 300; };
const editionDigest = (solutionDir, id) => { try { return sha256(fs.readFileSync(editionFile(solutionDir, id))); } catch { return null; } };

// Every setup someone can end up with: the whole product, the core alone, the
// core with each extension and only what that one needs, and every edition.
function proofSets(ctx, spec) {
  const all = (spec.extensions || []).map((x) => x.id);
  const sets = [];
  const seen = new Set();
  const want = (what, on, edition = null) => {
    const settings = settingsFor(spec, on, edition ? edition.settings : {});
    const key = sha256(JSON.stringify([on, settings])).slice(0, 16);
    if (seen.has(key)) { if (edition) sets.find((x) => x.key === key).editions.push(edition.id); return; }
    seen.add(key);
    sets.push({ key, what, on, settings, editions: edition ? [edition.id] : [] });
  };
  want(all.length ? `the whole product, with ${all.length === 1 ? 'its extension' : `all ${all.length} extensions`}` : 'the whole product', all);
  if (all.length) {
    want('the core alone, without any extension', []);
    for (const x of all) { const on = withRequired(spec, [x]); want(`the core with extension ${x}${on.length > 1 ? ` and what it needs (${on.filter((y) => y !== x).join(', ')})` : ' alone'}`, on); }
  }
  for (const id of listEditions(ctx.solutionDir)) { const r = readEdition(ctx.solutionDir, id, spec); if (r.edition && !r.problems.length) want(`edition "${r.edition.name}", as recorded`, r.edition.extensions, r.edition); }
  return { all, sets };
}

function readRunProof(ctx) {
  try { const proof = readJson(path.join(ctx.solutionDir, RUN_PROOF)); return proof && typeof proof === 'object' && Array.isArray(proof.runs) ? proof : null; } catch { return null; }
}

// Does the orchestrator's own run hold for the build as it is now, and for
// every setup of today? Returns what is wrong, as a list.
function runProofProblems(ctx, digest = currentDigest(ctx.rootDir, ctx.solutionDir, 'build')) {
  const proof = readRunProof(ctx);
  if (!proof) return [`${RUN_PROOF} is missing. Run: prove ${ctx.slug}. The orchestrator runs the tests itself, in a clean copy${ctx.state.imported ? ', the safety net among them' : ''}.`];
  if (proof.digest !== digest || (proof.spec_tests !== undefined && proof.spec_tests !== specTestsDigest(ctx.rootDir, ctx.solutionDir))) return [`${RUN_PROOF} was made on other files than the ones that stand now. Run again: prove ${ctx.slug}`];
  if (proof.runs.some((r) => r.ok && !r.without.length && !r.broken)) return [`${RUN_PROOF} was made before the orchestrator broke each rule on purpose. Run again: prove ${ctx.slug}`];
  const failed = proof.runs.filter((r) => !r.ok);
  if (failed.length) return failed.map((r) => `The orchestrator's own run failed for ${r.what}: ${r.line}`);
  let sets;
  try { sets = proofSets(ctx, loadSpec(ctx.solutionDir)).sets; } catch { return [`${RUN_PROOF} cannot be checked: the spec cannot be read.`]; }
  const done = new Set(proof.runs.map((r) => r.key));
  const left = sets.filter((x) => !done.has(x.key));
  if (left.length) return [`The orchestrator has not run ${left.length} of ${sets.length} setup(s) yet: ${short(left.map((x) => x.what), 6)}. Run: prove ${ctx.slug}`];
  return [];
}

// Is this edition, as its file stands, covered by a run that passed on the build as it stands?
function editionTested(ctx, id, digest) {
  const proof = readRunProof(ctx);
  if (!proof || proof.digest !== digest) return false;
  return proof.runs.some((r) => r.ok && Array.isArray(r.editions) && r.editions.includes(id) && r.edition_files && r.edition_files[id] === editionDigest(ctx.solutionDir, id));
}

function prove(ctx) {
  const { rootDir, solutionDir, state } = ctx;
  const st = state.stages.build;
  const open = firstOpenStage(rootDir, solutionDir, state);
  const atWork = Boolean(st && open && open.id === 'build' && ['in_progress', 'submitted', 'ready'].includes(st.status));
  const stands = Boolean(st && st.status === 'confirmed' && stageValidity(rootDir, solutionDir, state, stageIndex('build')).valid);
  if (!atWork && !stands) refuse(`The orchestrator proves a build that is being worked on or audited, or one the user confirmed and nothing has changed since. The build of ${ctx.slug} is ${st ? st.status.replace('_', ' ') : 'not there yet'}${open && open.id !== 'build' ? `, and "${open.id}" comes first` : ''}.`);
  if (runsOff()) refuse('Runs are switched off here (ATELIER_RUN), so nothing can be proven by running it.');
  const plan = loadBuildPlan(solutionDir) || {};
  if (!String(plan.test_command || '').trim()) refuse('The build plan names no test_command.');
  const spec = loadSpec(solutionDir);
  const { all, sets } = proofSets(ctx, spec);
  const digest = currentDigest(rootDir, solutionDir, 'build');
  const duty = proofDuty(ctx);
  const owner = extensionOwners(spec);
  let proven = null;
  // Runs that passed on exactly these files, with these settings and this command, stand.
  const before = readRunProof(ctx);
  const kept = before && before.digest === digest && before.command === plan.test_command && before.spec_tests === specTestsDigest(rootDir, solutionDir)
    ? before.runs.filter((r) => r.ok && (r.broken || r.without.length || r.key !== sets[0].key) && sets.some((x) => x.key === r.key) && (r.editions || []).every((id) => r.edition_files && r.edition_files[id] === editionDigest(solutionDir, id)))
    : [];
  const runs = sets.map((x) => kept.find((r) => r.key === x.key) || null);
  const started = Date.now();
  const write = () => {
    const made = runs.filter(Boolean);
    const complete = made.length === sets.length;
    writeJson(path.join(solutionDir, RUN_PROOF), { at: now(), digest, spec_tests: specTestsDigest(rootDir, solutionDir), command: plan.test_command, proven: proven || (kept.length && before.proven) || [], complete, ok: complete && made.every((r) => r.ok), runs: made });
  };
  let ranNow = 0;
  let stopped = false;
  let toBreak = 0;
  for (let i = 0; i < sets.length; i++) {
    if (runs[i]) continue;
    if (ranNow && (Date.now() - started) / 1000 > proveBudget()) { stopped = true; break; }
    const set = sets[i];
    const missing = all.filter((x) => !set.on.includes(x));
    const dest = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-prove-'));
    let files = null;
    try {
      const copy = copySetup(ctx, { off: missing, settings: set.settings }, dest, null);
      const r = runProduct(dest, plan.setup_command, plan.test_command, true, i === 0 ? () => { files = snapshot(dest); } : null);
      const editions = [...new Set([...set.editions, ...sets.filter((x) => x.key === set.key).flatMap((x) => x.editions)])];
      // A run that ends well proves an id only when a test named with it ran
      // and passed in this very copy: the core's ids without any extension,
      // an extension's ids where it is switched on.
      let line = r.ok ? 'passed' : runLine(r);
      let ok = r.ok;
      let tests = 0;
      let broken;
      let ran = [];
      if (ok) {
        const read = readRun(plan, dest, r.run, duty.filter((id) => !owner.has(id) || set.on.includes(owner.get(id))));
        tests = read.tests.length;
        ran = read.tests;
        if (i === 0) proven = read.proven;
        if (read.problem) { ok = false; line = read.problem; } else if (read.unproven.length) { ok = false; line = unprovenLine(read.unproven); }
      }
      ranCheck(ctx, 'build', 'the tests, run in a clean copy', ok ? 0 : 1, { where: set.what });
      // The whole product is opened, place by place, and read.
      if (ok && i === 0) {
        const shown = conformRunning(ctx, 'build', { cwd: dest });
        if (shown.problems.length) { ok = false; line = `The tests pass, and what the product shows does not follow the design system:\n${listed(shown.problems, 20)}`; }
        if (shown.record) ranCheck(ctx, 'build', 'screens opened and read at the users\' sizes', shown.problems.length, { where: 'the whole product' });
        if (shown.record) writeJson(path.join(solutionDir, 'reports/build/read.json'), { at: now(), digest, ...shown.record });
      }
      // Every walk of the guidebook is followed on the whole product.
      if (ok && i === 0) {
        const walked = followWalks(ctx, 'build', { cwd: dest, complete: true, where: 'the whole product' });
        if (walked.applies) ranCheck(ctx, 'build', 'guidebook: walks followed on the product', walked.problems.length, { where: 'the whole product' });
        if (walked.problems.length) { ok = false; line = `The tests pass, and the walks of the guidebook cannot all be followed on the product:\n${listed(walked.problems, 20)}\nThe route is the ${roleTitle('tester')}'s (${G.productRouteRel(plan) || 'among its tests'}); what must show after a step comes from the wireframes.`; }
      }
      // Each rule is broken on purpose. What the sprints showed stands for
      // every rule whose code, tests and break are still the same. A build
      // confirmed before breaks were written down cannot gain them without
      // being built again, so there it says that none was broken.
      if (ok && i === 0) {
        const { ids: breakable, asFound } = breakDuty(ctx);
        const none = stands && !readBreaks(dest, plan).files;
        const b = none ? { problems: [], more: 0, record: { held: [], left_to_review: [], note: 'this build was confirmed before rules were broken on purpose' } } : breakRules(ctx, plan, dest, breakable, ran, files, started);
        if (b.problems.length) { ok = false; line = `The tests pass, and not every test checks the rule it names:\n${listed(b.problems, 20)}`; }
        if (b.more) { toBreak = b.more; stopped = true; }
        if (!none && (b.problems.length || !b.more)) ranCheck(ctx, 'build', 'each rule broken on purpose', b.problems.length, { where: 'the whole product' });
        if (b.record) broken = { rules: b.record.held.length, left_to_review: b.record.left_to_review, as_found: asFound.length, ...(b.record.note ? { note: b.record.note } : {}) };
      }
      if (toBreak) break; // not recorded as passed: the next call goes on breaking
      runs[i] = { key: set.key, what: set.what, without: missing, editions, edition_files: Object.fromEntries(editions.map((id) => [id, editionDigest(solutionDir, id)])), files: copy.files, ok, tests, seconds: (r.run || r.setup).seconds, line, at: now(), ...(i === 0 && broken ? { broken } : {}) };
    } finally { if (files) files.drop(); fs.rmSync(dest, { recursive: true, force: true }); }
    ranNow++;
    write(); // kept after every run, so that a call that is cut short loses nothing
    if (!runs[i].ok) break; // a failure is corrected first: the other setups would be run again anyway
  }
  write();
  checkpoint(ctx, 'the orchestrator ran the tests itself');
  for (const r of runs.filter(Boolean)) console.log(`${r.ok ? 'PASSED' : 'FAILED'}: ${r.what} (a clean copy of ${r.files} files${r.tests ? `, ${r.tests} tests read one by one` : ''}), ${r.seconds} s${kept.includes(r) ? ', from the run before on the same files' : ''}${r.ok ? '' : `\n  ${r.line.split('\n').join('\n  ')}`}`);
  const failed = runs.filter((r) => r && !r.ok);
  if (failed.length) refuse(`The build is not proven. ${failed.some((r) => r.without.length) ? 'A copy without an extension fails: something in the shared code needs that extension, or a test of the core sits where it does not belong. ' : ''}${COPY_HINT} Once it is corrected: prove ${ctx.slug}`);
  if (toBreak) {
    console.log(`MORE TO RUN: the whole product passes its tests, and ${toBreak} rule(s) are still to be broken on purpose. Each call stops after about ${Math.round(proveBudget() / 60)} minutes so that no command runs too long, and keeps what it has. Run again now: prove ${ctx.slug}`);
    process.exitCode = 1;
    return;
  }
  if (stopped) {
    const left = runs.filter((r) => !r).length;
    console.log(`MORE TO RUN: ${sets.length - left} of ${sets.length} setups are proven, ${left} are left. Each call stops after about ${Math.round(proveBudget() / 60)} minutes so that no command runs too long, and keeps what it has. Run again now: prove ${ctx.slug}`);
    process.exitCode = 1;
    return;
  }
  const b = runs[0].broken;
  if (b && !b.note) console.log(brokenLine(b.rules, b.left_to_review) + (b.as_found ? ` ${b.as_found} rule(s) of the product as it was found were not broken: their safety net is the ${roleTitle('code-reviewer')}'s to judge.` : ''));
  console.log(`Proven by the orchestrator's own run, ${sets.length} setup(s), each in a clean copy. Recorded in ${RUN_PROOF}. It holds for the files and the editions as they are now${atWork && st.status === 'in_progress' ? ': after any change, run it again once the build is submitted' : ''}.`);
}

// An edition says what a client gets, so it is the user's decision: each
// edition is recorded with their own words, for the file exactly as it
// stands. A file that was written or changed since is not theirs yet: it can
// be tried, it is never exported, and the status says so.
function editionAgreed(ctx, id) {
  const rec = ctx.state.editions && ctx.state.editions[id];
  return Boolean(rec && rec.digest && rec.digest === editionDigest(ctx.solutionDir, id));
}
function editionStanding(ctx, id) {
  const rec = ctx.state.editions && ctx.state.editions[id];
  if (!rec) return 'written, and the user has not agreed to it in their own words yet';
  if (rec.digest !== editionDigest(ctx.solutionDir, id)) return `changed since ${rec.by} agreed to it on ${String(rec.at).slice(0, 10)}`;
  return null;
}

// The design system: the published versions, and which one each solution is on.
function systemReport(rootDir) {
    const latest = latestVersion(rootDir);
    const index = readSystemIndex(rootDir);
    const versions = publishedVersions(rootDir).map((n) => {
      const e = index.versions.find((v) => v.version === n) || {};
      return { version: n, kind: e.kind || '', solution: e.solution || '', summary: e.summary || '', changes: e.changes || [] };
    });
    const pins = solutions(rootDir).map((slug) => {
      const dir = path.join(rootDir, slug);
      const state = tryState(dir);
      const kept = state && state.design_system_kept && state.design_system_kept.version === latest;
      const parts = Object.fromEntries(PART_NAMES.map((part) => {
        const lock = readPartLock(dir, part);
        if (!lock) return [part, { version: null, status: 'not set yet' }];
        if (lock.version > latest) return [part, { version: lock.version, status: `a draft, published when its ${part === 'rules' ? 'design direction' : 'visual design system stage'} is confirmed` }];
        const cmp = comparePart(part, partDir(dir, part), versionDir(rootDir, latest, part));
        return [part, { version: lock.version, status: cmp.kind === 'same' ? 'current' : cmp.kind === 'additive' ? `older; version ${latest} only adds to it` : kept ? 'older, kept by the user' : `older; version ${latest} changes it: the user decides to take it or keep theirs` }];
      }));
      return { slug, ...parts };
    });
    const result = { folder: `${path.basename(rootDir)}/${DESIGN_SYSTEM_DIRNAME}/${VERSIONS_DIRNAME}`, latest, versions, pins };
    const lines = [];
    lines.push(latest ? `Design system: latest published version is ${latest}, in ${result.folder}/v${latest}/ (rules/ and look/).` : 'Design system: nothing published yet. The first design direction builds version 1.');
    for (const v of versions) lines.push(`  version ${v.version}${v.kind ? ` (${v.kind})` : ''}${v.solution ? `, from ${v.solution}` : ''}${v.summary ? `: ${v.summary}` : ''}`);
    const show = (p) => (p.version === null ? p.status : `version ${p.version} (${p.status})`);
    for (const p of pins) lines.push(`  ${p.slug}: rules ${show(p.rules)}; look ${show(p.look)}`);
    lines.push(`Each solution works on its own copy: the rules in <slug>/${SYSTEM_PARTS.rules.dir}/ (design direction), the look in <slug>/${SYSTEM_PARTS.look.dir}/ (visual design system). The orchestrator writes the pins and publishes a changed copy when the user confirms its stage.`);
    return { result, lines };
}

// ---------- the page of the design system ----------
// The user can ask to see the design system at any time. A solution's page
// shows its own copy, a draft included; the shared page shows the latest
// published version. The link the page was published at is kept beside it.
const SYSTEM_PAGE = 'index.html';
const SYSTEM_LINK = 'link.json';
function systemOwner(slug, opt) {
  const all = context(opt, null);
  const slugs = solutions(all.rootDir);
  if (slug || slugs.length === 1) { const ctx = context(opt, slug || slugs[0]); return { ctx, dir: path.join(ctx.solutionDir, DESIGN_SYSTEM_DIRNAME) }; }
  if (!slugs.length) refuse('There is no solution in this workspace yet, so there is no design system to show.');
  if (!latestVersion(all.rootDir)) refuse(`No version of the design system is published yet, so the solutions share none. Name the one whose own draft to show: system show <slug>. Solutions: ${slugs.join(', ')}.`);
  return { ctx: all, dir: designSystemDir(all.rootDir) };
}
const systemLink = (dir) => { try { const { url } = readJson(path.join(dir, SYSTEM_LINK)); return typeof url === 'string' ? url : null; } catch { return null; } };
function partStanding(ctx, part, latest) {
  const what = part === 'rules' ? 'How it behaves and speaks' : 'The look';
  const id = SYSTEM_PARTS[part].stage;
  const st = ctx.state.stages[id];
  const phase = importing(ctx.state) ? '' : `phase ${stageIndex(id) + 1}`;
  if (importing(ctx.state) || (st && st.confirmed && st.confirmed.as_found && st.status === 'confirmed')) return `${what}: as found when the product was imported.`;
  if (!st || st.status === 'pending') return `${what}: not started (${phase}).`;
  if (st.status === 'confirmed') {
    const lock = readPartLock(ctx.solutionDir, part);
    const cmp = lock && latest && lock.version < latest ? comparePart(part, partDir(ctx.solutionDir, part), versionDir(ctx.rootDir, latest, part)).kind : 'same';
    const mine = st.confirmed && st.confirmed.takeover && !st.confirmed.takeover.endorsed;
    return `${what}: ${mine ? 'confirmed for you while you were away, yours to keep or reopen' : 'confirmed'} (${phase})${lock ? `, version ${lock.version}` : ''}.${cmp === 'same' ? '' : ` Version ${latest} is newer and ${cmp === 'additive' ? 'only adds to it' : 'changes it'}.`}`;
  }
  if (st.status === 'stale') return `${what}: made, and must be gone through again because something before it changed (${phase}).`;
  if (st.status === 'ready') return `${what}: checked, and waits for your confirmation (${phase}).`;
  return `${what}: ${st.status === 'submitted' ? 'being checked' : 'being worked on'}, nothing here is final yet (${phase}).`;
}
function showSystem(slug, opt) {
  const { ctx, dir } = systemOwner(slug, opt);
  const latest = latestVersion(ctx.rootDir);
  const versions = readSystemIndex(ctx.rootDir).versions;
  const phases = Object.fromEntries(PART_NAMES.map((part) => [part, `phase ${stageIndex(SYSTEM_PARTS[part].stage) + 1}, ${stageDef(SYSTEM_PARTS[part].stage).title}`]));
  const name = ctx.state ? ctx.state.name || ctx.slug : 'All solutions';
  const standing = ctx.state ? PART_NAMES.map((part) => partStanding(ctx, part, latest))
    : [`Version ${latest}, the latest published one. It is shared by every solution: ${solutions(ctx.rootDir).join(', ')}.`, 'A solution keeps the version it was designed against, and may have a draft of its own.'];
  const page = renderSystemPage({
    name, standing, versions, phases, solutionDir: ctx.solutionDir || null,
    rulesDir: ctx.state ? partDir(ctx.solutionDir, 'rules') : versionDir(ctx.rootDir, latest, 'rules'),
    lookDir: ctx.state ? partDir(ctx.solutionDir, 'look') : versionDir(ctx.rootDir, latest, 'look'),
    visualApplies: ctx.state ? interfaceAnswers(ctx.solutionDir).phases[VISUAL_STAGE] : undefined,
  });
  const file = path.join(dir, SYSTEM_PAGE);
  fs.mkdirSync(dir, { recursive: true });
  writeFileAtomic(file, page);
  const rel = path.relative(path.dirname(ctx.rootDir), file).split(path.sep).join('/');
  const link = systemLink(dir);
  if (opt.json) console.log(JSON.stringify({ page: rel, link, title: `${name}: design system`, standing }, null, 2));
  else {
    console.log(`Wrote ${rel}: the design system of ${ctx.state ? name : 'all solutions'}, one file that opens anywhere.`);
    standing.forEach((l) => console.log(`  ${l}`));
    console.log(link ? `It was published before at ${link}. Update the page behind that same link.` : `It has no link yet. If this session can publish a page, publish this file as it is, then keep its link: system link ${ctx.slug ? `${ctx.slug} ` : ''}<url>`);
  }
  checkpoint(ctx, 'design system page written');
}
function linkSystem(slug, url, opt) {
  if (!/^https:\/\/[^\s<>"']+$/.test(String(url || ''))) refuse('Usage: system link [slug] <url>, with the https address the page was published at.');
  const { ctx, dir } = systemOwner(slug, opt);
  if (!exists(path.join(dir, SYSTEM_PAGE))) refuse(`The page is not written yet. First: system show${ctx.slug ? ` ${ctx.slug}` : ''}`);
  writeJson(path.join(dir, SYSTEM_LINK), { url, at: now() });
  console.log(`Kept: the design system of ${ctx.state ? ctx.state.name || ctx.slug : 'all solutions'} is at ${url}`);
  checkpoint(ctx, 'design system link kept');
}

function editionRows(ctx) {
  let spec;
  try { spec = loadSpec(ctx.solutionDir); } catch { return []; }
  const build = ctx.state.stages.build;
  const built = Boolean(build && build.status === 'confirmed' && build.confirmed);
  const digest = built ? currentDigest(ctx.rootDir, ctx.solutionDir, 'build') : null;
  return listEditions(ctx.solutionDir).map((id) => { const r = readEdition(ctx.solutionDir, id, spec); return { id, name: r.edition ? r.edition.name : '', for: r.edition ? r.edition.for : [], extensions: r.edition ? r.edition.extensions : [], settings: r.edition ? Object.keys(r.edition.settings).length : 0, problems: r.problems, agreed: editionAgreed(ctx, id), standing: editionStanding(ctx, id), tested: built ? editionTested(ctx, id, digest) : null }; });
}

// What is wrong in the editions against the spec as it stands.
function editionProblems(ctx) {
  let spec;
  try { spec = loadSpec(ctx.solutionDir); } catch { return []; }
  return listEditions(ctx.solutionDir).flatMap((id) => readEdition(ctx.solutionDir, id, spec).problems);
}

// ---------- trying an edition, and exporting it ----------
// The user picks the edition to try: "Base" (the core alone) or one of
// theirs. The choice is kept in the solution (run.json) until they change
// it, so a new session finds it. For a trial they may also turn an extension
// on or off; that changes no edition. An export gives the source code of an
// edition exactly as it is recorded, never a trial change, into a repository or
// into a clean repository of its own.

const EXPORT_LIST_MAX = 400;
const RUN_FILE = 'run.json';
const RUN_DIRNAME = 'run';
const EXPORTS_FILE = 'exports.json';
const BASE_LINE = `${BASE_NAME}: the core alone, with the standard settings`;

// A setup, checked against the spec and the editions. With `exact`, the
// named edition exactly as it is recorded; otherwise what was chosen for trying.
function readSetup(ctx, exact = null) {
  const spec = loadSpec(ctx.solutionDir);
  const known = (Array.isArray(spec.extensions) ? spec.extensions : []).filter((x) => x && x.id);
  let saved = exact ? { edition: exact } : null;
  if (!exact) { try { saved = readJson(path.join(ctx.solutionDir, RUN_FILE)); } catch { /* nothing chosen yet */ } }
  const id = saved && typeof saved.edition === 'string' ? saved.edition : BASE;
  const problems = [];
  let edition = { id: BASE, name: BASE_NAME, for: [], extensions: [], settings: {} };
  if (id !== BASE) {
    const r = readEdition(ctx.solutionDir, id, spec);
    if (!r.edition) problems.push(`Edition "${id}" is not there (${r.problems[0]}). The editions: ${[BASE, ...listEditions(ctx.solutionDir)].join(', ')}.`);
    else { edition = r.edition; problems.push(...r.problems); }
  }
  const wanted = saved && Array.isArray(saved.extensions) ? saved.extensions : edition.extensions;
  const extensions = wanted.filter((x) => known.some((k) => k.id === x)).sort();
  for (const x of wanted) if (!known.some((k) => k.id === x)) problems.push(`Extension "${x}" is on, and the spec no longer has it. It is left out.`);
  problems.push(...setProblems(spec, extensions));
  const name = (x) => { const k = known.find((e) => e.id === x); return k ? `${k.name} (${x})` : x; };
  const added = extensions.filter((x) => !edition.extensions.includes(x));
  const removed = edition.extensions.filter((x) => !extensions.includes(x));
  const settings = settingsFor(spec, extensions, edition.settings);
  const label = `edition "${edition.name || id}"${added.length ? `, with ${added.map(name).join(', ')} turned on for this trial` : ''}${removed.length ? `, with ${removed.map(name).join(', ')} turned off for this trial` : ''}`;
  return {
    chosen: Boolean(saved), folder: !exact && saved && typeof saved.folder === 'string' ? saved.folder : null, edition: id, edition_name: edition.name || id, for: edition.for, extensions, off: known.map((k) => k.id).filter((x) => !extensions.includes(x)), added, removed,
    as_recorded: !added.length && !removed.length, whole: extensions.length === known.length && !Object.keys(edition.settings).length, settings, label, problems, set_at: saved && saved.set_at ? saved.set_at : null,
    choices: { editions: [{ id: BASE, name: BASE_NAME, for: [], extensions: [] }, ...editionRows(ctx).map((e) => ({ id: e.id, name: e.name, for: e.for, extensions: e.extensions, problems: e.problems }))], extensions: known.map((k) => ({ id: k.id, name: k.name, description: k.description || '', excludes: k.excludes || [] })) },
    digest: sha256(JSON.stringify([id, extensions, settings])),
  };
}

const saveRunFile = (ctx, value) => writeJson(path.join(ctx.solutionDir, RUN_FILE), value);

// A copy of a setup for trying, in a folder the user named or in the
// solution's own run folder, which git ignores. Only an empty folder, or one
// an earlier run made, is written to, and never over files edited there.
function makeRunCopy(ctx, setup, named, replace = false, unconfirmed = null) {
  const projectDir = path.dirname(ctx.rootDir);
  let dest = path.join(ctx.solutionDir, RUN_DIRNAME, 'product');
  if (named) {
    if (isInside(projectDir, named) || isInside(named, projectDir)) return { problem: `"${named}" is inside the product's own repository, or holds it. Name a folder outside it, or leave the folder out: the copy then goes to ${path.basename(ctx.rootDir)}/${ctx.slug}/${RUN_DIRNAME}/product/.` };
    if (!exists(named) && !exists(path.dirname(named))) return { unreachable: true, problem: `The folder ${named} cannot be reached from here: neither it nor the folder it would be in exists. Nothing was written. If it is on the user's computer and this session cannot reach that computer, say so, and give them the steps by hand: get the project there (git clone or pull), then in it: ${path.basename(process.argv[1] || 'workshop.mjs')} run ${ctx.slug} --copy --to <that folder>.` };
    dest = named;
  } else {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(path.join(path.dirname(dest), '.gitignore'), 'product/\n');
  }
  const present = exists(dest) ? allFiles(dest) : [];
  if (present.length) {
    if (EXPORT_MARKERS.some((m) => exists(path.join(dest, m)))) return { problem: `The folder ${dest} holds an export, which is a delivery. A copy for trying never goes there. Nothing was written: name another folder.` };
    let made = null;
    try { made = readJson(path.join(dest, RUN_MARKERS.find((m) => exists(path.join(dest, m))) || RUN_MARKER)); } catch { /* not ours */ }
    if (!made || made.product !== ctx.slug) return { problem: `The folder ${dest} holds ${present.length} file(s) that no earlier run of ${ctx.slug} put there. Nothing was written. Name an empty folder, or one an earlier run made.` };
    const was = made.files || {};
    const now_ = fileDigests(dest);
    for (const m of RUN_MARKERS) delete now_[m];
    const edited = [...Object.keys(now_).filter((rel) => !(rel in was)).map((rel) => `${rel} (added)`), ...Object.keys(now_).filter((rel) => rel in was && was[rel] !== now_[rel]).map((rel) => `${rel} (changed)`)];
    if (edited.length && !replace) return { edited, problem: `Files in ${dest} were changed by hand since the copy was made: ${short(edited, 20)}. Nothing was written yet. A copy for trying is replaced with the product as the workshop holds it, so these hand changes would be lost. Tell the user which files, and when they say it is fine to overwrite them: run ${ctx.slug} --copy --replace` };
  }
  const copy = copySetup(ctx, setup, dest, null);
  const files = fileDigests(dest);
  writeJson(path.join(dest, RUN_MARKER), { product: ctx.slug, edition: setup.edition, extensions: setup.extensions, made_at: now(), ...(unconfirmed ? { unconfirmed } : {}), note: `A copy made by Atelier for trying${unconfirmed ? `, of work the user has not confirmed yet (${unconfirmed})` : ''}. It is replaced after every change: do not edit it.`, files });
  return { dest, copy };
}

// After a confirmed change to the product, the folder the user tries it in
// is brought up to date, when it can be reached from here.
// `unconfirmed` says what the copy then holds, when it is work in progress.
function syncRunFolder(ctx, unconfirmed = null) {
  let setup;
  try { setup = readSetup(ctx); } catch { return null; }
  if (!setup.folder) return null;
  if (setup.problems.length) return `The folder for trying (${setup.folder}) was NOT brought up to date: the chosen setup needs correcting (${setup.problems[0]}).`;
  let made;
  try { made = makeRunCopy(ctx, setup, setup.folder, false, unconfirmed); } catch (e) { if (!(e instanceof Refusal)) throw e; return `The folder for trying (${setup.folder}) was NOT brought up to date: ${e.message.split('\n')[0]}`; }
  if (made.unreachable) return `The folder for trying (${setup.folder}) cannot be reached from here, so it was not brought up to date. It is at the next "run" from where it can be reached. Tell the user.`;
  if (made.problem) return `The folder for trying was NOT brought up to date. ${made.problem}`;
  return `The folder for trying (${setup.folder}) is up to date with this: ${setup.label}, ${made.copy.files} files${unconfirmed ? `. It holds the product as of ${unconfirmed}: tell the user that in the note` : ''}.`;
}

function setupLines(ctx, setup) {
  const spec = loadSpec(ctx.solutionDir);
  const names = new Map((spec.config || []).map((c) => [c.id, c]));
  const ext = (x) => { const k = setup.choices.extensions.find((e) => e.id === x); return k ? `${k.name} (${x})` : x; };
  const lines = [`${ctx.state.name || ctx.slug}, ${setup.label}${setup.for.length ? ` (for ${setup.for.join(', ')})` : ''}${setup.edition === BASE ? ': the core alone, with the standard settings' : ''}.`];
  lines.push(`  Extensions on: ${setup.extensions.length ? setup.extensions.map(ext).join(', ') : 'none'}`);
  lines.push(`  Extensions off: ${setup.off.length ? setup.off.map(ext).join(', ') : 'none'}`);
  if (!setup.as_recorded) lines.push(`  This is NOT edition "${setup.edition_name}" as it is recorded: ${[setup.added.length ? `${setup.added.map(ext).join(', ')} turned on` : '', setup.removed.length ? `${setup.removed.map(ext).join(', ')} turned off` : ''].filter(Boolean).join('; ')}, for this trial only. The edition itself is unchanged, and an export gives the edition as recorded.`);
  const own = Object.entries(setup.settings).filter(([id]) => names.get(id) && names.get(id).default !== setup.settings[id]);
  lines.push(`  Settings: ${Object.keys(setup.settings).length} in all, ${own.length ? `${own.length} differ from the standard: ${own.map(([id, v]) => `${names.get(id).name || id} = ${JSON.stringify(v)} (standard ${JSON.stringify(names.get(id).default)})`).join('; ')}` : 'all at their standard value'}`);
  for (const p of setup.problems) lines.push(`  ! ${p}`);
  return lines;
}

// The product copied as the setup says: without the folders of the
// extensions that are off, and with the setup's settings in place.
function copySetup(ctx, setup, dest, marker) {
  const { rootDir, solutionDir } = ctx;
  const projectDir = path.dirname(rootDir);
  const plan = loadBuildPlan(solutionDir) || {};
  const spec = loadSpec(solutionDir);
  const lacking = setup.off.filter((x) => { const f = extensionFolders(plan).get(x); return !f || !f.code || !f.tests; });
  if (lacking.length) refuse(`The build plan gives no folders to ${lacking.join(', ')}, so the product cannot be copied without ${lacking.length > 1 ? 'them' : 'it'} yet. That is settled in the architecture phase.`);
  const generated = typeof plan.settings_path === 'string' && plan.settings_path.trim() ? [{ rel: plan.settings_path.trim(), content: settingsContent(spec, setup.settings) }] : [];
  // The wording of a message that speaks only for an extension that is off stays behind.
  if (setup.off.length && typeof plan.messages_path === 'string' && plan.messages_path.trim()) {
    const owner = extensionOwners(spec);
    const catalog = loadMessages(solutionDir);
    const loaded = loadTexts(solutionDir);
    if (catalog.ok && loaded.ok) {
      const gone = new Set(catalog.messages.filter((m) => m.covers.length && m.covers.every((id) => setup.off.includes(owner.get(id)))).map((m) => m.id));
      generated.push({ rel: plan.messages_path.trim(), content: messagesContent(loaded.languages, Object.fromEntries(Object.keys(loaded.texts).sort().filter((id) => !gone.has(id)).map((id) => [id, loaded.texts[id]]))) });
    }
  }
  const copy = copyWithout({ projectDir, rootDir, plan, missing: setup.off, dest, generated, marker });
  if (copy.secrets.length) refuse(`No copy of ${ctx.slug} is made: ${copy.secrets.length > 1 ? 'these files look' : 'this file looks'} like a secret, and a copy would carry ${copy.secrets.length > 1 ? 'them' : 'it'} along.\n- ${secretLines(copy.secrets).join('\n- ')}\n${SECRET_HELP}`);
  return { plan, ...copy };
}

// What a copy holds, said so that nothing rides along unseen.
const COPY_HOLDS = 'A copy holds only what the build plan names: the files under its code and test folders, and the single files listed under "project_files".';
const COPY_HINT = `${COPY_HOLDS} If the product needs another file to be set up or tested (a package file at the top of the project, for example), the Solution Architect names it there: reopen the architecture.`;

function requireBuilt(ctx, verb) {
  if (importing(ctx.state)) refuse(`${ctx.slug} is being imported. It can ${verb} once the import is finished.`);
  const plan = loadBuildPlan(ctx.solutionDir);
  if (!plan || !Array.isArray(plan.code_paths) || !plan.code_paths.some((p) => listFiles(path.resolve(path.dirname(ctx.rootDir), String(p))).length)) refuse(`There is no code of ${ctx.slug} yet, so nothing can ${verb}. The build is phase 8.`);
}

// The last export of each edition: edition id -> its record.
function lastExports(ctx) {
  let all = [];
  try { all = readJson(path.join(ctx.solutionDir, EXPORTS_FILE)); } catch { /* none yet */ }
  const out = new Map();
  for (const r of Array.isArray(all) ? all : []) if (r && typeof r.edition === 'string') out.set(r.edition, r);
  return out;
}

// ---------- the brief for the auditors ----------
// At every hand-in the orchestrator writes down what it checked itself: that
// the phases before stand, what the gap checker and the trace say, where the
// design system stands, what a change reached. The auditors read it. They
// run nothing, so an auditor that only reads needs no shell.
const briefRel = (stageId, round, sprintId = null) => (sprintId ? `${sprintDir(sprintId)}/brief-r${round}.md` : `reports/${stageId}/brief-r${round}.md`);
// How the list of a phase is written, for a refusal.
function listHelp(stageId) {
  return `${phaseListFile(stageId)} is written before the work: { "phase": "${stageId}", "needs": [{ "need": "<what this product needs>", "answers": "<question id>", "in": ["<file or folder of this phase>"] }], "leaves_out": [{ "answers": "<question id>", "why": "<the reason>" }], "own_questions": [{ "id": "<short id>", "question": "<a question this product raises>?" }] }. The questions of this phase:\n${phaseQuestions(stageId).map((q) => `    ${q.id}: ${q.question}${q.fixed ? ' (always answered)' : ''}`).join('\n')}`;
}

function writeBrief(ctx, stageId, { digest, round, sprint = null }) {
  const { state } = ctx;
  const lines = [`# Brief for the auditors of ${phaseName(stageId)}${sprint ? `, sprint ${sprint.id}` : ''}, round ${round}`, '', `Written by the orchestrator at this hand-in (${now()}). Nobody edits it. It replaces the commands an auditor would run.`, ''];
  lines.push('## The hand-in', '', `Fingerprint of the files handed in: ${handInMark(digest)}`, 'A report is of this round, and says so in its first heading.', '');
  // What the orchestrator settled itself, so that no auditor spends a run on it.
  const own = [];
  if (sprint) {
    own.push(`The generated files are what the design system, the message wording and the settings produce: the orchestrator wrote them at this hand-in.`);
    if (conforms(ctx)) own.push(`The interface code was read against the design system: every look value is a token, each component is built once in ${planInterface(loadBuildPlan(ctx.solutionDir) || {}).components || 'the components folder'}, and nothing else draws one.`);
    own.push(`When the QA Engineer's check is recorded, the orchestrator runs the tests itself in a clean copy, reads the result of every test${conforms(ctx) ? ', opens every place built so far' : ''} and breaks each rule of the slice on purpose, as ${BREAKS_FILE} says: a test named with that rule must then fail. The result is ${sprintDir(sprint.id)}/run-r${round}.json. The Senior Software Engineer reads it.`);
  } else if (stageId === 'prototype' && conforms(ctx)) own.push(`The prototype was read against the design system and every place was opened in every state: the look values are tokens, each mark shows as the component the choosing rules give (${D.CHOICES_FILE}), each message shows the wording of the catalogue. The record is reports/prototype/checks-r${round}.json. Do not check these again; judge what code cannot.`);
  else if (stageId === 'build') own.push(`The generated files were written at this hand-in.${conforms(ctx) ? ' The interface code of the whole product was read against the design system.' : ''} The orchestrator runs the tests itself in clean copies and reads the result of every test: ${RUN_PROOF}. It breaks each rule on purpose, and a test named with that rule must then fail: ${BREAKS_PROOF}${conforms(ctx) ? ', and what every place shows: reports/build/read.json' : ''}.`);
  if (stageId === 'build') {
    const left = leftToReview(ctx).filter((x) => !sprint || sprint.covers.includes(x.id));
    if (left.length) own.push(`These rules cannot be broken safely by code, as the ${roleTitle('builder')} says. The ${roleTitle('code-reviewer')} judges each reason, reads the test, and says by its id whether the test would fail: ${left.map((x) => `${x.id} (${x.why})`).join('; ')}.`);
  }
  const stepRows = stepBoard(ctx, stageId).rows;
  if (stepRows.length) own.push(...stepRows.map((r) => `Step ${r.n}, ${r.title}: ${r.confirmed ? (r.confirmed.as_published ? `stands as published in version ${r.confirmed.as_published}` : `checked by the orchestrator and the Design QA Analyst (${r.check ? r.check.report : 'no report'}), confirmed by the ${LEAD_ROLE}: ${r.confirmed.why}`) : r.status}.`));
  const leftOut = (state.stages[stageId] && state.stages[stageId].gaps_left) || [];
  if (!sprint && leftOut.length) own.push(`Left out by the maker on purpose. Judge each reason; one that does not hold is a major finding: ${leftOut.map((g) => `${g.id} (${g.why})`).join('; ')}`);
  if (own.length) lines.push('## What the orchestrator checked itself', '', ...own.map((l) => `- ${l}`), '');
  const ids = idsOf(state);
  const before = ids.slice(0, ids.indexOf(stageId)).map((id, i) => ({ id, v: stageValidity(ctx.rootDir, ctx.solutionDir, state, i) }));
  const off = before.filter((x) => !x.v.valid);
  lines.push('## The phases before this one', '', off.length ? `NOT IN ORDER: ${off.map((x) => `${x.id} (${x.v.reason})`).join(', ')}. Stop and report this.` : before.length ? `Each is confirmed by the user and unchanged since: ${before.map((x) => x.id).join(', ')}.` : 'This is the first phase.', '');
  if (stageId === 'spec' || stageId === 'process-found') { let checked = ''; try { checked = formatCheck(checkSpec(loadSpec(ctx.solutionDir))); } catch (e) { checked = e.message; } lines.push('## The gap checker', '', '```', checked, '```', ''); }
  if (!sprint && hasList(ctx.solutionDir, stageId)) {
    const list = readPhaseList(ctx.solutionDir, stageId);
    const all = [...phaseQuestions(stageId), ...list.own_questions];
    lines.push('## What this product needs from this phase', '', `From ${list.rel}, written by the maker before the work. Every file it names exists and is not empty. Whether each need is the right one, whether its files truly answer its question, and whether a question was left out for a reason that holds, is yours to judge.`, '');
    for (const q of all) {
      const needs = list.needs.filter((n) => n.answers === q.id);
      const out = list.leaves_out.find((l) => l.answers === q.id);
      lines.push(`- **${q.id}**${list.own_questions.includes(q) ? ' (a question of this product\'s own)' : ''}: ${q.question}`, ...needs.map((n) => `  - ${n.need} In: ${n.in.join(', ')}`), ...(out ? [`  - LEFT OUT: ${out.why}`] : []));
    }
    lines.push('');
  }
  if (stageId === 'architecture' || stageId === 'build') {
    const risks = planRisks(loadBuildPlan(ctx.solutionDir) || {});
    if (risks.length) lines.push('## The risks the architecture named for this product', '', ...risks.map((r) => `- ${r.id}: ${r.harm} Prevented: ${r.prevented_by}`), '');
  }
  let trace = null;
  try { trace = traceReport(ctx); } catch { /* no spec to trace yet */ }
  if (trace) {
    lines.push('## The trace: where each id of the spec shows up', '');
    for (const [id, group] of Object.entries(trace.gaps)) lines.push(`${id === stageId ? '**' : ''}${id}: ${countGaps(group) ? 'gaps' : 'complete'}${id === stageId ? '** (this phase)' : ''}`, ...(countGaps(group) ? ['```', formatGaps(group), '```'] : []));
    if (Object.keys(trace.unknown_ids).length) lines.push('', 'Ids used in files but not defined in the spec:', ...Object.entries(trace.unknown_ids).map(([area, list]) => `- ${area}: ${list.join(', ')}`));
    if (Object.keys(trace.waived).length) lines.push('', `Not in code by decision of the build plan: ${Object.entries(trace.waived).map(([id, why]) => `${id} (${why})`).join('; ')}`);
    if (stageId === 'build') lines.push('', `What a test must prove, id by id: ${trace.must_prove.join(', ') || 'nothing'}`);
    lines.push('');
  }
  lines.push('## The design system', '', ...systemReport(ctx.rootDir).lines.map((l) => l.trimEnd()), '');
  if (state.change) {
    const c = state.change;
    lines.push(`## Change ${c.n}`, '', ...c.reasons.map((r) => `- Why: ${r.reason} (${r.by}, at ${r.stage})`), `- What changed so far, by id: ${c.ids.join(', ') || 'nothing yet'}`, `- What depends on that in the spec: ${(c.reach || []).join(', ') || 'nothing'}`, ...(c.wide.length ? [`- Not tied to ids, so every later phase runs: ${c.wide.join('; ')}`] : []), ...c.steps.filter((x) => x.decision !== 'ran').map((x) => `- ${x.stage}: ${x.decision === 'carried' ? 'kept its confirmation' : `runs again because ${x.why}`}`), '');
  }
  lines.push('## Where the solution stands', '', ...stageRows(ctx).map((r) => `- ${r.phase}. ${r.title} (${r.id}): ${r.id === stageId ? `in audit, round ${round}` : r.label}`), '');
  const open = openQuestions(state);
  if (open.length) lines.push('## Open domain questions', '', ...open.map((q) => `- ${q.id} from ${q.from} at ${q.stage}: ${q.text}`), '');
  const rel = briefRel(stageId, round, sprint && sprint.id);
  writeFileAtomic(path.join(ctx.solutionDir, rel), lines.join('\n'));
  return rel;
}


// ---------- takeover ----------
// While the user is away the Product Manager (the lead conversation) can
// stand in for them, so that the work does not stop. It starts on the user's
// own message and ends with their next one. While it runs the Product
// Manager decides what the user would decide and confirms phases for them.
// What never changes: every auditor still passes a phase before it is
// confirmed, and nobody overrules one. The user picks one of three. With
// Full Permissions everything is decided and done for them, and data and
// files that git holds no copy of may be changed or deleted; which ones
// were is shown to them when they are back (unsaved.mjs). With Restricted Permissions three
// things wait for them: an export, putting the product online, and any
// change to such data and files. Custom Instructions is Full with what they
// wrote, and their words win where they differ. Opening accounts or
// spending money is lifted by no choice, only by
// their own words naming it; erasing git history is lifted by nothing. The
// hooks refuse what waits (guard.mjs).
// Everything decided for the user is kept, with the reason, and shown to
// them first when they are back. A phase confirmed for them is theirs to
// keep or reopen, and nothing is exported until they have kept every one.

// How many of the user's latest messages may make up the start of a
// takeover: the request, their choice on the card, their own instructions.
const TAKEOVER_START_MESSAGES = 3;

function writeTakeover(rootDir, record) {
  writeJson(path.join(rootDir, TAKEOVER_FILE), record);
}

// The first message the user writes ends a takeover. Every command looks.
let takeoverNotice = '';
function settleTakeover(rootDir) {
  const s = takeoverStanding(rootDir);
  if (!s.record.active || s.ended_by === null) return;
  // Which files git holds no copy of were changed or deleted is settled here.
  let touched = null;
  try { touched = touchedSince(rootDir, s.record.active.n, { close: true }); } catch { /* shown as unknown */ }
  const done = { ...s.record.active, ended_at: now(), ended_by: s.ended_by, ...(touched ? { unsaved: { ...(s.record.active.unsaved || {}), touched } } : {}) };
  writeTakeover(rootDir, { n: s.record.n, active: null, log: [...s.record.log, done] });
  takeoverNotice = `TAKEOVER ${done.n} HAS ENDED: ${done.by} wrote again (message ${s.ended_by}). From now on nothing is decided or confirmed for them, and nothing is refused in their name any more. Before anything else, show them what was decided while they were away, riskiest first: run "takeover report" and give them the page it writes. Each phase confirmed for them is theirs to keep or reopen, in their own words.${touched && touched.length ? ` ${touched.length} file(s) that git holds no copy of were changed or deleted while they were away: the report lists them.` : ''}`;
}

function requireTakeover(ctx, verb) {
  const s = takeoverStanding(ctx.rootDir);
  if (s.active) return s.active;
  if (s.unverifiable) refuse(`A takeover is on record, but the record of the user's messages cannot be checked on this machine, so nothing shows that they are still away. Nothing is decided for them here: you cannot ${verb}. Tell them where things stand and end your turn.`);
  refuse(`No takeover is running, so you cannot ${verb}. Only the user's own words decide: present it to them and end your turn. A takeover starts only when they ask for one (/atelier:takeover), and ends with their next message.`);
}

// "--for-user --why ..." on a command that records a decision of the user:
// the Product Manager decides it for them. Only in a takeover, and only with
// the reason the user would agree, which they read when they are back.
function forUser(ctx, opt, verb) {
  if (!opt['for-user']) return null;
  if (opt.by !== undefined || opt.words !== undefined) refuse('Give a decision once: the user\'s own (--by and --words), or yours for them in a takeover (--for-user --why "...").');
  const tk = requireTakeover(ctx, verb);
  const why = typeof opt.why === 'string' ? opt.why.trim() : '';
  if (why.length < MIN_WHY_CHARS) refuse(`Deciding for the user needs the reason they would say yes: --why "<from their goal, their own words and what the auditors found>". Reread the goal in the spec, what they wrote (${path.basename(ctx.rootDir)}/${WORDS_DIRNAME}/, the notes, the words they confirmed) and the audit reports first, and write the reason in full sentences: they read it when they are back. If you cannot write one honestly, do not ${verb}.`);
  return { tk, why, by: `${LEAD_ROLE} for ${tk.by}` };
}

// One line of what happened in the takeover, kept for the user's return.
function takeoverEntry(rootDir, entry) {
  const s = takeoverStanding(rootDir);
  if (!s.active) return;
  s.active.entries = [...(Array.isArray(s.active.entries) ? s.active.entries : []), { at: now(), ...entry }];
  writeTakeover(rootDir, { n: s.record.n, active: s.active, log: s.record.log });
}


function touchesOf(opt) {
  const list = typeof opt.touches === 'string' ? opt.touches.split(',').map((x) => x.trim()).filter(Boolean) : [];
  const off = list.filter((x) => !TAKEOVER_TOUCHES.includes(x));
  if (off.length) refuse(`--touches names what an answer bears on, so that the user sees it first: ${TAKEOVER_TOUCHES.join(', ')} (several with commas). Not: ${off.join(', ')}.`);
  return list;
}

// A spec may hold answers the Product Manager gave for the user in a
// takeover, in place of their own words. Each names its takeover. It counts
// while that takeover runs, or when the user has since confirmed a spec that
// held it. Anything else was never decided by anyone.
function takeoverMarkProblems(ctx, spec) {
  const marks = takeoverMarks(spec);
  if (!marks.length) return [];
  const tk = takeoverStanding(ctx.rootDir).active;
  let kept = [];
  try { kept = takeoverMarks(readJson(path.join(lockDir(ctx.solutionDir, importing(ctx.state) ? 'process-found' : 'spec'), 'files', 'spec.json'))); } catch { /* no confirmed copy */ }
  const same = (a, b) => a.where === b.where && a.n === b.n && a.kind === b.kind && a.why === b.why && a.statement === b.statement;
  const out = [];
  for (const m of marks) {
    if (!takeoverMark(m)) { out.push(`ASK USER ${m.where}: its "takeover" mark is not complete. It reads { "n": <the takeover's number>, "kind": "${TAKEOVER_KINDS.join('" | "')}", "why": "<why this answer>" }, with "touches" (${TAKEOVER_TOUCHES.join(', ')}) when it bears on one of them.`); continue; }
    if ((tk && m.n === tk.n) || kept.some((k) => same(k, m))) continue;
    out.push(`ASK USER ${m.where}: it is marked as decided for the user in takeover ${m.n}, and no such takeover is running. Only the user's own words settle it now: put it to them and record their words (confirmed_words).`);
  }
  return out;
}

// What the form chosen for a design phase asks of it, for a refusal.
function formNote(ctx, stageId) {
  if (!DESIGN_PHASES[stageId]) return '';
  const all = interfaceAnswers(ctx.solutionDir);
  const a = all.phases[stageId];
  if (!all.declared) return ` No ${INTERFACE_FILE} says which form this phase takes for this product, so it is drawn as screens.`;
  return a.applies ? ` The design direction chose this form for the phase: ${a.form} (${INTERFACE_FILE}).` : ` The design direction says the question of this phase does not apply to this product (${INTERFACE_FILE}): the phase holds that one file, with the reason.`;
}

// Everything the user reads first when they are back, riskiest first.
// The files git holds no copy of that were changed or deleted in a takeover.
function unsavedFor(rootDir, tk) {
  const u = tk.unsaved || {};
  let touched = null;
  try { touched = touchedSince(rootDir, tk.n); } catch { /* unreadable */ }
  if (!touched && Array.isArray(u.touched)) touched = u.touched;
  return { count: u.count || 0, failed: u.failed || null, known: Boolean(touched), touched: touched || [], closed: Boolean(tk.ended_at) };
}

function awayData(rootDir, tk) {
  const entries = Array.isArray(tk.entries) ? tk.entries : [];
  const slugs = solutions(rootDir);
  const goals = [];
  const fromSpec = [];
  const phases = [];
  const failing = [];
  const open = [];
  for (const slug of slugs) {
    const dir = path.join(rootDir, slug);
    const state = tryState(dir);
    if (!state) continue;
    let spec = null;
    try { spec = readJson(path.join(dir, 'spec.json')); } catch { /* none */ }
    for (const m of spec ? takeoverMarks(spec) : []) {
      if (m.n !== tk.n) continue;
      if (m.where === 'goal') goals.push({ slug, name: state.name || slug, text: m.statement, why: m.why });
      else fromSpec.push({ slug, kind: m.kind, text: `${m.where}: ${m.statement}`, why: m.why, touches: Array.isArray(m.touches) ? m.touches : [], stage: 'spec' });
    }
    for (const stage of pipelineOf(state)) {
      const st = state.stages[stage.id];
      const c = st.confirmed && st.confirmed.takeover;
      if (c && c.n === tk.n) phases.push({ slug, name: state.name || slug, stage: stage.id, title: phaseName(stage.id), why: c.why, at: st.confirmed.at, endorsed: c.endorsed || null, valid: st.status === 'confirmed' });
      else if (!st.confirmed && st.last_failure && st.round > MAX_ROUNDS_BEFORE_ESCALATION) failing.push({ slug, name: state.name || slug, title: phaseName(stage.id), round: st.round, summary: st.last_failure.summary, reports: st.last_failure.reports || [] });
    }
    for (const q of openQuestions(state)) open.push({ slug, id: q.id, text: q.text, stage: q.stage });
  }
  const decided = [...fromSpec, ...entries.filter((e) => e.kind === 'choice' || e.kind === 'assumption')];
  const sensitive = decided.filter((e) => e.kind === 'assumption' && (e.touches || []).length);
  return {
    takeover: tk,
    unsaved: unsavedFor(rootDir, tk),
    goals,
    sensitive,
    assumptions: decided.filter((e) => e.kind === 'assumption' && !(e.touches || []).length),
    choices: decided.filter((e) => e.kind === 'choice'),
    phases,
    notes: entries.filter((e) => e.kind === 'note'),
    waiting: entries.filter((e) => e.kind === 'waiting'),
    done: entries.filter((e) => e.kind === 'done'),
    failing,
    open,
  };
}

// What became of the files git holds no copy of, in plain lines.
function unsavedLines(u) {
  if (!u.known) return `Files git holds no copy of: ${u.failed ? `they could not be listed when the takeover started (${u.failed})` : 'the list made when the takeover started is not on this machine'}, so nothing shows which were changed or deleted.`;
  if (!u.touched.length) return `Files git holds no copy of: none of the ${u.count} that existed when the takeover started was changed or deleted${u.closed ? '' : ' so far'}.`;
  return [`Files git holds no copy of that were changed or deleted${u.closed ? '' : ' so far'} (nothing can put them back):`, ...u.touched.map((k) => `  - ${k.path} (${k.what})`)].join('\n');
}

// The limits of a running takeover, said with every instruction.
function takeoverNote(ctx, tk) {
  const allowed = Object.keys(TAKEOVER_WAITS).filter((k) => allowedIn(ctx.rootDir, tk, k));
  const waits = Object.keys(TAKEOVER_WAITS).filter((k) => !allowed.includes(k));
  const u = tk.unsaved || {};
  const free = Boolean(allowedIn(ctx.rootDir, tk, 'data'));
  const copies = ` Files git tracks need no care: git keeps every version, so source files, specs and designs are changed or deleted wherever the work needs it. ${free ? `Data and files that git holds no copy of may be changed or deleted where the work needs it. Nothing can put them back, so say each such change with its reason (takeover decide); ${u.failed ? 'which files those are could not be listed here.' : `the ${u.count || 0} such files found when this takeover started are listed, and ${tk.by} is shown which of them were touched.`}` : `Data and files from before this takeover that git holds no copy of (${u.failed ? 'they could not be listed here' : `${u.count || 0} files here`}, and any data kept on a server) are left exactly as they are: work on new files or on copies you make. The workshop refuses a change to them by a file tool and by the shell commands it knows; it cannot see every command, so you run none that would change them.`} ${DATA_MEANS}`;
  return `\nTAKEOVER ${tk.n} IS RUNNING (${choiceName(tk.choice)}): you stand in for ${tk.by} until they write again. Do not stop to ask them anything: decide what they would decide, from their goal and their own words, and record every decision with its reason (takeover decide, answer --decided, confirm --for-user). What they never said: a preference you decide and mark as a choice; a fact you assume with the most cautious answer, mark as an assumption, and have built as a setting where it can be. The auditors are never skipped and never overruled.${waits.length ? ` These wait for them and are only noted (takeover waiting). The workshop refuses the commands it knows for them; it cannot see every other way to do them, so you take none: ${waits.map((k) => TAKEOVER_WAITS[k]).join('; ')}.` : ''}${allowed.length ? ` Allowed for this takeover only, by their choice or by name: ${allowed.map((k) => TAKEOVER_WAITS[k]).join('; ')}.` : ''}${(tk.leave || []).length ? ` They told you to leave these subjects to them, so a question about one stays open and the work carries on around it: ${tk.leave.join('; ')}.` : ''}${(tk.note_on || []).length ? ` They asked for a note of every change in: ${tk.note_on.join('; ')} (takeover note).` : ''}${tk.instructions ? ` Their instructions for this takeover, as you understood them: ${tk.instructions}` : ''}${copies}`;
}

// ---------- commands ----------

const commands = {
  init({ pos, opt }) {
    const slug = pos[0];
    if (!slug || !/^[a-z0-9][a-z0-9-]*$/.test(slug)) refuse('Usage: init <slug> --name "Solution name". The slug uses lowercase letters, digits and hyphens.');
    const made = createSolution(opt, slug, null);
    checkpoint(made.ctx, 'solution created');
    console.log(`Created ${path.relative(process.cwd(), made.ctx.solutionDir) || made.ctx.solutionDir}`);
    made.lines.forEach((l) => console.log(l));
    const eyes = browserNote();
    if (eyes) console.log(`${eyes} Tell the user now.`);
    console.log(`Next: begin ${slug} spec`);
  },

  next({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    if (!ctx.state) refuse('Usage: next <slug>');
    const result = nextAction(ctx);
    if (opt.json) console.log(JSON.stringify(result, null, 2));
    else printNext(result);
  },

  begin({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    const stage = requireStage(ctx, pos[1]);
    requireCurrent(ctx, stage.id, 'begin');
    // From here on the orchestrator opens the screens itself: better to stop
    // before the work than at its hand-in.
    if (['prototype', 'build'].includes(stage.id) && conforms(ctx) && interfaceAnswers(ctx.solutionDir).read_as === 'browser' && browserProblem()) refuse(`${phaseName(stage.id)} cannot begin on this machine: ${browserProblem()} The orchestrator opens every screen itself in this phase, at the sizes of the users' devices, and nobody's word stands in for that. Nothing was started or lost. Tell the user.`);
    const st = ctx.state.stages[stage.id];
    if (st.status === 'pending' || st.status === 'stale' || st.status === 'confirmed') st.round += 1;
    else if (st.status === 'submitted' || st.status === 'ready') st.round += 1;
    const seeded = partOfStage(stage.id) ? [seedPart(ctx, partOfStage(stage.id)), importing(ctx.state) ? '' : migrateDesign(ctx, partOfStage(stage.id))].filter(Boolean).join('\n') : '';
    const was = st.status;
    // A new run of the build, after something before it changed, runs every
    // sprint again. A build that is only reworked keeps the sprints it passed.
    if (stage.id === 'build' && ['pending', 'stale', 'confirmed'].includes(was)) st.sprints = keptSprints(ctx, st);
    st.status = 'in_progress';
    st.audits = [];
    st.carry = null;
    st.ready_turn = null;
    st.confirmed = null;
    log(ctx.state, 'began', stage.id, `round ${st.round}${was === 'stale' ? ', rerun after an upstream change' : ''}${typeof opt.reason === 'string' ? ': ' + opt.reason : ''}`);
    saveState(ctx.solutionDir, ctx.state);
    checkpoint(ctx, `${phaseWord(stage.id)} ${stageIndex(stage.id) + 1} ${stage.id} started, round ${st.round}`);
    if (importing(ctx.state)) requireUntouched(ctx, stage.id);
    console.log(`${phaseName(stage.id)} (stage "${stage.id}") is in progress, round ${st.round}. Maker${makersOf(stage).length > 1 ? 's' : ''}: ${whoAll(makersOf(stage))}.${stage.id === 'build' ? '' : ` When the work is done: submit ${ctx.slug} ${stage.id}`}`);
    if (stage.id === 'build') {
      const board = sprintBoard(ctx);
      const stand = board.rows.filter((r) => r.status === 'passed').length;
      if (stand && board.current) console.log(`${stand} of ${board.total} sprint(s) stand from the build before: their slices cover nothing that changed. The whole product is still audited once at the end, and every rule is proven again by the QA Engineer's run.`);
      console.log(board.current
        ? `It runs in ${board.total} sprint(s), one per slice of the build plan, in the plan's order. Each sprint: the ${roleTitle('builder')} builds one slice, the ${SPRINT_CHECKERS.map(roleTitle).join(' and the ')} check it, a fail is fixed before the next slice, and the user gets a short note. Run: next ${ctx.slug}`
        : board.total ? `Every sprint of this build stands from before. The ${roleTitle('builder')} makes the change, then: submit ${ctx.slug} build` : `No slice of the build plan needs building. The ${roleTitle('builder')} makes the change, then: submit ${ctx.slug} build`);
    }
    if (seeded) console.log(seeded);
    const steps = stepsApplying(ctx, stage.id);
    if (steps.length) console.log(`The design system is built here in ${steps.length} step(s): ${steps.map((x) => `${x.n} ${x.title}`).join(', ')}. Each is handed in, checked by the orchestrator and by the ${roleTitle('design-auditor')}, and confirmed by you, the ${LEAD_ROLE}, before the next opens. Run: next ${ctx.slug}`);
    if (stage.id === 'build' && ctx.state.releases) console.log(releaseNote(ctx));
    if (st.round > MAX_ROUNDS_BEFORE_ESCALATION) console.log(`Note: this is round ${st.round}. Tell the user plainly why this stage keeps coming back before going on.`);
  },

  submit({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    const stage = requireStage(ctx, pos[1]);
    requireCurrent(ctx, stage.id, 'be submitted');
    const st = ctx.state.stages[stage.id];
    if (st.status !== 'in_progress') refuse(`Stage "${stage.id}" is ${st.status}. Run "begin ${ctx.slug} ${stage.id}" before submitting work.`);
    // What code derives is written by code, at every hand-in.
    const wroteNow = stage.id === 'prototype' ? writeGenerated(ctx, 'prototype') : [];
    // The tasks are data, and the document people read is written from them.
    if (stage.id === 'tasks' && guidebookOn(ctx)) {
      guideGate(ctx, 'tasks');
      writeFileAtomic(path.join(ctx.solutionDir, G.TASKS_DOC), G.renderTasksDoc(loadSpec(ctx.solutionDir), G.readTasks(ctx.solutionDir).tasks));
    }
    const missing = requiredFiles(ctx.solutionDir, stage).filter((rel) => !exists(path.join(ctx.solutionDir, rel)));
    // A phase that builds the design system is handed in when its steps
    // stand: what the orchestrator writes at the last step is not asked for before.
    if (D.stepsOf(stage.id).length && !importing(ctx.state)) {
      const open = stepsProblems(ctx, stage.id);
      if (open.length) refuse(`${phaseName(stage.id)} is not ready:\n- ${open.join('\n- ')}`);
    }
    if (missing.length) refuse(`Stage "${stage.id}" is not complete. Missing: ${missing.join(', ')}.${formNote(ctx, stage.id)}`);
    if (DESIGN_PHASES[stage.id] && !interfaceAnswers(ctx.solutionDir).phases[stage.id].applies) {
      const rel = notApplicableFile(stage.id);
      if (fs.readFileSync(path.join(ctx.solutionDir, rel), 'utf8').trim().length < MIN_WHY_CHARS) refuse(`${rel} is only a stub. It says, for the user who confirms this phase, why its question does not apply to this product ("${DESIGN_PHASES[stage.id].question}") and what the next phases work from instead.`);
    }
    // The phase's own list: what this product needs from the phase, held as
    // strictly as any file the orchestrator names itself.
    if (hasList(ctx.solutionDir, stage.id)) {
      const list = readPhaseList(ctx.solutionDir, stage.id);
      if (list.problems.length) refuse(`The list of what ${ctx.slug} needs from "${stage.id}" does not hold:\n- ${list.problems.join('\n- ')}\n${listHelp(stage.id)}`);
    }
    // Every maker's report says what else this product needs.
    const makerReports = makersOf(stage).map((maker) => `reports/${stage.id}/${maker}-r${st.round}.md`).filter((rel) => exists(path.join(ctx.solutionDir, rel)));
    if (!makerReports.length && STAGE_IDS.includes(stage.id) && stage.id !== 'build') refuse(`Stage "${stage.id}" cannot be handed in without its maker's report, reports/${stage.id}/${makersOf(stage)[0]}-r${st.round}.md: what was made, the decisions with their reasons, and the section "## ${WHAT_ELSE}".`);
    for (const rel of makerReports) {
      const lacking = whatElseProblem(fs.readFileSync(path.join(ctx.solutionDir, rel), 'utf8'));
      if (lacking) refuse(`Report ${rel} is not complete: ${lacking}`);
    }
    const notes = [];
    let proveAfter = false;
    const misquoted = notesProblems(ctx);
    if (misquoted.length) refuse(`The notes of ${ctx.slug} give words as the user's that the user did not write, so nothing can be built on them:\n- ${misquoted.slice(0, 20).join('\n- ')}${misquoted.length > 20 ? `\n- and ${misquoted.length - 20} more` : ''}\n${notesHelp(ctx.rootDir)}`);
    if (importing(ctx.state)) importGates(ctx, stage, notes);
    if (stage.id === 'spec' || stage.id === 'process-found') {
      const result = checkSpec(loadSpec(ctx.solutionDir));
      ranCheck(ctx, stage.id, 'gaps in the spec', result.errors.length + result.blockers.length);
      if (!result.ok) refuse(`The spec has gaps, so it cannot go to audit. Close model gaps from the user's notes, and put every ASK USER point to the user.\n${formatCheck(result)}`);
      // A confirmation recorded in the user's words must be words they wrote.
      const spec = loadSpec(ctx.solutionDir);
      const notTheirs = [];
      const recorded = (where, words) => { if (String(words || '').trim() && !wordsAreTheirs(ctx, words)) notTheirs.push(`ASK USER ${where}: the words recorded as the user's confirmation ("${String(words).trim().slice(0, 120)}") are not in anything they wrote. Record their reply word for word, or ask them.`); };
      recorded('goal', (spec.goal || {}).confirmed_words);
      for (const a of Array.isArray(spec.assumptions) ? spec.assumptions : []) if (a && a.confirmed) recorded(a.id, a.confirmed_words);
      // What was read from the code of an imported product stands as found
      // until a change touches it. Then it is the user's to confirm.
      if (ctx.state.imported && st.previous) {
        const diff = stageChange(ctx, 'spec');
        const items = new Map();
        const walk = (node) => { if (Array.isArray(node)) node.forEach(walk); else if (node && typeof node === 'object') { if (typeof node.id === 'string') items.set(node.id, node); Object.values(node).forEach(walk); } };
        walk(spec);
        for (const id of diff ? diff.ids : []) {
          const item = items.get(id);
          if (!item || item.origin !== 'code') continue;
          if (!String(item.confirmed_words || '').trim()) notTheirs.push(`ASK USER ${id}: this change touches it, and it was only read from the code so far. Put it to the user as it now reads and record their words (confirmed_words), or mark it "origin": "user" with the note that holds what they said.`);
          else recorded(id, item.confirmed_words);
        }
      }
      if (notTheirs.length) refuse(`The spec cannot go to audit:\n${notTheirs.join('\n')}`);
      fs.writeFileSync(path.join(ctx.solutionDir, 'spec.md'), renderSpec(spec, 'Draft. In audit, not yet confirmed.'));
      if (result.warnings.length) notes.push(`${result.warnings.length} warning(s) for the auditor to judge. Run: check ${ctx.slug}`);
      const forged = takeoverMarkProblems(ctx, spec);
      if (forged.length) refuse(`The spec cannot go to audit:\n${forged.join('\n')}`);
      // Every statement says whose it is, and every part of the process has its example.
      if (stage.id === 'spec') guideGate(ctx, 'spec');
    }
    st.system = null;
    const part = partOfStage(stage.id);
    if (part) {
      const result = part === 'rules' ? validateDirection(ctx) : validateVisual(ctx);
      // The orchestrator writes the pin: the version and digest of the part
      // of the design system this solution is designed against.
      if (result) {
        writeJson(path.join(ctx.solutionDir, SYSTEM_PARTS[part].lock), result.pin);
        st.system = { part, publish: result.publish, base: result.latest, version: result.pin.version };
      }
      if (result) notes.push(result.publish ? `The ${part} of the design system of ${ctx.slug} ${part === 'rules' ? 'differ' : 'differs'} from what is published. The design system becomes version ${result.pin.version} for every solution when the user confirms this stage.` : `${ctx.slug} is pinned to published design system version ${result.pin.version} for its ${part}.`);
    }
    if (stage.id === 'wireframes') {
      const loaded = loadTexts(ctx.solutionDir);
      if (!loaded.ok) refuse(`The wireframes are not ready. Every message of the catalog needs its wording in ${MESSAGE_TEXTS}, in every interface language:\n- ${loaded.problems.join('\n- ')}`);
      // Each thing a person meets is marked with what it means. Which
      // component shows it is computed later, never chosen here.
      if (D.has(ctx.solutionDir, D.MEANINGS_FILE) && interfaceAnswers(ctx.solutionDir).phases.wireframes.applies) {
        const off = D.has(ctx.solutionDir, D.MARKS_FILE) ? solutionModel(ctx).marks.problems : D.readMarks(ctx.solutionDir).problems;
        if (off.length) refuse(`The wireframes are not ready: the marks do not hold.\n${listed([...new Set(off)])}`);
      }
      notes.push(...guideGate(ctx, 'wireframes').notes);
    }
    if (stage.id === 'prototype') {
      if (exists(path.join(ctx.solutionDir, PROTOTYPE_OVERLAY)) && !D.isFlatTokens(mergedTokens(ctx.solutionDir))) refuse(`${PROTOTYPE_OVERLAY} adds tokens for the prototype alone. Every look value comes from the design system: a value that is lacking is added there by the ${who('design-lead')} (reopen ${ctx.slug} ${VISUAL_STAGE} --reason "..."), and this file is taken away.`);
      for (const label of wroteNow) notes.push(`Wrote ${label} from the design system.`);
      // Code checks the prototype against the design system itself.
      const checked = handInChecks(ctx, 'prototype', st.round);
      if (checked.applies) ranCheck(ctx, 'prototype', 'screens opened and read at the users\' sizes', checked.problems.length);
      if (checked.problems.length) refuse(`The prototype does not follow the design system. The orchestrator read its files and opened every place in every state:\n${listed(checked.problems)}\nThe ${who(stage.maker)} corrects the prototype. A value, a component or a variant that is lacking is added to the design system by the ${who('design-lead')}, never worked around. The full list: ${checked.rel}`);
      if (checked.applies) notes.push(`The orchestrator checked the prototype against the design system: its source, the component each mark shows as, and what each of the ${checked.record.running ? checked.record.running.of : 0} place-and-state pairs really shows. All hold (${checked.rel}).`);
      notes.push(...guideGate(ctx, 'prototype').notes);
    }
    if (stage.id === 'architecture') validateBuildPlan(ctx);
    if (stage.id === 'build') {
      const board = sprintBoard(ctx);
      if (board.current) refuse(`The build is handed to its auditors after the last sprint, and ${sprintLabel(board, board.current)} has not passed (${board.passed} of ${board.total} done). Run: next ${ctx.slug}`);
      const plan = loadBuildPlan(ctx.solutionDir) || {};
      const projectDir = path.dirname(ctx.rootDir);
      for (const key of ['code_paths', 'test_paths']) for (const p of plan[key] || []) if (!listFiles(path.resolve(projectDir, p)).length) refuse(`"${p}" from the build plan holds no files yet.`);
      const lacking = (Array.isArray(plan.project_files) ? plan.project_files : []).filter((p) => !exists(path.resolve(projectDir, p)));
      if (lacking.length) refuse(`The build plan lists these under "project_files", and they are not there: ${lacking.join(', ')}. The product cannot be set up, tested or deployed without them.`);
      const secrets = buildSecrets(ctx);
      if (secrets.length) refuse(`The build cannot be handed in: ${secrets.length > 1 ? 'these files look' : 'this file looks'} like a secret.\n- ${secretLines(secrets).join('\n- ')}\n${SECRET_HELP}`);
      if (planStandards(ctx, plan).guide) {
        const guide = path.resolve(projectDir, String(plan.deploy_guide || ''));
        if (!plan.deploy_guide || !exists(guide) || fs.statSync(guide).isDirectory() || fs.readFileSync(guide, 'utf8').trim().length < MIN_DEPLOY_GUIDE_CHARS) refuse(`The build is not ready to release: the release guide "${plan.deploy_guide || ''}" is missing or only a stub. A build is finished when someone who was not there can get it to the people who use it from the guide, by the answers the build plan gives under "release".`);
      }
      requireStandards(ctx);
      for (const label of writeGenerated(ctx, 'build')) notes.push(`Wrote ${label} again: it was not what the design system, the message wording and the settings produce. Nobody edits those files by hand.`);
      const source = conformSource(ctx, 'build');
      if (source.applies) ranCheck(ctx, 'build', 'interface code against the design system', source.problems.length);
      if (source.problems.length) refuse(`The interface code does not follow the design system:\n${listed(source.problems)}\nA value, a component or a variant that is lacking is added to the design system by the ${who('design-lead')}, never worked around.`);
      const apart = extensionsProblems(ctx, { complete: true });
      if (apart.length) refuse(`The build is not ready: an extension does not stand apart from the shared code.\n- ${apart.join('\n- ')}`);
      proveAfter = true;
    }
    if (stage.id === 'rollout') {
      const lacking = traceReport(ctx).gaps.rollout.actors_without_guide;
      if (lacking.length) refuse(`Everyone who uses the product can find out how to do their tasks and what to do when it refuses them. Nothing that ${phaseListFile('rollout')} names for the question "help" names: ${lacking.join(', ')}. Each person who uses the product has their help there, in a file that names their actor id: a guide of their own, or, where a separate guide would never reach them, a note that says where the help is inside the product and why.`);
    }
    // An id of the spec this phase should name and does not is a gap. It
    // blocks the hand-in, unless the maker lists it with its reason.
    const trace = traceReport(ctx);
    const group = stage.id === 'build' ? null : trace.gaps[stage.id];
    st.gaps_left = [];
    if (group) ranCheck(ctx, stage.id, 'ids of the spec left out', countGaps(group));
    if (group && countGaps(group)) {
      const left = gapsLeft(ctx, stage.id, group);
      const open = Object.fromEntries(Object.entries(group).map(([name, list]) => [name, list.filter((id) => left.unlisted.includes(id))]));
      if (left.unlisted.length) refuse(`"${stage.id}" leaves these ids of the spec out, and nothing says why:\n${formatGaps(open)}\nEach one is put where it belongs in this phase's files. One that is left out on purpose is listed, with the reason the user will read when they confirm, in ${phaseListFile(stage.id)}: "gaps": [{ "id": "<the id>", "why": "<the reason>" }].`);
      st.gaps_left = left.listed;
      notes.push(`Left out by the maker, each with its reason, for the auditors to judge and the user to see: ${left.listed.map((g) => `${g.id} (${g.why})`).join('; ')}`);
    }
    st.digest = currentDigest(ctx.rootDir, ctx.solutionDir, stage.id);
    if (!st.digest) refuse(`Stage "${stage.id}" has no files to submit.`);
    st.base = chainOf(ctx.state, stageIndex(stage.id) - 1);
    st.status = 'submitted';
    st.submitted_at = now();
    // After a failed round, the auditors who passed do not audit again, except
    // those whose check must be repeated on every change (ALWAYS_REAUDIT).
    const carried = st.carry && st.carry.round === st.round - 1 ? st.carry.audits : [];
    st.audits = carried.map((a) => ({ ...a, digest: st.digest, round: st.round, carried_from: a.carried_from || a.round }));
    st.carry = null;
    st.ready_turn = null;
    for (const maker of makersOf(stage)) ranAgent(ctx, stage.id, maker, 'maker', { round: st.round });
    log(ctx.state, 'submitted', stage.id, `round ${st.round}`);
    for (const maker of makersOf(stage)) {
      const makerReport = `reports/${stage.id}/${maker}-r${st.round}.md`;
      if (!exists(path.join(ctx.solutionDir, makerReport))) continue;
      const asked = registerQuestions(ctx, stage.id, maker, makerReport, fs.readFileSync(path.join(ctx.solutionDir, makerReport), 'utf8'));
      if (asked) notes.push(`The ${roleTitle(maker)} raised domain questions in ${makerReport}, kept as ${asked}. They go to the user, and no stage can be confirmed while one is open.`);
    }
    if (!stage.auditors.length) {
      // A step no agent audits: the orchestrator's own checks above were its audit.
      st.status = 'ready';
      st.ready_turn = readTurn(ctx.rootDir);
      st.ready_at = now();
      if (st.ready_turn !== null) ctx.state.hooks_seen = true;
      saveState(ctx.solutionDir, ctx.state);
      const page = writeReview(ctx, stage.id);
      checkpoint(ctx, `${phaseWord(stage.id)} ${stageIndex(stage.id) + 1} ${stage.id} checked by the workshop, waits for the ${USER_ROLE}`);
      console.log(`Stage "${stage.id}" is handed in and passed the orchestrator's own checks. It now waits for the user. Present it to them with its review page${page.rel ? ` (${page.rel})` : ''}, end your turn, and record their answer with: confirm ${ctx.slug} ${stage.id} --by <name> --words "<their reply>"${questionsNote(ctx)}${guideHint(ctx)}`);
      for (const n of notes) console.log(n);
      if (page.error) console.log(page.error);
      return;
    }
    saveState(ctx.solutionDir, ctx.state);
    const brief = writeBrief(ctx, stage.id, { digest: st.digest, round: st.round });
    checkpoint(ctx, `${phaseWord(stage.id)} ${stageIndex(stage.id) + 1} ${stage.id} handed to its auditors, round ${st.round}`);
    const due = stage.auditors.filter((name) => !st.audits.some((a) => a.agent === name));
    console.log(`Stage "${stage.id}" submitted (round ${st.round}, hand-in ${handInMark(st.digest)}). Required audits, each by a fresh agent: ${whoAll(due)}.`);
    console.log(`Give every auditor the brief the orchestrator wrote for this round, ${brief}: what it checked itself (the order of the phases, the gaps, the trace, the design system, what a change reached). Auditors that only read have no shell and work from it.`);
    if (st.audits.length) console.log(`Passed last round and carried, not audited again: ${st.audits.map((a) => a.agent).join(', ')}.`);
    for (const n of notes) console.log(n);
    // The orchestrator runs the tests itself, at once: nobody has to remember to.
    if (proveAfter) {
      console.log(`Now the orchestrator runs the tests itself, in a clean copy that holds only what the build plan names. The ${roleTitle('tester')}'s pass is recorded only with that run.`);
      try { prove(ctx); } catch (e) { if (!(e instanceof Refusal)) throw e; console.log(`NOT PROVEN: ${e.message}`); }
    }
  },

  audit({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    const stage = requireStage(ctx, pos[1]);
    requireCurrent(ctx, stage.id, 'be audited');
    const st = ctx.state.stages[stage.id];
    if (st.status !== 'submitted' && st.status !== 'ready') refuse(`Stage "${stage.id}" is ${st.status}, so there is nothing to audit. Work is submitted first.`);
    const agent = String(opt.agent || '').replace(/^atelier:/, '');
    if (!stage.auditors.includes(agent)) refuse(`"${agent}" does not audit stage "${stage.id}". Its auditors: ${whoAll(stage.auditors)}.`);
    if (typeof opt.report !== 'string') refuse('An audit needs --report <file>: the auditor\'s written report.');
    const reportPath = path.resolve(ctx.solutionDir, opt.report);
    if (!isInside(path.join(ctx.solutionDir, 'reports'), reportPath) || !exists(reportPath) || fs.statSync(reportPath).size < MIN_REPORT_BYTES) refuse(`Report ${opt.report} must be a real report saved under reports/ in the solution folder.`);
    // The verdict and the counts are read from the report itself. What the
    // command says about them is only checked against it.
    const read = readAuditReport(fs.readFileSync(reportPath, 'utf8'));
    if (read.problems.length) refuse(`Report ${opt.report} cannot be read as an audit: ${read.problems.join('; ')}. The auditor (${agent}) corrects its report. Nobody else edits it.`);
    const lackingElse = whatElseProblem(fs.readFileSync(reportPath, 'utf8'));
    if (lackingElse) refuse(`Report ${opt.report} is not complete: ${lackingElse} The auditor (${agent}) completes its report. Nobody else edits it.`);
    if (read.agent !== agent) refuse(`Report ${opt.report} says it was written by "${read.agent}", not by "${agent}". Each auditor's audit is recorded from its own report.`);
    if (read.round !== st.round) refuse(`Report ${opt.report} says it is of round ${read.round ?? '(none)'}, and "${stage.id}" is in round ${st.round}. Each round is audited afresh and gets its own report: its first heading ends with "round ${st.round}".`);
    const verdict = read.verdict;
    const counts = read.counts;
    for (const key of ['blocking', 'major', 'minor']) {
      if (read.listed[key] !== counts[key]) refuse(`Report ${opt.report} states ${counts[key]} ${key} finding(s) but lists ${read.listed[key]} under headings like "### F-1 (${key}) title". The auditor (${agent}) makes the two agree.`);
    }
    const said = [];
    if (opt.verdict !== undefined && opt.verdict !== verdict) said.push(`--verdict ${opt.verdict} (the report says ${verdict})`);
    if (opt.target !== undefined && verdict === 'upstream' && opt.target !== read.target) said.push(`--target ${opt.target} (the report says ${read.target})`);
    for (const key of ['blocking', 'major', 'minor']) {
      if (opt[key] !== undefined && Number(opt[key]) !== counts[key]) said.push(`--${key} ${opt[key]} (the report says ${counts[key]})`);
    }
    if (said.length) refuse(`The command does not match report ${opt.report}: ${said.join(', ')}. The report decides. Record the audit with --agent and --report only.`);
    const digest = currentDigest(ctx.rootDir, ctx.solutionDir, stage.id);
    if (digest !== st.digest) refuse(`Files of stage "${stage.id}" changed after it was submitted. Run begin, then submit again, and every auditor audits again.`);
    if (importing(ctx.state)) requireUntouched(ctx, stage.id);
    requireSystemBase(ctx, stage.id);
    let target = null;
    let effective = verdict;
    if (verdict === 'upstream') {
      if (!read.target) refuse(`Report ${opt.report} gives an upstream verdict without naming the stage: "Verdict: upstream (target: <stage>)".`);
      target = requireStage(ctx, read.target);
      if (stageIndex(target.id) > stageIndex(stage.id)) refuse(`An upstream verdict names an earlier stage than "${stage.id}".`);
      // "Upstream" to the stage under audit simply means this stage must change.
      if (target.id === stage.id) { effective = 'fail'; target = null; }
    }
    const reportRel = path.relative(ctx.solutionDir, reportPath).split(path.sep).join('/');
    if (st.audits.some((a) => a.digest === digest && a.agent !== agent && a.report === reportRel)) refuse(`Report ${reportRel} already belongs to another auditor of this round. Each auditor writes its own report.`);
    // The first verdict an auditor gives in a round stands.
    const prior = st.audits.find((a) => a.digest === digest && a.agent === agent);
    if (prior) refuse(`${agent} already reported on this round of "${stage.id}": ${prior.verdict}${prior.carried_from ? ' (carried from the round before)' : ''}, in ${prior.report}. The first verdict of a round stands. A fail is answered by the maker's rework and a new round, never by a second report.`);
    const entry = { agent, verdict: effective, ...counts, report: reportRel, summary: typeof opt.summary === 'string' && opt.summary.trim() ? opt.summary.trim() : (read.titles.slice(0, 3).join('; ') || (verdict === 'pass' ? 'no blocking or major finding' : 'see the report')), at: now(), round: st.round, digest };
    if (target) entry.target = target.id;

    if (effective === 'pass') {
      if (counts.blocking || counts.major) refuse(`A pass with ${counts.blocking} blocking and ${counts.major} major finding(s) is not a pass. The verdict is fail, or upstream if an earlier stage must change.`);
      if (stage.id === 'spec' || stage.id === 'process-found') {
        const result = checkSpec(loadSpec(ctx.solutionDir));
        if (!result.ok) refuse(`The gap checker still reports problems, so the spec cannot pass.\n${formatCheck(result)}`);
      }
      if (stage.id === 'build') {
        const group = traceReport(ctx).gaps.build;
        if (countGaps(group)) refuse(`The build cannot pass while the spec is not fully traceable in code and tests:\n${formatGaps(group)}\nEach id appears in the code and in a test, or the confirmed build plan lists it under not_in_code with a reason.`);
        const apart = extensionsProblems(ctx, { complete: true });
        if (apart.length) refuse(`The build cannot pass while an extension does not stand apart from the shared code:\n- ${apart.join('\n- ')}`);
        if (agent === 'tester') {
          const off = runProofProblems(ctx, st.digest);
          if (off.length) refuse(`The QA Engineer's pass cannot be recorded without the orchestrator's own run of the tests:\n- ${off.join('\n- ')}`);
        }
        if (agent === 'code-reviewer') { const lack = testsReviewProblem(fs.readFileSync(reportPath, 'utf8'), leftToReview(ctx)); if (lack) refuse(`Report ${opt.report} is not complete: ${lack} The auditor (${agent}) completes its report. Nobody else edits it.`); }
      }
    } else if (!counts.blocking && !counts.major) {
      refuse(`A ${effective} verdict names at least one blocking or major finding.`);
    }

    // Every auditor of the round reports before anything moves, so that no
    // verdict is lost and the maker gets all findings at once.
    st.audits = st.audits.filter((a) => !(a.agent === agent && a.digest === digest)).filter((a) => a.digest === digest).concat(entry);
    keepReport(ctx, reportRel);
    ranAgent(ctx, stage.id, agent, 'checker', { round: st.round, ...counted(effective, counts) });
    log(ctx.state, `audit-${effective}`, stage.id, `${agent}: ${entry.summary}`);
    const asked = registerQuestions(ctx, stage.id, agent, reportRel, fs.readFileSync(reportPath, 'utf8'));
    if (asked) console.log(`${agent} raised domain questions in ${reportRel}, kept as ${asked}. They go to the user, and no stage can be confirmed while one is open.`);
    const waiting = stage.auditors.filter((name) => !st.audits.some((a) => a.agent === name));
    const phase = `${phaseWord(stage.id)} ${stageIndex(stage.id) + 1} ${stage.id}`;
    if (waiting.length) {
      saveState(ctx.solutionDir, ctx.state);
      checkpoint(ctx, `${phase} audited by ${agent}: ${effective}, round ${st.round}`);
      console.log(`Recorded: ${agent} says ${effective}. Still to report: ${whoAll(waiting)}.`);
      return;
    }

    const ups = st.audits.filter((a) => a.verdict === 'upstream');
    const fails = st.audits.filter((a) => a.verdict === 'fail');
    if (ups.length) {
      // An earlier stage must change. Nothing in between is skipped.
      const earliest = ups.reduce((best, a) => (stageIndex(a.target) < stageIndex(best.target) ? a : best), ups[0]);
      const reason = [...ups, ...fails].map((a) => `${a.agent} at stage ${stage.id}: ${a.summary || 'change needed'} (see ${a.report})`).join(' | ');
      const rerun = reopenFrom(ctx, earliest.target, reason, ups.map((a) => a.agent).join(', '));
      saveState(ctx.solutionDir, ctx.state);
      checkpoint(ctx, `${phase} audited: an earlier phase must change (${earliest.target})`);
      console.log(`Upstream change needed. Stage "${earliest.target}" is reopened. ${rerunLine(ctx, rerun)}`);
      console.log(`Reports for the maker of "${earliest.target}": ${[...ups, ...fails].map((a) => a.report).join(', ')}`);
      return;
    }
    if (fails.length) {
      st.last_failure = { round: st.round, reports: fails.map((a) => a.report), summary: fails.map((a) => `${a.agent}: ${a.summary}`).join(' | ') };
      st.carry = { round: st.round, audits: st.audits.filter((a) => a.verdict === 'pass' && !ALWAYS_REAUDIT.has(a.agent)) };
      st.status = 'in_progress';
      st.round += 1;
      st.fails = (st.fails || 0) + 1;
      st.ready_turn = null;
      saveState(ctx.solutionDir, ctx.state);
      checkpoint(ctx, `${phase} failed its audit, round ${st.round - 1}`);
      const again = stage.auditors.filter((name) => !st.carry.audits.some((a) => a.agent === name));
      console.log(`Stage "${stage.id}" failed its audit and is back in progress (round ${st.round}). The maker${makersOf(stage).length > 1 ? 's' : ''}, ${whoAll(makersOf(stage))}, fix${makersOf(stage).length > 1 ? '' : 'es'} the findings in ${st.last_failure.reports.join(', ')}, then: submit ${ctx.slug} ${stage.id}. These audit again: ${again.join(', ')}.`);
      if (st.round > MAX_ROUNDS_BEFORE_ESCALATION) console.log(`This stage has now failed ${st.round - 1} time(s). Tell the user plainly what keeps failing, then carry on unless they decide otherwise.`);
      return;
    }
    st.status = 'ready';
    st.ready_turn = readTurn(ctx.rootDir);
    st.ready_at = now();
    if (st.ready_turn !== null) ctx.state.hooks_seen = true;
    saveState(ctx.solutionDir, ctx.state);
    const page = writeReview(ctx, stage.id);
    checkpoint(ctx, `${phase} passed its audits, waits for the ${USER_ROLE}`);
    console.log(`All audits passed for "${stage.id}". It now waits for the user. Present the phase to them with its review page${page.rel ? ` (${page.rel})` : ''}, end your turn, and record their answer with: confirm ${ctx.slug} ${stage.id} --by <name> --words "<their reply>"${questionsNote(ctx)}${guideHint(ctx)}`);
    if (page.error) console.log(page.error);
  },

  confirm({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    const stage = requireStage(ctx, pos[1]);
    requireCurrent(ctx, stage.id, 'be confirmed');
    const st = ctx.state.stages[stage.id];
    if (st.status !== 'ready') refuse(`Stage "${stage.id}" is ${st.status}. ${opt['for-user'] ? 'Nobody confirms a phase before every auditor has passed it, in a takeover as on any other day: the auditors are never skipped and never overruled.' : 'The user confirms only after every audit has passed.'}`);
    // In a takeover the Product Manager confirms for the user, and says why
    // the user would say yes. On any other day only the user's own words do.
    const stand = forUser(ctx, opt, `confirm "${stage.id}" for the user`);
    if (stand) { opt.by = stand.by; opt.words = `(confirmed for ${stand.tk.by} during takeover ${stand.tk.n})`; }
    if (typeof opt.by !== 'string' || typeof opt.words !== 'string' || !opt.words.trim()) refuse('A confirmation records who gave it and their own words: --by <name> --words "<their reply>".');
    const digest = currentDigest(ctx.rootDir, ctx.solutionDir, stage.id);
    if (digest !== st.digest) refuse(`Files of stage "${stage.id}" changed after the audits. Run begin and submit again so the auditors see what the user will confirm.`);
    requireSystemBase(ctx, stage.id);
    // A walk the user marked as wrong stands in the way until they say otherwise.
    const book = guidebookOn(ctx) ? guideBook(ctx) : null;
    if (book) {
      const wrong = G.wrongMarks(book, guideMarks(ctx));
      if (wrong.length) refuse(`"${stage.id}" cannot be confirmed while the user's own check says something is wrong:\n${listed(wrong.map((w) => `${w.id}${w.m.step ? `, step ${w.m.step}` : ''}: "${w.m.comment || 'no comment given'}" (marked ${String(w.m.at).slice(0, 10)}${w.current ? '' : ', and the walk has changed since'})`))}\nPut it right in the phase it belongs to, give the user the fresh guidebook (guidebook ${ctx.slug}), and record their new results: guidebook ${ctx.slug} record. If they say the mark no longer stands, take it back in their words: guidebook ${ctx.slug} withdraw <walk> --by <name> --words "<their reply>". Nobody else clears it.`);
    }
    if (stage.id === 'spec' || stage.id === 'build') {
      const off = editionProblems(ctx);
      if (off.length) refuse(`The editions no longer fit the spec:\n- ${off.join('\n- ')}\nCorrect each edition with the user (which extensions it includes, which settings differ), then confirm.`);
    }
    if (importing(ctx.state)) {
      requireUntouched(ctx, stage.id);
      const survey = readSurvey(ctx.solutionDir) || {};
      if (stage.id === 'survey' && survey.verdict !== 'import') refuse(`The survey says this product cannot be imported as it is: ${(survey.blockers || []).join('; ') || 'see the survey'}. The user reads the survey; nothing goes on from here. When what blocks it is settled, run begin and have the survey made again. To take the import away: import ${ctx.slug} undo --by <name> --words "<their reply>"`);
    }
    const turn = requireHooks(ctx);
    const waiting = openQuestions(ctx.state);
    if (waiting.length) refuse(`Stage "${stage.id}" cannot be confirmed while a domain question is open: ${waiting.map((q) => q.id).join(', ')}.${questionsNote(ctx)}`);
    // A counter lower than at the audits was lost and started again: time decides then.
    if (!stand && st.ready_turn !== null && turn !== null && turn === st.ready_turn) {
      refuse(`The user has not written since the audits of "${stage.id}" passed. Present the stage to them, end your turn, and wait for their reply. Never confirm on their behalf.`);
    }
    const quoted = stand ? { turn: stand.tk.turn } : requireUserWords(ctx, opt, st.ready_turn, `confirm "${stage.id}"`, st.ready_at);
    // In a change: what this phase now holds against what was confirmed
    // before, read before the new confirmation is sealed over the old copy.
    const diff = ctx.state.change ? stageChange(ctx, stage.id) : null;
    st.confirmed = { by: opt.by, words: opt.words.trim(), at: now(), digest, base: st.base, round: st.round };
    if (stage.id === 'build') {
      st.confirmed.spec_tests = specTestsDigest(ctx.rootDir, ctx.solutionDir);
      ctx.state.releases = (ctx.state.releases || 0) + 1;
    }
    sealFiles(ctx.rootDir, ctx.solutionDir, stage.id);
    // How much of the guidebook the user had checked when they said yes.
    if (book) st.confirmed.walks = G.checkedCount(book, guideMarks(ctx));
    if (quoted) st.confirmed.message_turn = quoted.turn;
    else st.confirmed.unchecked = true;
    if (stand) {
      st.confirmed.takeover = { n: stand.tk.n, for: stand.tk.by, why: stand.why, endorsed: null };
      takeoverEntry(ctx.rootDir, { kind: 'confirmed', slug: ctx.slug, stage: stage.id, text: `${phaseName(stage.id)} confirmed for ${stand.tk.by}`, why: stand.why });
    }
    let published = null;
    if (partOfStage(stage.id)) {
      if (st.system && st.system.publish) published = publishSystem(ctx, partOfStage(stage.id), opt.by);
      const kept = ctx.state.design_system_kept;
      if (kept && kept.version !== latestVersion(ctx.rootDir)) delete ctx.state.design_system_kept;
      delete st.carried_look;
    }
    st.status = 'confirmed';
    st.fails = 0;
    log(ctx.state, 'confirmed', stage.id, `${opt.by}: "${opt.words.trim()}"`);
    if (published) log(ctx.state, 'published', stage.id, `design system version ${published.version} (${published.kind})`);
    const settled = settleChange(ctx, stage.id, diff);
    const lastStep = importing(ctx.state) && stageIndex(stage.id) === IMPORT_STEPS.length - 1;
    if (lastStep) completeImport(ctx, opt.by, opt.words.trim(), st.confirmed.takeover || null);
    saveState(ctx.solutionDir, ctx.state);
    if (published) {
      console.log(`Design system version ${published.version} is published (${published.kind === 'first' ? 'the first version' : published.kind === 'additive' ? 'it only adds to the version before, so no other solution is interrupted' : 'it changes or removes things of the version before'}).`);
      if (published.asked.length) console.log(`These solutions were designed against something it changes, and their user decides to take it or keep their version: ${published.asked.join(', ')}.`);
    }
    if (stage.id === 'spec') {
      const spec = loadSpec(ctx.solutionDir);
      fs.writeFileSync(path.join(ctx.solutionDir, 'spec.md'), renderSpec(spec, `Confirmed by ${opt.by} on ${st.confirmed.at.slice(0, 10)}. Locked at ${digest.slice(0, 12)}.`));
    }
    const page = writeReview(ctx, stage.id);
    if (page.error) console.log(page.error);
    const committed = saveWork(ctx, `${ctx.state.name || ctx.slug}: ${stage.id} confirmed by ${opt.by}`, `Committed by Atelier when the ${USER_ROLE} confirmed ${phaseName(stage.id)} (solution "${ctx.slug}", round ${st.round}).`, { withBuild: !importing(ctx.state) && ctx.state.stages.build.status !== 'pending' });
    if (book) console.log(`On record with this confirmation: the user had marked ${st.confirmed.walks.checked} of the ${st.confirmed.walks.of} walk(s) of the guidebook as working.${st.confirmed.walks.checked < st.confirmed.walks.of ? ' Say so to them in one line: they can still follow the others at any time (/atelier:guidebook), and a fault found later reopens the phase it belongs to.' : ''}`);
    console.log(`Stage "${stage.id}" is confirmed${stand ? ` for ${stand.tk.by}, in takeover ${stand.tk.n}, and locked. It is theirs to keep or reopen when they are back: until they keep it in their own words it counts as not endorsed, and the product is not exported.` : ' and locked.'}${turn === null ? ' NOT CHECKED: no hook runs here and the user switched the check off for this project, so these words were recorded as given. Say so to the user.' : ''}`);
    if (committed) console.log(committed);
    if (stage.id === 'build') { const synced = syncRunFolder(ctx); if (synced) console.log(synced); }
    if (settled.length) console.log(`${settled.join('\n')}\nTell the user which phases did not run again and why, in plain words. They can ask for any of them to run all the same: reopen ${ctx.slug} <stage> --reason "..." --full`);
    if (lastStep) {
      console.log(`${ctx.state.name || ctx.slug} is imported. Its nine phases stand confirmed as found, exactly as recorded, and no file of the product was changed. From here it goes on like a product the workshop built: a change is asked for like any other (/atelier:build), reruns only what it touches, and the safety-net tests must pass after it. Tell the user, with what was listed as "intended or bug?" and what the product lacks against the workshop's standards (architecture/standards.md).`);
      return;
    }
    const open = firstOpenStage(ctx.rootDir, ctx.solutionDir, ctx.state);
    console.log(open ? `Next: ${['pending', 'stale', 'confirmed'].includes(ctx.state.stages[open.id].status) ? `begin ${ctx.slug} ${open.id}` : `next ${ctx.slug}`}` : 'Every stage is confirmed. The product is ready to release. Releasing it, from the checklist in the rollout plan, is the user\'s step.');
  },

  reopen({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    const stage = requireStage(ctx, pos[1]);
    if (typeof opt.reason !== 'string' || !opt.reason.trim()) refuse('Reopening needs --reason "why this stage must change".');
    if (opt.kind !== undefined && !CHANGE_LABEL.test(String(opt.kind))) refuse('--kind is a short label for the record, in small letters (for example "defect", "new language", "moved to another host"). What decides the work is the phase named: the earliest phase this change affects.');
    const st = ctx.state.stages[stage.id];
    if (st.status === 'pending') refuse(`Stage "${stage.id}" has not started yet, so there is nothing to reopen.`);
    const open = firstOpenStage(ctx.rootDir, ctx.solutionDir, ctx.state);
    if (open && stageIndex(stage.id) > open.index) refuse(`Stage "${open.id}" is still open and comes before "${stage.id}". "${stage.id}" is looked at again anyway once "${open.id}" is confirmed.`);
    // A change the user asked for is recorded in their own words.
    if (typeof opt.words === 'string' && opt.words.trim()) { requireHooks(ctx); requireUserWords(ctx, opt, null, 'ask for this change'); }
    const reason = `${opt.kind ? `[${opt.kind}] ` : ''}${opt.reason.trim()}${typeof opt.words === 'string' && opt.words.trim() ? ` (the user: "${opt.words.trim()}")` : ''}`;
    const rerun = reopenFrom(ctx, stage.id, reason, typeof opt.by === 'string' ? opt.by : 'orchestrator', { full: Boolean(opt.full), kind: opt.kind || null });
    saveState(ctx.solutionDir, ctx.state);
    checkpoint(ctx, `${phaseWord(stage.id)} ${stageIndex(stage.id) + 1} ${stage.id} reopened`);
    console.log(`Stage "${stage.id}" is reopened. ${rerunLine(ctx, rerun)}`);
  },

  changes({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    if (!ctx.state) refuse('Usage: changes <slug> [--json]');
    const all = [...(Array.isArray(ctx.state.changes) ? ctx.state.changes : []), ...(ctx.state.change ? [ctx.state.change] : [])];
    if (opt.json) { console.log(JSON.stringify(all, null, 2)); return; }
    if (!all.length) { console.log('No confirmed phase has been reopened, so there is no change to show.'); return; }
    for (const c of all) {
      console.log(`Change ${c.n}, started ${String(c.opened_at).slice(0, 10)} at "${c.root}"${c.closed_at ? `, finished ${String(c.closed_at).slice(0, 10)}` : ', still running'}`);
      for (const r of c.reasons) console.log(`  why: ${r.reason} (${r.by}, at ${r.stage})`);
      if (c.ids.length) console.log(`  what changed, by id: ${c.ids.join(', ')}`);
      if ((c.reach || []).length) console.log(`  what depends on that in the spec, and was reached too: ${c.reach.join(', ')}`);
      if (c.wide.length) console.log(`  could not be tied to ids, so every later phase ran: ${c.wide.join('; ')}`);
      for (const x of c.steps) console.log(x.decision === 'carried' ? `  ${x.stage}: did not run again. ${x.evidence}` : x.decision === 'runs' ? `  ${x.stage}: ran again because ${x.why}` : `  ${x.stage}: reworked and confirmed${x.changed && x.changed.length ? ` (changed ${x.changed.join(', ')})` : ''}`);
    }
  },

  verify({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    const upto = opt.stage ? stageIndex(requireStage(ctx, opt.stage).id) : idsOf(ctx.state).length;
    for (let i = 0; i < upto; i++) {
      const v = stageValidity(ctx.rootDir, ctx.solutionDir, ctx.state, i);
      if (!v.valid) {
        const id = idsOf(ctx.state)[i];
        refuse(v.reason === 'drift' ? driftMessage(ctx, id) : v.reason === 'system-changed' ? systemChangedMessage(ctx) : `Stage "${id}" is not confirmed (${v.reason}). ${opt.stage ? `Stage "${opt.stage}" cannot start.` : ''}`);
      }
    }
    const lock = (ctx.state.stages.spec || {}).confirmed;
    console.log(opt.stage
      ? `OK: every stage before "${opt.stage}" is confirmed and unchanged.${lock ? ` Spec v${loadSpec(ctx.solutionDir).version || 1} locked at ${lock.digest.slice(0, 12)}.` : ''}`
      : 'OK: every stage is confirmed and unchanged.');
  },

  check({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    const result = checkSpec(loadSpec(ctx.solutionDir));
    if (opt.json) console.log(JSON.stringify(result, null, 2));
    else console.log(formatCheck(result));
    if (!result.ok) process.exitCode = 1;
  },

  render({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    const lock = (ctx.state.stages.spec || {}).confirmed;
    const line = lock && stageValidity(ctx.rootDir, ctx.solutionDir, ctx.state, 0).valid
      ? `Confirmed by ${lock.by} on ${lock.at.slice(0, 10)}. Locked at ${lock.digest.slice(0, 12)}.`
      : 'Draft. Not yet confirmed.';
    const file = path.join(ctx.solutionDir, 'spec.md');
    fs.writeFileSync(file, renderSpec(loadSpec(ctx.solutionDir), line));
    console.log(`Wrote ${path.relative(process.cwd(), file)}`);
  },

  trace({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    const report = traceReport(ctx);
    if (opt.json) { console.log(JSON.stringify(report, null, 2)); return; }
    for (const [stage, group] of Object.entries(report.gaps)) {
      console.log(`${stage}: ${countGaps(group) ? 'gaps' : 'complete'}`);
      if (countGaps(group)) console.log(formatGaps(group));
    }
    if (Object.keys(report.unknown_ids).length) {
      console.log('Ids used in files but not defined in the spec:');
      for (const [area, list] of Object.entries(report.unknown_ids)) console.log(`  ${area}: ${list.join(', ')}`);
    }
    if (Object.keys(report.waived).length) console.log(`Not in code by decision: ${Object.entries(report.waived).map(([id, why]) => `${id} (${why})`).join('; ')}`);
  },

  status({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    const slugs = pos[0] ? [pos[0]] : solutions(ctx.rootDir);
    if (!slugs.length) { console.log('No solutions yet.'); return; }
    const all = slugs.map((slug) => {
      try {
        const c = context(opt, slug);
        return { slug, name: c.state.name, importing: importing(c.state), imported: Boolean(c.state.imported), stages: stageRows(c), next: nextAction(c), recent: c.state.history.slice(-6), questions: openQuestions(c.state), unendorsed: unendorsedStages(c.state), change: c.state.change || null, release: c.state.releases || 0, editions: [{ id: BASE, name: BASE_NAME, for: [], extensions: [], settings: 0, problems: [], agreed: true, standing: null, tested: null }, ...editionRows(c)].map((e) => { const last = lastExports(c).get(e.id); return { ...e, exported_release: last ? last.release : null, exported_at: last ? last.at : null, behind: Boolean(last) && last.release < (c.state.releases || 0) }; }) };
      } catch (e) {
        if (!(e instanceof Damaged)) throw e;
        return { slug, damaged: damagedMessage(ctx.rootDir, slug, e) };
      }
    });
    if (opt.json) { console.log(JSON.stringify(all, null, 2)); return; }
    const running = takeoverStanding(ctx.rootDir).active;
    if (running) console.log(`TAKEOVER ${running.n} IS RUNNING: the ${LEAD_ROLE} stands in for ${running.by} until they write again (see: takeover).`);
    for (const s of all) {
      if (s.damaged) { console.log(`\n${s.slug}\n  ! ${s.damaged}`); continue; }
      console.log(`\n${s.name} (${s.slug})${s.importing ? ', being imported' : s.imported ? ', imported' : ''}`);
      for (const r of s.stages) console.log(`  ${r.mark} ${r.phase}. ${`${r.title} (${r.id})`.padEnd(62)} ${r.label}`);
      console.log(`  Next: ${s.next.instruction.split('\n')[0]}`);
      if (s.change) console.log(`  Change ${s.change.n} is running${s.change.ids.length ? `: ${short(s.change.ids, 12)}` : ''} (see: changes ${s.slug})`);
      if (s.editions.length > 1 || s.editions.some((e) => e.exported_release !== null)) for (const e of s.editions) console.log(`  Edition ${e.name || e.id}${e.for.length ? ` (for ${e.for.join(', ')})` : ''}: ${e.problems.length ? `needs correcting (${e.problems[0]})` : `${e.id === BASE ? 'the core alone' : e.extensions.length ? `extensions ${e.extensions.join(', ')}` : 'no extension'}${e.settings ? `; ${e.settings} setting(s) differ from the standard` : ''}`}${e.standing ? `; ${e.standing.toUpperCase()} (edition ${s.slug} ${e.id} --by <name> --words "<their reply>")` : ''}${e.tested === false ? `; NOT TESTED SINCE IT OR THE PRODUCT CHANGED (prove ${s.slug})` : ''}; ${e.exported_release === null ? 'never exported' : e.behind ? `EXPORTED AT RELEASE ${e.exported_release}, the product is at release ${s.release}: its export misses what changed since` : `exported at release ${e.exported_release}, up to date`}`);
      if (s.unendorsed.length) console.log(`  Confirmed for the user in a takeover, waiting for their word (keep or reopen): ${s.unendorsed.join(', ')}. Not exported until then. See: takeover report`);
      if (s.questions.length) console.log(`  Open domain questions: ${s.questions.map((q) => q.id).join(', ')} (see: questions ${s.slug})`);
      if (pos[0]) { console.log('  Recent:'); for (const h of s.recent) console.log(`    ${h.at.slice(0, 16).replace('T', ' ')} ${h.event} ${h.stage} ${h.detail}`); }
    }
  },

  system({ pos, opt }) {
    if (pos[0] === 'show') return showSystem(pos[1], opt);
    if (pos[0] === 'link') return linkSystem(pos.length > 2 ? pos[1] : null, pos[pos.length - 1], opt);
    if (pos.length) refuse('Usage: system [--json] | system show [slug] | system link [slug] <url>');
    const ctx = context(opt, null);
    const { result, lines } = systemReport(ctx.rootDir);
    if (opt.json) { console.log(JSON.stringify(result, null, 2)); return; }
    lines.forEach((l) => console.log(l));
  },

  'keep-pin'({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    const stand = forUser(ctx, opt, 'keep the older design system version for the user');
    if (stand) { opt.by = stand.by; opt.words = `(decided for ${stand.tk.by} during takeover ${stand.tk.n}: ${stand.why})`; }
    if (typeof opt.by !== 'string' || typeof opt.words !== 'string' || !opt.words.trim()) refuse('Keeping the older version is the user\'s decision: --by <name> --words "<their reply>".');
    const locks = PART_NAMES.map((part) => readPartLock(ctx.solutionDir, part)).filter(Boolean);
    if (!locks.length) refuse(`${ctx.slug} has no design direction yet, so there is no version to keep.`);
    const latest = latestVersion(ctx.rootDir);
    const changed = systemChanges(ctx).parts;
    if (PART_NAMES.every((part) => partPinHolds(ctx.rootDir, ctx.solutionDir, ctx.state, part))) refuse(`${ctx.slug} has nothing to decide: no published version changes what it was designed against.`);
    requireHooks(ctx);
    if (stand) takeoverEntry(ctx.rootDir, { kind: 'choice', slug: ctx.slug, stage: DIRECTION_STAGE, text: `Kept the older design system version against version ${latest}`, why: stand.why });
    else requireUserWrote(ctx, latest, 'keep the older version', opt);
    const on = Math.min(...(changed.length ? changed.map((p) => p.lock.version) : locks.map((l) => l.version)));
    ctx.state.design_system_kept = { version: latest, lock_version: on, by: opt.by, words: opt.words.trim(), at: now() };
    log(ctx.state, 'kept-pin', SYSTEM_PARTS[changed.length ? changed[0].part : 'rules'].stage, `${opt.by}: "${opt.words.trim()}" (stays on version ${on}, latest is ${latest})`);
    saveState(ctx.solutionDir, ctx.state);
    checkpoint(ctx, `keeps design system version ${on}`);
    console.log(`${ctx.slug} stays on design system version ${on}, which it keeps in its own copy. If a later version changes it again, the user is asked again.`);
  },

  'take-version'({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    if (importing(ctx.state)) refuse(`${ctx.slug} is being imported: it has no design system of its own yet.`);
    const stand = forUser(ctx, opt, 'take the newer design system version for the user');
    if (stand) { opt.by = stand.by; opt.words = `(decided for ${stand.tk.by} during takeover ${stand.tk.n}: ${stand.why})`; }
    if (typeof opt.by !== 'string' || typeof opt.words !== 'string' || !opt.words.trim()) refuse('Taking a design system version is the user\'s decision: --by <name> --words "<their reply>".');
    const { rootDir, solutionDir, state } = ctx;
    const latest = latestVersion(rootDir);
    // The parts this solution holds that the latest version does differently.
    const behind = [];
    let any = false;
    for (const part of PART_NAMES) {
      const lock = readPartLock(solutionDir, part);
      const copy = partDir(solutionDir, part);
      if (!lock || !exists(path.join(copy, SYSTEM_PARTS[part].manifest))) continue;
      any = true;
      if (lock.version >= latest) continue;
      const cmp = comparePart(part, copy, versionDir(rootDir, latest, part));
      if (cmp.kind !== 'same') behind.push({ part, lock, copy, cmp, st: state.stages[SYSTEM_PARTS[part].stage] });
    }
    if (!any) refuse(`${ctx.slug} has no design direction yet. It starts from the latest published version by itself.`);
    if (!behind.length) refuse(`${ctx.slug} is already on the latest design system (version ${latest}).`);
    for (const b of behind) {
      if (partDigest(b.copy) !== b.lock.digest) refuse(`The design system copy of ${ctx.slug} in ${SYSTEM_PARTS[b.part].dir}/ has changes of its own that are not published. The Head of Design brings them onto ${DESIGN_SYSTEM_DIRNAME}/${VERSIONS_DIRNAME}/v${latest}/${b.part}/ by hand, in the stage that owns them.`);
      if (b.st.status === 'submitted' || b.st.status === 'ready') refuse(`Stage "${SYSTEM_PARTS[b.part].stage}" of ${ctx.slug} is in audit or waiting for the user. Run begin first, then take-version.`);
    }
    requireHooks(ctx);
    if (stand) takeoverEntry(ctx.rootDir, { kind: 'choice', slug: ctx.slug, stage: DIRECTION_STAGE, text: `Took design system version ${latest}`, why: stand.why });
    else requireUserWrote(ctx, latest, 'take it', opt);
    const from = Math.min(...behind.map((b) => b.lock.version));
    const words = `${opt.by}: "${opt.words.trim()}"`;
    const reason = `take design system version ${latest}: ${behind.flatMap((b) => b.cmp.changes.filter((c) => c.breaking).map((c) => c.what)).join('; ')}`;
    for (const b of behind) {
      copySystem(versionDir(rootDir, latest, b.part), b.copy);
      if (b.st.confirmed) writeJson(path.join(solutionDir, SYSTEM_PARTS[b.part].lock), { version: latest, digest: partDigest(b.copy) });
    }
    delete state.design_system_kept;
    const rules = behind.find((b) => b.part === 'rules');
    const look = behind.find((b) => b.part === 'look');
    if (rules && rules.st.confirmed && rules.cmp.kind === 'breaking') {
      // Patterns, content rules, the name, the tone or the languages changed:
      // the direction itself must be redone against the new rules.
      rules.st.digest = currentDigest(rootDir, solutionDir, DIRECTION_STAGE);
      const rerun = reopenFrom(ctx, DIRECTION_STAGE, reason, opt.by, { full: true });
      log(state, 'took-version', DIRECTION_STAGE, `${words} (version ${from} to ${latest})`);
      saveState(solutionDir, state);
      checkpoint(ctx, `takes design system version ${latest}`);
      console.log(`${ctx.slug} takes design system version ${latest}. Its patterns, content rules or brand voice changed, so these stages run again, in order: ${rerun.join(' > ')}.`);
      return;
    }
    if (!behind.some((b) => b.st.confirmed)) {
      log(state, 'took-version', SYSTEM_PARTS[behind[0].part].stage, `${words} (version ${from} to ${latest})`);
      saveState(solutionDir, state);
      checkpoint(ctx, `takes design system version ${latest}`);
      console.log(`${ctx.slug} now works on design system version ${latest}. The stage that holds what changed is not confirmed yet, so the Head of Design carries on against it.`);
      return;
    }
    // The rules only gained something: every confirmed stage stands. A
    // change to the look leaves the design direction, tasks, wireframes and
    // the visual design system stage standing, and reruns the solution from
    // the prototype. An addition reruns nothing.
    const last = STAGE_IDS.length - 1;
    if (rules && rules.st.confirmed) reseal(rootDir, solutionDir, state, DIRECTION_STAGE, last);
    const visual = Boolean(look && look.st.confirmed && look.cmp.kind === 'breaking');
    if (look && look.st.confirmed) reseal(rootDir, solutionDir, state, VISUAL_STAGE, visual ? stageIndex(VISUAL_STAGE) : last);
    const proto = state.stages.prototype;
    if (visual && proto.status !== 'pending') proto.reopened = { at: now(), reason, by: opt.by };
    log(state, 'took-version', visual ? VISUAL_STAGE : SYSTEM_PARTS[behind[0].part].stage, `${words} (version ${from} to ${latest}, ${visual ? 'reruns from the prototype' : 'nothing reruns'})`);
    saveState(solutionDir, state);
    checkpoint(ctx, `takes design system version ${latest}`);
    console.log(visual
      ? `${ctx.slug} takes design system version ${latest}. Only the look changed: its design direction, tasks, wireframes and visual design system stage stand, and every stage from the prototype on runs again, in order.`
      : `${ctx.slug} takes design system version ${latest}, which only adds to the version it had. Nothing runs again.`);
  },

  // An existing product, built without the workshop, is recorded as found.
  import({ pos, opt }) {
    const slug = pos[0];
    if (pos[1] === 'undo') {
      const ctx = context(opt, slug);
      const { state, solutionDir, rootDir } = ctx;
      if (!importing(state) && !state.imported) refuse(`${slug} was built by the workshop, not imported. There is no import to take away.`);
      if (state.imported && (state.change || (state.changes || []).length || STAGE_IDS.some((id) => !state.stages[id].confirmed || !state.stages[id].confirmed.as_found))) refuse(`${slug} has been changed since it was imported, so its import can no longer be taken away as a whole: the changes build on it.`);
      if (typeof opt.by !== 'string' || typeof opt.words !== 'string' || !opt.words.trim()) refuse('Taking an import away is the user\'s decision: --by <name> --words "<their reply>".');
      requireHooks(ctx);
      requireUserWords(ctx, opt, null, 'take the import away');
      const projectDir = path.dirname(rootDir);
      let baseline = { files: {} };
      try { baseline = readJson(baselineFile(solutionDir)); } catch { /* nothing recorded: only the solution's folder goes */ }
      const net = netPath(solutionDir);
      const added = net ? listFiles(path.resolve(projectDir, net)).filter((f) => !(path.relative(projectDir, f).split(path.sep).join('/') in (baseline.files || {}))) : [];
      for (const f of added) fs.rmSync(f, { force: true });
      if (net) { try { fs.rmdirSync(path.resolve(projectDir, net)); } catch { /* not empty or not there */ } }
      fs.rmSync(solutionDir, { recursive: true, force: true });
      console.log(`The import of ${slug} is taken away: its folder ${path.basename(rootDir)}/${slug}/ and the ${added.length} safety-net file(s) it added${net ? ` in ${net}/` : ''} are removed. Every other file of the product is as it was${baseline.commit ? ` at commit ${String(baseline.commit).slice(0, 12)}, where the import started` : ''}.`);
      const repo = openRepo(rootDir);
      if (repo && !switchedOff('ATELIER_COMMIT')) {
        const paths = [repo.rel(solutionDir), ...(net ? [net] : [])];
        const known = paths.filter((x) => String(repo.git(['ls-files', '--', x]).stdout || '').trim());
        if (known.length) {
          repo.git(['add', '-A', '--', ...known]);
          const saved = commitAndPush(rootDir, repo, known, `${state.name || slug}: import taken away by ${opt.by}`, `Removed by Atelier at the ${USER_ROLE}'s word: "${opt.words.trim()}".`);
          if (saved.line) console.log(saved.line);
        }
      }
      return;
    }
    if (!slug || !/^[a-z0-9][a-z0-9-]*$/.test(slug) || pos.length > 1) refuse('Usage: import <slug> --name "Product name"   (or: import <slug> undo --by <name> --words "<their reply>"). The slug uses lowercase letters, digits and hyphens.');
    const projectDir = projectFolder(process.cwd());
    const rootDir = workspaceRoot(opt) || path.join(projectDir, ROOT_DIRNAME);
    const files = fingerprints(path.dirname(rootDir), rootDir);
    if (!Object.keys(files).length) refuse('This project holds no product to import. A new product starts with: init <slug> --name "Name"');
    // One product per import, and one import at a time in a project.
    if (markerOf(rootDir)) for (const other of solutions(rootDir)) {
      const st = tryState(path.join(rootDir, other));
      if (st && importing(st)) refuse(`"${other}" is being imported in this project already. One product is imported at a time: finish it, or take it away with: import ${other} undo --by <name> --words "<their reply>"`);
    }
    // The product as it is now must be on record, so that the import can be shown to change nothing.
    let commit = null;
    const inGit = spawnSync('git', ['rev-parse', '--is-inside-work-tree'], { cwd: path.dirname(rootDir), encoding: 'utf8' }).status === 0;
    if (inGit) {
      const git = (args) => spawnSync('git', args, { cwd: path.dirname(rootDir), encoding: 'utf8' });
      const dirty = String(git(['status', '--porcelain', '--', '.', `:(exclude)${path.basename(rootDir)}`]).stdout || '').trim();
      if (dirty) refuse(`The product has work that is not committed (${dirty.split('\n').slice(0, 5).map((l) => l.trim()).join('; ')}${dirty.split('\n').length > 5 ? '; …' : ''}). Commit it first: the import records the commit it starts from, so that everything it adds can be taken away again.`);
      commit = String(git(['rev-parse', '--verify', '-q', 'HEAD']).stdout || '').trim() || null;
    }
    const made = createSolution(opt, slug, 'import');
    fs.mkdirSync(path.join(made.ctx.solutionDir, IMPORT_DIRNAME), { recursive: true });
    writeJson(baselineFile(made.ctx.solutionDir), { commit, at: now(), files });
    checkpoint(made.ctx, 'import started');
    console.log(`Import of "${made.ctx.state.name}" started in ${path.relative(process.cwd(), made.ctx.solutionDir) || made.ctx.solutionDir}.`);
    console.log(`${Object.keys(files).length} file(s) of the product are on record with their fingerprints${commit ? `, at commit ${commit.slice(0, 12)}` : ' (this project is not a git repository: the record is the only proof)'}. From now on no file of the product may change: every step is compared against this record, and the edit guard refuses edits to the product.`);
    made.lines.forEach((l) => console.log(l));
    const eyes = browserNote();
    if (eyes) console.log(`${eyes} Tell the user now.`);
    console.log(`Five steps: ${IMPORT_STEPS.map((x) => x.id).join(' > ')}. To take the import away at any point before the first change: import ${slug} undo --by <name> --words "<their reply>"`);
    console.log(`Next: begin ${slug} survey`);
  },

  // The orchestrator runs the tests itself: the whole product, and with
  // extensions also the core alone and the core with each extension alone.
  prove({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    if (!ctx.state || importing(ctx.state)) refuse('Usage: prove <slug>, while its build is being worked on or audited, or at any time after the user confirmed it.');
    prove(ctx);
  },

  // The setup for a trial run: show it, change it, or make the copy to try.
  run({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    if (!ctx.state) refuse(`Usage: run <slug> [--edition <name|${BASE}>] [--on X-01,X-02] [--off X-03] [--copy] [--json]`);
    const list = (v) => (typeof v === 'string' ? v.split(',').map((x) => x.trim()).filter(Boolean) : []);
    const changing = typeof opt.edition === 'string' || typeof opt.on === 'string' || typeof opt.off === 'string';
    if (changing) {
      const spec = loadSpec(ctx.solutionDir);
      const known = new Set((spec.extensions || []).map((x) => x.id));
      const before = readSetup(ctx);
      let edition = before.edition;
      let extensions = before.extensions;
      if (typeof opt.edition === 'string') {
        edition = opt.edition.trim();
        edition = opt.edition.trim().toLowerCase();
        if (edition !== BASE) {
          const r = readEdition(ctx.solutionDir, edition, spec);
          if (r.problems.length) refuse(`Edition "${edition}" cannot be chosen:\n- ${r.problems.join('\n- ')}\nThe editions: ${[BASE, ...listEditions(ctx.solutionDir)].join(', ')}.`);
          extensions = r.edition.extensions;
        } else extensions = [];
      }
      for (const x of [...list(opt.on), ...list(opt.off)]) if (!known.has(x)) refuse(`"${x}" is not an extension of ${ctx.slug}. Its extensions: ${[...known].join(', ') || 'none'}.`);
      extensions = [...new Set([...extensions, ...list(opt.on)])].filter((x) => !list(opt.off).includes(x)).sort();
      const clash = setProblems(spec, extensions);
      if (clash.length) refuse(`These extensions cannot be tried together like this:\n- ${clash.join('\n- ')}\nNothing was changed.`);
      saveRunFile(ctx, { ...(before.folder ? { folder: before.folder } : {}), edition, extensions, set_at: now() });
      checkpoint(ctx, 'edition to try chosen');
    }
    const setup = readSetup(ctx);
    if (opt.copy) {
      requireBuilt(ctx, 'be tried');
      if (setup.problems.length) refuse(`The setup cannot be tried as it stands:\n- ${setup.problems.join('\n- ')}`);
      const projectDir = path.dirname(ctx.rootDir);
      const named = typeof opt.to === 'string' && opt.to.trim() ? path.resolve(process.cwd(), opt.to.trim()) : setup.folder;
      // The project's own folder already is this setup: nothing to copy.
      if (!named && setup.whole) {
        const plan = loadBuildPlan(ctx.solutionDir) || {};
        const here = { ...setup, choices: undefined, folder: path.relative(process.cwd(), projectDir) || '.', in_place: true, setup_command: plan.setup_command || '', run_command: plan.run_command || '' };
        if (opt.json) { console.log(JSON.stringify(here, null, 2)); return; }
        setupLines(ctx, setup).forEach((l) => console.log(l));
        console.log(`This setup is the whole product with its standard settings, which is what the project's own folder holds (${here.folder}). No copy is needed: it runs directly from there.`);
        console.log(`To try it, in that folder: ${here.setup_command || '(no setup command in the build plan)'} , then ${here.run_command || '(the build plan names no run_command: see the deployment guide)'}`);
        console.log(`Tell the user what they are trying, in these words: ${setup.label}. If they want it in a folder on their computer instead ("run locally") and the project is not there: run ${ctx.slug} --copy --to <that folder>`);
        return;
      }
      const made = makeRunCopy(ctx, setup, named, Boolean(opt.replace));
      if (made.problem) refuse(made.problem);
      const { dest, copy } = made;
      if (named && named !== setup.folder) { saveRunFile(ctx, { folder: named, edition: setup.edition, extensions: setup.extensions, set_at: setup.set_at || now() }); checkpoint(ctx, 'folder for trying chosen'); }
      const result = { ...setup, choices: undefined, folder: named ? dest : (path.relative(process.cwd(), dest) || dest), remembered_folder: Boolean(named), files: copy.files, left_out: copy.leftOut, setup_command: copy.plan.setup_command || '', run_command: copy.plan.run_command || '', tests: null };
      if (!opt['no-tests'] && !runsOff() && String(copy.plan.test_command || '').trim()) {
        const r = runProduct(dest, copy.plan.setup_command, copy.plan.test_command);
        result.tests = { ok: r.ok, line: r.ok ? 'passed' : runLine(r) };
      }
      if (opt.json) { console.log(JSON.stringify(result, null, 2)); return; }
      setupLines(ctx, setup).forEach((l) => console.log(l));
      console.log(`A copy of exactly this setup is in ${result.folder}/ (${copy.files} files${copy.leftOut.length ? `, without ${copy.leftOut.join(', ')}` : ''}). It is for trying only: nobody edits it, and it is made again each time${named ? '. This folder is remembered: it is brought up to date after every confirmed change to the product, and at every run' : ', and it is not saved to git'}.`);
      console.log(result.tests ? (result.tests.ok ? 'Its tests pass in the copy.' : `Its tests FAIL in the copy: ${result.tests.line}\n${COPY_HINT}`) : 'Its tests were not run.');
      console.log(`To try it, in that folder: ${result.tests ? '' : `${result.setup_command || '(no setup command in the build plan)'} , then `}${result.run_command || '(the build plan names no run_command: see the deployment guide)'}`);
      console.log(`Tell the user what they are trying, in these words: ${setup.label}.`);
      return;
    }
    if (opt.json) { console.log(JSON.stringify(setup, null, 2)); return; }
    if (!setup.chosen) console.log(`No edition has been chosen for trying yet, so it is ${BASE_NAME}. Ask the user which edition they want to try.`);
    else console.log('Chosen for trying, and kept until it is changed:');
    setupLines(ctx, setup).forEach((l) => console.log(l));
    console.log('The editions:');
    for (const e of setup.choices.editions) console.log(`  ${e.id}: ${e.id === BASE ? BASE_LINE : `${e.name}${e.for && e.for.length ? `, for ${e.for.join(', ')}` : ''}; ${e.extensions.length ? `extensions ${e.extensions.join(', ')}` : 'no extension'}`}${e.problems && e.problems.length ? ' (needs correcting)' : ''}`);
    if (setup.choices.extensions.length) console.log('The extensions, which an edition includes or not:');
    for (const x of setup.choices.extensions) console.log(`  ${x.id}: ${x.name}. ${x.description}${x.excludes.length ? ` Cannot be used with ${x.excludes.join(', ')}.` : ''}`);
    console.log(`To choose: run ${ctx.slug} --edition <name>. Only if the user asks to try an edition with one extension more or less: add --on X-01 or --off X-02; that is for the trial only and changes no edition. To make the copy to try: run ${ctx.slug} --copy`);
  },

  // The source code of one edition, in a repository or a folder of its own.
  export({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    const usage = `Usage: export <slug> --edition <name|${BASE}>   (shows what would be exported), then the same with --to <the repository or folder the user named>, and --by NAME --words "their reply"`;
    if (!ctx.state) refuse(usage);
    requireBuilt(ctx, 'be exported');
    if (typeof opt.edition !== 'string' || !opt.edition.trim()) refuse(`An export is of one edition, exactly as it is recorded. Ask the user which: ${[BASE, ...listEditions(ctx.solutionDir)].join(', ')}. ${usage}`);
    const setup = readSetup(ctx, opt.edition.trim().toLowerCase());
    const how = typeof opt.to === 'string' && opt.to.trim() ? 'to' : null;
    const standing = setup.edition === BASE || setup.problems.length ? null : editionStanding(ctx, setup.edition);
    const open = firstOpenStage(ctx.rootDir, ctx.solutionDir, ctx.state);
    const projectDir = path.dirname(ctx.rootDir);
    const repo = openRepo(ctx.rootDir);
    const commit = repo ? String(repo.git(['rev-parse', '--short', 'HEAD']).stdout || '').trim() : '';
    // What the Product Manager confirmed for the user leaves the project only
    // once the user has kept it in their own words. In a takeover an export
    // waits for them, unless the message that started it allowed it by name.
    const tk = takeoverStanding(ctx.rootDir).active;
    const allowed = tk ? allowedIn(ctx.rootDir, tk, 'export') : null;
    const pendingKeep = unendorsedStages(ctx.state);
    const held = tk
      ? (allowed ? null : `A takeover is running, and exporting waits for ${tk.by}: neither their choice (${choiceName(tk.choice)}) nor their own words in the message that started it allow an export. Note it for their return: takeover waiting ${ctx.slug} --what export --text "<what is ready to export>"`)
      : pendingKeep.length ? `${pendingKeep.map((id) => phaseName(id)).join('; ')} ${pendingKeep.length > 1 ? 'were' : 'was'} confirmed for the user during a takeover and ${pendingKeep.length > 1 ? 'are' : 'is'} not endorsed yet. Show them what was decided while they were away (takeover report), and record their word on each phase: endorse ${ctx.slug} <stage> --by <name> --words "<their reply>" to keep it, or reopen it.` : null;
    if (!how) {
      // Shown first, every time, so that the user sees exactly what leaves.
      setupLines(ctx, setup).forEach((l) => console.log(l));
      const plan = loadBuildPlan(ctx.solutionDir) || {};
      const holds = setup.problems.length ? null : productFiles(projectDir, ctx.rootDir, plan, setup.off);
      if (holds && holds.secrets.length) console.log(`  NOT EXPORTABLE: ${holds.secrets.length > 1 ? 'these files look' : 'this file looks'} like a secret, and an export would carry ${holds.secrets.length > 1 ? 'them' : 'it'} out of the project:\n${secretLines(holds.secrets).map((l) => `    ${l}`).join('\n')}\n  ${SECRET_HELP}`);
      if (holds) {
        const list = [...new Set([...holds.files, ...['settings_path', 'messages_path'].map((k) => (typeof plan[k] === 'string' ? plan[k].trim() : '')).filter(Boolean)])].sort();
        console.log(`  ${COPY_HOLDS} Nothing else in the project leaves it: not the workshop's own folder (${path.basename(ctx.rootDir)}/), not another product, not a tool's settings.`);
        console.log(`  Files: ${list.length}${holds.leftOut.length ? `, without the folders ${holds.leftOut.join(', ')}` : ''}. Every one of them:`);
        for (const rel of list.slice(0, EXPORT_LIST_MAX)) console.log(`    ${rel}`);
        if (list.length > EXPORT_LIST_MAX) { const by = new Map(); for (const rel of list.slice(EXPORT_LIST_MAX)) { const top = rel.split('/').slice(0, 2).join('/'); by.set(top, (by.get(top) || 0) + 1); } console.log(`    and ${list.length - EXPORT_LIST_MAX} more: ${[...by].map(([dir, n]) => `${n} under ${dir}`).join(', ')}`); }
        for (const d of holds.declared) console.log(`  Looks like a secret and is exported all the same, by the build plan: ${d.rel} (${d.why}). The reason given: ${d.reason}`);
      }
      const last = lastExports(ctx).get(setup.edition);
      console.log(`  Release ${ctx.state.releases || 0} of the product${last ? `; this edition was last exported at release ${last.release} on ${String(last.at).slice(0, 10)} (to the ${last.how} ${last.target})` : '; this edition has not been exported before'}.`);
      console.log('  What an export never holds: the workshop\'s folder (notes, reports, the other editions, their names), local settings files such as .env, logs, databases, the folders of extensions this edition does not include, and the history of this repository.');
      if (standing) console.log(`  NOT EXPORTABLE YET: this edition is ${standing}. Show them what it holds (above), and record their decision: edition ${ctx.slug} ${setup.edition} --by <name> --words "<their reply>"`);
      if (held) console.log(`  NOT EXPORTABLE YET: ${held}`);
      console.log(`  From: ${commit ? `commit ${commit}` : 'the files as they are (no git repository)'}${open ? `. NOT EXPORTABLE YET: ${phaseName(open.id)} is not confirmed, and only a product whose phases are all confirmed is exported` : ', every phase confirmed'}.`);
      ctx.state.export_shown = { digest: setup.digest, turn: readTurn(ctx.rootDir), at: now() };
      saveState(ctx.solutionDir, ctx.state);
      console.log(`Show the user exactly this, in plain words, with the list of files (whole when it is short, by folder with the count when it is long, and whole whenever they ask), ask whether to export it and where to: a repository or a folder they added to the project and name. End your turn. Then: export ${ctx.slug} --edition ${setup.edition} --to <that folder, or the repository's address> --by <name> --words "<their reply>"`);
      return;
    }
    if (setup.problems.length) refuse(`This edition cannot be exported as it stands:\n- ${setup.problems.join('\n- ')}`);
    if (open) refuse(`${phaseName(open.id)} (stage "${open.id}") is not confirmed. Only a product whose phases are all confirmed is exported: what leaves the project is what the user confirmed.`);
    if (standing) refuse(`Edition "${setup.edition}" is ${standing}. What a client gets is the user's decision: show them what the edition holds and record it with: edition ${ctx.slug} ${setup.edition} --by <name> --words "<their reply>"`);
    if (held) refuse(held);
    const shown = ctx.state.export_shown;
    if (!shown || shown.digest !== setup.digest) refuse(`The user has not been shown this edition yet${shown ? ' (another one was shown, or it changed since)' : ''}. Run: export ${ctx.slug} --edition ${setup.edition} , show them what it prints, and ask.`);
    if (allowed) { opt.by = `${LEAD_ROLE} for ${tk.by}`; opt.words = allowed.words; }
    if (typeof opt.by !== 'string' || typeof opt.words !== 'string' || !opt.words.trim()) refuse('Exporting is the user\'s decision: --by <name> --words "<their reply>".');
    requireHooks(ctx);
    if (!allowed) requireUserWords(ctx, opt, shown.turn, 'export it', shown.at);
    if (runsOff()) refuse('An export is tested before it leaves, and runs are switched off here (ATELIER_RUN).');
    const marker = { product: ctx.slug, name: ctx.state.name || ctx.slug, edition: setup.edition, edition_name: setup.edition_name, extensions: setup.extensions, settings: setup.settings, release: ctx.state.releases || 0, source_commit: commit || null, exported_at: now() };
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-export-'));
    try {
      // Refused before anything is written, when the repository cannot take it.
      { const t = targetProblem({ target: opt.to.trim(), projectDir, product: ctx.slug, edition: setup.edition, release: marker.release }); if (t.problem) refuse(t.problem); }
      const tested = path.join(tmp, 'tested');
      const copy = copySetup(ctx, setup, tested, null);
      const r = runProduct(tested, copy.plan.setup_command, copy.plan.test_command);
      if (!r.ok) refuse(`The tests fail in a copy of exactly this edition, so it is not exported: ${runLine(r)}\n${COPY_HINT}`);
      // What leaves is a fresh copy: nothing a test run left behind goes with it.
      const clean = path.join(tmp, 'clean');
      copySetup(ctx, setup, clean, marker);
      const record = { at: marker.exported_at, by: opt.by, words: opt.words.trim(), edition: setup.edition, extensions: setup.extensions, release: marker.release, source_commit: commit || null, files: copy.files, how };
      const d = deliver({ target: opt.to.trim(), projectDir, source: clean, product: ctx.slug, edition: setup.edition, release: marker.release, title: `${marker.name}, ${setup.label}, release ${marker.release}${commit ? ` (from ${commit})` : ''}` });
      if (!d.ok) refuse(d.line);
      console.log(`${setup.label}, release ${marker.release}, tests passed in a copy. ${d.line}`);
      if (d.same) return;
      Object.assign(record, { how: d.kind, target: opt.to.trim(), sha: d.sha || null, pushed: Boolean(d.pushed) });
      const file = path.join(ctx.solutionDir, EXPORTS_FILE);
      let all = [];
      try { all = readJson(file); } catch { /* the first export */ }
      writeJson(file, [...(Array.isArray(all) ? all : []), record]);
      delete ctx.state.export_shown;
      log(ctx.state, 'exported', 'build', `${opt.by}: ${setup.label}, to the ${d.kind} ${opt.to.trim()}`);
      if (allowed) takeoverEntry(ctx.rootDir, { kind: 'done', slug: ctx.slug, stage: 'build', text: `Exported ${setup.label}, release ${marker.release}, to the ${d.kind} ${opt.to.trim()}`, why: `Allowed by ${allowed.by_choice ? `their choice of ${allowed.words}` : 'name'} in the message that started the takeover: "${allowed.words}"` });
      saveState(ctx.solutionDir, ctx.state);
      checkpoint(ctx, 'export recorded');
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  },

  // An edition as its file stands now, on the user's word.
  edition({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    const id = String(pos[1] || '').toLowerCase();
    if (!ctx.state || !id) refuse('Usage: edition <slug> <name> --by NAME --words "their reply"   (records the edition as its file stands, on the user\'s word)');
    if (id === BASE) refuse(`"${BASE_NAME}" is the core alone, in every product. It has no file and nothing to decide.`);
    const r = readEdition(ctx.solutionDir, id, loadSpec(ctx.solutionDir));
    if (r.problems.length) refuse(`Edition "${id}" cannot be recorded as it stands:\n- ${r.problems.join('\n- ')}`);
    if (editionAgreed(ctx, id)) { console.log(`Edition "${r.edition.name}" is already recorded as it stands, on ${ctx.state.editions[id].by}'s word.`); return; }
    const stand = forUser(ctx, opt, `decide what edition "${id}" holds for the user`);
    if (stand) { opt.by = stand.by; opt.words = `(decided for ${stand.tk.by} during takeover ${stand.tk.n}: ${stand.why})`; takeoverEntry(ctx.rootDir, { kind: 'choice', slug: ctx.slug, stage: 'build', text: `Edition "${r.edition.name}" holds: ${r.edition.extensions.join(', ') || 'no extension'}; ${Object.keys(r.edition.settings).length} setting(s) of its own`, why: stand.why }); }
    if (typeof opt.by !== 'string' || typeof opt.words !== 'string' || !opt.words.trim()) refuse('What an edition holds is the user\'s decision: --by <name> --words "<their reply>" (or --message <number>).');
    requireHooks(ctx);
    const quoted = stand ? { turn: stand.tk.turn } : requireUserWords(ctx, opt, null, 'decide what this edition holds');
    ctx.state.editions = { ...(ctx.state.editions || {}), [id]: { digest: editionDigest(ctx.solutionDir, id), by: opt.by, words: opt.words.trim(), at: now(), ...(quoted ? { message_turn: quoted.turn } : { unchecked: true }) } };
    log(ctx.state, 'edition', 'build', `${opt.by}: "${opt.words.trim().slice(0, 300)}" (${id}: ${r.edition.extensions.join(', ') || 'no extension'}; ${Object.keys(r.edition.settings).length} setting(s) of its own)`);
    saveState(ctx.solutionDir, ctx.state);
    checkpoint(ctx, `edition ${id} recorded on the user's word`);
    const build = ctx.state.stages.build;
    const built = build && build.status === 'confirmed' && stageValidity(ctx.rootDir, ctx.solutionDir, ctx.state, stageIndex('build')).valid;
    console.log(`Edition "${r.edition.name}" is recorded as it stands: ${r.edition.extensions.length ? `extensions ${r.edition.extensions.join(', ')}` : 'no extension'}, ${Object.keys(r.edition.settings).length} setting(s) of its own. ${built ? `It has not been tested yet. Run now: prove ${ctx.slug}` : 'It is tested with the build: the orchestrator runs every edition in a copy of its own before the build can be confirmed.'}`);
  },

  // The user's latest messages, with the numbers a decision can be given by.
  messages({ opt }) {
    const ctx = context(opt, null);
    const trusted = trustedMessages(ctx.rootDir);
    if (trusted === null) { console.log('No message of the user is on record in this workspace: the hooks have not run here.'); return; }
    if (trusted.problem) { console.log('The record of the user\'s messages was signed on another machine and cannot be checked here. Their next message starts a record that can.'); return; }
    const n = Math.max(1, Math.min(50, parseInt(opt.last || '', 10) || 8));
    const list = trusted.messages.slice(-n);
    if (opt.json) { console.log(JSON.stringify(list.map((m) => ({ message: m.turn, at: m.at, text: m.text })), null, 2)); return; }
    if (!list.length) { console.log('No message of the user is on record yet.'); return; }
    for (const m of list) console.log(`message ${m.turn}, ${String(m.at).slice(0, 16).replace('T', ' ')} UTC${m.arrived ? ' (passed on to this session later)' : ''}: ${m.text.trim().replace(/\s+/g, ' ').slice(0, 400)}${m.text.trim().length > 400 ? '…' : ''}`);
    console.log('A decision of theirs is recorded by quoting it (--words "...") or by its number (--message <n>).');
  },

  // The user's own words, copied by the orchestrator to where they belong.
  quote({ pos, opt }) {
    const n = opt.message;
    const only = opt.only;
    delete opt.message;
    const ctx = context(opt, pos[0]);
    const usage = 'quote <slug> --message <the number of their message> --to <notes/<file>.md | goal | AS-01 | brand.<fact>> [--only "<the part of it that says it>"]';
    if (!ctx.state || typeof opt.to !== 'string' || n === undefined) refuse(`Usage: ${usage}   (see the numbers with: messages)`);
    const o = { message: n };
    wordsByNumber(ctx.rootDir, o);
    const message = trustedMessages(ctx.rootDir).messages.find((m) => m.turn === o.message_turn);
    let words = message.text.trim();
    if (only !== undefined) {
      words = typeof only === 'string' ? asTyped(message.text, only) : null;
      if (!words) refuse(`Message ${n} does not hold "${String(only).slice(0, 120)}". --only names a part of that message, word for word; the orchestrator then copies it as they typed it.`);
    }
    const to = opt.to.trim();
    if (/^notes\//.test(to)) {
      const rel = writeNote(ctx, to, typeof opt.title === 'string' && opt.title.trim() ? opt.title.trim().replace(/\s+/g, ' ') : `What the user wrote`, message, words);
      saveState(ctx.solutionDir, ctx.state);
      checkpoint(ctx, `the user's words copied into ${rel}`);
      console.log(`Copied into ${rel}, as they typed it.`);
      return;
    }
    const one = words.replace(/\s+/g, ' ');
    const open = firstOpenStage(ctx.rootDir, ctx.solutionDir, ctx.state);
    const brand = /^brand\.([\w-]+)$/.exec(to);
    let file;
    let data;
    let what;
    if (brand) {
      const part = PART_NAMES.find((p) => { const m = readManifest(partDir(ctx.solutionDir, p), p); return m && m.brand && m.brand[brand[1]]; });
      if (!part) refuse(`No brand fact "${brand[1]}" stands in the design system of ${ctx.slug} yet.`);
      if (!open || partOfStage(open.id) !== part || ctx.state.stages[open.id].status !== 'in_progress') refuse(`The brand fact "${brand[1]}" is written while its phase is being worked on, and it is not.`);
      file = path.join(partDir(ctx.solutionDir, part), SYSTEM_PARTS[part].manifest);
      data = readJson(file);
      what = data.brand[brand[1]];
    } else {
      if (!open || !['spec', 'process-found'].includes(open.id) || ctx.state.stages[open.id].status !== 'in_progress') refuse(`The spec is written while its phase is being worked on, and it is not. To begin it: next ${ctx.slug}`);
      file = path.join(ctx.solutionDir, 'spec.json');
      data = loadSpec(ctx.solutionDir);
      what = to === 'goal' ? data.goal : (Array.isArray(data.assumptions) ? data.assumptions : []).find((a) => a && a.id === to);
      if (!what) refuse(`"${to}" is neither "goal" nor an assumption of the spec. Usage: ${usage}`);
    }
    what.confirmed_words = one;
    if (to !== 'goal') what.confirmed = true;
    delete what.takeover;
    writeJson(file, data);
    checkpoint(ctx, `the user's words recorded for ${to}`);
    console.log(`Recorded for ${to}, as they typed it: "${one.slice(0, 300)}"`);
  },

  // The user has one of their messages taken out of what the project keeps.
  strike({ pos, opt }) {
    const ctx = context(opt, null);
    const n = Number(pos[0]);
    if (!Number.isInteger(n) || n < 1) refuse('Usage: strike <the number of the message> --by NAME --words "their request"   (see the numbers with: messages)');
    if (typeof opt.by !== 'string' || typeof opt.words !== 'string' || !opt.words.trim()) refuse('Taking a message out is the user\'s decision: --by <name> --words "<their request>" (or --message <number>).');
    requireHooks(ctx);
    requireUserWords(ctx, opt, null, 'ask for this');
    const dir = path.join(ctx.rootDir, WORDS_DIRNAME);
    const heading = new RegExp(`^## [^\\n]*\\bmessage ${n}[ \\t]*$`, 'm');
    let done = null;
    for (const file of listFiles(dir)) {
      const text = fs.readFileSync(file, 'utf8');
      const at = text.search(heading);
      if (at < 0) continue;
      const bodyStart = text.indexOf('\n', at) + 1;
      const next = text.slice(bodyStart).search(/^## /m);
      const end = next < 0 ? text.length : bodyStart + next;
      fs.writeFileSync(file, `${text.slice(0, bodyStart)}\n(Taken out on ${now().slice(0, 10)} at the user's request.)\n${next < 0 ? '' : '\n'}${text.slice(end)}`);
      done = file;
      break;
    }
    // The signed record keeps the number and the time, without the words.
    const record = path.join(ctx.rootDir, MESSAGES_FILE);
    const list = readMessages(ctx.rootDir);
    if (list && list.some((m) => m.turn === n)) { writeFileAtomic(record, JSON.stringify(list.map((m) => (m.turn === n ? { turn: m.turn, at: m.at, text: '', struck: true } : m)), null, 2)); done = done || record; }
    if (!done) refuse(`No message ${n} is kept in ${path.basename(ctx.rootDir)}/${WORDS_DIRNAME}/. See the numbers with: messages`);
    console.log(`Message ${n} is taken out of ${path.basename(ctx.rootDir)}/${WORDS_DIRNAME}/ and of the record. Tell the user two things plainly: a confirmation that quoted it stands, with the words it quoted; and the earlier saves in the repository's history still hold the message, because the workshop never rewrites history. Removing it from the history is a step for whoever administers the repository.`);
    const repo = openRepo(ctx.rootDir);
    if (repo && !switchedOff('ATELIER_COMMIT')) {
      const rel = repo.rel(dir);
      if (repo.git(['add', '-A', '--', rel]).status === 0) { const saved = commitAndPush(ctx.rootDir, repo, [rel], `A message taken out at the user's request (message ${n})`, 'Removed by Atelier at the user\'s word.'); if (saved.line) console.log(saved.line); }
    }
  },

  // The check of the user's words against their messages, for this project.
  unchecked({ pos, opt }) {
    const ctx = context(opt, null);
    const now_ = readWorkspace(ctx.rootDir);
    if (!pos[0]) { console.log(now_.unchecked ? `The check is switched OFF for this project since ${String(now_.unchecked.at).slice(0, 10)}: where no hook runs, the user's words are recorded as given and marked "not checked". To switch it on again: unchecked off` : 'The check is on: nothing is recorded in the user\'s name unless it is in a message of theirs.'); return; }
    if (pos[0] !== 'on' && pos[0] !== 'off') refuse('Usage: unchecked [on|off]. "on" lets the workshop record the user\'s words without checking them, where no hook runs. Only the user decides that.');
    if (pos[0] === 'off') { delete now_.unchecked; writeJson(path.join(ctx.rootDir, WORKSPACE_FILE), now_); console.log('The check is on again: nothing is recorded in the user\'s name unless it is in a message of theirs.'); return; }
    if (readTurn(ctx.rootDir) !== null || readMessages(ctx.rootDir) !== null) refuse('The hooks run in this workspace, so the user\'s words are checked and the check cannot be switched off. If a command was refused, read why: their next message usually settles it.');
    writeJson(path.join(ctx.rootDir, WORKSPACE_FILE), { ...now_, unchecked: { at: now(), note: typeof opt.note === 'string' ? opt.note : '' } });
    console.log('The check is switched OFF for this project. No hook runs here, so from now on the workshop records what it is given as the user\'s words without checking it, and marks every such confirmation "not checked", in the status and on the review pages. This is the user\'s decision alone: if they did not ask for it in their own words, switch it on again now (unchecked off) and tell them.');
  },

  // The user says that a state file changed outside the orchestrator is right.
  'accept-state'({ pos, opt }) {
    const rootDir = workspaceRoot(opt);
    const slug = pos[0];
    if (!rootDir || !slug || !/^[a-z0-9][a-z0-9-]*$/.test(slug)) refuse('Usage: accept-state <slug> --by NAME --words "their reply"');
    wordsByNumber(rootDir, opt);
    const solutionDir = path.join(rootDir, slug);
    const state = loadState(solutionDir, { verify: false });
    if (!state) refuse(`No solution "${slug}" in ${rootDir}.`);
    if (!Array.isArray(state.accepted_words)) state.accepted_words = [];
    const ctx = { rootDir, solutionDir, state, slug };
    if (typeof opt.by !== 'string' || typeof opt.words !== 'string' || !opt.words.trim()) refuse('Taking a state file that something else changed is the user\'s decision: --by <name> --words "<their reply>" (or --message <number>).');
    requireHooks(ctx);
    requireUserWords(ctx, opt, null, 'decide this');
    log(state, 'state-accepted', idsOf(state)[0], `${opt.by}: "${opt.words.trim().slice(0, 300)}"`);
    saveState(solutionDir, state);
    console.log(`The state file of ${slug} is taken as it stands, on ${opt.by}'s word, and signed again. Run: status ${slug}`);
  },

  generate({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    const open = firstOpenStage(ctx.rootDir, ctx.solutionDir, ctx.state);
    const st = open ? ctx.state.stages[open.id] : null;
    if (!open || !['prototype', 'build'].includes(open.id) || st.status !== 'in_progress') refuse('"generate" writes the tokens and the component styles into the prototype, and the tokens, the component styles, the message wording and the settings into the code. It runs while the prototype phase or the build phase is in progress. Every hand-in writes them too, so nobody has to remember to.');
    const files = generatedFiles(ctx, open.id);
    if (!files.length) refuse(open.id === 'prototype' ? 'Nothing is generated for this prototype: it is not made of pages that open in a browser, so it reads the tokens of the design system itself (design/visual/system/tokens.json).' : 'The build plan names no tokens_path, messages_path or settings_path, so there is nothing to generate.');
    const wrote = writeGenerated(ctx, open.id);
    for (const label of wrote) console.log(`Wrote ${label}`);
    if (!wrote.length) console.log('Every generated file is already what the design system, the message wording and the settings produce.');
  },

  restore({ pos, opt }) {
    // The progress record itself, from the last save on the server.
    if (pos[1] === 'state') {
      const { rootDir } = context(opt, null);
      const dir = path.join(rootDir, pos[0]);
      if (!/^[a-z0-9][a-z0-9-]*$/.test(pos[0]) || !exists(path.join(dir, 'state.json'))) refuse(`No solution "${pos[0]}" in ${rootDir}.`);
      if (signedHere(dir)) refuse(`This machine wrote the progress record of ${pos[0]} itself and checks it by its own signature. If a command says that the signature does not hold, do what that message says.`);
      const c = takeSaved(rootDir, dir);
      if (!c) refuse(`The progress record of ${pos[0]} is the last saved one already, or there is no saved one to take. Nothing was changed.`);
      console.log(`The progress record of ${pos[0]} is the last saved one again (${c.where}). What stood here is kept beside it, in state.json.bak. Tell the user what was found. Next: status ${pos[0]}`);
      return;
    }
    const ctx = context(opt, pos[0]);
    // Files changed where no work is open: a phase after the open one, or a recorded report.
    const off = untouchedDiff(ctx).find((d) => d.stage === pos[1]);
    if (off) {
      const done = restoreUntouched(ctx, off);
      if (done.lost.length) refuse(`These could not be put back, because the kept copy is gone or was changed too: ${done.lost.join(', ')}. Put them back from version control (the orchestrator saves after every step), or, if the user says they are right as they stand: accept-files ${ctx.slug} --by <name> --words "<their own words>".`);
      log(ctx.state, 'restored', off.stage === 'reports' ? null : off.stage, `put back ${done.back.length}, removed ${done.removed.length}`);
      saveState(ctx.solutionDir, ctx.state);
      const list = (label, items) => (items.length ? ` ${label}: ${items.join(', ')}.` : '');
      console.log(`${off.stage === 'reports' ? 'The recorded reports are' : `The files of phase "${off.stage}" are`} as the orchestrator last saw them again.${list('Put back', done.back)}${list('Removed', done.removed)}`);
      return;
    }
    if (pos[1] === 'reports') refuse('No recorded report has changed, so there is nothing to restore.');
    const stage = requireStage(ctx, pos[1]);
    const open = firstOpenStage(ctx.rootDir, ctx.solutionDir, ctx.state);
    if (!open || open.id !== stage.id || open.reason !== 'drift') refuse(`Stage "${stage.id}" of ${ctx.slug} has not changed since the user confirmed it, so there is nothing to restore.`);
    const diff = lockDiff(ctx.rootDir, ctx.solutionDir, stage.id);
    if (!diff) refuse(`No copy of stage "${stage.id}" as confirmed was kept (it was confirmed before the orchestrator kept one). Put the files back from version control, or run: reopen ${ctx.slug} ${stage.id} --reason "..."`);
    const kept = path.join(lockDir(ctx.solutionDir, stage.id), 'files');
    for (const rel of diff.added) fs.rmSync(path.join(diff.base, rel), { force: true });
    for (const rel of [...diff.changed, ...diff.removed]) {
      const to = path.join(diff.base, rel);
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.copyFileSync(path.join(kept, rel), to);
    }
    if (!stageValidity(ctx.rootDir, ctx.solutionDir, ctx.state, stageIndex(stage.id)).valid) refuse(`The files of stage "${stage.id}" were put back from the kept copy, but the stage still does not match what the user confirmed. Run: reopen ${ctx.slug} ${stage.id} --reason "..."`);
    log(ctx.state, 'restored', stage.id, `changed ${diff.changed.length}, added ${diff.added.length}, removed ${diff.removed.length}`);
    saveState(ctx.solutionDir, ctx.state);
    checkpoint(ctx, `phase ${stageIndex(stage.id) + 1} ${stage.id} put back as confirmed`);
    const list = (label, items) => (items.length ? ` ${label}: ${items.join(', ')}.` : '');
    console.log(`Stage "${stage.id}" is as the user confirmed it again.${list('Put back', [...diff.changed, ...diff.removed])}${list('Removed', diff.added)}`);
  },

  // The user says the files that changed where no work is open are right as
  // they stand. Their own words are kept, and work goes on from those files.
  'accept-files'({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    const diff = untouchedDiff(ctx);
    if (!diff.length) refuse(`No file of ${ctx.slug} changed where no work is open, so there is nothing to accept.`);
    if (typeof opt.by !== 'string' || !opt.by.trim() || typeof opt.words !== 'string' || !opt.words.trim()) refuse(`Accepting changed files records who said so and their own words: accept-files ${ctx.slug} --by <name> --words "<their own words>".`);
    requireHooks(ctx);
    requireUserWords(ctx, opt, null, 'accept these files');
    const names = diff.map((d) => `${d.stage}: ${[...d.added, ...d.changed, ...d.removed].join(', ')}`).join(' | ');
    log(ctx.state, 'files-accepted', null, `${opt.by}: "${opt.words.trim()}" (${names})`);
    settleUntouched(ctx, { accept: true });
    saveState(ctx.solutionDir, ctx.state);
    checkpoint(ctx, 'changed files accepted by the user');
    console.log(`Accepted on ${opt.by}'s word. Work goes on from the files as they stand: ${names}`);
  },

  // What the product cost so far and which checks found something. It is read
  // by the person who decides; no command skips a check because of it.
  costs({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    if (!ctx.state) refuse('Usage: costs <slug> [--json]');
    const sum = sumCosts(readCosts(ctx.solutionDir));
    let size = null;
    try {
      const spec = loadSpec(ctx.solutionDir);
      const plan = loadBuildPlan(ctx.solutionDir) || {};
      size = { ids_in_the_spec: Object.values(specIds(spec)).flat().length, slices: Array.isArray(plan.slices) ? plan.slices.length : 0 };
    } catch (e) { if (!(e instanceof Refusal)) throw e; }
    if (opt.json) { console.log(JSON.stringify({ solution: ctx.slug, size, ...sum }, null, 2)); return; }
    if (!sum.since) { console.log(`Nothing is counted for ${ctx.slug} yet. Every agent run that is handed in, and every check the orchestrator makes, is counted from its next hand-in on.`); return; }
    console.log(`${ctx.state.name}: ${sum.agent_runs} agent run(s) handed in since ${sum.since.slice(0, 10)}${size ? `, for a product of ${size.ids_in_the_spec} id(s) in the spec and ${size.slices} slice(s)` : ''}.`);
    const levels = (x) => ['blocking', 'major', 'minor'].filter((k) => x[k]).map((k) => `${x[k]} ${k}`).join(', ') || 'nothing';
    console.log('By phase:');
    for (const p of sum.phases) console.log(`  ${p.phase}: ${p.makers} run(s) that made something, ${p.checkers} that checked it and found ${levels(p)}; ${p.code_checks} check(s) by code, ${p.code_found} of them found something`);
    if (sum.checkers.length) console.log('Who checked, and what came of it:');
    for (const c of sum.checkers) console.log(`  ${roleTitle(c.agent)} at ${c.phase}: ${c.runs} run(s), sent the work back ${c.sent_back} time(s), found ${levels(c)}`);
    if (sum.code_checks.length) console.log('What the orchestrator checked by code:');
    for (const c of sum.code_checks) console.log(`  ${c.check}: ran ${c.ran} time(s), found something ${c.found_something} time(s)`);
    if (sum.unread) console.log(`${sum.unread} line(s) of ${COSTS_FILE} cannot be read and are not counted.`);
    console.log('Not counted: an agent that handed nothing in, a report that had to be written again, and the tokens used. A check that found nothing here may still find something in the next product: nothing is skipped because of these numbers.');
  },

  questions({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    const list = ctx.state.questions || [];
    if (opt.json) { console.log(JSON.stringify(list, null, 2)); return; }
    if (!list.length) { console.log('No domain question has been raised.'); return; }
    for (const q of list) {
      const end = q.status === 'answered' ? `answered by ${q.by}: "${q.words}"` : q.status === 'decided' ? `decided for the user in takeover ${q.takeover.n} (${q.takeover.kind}): "${q.words}", because ${q.takeover.why}` : q.status === 'settled' ? `needed no answer from the user: ${q.reason}` : 'OPEN';
      console.log(`${q.id} ${end}\n  from ${q.from} at ${q.stage}, round ${q.round} (${q.report})\n  ${q.text}`);
    }
  },

  answer({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    const q = (ctx.state.questions || []).find((x) => x.id === pos[1]);
    if (!q) refuse(`No domain question "${pos[1]}" in ${ctx.slug}. See: questions ${ctx.slug}`);
    if (q.status !== 'open') refuse(`${q.id} is already closed.`);
    if (opt.settled !== undefined) {
      // A point that seems to need nothing from the user. Whoever proposes
      // that does not decide it: the Domain Expert does. The reason is kept
      // and shown to the user when the stage is presented.
      if (typeof opt.settled !== 'string' || opt.settled.trim().length < MIN_REASON_CHARS) refuse(`Closing a question without the user needs its reason, in a sentence the ${roleTitle(QUESTION_CHECKER)} and the user can judge: --settled "<why it needs nothing from them>".`);
      if (q.for_user) refuse(`The ${roleTitle(QUESTION_CHECKER)} has judged ${q.id} already and says it needs the user (${q.for_user.report}). Put it to them, and record their reply with: answer ${ctx.slug} ${q.id} --by <name> --words "<their reply>"`);
      q.proposal = { n: (q.proposal ? q.proposal.n : 0) + 1, why: opt.settled.trim(), at: now() };
      log(ctx.state, 'question-proposed', q.stage, `${q.id} to be closed without the user: ${q.proposal.why}`);
      saveState(ctx.solutionDir, ctx.state);
      checkpoint(ctx, `question ${q.id}: closing it without the user is proposed`);
      console.log(`${q.id} stays open until the ${roleTitle(QUESTION_CHECKER)} agrees.\n${proposalLine(q).replace('<slug>', ctx.slug)}`);
      return;
    } else if (opt.checked) {
      if (!checkSettled(ctx, q)) {
        saveState(ctx.solutionDir, ctx.state);
        checkpoint(ctx, `question ${q.id} goes to the user`);
        console.log(`The ${roleTitle(QUESTION_CHECKER)} does not agree: ${q.id} needs the user. It stays open. Put it to them in plain words, with what ${q.for_user.report} says is at stake, and end your turn.`);
        return;
      }
    } else if (opt.decided !== undefined) {
      // In a takeover the Product Manager answers what the user never said:
      // a preference is decided for them, a fact is assumed with the most
      // cautious answer. Both are shown to them first when they are back.
      const tk = requireTakeover(ctx, `answer ${q.id} for the user`);
      const kind = String(opt.kind || '');
      if (typeof opt.decided !== 'string' || !opt.decided.trim() || !TAKEOVER_KINDS.includes(kind) || String(opt.why || '').trim().length < MIN_REASON_CHARS) refuse(`Deciding a question for the user records the answer, what sort of answer it is, and why: answer ${ctx.slug} ${q.id} --decided "<the answer>" --kind <${TAKEOVER_KINDS.join(' | ')}> --why "<why this answer>" [--touches ${TAKEOVER_TOUCHES.join(',')}]. "choice" is a preference they never stated. "assumption" is a fact they never stated, taken with the most cautious answer and built as a setting where it can be.`);
      const touches = touchesOf(opt);
      q.status = 'decided';
      q.by = `${LEAD_ROLE} for ${tk.by}`;
      q.words = opt.decided.trim();
      q.takeover = { n: tk.n, kind, why: opt.why.trim(), touches };
      q.closed_at = now();
      takeoverEntry(ctx.rootDir, { kind, slug: ctx.slug, stage: q.stage, text: `${q.id}: ${q.text.replace(/\s+/g, ' ').slice(0, 400)} Answer: ${q.words}`, why: opt.why.trim(), touches });
      log(ctx.state, 'question-decided', q.stage, `${q.id} decided for the user in takeover ${tk.n} (${kind}): "${q.words}"`);
    } else {
      let from = null;
      if (typeof opt.by !== 'string' || typeof opt.words !== 'string' || !opt.words.trim()) refuse('An answer records who gave it and their own words: answer <slug> <id> --by <name> --words "<their reply>". For a point that needs nothing from the user: --settled "<why>", and the Domain Expert has to agree.');
      requireHooks(ctx);
      from = requireUserWords(ctx, opt, q.turn, `answer ${q.id}`, q.at);
      q.status = 'answered';
      q.by = opt.by;
      q.words = opt.words.trim();
      q.closed_at = now();
      delete q.proposal;
      if (from) q.note = writeNote(ctx, 'answers.md', `${q.id}, asked by the ${roleTitle(q.from)}: ${q.text.replace(/\s+/g, ' ').slice(0, 300)}`, from, asTyped(from.text, opt.words) || opt.words);
      log(ctx.state, 'question-answered', q.stage, `${q.id} ${opt.by}: "${q.words}"`);
    }
    saveState(ctx.solutionDir, ctx.state);
    checkpoint(ctx, `question ${q.id} closed`);
    const left = openQuestions(ctx.state);
    console.log(`${q.id} is closed.${left.length ? ` Still open: ${left.map((x) => x.id).join(', ')}.` : ' No domain question is open.'}${q.note ? ` The user's words are copied into ${q.note}.` : ''}${q.status === 'answered' ? ' Reopen the spec if the answer changes how the process works.' : ''}`);
  },

  sprint({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    if (!ctx.state) refuse('Usage: sprint <slug> [submit | check --agent <name> --report <file>]');
    if (pos[1] === 'submit') return sprintSubmit(ctx);
    if (pos[1] === 'check') return sprintCheck(ctx, opt);
    if (pos[1]) refuse(`Unknown sprint command "${pos[1]}". Use: sprint ${ctx.slug} submit, or sprint ${ctx.slug} check --agent <name> --report <file>.`);
    const board = sprintBoard(ctx);
    if (opt.json) { console.log(JSON.stringify(board, null, 2)); return; }
    if (!board.total) { console.log('No sprint plan yet: the slices come from the build plan of the architecture.'); return; }
    console.log(`${ctx.state.name}: ${board.passed} of ${board.total} sprints passed.`);
    const label = { pending: 'not started', building: 'being fixed after a failed check', checking: 'built, being checked', passed: 'passed' };
    for (const r of board.rows) console.log(`  ${r.status === 'passed' ? 'x' : r === board.current ? '>' : ' '} ${String(r.n).padStart(2)}. ${r.id} ${r.name}: ${label[r.status] || r.status}${r.round ? `, round ${r.round}` : ''}${r.checks.length ? ` (${r.checks.map((c) => `${c.agent}: ${c.verdict}`).join(', ')})` : ''}`);
  },

  step({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    const usage = `step ${ctx.slug || '<slug>'} [submit | check --agent design-auditor --report <file> | confirm --why "..." | back --why "..." | reopen <step> --why "..."]`;
    if (!ctx.state) refuse(`Usage: ${usage}`);
    if (pos[1] === 'submit') return stepSubmit(ctx);
    if (pos[1] === 'check') return stepChecked(ctx, opt);
    if (pos[1] === 'confirm') return stepDecide(ctx, opt, true);
    if (pos[1] === 'back') return stepDecide(ctx, opt, false);
    if (pos[1] === 'reopen') return stepReopen(ctx, pos[2], opt);
    if (pos[1]) refuse(`Unknown step command "${pos[1]}". Use: ${usage}`);
    const boards = [DIRECTION_STAGE, VISUAL_STAGE].filter((id) => ctx.state.stages[id]).map((id) => ({ stage: id, ...stepBoard(ctx, id) }));
    if (opt.json) { console.log(JSON.stringify(boards, null, 2)); return; }
    if (!boards.some((b) => b.rows.length)) { console.log('This product has no steps of the design system to run.'); return; }
    const label = { open: 'not built yet', submitted: `handed in, waits for the ${roleTitle('design-auditor')}`, checked: `checked, waits for the ${LEAD_ROLE}`, back: 'sent back', changed: 'changed since it was confirmed', confirmed: 'confirmed' };
    for (const b of boards) for (const r of b.rows) console.log(`  ${r.status === 'confirmed' ? 'x' : ' '} ${r.n}. ${r.title} (${phaseName(b.stage)}): ${label[r.status]}${r.round ? `, round ${r.round}` : ''}${r.confirmed ? (r.confirmed.as_published ? `, as published in version ${r.confirmed.as_published}` : `. Why: ${r.confirmed.why}`) : ''}`);
  },

  // The guidebook: every workflow as walks the user can follow, as far as the
  // work has come. With no more words it writes the page and changes nothing.
  guidebook({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    if (!ctx.state) refuse('Usage: guidebook <slug> [record | withdraw <walk> | open <phase> | add <phase>]');
    const sub = pos[1] || 'show';
    if (importing(ctx.state)) refuse(`${ctx.slug} is being imported: an import records the product as it is. Its walks come with the first change made to it.`);
    const g = (ctx.state.guidebook ||= { marks: {} });
    g.marks ||= {};
    if (sub === 'open' || sub === 'add') return catchUp(ctx, sub, pos[2], opt);
    if (!G.hasWalks(ctx.solutionDir)) {
      const spec = guideSpec(ctx);
      refuse(spec && Number(spec.workshop_spec) >= 4 ? `${ctx.slug} has no guidebook yet: its walks are written in phase 1, with the spec (${G.WALKS_FILE}).` : `${ctx.slug} was begun before the guidebook existed, so it has none yet. It can be caught up without opening any phase again, one phase at a time, starting with the walks: guidebook ${ctx.slug} open spec`);
    }
    if (sub === 'show') {
      const page = writeGuidebook(ctx);
      if (!page) refuse(`The guidebook of ${ctx.slug} cannot be made: ${G.readWalks(ctx.solutionDir).problem || 'its spec cannot be read'}`);
      const { lines, short, count } = guideLines(ctx, page.book);
      if (opt.json) { console.log(JSON.stringify({ page: page.rel, walks: page.book.walks.map((w) => ({ id: w.walk.id, name: w.walk.name, workflow: w.workflow.id, kind: w.kind, level: w.level, digest: w.digest })), marks: G.standing(page.book, g.marks).map(({ m, ...rest }) => ({ ...rest, comment: m ? m.comment : undefined })), ten_minutes: short, checked: count }, null, 2)); return; }
      console.log(`Wrote ${page.rel}: the guidebook of ${ctx.state.name || ctx.slug}, ${page.book.walks.length} walk(s), ${count.checked} marked as working by the user as they stand now.`);
      console.log(lines.join('\n'));
      console.log(`Give the user that page: one file they can open anywhere. With ten minutes, the route is ${short.join(', ')}. They mark each walk, press "Copy my results" and paste them into the chat; then: guidebook ${ctx.slug} record`);
      checkpoint(ctx, 'guidebook written');
      return;
    }
    const book = guideBook(ctx);
    if (!book) refuse(`The guidebook of ${ctx.slug} cannot be read: ${G.readWalks(ctx.solutionDir).problem || 'its spec cannot be read'}`);
    if (sub === 'record') {
      // The marks are read from the user's own message, never from what the command says.
      let message;
      const turn = readTurn(ctx.rootDir);
      if (turn === null) {
        if (typeof opt.text !== 'string' || !opt.text.includes(G.RESULTS_OPENING)) refuse(`No hook keeps the user's messages here, so their results are given as they pasted them: --text "<the whole message, which starts with '${G.RESULTS_OPENING}'>".`);
        message = { turn: null, at: now(), text: opt.text };
      } else {
        const trusted = trustedMessages(ctx.rootDir);
        if (trusted === null || trusted.problem) refuse('No message of the user that can be trusted is on record in this workspace, so no result can be recorded in their name. Their next message is kept.');
        message = [...trusted.messages].reverse().find((m) => String(m.text).includes(G.RESULTS_OPENING));
        if (!message) refuse(`Nothing the user wrote holds guidebook results (a message that starts with "${G.RESULTS_OPENING}"). They press "Copy my results" on the guidebook and paste what it copies into the chat. A mark is theirs alone: never write one for them.`);
        if (g.recorded_turn && message.turn <= g.recorded_turn) { console.log(`The user's latest results (message ${message.turn}) are already on record. Nothing new to record.`); return; }
      }
      const results = G.parseResults(message.text);
      if (!results.length) refuse('That message opens like guidebook results and holds no line that can be read as one ("- WK-01 [1a2b3c4d] works"). Ask the user to press "Copy my results" again and paste it whole.');
      const byId = new Map(book.walks.map((w) => [w.walk.id, w]));
      const done = [];
      const old = [];
      for (const r of results) {
        const w = byId.get(r.walk);
        if (!w) { old.push(`${r.walk}: there is no such walk now`); continue; }
        if (w.digest !== r.digest) { old.push(`${r.walk}: it changed after the page they marked it on was made`); continue; }
        g.marks[r.walk] = { mark: r.mark, digest: w.digest, parts: w.parts, level: w.level, ...(r.step ? { step: r.step } : {}), ...(r.comment ? { comment: r.comment } : {}), at: message.at || now(), turn: message.turn };
        done.push(r);
      }
      if (message.turn !== null) g.recorded_turn = message.turn;
      log(ctx.state, 'guidebook-marks', null, `${done.filter((r) => r.mark === 'works').length} works, ${done.filter((r) => r.mark === 'wrong').length} wrong`);
      saveState(ctx.solutionDir, ctx.state);
      const page = writeGuidebook(ctx);
      checkpoint(ctx, 'the user\'s guidebook results recorded');
      const wrong = done.filter((r) => r.mark === 'wrong');
      console.log(`Recorded from the user's own message: ${done.filter((r) => r.mark === 'works').length} walk(s) work, ${wrong.length} wrong.`);
      for (const r of wrong) console.log(`  WRONG ${r.walk}${r.step ? `, step ${r.step}` : ''} (${String(byId.get(r.walk).walk.name).trim()}): "${r.comment || 'no comment given'}"`);
      if (old.length) console.log(`Not recorded, because the guidebook has moved on since their page was made:\n${listed(old)}\nGive them the fresh page${page ? ` (${page.rel})` : ''} and ask them to look at those again.`);
      if (wrong.length) console.log(`Each wrong mark blocks every confirmation until it is put right. Decide which phase the fault belongs to, by what the user wrote: the story is phase 1, the order of the steps phase 3, where things are phase 4, how it looks or responds phases 5 and 6, what the product really does phase 8. If the phase is the one in progress, its maker fixes it; if it is confirmed, reopen it (reopen ${ctx.slug} <stage> --reason "<their words>"). Then the user checks the walk again.`);
      return;
    }
    if (sub === 'withdraw') {
      const id = String(pos[2] || '').toUpperCase();
      const m = g.marks[id];
      if (!m) refuse(`No mark of the user is on record for "${id}".`);
      if (typeof opt.by !== 'string' || typeof opt.words !== 'string' || !opt.words.trim()) refuse('A mark is taken back in the user\'s own words: --by <name> --words "<their reply>".');
      const quoted = requireUserWords(ctx, opt, m.turn, `take back their mark on ${id}`, m.at);
      delete g.marks[id];
      log(ctx.state, 'guidebook-mark-withdrawn', null, `${id} (${m.mark}) by ${opt.by}: "${opt.words.trim()}"${quoted ? '' : ' (not checked)'}`);
      saveState(ctx.solutionDir, ctx.state);
      writeGuidebook(ctx);
      checkpoint(ctx, `the user took back their mark on ${id}`);
      console.log(`The mark on ${id} ("${m.mark}") is taken back, in the user's words.`);
      return;
    }
    refuse('Usage: guidebook <slug> [record | withdraw <walk> --by <name> --words "..." | open <phase> | add <phase>]');
  },

  review({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    if (!ctx.state) refuse('Usage: review <slug> [stage]');
    const ids = pos[1] ? [requireStage(ctx, pos[1]).id] : idsOf(ctx.state).filter((id) => ctx.state.stages[id].status !== 'pending');
    if (!ids.length) { console.log('Nothing to review yet: no phase has started.'); return; }
    for (const id of ids) {
      const page = writeReview(ctx, id);
      console.log(page.rel ? `Wrote ${page.rel}` : page.error);
    }
    checkpoint(ctx, 'review pages written');
  },

  save({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    if (!ctx.state) refuse('Usage: save <slug>');
    if (switchedOff('ATELIER_COMMIT')) { console.log('Saving to git is switched off (ATELIER_COMMIT).'); return; }
    if (!openRepo(ctx.rootDir)) { console.log('Not saved: this project is not a git repository.'); return; }
    const open = firstOpenStage(ctx.rootDir, ctx.solutionDir, ctx.state);
    const line = saveWork(ctx, `${ctx.state.name || ctx.slug}: ${typeof opt.note === 'string' && opt.note.trim() ? opt.note.trim() : 'work in progress'}${open ? ' (not confirmed)' : ''}`, `Saved by Atelier so that no work is lost (solution "${ctx.slug}").`, { quiet: true, withBuild: Boolean(ctx.state.stages.build) && ctx.state.stages.build.status !== 'pending' });
    console.log(line || 'Nothing new to save: git and the remote already hold this work.');
  },

  sync({ opt }) {
    const ctx = context(opt, null);
    const repo = openRepo(ctx.rootDir);
    if (!repo) { console.log('This project is not a git repository, so there is nothing to bring in. The work is in this folder only.'); return; }
    const before = String(repo.git(['rev-parse', '-q', '--verify', 'HEAD']).stdout || '').trim();
    const result = syncWork(ctx.rootDir, repo);
    // A state file that newer saves from the product's branch brought in is
    // another session's: it is taken as git holds it and signed here again.
    const after = String(repo.git(['rev-parse', '-q', '--verify', 'HEAD']).stdout || '').trim();
    if (before && after && before !== after) for (const slug of solutions(ctx.rootDir)) {
      const rel = repo.rel(path.join(ctx.rootDir, slug, 'state.json'));
      const clean = !String(repo.git(['status', '--porcelain', '--', rel]).stdout || '').trim();
      if (clean && repo.git(['diff', '--quiet', before, after, '--', rel]).status !== 0) forgetStateSignature(path.join(ctx.rootDir, slug));
    }
    console.log(result.line);
    if (!result.ok) { process.exitCode = 1; return; }
    const own = currentBranch(repo);
    const branch = productBranch(ctx.rootDir, repo);
    if (own && branch && own !== branch) console.log(`This copy has branch "${own}" checked out. The workshop saves to "${branch}" all the same, so the next session finds the work there.`);
    for (const slug of solutions(ctx.rootDir)) {
      const st = tryState(path.join(ctx.rootDir, slug));
      if (!st) { console.log(`  ${slug}: its state file is damaged. Run: status ${slug}`); continue; }
      const c = { ...ctx, solutionDir: path.join(ctx.rootDir, slug), state: st, slug };
      const open = firstOpenStage(c.rootDir, c.solutionDir, st);
      console.log(`  ${slug}: ${open ? `${phaseName(open.id)}, ${st.stages[open.id].status.replace('_', ' ')}${['in_progress', 'submitted', 'ready'].includes(st.stages[open.id].status) ? ' (work the user has not confirmed yet; it carries on from here)' : ''}` : 'every phase is confirmed'}. Run: next ${slug}`);
    }
  },

  branch({ pos, opt }) {
    const ctx = context(opt, null);
    const repo = openRepo(ctx.rootDir);
    if (pos[0]) {
      if (!/^[A-Za-z0-9][A-Za-z0-9._\/-]*$/.test(pos[0]) || pos[0].includes('..')) refuse(`"${pos[0]}" is not a branch name.`);
      writeJson(path.join(ctx.rootDir, WORKSPACE_FILE), { ...readWorkspace(ctx.rootDir), branch: pos[0] });
      console.log(`Every session of this workspace now saves to branch "${pos[0]}". Run "sync" at the start of a session to bring that branch in.`);
      return;
    }
    const branch = repo ? productBranch(ctx.rootDir, repo) : readWorkspace(ctx.rootDir).branch;
    console.log(branch ? `This workspace saves to branch "${branch}"${repo && currentBranch(repo) && currentBranch(repo) !== branch ? ` (this copy has "${currentBranch(repo)}" checked out)` : ''}. To name another: branch <name>` : 'No branch is set: this project is not a git repository yet.');
  },

  // The Product Manager stands in for the user while they are away.
  takeover({ pos, opt }) {
    const ctx = context(opt, null);
    const { rootDir } = ctx;
    const sub = pos[0] || 'status';
    const s = takeoverStanding(rootDir);
    const usage = `Usage:
  takeover start --by NAME --choice <${Object.keys(TAKEOVER_CHOICES).join(' | ')}> [--instructions "<their instructions, as you understood them>"]
        ${Object.keys(TAKEOVER_WAITS).filter((k) => !NEVER_IN_TAKEOVER.includes(k)).map((k) => `[--allow-${k} "<their words>"]`).join(' ')}
        [--hold "<${CHOICE_LIFTS.custom.join(' | ')}>"]   what their instructions keep for them although Custom Instructions would lift it
        [--leave "<a subject they keep for themselves> | <another>"] [--note-on "<a part they want every change noted in> | <another>"]
  takeover decide <slug> --kind <${TAKEOVER_KINDS.join(' | ')}> --text "<what you decided>" --why "<why>" [--touches ${TAKEOVER_TOUCHES.join(',')}] [--stage <stage>]
  takeover note <slug> --text "<what changed, in a part they asked to have noted>"
  takeover waiting <slug> --what <${Object.keys(TAKEOVER_WAITS).join(' | ')}> --text "<what waits for them, and what is ready>"
  takeover report [--json]     what was decided while they were away, riskiest first, and the page for them
  takeover [status] [--json]   whether a takeover runs, and its limits`;
    if (sub === 'status') {
      if (opt.json) { console.log(JSON.stringify({ running: Boolean(s.active), takeover: s.active, ended: s.record.log.slice(-1)[0] || null, unverifiable: Boolean(s.unverifiable) }, null, 2)); return; }
      if (s.active) { console.log(`Takeover ${s.active.n} is running since ${String(s.active.started_at).slice(0, 16).replace('T', ' ')} UTC, for ${s.active.by} (${choiceName(s.active.choice)}). It ends with their next message.${takeoverNote(ctx, s.active)}`); return; }
      if (s.unverifiable) { console.log('A takeover is on record, but the record of the user\'s messages cannot be checked on this machine, so it gives no authority here. Their next message ends it and starts a record that can be checked.'); return; }
      const last = s.record.log.slice(-1)[0];
      // Asked before a takeover starts, while the user is still there to act on it.
      reachLines(keysInReach(path.dirname(rootDir), rootDir)).forEach((l) => console.log(l));
      console.log(last ? `No takeover is running. Takeover ${last.n} ended on ${String(last.ended_at).slice(0, 16).replace('T', ' ')} UTC, when ${last.by} wrote again. What it decided: takeover report` : 'No takeover is running, and none has run in this workspace.');
      return;
    }
    if (sub === 'start') {
      if (s.active) refuse(`Takeover ${s.active.n} is already running. It ends with the user's next message.`);
      if (typeof opt.by !== 'string' || !opt.by.trim()) refuse(usage);
      const choice = String(opt.choice || '');
      if (!TAKEOVER_CHOICES[choice]) refuse(`--choice says what the user picked: ${Object.entries(TAKEOVER_CHOICES).map(([k, v]) => `"${k}" for ${v}`).join(', ')}.\n${usage}`);
      const turn = readTurn(rootDir);
      const trusted = trustedMessages(rootDir);
      if (turn === null || trusted === null) refuse('A takeover starts on the user\'s own message and ends with their next one. No message of theirs is on record in this workspace, because the plugin\'s hooks do not run here, so nothing could tell when they are back. A takeover cannot be started. Tell them plainly.');
      if (trusted.problem) refuse('The record of the user\'s messages cannot be checked on this machine, so nothing shows that they asked for a takeover. Tell them where things stand and end your turn: their next message is signed with a new key, and they can ask again.');
      const recent = trusted.messages.filter((m) => m.turn > turn - TAKEOVER_START_MESSAGES && m.text.trim());
      const asks = (m) => /(^| )take ?over( |$)/.test(plainWords(m.text));
      // The first of them that asks: what they wrote after it (their pick, their
      // instructions) belongs to the same request, also when it says "take over" again.
      const asked = recent.find(asks);
      if (!asked) refuse(`A takeover starts only when the user asks for one. None of their last ${TAKEOVER_START_MESSAGES} messages does (see: messages). If they asked earlier and wrote about something else since, they are here: ask them.`);
      const start = trusted.messages.filter((m) => m.turn >= asked.turn);
      const says = (m, words) => ` ${plainWords(m.text)} `.includes(` ${words} `);
      const picks = start.filter((m) => m.turn > asked.turn).map((m) => (Object.keys(TAKEOVER_CHOICES).find((k) => says(m, plainWords(TAKEOVER_CHOICES[k]))) || null)).filter(Boolean);
      const picked = picks.length ? picks[picks.length - 1] : null;
      if (picked && picked !== choice) refuse(`The user picked "${TAKEOVER_CHOICES[picked]}" (see: messages), not what this command says. Start with --choice ${picked}.`);
      // Full Permissions lifts what would wait for them, so it rests on a message of theirs that says it.
      if (CHOICE_LIFTS[choice].length && !picked) refuse(`${TAKEOVER_CHOICES[choice]} lets you export, put the product online and change data and files that git holds no copy of, so it starts only on a message of the user that holds those two words: their pick on the card, or the words typed. None does (see: messages). Where the choice was made on a popup that leaves no message, ask them to type "${TAKEOVER_CHOICES[choice]}", or start with --choice restricted.`);
      const instructions = typeof opt.instructions === 'string' ? opt.instructions.trim() : '';
      const split = (v) => (typeof v === 'string' ? v.split('|').map((x) => x.trim()).filter(Boolean) : []);
      const allow = [];
      for (const key of Object.keys(TAKEOVER_WAITS)) {
        const words = opt[`allow-${key}`];
        if (words === undefined) continue;
        if (NEVER_IN_TAKEOVER.includes(key)) refuse(`Nothing allows ${TAKEOVER_WAITS[key]} while a takeover runs, whatever the user chose or wrote: it is what lets everything else be undone. If they asked for it, it waits for them: they do it themselves, or ask for it once they are back.`);
        if (typeof words !== 'string' || !words.trim() || !findQuoted(start, words, null)) refuse(`--allow-${key} quotes the user's own words, from the message(s) that started this takeover, that allow ${TAKEOVER_WAITS[key]}. ${typeof words === 'string' && words.trim() ? `"${words.trim().slice(0, 120)}" is not in them.` : 'It names no words.'} Only what they name is allowed: a general "do whatever you need" allows none of them. If they did not name it, it waits for them.`);
        allow.push({ what: key, words: words.trim() });
      }
      const leave = split(opt.leave);
      const noteOn = split(opt['note-on']);
      const hold = split(opt.hold);
      const lifts = CHOICE_LIFTS[choice];
      for (const k of hold) if (!CHOICE_LIFTS.custom.includes(k)) refuse(`--hold names what the user's instructions keep for them although ${TAKEOVER_CHOICES.custom} would lift it: ${CHOICE_LIFTS.custom.join(' | ')}. "${k}" is not one of them.`);
      const lifted = allow.filter((x) => lifts.includes(x.what)).map((x) => `--allow-${x.what}`);
      if (lifted.length) refuse(`${TAKEOVER_CHOICES[choice]} already lifts ${lifts.map((k) => TAKEOVER_WAITS[k]).join('; ')}, so ${lifted.join(', ')} adds nothing. Leave it out.`);
      const never = Object.keys(TAKEOVER_WAITS).filter((k) => !CHOICE_LIFTS.full.includes(k) && !NEVER_IN_TAKEOVER.includes(k)).map((k) => `--allow-${k}`).join(', ');
      if (choice !== 'custom' && (instructions || leave.length || noteOn.length || hold.length || allow.some((x) => CHOICE_LIFTS.full.includes(x.what)))) refuse(`${TAKEOVER_CHOICES[choice]} is the takeover as it stands. Instructions, a subject to leave, a part to note, something to hold back or to allow belong to ${TAKEOVER_CHOICES.custom}: start with --choice custom if that is what they picked. The only thing added to this choice is what no choice lifts and they named in their own words: ${never}.`);
      if (choice === 'custom' && !instructions) refuse(`${TAKEOVER_CHOICES.custom} is offered only when the user wrote instructions with their request, and it needs them: --instructions "<their instructions, as you understood them>". If they wrote none, the choice is between ${TAKEOVER_CHOICES.full} and ${TAKEOVER_CHOICES.restricted}.`);
      // Before anything is decided for them: git holds the work as they left
      // it, and the files it holds no copy of are listed as they stand.
      const n = s.record.n + 1;
      let unsaved;
      try {
        const saved = saveAsLeft(rootDir, n);
        unsaved = { count: startList(rootDir, n).length, saved };
      } catch (e) { unsaved = { failed: String((e && (e.code || e.message)) || e).slice(0, 160) }; }
      const record = { n, by: opt.by.trim(), started_at: now(), turn, asked_turn: asked.turn, choice, choice_checked: Boolean(picked), instructions, allow, hold, leave, note_on: noteOn, unsaved, keys: keysInReach(path.dirname(rootDir), rootDir).filter((k) => k.kind !== 'other'), entries: [] };
      writeTakeover(rootDir, { n: record.n, active: record, log: s.record.log });
      for (const slug of solutions(rootDir)) { const dir = path.join(rootDir, slug); const st = tryState(dir); if (st) { log(st, 'takeover-started', idsOf(st)[0], `takeover ${record.n} for ${record.by} (${choice})`); saveState(dir, st); } }
      console.log(`Takeover ${record.n} has started, for ${record.by}, on their message ${asked.turn}${picked ? '' : ' (their choice on the popup is recorded as you gave it: no message of theirs holds it)'}. It ends with their next message.${takeoverNote(ctx, record)}`);
      if (unsaved.saved) console.log(unsaved.saved);
      reachLines(record.keys).forEach((l) => console.log(l));
      const eyes = browserNote();
      if (eyes) console.log(`${eyes} Tell the user before they leave: the work would stop there without them.`);
      if (leave.length) console.log('Say to them now, in one or two plain sentences, how far the work can get with those subjects left open: a phase that cannot be finished without one of them waits for them.');
      console.log('Carry on: run next <slug> and do what it says, phase after phase, to the end.');
      return;
    }
    if (sub === 'report') {
      const tk = s.active || s.record.log.slice(-1)[0];
      if (!tk) refuse('No takeover has run in this workspace, so there is nothing to report.');
      const data = awayData(rootDir, tk);
      const file = path.join(rootDir, AWAY_PAGE);
      writeFileAtomic(file, renderAway(data));
      const rel = path.relative(path.dirname(rootDir), file).split(path.sep).join('/');
      if (opt.json) { console.log(JSON.stringify({ page: rel, ...data }, null, 2)); return; }
      const line = (e) => `  - ${e.slug ? `[${e.slug}] ` : ''}${e.text}${(e.touches || []).length ? ` (bears on: ${e.touches.join(', ')})` : ''}${e.why ? `\n    Why: ${e.why}` : ''}`;
      const part = (title, list) => { if (list.length) { console.log(`${title}:`); list.forEach((e) => console.log(line(e))); } };
      console.log(`While ${tk.by} was away: takeover ${tk.n}, ${s.active ? 'still running' : `ended ${String(tk.ended_at).slice(0, 16).replace('T', ' ')} UTC`}. In this order, riskiest first:`);
      part('1. The goal chosen for them', data.goals.map((g) => ({ slug: g.slug, text: g.text, why: g.why })));
      part('2. Assumptions that bear on money, law, safety or personal data', data.sensitive);
      part('3. Other assumptions (facts they never stated, taken with the most cautious answer)', data.assumptions);
      part('4. Choices (preferences they never stated, decided for them)', data.choices);
      part('5. Phases confirmed for them, and why they would say yes', data.phases.map((p) => ({ slug: p.slug, text: `${p.title}${p.endorsed ? ` (kept by ${p.endorsed.by})` : ''}`, why: p.why })));
      part('6. What they asked to have noted', data.notes);
      part('Waiting for them', data.waiting);
      part('Done because they allowed it', data.done);
      console.log(unsavedLines(data.unsaved));
      part('Phases the auditors keep sending back, not confirmed', data.failing.map((x) => ({ slug: x.slug, text: `${x.title}, round ${x.round}: ${x.summary}` })));
      part('Questions left open for them', data.open.map((q) => ({ slug: q.slug, text: `${q.id}: ${q.text.replace(/\s+/g, ' ').slice(0, 300)}` })));
      console.log(`The page for them: ${rel} (one file that opens anywhere). ${s.active ? 'It is written again each time this command runs.' : 'Give it to them before anything else, with the list above in plain words. For each phase confirmed for them they say, in their own words, keep or reopen: endorse <slug> <stage> --by <name> --words "<their reply>" (or endorse <slug> --all ... when they keep everything), or reopen <slug> <stage> --reason "..." --by <name> --words "<their reply>". Nothing is exported until every phase is kept.'}`);
      return;
    }
    if (!['decide', 'note', 'waiting'].includes(sub)) refuse(usage);
    const tk = requireTakeover(ctx, `record a takeover ${sub}`);
    const slug = pos[1];
    if (!slug || !solutions(rootDir).includes(slug)) refuse(`Name the solution it belongs to. Known: ${solutions(rootDir).join(', ') || 'none'}.\n${usage}`);
    const text = typeof opt.text === 'string' ? opt.text.trim() : '';
    if (text.length < MIN_REASON_CHARS) refuse(`--text says it in a full sentence the user will read when they are back.\n${usage}`);
    if (sub === 'decide') {
      const kind = String(opt.kind || '');
      const why = typeof opt.why === 'string' ? opt.why.trim() : '';
      if (!TAKEOVER_KINDS.includes(kind) || why.length < MIN_REASON_CHARS) refuse(`A decision made for the user says what sort it is and why. "choice": a preference they never stated. "assumption": a fact they never stated, taken with the most cautious answer and built as a setting where it can be.\n${usage}`);
      takeoverEntry(rootDir, { kind, slug, stage: typeof opt.stage === 'string' ? opt.stage : null, text, why, touches: touchesOf(opt) });
      console.log(`Kept for ${tk.by}'s return (${kind}${touchesOf(opt).length ? `, bears on ${touchesOf(opt).join(', ')}` : ''}).`);
    } else if (sub === 'note') {
      takeoverEntry(rootDir, { kind: 'note', slug, text });
      console.log(`Noted for ${tk.by}'s return.`);
    } else {
      const what = String(opt.what || '');
      if (!TAKEOVER_WAITS[what]) refuse(`--what names what waits: ${Object.keys(TAKEOVER_WAITS).join(', ')}.\n${usage}`);
      if (allowedIn(rootDir, tk, what)) refuse(`${tk.by} allowed ${TAKEOVER_WAITS[what]} for this takeover, so it does not wait.`);
      takeoverEntry(rootDir, { kind: 'waiting', slug, what, text });
      console.log(`Kept for ${tk.by}'s return: ${TAKEOVER_WAITS[what]} waits for them.`);
    }
    const st = tryState(path.join(rootDir, slug));
    if (st) checkpoint({ rootDir, solutionDir: path.join(rootDir, slug), state: st, slug }, `takeover ${tk.n}: ${sub} recorded`);
  },

  // The user keeps a phase that was confirmed for them in a takeover. Their
  // own words turn it into a confirmation like any other.
  endorse({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    const usage = 'Usage: endorse <slug> <stage> --by NAME --words "their reply"   (or: endorse <slug> --all --by NAME --words "their reply", when they keep every phase)';
    if (!ctx.state) refuse(usage);
    const waiting = unendorsedStages(ctx.state);
    const ids = opt.all ? waiting : [pos[1]];
    if (!opt.all && !pos[1]) refuse(usage);
    if (!waiting.length) refuse(`No phase of ${ctx.slug} waits for the user's word: none was confirmed for them in a takeover, or they kept them all.`);
    for (const id of ids) if (!waiting.includes(id)) refuse(`Stage "${id}" of ${ctx.slug} was not confirmed for the user in a takeover, or they already kept it. Waiting for their word: ${waiting.join(', ')}.`);
    if (typeof opt.by !== 'string' || typeof opt.words !== 'string' || !opt.words.trim()) refuse(`Keeping a phase is the user's decision, in their own words. ${usage}`);
    if (takeoverStanding(ctx.rootDir).active) refuse('The takeover is still running: the user has not written since it started, so they cannot have kept anything yet.');
    requireHooks(ctx);
    const record = takeoverStanding(ctx.rootDir).record;
    const of = (n) => record.log.find((t) => t.n === n) || null;
    let quoted = null;
    for (const id of ids) {
      const tk = of(ctx.state.stages[id].confirmed.takeover.n);
      quoted = requireUserWords(ctx, opt, tk ? tk.turn : null, `keep "${id}"`, tk ? tk.started_at : null);
    }
    for (const id of ids) {
      const c = ctx.state.stages[id].confirmed;
      c.takeover.endorsed = { by: opt.by, words: opt.words.trim(), at: now(), ...(quoted ? { message_turn: quoted.turn } : { unchecked: true }) };
      log(ctx.state, 'endorsed', id, `${opt.by} keeps what was confirmed for them in takeover ${c.takeover.n}: "${opt.words.trim().slice(0, 300)}"`);
    }
    saveState(ctx.solutionDir, ctx.state);
    for (const id of ids) writeReview(ctx, id);
    checkpoint(ctx, `${ids.length > 1 ? `${ids.length} phases` : `phase ${stageIndex(ids[0]) + 1} ${ids[0]}`} kept by the ${USER_ROLE} after a takeover`);
    const left = unendorsedStages(ctx.state);
    console.log(`Kept by ${opt.by}, in their own words: ${ids.map((id) => phaseName(id)).join('; ')}. ${ids.length > 1 ? 'These are' : 'This is'} now confirmed like any phase they confirmed themselves.${left.length ? ` Still waiting for their word: ${left.join(', ')}.` : ' Every phase confirmed for them is kept: the product can be exported again.'}`);
  },

  stages() {
    const show = (list) => list.forEach((x, i) => console.log(`${i + 1}. ${x.title} (stage "${x.id}"; model steps: ${x.steps}).\n   Maker${makersOf(x).length > 1 ? 's' : ''}: ${whoAll(makersOf(x))}.\n   ${x.auditors.length ? `Auditors: ${whoAll(x.auditors)}.` : 'Checked by the orchestrator itself, which runs the product\'s own commands.'}${x.id === 'build' ? `\n   In sprints, one per slice: each is checked by ${whoAll(SPRINT_CHECKERS)}; all auditors check the whole product after the last sprint.` : ''}`));
    show(STAGES);
    console.log(`\nAn existing product is imported in five steps (import <slug> --name "Name"), which change no file of it:`);
    show(IMPORT_STEPS);
    console.log(`The user is the ${USER_ROLE}: they confirm every phase and every step, last.`);
  },
};

function stageRows(ctx) {
  return pipelineOf(ctx.state).map((stage, i) => {
    const st = ctx.state.stages[stage.id];
    const v = stageValidity(ctx.rootDir, ctx.solutionDir, ctx.state, i);
    let mark = ' ';
    let label = st.status.replace('_', ' ');
    const tko = st.confirmed && st.confirmed.takeover;
    if (v.valid) { mark = tko && !tko.endorsed ? '+' : 'x'; label = `${st.confirmed.as_found ? 'recorded as found, ' : ''}${tko ? (tko.endorsed ? `confirmed for ${tko.for} in takeover ${tko.n}, kept by ${tko.endorsed.by} on ${String(tko.endorsed.at).slice(0, 10)}` : `confirmed for ${tko.for} by the ${LEAD_ROLE} in takeover ${tko.n} on ${st.confirmed.at.slice(0, 10)}, NOT ENDORSED YET: theirs to keep or reopen`) : `confirmed by ${st.confirmed.by} on ${st.confirmed.at.slice(0, 10)}`}${st.confirmed.unchecked ? ' (not checked against their messages)' : ''}${st.confirmed.carried ? `, kept through change ${st.confirmed.carried.change}` : ''}`; }
    else if (st.status === 'confirmed') { mark = '!'; label = v.reason === 'drift' ? 'changed after confirmation' : v.reason === 'system-changed' ? 'a newer design system changes what this was designed against: take it or keep this version' : 'must run again: upstream changed'; }
    else if (st.status === 'stale') { mark = '~'; label = st.previous && ctx.state.change && !ctx.state.change.wide.length ? 'waits for the change before it: runs again only if the change touches it' : 'must run again: upstream changed'; }
    else if (st.status === 'ready') { mark = '?'; label = stage.auditors.length ? 'audits passed, waiting for the user' : 'checked by the orchestrator, waiting for the user'; }
    else if (st.status === 'submitted') { mark = '>'; label = `in audit (${st.audits.filter((a) => a.digest === st.digest).length}/${stage.auditors.length} auditors have reported)`; }
    else if (st.status === 'in_progress') {
      mark = '>';
      label = `in progress, round ${st.round}`;
      if (stage.id === 'build') { const b = sprintBoard(ctx); if (b.total) label += `, ${b.passed} of ${b.total} sprints passed`; }
    }
    return { phase: i + 1, id: stage.id, title: stage.title, status: st.status, valid: v.valid, mark, label, round: st.round };
  });
}

function nextAction(ctx) {
  const changed = untouchedDiff(ctx);
  if (changed.length) return { stage: null, action: 'files-changed', changed, instruction: untouchedMessage(ctx, changed) };
  const open = firstOpenStage(ctx.rootDir, ctx.solutionDir, ctx.state);
  const tk = takeoverStanding(ctx.rootDir).active;
  const toKeep = unendorsedStages(ctx.state);
  // What was confirmed for the user while they were away is theirs to keep
  // or reopen, and they are shown it before anything else goes on.
  const keepNote = !tk && toKeep.length ? `\n${toKeep.length} phase(s) of ${ctx.slug} were confirmed for the user during a takeover and wait for their word: ${toKeep.join(', ')}. Show them what was decided while they were away first (takeover report writes the page), riskiest first. For each phase they say keep or reopen, in their own words: endorse ${ctx.slug} <stage> --by <name> --words "<their reply>" (endorse ${ctx.slug} --all ... when they keep everything), or reopen ${ctx.slug} <stage> --reason "..." --by <name> --words "<their reply>". Nothing is exported until every one is kept.` : '';
  if (!open) {
    const done = ctx.state.imported && ctx.state.releases === 1
      ? 'The product is imported: its nine phases stand confirmed as found, and no file of it was changed. A change starts with reopen on the earliest phase it touches; only what the change touches runs again, and the safety-net tests must pass after it.'
      : 'Every stage is confirmed and unchanged, and the product is ready to release. Tell the user where the release guide and the release checklist are, and which steps are theirs. Changes start with reopen on the earliest stage they touch; only what a change touches runs again.';
    if (tk) return { stage: null, action: 'done', takeover: tk.n, instruction: `Every stage is confirmed and unchanged: the product is ready to release. The takeover has nothing left to build. Write the page for the user's return now (takeover report), note what waits for them (takeover waiting), and end your turn: their next message ends the takeover.${takeoverNote(ctx, tk)}` };
    return toKeep.length ? { stage: null, action: 'endorse', unendorsed: toKeep, instruction: `${done}${keepNote}` } : { stage: null, action: 'done', instruction: done };
  }
  const stage = pipelineOf(ctx.state)[open.index];
  const st = ctx.state.stages[stage.id];
  const base = { stage: stage.id, phase: open.index + 1, of: pipelineOf(ctx.state).length, word: phaseWord(stage.id), title: stage.title, framework_steps: stage.steps, maker: stage.maker, makers: makersOf(stage), maker_title: roleTitle(stage.maker), auditors: stage.auditors, round: st.round };
  const result = nextStep(ctx, open, stage, st, base, tk);
  // Open questions travel with every instruction until the user has answered.
  if (!['questions', 'question-check'].includes(result.action)) result.instruction += questionsNote(ctx);
  const eyes = browserNote(ctx);
  if (eyes) { result.browser_missing = true; result.instruction += `\n${eyes} Tell the user, once.`; }
  if (tk) { result.takeover = tk.n; result.instruction += takeoverNote(ctx, tk); }
  else if (keepNote) { result.unendorsed = toKeep; result.instruction += keepNote; }
  return result;
}

function releaseNote(ctx) {
  return ` This build replaces a release the user confirmed before, kept in ${path.basename(ctx.rootDir)}/${ctx.slug}/${LOCKS_DIRNAME}/build/files/. People may be working with that release: data it created must survive. Tell the Software Engineer and the QA Engineer: the new release is reached from the old one by migrations, and the QA Engineer proves the upgrade on a database the old release made.`;
}

function nextStep(ctx, open, stage, st, base, tk = null) {
  if (open.reason === 'drift') return { ...base, action: 'drift', instruction: driftMessage(ctx, stage.id) };
  if (open.reason === 'system-changed') return { ...base, action: 'design-system-changed', instruction: `${systemChangedMessage(ctx)}\nTell the user in plain words what changed and what each choice costs, ask which they want, and end your turn.` };
  const build = stage.id === 'build';
  const release = build && ctx.state.releases ? releaseNote(ctx) : '';
  if (open.reason === 'upstream-changed' || st.status === 'pending' || st.status === 'stale' || st.status === 'confirmed') {
    const rerun = st.status !== 'pending';
    const because = rerun ? runsBecause(ctx, stage.id) : '';
    return { ...base, action: 'begin', rerun, instruction: `Run: begin ${ctx.slug} ${stage.id}\n${build ? 'Then run next again: the build runs in sprints, one slice at a time.' : `Then dispatch ${makerLine(stage)}.`}${rerun ? (because || ' This is a rerun after an upstream change: the maker rechecks its earlier work against what changed upstream and updates it.') : ''}${importNote(ctx, stage)}${earlierScreensNote(ctx, stage.id)}${release}` };
  }
  if (st.status === 'in_progress') {
    const board = build ? sprintBoard(ctx) : null;
    if (board && board.current) return sprintStep(ctx, board, base, release);
    const failure = st.last_failure && st.last_failure.round === st.round - 1 ? ` Give it the audit reports of the failed round and have it answer every finding: ${(st.last_failure.reports || [st.last_failure.report]).join(', ')}.` : '';
    const reopened = st.reopened && !st.audits.length && st.round > 1 ? ` Reason it was reopened: ${st.reopened.reason}` : '';
    const steps = stepBoard(ctx, stage.id);
    if (steps.current) return designStep(ctx, stage, steps, base);
    const dispatch = dispatchOf(build ? 'builder' : stage.maker, st.fails || 0);
    const stepsDone = steps.rows.length ? ` All ${steps.rows.length} steps of the design system in this phase are confirmed. The ${roleTitle(stage.maker)} now finishes the other files of the phase.` : '';
    if (build && !failure && !reopened) return { ...base, action: 'work', dispatch, instruction: `Every sprint has passed (${board.passed} of ${board.total}). Run: submit ${ctx.slug} build\nThe orchestrator then writes the generated files, reads the interface code against the design system and runs the tests itself in a clean copy (when it says MORE TO RUN, run: prove ${ctx.slug}). Every auditor of the phase then checks the whole product once. If submit refuses (the release guide, a generated file), dispatch the ${who('builder')} for exactly that, then submit again.${release}` };
    return { ...base, action: 'work', dispatch, instruction: `Dispatch ${makerLine(stage)} for stage "${stage.id}".${stepsDone}${dispatchLine(dispatch)}${failure}${reopened}${runsBecause(ctx, stage.id)}${importNote(ctx, stage)}${earlierScreensNote(ctx, stage.id)}${release}\nWhen ${makersOf(stage).length > 1 ? 'they report' : 'it reports'} done, run: submit ${ctx.slug} ${stage.id}${stage.auditors.length ? '' : ' (the orchestrator then checks the survey itself, by running the product\'s own commands)'}` };
  }
  if (st.status === 'submitted') {
    const waiting = stage.auditors.filter((name) => !st.audits.some((a) => a.agent === name && a.digest === st.digest));
    const carried = st.audits.filter((a) => a.digest === st.digest && a.carried_from).map((a) => a.agent);
    const proof = build && runProofProblems(ctx, st.digest).length ? `First run: prove ${ctx.slug} (the orchestrator runs the tests itself, in a clean copy, reads the result of every test and opens every place of the product; when it says MORE TO RUN, run it again; when it says FAILED, the ${roleTitle('tester')} or the ${roleTitle('builder')} corrects what it names). ` : '';
    const brief = briefRel(stage.id, st.round);
    return { ...base, action: 'audit', waiting, carried, hand_in: handInMark(st.digest), brief, instruction: `${proof}Dispatch a fresh auditor for each of: ${whoAll(waiting)}. Give each the round (${st.round}), the fingerprint of this hand-in (${handInMark(st.digest)}) and the orchestrator's brief, ${brief}.${build ? ' Each checks the whole product, not one slice.' : ''}${carried.length ? ` (${carried.join(', ')} passed the round before and ${carried.length > 1 ? 'are' : 'is'} not dispatched again.)` : ''} Record every verdict, whatever the others said, with: audit ${ctx.slug} ${stage.id} --agent <name> --report reports/<file> (the verdict and the counts are read from the report; the first verdict an auditor gives in a round stands)` };
  }
  const waitingOn = openQuestions(ctx.state);
  if (waitingOn.some((q) => q.proposal)) return { ...base, action: 'question-check', questions: waitingOn, instruction: `The audits of "${stage.id}" passed. Before it can be confirmed, the ${roleTitle(QUESTION_CHECKER)} judges what you proposed to close without the user.${questionsNote(ctx)}` };
  if (waitingOn.length) return { ...base, action: 'questions', questions: waitingOn, instruction: `The audits of "${stage.id}" passed, but it cannot be confirmed yet: ${waitingOn.length} domain question(s) ${tk ? `are open. Decide each for ${tk.by}, unless it is about a subject they kept for themselves: answer ${ctx.slug} <id> --decided "<the answer>" --kind <choice | assumption> --why "<why>". A question about a subject they kept stays open, and this phase waits for them` : 'wait for the user'}.${questionsNote(ctx)}` };
  const minors = st.audits.reduce((n, a) => n + (Number(a.minor) || 0), 0);
  const settled = (ctx.state.questions || []).filter((q) => q.status === 'settled' && q.stage === stage.id && q.round === st.round);
  const gaps = (st.gaps_left || []).length ? ` Show them what the maker left out of this phase on purpose, each with its reason, and ask whether they agree: ${st.gaps_left.map((g) => `${g.id} (${g.why})`).join('; ')}.` : '';
  const stepWhys = stepBoard(ctx, stage.id).rows.filter((r) => r.confirmed && r.confirmed.why).map((r) => `step ${r.n}, ${r.title}: ${r.confirmed.why}`);
  const travel = `${gaps}${stepWhys.length ? ` Tell them why you confirmed each step of the design system: ${stepWhys.join(' | ')}.` : ''}${minors ? ` Tell them that ${minors} minor finding(s) travel with this phase (${[...new Set(st.audits.filter((a) => a.minor).map((a) => a.report))].join(', ')}).` : ''}${settled.length ? ` Tell them which questions were closed without asking them, and why: ${settled.map((q) => `${q.id} (${q.reason})`).join('; ')}.` : ''}`;
  const page = reviewPath(ctx, stage.id);
  const show = page ? ` Give them its review page, ${page}: one file they can open, explore and comment on. If it is missing or stale, run: review ${ctx.slug} ${stage.id}.` : ` Write its review page first: review ${ctx.slug} ${stage.id}.`;
  if (tk) return { ...base, action: 'confirm-for-user', audits: st.audits, minor_findings: minors, gaps_left: st.gaps_left || [], review_page: page, instruction: `${stage.auditors.length ? 'Audits passed' : 'The orchestrator\'s own checks passed'} for ${phaseName(stage.id)} (stage "${stage.id}"). ${tk.by} is away and you stand in for them, so do not wait. Before you confirm for them, reread three things: the goal in the spec; what they wrote (${path.basename(ctx.rootDir)}/${WORDS_DIRNAME}/, ${ctx.slug}/notes/, the words they confirmed in the spec); and every audit report of this round (${[...new Set(st.audits.map((a) => a.report))].join(', ') || 'none'}), the minor findings included. Then write why they would say yes to this phase as it stands, and run: confirm ${ctx.slug} ${stage.id} --for-user --why "<the reason, in full sentences they will read>". If what you reread shows they would not say yes, do not confirm: save what you found in notes/, run begin again and have the maker rework it. If you cannot tell, leave the phase unconfirmed and say so in the report.${travel}` };
  return { ...base, action: 'confirm', audits: st.audits, minor_findings: minors, gaps_left: st.gaps_left || [], review_page: page, instruction: `${stage.auditors.length ? 'Audits passed' : 'The orchestrator\'s own checks passed'}. Present ${phaseName(stage.id)} (stage "${stage.id}") to the user in plain words and end your turn.${show}${travel} After they reply with a clear yes, run: confirm ${ctx.slug} ${stage.id} --by <name> --words "<their reply, word for word>". Words they did not write are refused. If they comment or ask for a change instead, save their words in notes/, run begin again and have the maker rework from their words.` };
}

// The one step of the design system that is due: build it, check it, or decide on it.
function designStep(ctx, stage, steps, base) {
  const row = steps.current;
  const of = { n: row.n, title: row.title, status: row.status, round: row.round, files: row.files, guide: row.guide };
  const label = stepLabel(row);
  if (row.status === 'submitted') {
    const report = stepReport(stage.id, row);
    return { ...base, action: 'step-check', step: of, dispatch: dispatchOf('design-auditor'), report, instruction: `${label} is handed in and passed the orchestrator's own checks. Dispatch a fresh ${who('design-auditor')} for this step only. It reads ${row.files.join(', ')} against the step's guide (skills/design-method/${row.guide}) and writes ${report}, whose first heading reads "# Step ${row.n} audit by design-auditor, round ${row.round}". Record it with: step ${ctx.slug} check --agent design-auditor --report ${report}` };
  }
  if (row.status === 'checked') return { ...base, action: 'step-confirm', step: of, report: row.check.report, instruction: `${label} passed the orchestrator's checks and the ${roleTitle('design-auditor')}'s (${row.check.report}). Now you, the ${LEAD_ROLE}, decide. Read ${row.files.join(', ')} and the report against the goal in the spec and what the user said. Then: step ${ctx.slug} confirm --why "<why this step serves this product as it stands, in full sentences>", or: step ${ctx.slug} back --why "<what must change, and why>". The user is shown your reasons when they confirm the phase. Do not ask them now.` };
  const dispatch = dispatchOf('design-lead', row.backs);
  const failure = row.last_failure && ['back', 'open'].includes(row.status) ? ` It was sent back by the ${row.last_failure.by === LEAD_ROLE ? LEAD_ROLE : roleTitle(row.last_failure.by)}: ${row.last_failure.report ? `give it the report, ${row.last_failure.report}, and have it answer every finding` : `"${row.last_failure.why}"`}.` : '';
  const changed = row.status === 'changed' ? ' Its files, or the step it builds on, changed after it was confirmed, so it is checked again.' : '';
  return { ...base, action: 'step-build', step: of, dispatch, instruction: `${label}. Dispatch the ${who('design-lead')} for this step only: it follows skills/design-method/${row.guide} and writes ${row.files.join(', ')}, and nothing of a later step.${changed}${failure}${dispatchLine(dispatch)}\nWhen it reports done, run: step ${ctx.slug} submit (the orchestrator checks the step itself first)` };
}

// Who makes a stage, as one phrase for the dispatch line.
const makerLine = (stage) => (makersOf(stage).length > 1 ? `the makers, one after the other: ${whoAll(makersOf(stage))}` : `the maker, ${who(stage.maker)}`);

// What every agent of an import step is told.
function importNote(ctx, stage) {
  if (!importing(ctx.state)) return '';
  return ` This is an import: tell every agent that it records the product as it is today and changes no file of it${stage.id === NET_STEP ? ` (the QA Engineer adds tests in ${netPath(ctx.solutionDir) || 'the folder the survey names'}/ and nowhere else)` : ''}. Every fact read from the code names its file and line; odd behaviour is listed as "intended or bug?" and never fixed here.`;
}

// The one step of the sprint that is due: build the slice, or check it.
function sprintStep(ctx, board, base, release) {
  const row = board.current;
  const sprint = { id: row.id, n: row.n, total: board.total, name: row.name, covers: row.covers, status: row.status, round: row.status === 'checking' ? row.round : row.round + 1 };
  if (row.status === 'checking') {
    const waiting = SPRINT_CHECKERS.filter((a) => !row.checks.some((c) => c.agent === a));
    const due = waiting[0];
    const brief = briefRel('build', row.round, row.id);
    const told = `Tell it the slice (${row.id}), its round (${row.round}), the fingerprint of this hand-in (${handInMark(row.digest)}) and the orchestrator's brief (${brief}): it checks this slice, and that the slices before it still hold.`;
    const what = due === 'tester'
      ? `It writes its tests from the spec, each named with the id it proves, and says how each place of the slice is brought into each state (${planInterface(loadBuildPlan(ctx.solutionDir) || {}).open.openers || 'the openers file of the build plan'}). When its check is recorded, the orchestrator runs those tests itself in a clean copy, reads the result of every test and opens every place built so far: a pass is recorded only if that run holds.`
      : `It reviews the code of the slice and the tests the ${roleTitle('tester')} wrote for it, with the orchestrator's own run of them (${sprintDir(row.id)}/run-r${row.round}.json), and says what it found in the section "## ${TESTS_REVIEW}" of its report.`;
    return { ...base, action: 'sprint-check', sprint, waiting, due, dispatch: dispatchOf(due), hand_in: handInMark(row.digest), brief, instruction: `${sprintLabel(board, row)} is built and waits for its check${waiting.length > 1 ? `, first by the ${roleTitle(due)}` : ` by the ${roleTitle(due)}`}. Dispatch a fresh ${who(due)}. ${told} ${what} It saves its report as ${sprintDir(row.id)}/${due}-r${row.round}.md. Record it with: sprint ${ctx.slug} check --agent ${due} --report ${sprintDir(row.id)}/${due}-r${row.round}.md${release}` };
  }
  const failure = row.last_failure && row.last_failure.round === row.round ? ` This slice failed its check: give it the reports and have it answer every finding before anything else: ${row.last_failure.reports.join(', ')}.` : '';
  const dispatch = dispatchOf('builder', row.fails || 0);
  const places = row.places && row.places.length ? ` It builds the place${row.places.length > 1 ? 's' : ''} ${row.places.join(', ')}: each mark as the component the design system resolved it to (${D.CHOICES_FILE}), never one of its own.` : '';
  return { ...base, action: 'sprint-build', sprint, dispatch, instruction: `${sprintLabel(board, row)}, round ${sprint.round}. Dispatch the ${who('builder')} for this slice only: everything in its covers list (${row.covers.join(', ') || 'see the build plan'}) and nothing else.${places}${row.done_when ? ` Done when: ${row.done_when.replace(/[.\s]+$/, '')}.` : ''}${failure}${dispatchLine(dispatch)} It saves its sprint report as ${sprintDir(row.id)}/builder-r${sprint.round}.md.${release}\nWhen it reports done, run: sprint ${ctx.slug} submit (the orchestrator writes the generated files and reads the interface code against the design system first)` };
}

// A solution that was designed before the design direction existed already
// has screens the user confirmed. Its first design direction starts from them.
function earlierScreensNote(ctx, stageId) {
  if (stageId === VISUAL_STAGE && ctx.state.stages[VISUAL_STAGE].carried_look) return ` This solution already has a look, made in its design direction before this stage existed (${SYSTEM_PARTS.look.dir}/). Tell the Head of Design to start from it: check it against the components the wireframes use, and keep what the user approved wherever it serves.`;
  if (stageId !== DIRECTION_STAGE || readPartLock(ctx.solutionDir, 'rules')) return '';
  const had = ['design/prototype/index.html', 'design/wireframes/index.html'].filter((rel) => exists(path.join(ctx.solutionDir, rel)));
  if (!had.length) return '';
  return ` This solution already has screens the user confirmed before the design direction existed (${had.join(', ')}). Tell the Head of Design to derive the direction from them, so that what the user approved stands wherever the rules allow.`;
}

// Auditors whose check is a run, not a read: they audit every round, also
// after they passed, because any change to the work can change the result.
const ALWAYS_REAUDIT = new Set(['domain-guardian', 'tester', 'code-reviewer']);

function damagedMessage(rootDir, slug, e) {
  if (e instanceof NotTheSaved) return e.message;
  if (e instanceof Tampered) {
    const file = String(e.message).split(' was changed by')[0];
    return `The state file of ${slug || 'this solution'} was changed by something other than the orchestrator (${file}): its signature does not hold. Nothing goes on from a state nobody can vouch for. Tell the user. To put it back as the last save holds it: git checkout -- <that file> in the project (a state file the orchestrator wrote on this machine is taken again). If newer work was pulled in by hand, run: sync. If the user says the file is right as it stands: accept-state ${slug || '<slug>'} --by <name> --words "<their reply>". Its files stay closed until then, and the other solutions are not affected.`;
  }
  const file = String(e.message).split(' cannot be read')[0].split(' is not a workshop')[0];
  const bak = `${file}.bak`;
  return `The state file of ${slug || 'this solution'} is damaged: ${e.message}. ${exists(bak) ? `A copy from just before the last change is beside it: copy ${bak} over ${file} with a shell command, then run status.` : 'No earlier copy is beside it. Put it back from version control.'} Tell the user. Its files stay closed until then, and the other solutions are not affected.`;
}

function printNext(r) {
  if (r.stage) console.log(`${r.word === 'step' ? 'Import step' : 'Phase'} ${r.phase} of ${r.of}: ${r.title} (stage "${r.stage}"; model steps ${r.framework_steps})`);
  if (r.sprint) console.log(`Sprint: ${r.sprint.n} of ${r.sprint.total}, slice ${r.sprint.id}${r.sprint.name ? ` "${r.sprint.name}"` : ''}, round ${r.sprint.round}`);
  console.log(`Action: ${r.action}`);
  console.log(r.instruction);
}

function formatCheck(result) {
  const lines = [];
  const s = result.stats || {};
  if (s.steps !== undefined) lines.push(`Spec v${s.version}: ${s.entities} entities, ${s.workflows} workflows, ${s.steps} steps, ${s.rules} rules, ${s.events} events, ${s.records} records, ${s.exceptions} exceptions, ${s.actors} actors, ${s.outcomes} outcomes.`);
  lines.push(result.ok ? 'No gaps block this spec.' : `${result.errors.length} gap(s) in the model and ${result.blockers.length} point(s) only the user can settle must be closed.`);
  for (const e of result.errors) lines.push(`GAP      ${e.where}: ${e.message}`);
  for (const b of result.blockers) lines.push(`ASK USER ${b.where}: ${b.message}`);
  for (const w of result.warnings) lines.push(`WARNING  ${w.where}: ${w.message}`);
  return lines.join('\n');
}

const BRAND_SECTION = `## Brand

Brand facts are the user's, like domain facts. Write them in their words. The Head of Design builds the design system from them and never invents one.

- Name as shown to users: open
- Logo (file path): open
- Colours: open
- Typefaces: open
- Tone of voice: open
`;

const PROFILE_TEMPLATE = `# Workshop profile

Standing technology defaults. Every solution in this workspace starts from them, and every agent reads this file.
Write what is fixed. Leave a line as "open" to let the workshop recommend from the research.

- Where products run (say it in plain words; a website, a phone app and a program in a terminal are three of many answers): open
- Stack (language, framework, database): open
- Hosting and release (where products live and how a release reaches the people who use them): open
- Interface language(s): open
- Code conventions: open
- Constraints that always apply (client hosting, offline use, the devices people use): none stated

${BRAND_SECTION}`;

const DESIGN_SYSTEM_TEMPLATE = {
  rules: {
    'system.json': JSON.stringify({
      version: 0,
      note: 'Empty until the first design direction builds version 1. The name and the tone come only from the user: see the Brand section of profile.md.',
      brand: {},
      interface_languages: [],
      changelog: [],
    }, null, 2) + '\n',
    'principles.md': '# Principles\n\nEmpty until the first design direction. Each principle is a "## " heading, and under it which of two good things wins when they pull apart.\n',
    'patterns.json': JSON.stringify({ patterns: [], choose: [] }, null, 2) + '\n',
    'content-guide.md': '# Content guide\n\nEmpty until the first design direction. Voice and tone, message formulas, capitalisation, numbers and dates, per interface language.\n',
  },
  look: {
    'look.json': JSON.stringify({
      version: 0,
      note: 'Empty until the first visual design system stage builds the look. The logo, the colours and the typefaces come only from the user: see the Brand section of profile.md.',
      brand: {},
      changelog: [],
    }, null, 2) + '\n',
    'foundations.json': JSON.stringify({ foundations: {}, own: [] }, null, 2) + '\n',
    'tokens.json': JSON.stringify({ primitive: {}, semantic: {}, component: {} }, null, 2) + '\n',
  },
};

const HELP = `atelier orchestrator

  init <slug> --name "Name"          create a solution workspace
  next <slug> [--json]               the one action allowed now
  begin <slug> <stage>               start or rework the current stage
  sprint <slug> [--json]             the sprints of the build: one per slice of the build plan
  step <slug> [--json]               the six steps of the design system (phases 2 and 5) and where each stands
  step <slug> submit                 the current step is built: the orchestrator checks it, then the Design QA Analyst does
  step <slug> check --agent design-auditor --report reports/<stage>/steps/step-<n>-r<round>.md
  step <slug> confirm --why "..."    the Product Manager confirms the checked step, with the reason  (back --why "...": sends it back)
  step <slug> reopen <n> --why "..." open a confirmed step again; only the steps that build on it run again
  sprint <slug> submit               the current slice is built: the orchestrator writes the generated files and reads the
                                     interface code against the design system, then hands it to the QA Engineer and the Senior Software Engineer
  sprint <slug> check --agent A --report reports/build/sprints/<slice>/F
                                     record one checker's verdict on the current slice
  submit <slug> <stage>              hand the stage to its auditors (the build: after its last sprint)
  audit <slug> <stage> --agent A --report reports/F
        (verdict, target and counts are read from the report)
  confirm <slug> <stage> --by NAME --words "their reply, quoted word for word"
        (everywhere --words is asked for, --message N takes the user's message of that number instead: see "messages")
  messages [--last N] [--json]       what the user wrote, by number, as it was recorded
  strike <n> --by NAME --words "their reply"
                                     the user takes one of their recorded messages back: its text is removed from the record
  unchecked [on|off]                 only where the hooks cannot run: the user's words are recorded without being checked, and every confirmation says so
  accept-state <slug> --by NAME --words "their reply"
                                     a state file changed outside the orchestrator is taken as it stands, on the user's word
  reopen <slug> <stage> --reason "..." [--kind "<a short label>"] [--by NAME --words "their words"] [--full]
                                     change a confirmed stage; a later stage runs again only if the change touches it (--full: all of them)
  costs <slug> [--json]              the agent runs per phase so far, and which checks found something (for a later decision: nothing is skipped because of it)
  changes <slug> [--json]            every change: what changed by id, which phases ran again and why, which kept their confirmation and on what evidence
  run <slug> [--edition NAME] [--json]
                                     the edition to try (Base is the core alone); kept until changed. --on X-01 / --off X-02 for one trial only
  run <slug> --copy [--to FOLDER]    make a copy of exactly that, test it, and say how to start it; a named folder is remembered and kept up to date; --replace overwrites files changed there by hand
  export <slug> --edition NAME       show exactly what the edition holds, before the user is asked
  export <slug> --edition NAME --to FOLDER-OR-ADDRESS --by NAME --words "their reply"
                                     the source code of the edition as recorded, in a repository or a folder of its own; one that holds an older release of it is updated
  edition <slug> <name> --by NAME --words "their reply"
                                     the user agrees to what an edition holds, as it is written now; asked again when it changes
  prove <slug>                       the orchestrator runs the tests itself, in a clean copy that holds only what an export would hold:
                                     the whole product, the core alone, each extension with what it needs, every edition. At any time
                                     once the build is handed in; after "MORE TO RUN" it is run again and goes on where it stopped.
                                     It reads the result of every test: an id is proven only by a passing test named with it.
                                     It opens every place of the whole product and reads what it shows against the design system.
                                     The hand-in of the build runs it by itself
  import <slug> --name "Name"         record an existing product as found, in five steps that change no file of it
  import <slug> undo --by NAME --words "their reply"
                                     take an import away again, with everything it added
  verify <slug> [--stage S]          are the stages before S confirmed and unchanged?
  check <slug> [--json]              spec gap checker
  render <slug>                      write spec.md from spec.json
  trace <slug> [--json]              where each spec id shows up in design, code and tests
  status [slug] [--json]             where each solution stands
  system [--json]                    the design system: published versions, and which version each solution is on
  system show [slug] [--json]        write the page of the design system: of a solution, or the published one all solutions share
  system link [slug] <url>           keep the link that page was published at, so that the next time updates the same one
  take-version <slug> --by NAME --words "their reply"
                                     the user takes the latest design system version for a solution
  keep-pin <slug> --by NAME --words "their reply"
                                     the user keeps the older version for a solution
  generate <slug>                    write the generated files now (every hand-in writes them too)
  restore <slug> state               take the progress record last saved on the server, when the one on a new machine is not it
  restore <slug> <stage>             put a confirmed stage's files back as the user confirmed them
  restore <slug> <stage>|reports     put back files that changed where no work is open: a phase after the open one, or recorded reports
  accept-files <slug> --by NAME --words "their reply"
                                     the user says those changed files are right as they stand
  questions <slug> [--json]          the domain questions raised in reports, open and closed
  answer <slug> <id> --by NAME --words "their reply"   (copied into notes/answers.md as they typed it)
  answer <slug> <id> --settled "why it needs nothing from the user"   (stays open until the Domain Expert agrees)
  answer <slug> <id> --checked   reads the Domain Expert's report on that proposal: closes the question, or puts it to the user
  quote <slug> --message N --to <notes/FILE.md | goal | AS-01 | brand.FACT> [--only "the part that says it"]   copies the user's own words, as they typed them
  takeover start --by NAME --choice restricted|custom|full [--instructions "..."] [--allow-export "their words"] [--allow-accounts-money "their words"]
        [--allow-online "their words"] [--leave "subject | subject"] [--note-on "part | part"]
                                     the user asked the Product Manager to stand in for them while they are away; it ends with their next message
  takeover [status] [--json]         whether a takeover runs, and its limits
  takeover decide <slug> --kind choice|assumption --text "..." --why "..." [--touches money,law,safety,personal-data]
  takeover note <slug> --text "..."  |  takeover waiting <slug> --what data|accounts-money|history|export|online --text "..."
                                     what was decided for the user, what they asked to have noted, what waits for them
  takeover report [--json]           what was decided while the user was away, riskiest first, and the page for them
  confirm <slug> <stage> --for-user --why "why the user would say yes"
                                     only in a takeover, after every audit passed (also: answer --decided, edition, take-version, keep-pin with --for-user --why)
  endorse <slug> <stage>|--all --by NAME --words "their reply"
                                     the user keeps a phase that was confirmed for them in a takeover; nothing is exported until every one is kept
  review <slug> [stage]              write the review page of a phase (or of every phase that has started)
  guidebook <slug> [--json]          write the guidebook: every workflow as walks the user can follow, as far as the work has come
  guidebook <slug> record            record the results the user pasted from the guidebook (works / something's wrong, per walk)
  guidebook <slug> withdraw <walk> --by <name> --words "..."   take a mark back, in the user's own words
  guidebook <slug> open <phase>      catch up a product begun before the guidebook: let one confirmed phase gain its layer
  guidebook <slug> add <phase>       check that layer and seal it into the phase, which stays confirmed
  guidebook <slug> open origins      then "add origins": mark where each statement of a spec confirmed earlier comes from, changing nothing else
  save <slug> [--note "what"]        commit and push the solution now
  sync                               bring this copy up to the product's branch (first thing in a new session)
  branch [name]                      the branch every session saves to; with a name, set it
  stages                             the nine phases and the five import steps, who makes and who audits each

Stages in order: ${STAGE_IDS.join(' > ')}
Import steps in order: ${IMPORT_STEPS.map((x) => x.id).join(' > ')}
`;

const [cmd, ...rest] = process.argv.slice(2);
try {
  if (!cmd || cmd === 'help' || cmd === '--help' || !commands[cmd]) {
    console.log(HELP);
    if (cmd && cmd !== 'help' && cmd !== '--help') process.exitCode = 1;
  } else {
    const args = parseArgs(rest);
    // One command at a time changes a workspace, so that two commands run at
    // the same moment (four audits recorded together) cannot lose each other's work.
    const lockRoot = args.opt.root ? path.resolve(args.opt.root) : (rootsFor(process.cwd()).length === 1 ? rootsFor(process.cwd())[0] : null);
    if (lockRoot && markerOf(lockRoot)) {
      const release = acquireLock(lockRoot);
      if (!release) refuse(`Another orchestrator command has been running in this workspace for a while (${path.basename(lockRoot)}/.lock). Run this command again in a moment.`);
      process.on('exit', release);
    }
    currentCommand = cmd;
    commands[cmd](args);
    if (lastCtx && (MOVES_WORK.has(cmd) || SETTLES.has(cmd) || !lastCtx.state.untouched)) settleUntouched(lastCtx);
    runPendingSave();
    if (takeoverNotice && !args.opt.json) console.log(takeoverNotice);
    if (recordNotice && !args.opt.json) console.log(recordNotice);
  }
} catch (e) {
  if (e instanceof Refusal) {
    console.error(`REFUSED: ${e.message}`);
    process.exitCode = 1;
  } else if (e instanceof Damaged) {
    console.error(`REFUSED: ${damagedMessage(null, null, e)}`);
    process.exitCode = 1;
  } else {
    throw e;
  }
}
