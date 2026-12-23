#!/usr/bin/env node
// process-factory orchestrator. It owns the stage order, the audit gates, the
// user confirmations and the locks. Agents do the work; this script decides
// what may happen next. No dependencies beyond Node itself.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  ROOT_DIRNAME, ROOT_MARKER, STAGES, STAGE_IDS, stageIndex, sha256, readJson, writeJson, exists,
  findRoot, rootsFor, listFiles, stageArtifacts, currentDigest, loadBuildPlan, loadState, saveState, emptyStage,
  chainOf, stageValidity, firstOpenStage, readTurn, readMessages, findQuoted, readAuditReport, isInside, SKIP_DIRS,
  DESIGN_SYSTEM_DIRNAME, DIRECTION_STAGE, VISUAL_STAGE, VERSIONS_DIRNAME, SYSTEM_INDEX, SYSTEM_PARTS, PART_NAMES, partOfStage,
  MESSAGE_TEXTS, PROTOTYPE_TOKENS, designSystemDir, versionDir, partDir, partDigest, digestPaths,
  publishedVersions, latestVersion, readSystemIndex, readManifest, readPartLock, comparePart, compareSystems, partPinHolds,
  LOCKS_DIRNAME, acquireLock, Damaged, inIgnored, isRuntimeFile, specTestsDigest, trustedMessages, messagesAfter, plainWords,
  SPRINT_CHECKERS, REVIEW_DIRNAME, WORDS_DIRNAME, WORKSPACE_FILE, readWorkspace, writeFileAtomic, roleTitle, who, whoAll, phaseName, USER_ROLE,
} from './lib.mjs';
import { checkSpec, renderSpec, emptySpec, specIds } from './spec.mjs';
import { switchedOff, openRepo, productBranch, currentBranch, commitAndPush, syncWork } from './git.mjs';
import { renderReview, renderReviewIndex } from './review.mjs';

const MAX_ROUNDS_BEFORE_ESCALATION = 3;
const MIN_DEPLOY_GUIDE_CHARS = 300;
const MIN_REPORT_BYTES = 200;
// Tokens only this solution needs, written at the visual design system stage.
const SOLUTION_TOKENS = 'design/visual/tokens.json';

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
  if (found.length > 1) refuse(`Several factory workspaces lie below ${process.cwd()}: ${found.join(', ')}. Run the command from inside the project you mean.`);
  return found[0] || null;
}

function context(opt, slug, { mustExist = true } = {}) {
  const rootDir = workspaceRoot(opt);
  if (!rootDir || !exists(path.join(rootDir, ROOT_MARKER))) {
    if (mustExist) refuse(`No factory workspace found from ${process.cwd()}. Run "init <slug> --name <name>" in the project folder first.`);
    return { rootDir: rootDir || path.join(process.cwd(), ROOT_DIRNAME) };
  }
  migrateWorkspace(rootDir);
  if (!slug) return { rootDir };
  if (!/^[a-z0-9][a-z0-9-]*$/.test(slug)) refuse(`"${slug}" is not a valid solution name. Use lowercase letters, digits and hyphens.`);
  const solutionDir = path.join(rootDir, slug);
  const state = loadState(solutionDir);
  if (!state && mustExist) refuse(`No solution "${slug}" in ${rootDir}. Known: ${solutions(rootDir).join(', ') || 'none'}.`);
  // A solution from before confirmations were checked against the user's
  // messages keeps the confirmations it already holds.
  if (state && !Array.isArray(state.accepted_words)) state.accepted_words = wordsOnFile(solutionDir);
  return { rootDir, solutionDir, state, slug };
}

// A solution's state, or null when its file is damaged: one damaged solution
// does not stop the others.
function tryState(dir) {
  try { return loadState(dir); } catch (e) { if (e instanceof Damaged) return null; throw e; }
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

// Are these words in something the user wrote? True too when no record of
// their messages exists (the hooks never ran here): nothing to check against.
function wordsAreTheirs(ctx, words) {
  const trusted = trustedMessages(ctx.rootDir);
  if (trusted === null) return true;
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

function loadSpec(solutionDir) {
  const file = path.join(solutionDir, 'spec.json');
  if (!exists(file)) refuse('spec.json is missing.');
  try { return readJson(file); } catch (e) { refuse(`spec.json is not valid JSON: ${e.message}`); }
}

function requireStage(id) {
  if (!STAGE_IDS.includes(id)) refuse(`Unknown stage "${id}". Stages in order: ${STAGE_IDS.join(' > ')}.`);
  return STAGES[stageIndex(id)];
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
    ? 'Interaction patterns, content rules, the name, the tone or the languages changed, so adopting it reruns this solution from the design direction on.'
    : 'Only the look changed, so adopting it reruns this solution from the prototype stage on. Its design direction, tasks, wireframes and visual design system stage stand.';
  return `Design system version ${latest} is published. It changes or removes things that ${ctx.slug} was designed against (version ${on}): ${listed}. ${reach} The user decides: "adopt ${ctx.slug} --by <name> --words \"<their reply>\"", or "keep-pin ${ctx.slug} --by <name> --words \"<their reply>\"" to stay on version ${on}. ${ctx.slug} waits until they do.`;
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
// never stops the factory: when it cannot be made, the reason is one line.
function saveWork(ctx, title, body, { quiet = false, withBuild = false } = {}) {
  if (switchedOff('PROCESS_FACTORY_COMMIT')) return null;
  const repo = openRepo(ctx.rootDir);
  if (!repo) return quiet ? null : 'Not committed: this project is not a git repository. After "git init", the work is saved by itself: every step, and every confirmed phase.';
  productBranch(ctx.rootDir, repo); // kept in the workspace file, so that it is part of this save
  const { git, rel, project } = repo;
  const whole = [ctx.solutionDir, path.join(ctx.rootDir, DESIGN_SYSTEM_DIRNAME), path.join(ctx.rootDir, WORDS_DIRNAME), path.join(ctx.rootDir, 'profile.md'), path.join(ctx.rootDir, '.gitignore'), path.join(ctx.rootDir, ROOT_MARKER), path.join(ctx.rootDir, WORKSPACE_FILE)].filter((p) => p && exists(p)).map(rel);
  const fail = (r) => `Not committed: git refused (${String(r.stderr || r.stdout || (r.error && r.error.message) || '').trim().split('\n')[0].slice(0, 200)}).${quiet ? '' : ' The confirmation stands.'} Commit the project yourself.`;
  let r = git(['add', '-A', '--', ...whole]);
  if (r.status !== 0) return fail(r);
  const paths = [...whole];
  if (withBuild && ctx.solutionDir) {
    const art = stageArtifacts(ctx.rootDir, ctx.solutionDir, 'build');
    const dirs = art.rels.map((x) => rel(path.resolve(art.base, x))).filter((x) => x && !x.startsWith('..') && exists(path.join(project, x)));
    let files = [...lockedFiles(ctx.rootDir, ctx.solutionDir, 'build').files.values()].map(rel).filter((x) => !x.startsWith('..'));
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
  return saved.line || null;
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
    const name = (ctx.state && ctx.state.name) || ctx.slug || 'factory';
    const built = Boolean(ctx.state && ctx.state.stages && ctx.state.stages.build.status !== 'pending');
    const line = saveWork(ctx, `${name}: ${what} (not confirmed)`, `Saved by the process factory so that no work is lost${ctx.slug ? ` (solution "${ctx.slug}")` : ''}. The user has not confirmed this work yet.`, { quiet: true, withBuild: built });
    if (line) console.log(line);
  } catch (e) { console.log(`Not saved to git: ${e.message}`); }
}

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
  return `\nOpen domain questions (no stage can be confirmed while one is open). Put each to the user in plain words, end your turn, then record their reply with: answer ${ctx.slug} <id> --by <name> --words "<their reply, word for word>"\n${open.map((q) => `  ${q.id} from ${q.from} at ${q.stage} (${q.report}): ${q.text.slice(0, 240)}${q.text.length > 240 ? '…' : ''}`).join('\n')}`;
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
  const slices = (Array.isArray(plan.slices) ? plan.slices : []).filter((x) => x && typeof x === 'object' && /^SL-\d{2,}$/.test(String(x.id || '')));
  const st = ctx.state.stages.build;
  const kept = st.sprints && typeof st.sprints === 'object' ? st.sprints : {};
  const rows = slices.map((x, i) => {
    const rec = kept[x.id] || {};
    return { n: i + 1, id: x.id, name: String(x.name || ''), covers: Array.isArray(x.covers) ? x.covers.filter((c) => typeof c === 'string') : [], done_when: String(x.done_when || ''), status: rec.status || 'pending', round: rec.round || 0, checks: rec.checks || [], digest: rec.digest || null, submitted_at: rec.submitted_at || null, passed_at: rec.passed_at || null, last_failure: rec.last_failure || null };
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
  const digest = currentDigest(ctx.rootDir, ctx.solutionDir, 'build');
  if (!digest) refuse('The code and test folders of the build plan hold no files yet, so there is no sprint to hand in.');
  if (row.status === 'checking' && digest === row.digest) refuse(`${sprintLabel(board, row)} is already handed in and waits for its checks: ${whoAll(SPRINT_CHECKERS.filter((a) => !row.checks.some((c) => c.agent === a)))}.`);
  if (row.status === 'building' && row.last_failure && digest === row.digest) refuse(`Nothing in the code or the tests changed since ${sprintLabel(board, row)} failed its check (${row.last_failure.reports.join(', ')}). The ${who('builder')} fixes the findings first.`);
  const plan = loadBuildPlan(ctx.solutionDir) || {};
  if (!plan.tokens_path || !plan.messages_path) refuse(`The confirmed build plan names no ${!plan.tokens_path ? 'tokens_path' : 'messages_path'}. Reopen the architecture to add it: reopen ${ctx.slug} architecture --reason "name tokens_path and messages_path in the build plan"`);
  const off = generatedProblems(ctx, 'build');
  if (off.length) refuse(`These files are not what the design system and the message wording produce: ${off.join(', ')}. Run: generate ${ctx.slug}. Nobody edits them by hand.`);
  const rec = sprintRecord(ctx, row.id);
  const round = rec.round + 1;
  const report = `${sprintDir(row.id)}/builder-r${round}.md`;
  const reportFile = path.join(ctx.solutionDir, report);
  if (!exists(reportFile) || fs.statSync(reportFile).size < MIN_REPORT_BYTES) refuse(`${sprintLabel(board, row)} cannot be handed in without the ${roleTitle('builder')}'s sprint report, ${report}. Its "For the user" section says what works now and how to try it: the user's note after the sprint is made from it.`);
  Object.assign(rec, { status: 'checking', round, digest, submitted_at: now(), checks: [] });
  log(ctx.state, 'sprint-submitted', 'build', `${row.id}, round ${round}`);
  const asked = registerQuestions(ctx, 'build', 'builder', report, fs.readFileSync(reportFile, 'utf8'));
  saveState(ctx.solutionDir, ctx.state);
  checkpoint(ctx, `phase 8 build, sprint ${row.n} of ${board.total} (${row.id}) built, round ${round}`);
  console.log(`${sprintLabel(board, row)} is handed in (round ${round}). Dispatch a fresh ${whoAll(SPRINT_CHECKERS)}, each for this slice only. Record each with: sprint ${ctx.slug} check --agent <name> --report ${sprintDir(row.id)}/<name>-r${round}.md`);
  if (asked) console.log(`The ${roleTitle('builder')} raised domain questions in ${report}, kept as ${asked}. They go to the user, and no phase can be confirmed while one is open.`);
}

function sprintCheck(ctx, opt) {
  const { board, row } = requireSprint(ctx, 'be checked');
  if (row.status !== 'checking') refuse(`${sprintLabel(board, row)} is not handed in yet. The ${who('builder')} builds the slice, then: sprint ${ctx.slug} submit`);
  const rec = sprintRecord(ctx, row.id);
  const agent = String(opt.agent || '').replace(/^process-factory:/, '');
  if (!SPRINT_CHECKERS.includes(agent)) refuse(`"${agent}" does not check a sprint. A sprint is checked by: ${whoAll(SPRINT_CHECKERS)}. The other auditors of the phase check the whole product after the last sprint.`);
  if (typeof opt.report !== 'string') refuse('A sprint check needs --report <file>: the checker\'s written report.');
  const reportPath = path.resolve(ctx.solutionDir, opt.report);
  const reportRel = path.relative(ctx.solutionDir, reportPath).split(path.sep).join('/');
  if (!isInside(path.join(ctx.solutionDir, sprintDir(row.id)), reportPath) || !exists(reportPath) || fs.statSync(reportPath).size < MIN_REPORT_BYTES) refuse(`Report ${opt.report} must be a real report saved under ${sprintDir(row.id)}/ in the solution folder.`);
  if (fs.statSync(reportPath).mtimeMs < Date.parse(rec.submitted_at) - 2000) refuse(`Report ${opt.report} is older than this hand-in of the sprint. Each round is checked afresh and gets its own report.`);
  const text = fs.readFileSync(reportPath, 'utf8');
  const read = readAuditReport(text);
  if (read.problems.length) refuse(`Report ${opt.report} cannot be read as an audit: ${read.problems.join('; ')}. The checker (${agent}) corrects its report. Nobody else edits it.`);
  if (read.agent !== agent) refuse(`Report ${opt.report} says it was written by "${read.agent}", not by "${agent}". Each check is recorded from the checker's own report.`);
  const heading = text.split(/\r?\n/).find((line) => /^#\s/.test(line)) || '';
  if (!new RegExp(`\\b${row.id}\\b`).test(heading)) refuse(`Report ${opt.report} does not name the slice in its first heading. It reads "# Build sprint ${row.id} audit by ${agent}, round ${rec.round}".`);
  for (const key of ['blocking', 'major', 'minor']) {
    if (read.listed[key] !== read.counts[key]) refuse(`Report ${opt.report} states ${read.counts[key]} ${key} finding(s) but lists ${read.listed[key]} under headings like "### F-1 (${key}) title". The checker (${agent}) makes the two agree.`);
  }
  if (currentDigest(ctx.rootDir, ctx.solutionDir, 'build') !== rec.digest) refuse(`The code changed after ${sprintLabel(board, row)} was handed in. Run: sprint ${ctx.slug} submit again, and both checkers check what is there now.`);
  const prior = rec.checks.find((c) => c.agent === agent);
  if (prior) refuse(`${agent} already reported on this round of the sprint: ${prior.verdict}, in ${prior.report}. The first verdict of a round stands. A fail is answered by a fix and a new round, never by a second report.`);
  const counts = read.counts;
  let verdict = read.verdict;
  let target = null;
  if (verdict === 'upstream') {
    if (!read.target) refuse(`Report ${opt.report} gives an upstream verdict without naming the stage: "Verdict: upstream (target: <stage>)".`);
    target = requireStage(read.target);
    if (target.id === 'build') { verdict = 'fail'; target = null; }
  }
  if (verdict === 'pass') {
    if (counts.blocking || counts.major) refuse(`A pass with ${counts.blocking} blocking and ${counts.major} major finding(s) is not a pass. The verdict is fail, or upstream if an earlier stage must change.`);
    const duties = sliceDuties(ctx, row);
    if (countGaps(duties.gaps)) refuse(`The sprint cannot pass while what its slice covers is not traceable in code and tests:\n${formatGaps(duties.gaps)}\nEach id appears in the code and in a test, or the confirmed build plan lists it under not_in_code with a reason.`);
    if (agent === 'tester') {
      const off = proofProblems(ctx, rec.submitted_at, duties.mustProve);
      if (off.length) refuse(`The ${roleTitle('tester')}'s pass cannot be recorded without the proof of its run:\n- ${off.join('\n- ')}\nThe ${roleTitle('tester')} corrects it. Nobody else writes it.`);
    }
  } else if (!counts.blocking && !counts.major) {
    refuse(`A ${verdict} verdict names at least one blocking or major finding.`);
  }
  const entry = { agent, verdict, ...counts, report: reportRel, summary: read.titles.slice(0, 3).join('; ') || (verdict === 'pass' ? 'no blocking or major finding' : 'see the report'), at: now(), round: rec.round };
  if (target) entry.target = target.id;
  rec.checks.push(entry);
  log(ctx.state, `sprint-check-${verdict}`, 'build', `${row.id} ${agent}: ${entry.summary}`);
  const asked = registerQuestions(ctx, 'build', agent, reportRel, text);
  if (asked) console.log(`${agent} raised domain questions in ${reportRel}, kept as ${asked}. They go to the user, and no phase can be confirmed while one is open.`);
  const waiting = SPRINT_CHECKERS.filter((a) => !rec.checks.some((c) => c.agent === a));
  const saved = (what) => { saveState(ctx.solutionDir, ctx.state); checkpoint(ctx, `phase 8 build, sprint ${row.n} of ${board.total} (${row.id}) ${what}`); };
  if (waiting.length) {
    saved(`checked by ${agent}: ${verdict}`);
    console.log(`Recorded: ${agent} says ${verdict}. Still to report: ${whoAll(waiting)}.`);
    return;
  }
  const ups = rec.checks.filter((c) => c.verdict === 'upstream');
  const fails = rec.checks.filter((c) => c.verdict === 'fail');
  if (ups.length) {
    const earliest = ups.reduce((best, c) => (stageIndex(c.target) < stageIndex(best.target) ? c : best), ups[0]);
    const reason = [...ups, ...fails].map((c) => `${c.agent} at sprint ${row.id}: ${c.summary} (see ${c.report})`).join(' | ');
    const rerun = reopenFrom(ctx, earliest.target, reason, ups.map((c) => c.agent).join(', '));
    saved('found an earlier phase must change');
    console.log(`Upstream change needed. Stage "${earliest.target}" is reopened. These stages run again, in order, each with its audits and the user's confirmation: ${rerun.join(' > ')}.`);
    console.log(`Reports for the maker of "${earliest.target}": ${[...ups, ...fails].map((c) => c.report).join(', ')}`);
    return;
  }
  if (fails.length) {
    rec.status = 'building';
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
  console.log(`Tell the user now, in a short note that asks for nothing: what works now and how to try it, from the "For the user" section of ${sprintDir(row.id)}/builder-r${rec.round}.md${page.rel ? `, and that the review page shows it with the tests that prove each rule: ${page.rel}` : ''}. Do not wait for a reply: ${after.current ? `the next sprint starts by itself. Next: ${sprintLabel(after, after.current)}.` : `every sprint has passed. Next: submit ${ctx.slug} build, and every auditor of the phase checks the whole product once.`}`);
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
    writeFileAtomic(file, renderReview({ rootDir: ctx.rootDir, solutionDir: ctx.solutionDir, slug: ctx.slug, state: ctx.state, stageId, trace, sprints: stageId === 'build' ? sprintBoard(ctx) : null }));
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

function reopenFrom(ctx, targetId, reason, by) {
  const idx = stageIndex(targetId);
  const { state, solutionDir } = ctx;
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
  const rerun = [];
  for (let i = idx; i < STAGES.length; i++) {
    const st = state.stages[STAGE_IDS[i]];
    if (i === idx) {
      st.status = 'in_progress';
      st.round += 1;
      st.reopened = { at: now(), reason, by };
    } else if (st.status !== 'pending') {
      st.status = 'stale';
    }
    if (st.status !== 'pending') rerun.push(STAGE_IDS[i]);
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

function traceReport(ctx) {
  const { rootDir, solutionDir } = ctx;
  const spec = loadSpec(solutionDir);
  const ids = specIds(spec);
  const plan = loadBuildPlan(solutionDir) || {};
  const projectDir = path.dirname(rootDir);
  const idPattern = /\b(?:MSG|EX|EV|RC|AS|TK|SL|[EAWSRTOCQ])-\d{2,}\b/g;
  // Files the orchestrator generates hold every id by construction, so they
  // prove nothing about where an id is used and are left out of the scan.
  const generated = new Set([path.join(solutionDir, MESSAGE_TEXTS), path.join(solutionDir, PROTOTYPE_TOKENS)]);
  for (const key of ['tokens_path', 'messages_path']) if (typeof plan[key] === 'string' && plan[key].trim()) generated.add(path.resolve(projectDir, plan[key]));
  // In the code and the tests an id counts only where it stands in a source
  // file: a list of ids in a text or data file proves nothing.
  const NOT_SOURCE = /\.(md|txt|csv|json|log|lock)$/i;
  const scan = (base, rels, source = false) => {
    const found = new Set();
    for (const rel of rels) for (const file of listFiles(path.resolve(base, rel), { topOnly: source })) {
      if (generated.has(file) || (source && NOT_SOURCE.test(file))) continue;
      let content;
      try { content = fs.readFileSync(file, 'utf8'); } catch { continue; }
      for (const m of content.match(idPattern) || []) found.add(m);
    }
    return found;
  };
  const areas = {
    tasks: scan(solutionDir, ['design/tasks.md', 'design/information-architecture.md']),
    wireframes: scan(solutionDir, ['design/wireframes']),
    prototype: scan(solutionDir, ['design/prototype', 'design/usability-test.md']),
    guides: scan(solutionDir, ['rollout/guides']),
    architecture: scan(solutionDir, ['architecture/architecture.md', 'architecture/data-model.md']),
    code: scan(projectDir, (plan.code_paths || []).filter((p) => typeof p === 'string'), true),
    tests: scan(projectDir, (plan.test_paths || []).filter((p) => typeof p === 'string'), true),
  };
  const taskIds = [...areas.tasks].filter((id) => id.startsWith('TK-')).sort();
  const actorKind = new Map((spec.actors || []).map((a) => [a.id, a.kind]));
  const humanSteps = [];
  for (const w of spec.workflows || []) for (const s of w.steps || []) if (actorKind.get(s.actor) === 'human') humanSteps.push(s.id);
  const systemRules = (spec.rules || []).filter((r) => r.enforced_by === 'system' || r.enforced_by === 'both').map((r) => r.id);
  const waived = new Map((plan.not_in_code || []).filter((w) => w && typeof w === 'object').map((w) => [w.id, w.reason || '']));
  const missing = (list, area) => list.filter((id) => !areas[area].has(id));
  const catalog = loadMessages(solutionDir);
  const messages = catalog.ok ? catalog.messages : [];
  const messageIds = messages.map((m) => m.id);
  const coveredByMessage = new Set(messages.flatMap((m) => m.covers));
  // A message is needed in code unless everything it covers is deliberately not in code.
  const codeMessages = messages.filter((m) => !m.covers.length || !m.covers.every((id) => waived.has(id))).map((m) => m.id);
  const humanActors = (spec.actors || []).filter((a) => a && a.kind === 'human').map((a) => a.id);
  const gaps = {
    'design-direction': {
      rules_without_message: refusingRules(spec).filter((id) => !coveredByMessage.has(id)),
      exceptions_without_message: ids.EX.filter((id) => !coveredByMessage.has(id)),
    },
    tasks: { steps_done_by_people: missing(humanSteps, 'tasks'), exceptions: missing(ids.EX, 'tasks') },
    wireframes: { tasks: missing(taskIds, 'wireframes'), messages: missing(messageIds, 'wireframes') },
    prototype: { tasks: missing(taskIds, 'prototype'), messages: missing(messageIds, 'prototype') },
    architecture: { entities: missing(ids.E, 'architecture'), rules: missing(ids.R, 'architecture'), transitions: missing(ids.T, 'architecture'), records: missing(ids.RC, 'architecture'), exceptions: missing(ids.EX, 'architecture') },
    build: {
      rules_not_in_code: missing(systemRules, 'code').filter((id) => !waived.has(id)),
      rules_not_in_tests: missing(systemRules, 'tests').filter((id) => !waived.has(id)),
      transitions_not_in_code: missing(ids.T, 'code').filter((id) => !waived.has(id)),
      transitions_not_in_tests: missing(ids.T, 'tests').filter((id) => !waived.has(id)),
      exceptions_not_in_code: missing(ids.EX, 'code').filter((id) => !waived.has(id)),
      exceptions_not_in_tests: missing(ids.EX, 'tests').filter((id) => !waived.has(id)),
      messages_not_in_code: missing(codeMessages, 'code'),
    },
    rollout: {
      actors_without_guide: missing(humanActors, 'guides'),
      tasks_not_in_guides: missing(taskIds, 'guides'),
    },
  };
  const known = new Set([...Object.values(ids).flat(), ...taskIds, ...messageIds]);
  const unknown = {};
  for (const [area, found] of Object.entries(areas)) {
    const strays = [...found].filter((id) => !known.has(id) && !id.startsWith('SL-') && !(area === 'tasks' && id.startsWith('TK-')));
    if (strays.length) unknown[area] = strays.sort();
  }
  // What the QA Engineer's run must prove, id by id.
  const mustProve = [...new Set([...systemRules, ...ids.T, ...ids.EX])].filter((id) => !waived.has(id));
  return { gaps, unknown_ids: unknown, waived: Object.fromEntries(waived), task_ids: taskIds, must_prove: mustProve };
}

// The QA Engineer's proof, reports/build/proof.json: the run it made and, for
// every system rule, transition and exception, the test file that proves it.
// The orchestrator checks it before it records the QA Engineer's pass.
function proofProblems(ctx, since, mustProve) {
  const rel = 'reports/build/proof.json';
  const file = path.join(ctx.solutionDir, rel);
  if (!exists(file)) return [`${rel} is missing. The QA Engineer writes it from its run: { "command": "...", "passed": <n>, "failed": 0, "proven": [{ "id": "R-01", "file": "<a test file inside the test paths>", "test": "<the test's title>" }] }.`];
  let proof;
  try { proof = readJson(file); } catch (e) { return [`${rel} is not valid JSON: ${e.message}`]; }
  const problems = [];
  if (since && fs.statSync(file).mtimeMs < Date.parse(since) - 2000) problems.push(`${rel} is older than this submission. Every round and every sprint is run again and gets its own proof.`);
  if (!(Number(proof && proof.passed) > 0) || Number(proof.failed) !== 0) problems.push(`${rel} must state the run: "passed" above 0 and "failed": 0. It states passed ${proof && proof.passed}, failed ${proof && proof.failed}.`);
  const art = stageArtifacts(ctx.rootDir, ctx.solutionDir, 'build');
  const named = new Map();
  for (const p of proof && Array.isArray(proof.proven) ? proof.proven : []) {
    if (!p || typeof p.id !== 'string' || typeof p.file !== 'string') continue;
    if (!named.has(p.id)) named.set(p.id, []);
    named.get(p.id).push(p.file);
  }
  const holds = (id, f) => {
    const abs = path.resolve(art.base, f);
    if (!(art.testRels || []).some((r) => isInside(path.resolve(art.base, r), abs)) || !exists(abs) || !fs.statSync(abs).isFile()) return false;
    try { return fs.readFileSync(abs, 'utf8').includes(id); } catch { return false; }
  };
  const missing = mustProve.filter((id) => !(named.get(id) || []).some((f) => holds(id, f)));
  if (missing.length) problems.push(`${rel} names no test file inside the test paths that holds: ${missing.join(', ')}. Each system rule, transition and exception is proven by a test that names it.`);
  return problems;
}

const countGaps = (group) => Object.values(group).reduce((n, list) => n + list.length, 0);

function formatGaps(group) {
  return Object.entries(group).filter(([, list]) => list.length).map(([name, list]) => `  ${name.replace(/_/g, ' ')}: ${list.join(', ')}`).join('\n');
}

// Rules that can refuse an action need a message the user reads when they do.
const REFUSING_KINDS = new Set(['validation', 'permission', 'constraint', 'policy']);
function refusingRules(spec) {
  return (spec.rules || []).filter((r) => r && (r.enforced_by === 'system' || r.enforced_by === 'both') && REFUSING_KINDS.has(r.kind)).map((r) => r.id);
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
    const extra = Object.keys(entry).filter((l) => !catalog.languages.includes(l));
    if (extra.length) problems.push(`Message ${id} has wording in ${extra.join(', ')}, which the catalog does not list as an interface language.`);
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

// The tokens of a solution: the look of the design system it pins, then the
// solution-only tokens of the visual design system stage, then those the
// prototype stage added.
function mergedTokens(solutionDir) {
  const out = {};
  for (const rel of [`${SYSTEM_PARTS.look.dir}/tokens.json`, SOLUTION_TOKENS, 'design/prototype/tokens.json']) {
    const file = path.join(solutionDir, rel);
    if (!exists(file)) continue;
    try { deepMerge(out, readJson(file)); } catch (e) { refuse(`${rel} is not valid JSON: ${e.message}`); }
  }
  return out;
}

const GENERATED_NOTE = 'Generated by process-factory from the design system. Do not edit: change the design, then run "generate".';

function tokensCss(tokens) {
  const lines = [];
  const walk = (obj, prefix) => {
    for (const [k, v] of Object.entries(obj)) {
      const name = `${prefix}-${String(k).toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
      if (v && typeof v === 'object' && !Array.isArray(v)) walk(v, name);
      else lines.push(`  -${name}: ${v};`);
    }
  };
  walk(tokens, '');
  return `/* ${GENERATED_NOTE} */\n:root {\n${lines.join('\n')}\n}\n`;
}

function tokensFile(solutionDir, file) {
  const tokens = mergedTokens(solutionDir);
  return file.endsWith('.json') ? JSON.stringify({ _note: GENERATED_NOTE, ...tokens }, null, 2) + '\n' : tokensCss(tokens);
}

// What the orchestrator generates for a stage: [{ file, label, content }].
function generatedFiles(ctx, stageId) {
  const { rootDir, solutionDir } = ctx;
  if (stageId === 'prototype') return [{ file: path.join(solutionDir, PROTOTYPE_TOKENS), label: PROTOTYPE_TOKENS, content: tokensFile(solutionDir, PROTOTYPE_TOKENS) }];
  if (stageId !== 'build') return [];
  const plan = loadBuildPlan(solutionDir) || {};
  const projectDir = path.dirname(rootDir);
  const out = [];
  if (typeof plan.tokens_path === 'string' && plan.tokens_path.trim()) out.push({ file: path.resolve(projectDir, plan.tokens_path), label: plan.tokens_path, content: tokensFile(solutionDir, plan.tokens_path) });
  if (typeof plan.messages_path === 'string' && plan.messages_path.trim()) {
    const loaded = loadTexts(solutionDir);
    if (!loaded.ok) refuse(`The message wording is not complete:\n- ${loaded.problems.join('\n- ')}`);
    const messages = Object.fromEntries(Object.keys(loaded.texts).sort().map((id) => [id, loaded.texts[id]]));
    out.push({ file: path.resolve(projectDir, plan.messages_path), label: plan.messages_path, content: JSON.stringify({ _note: GENERATED_NOTE, languages: loaded.languages, messages }, null, 2) + '\n' });
  }
  return out;
}

function generatedProblems(ctx, stageId) {
  const same = (a, b) => a.replace(/\r\n/g, '\n') === b;
  return generatedFiles(ctx, stageId).filter((g) => !exists(g.file) || fs.statSync(g.file).isDirectory() || !same(fs.readFileSync(g.file, 'utf8'), g.content)).map((g) => g.label);
}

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
      return `${ctx.slug} moved from version ${lock.version} to version ${latest} of the design system's ${P.holds}, which only adds to it.`;
    }
    const kept = ctx.state.design_system_kept;
    if (cmp.kind === 'breaking' && !(kept && kept.version === latest)) return `Note: design system version ${latest} is published and changes things ${ctx.slug} was designed against. The user decides between "adopt" and "keep-pin" before this stage can be submitted.`;
  }
  return '';
}

// Does a file the user wrote hold a brand value? One word of the value that
// carries meaning (three characters or more) must stand in it.
function sourceHolds(file, value) {
  const words = plainWords(String(value ?? '')).split(' ').filter((w) => w.length >= 3);
  if (!words.length) return true;
  let hay = '';
  try { hay = ` ${plainWords(fs.readFileSync(file, 'utf8'))} `; } catch { return false; }
  return words.some((w) => hay.includes(` ${w} `));
}

// The gates every part of the design system passes before its stage is
// submitted: all its files, brand facts that come from the user, and a
// version number that is honest about what changed. Adds to `problems` and
// returns the pin and whether the part will be published.
function validatePart(ctx, part, problems) {
  const { rootDir, solutionDir } = ctx;
  const P = SYSTEM_PARTS[part];
  const copy = partDir(solutionDir, part);
  for (const f of P.files) if (!exists(path.join(copy, f))) problems.push(`${P.dir}/${f} is missing.`);
  for (const f of P.files.filter((x) => x.endsWith('.json'))) {
    if (exists(path.join(copy, f))) { try { readJson(path.join(copy, f)); } catch (e) { problems.push(`${P.dir}/${f} is not valid JSON: ${e.message}`); } }
  }
  const sys = readManifest(copy, part);
  if (sys) {
    if (!Number.isInteger(sys.version) || sys.version < 1) problems.push(part === 'rules'
      ? `${P.dir}/${P.manifest} needs a whole "version" of 1 or more. The first design direction in a workspace builds version 1.`
      : `${P.dir}/${P.manifest} needs a whole "version" of 1 or more: the look is still the empty template. The first visual design system stage in a workspace builds it.`);
    const brand = sys.brand && typeof sys.brand === 'object' ? sys.brand : {};
    for (const key of P.brand) {
      const fact = brand[key];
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
        problems.push(`Brand fact "${key}" ("${String(fact.value).slice(0, 80)}") is not in ${source}. A brand fact is the user's: their words go in the profile or the notes first. If they gave none, propose the value as an "assumption" and get their yes.`);
      }
    }
  }
  const latest = latestVersion(rootDir);
  const digest = partDigest(copy);
  const match = publishedVersions(rootDir).filter((n) => partDigest(versionDir(rootDir, n, part)) === digest).pop();
  let pin = null;
  let publish = false;
  if (match !== undefined) {
    pin = { version: match, digest };
    if (match < latest) {
      const cmp = comparePart(part, copy, versionDir(rootDir, latest, part));
      const kept = ctx.state.design_system_kept;
      if (cmp.kind === 'breaking' && !(kept && kept.version === latest)) problems.push(`ASK USER design system: ${ctx.slug} is on version ${match}, and version ${latest} changes things it was designed against. The user decides: "adopt ${ctx.slug}" or "keep-pin ${ctx.slug}", each with --by and --words.`);
    }
  } else if (sys) {
    const next = latest + 1;
    const index = readSystemIndex(rootDir).versions.find((v) => v.version === latest);
    if (sys.version !== next) problems.push(`The ${part} of the design system in ${P.dir}/ ${part === 'rules' ? 'differ' : 'differs'} from every published version, so ${part === 'rules' ? 'they are' : 'it is'} published as version ${next} when the user confirms this stage. Set "version" to ${next} in ${P.manifest}.${latest && sys.version <= latest && index && index.solution && index.solution !== ctx.slug ? ` Version ${latest} was published by "${index.solution}" meanwhile: bring your changes onto ${DESIGN_SYSTEM_DIRNAME}/${VERSIONS_DIRNAME}/v${latest}/${part}/ first.` : ''}`);
    const line = (Array.isArray(sys.changelog) ? sys.changelog : []).find((c) => c && c.version === next);
    if (!line || !String(line.summary || '').trim()) problems.push(`${P.manifest} needs a changelog line for version ${next}: { "version": ${next}, "solution": "${ctx.slug}", "summary": "what changed" }.`);
    pin = { version: next, digest };
    publish = true;
  }
  return { pin, publish, latest };
}

// The gates of the design direction: the rules of the design system, and a
// catalog entry for every rule that can refuse and every exception.
function validateDirection(ctx) {
  const { solutionDir } = ctx;
  const problems = [];
  const result = validatePart(ctx, 'rules', problems);
  const catalog = loadMessages(solutionDir);
  problems.push(...catalog.problems);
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
  const result = validatePart(ctx, 'look', problems);
  const tokens = path.join(solutionDir, SOLUTION_TOKENS);
  if (exists(tokens)) { try { readJson(tokens); } catch (e) { problems.push(`${SOLUTION_TOKENS} is not valid JSON: ${e.message}`); } }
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
  for (let i = dirIdx + 1; i < STAGES.length; i++) {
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
    for (let k = Math.max(i, lastIdx + 1); k < STAGES.length; k++) {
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
function requireHooks(ctx) {
  const turn = readTurn(ctx.rootDir);
  if (turn !== null) { if (ctx.state) ctx.state.hooks_seen = true; return turn; }
  if ((ctx.state && ctx.state.hooks_seen) || readMessages(ctx.rootDir) !== null) refuse(`The count of the user's messages (${ROOT_DIRNAME}/.turn) is missing, though the hooks ran in this workspace before. Nothing can be recorded in the user's name without it. Tell the user and end your turn: their next message brings it back.`);
  return null;
}

function requireUserWords(ctx, words, afterTurn, verb, afterAt) {
  const turn = readTurn(ctx.rootDir);
  if (turn === null) return null; // hooks never ran here: nothing to check against
  const trusted = trustedMessages(ctx.rootDir);
  if (trusted === null) refuse(`No message of the user is on record in this workspace, so nothing can be recorded in their name. Tell them where things stand and end your turn: their next message is kept.`);
  if (trusted.problem) refuse(`The record of the user's messages is signed, and the key that checks it is not on this machine, so none of it can be trusted. Tell the user where things stand and end your turn: their next message is signed with a new key.`);
  const messages = trusted.messages;
  const found = findQuoted(messages, words, afterTurn, afterAt);
  if (found) return found;
  const recent = messagesAfter(messages, afterTurn, afterAt);
  const last = recent[recent.length - 1];
  const shown = last && last.text.trim() ? ` Their latest message reads: "${last.text.trim().replace(/\s+/g, ' ').slice(0, 300)}".` : ' No message of theirs with words is on record since then.';
  refuse(`--words must quote the user's own message, word for word, and "${String(words).trim().slice(0, 120)}" is not in anything they wrote since they could ${verb}.${shown} Quote the part of their reply that gives the decision. If their reply does not give it, ask them and end your turn.`);
}

function requireUserWrote(ctx, latest, verb, words) {
  const entry = readSystemIndex(ctx.rootDir).versions.find((v) => v.version === latest);
  const turn = readTurn(ctx.rootDir);
  if (entry && Number.isFinite(entry.turn) && turn !== null && turn <= entry.turn) refuse(`The user has not written since design system version ${latest} was published. Tell them in plain words what changed, end your turn, and ${verb} only with their own reply. Never decide it on their behalf.`);
  if (words !== undefined) requireUserWords(ctx, words, entry && Number.isFinite(entry.turn) ? entry.turn : null, verb, entry && Number.isFinite(entry.turn) ? entry.at : null);
}

function validateBuildPlan(ctx) {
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
      else if (isInside(rootDir, abs)) problems.push(`"${key}" entry "${p}" is inside the factory workspace. Code lives in the project, outside ${ROOT_DIRNAME}/.`);
      else if (path.relative(projectDir, abs).split(path.sep).some((seg) => SKIP_DIRS.has(seg))) problems.push(`"${key}" entry "${p}" uses a folder name reserved for generated files (${[...SKIP_DIRS].join(', ')}), which the factory does not read. Choose another folder.`);
    }
  };
  checkPaths('code_paths', true);
  checkPaths('test_paths', true);
  // Two solutions never share a folder: each build locks its own files.
  const mine = ['code_paths', 'test_paths'].flatMap((k) => (Array.isArray(plan[k]) ? plan[k] : [])).filter((p) => typeof p === 'string' && p.trim()).map((p) => path.resolve(projectDir, p));
  for (const other of solutions(rootDir)) {
    if (other === ctx.slug) continue;
    const theirs = loadBuildPlan(path.join(rootDir, other)) || {};
    for (const p of ['code_paths', 'test_paths'].flatMap((k) => (Array.isArray(theirs[k]) ? theirs[k] : [])).filter((x) => typeof x === 'string' && x.trim())) {
      const abs = path.resolve(projectDir, p);
      const clash = mine.find((m) => isInside(m, abs) || isInside(abs, m));
      if (clash) problems.push(`"${path.relative(projectDir, clash)}" overlaps "${p}", which belongs to the solution "${other}". Each solution keeps its code and its tests in folders of its own.`);
    }
  }
  if (!String(plan.stack || '').trim() || /^open$/i.test(String(plan.stack).trim())) problems.push('"stack" must name the chosen stack.');
  if (!String(plan.test_command || '').trim()) problems.push('"test_command" must say how the tests are run.');
  if (!String(plan.setup_command || '').trim()) problems.push('"setup_command" must say how a clean copy of the code becomes a running instance. The run ends with a product that is ready to deploy.');
  const guide = typeof plan.deploy_guide === 'string' ? plan.deploy_guide.trim() : '';
  const codeDirs = Array.isArray(plan.code_paths) ? plan.code_paths.filter((x) => typeof x === 'string' && x.trim()).map((x) => path.resolve(projectDir, x)) : [];
  if (!guide) problems.push('"deploy_guide" must name the deployment guide the build will write, for example "app/DEPLOY.md".');
  else if (!codeDirs.some((dir) => isInside(dir, path.resolve(projectDir, guide)) && path.resolve(projectDir, guide) !== dir)) problems.push(`"deploy_guide" ("${guide}") must be a file inside one of the code_paths, so that it is locked and audited with the build.`);
  const tokensPath = typeof plan.tokens_path === 'string' ? plan.tokens_path.trim() : '';
  if (!tokensPath) problems.push('"tokens_path" must name the file in the code that holds the design tokens of the pinned design system, for example "app/styles/tokens.css". Screens take colours, type and spacing from it, never as literals.');
  else if (!codeDirs.some((dir) => isInside(dir, path.resolve(projectDir, tokensPath)) && path.resolve(projectDir, tokensPath) !== dir)) problems.push(`"tokens_path" ("${tokensPath}") must be a file inside one of the code_paths.`);
  else if (!/\.(css|json)$/.test(tokensPath)) problems.push(`"tokens_path" ("${tokensPath}") must end in .css or .json: the orchestrator generates this file from the design system, as CSS custom properties or as JSON.`);
  const messagesPath = typeof plan.messages_path === 'string' ? plan.messages_path.trim() : '';
  if (!messagesPath) problems.push('"messages_path" must name the JSON file in the code that holds the wording of every message, for example "app/messages.json". The orchestrator generates it, and the code reads every message from it by id.');
  else if (!codeDirs.some((dir) => isInside(dir, path.resolve(projectDir, messagesPath)) && path.resolve(projectDir, messagesPath) !== dir)) problems.push(`"messages_path" ("${messagesPath}") must be a file inside one of the code_paths.`);
  else if (!/\.json$/.test(messagesPath)) problems.push(`"messages_path" ("${messagesPath}") must end in .json.`);
  const spec = loadSpec(solutionDir);
  const ids = specIds(spec);
  const known = new Set(Object.values(ids).flat());
  const covered = new Set();
  if (!Array.isArray(plan.slices) || !plan.slices.length) problems.push('"slices" must list at least one build slice.');
  for (const s of plan.slices || []) {
    if (!s || typeof s !== 'object') { problems.push('Every slice is an object with an id and a covers list.'); continue; }
    if (!/^SL-\d{2,}$/.test(String(s.id || ''))) problems.push(`Slice id "${s.id}" should look like SL-01.`);
    for (const id of Array.isArray(s.covers) ? s.covers : []) { if (!known.has(id)) problems.push(`Slice ${s.id} covers unknown id "${id}".`); covered.add(id); }
  }
  for (const w of plan.not_in_code || []) {
    if (!w || typeof w !== 'object') { problems.push('Every not_in_code entry is an object with an id and a reason.'); continue; }
    if (!known.has(w.id)) problems.push(`not_in_code names unknown id "${w.id}".`);
    if (!String(w.reason || '').trim()) problems.push(`not_in_code entry ${w.id} has no reason.`);
    covered.add(w.id);
  }
  const mustCover = [...ids.S, ...ids.R, ...ids.T, ...ids.EX, ...ids.RC];
  const uncovered = mustCover.filter((id) => !covered.has(id));
  if (uncovered.length) problems.push(`No slice covers: ${uncovered.join(', ')}. Every step, rule, transition, record and exception belongs to a slice or to not_in_code with a reason.`);
  if (problems.length) refuse(`The build plan is not ready:\n- ${problems.join('\n- ')}`);
  return plan;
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
  writeJson(path.join(lookDir, 'look.json'), { version, brand: pick(SYSTEM_PARTS.look.brand), changelog });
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

// ---------- commands ----------

const commands = {
  init({ pos, opt }) {
    const slug = pos[0];
    if (!slug || !/^[a-z0-9][a-z0-9-]*$/.test(slug)) refuse('Usage: init <slug> --name "Solution name". The slug uses lowercase letters, digits and hyphens.');
    const rootDir = workspaceRoot(opt) || path.join(projectFolder(process.cwd()), ROOT_DIRNAME);
    fs.mkdirSync(rootDir, { recursive: true });
    const marker = path.join(rootDir, ROOT_MARKER);
    if (!exists(marker)) fs.writeFileSync(marker, 'process-factory workspace. Do not delete.\n');
    const profile = path.join(rootDir, 'profile.md');
    if (!exists(profile)) fs.writeFileSync(profile, PROFILE_TEMPLATE);
    const sysDir = designSystemDir(rootDir);
    fs.mkdirSync(path.join(sysDir, VERSIONS_DIRNAME), { recursive: true });
    if (!exists(path.join(sysDir, SYSTEM_INDEX))) writeJson(path.join(sysDir, SYSTEM_INDEX), { versions: [] });
    const solutionDir = path.join(rootDir, slug);
    if (exists(path.join(solutionDir, 'state.json'))) refuse(`Solution "${slug}" already exists. Use "next ${slug}" to continue it.`);
    const name = typeof opt.name === 'string' ? opt.name : slug;
    for (const d of ['notes', 'reports', REVIEW_DIRNAME, 'design/direction', 'design/visual', 'architecture', 'rollout/guides']) fs.mkdirSync(path.join(solutionDir, d), { recursive: true });
    writeJson(path.join(solutionDir, 'spec.json'), emptySpec(name, slug));
    // The record of the user's messages and the counter are this machine's, not the project's.
    const ignore = path.join(rootDir, '.gitignore');
    if (!exists(ignore)) fs.writeFileSync(ignore, '.messages.json\n.turn\n.lock\n*.tmp\nstate.json.bak\n');
    const state = { factory_state: 1, slug, name, created_at: now(), stages: Object.fromEntries(STAGE_IDS.map((id) => [id, emptyStage()])), history: [], accepted_words: [], questions: [] };
    log(state, 'created', 'spec', name);
    saveState(solutionDir, state);
    const repo = openRepo(rootDir);
    const branch = repo ? productBranch(rootDir, repo) : null;
    checkpoint({ rootDir, solutionDir, state, slug }, 'solution created');
    console.log(`Created ${path.relative(process.cwd(), solutionDir) || solutionDir}`);
    if (branch) console.log(`Saved to git branch "${branch}" after every step, confirmed or not, whatever branch a session has checked out: every session works from that one branch. To name another: branch <name>`);
    console.log(`Profile: ${path.relative(process.cwd(), profile)} (technology and brand facts every solution inherits)`);
    console.log(`Design system: ${path.relative(process.cwd(), sysDir)} (published versions, shared by every solution; ${latestVersion(rootDir) ? `latest is version ${latestVersion(rootDir)}` : 'none published yet'})`);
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
    const stage = requireStage(pos[1]);
    requireCurrent(ctx, stage.id, 'begin');
    const st = ctx.state.stages[stage.id];
    if (st.status === 'pending' || st.status === 'stale' || st.status === 'confirmed') st.round += 1;
    else if (st.status === 'submitted' || st.status === 'ready') st.round += 1;
    const seeded = partOfStage(stage.id) ? seedPart(ctx, partOfStage(stage.id)) : '';
    const was = st.status;
    // A new run of the build, after something before it changed, runs every
    // sprint again. A build that is only reworked keeps the sprints it passed.
    if (stage.id === 'build' && ['pending', 'stale', 'confirmed'].includes(was)) st.sprints = {};
    st.status = 'in_progress';
    st.audits = [];
    st.carry = null;
    st.ready_turn = null;
    st.confirmed = null;
    log(ctx.state, 'began', stage.id, `round ${st.round}${was === 'stale' ? ', rerun after an upstream change' : ''}${typeof opt.reason === 'string' ? ': ' + opt.reason : ''}`);
    saveState(ctx.solutionDir, ctx.state);
    checkpoint(ctx, `phase ${stageIndex(stage.id) + 1} ${stage.id} started, round ${st.round}`);
    console.log(`${phaseName(stage.id)} (stage "${stage.id}") is in progress, round ${st.round}. Maker: ${who(stage.maker)}.${stage.id === 'build' ? '' : ` When the work is done: submit ${ctx.slug} ${stage.id}`}`);
    if (stage.id === 'build') {
      const board = sprintBoard(ctx);
      console.log(board.current
        ? `It runs in ${board.total} sprint(s), one per slice of the build plan, in the plan's order. Each sprint: the ${roleTitle('builder')} builds one slice, the ${SPRINT_CHECKERS.map(roleTitle).join(' and the ')} check it, a fail is fixed before the next slice, and the user gets a short note. Run: next ${ctx.slug}`
        : `Every sprint of this build has passed before. The ${roleTitle('builder')} makes the change, then: submit ${ctx.slug} build`);
    }
    if (seeded) console.log(seeded);
    if (stage.id === 'build' && ctx.state.releases) console.log(releaseNote(ctx));
    if (st.round > MAX_ROUNDS_BEFORE_ESCALATION) console.log(`Note: this is round ${st.round}. Tell the user plainly why this stage keeps coming back before going on.`);
  },

  submit({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    const stage = requireStage(pos[1]);
    requireCurrent(ctx, stage.id, 'be submitted');
    const st = ctx.state.stages[stage.id];
    if (st.status !== 'in_progress') refuse(`Stage "${stage.id}" is ${st.status}. Run "begin ${ctx.slug} ${stage.id}" before submitting work.`);
    const missing = stage.required.filter((rel) => !exists(path.join(ctx.solutionDir, rel)));
    if (missing.length) refuse(`Stage "${stage.id}" is not complete. Missing: ${missing.join(', ')}.`);
    const notes = [];
    if (stage.id === 'spec') {
      const result = checkSpec(loadSpec(ctx.solutionDir));
      if (!result.ok) refuse(`The spec has gaps, so it cannot go to audit. Close model gaps from the user's notes, and put every ASK USER point to the user.\n${formatCheck(result)}`);
      // A confirmation recorded in the user's words must be words they wrote.
      const spec = loadSpec(ctx.solutionDir);
      const notTheirs = [];
      const recorded = (where, words) => { if (String(words || '').trim() && !wordsAreTheirs(ctx, words)) notTheirs.push(`ASK USER ${where}: the words recorded as the user's confirmation ("${String(words).trim().slice(0, 120)}") are not in anything they wrote. Record their reply word for word, or ask them.`); };
      recorded('goal', (spec.goal || {}).confirmed_words);
      for (const a of Array.isArray(spec.assumptions) ? spec.assumptions : []) if (a && a.confirmed) recorded(a.id, a.confirmed_words);
      if (notTheirs.length) refuse(`The spec cannot go to audit:\n${notTheirs.join('\n')}`);
      fs.writeFileSync(path.join(ctx.solutionDir, 'spec.md'), renderSpec(spec, 'Draft. In audit, not yet confirmed.'));
      if (result.warnings.length) notes.push(`${result.warnings.length} warning(s) for the auditor to judge. Run: check ${ctx.slug}`);
    }
    st.system = null;
    const part = partOfStage(stage.id);
    if (part) {
      const result = part === 'rules' ? validateDirection(ctx) : validateVisual(ctx);
      // The orchestrator writes the pin: the version and digest of the part
      // of the design system this solution is designed against.
      writeJson(path.join(ctx.solutionDir, SYSTEM_PARTS[part].lock), result.pin);
      st.system = { part, publish: result.publish, base: result.latest, version: result.pin.version };
      notes.push(result.publish ? `The ${part} of the design system of ${ctx.slug} ${part === 'rules' ? 'differ' : 'differs'} from what is published. The design system becomes version ${result.pin.version} for every solution when the user confirms this stage.` : `${ctx.slug} is pinned to published design system version ${result.pin.version} for its ${part}.`);
    }
    if (stage.id === 'wireframes') {
      const loaded = loadTexts(ctx.solutionDir);
      if (!loaded.ok) refuse(`The wireframes are not ready. Every message of the catalog needs its wording in ${MESSAGE_TEXTS}, in every interface language:\n- ${loaded.problems.join('\n- ')}`);
    }
    if (stage.id === 'prototype') {
      const off = generatedProblems(ctx, 'prototype');
      if (off.length) refuse(`${off.join(', ')} is not what the design system and the solution's tokens produce. Run: generate ${ctx.slug}. The prototype takes every colour, type size and spacing from that file.`);
    }
    if (stage.id === 'architecture') validateBuildPlan(ctx);
    if (stage.id === 'build') {
      const board = sprintBoard(ctx);
      if (board.current) refuse(`The build is handed to its auditors after the last sprint, and ${sprintLabel(board, board.current)} has not passed (${board.passed} of ${board.total} done). Run: next ${ctx.slug}`);
      const plan = loadBuildPlan(ctx.solutionDir) || {};
      const projectDir = path.dirname(ctx.rootDir);
      for (const key of ['code_paths', 'test_paths']) for (const p of plan[key] || []) if (!listFiles(path.resolve(projectDir, p)).length) refuse(`"${p}" from the build plan holds no files yet.`);
      const guide = path.resolve(projectDir, String(plan.deploy_guide || ''));
      if (!plan.deploy_guide || !exists(guide) || fs.statSync(guide).isDirectory() || fs.readFileSync(guide, 'utf8').trim().length < MIN_DEPLOY_GUIDE_CHARS) refuse(`The build is not ready to deploy: the deployment guide "${plan.deploy_guide || ''}" is missing or only a stub. A build is finished when someone who was not there can put it on its hosting from the guide.`);
      if (!plan.tokens_path || !plan.messages_path) refuse(`The confirmed build plan names no ${!plan.tokens_path ? 'tokens_path' : 'messages_path'}. The orchestrator generates the design tokens and the message wording into the code from those two paths. Reopen the architecture to add it: reopen ${ctx.slug} architecture --reason "name tokens_path and messages_path in the build plan"`);
      const off = generatedProblems(ctx, 'build');
      if (off.length) refuse(`These files are not what the design system and the message wording produce: ${off.join(', ')}. Run: generate ${ctx.slug}. Nobody edits them by hand: screens take colours, type and spacing from the tokens file, and every message from the messages file by its id.`);
    }
    if (stage.id === 'rollout') {
      const lacking = traceReport(ctx).gaps.rollout.actors_without_guide;
      if (lacking.length) refuse(`Every person who works with the solution gets an operator guide in rollout/guides/, which names their actor id. No guide for: ${lacking.join(', ')}.`);
    }
    const trace = traceReport(ctx);
    const group = trace.gaps[stage.id];
    if (group && countGaps(group)) notes.push(`Traceability gaps the auditors must settle:\n${formatGaps(group)}`);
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
    log(ctx.state, 'submitted', stage.id, `round ${st.round}`);
    const makerReport = `reports/${stage.id}/${stage.maker}-r${st.round}.md`;
    if (exists(path.join(ctx.solutionDir, makerReport))) {
      const asked = registerQuestions(ctx, stage.id, stage.maker, makerReport, fs.readFileSync(path.join(ctx.solutionDir, makerReport), 'utf8'));
      if (asked) notes.push(`The maker raised domain questions in ${makerReport}, kept as ${asked}. They go to the user, and no stage can be confirmed while one is open.`);
    }
    saveState(ctx.solutionDir, ctx.state);
    checkpoint(ctx, `phase ${stageIndex(stage.id) + 1} ${stage.id} handed to its auditors, round ${st.round}`);
    const due = stage.auditors.filter((name) => !st.audits.some((a) => a.agent === name));
    console.log(`Stage "${stage.id}" submitted (round ${st.round}). Required audits, each by a fresh agent: ${whoAll(due)}.`);
    if (st.audits.length) console.log(`Passed last round and carried, not audited again: ${st.audits.map((a) => a.agent).join(', ')}.`);
    for (const n of notes) console.log(n);
  },

  audit({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    const stage = requireStage(pos[1]);
    requireCurrent(ctx, stage.id, 'be audited');
    const st = ctx.state.stages[stage.id];
    if (st.status !== 'submitted' && st.status !== 'ready') refuse(`Stage "${stage.id}" is ${st.status}, so there is nothing to audit. Work is submitted first.`);
    const agent = String(opt.agent || '').replace(/^process-factory:/, '');
    if (!stage.auditors.includes(agent)) refuse(`"${agent}" does not audit stage "${stage.id}". Its auditors: ${whoAll(stage.auditors)}.`);
    if (typeof opt.report !== 'string') refuse('An audit needs --report <file>: the auditor\'s written report.');
    const reportPath = path.resolve(ctx.solutionDir, opt.report);
    if (!isInside(path.join(ctx.solutionDir, 'reports'), reportPath) || !exists(reportPath) || fs.statSync(reportPath).size < MIN_REPORT_BYTES) refuse(`Report ${opt.report} must be a real report saved under reports/ in the solution folder.`);
    if (st.submitted_at && fs.statSync(reportPath).mtimeMs < Date.parse(st.submitted_at) - 2000) refuse(`Report ${opt.report} is older than this submission. Each round is audited afresh and gets its own report.`);
    // The verdict and the counts are read from the report itself. What the
    // command says about them is only checked against it.
    const read = readAuditReport(fs.readFileSync(reportPath, 'utf8'));
    if (read.problems.length) refuse(`Report ${opt.report} cannot be read as an audit: ${read.problems.join('; ')}. The auditor (${agent}) corrects its report. Nobody else edits it.`);
    if (read.agent !== agent) refuse(`Report ${opt.report} says it was written by "${read.agent}", not by "${agent}". Each auditor's audit is recorded from its own report.`);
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
    requireSystemBase(ctx, stage.id);
    let target = null;
    let effective = verdict;
    if (verdict === 'upstream') {
      if (!read.target) refuse(`Report ${opt.report} gives an upstream verdict without naming the stage: "Verdict: upstream (target: <stage>)".`);
      target = requireStage(read.target);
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
      if (stage.id === 'spec') {
        const result = checkSpec(loadSpec(ctx.solutionDir));
        if (!result.ok) refuse(`The gap checker still reports problems, so the spec cannot pass.\n${formatCheck(result)}`);
      }
      if (stage.id === 'build') {
        const group = traceReport(ctx).gaps.build;
        if (countGaps(group)) refuse(`The build cannot pass while the spec is not fully traceable in code and tests:\n${formatGaps(group)}\nEach id appears in the code and in a test, or the confirmed build plan lists it under not_in_code with a reason.`);
        if (agent === 'tester') {
          const off = proofProblems(ctx, st.submitted_at, traceReport(ctx).must_prove);
          if (off.length) refuse(`The QA Engineer's pass cannot be recorded without the proof of its run:\n- ${off.join('\n- ')}\nThe tester corrects it. Nobody else writes it.`);
        }
      }
    } else if (!counts.blocking && !counts.major) {
      refuse(`A ${effective} verdict names at least one blocking or major finding.`);
    }

    // Every auditor of the round reports before anything moves, so that no
    // verdict is lost and the maker gets all findings at once.
    st.audits = st.audits.filter((a) => !(a.agent === agent && a.digest === digest)).filter((a) => a.digest === digest).concat(entry);
    log(ctx.state, `audit-${effective}`, stage.id, `${agent}: ${entry.summary}`);
    const asked = registerQuestions(ctx, stage.id, agent, reportRel, fs.readFileSync(reportPath, 'utf8'));
    if (asked) console.log(`${agent} raised domain questions in ${reportRel}, kept as ${asked}. They go to the user, and no stage can be confirmed while one is open.`);
    const waiting = stage.auditors.filter((name) => !st.audits.some((a) => a.agent === name));
    const phase = `phase ${stageIndex(stage.id) + 1} ${stage.id}`;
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
      console.log(`Upstream change needed. Stage "${earliest.target}" is reopened. These stages run again, in order, each with its audits and the user's confirmation: ${rerun.join(' > ')}.`);
      console.log(`Reports for the maker of "${earliest.target}": ${[...ups, ...fails].map((a) => a.report).join(', ')}`);
      return;
    }
    if (fails.length) {
      st.last_failure = { round: st.round, reports: fails.map((a) => a.report), summary: fails.map((a) => `${a.agent}: ${a.summary}`).join(' | ') };
      st.carry = { round: st.round, audits: st.audits.filter((a) => a.verdict === 'pass' && !ALWAYS_REAUDIT.has(a.agent)) };
      st.status = 'in_progress';
      st.round += 1;
      st.ready_turn = null;
      saveState(ctx.solutionDir, ctx.state);
      checkpoint(ctx, `${phase} failed its audit, round ${st.round - 1}`);
      const again = stage.auditors.filter((name) => !st.carry.audits.some((a) => a.agent === name));
      console.log(`Stage "${stage.id}" failed its audit and is back in progress (round ${st.round}). The maker, ${who(stage.maker)}, fixes the findings in ${st.last_failure.reports.join(', ')}, then: submit ${ctx.slug} ${stage.id}. These audit again: ${again.join(', ')}.`);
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
    console.log(`All audits passed for "${stage.id}". It now waits for the user. Present the phase to them with its review page${page.rel ? ` (${page.rel})` : ''}, end your turn, and record their answer with: confirm ${ctx.slug} ${stage.id} --by <name> --words "<their reply>"${questionsNote(ctx)}`);
    if (page.error) console.log(page.error);
  },

  confirm({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    const stage = requireStage(pos[1]);
    requireCurrent(ctx, stage.id, 'be confirmed');
    const st = ctx.state.stages[stage.id];
    if (st.status !== 'ready') refuse(`Stage "${stage.id}" is ${st.status}. The user confirms only after every audit has passed.`);
    if (typeof opt.by !== 'string' || typeof opt.words !== 'string' || !opt.words.trim()) refuse('A confirmation records who gave it and their own words: --by <name> --words "<their reply>".');
    const digest = currentDigest(ctx.rootDir, ctx.solutionDir, stage.id);
    if (digest !== st.digest) refuse(`Files of stage "${stage.id}" changed after the audits. Run begin and submit again so the auditors see what the user will confirm.`);
    requireSystemBase(ctx, stage.id);
    const turn = requireHooks(ctx);
    const waiting = openQuestions(ctx.state);
    if (waiting.length) refuse(`Stage "${stage.id}" cannot be confirmed while a domain question is open: ${waiting.map((q) => q.id).join(', ')}.${questionsNote(ctx)}`);
    // A counter lower than at the audits was lost and started again: time decides then.
    if (st.ready_turn !== null && turn !== null && turn === st.ready_turn) {
      refuse(`The user has not written since the audits of "${stage.id}" passed. Present the stage to them, end your turn, and wait for their reply. Never confirm on their behalf.`);
    }
    const quoted = requireUserWords(ctx, opt.words, st.ready_turn, `confirm "${stage.id}"`, st.ready_at);
    st.confirmed = { by: opt.by, words: opt.words.trim(), at: now(), digest, base: st.base, round: st.round };
    if (stage.id === 'build') {
      st.confirmed.spec_tests = specTestsDigest(ctx.rootDir, ctx.solutionDir);
      ctx.state.releases = (ctx.state.releases || 0) + 1;
    }
    sealFiles(ctx.rootDir, ctx.solutionDir, stage.id);
    if (quoted) st.confirmed.message_turn = quoted.turn;
    let published = null;
    if (partOfStage(stage.id)) {
      if (st.system && st.system.publish) published = publishSystem(ctx, partOfStage(stage.id), opt.by);
      const kept = ctx.state.design_system_kept;
      if (kept && kept.version !== latestVersion(ctx.rootDir)) delete ctx.state.design_system_kept;
      delete st.carried_look;
    }
    st.status = 'confirmed';
    log(ctx.state, 'confirmed', stage.id, `${opt.by}: "${opt.words.trim()}"`);
    if (published) log(ctx.state, 'published', stage.id, `design system version ${published.version} (${published.kind})`);
    saveState(ctx.solutionDir, ctx.state);
    if (published) {
      console.log(`Design system version ${published.version} is published (${published.kind === 'first' ? 'the first version' : published.kind === 'additive' ? 'it only adds to the version before, so no other solution is interrupted' : 'it changes or removes things of the version before'}).`);
      if (published.asked.length) console.log(`These solutions were designed against something it changes, and their user decides to adopt it or keep their version: ${published.asked.join(', ')}.`);
    }
    if (stage.id === 'spec') {
      const spec = loadSpec(ctx.solutionDir);
      fs.writeFileSync(path.join(ctx.solutionDir, 'spec.md'), renderSpec(spec, `Confirmed by ${opt.by} on ${st.confirmed.at.slice(0, 10)}. Locked at ${digest.slice(0, 12)}.`));
    }
    const page = writeReview(ctx, stage.id);
    if (page.error) console.log(page.error);
    const committed = saveWork(ctx, `${ctx.state.name || ctx.slug}: ${stage.id} confirmed by ${opt.by}`, `Committed by the process factory when the ${USER_ROLE} confirmed ${phaseName(stage.id)} (solution "${ctx.slug}", round ${st.round}).`, { withBuild: ctx.state.stages.build.status !== 'pending' });
    const upcoming = STAGES[stageIndex(stage.id) + 1];
    console.log(`Stage "${stage.id}" is confirmed and locked.${turn === null ? ' (Turn guard inactive: hooks are not running here.)' : ''}`);
    if (committed) console.log(committed);
    console.log(upcoming ? `Next: begin ${ctx.slug} ${upcoming.id}` : 'Every stage is confirmed. The product is ready to deploy. Going live, from the go-live checklist in the rollout plan, is the user\'s step.');
  },

  reopen({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    const stage = requireStage(pos[1]);
    if (typeof opt.reason !== 'string' || !opt.reason.trim()) refuse('Reopening needs --reason "why this stage must change".');
    const st = ctx.state.stages[stage.id];
    if (st.status === 'pending') refuse(`Stage "${stage.id}" has not started yet, so there is nothing to reopen.`);
    const open = firstOpenStage(ctx.rootDir, ctx.solutionDir, ctx.state);
    if (open && stageIndex(stage.id) > open.index) refuse(`Stage "${open.id}" is still open and comes before "${stage.id}". "${stage.id}" will run again anyway once "${open.id}" is confirmed.`);
    const rerun = reopenFrom(ctx, stage.id, opt.reason.trim(), typeof opt.by === 'string' ? opt.by : 'orchestrator');
    saveState(ctx.solutionDir, ctx.state);
    checkpoint(ctx, `phase ${stageIndex(stage.id) + 1} ${stage.id} reopened`);
    console.log(`Stage "${stage.id}" is reopened. These stages run again, in order, each with its audits and the user's confirmation: ${rerun.join(' > ')}.`);
  },

  verify({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    const upto = opt.stage ? stageIndex(requireStage(opt.stage).id) : STAGES.length;
    for (let i = 0; i < upto; i++) {
      const v = stageValidity(ctx.rootDir, ctx.solutionDir, ctx.state, i);
      if (!v.valid) {
        const id = STAGE_IDS[i];
        refuse(v.reason === 'drift' ? driftMessage(ctx, id) : v.reason === 'system-changed' ? systemChangedMessage(ctx) : `Stage "${id}" is not confirmed (${v.reason}). ${opt.stage ? `Stage "${opt.stage}" cannot start.` : ''}`);
      }
    }
    const lock = ctx.state.stages.spec.confirmed;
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
    const lock = ctx.state.stages.spec.confirmed;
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
        return { slug, name: c.state.name, stages: stageRows(c), next: nextAction(c), recent: c.state.history.slice(-6), questions: openQuestions(c.state) };
      } catch (e) {
        if (!(e instanceof Damaged)) throw e;
        return { slug, damaged: damagedMessage(ctx.rootDir, slug, e) };
      }
    });
    if (opt.json) { console.log(JSON.stringify(all, null, 2)); return; }
    for (const s of all) {
      if (s.damaged) { console.log(`\n${s.slug}\n  ! ${s.damaged}`); continue; }
      console.log(`\n${s.name} (${s.slug})`);
      for (const r of s.stages) console.log(`  ${r.mark} ${r.phase}. ${`${r.title} (${r.id})`.padEnd(62)} ${r.label}`);
      console.log(`  Next: ${s.next.instruction.split('\n')[0]}`);
      if (s.questions.length) console.log(`  Open domain questions: ${s.questions.map((q) => q.id).join(', ')} (see: questions ${s.slug})`);
      if (pos[0]) { console.log('  Recent:'); for (const h of s.recent) console.log(`    ${h.at.slice(0, 16).replace('T', ' ')} ${h.event} ${h.stage} ${h.detail}`); }
    }
  },

  system({ opt }) {
    const ctx = context(opt, null);
    const latest = latestVersion(ctx.rootDir);
    const index = readSystemIndex(ctx.rootDir);
    const versions = publishedVersions(ctx.rootDir).map((n) => {
      const e = index.versions.find((v) => v.version === n) || {};
      return { version: n, kind: e.kind || '', solution: e.solution || '', summary: e.summary || '', changes: e.changes || [] };
    });
    const pins = solutions(ctx.rootDir).map((slug) => {
      const dir = path.join(ctx.rootDir, slug);
      const state = tryState(dir);
      const kept = state && state.design_system_kept && state.design_system_kept.version === latest;
      const parts = Object.fromEntries(PART_NAMES.map((part) => {
        const lock = readPartLock(dir, part);
        if (!lock) return [part, { version: null, status: 'not set yet' }];
        if (lock.version > latest) return [part, { version: lock.version, status: `a draft, published when its ${part === 'rules' ? 'design direction' : 'visual design system stage'} is confirmed` }];
        const cmp = comparePart(part, partDir(dir, part), versionDir(ctx.rootDir, latest, part));
        return [part, { version: lock.version, status: cmp.kind === 'same' ? 'current' : cmp.kind === 'additive' ? `older; version ${latest} only adds to it` : kept ? 'older, kept by the user' : `older; version ${latest} changes it: the user decides to adopt or keep` }];
      }));
      return { slug, ...parts };
    });
    const result = { folder: `${ROOT_DIRNAME}/${DESIGN_SYSTEM_DIRNAME}/${VERSIONS_DIRNAME}`, latest, versions, pins };
    if (opt.json) { console.log(JSON.stringify(result, null, 2)); return; }
    console.log(latest ? `Design system: latest published version is ${latest}, in ${result.folder}/v${latest}/ (rules/ and look/).` : 'Design system: nothing published yet. The first design direction builds version 1.');
    for (const v of versions) console.log(`  version ${v.version}${v.kind ? ` (${v.kind})` : ''}${v.solution ? `, from ${v.solution}` : ''}${v.summary ? `: ${v.summary}` : ''}`);
    const show = (p) => (p.version === null ? p.status : `version ${p.version} (${p.status})`);
    for (const p of pins) console.log(`  ${p.slug}: rules ${show(p.rules)}; look ${show(p.look)}`);
    console.log(`Each solution works on its own copy: the rules in <slug>/${SYSTEM_PARTS.rules.dir}/ (design direction), the look in <slug>/${SYSTEM_PARTS.look.dir}/ (visual design system). The orchestrator writes the pins and publishes a changed copy when the user confirms its stage.`);
  },

  'keep-pin'({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    if (typeof opt.by !== 'string' || typeof opt.words !== 'string' || !opt.words.trim()) refuse('Keeping the older version is the user\'s decision: --by <name> --words "<their reply>".');
    const locks = PART_NAMES.map((part) => readPartLock(ctx.solutionDir, part)).filter(Boolean);
    if (!locks.length) refuse(`${ctx.slug} has no design direction yet, so there is no version to keep.`);
    const latest = latestVersion(ctx.rootDir);
    const changed = systemChanges(ctx).parts;
    if (PART_NAMES.every((part) => partPinHolds(ctx.rootDir, ctx.solutionDir, ctx.state, part))) refuse(`${ctx.slug} has nothing to decide: no published version changes what it was designed against.`);
    requireHooks(ctx);
    requireUserWrote(ctx, latest, 'keep the older version', opt.words);
    const on = Math.min(...(changed.length ? changed.map((p) => p.lock.version) : locks.map((l) => l.version)));
    ctx.state.design_system_kept = { version: latest, lock_version: on, by: opt.by, words: opt.words.trim(), at: now() };
    log(ctx.state, 'kept-pin', SYSTEM_PARTS[changed.length ? changed[0].part : 'rules'].stage, `${opt.by}: "${opt.words.trim()}" (stays on version ${on}, latest is ${latest})`);
    saveState(ctx.solutionDir, ctx.state);
    checkpoint(ctx, `keeps design system version ${on}`);
    console.log(`${ctx.slug} stays on design system version ${on}, which it keeps in its own copy. If a later version changes it again, the user is asked again.`);
  },

  adopt({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    if (typeof opt.by !== 'string' || typeof opt.words !== 'string' || !opt.words.trim()) refuse('Adopting a design system version is the user\'s decision: --by <name> --words "<their reply>".');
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
      if (b.st.status === 'submitted' || b.st.status === 'ready') refuse(`Stage "${SYSTEM_PARTS[b.part].stage}" of ${ctx.slug} is in audit or waiting for the user. Run begin first, then adopt.`);
    }
    requireHooks(ctx);
    requireUserWrote(ctx, latest, 'adopt it', opt.words);
    const from = Math.min(...behind.map((b) => b.lock.version));
    const words = `${opt.by}: "${opt.words.trim()}"`;
    const reason = `adopt design system version ${latest}: ${behind.flatMap((b) => b.cmp.changes.filter((c) => c.breaking).map((c) => c.what)).join('; ')}`;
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
      const rerun = reopenFrom(ctx, DIRECTION_STAGE, reason, opt.by);
      log(state, 'adopted', DIRECTION_STAGE, `${words} (version ${from} to ${latest})`);
      saveState(solutionDir, state);
      checkpoint(ctx, `adopts design system version ${latest}`);
      console.log(`${ctx.slug} adopts design system version ${latest}. Its patterns, content rules or brand voice changed, so these stages run again, in order: ${rerun.join(' > ')}.`);
      return;
    }
    if (!behind.some((b) => b.st.confirmed)) {
      log(state, 'adopted', SYSTEM_PARTS[behind[0].part].stage, `${words} (version ${from} to ${latest})`);
      saveState(solutionDir, state);
      checkpoint(ctx, `adopts design system version ${latest}`);
      console.log(`${ctx.slug} now works on design system version ${latest}. The stage that holds what changed is not confirmed yet, so the Head of Design carries on against it.`);
      return;
    }
    // The rules only gained something: every confirmed stage stands. A
    // change to the look leaves the design direction, tasks, wireframes and
    // the visual design system stage standing, and reruns the solution from
    // the prototype. An addition reruns nothing.
    const last = STAGES.length - 1;
    if (rules && rules.st.confirmed) reseal(rootDir, solutionDir, state, DIRECTION_STAGE, last);
    const visual = Boolean(look && look.st.confirmed && look.cmp.kind === 'breaking');
    if (look && look.st.confirmed) reseal(rootDir, solutionDir, state, VISUAL_STAGE, visual ? stageIndex(VISUAL_STAGE) : last);
    const proto = state.stages.prototype;
    if (visual && proto.status !== 'pending') proto.reopened = { at: now(), reason, by: opt.by };
    log(state, 'adopted', visual ? VISUAL_STAGE : SYSTEM_PARTS[behind[0].part].stage, `${words} (version ${from} to ${latest}, ${visual ? 'reruns from the prototype' : 'nothing reruns'})`);
    saveState(solutionDir, state);
    checkpoint(ctx, `adopts design system version ${latest}`);
    console.log(visual
      ? `${ctx.slug} adopts design system version ${latest}. Only the look changed: its design direction, tasks, wireframes and visual design system stage stand, and every stage from the prototype on runs again, in order.`
      : `${ctx.slug} adopts design system version ${latest}, which only adds to the version it had. Nothing runs again.`);
  },

  generate({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    const open = firstOpenStage(ctx.rootDir, ctx.solutionDir, ctx.state);
    const st = open ? ctx.state.stages[open.id] : null;
    if (!open || !['prototype', 'build'].includes(open.id) || st.status !== 'in_progress') refuse('"generate" writes the design tokens into the prototype, and the tokens and the message wording into the code. It runs while the prototype stage or the build stage is in progress.');
    const files = generatedFiles(ctx, open.id);
    if (!files.length) refuse('The build plan names no tokens_path or messages_path, so there is nothing to generate.');
    for (const g of files) {
      fs.mkdirSync(path.dirname(g.file), { recursive: true });
      fs.writeFileSync(g.file, g.content);
      console.log(`Wrote ${g.label}`);
    }
  },

  restore({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    const stage = requireStage(pos[1]);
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

  questions({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    const list = ctx.state.questions || [];
    if (opt.json) { console.log(JSON.stringify(list, null, 2)); return; }
    if (!list.length) { console.log('No domain question has been raised.'); return; }
    for (const q of list) {
      const end = q.status === 'answered' ? `answered by ${q.by}: "${q.words}"` : q.status === 'settled' ? `needed no answer from the user: ${q.reason}` : 'OPEN';
      console.log(`${q.id} ${end}\n  from ${q.from} at ${q.stage}, round ${q.round} (${q.report})\n  ${q.text}`);
    }
  },

  answer({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    const q = (ctx.state.questions || []).find((x) => x.id === pos[1]);
    if (!q) refuse(`No domain question "${pos[1]}" in ${ctx.slug}. See: questions ${ctx.slug}`);
    if (q.status !== 'open') refuse(`${q.id} is already closed.`);
    if (typeof opt.settled === 'string' && opt.settled.trim()) {
      // A point that turned out to need nothing from the user. The reason is
      // kept and shown to them when the stage is presented.
      q.status = 'settled';
      q.reason = opt.settled.trim();
      q.closed_at = now();
      log(ctx.state, 'question-settled', q.stage, `${q.id}: ${q.reason}`);
    } else {
      if (typeof opt.by !== 'string' || typeof opt.words !== 'string' || !opt.words.trim()) refuse('An answer records who gave it and their own words: answer <slug> <id> --by <name> --words "<their reply>". For a point that needs nothing from the user: --settled "<why>".');
      requireHooks(ctx);
      requireUserWords(ctx, opt.words, q.turn, `answer ${q.id}`, q.at);
      q.status = 'answered';
      q.by = opt.by;
      q.words = opt.words.trim();
      q.closed_at = now();
      log(ctx.state, 'question-answered', q.stage, `${q.id} ${opt.by}: "${q.words}"`);
    }
    saveState(ctx.solutionDir, ctx.state);
    checkpoint(ctx, `question ${q.id} closed`);
    const left = openQuestions(ctx.state);
    console.log(`${q.id} is closed.${left.length ? ` Still open: ${left.map((x) => x.id).join(', ')}.` : ' No domain question is open.'} Save the user's answer word for word in notes/, and reopen the spec if it changes how the business works.`);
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

  review({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    if (!ctx.state) refuse('Usage: review <slug> [stage]');
    const ids = pos[1] ? [requireStage(pos[1]).id] : STAGE_IDS.filter((id) => ctx.state.stages[id].status !== 'pending');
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
    if (switchedOff('PROCESS_FACTORY_COMMIT')) { console.log('Saving to git is switched off (PROCESS_FACTORY_COMMIT).'); return; }
    if (!openRepo(ctx.rootDir)) { console.log('Not saved: this project is not a git repository.'); return; }
    const open = firstOpenStage(ctx.rootDir, ctx.solutionDir, ctx.state);
    const line = saveWork(ctx, `${ctx.state.name || ctx.slug}: ${typeof opt.note === 'string' && opt.note.trim() ? opt.note.trim() : 'work in progress'}${open ? ' (not confirmed)' : ''}`, `Saved by the process factory so that no work is lost (solution "${ctx.slug}").`, { quiet: true, withBuild: ctx.state.stages.build.status !== 'pending' });
    console.log(line || 'Nothing new to save: git and the remote already hold this work.');
  },

  sync({ opt }) {
    const ctx = context(opt, null);
    const repo = openRepo(ctx.rootDir);
    if (!repo) { console.log('This project is not a git repository, so there is nothing to bring in. The work is in this folder only.'); return; }
    const result = syncWork(ctx.rootDir, repo);
    console.log(result.line);
    if (!result.ok) { process.exitCode = 1; return; }
    const own = currentBranch(repo);
    const branch = productBranch(ctx.rootDir, repo);
    if (own && branch && own !== branch) console.log(`This copy has branch "${own}" checked out. The factory saves to "${branch}" all the same, so the next session finds the work there.`);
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

  stages() {
    STAGES.forEach((s, i) => console.log(`${i + 1}. ${s.title} (stage "${s.id}"; model steps: ${s.steps}).\n   Maker: ${who(s.maker)}.\n   Auditors: ${whoAll(s.auditors)}.${s.id === 'build' ? `\n   In sprints, one per slice: each is checked by ${whoAll(SPRINT_CHECKERS)}; all auditors check the whole product after the last sprint.` : ''}`));
    console.log(`The user is the ${USER_ROLE}: they confirm every phase, last.`);
  },
};

function stageRows(ctx) {
  return STAGES.map((stage, i) => {
    const st = ctx.state.stages[stage.id];
    const v = stageValidity(ctx.rootDir, ctx.solutionDir, ctx.state, i);
    let mark = ' ';
    let label = st.status.replace('_', ' ');
    if (v.valid) { mark = 'x'; label = `confirmed by ${st.confirmed.by} on ${st.confirmed.at.slice(0, 10)}`; }
    else if (st.status === 'confirmed') { mark = '!'; label = v.reason === 'drift' ? 'changed after confirmation' : v.reason === 'system-changed' ? 'a newer design system changes what this was designed against: adopt it or keep this version' : 'must run again: upstream changed'; }
    else if (st.status === 'stale') { mark = '~'; label = 'must run again: upstream changed'; }
    else if (st.status === 'ready') { mark = '?'; label = 'audits passed, waiting for the user'; }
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
  const open = firstOpenStage(ctx.rootDir, ctx.solutionDir, ctx.state);
  if (!open) return { stage: null, action: 'done', instruction: 'Every stage is confirmed and unchanged, and the product is ready to deploy. Tell the user where the deployment guide and the go-live checklist are, and which steps are theirs. Changes start with reopen on the earliest stage they touch.' };
  const stage = STAGES[open.index];
  const st = ctx.state.stages[stage.id];
  const base = { stage: stage.id, phase: open.index + 1, title: stage.title, framework_steps: stage.steps, maker: stage.maker, maker_title: roleTitle(stage.maker), auditors: stage.auditors, round: st.round };
  const result = nextStep(ctx, open, stage, st, base);
  // Open questions travel with every instruction until the user has answered.
  if (result.action !== 'questions') result.instruction += questionsNote(ctx);
  return result;
}

function releaseNote(ctx) {
  return ` This build replaces a release the user confirmed before, kept in ${ROOT_DIRNAME}/${ctx.slug}/${LOCKS_DIRNAME}/build/files/. People may be working with that release: data it created must survive. Tell the Software Engineer and the QA Engineer: the new release is reached from the old one by migrations, and the QA Engineer proves the upgrade on a database the old release made.`;
}

function nextStep(ctx, open, stage, st, base) {
  if (open.reason === 'drift') return { ...base, action: 'drift', instruction: driftMessage(ctx, stage.id) };
  if (open.reason === 'system-changed') return { ...base, action: 'design-system-changed', instruction: `${systemChangedMessage(ctx)}\nTell the user in plain words what changed and what each choice costs, ask which they want, and end your turn.` };
  const build = stage.id === 'build';
  const release = build && ctx.state.releases ? releaseNote(ctx) : '';
  if (open.reason === 'upstream-changed' || st.status === 'pending' || st.status === 'stale' || st.status === 'confirmed') {
    const rerun = st.status !== 'pending';
    return { ...base, action: 'begin', rerun, instruction: `Run: begin ${ctx.slug} ${stage.id}\n${build ? 'Then run next again: the build runs in sprints, one slice at a time.' : `Then dispatch the maker: ${who(stage.maker)}.`}${rerun ? ' This is a rerun after an upstream change: the maker rechecks its earlier work against what changed upstream and updates it.' : ''}${earlierScreensNote(ctx, stage.id)}${release}` };
  }
  if (st.status === 'in_progress') {
    const board = build ? sprintBoard(ctx) : null;
    if (board && board.current) return sprintStep(ctx, board, base, release);
    const failure = st.last_failure && st.last_failure.round === st.round - 1 ? ` Give it the audit reports of the failed round and have it answer every finding: ${(st.last_failure.reports || [st.last_failure.report]).join(', ')}.` : '';
    const reopened = st.reopened && !st.audits.length && st.round > 1 ? ` Reason it was reopened: ${st.reopened.reason}` : '';
    if (build && !failure && !reopened) return { ...base, action: 'work', instruction: `Every sprint has passed (${board.passed} of ${board.total}). Run: submit ${ctx.slug} build\nEvery auditor of the phase then checks the whole product once. If submit refuses (the deployment guide, a generated file), dispatch the ${who('builder')} for exactly that, then submit again.${release}` };
    return { ...base, action: 'work', instruction: `Dispatch the maker, ${who(stage.maker)}, for stage "${stage.id}".${failure}${reopened}${earlierScreensNote(ctx, stage.id)}${release}\nWhen it reports done, run: submit ${ctx.slug} ${stage.id}` };
  }
  if (st.status === 'submitted') {
    const waiting = stage.auditors.filter((name) => !st.audits.some((a) => a.agent === name && a.digest === st.digest));
    const carried = st.audits.filter((a) => a.digest === st.digest && a.carried_from).map((a) => a.agent);
    return { ...base, action: 'audit', waiting, carried, instruction: `Dispatch a fresh auditor for each of: ${whoAll(waiting)}.${build ? ' Each checks the whole product, not one slice.' : ''}${carried.length ? ` (${carried.join(', ')} passed the round before and ${carried.length > 1 ? 'are' : 'is'} not dispatched again.)` : ''} Record every verdict, whatever the others said, with: audit ${ctx.slug} ${stage.id} --agent <name> --report reports/<file> (the verdict and the counts are read from the report; the first verdict an auditor gives in a round stands)` };
  }
  const waitingOn = openQuestions(ctx.state);
  if (waitingOn.length) return { ...base, action: 'questions', questions: waitingOn, instruction: `The audits of "${stage.id}" passed, but it cannot be confirmed yet: ${waitingOn.length} domain question(s) wait for the user.${questionsNote(ctx)}` };
  const minors = st.audits.reduce((n, a) => n + (Number(a.minor) || 0), 0);
  const settled = (ctx.state.questions || []).filter((q) => q.status === 'settled' && q.stage === stage.id && q.round === st.round);
  const travel = `${minors ? ` Tell them that ${minors} minor finding(s) travel with this phase (${[...new Set(st.audits.filter((a) => a.minor).map((a) => a.report))].join(', ')}).` : ''}${settled.length ? ` Tell them which questions were closed without asking them, and why: ${settled.map((q) => `${q.id} (${q.reason})`).join('; ')}.` : ''}`;
  const page = reviewPath(ctx, stage.id);
  const show = page ? ` Give them its review page, ${page}: one file they can open, explore and comment on. If it is missing or stale, run: review ${ctx.slug} ${stage.id}.` : ` Write its review page first: review ${ctx.slug} ${stage.id}.`;
  return { ...base, action: 'confirm', audits: st.audits, minor_findings: minors, review_page: page, instruction: `Audits passed. Present ${phaseName(stage.id)} (stage "${stage.id}") to the user in plain words and end your turn.${show}${travel} After they reply with a clear yes, run: confirm ${ctx.slug} ${stage.id} --by <name> --words "<their reply, word for word>". Words they did not write are refused. If they comment or ask for a change instead, save their words in notes/, run begin again and have the maker rework from their words.` };
}

// The one step of the sprint that is due: build the slice, or check it.
function sprintStep(ctx, board, base, release) {
  const row = board.current;
  const sprint = { id: row.id, n: row.n, total: board.total, name: row.name, covers: row.covers, status: row.status, round: row.status === 'checking' ? row.round : row.round + 1 };
  if (row.status === 'checking') {
    const waiting = SPRINT_CHECKERS.filter((a) => !row.checks.some((c) => c.agent === a));
    return { ...base, action: 'sprint-check', sprint, waiting, instruction: `${sprintLabel(board, row)} is built and waits for its check. Dispatch a fresh checker for each of: ${whoAll(waiting)}. Tell each the slice (${row.id}) and its round (${row.round}): they check this slice, and that the slices before it still work. Record each with: sprint ${ctx.slug} check --agent <name> --report ${sprintDir(row.id)}/<name>-r${row.round}.md${release}` };
  }
  const failure = row.last_failure && row.last_failure.round === row.round ? ` This slice failed its check: give it the reports and have it answer every finding before anything else: ${row.last_failure.reports.join(', ')}.` : '';
  return { ...base, action: 'sprint-build', sprint, instruction: `${sprintLabel(board, row)}, round ${sprint.round}. Dispatch the ${who('builder')} for this slice only: everything in its covers list (${row.covers.join(', ') || 'see the build plan'}) and nothing else.${row.done_when ? ` Done when: ${row.done_when.replace(/[.\s]+$/, '')}.` : ''}${failure} It saves its sprint report as ${sprintDir(row.id)}/builder-r${sprint.round}.md.${release}\nWhen it reports done, run: sprint ${ctx.slug} submit` };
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
const ALWAYS_REAUDIT = new Set(['domain-guardian', 'tester']);

function damagedMessage(rootDir, slug, e) {
  const file = String(e.message).split(' cannot be read')[0].split(' is not a factory')[0];
  const bak = `${file}.bak`;
  return `The state file of ${slug || 'this solution'} is damaged: ${e.message}. ${exists(bak) ? `A copy from just before the last change is beside it: copy ${bak} over ${file} with a shell command, then run status.` : 'No earlier copy is beside it. Put it back from version control.'} Tell the user. Its files stay closed until then, and the other solutions are not affected.`;
}

function printNext(r) {
  if (r.stage) console.log(`Phase ${r.phase} of ${STAGES.length}: ${r.title} (stage "${r.stage}"; model steps ${r.framework_steps})`);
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

Brand facts are the user's, like business facts. Write them in their words. The Head of Design builds the design system from them and never invents one.

- Name as shown to users: open
- Logo (file path): open
- Colours: open
- Typefaces: open
- Tone of voice: open
`;

const PROFILE_TEMPLATE = `# Factory profile

Standing technology defaults. Every solution in this workspace starts from them, and every agent reads this file.
Write what is fixed. Leave a line as "open" to let the factory recommend from the research.

- Platform (web, desktop, mobile): open
- Stack (language, framework, database): open
- Hosting and deployment: open
- Interface language(s): open
- Code conventions: open
- Constraints that always apply (client hosting, offline use, devices on the floor): none stated

${BRAND_SECTION}
## Reusable catalog

Patterns proven in one solution and reusable in the next go here, sorted as core, config or extension.
`;

const DESIGN_SYSTEM_TEMPLATE = {
  rules: {
    'system.json': JSON.stringify({
      version: 0,
      note: 'Empty until the first design direction builds version 1. The name and the tone come only from the user: see the Brand section of profile.md.',
      brand: {},
      interface_languages: [],
      changelog: [],
    }, null, 2) + '\n',
    'patterns.md': '# Interaction patterns\n\nEmpty until the first design direction.\n',
    'content-guide.md': '# Content guide\n\nEmpty until the first design direction. Voice and tone, message formulas, capitalisation, numbers and dates, per interface language.\n',
  },
  look: {
    'look.json': JSON.stringify({
      version: 0,
      note: 'Empty until the first visual design system stage builds the look. The logo, the colours and the typefaces come only from the user: see the Brand section of profile.md.',
      brand: {},
      changelog: [],
    }, null, 2) + '\n',
    'tokens.json': JSON.stringify({ color: {}, type: {}, space: {}, radius: {}, elevation: {}, modes: { light: {}, dark: {} } }, null, 2) + '\n',
    'components.md': '# Components\n\nEmpty until the first visual design system stage. Each component: purpose, states, when to use it, accessibility notes, touch size per device.\n',
    'preview/index.html': '<!doctype html>\n<meta charset="utf-8">\n<title>Design system</title>\n<p>Empty until the first visual design system stage renders every token and component here.</p>\n',
  },
};

const HELP = `process-factory orchestrator

  init <slug> --name "Name"          create a solution workspace
  next <slug> [--json]               the one action allowed now
  begin <slug> <stage>               start or rework the current stage
  sprint <slug> [--json]             the sprints of the build: one per slice of the build plan
  sprint <slug> submit               the current slice is built: hand it to its two checkers
  sprint <slug> check --agent A --report reports/build/sprints/<slice>/F
                                     record one checker's verdict on the current slice
  submit <slug> <stage>              hand the stage to its auditors (the build: after its last sprint)
  audit <slug> <stage> --agent A --report reports/F
        (verdict, target and counts are read from the report)
  confirm <slug> <stage> --by NAME --words "their reply, quoted word for word"
  reopen <slug> <stage> --reason "..."   change a confirmed stage; later stages run again
  verify <slug> [--stage S]          are the stages before S confirmed and unchanged?
  check <slug> [--json]              spec gap checker
  render <slug>                      write spec.md from spec.json
  trace <slug> [--json]              where each spec id shows up in design, code and tests
  status [slug] [--json]             where each solution stands
  system [--json]                    the design system: published versions, and which version each solution is on
  adopt <slug> --by NAME --words "their reply"
                                     the user takes the latest design system version for a solution
  keep-pin <slug> --by NAME --words "their reply"
                                     the user keeps the older version for a solution
  generate <slug>                    write the tokens (prototype, code) and the message wording (code)
  restore <slug> <stage>             put a confirmed stage's files back as the user confirmed them
  questions <slug> [--json]          the domain questions raised in reports, open and closed
  answer <slug> <id> --by NAME --words "their reply"   (or --settled "why it needs nothing from the user")
  review <slug> [stage]              write the review page of a phase (or of every phase that has started)
  save <slug> [--note "what"]        commit and push the solution now
  sync                               bring this copy up to the product's branch (first thing in a new session)
  branch [name]                      the branch every session saves to; with a name, set it
  stages                             the nine phases, who builds and who audits each

Stages in order: ${STAGE_IDS.join(' > ')}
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
    if (lockRoot && exists(path.join(lockRoot, ROOT_MARKER))) {
      const release = acquireLock(lockRoot);
      if (!release) refuse(`Another orchestrator command has been running in this workspace for a while (${ROOT_DIRNAME}/.lock). Run this command again in a moment.`);
      process.on('exit', release);
    }
    commands[cmd](args);
    runPendingSave();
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
