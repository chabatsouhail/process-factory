// The product as a whole: extensions, import, editions and export.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { idsIn } from '../change.mjs';
import {
  allFiles, BASE, BASE_NAME, copyWithout, EDITIONS_DIRNAME, EXPORT_MARKERS, extensionFolders, fileDigests, listEditions, readEdition, RUN_MARKER,
  RUN_MARKERS, secretLines, setProblems, settingsFor,
} from '../editions.mjs';
import { openRepo, productBranch, switchedOff } from '../git.mjs';
import { adoptWaiting } from '../guard-rules.mjs';
import { asFoundProblems, driftLines, filesHolding, productDrift, runCommand, runTimeout, secretValues, surveyProblems } from '../import.mjs';
import {
  chainOf, currentDigest, designSystemDir, emptyStage, exists, IMPORT_DIRNAME, IMPORT_STEPS, importing, inIgnored, isInside, isRuntimeFile, latestVersion,
  listFiles, loadBuildPlan, markerOf, MIN_CLAUDE_CODE, NET_STEP, netPath, readJson, readSurvey, REVIEW_DIRNAME, ROOT_DIRNAME, ROOT_MARKER, RULES,
  saveState, SET_ASIDE, sha256, specTestsDigest, STAGE_IDS, stageArtifacts, stageIndex, STAGES, SYSTEM_INDEX, VERSIONS_DIRNAME, WORDS_DIRNAME, writeJson,
} from '../lib.mjs';
import * as PT from '../points.mjs';
import { emptySpec, extensionOwners, withRequired } from '../spec.mjs';
import { COPY_HOLDS, PROFILE_TEMPLATE, Refusal } from './base.mjs';
import { now, refuse, workspaceRoot } from './core.mjs';
import { editionRows } from './pages.mjs';
import { loadSpec, log, otherVersion, projectFolder } from './record.mjs';
import { loadMessages, loadTexts, short, traceReport } from './rerun.mjs';
import { SECRET_HELP, sealFiles } from './saving.mjs';
import { messagesContent, settingsContent } from './system.mjs';
import { validateBuildPlan } from './versions.mjs';
import { noteQuotes } from './words.mjs';

// ---------- extensions stand apart ----------
// Everything of an extension lives in its own code folder and its own tests
// folder. The shared code never names an extension, an id that belongs to one, or
// an extension's folder: it offers places to plug in and finds whatever extensions
// are present. So a copy without an extension's folders is a whole product, and
// an extension cannot change shared code without it being seen here.
export const keepsDataTitle = (x) => `${x} keeps its data when it is switched off and on again`;
export function extensionsProblems(ctx, { complete = false } = {}) {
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
// A new solution in a workspace, made if it is not there yet. With the
// pipeline "import", the solution starts on the five steps of an import.
// Atelier's guard tells who writes a report from what Claude Code says about
// each call, which older versions do not say. Where the version can be read
// and is older, no product is started: every report would be refused later.
// ATELIER_CLAUDE_VERSION states it where the program cannot be asked.
export function claudeCodeProblem() {
  let said = process.env.ATELIER_CLAUDE_VERSION || '';
  if (!said) { try { const r = spawnSync('claude', ['--version'], { encoding: 'utf8', timeout: 8000 }); if (!r.error && r.status === 0) said = r.stdout; } catch { /* cannot be asked here */ } }
  const m = /(\d+)\.(\d+)\.(\d+)/.exec(String(said));
  if (!m) return null;
  const have = m.slice(1, 4).map(Number);
  const need = MIN_CLAUDE_CODE.split('.').map(Number);
  for (let i = 0; i < 3; i++) { if (have[i] > need[i]) return null; if (have[i] < need[i]) return `Atelier needs Claude Code ${MIN_CLAUDE_CODE} or newer, and this is ${have.join('.')}. From that version on, Claude Code tells Atelier's guard which agent makes each call, and Atelier takes a report only from the agent it names. Tell the user to update Claude Code; nothing is created until then.`; }
  return null;
}
export function createSolution(opt, slug, pipeline) {
  const old = claudeCodeProblem();
  if (old) refuse(old);
  const existing = workspaceRoot(opt);
  const rootDir = existing || path.join(projectFolder(process.cwd()), ROOT_DIRNAME);
  const newWorkspace = !markerOf(rootDir);
  const setAside = [];
  if (exists(path.join(rootDir, slug, 'state.json'))) {
    // Records of another version of Atelier under this name are not carried on
    // and not read. An import sets them aside, whole, and starts from the code.
    if (pipeline !== 'import' || !otherVersion(path.join(rootDir, slug))) refuse(`Solution "${slug}" already exists. Use "next ${slug}" to continue it.`);
    let to = `${slug}${SET_ASIDE}`;
    for (let n = 2; exists(path.join(rootDir, to)); n++) to = `${slug}${SET_ASIDE}-${n}`;
    fs.renameSync(path.join(rootDir, slug), path.join(rootDir, to));
    setAside.push(`${path.basename(rootDir)}/${slug}/ held the records of a product made with another version of Atelier. They are set aside, whole and unread, in ${path.basename(rootDir)}/${to}/: this version does not carry them on, and the import records the product from its code as it is today. Tell the user, and that they may delete that folder.`);
  }
  fs.mkdirSync(rootDir, { recursive: true });
  if (newWorkspace) fs.writeFileSync(path.join(rootDir, ROOT_MARKER), 'atelier workspace. Do not delete.\n');
  // What the user wrote before this project had a workshop is theirs: it
  // becomes the first messages on record, so nobody asks them to paste it again.
  if (newWorkspace) {
    const n = adoptWaiting(rootDir, [process.cwd(), path.dirname(rootDir), process.env.CLAUDE_PROJECT_DIR]);
    if (n) setAside.push(`What the user wrote before this project had a workshop is on record: message${n > 1 ? `s 1 to ${n}` : ' 1'} (see: messages). Quote from ${n > 1 ? 'them' : 'it'} with: quote ${slug} --message <number> --to notes/<file>.md`);
  }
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
  const state = { workshop_state: 1, rules: RULES, slug, name, created_at: now(), stages: Object.fromEntries(ids.map((id) => [id, emptyStage()])), history: [], accepted_words: [], accepted_notes: [], questions: [] };
  if (pipeline) state.pipeline = pipeline;
  if (pipeline === 'import') state.made_workspace = newWorkspace;
  log(state, pipeline === 'import' ? 'import-started' : 'created', ids[0], name);
  saveState(solutionDir, state);
  const repo = openRepo(rootDir);
  const branch = repo ? productBranch(rootDir, repo) : null;
  const lines = [...setAside];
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

export const baselineFile = (solutionDir) => path.join(solutionDir, IMPORT_DIRNAME, 'baseline.json');
export function readBaseline(ctx) {
  try { return readJson(baselineFile(ctx.solutionDir)); } catch { refuse(`${IMPORT_DIRNAME}/baseline.json of ${ctx.slug} is missing or damaged: the list of the product's files as they were before the import. Without it nothing can be shown untouched. Take the import away and start it again: import ${ctx.slug} undo --by <name> --words "<their reply>"`); }
  return null;
}
// Refuses when a file of the product differs from before the import, or
// when a file the import wrote holds the value of a secret.
export function requireUntouched(ctx, stageId) {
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
export const runsOff = () => switchedOff('ATELIER_RUN');
// The product's own commands, run by the orchestrator: setup, then the given one.
// `ready` is called between the two, when the copy is set up and nothing has run.
export function runProduct(cwd, setup, command, keep = false, ready = null) {
  const limit = runTimeout();
  const first = setup ? runCommand(setup, cwd, limit) : null;
  if (first && !first.ok) return { ok: false, setup: first, run: null };
  if (ready) ready();
  const run = runCommand(command, cwd, limit, { keep });
  return { ok: run.ok, setup: first, run };
}
export const runLine = (r) => { const x = r.run || r.setup; return `"${x.command}" ${x.timed_out ? `did not finish in ${runTimeout()} seconds` : `ended with exit code ${x.exit}`}${x.tail ? `:\n${x.tail.split('\n').slice(-8).join('\n')}` : ''}`; };
// What the orchestrator itself checks when a step of an import is handed in.
export function importGates(ctx, stage, notes) {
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
    const off = [...asFoundProblems(spec, projectDir, rootDir, solutionDir), ...PT.pointsProblems(spec, noteQuotes(solutionDir), { unmarked: false })];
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
export function completeImport(ctx, by, words, takeover = null) {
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
// ---------- trying an edition, and exporting it ----------
// The user picks the edition to try: "Base" (the core alone) or one of
// theirs. The choice is kept in the solution (run.json) until they change
// it, so a new session finds it. For a trial they may also turn an extension
// on or off; that changes no edition. An export gives the source code of an
// edition exactly as it is recorded, never a trial change, into a repository or
// into a clean repository of its own.

export const EXPORT_LIST_MAX = 400;
export const RUN_FILE = 'run.json';
export const RUN_DIRNAME = 'run';
export const EXPORTS_FILE = 'exports.json';
export const BASE_LINE = `${BASE_NAME}: the core alone, with the standard settings`;
// A setup, checked against the spec and the editions. With `exact`, the
// named edition exactly as it is recorded; otherwise what was chosen for trying.
export function readSetup(ctx, exact = null) {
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
export const saveRunFile = (ctx, value) => writeJson(path.join(ctx.solutionDir, RUN_FILE), value);
// A copy of a setup for trying, in a folder the user named or in the
// solution's own run folder, which git ignores. Only an empty folder, or one
// an earlier run made, is written to, and never over files edited there.
export function makeRunCopy(ctx, setup, named, replace = false, unconfirmed = null) {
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
export function syncRunFolder(ctx, unconfirmed = null) {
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
export function setupLines(ctx, setup) {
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
export function copySetup(ctx, setup, dest, marker) {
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
export function requireBuilt(ctx, verb) {
  if (importing(ctx.state)) refuse(`${ctx.slug} is being imported. It can ${verb} once the import is finished.`);
  const plan = loadBuildPlan(ctx.solutionDir);
  if (!plan || !Array.isArray(plan.code_paths) || !plan.code_paths.some((p) => listFiles(path.resolve(path.dirname(ctx.rootDir), String(p))).length)) refuse(`There is no code of ${ctx.slug} yet, so nothing can ${verb}. The build is phase 8.`);
}
// The last export of each edition: edition id -> its record.
export function lastExports(ctx) {
  let all = [];
  try { all = readJson(path.join(ctx.solutionDir, EXPORTS_FILE)); } catch { /* none yet */ }
  const out = new Map();
  for (const r of Array.isArray(all) ? all : []) if (r && typeof r.edition === 'string') out.set(r.edition, r);
  return out;
}
