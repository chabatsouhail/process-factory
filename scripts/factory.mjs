#!/usr/bin/env node
// process-factory orchestrator. It owns the stage order, the audit gates, the
// user confirmations and the locks. Agents do the work; this script decides
// what may happen next. No dependencies beyond Node itself.
import fs from 'node:fs';
import path from 'node:path';
import {
  ROOT_DIRNAME, ROOT_MARKER, STAGES, STAGE_IDS, stageIndex, sha256, readJson, writeJson, exists,
  findRoot, listFiles, stageArtifacts, currentDigest, loadBuildPlan, loadState, saveState, emptyStage,
  chainOf, stageValidity, firstOpenStage, readTurn, isInside, SKIP_DIRS,
  DESIGN_SYSTEM_DIRNAME, DIRECTION_STAGE, SYSTEM_LOCK, designSystemDir, designSystemDigest, readDesignSystem,
  readSystemLock, systemPinHolds,
} from './lib.mjs';
import { checkSpec, renderSpec, emptySpec, specIds } from './spec.mjs';

const MAX_ROUNDS_BEFORE_ESCALATION = 3;
const MIN_DEPLOY_GUIDE_CHARS = 300;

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

function context(opt, slug, { mustExist = true } = {}) {
  const rootDir = opt.root ? path.resolve(opt.root) : findRoot(process.cwd());
  if (!rootDir || !exists(path.join(rootDir, ROOT_MARKER))) {
    if (mustExist) refuse(`No factory workspace found from ${process.cwd()}. Run "init <slug> --name <name>" in the project folder first.`);
    return { rootDir: rootDir || path.join(process.cwd(), ROOT_DIRNAME) };
  }
  if (!slug) return { rootDir };
  if (!/^[a-z0-9][a-z0-9-]*$/.test(slug)) refuse(`"${slug}" is not a valid solution name. Use lowercase letters, digits and hyphens.`);
  const solutionDir = path.join(rootDir, slug);
  const state = loadState(solutionDir);
  if (!state && mustExist) refuse(`No solution "${slug}" in ${rootDir}. Known: ${solutions(rootDir).join(', ') || 'none'}.`);
  return { rootDir, solutionDir, state, slug };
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
  if (open.id !== stageId) {
    const where = stageIndex(stageId) < open.index
      ? `Stage "${stageId}" is confirmed and locked. To change it, run: reopen ${ctx.slug} ${stageId} --reason "..."`
      : `Stage order is enforced. "${open.id}" must be confirmed by the user before "${stageId}" can ${verb}.`;
    refuse(where);
  }
  if (open.reason === 'drift') refuse(driftMessage(ctx, stageId));
  if (open.reason === 'system-changed') refuse(systemChangedMessage(ctx));
  return open;
}

function systemChangedMessage(ctx) {
  const lock = readSystemLock(ctx.solutionDir) || {};
  const sys = readDesignSystem(ctx.rootDir) || {};
  return `The shared design system changed since ${ctx.slug} was designed against it (pinned version ${lock.version ?? '?'}, now version ${sys.version ?? '?'}). The user decides: adopt it with "reopen ${ctx.slug} ${DIRECTION_STAGE} --reason \"adopt design system version ${sys.version ?? '?'}\"" (every later stage then runs again), or keep the older pin with "keep-pin ${ctx.slug} --by <name> --words \"<their reply>\"".`;
}

function driftMessage(ctx, stageId) {
  return `Files of stage "${stageId}" changed after the user confirmed it. Either restore them, or run: reopen ${ctx.slug} ${stageId} --reason "..." (later stages will then run again).`;
}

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
    st.ready_turn = null;
  }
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
  const scan = (base, rels) => {
    const found = new Set();
    for (const rel of rels) for (const file of listFiles(path.resolve(base, rel))) {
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
    code: scan(projectDir, (plan.code_paths || []).filter((p) => typeof p === 'string')),
    tests: scan(projectDir, (plan.test_paths || []).filter((p) => typeof p === 'string')),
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
  return { gaps, unknown_ids: unknown, waived: Object.fromEntries(waived), task_ids: taskIds };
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

// The solution's message catalog, design/direction/messages.json.
function loadMessages(solutionDir) {
  const file = path.join(solutionDir, 'design', 'direction', 'messages.json');
  if (!exists(file)) return { ok: false, problems: ['design/direction/messages.json is missing.'], messages: [] };
  let data;
  try { data = readJson(file); } catch (e) { return { ok: false, problems: [`design/direction/messages.json is not valid JSON: ${e.message}`], messages: [] }; }
  const problems = [];
  const list = data && Array.isArray(data.messages) ? data.messages : null;
  if (!list) return { ok: false, problems: ['design/direction/messages.json must hold a "messages" list.'], messages: [] };
  const messages = [];
  const seen = new Set();
  for (const m of list) {
    if (!m || typeof m !== 'object') { problems.push('Every message is an object with an id, a covers list and a text.'); continue; }
    const id = String(m.id || '');
    if (!/^MSG-\d{2,}$/.test(id)) problems.push(`Message id "${m.id}" should look like MSG-01.`);
    if (seen.has(id)) problems.push(`Message id ${id} is used twice.`);
    seen.add(id);
    const covers = Array.isArray(m.covers) ? m.covers.filter((x) => typeof x === 'string') : [];
    if (!Array.isArray(m.covers)) problems.push(`Message ${id} has no "covers" list of the spec ids it speaks for.`);
    const texts = typeof m.text === 'string' ? [m.text] : m.text && typeof m.text === 'object' ? Object.values(m.text) : [];
    if (!texts.length || texts.some((t) => typeof t !== 'string' || !t.trim())) problems.push(`Message ${id} has no text, or an empty text in one of its languages.`);
    messages.push({ id, covers });
  }
  return { ok: !problems.length, problems, messages };
}

const BRAND_FACTS = ['name', 'logo', 'colours', 'typefaces', 'tone'];
const SYSTEM_FILES = ['system.json', 'tokens.json', 'components.md', 'patterns.md', 'content-guide.md', 'preview/index.html'];

// The gates of the design direction: a real shared design system whose brand
// facts come from the user, a pin on exactly that system, and a message for
// every rule that can refuse and every exception.
function validateDirection(ctx) {
  const { rootDir, solutionDir } = ctx;
  const problems = [];
  const sysDir = designSystemDir(rootDir);
  for (const f of SYSTEM_FILES) if (!exists(path.join(sysDir, f))) problems.push(`${DESIGN_SYSTEM_DIRNAME}/${f} is missing.`);
  for (const f of ['system.json', 'tokens.json']) {
    if (exists(path.join(sysDir, f))) { try { readJson(path.join(sysDir, f)); } catch (e) { problems.push(`${DESIGN_SYSTEM_DIRNAME}/${f} is not valid JSON: ${e.message}`); } }
  }
  const sys = readDesignSystem(rootDir);
  if (sys) {
    if (!Number.isInteger(sys.version) || sys.version < 1) problems.push(`${DESIGN_SYSTEM_DIRNAME}/system.json needs a whole "version" of 1 or more. The first design direction in a workspace builds version 1.`);
    const brand = sys.brand && typeof sys.brand === 'object' ? sys.brand : {};
    for (const key of BRAND_FACTS) {
      const fact = brand[key];
      if (!fact || typeof fact !== 'object' || !String(fact.value ?? '').trim()) { problems.push(`Brand fact "${key}" has no value in system.json. Brand facts come from the user; if they have none, propose one as an assumption and get their yes.`); continue; }
      const source = String(fact.source || '').trim();
      if (source === 'assumption') {
        if (!String(fact.confirmed_words || '').trim()) problems.push(`ASK USER brand ${key}: "${fact.value}" is an assumption the user has not confirmed in their own words.`);
      } else if (!source || !isInside(rootDir, path.resolve(rootDir, source)) || !exists(path.resolve(rootDir, source))) {
        problems.push(`Brand fact "${key}" names no source the user wrote ("${source}"). Use "profile.md", a notes file such as "<slug>/notes/01-....md", or "assumption" with confirmed_words.`);
      }
    }
  }
  const lock = readSystemLock(solutionDir);
  const digest = designSystemDigest(rootDir);
  if (!lock) problems.push(`${SYSTEM_LOCK} is missing or not valid JSON.`);
  else {
    if (sys && lock.version !== sys.version) problems.push(`${SYSTEM_LOCK} pins version ${lock.version}, but the design system is version ${sys.version}.`);
    if (lock.digest !== digest) problems.push(`${SYSTEM_LOCK} does not match the design system as it stands. Run "system" for the current version and digest, and pin those.`);
  }
  // A changed system carries a new version number, so that every solution
  // pinned to the old one can tell what it is being asked to adopt.
  if (sys && Number.isInteger(sys.version)) {
    for (const other of solutions(rootDir)) {
      const dir = path.join(rootDir, other);
      if (dir === solutionDir) continue;
      const theirs = readSystemLock(dir);
      const st = loadState(dir);
      if (theirs && st && st.stages[DIRECTION_STAGE] && st.stages[DIRECTION_STAGE].confirmed && theirs.version === sys.version && theirs.digest !== digest) {
        problems.push(`The design system changed but is still version ${sys.version}, which "${other}" confirmed with different contents. Raise the version in system.json and add a line to its changelog.`);
        break;
      }
    }
  }
  const tokens = path.join(solutionDir, 'design', 'direction', 'tokens.json');
  if (exists(tokens)) { try { readJson(tokens); } catch (e) { problems.push(`design/direction/tokens.json is not valid JSON: ${e.message}`); } }
  const catalog = loadMessages(solutionDir);
  problems.push(...catalog.problems);
  const spec = loadSpec(solutionDir);
  const known = new Set(Object.values(specIds(spec)).flat());
  for (const m of catalog.messages) for (const id of m.covers) if (!known.has(id)) problems.push(`Message ${m.id} covers unknown id "${id}".`);
  const group = traceReport(ctx).gaps[DIRECTION_STAGE];
  if (countGaps(group)) problems.push(`Every system rule that can refuse an action, and every exception, needs its message in messages.json:\n${formatGaps(group)}`);
  if (problems.length) refuse(`The design direction is not ready:\n- ${problems.join('\n- ')}`);
}

// While a design direction is in audit or waits for the user, the shared
// system it pinned must stay exactly as submitted.
function requireSystemUnchanged(ctx, stageId) {
  if (stageId !== DIRECTION_STAGE) return;
  const lock = readSystemLock(ctx.solutionDir);
  if (!lock || lock.digest !== designSystemDigest(ctx.rootDir)) refuse(`The shared design system changed after the design direction of ${ctx.slug} was submitted. Run begin, pin the system as it now stands, and submit again so every auditor sees it.`);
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

// The shared design system folder, created from the template when missing:
// by init in a new workspace, by begin of a design direction in a workspace
// made before the design system existed.
function ensureDesignSystem(rootDir) {
  const sysDir = designSystemDir(rootDir);
  if (!exists(sysDir)) {
    for (const [rel, content] of Object.entries(DESIGN_SYSTEM_TEMPLATE)) {
      fs.mkdirSync(path.dirname(path.join(sysDir, rel)), { recursive: true });
      fs.writeFileSync(path.join(sysDir, rel), content);
    }
  }
  return sysDir;
}

// ---------- commands ----------

const commands = {
  init({ pos, opt }) {
    const slug = pos[0];
    if (!slug || !/^[a-z0-9][a-z0-9-]*$/.test(slug)) refuse('Usage: init <slug> --name "Solution name". The slug uses lowercase letters, digits and hyphens.');
    const found = opt.root ? path.resolve(opt.root) : findRoot(process.cwd());
    const rootDir = found || path.join(process.cwd(), ROOT_DIRNAME);
    fs.mkdirSync(rootDir, { recursive: true });
    const marker = path.join(rootDir, ROOT_MARKER);
    if (!exists(marker)) fs.writeFileSync(marker, 'process-factory workspace. Do not delete.\n');
    const profile = path.join(rootDir, 'profile.md');
    if (!exists(profile)) fs.writeFileSync(profile, PROFILE_TEMPLATE);
    const sysDir = ensureDesignSystem(rootDir);
    const solutionDir = path.join(rootDir, slug);
    if (exists(path.join(solutionDir, 'state.json'))) refuse(`Solution "${slug}" already exists. Use "next ${slug}" to continue it.`);
    const name = typeof opt.name === 'string' ? opt.name : slug;
    for (const d of ['notes', 'reports', 'design/direction', 'architecture', 'rollout/guides']) fs.mkdirSync(path.join(solutionDir, d), { recursive: true });
    writeJson(path.join(solutionDir, 'spec.json'), emptySpec(name, slug));
    const state = { factory_state: 1, slug, name, created_at: now(), stages: Object.fromEntries(STAGE_IDS.map((id) => [id, emptyStage()])), history: [] };
    log(state, 'created', 'spec', name);
    saveState(solutionDir, state);
    console.log(`Created ${path.relative(process.cwd(), solutionDir) || solutionDir}`);
    console.log(`Profile: ${path.relative(process.cwd(), profile)} (technology and brand facts every solution inherits)`);
    console.log(`Design system: ${path.relative(process.cwd(), sysDir)} (shared by every solution, built by the design lead)`);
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
    if (stage.id === DIRECTION_STAGE) ensureDesignSystem(ctx.rootDir);
    const was = st.status;
    st.status = 'in_progress';
    st.audits = [];
    st.ready_turn = null;
    st.confirmed = null;
    log(ctx.state, 'began', stage.id, `round ${st.round}${was === 'stale' ? ', rerun after an upstream change' : ''}${typeof opt.reason === 'string' ? ': ' + opt.reason : ''}`);
    saveState(ctx.solutionDir, ctx.state);
    console.log(`Stage "${stage.id}" is in progress (round ${st.round}). Maker: ${stage.maker}. When the work is done: submit ${ctx.slug} ${stage.id}`);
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
      fs.writeFileSync(path.join(ctx.solutionDir, 'spec.md'), renderSpec(loadSpec(ctx.solutionDir), 'Draft. In audit, not yet confirmed.'));
      if (result.warnings.length) notes.push(`${result.warnings.length} warning(s) for the auditor to judge. Run: check ${ctx.slug}`);
    }
    if (stage.id === DIRECTION_STAGE) validateDirection(ctx);
    if (stage.id === 'architecture') validateBuildPlan(ctx);
    if (stage.id === 'build') {
      const plan = loadBuildPlan(ctx.solutionDir) || {};
      const projectDir = path.dirname(ctx.rootDir);
      for (const key of ['code_paths', 'test_paths']) for (const p of plan[key] || []) if (!listFiles(path.resolve(projectDir, p)).length) refuse(`"${p}" from the build plan holds no files yet.`);
      const guide = path.resolve(projectDir, String(plan.deploy_guide || ''));
      if (!plan.deploy_guide || !exists(guide) || fs.statSync(guide).isDirectory() || fs.readFileSync(guide, 'utf8').trim().length < MIN_DEPLOY_GUIDE_CHARS) refuse(`The build is not ready to deploy: the deployment guide "${plan.deploy_guide || ''}" is missing or only a stub. A build is finished when someone who was not there can put it on its hosting from the guide.`);
      const tokens = path.resolve(projectDir, String(plan.tokens_path || ''));
      if (!plan.tokens_path || !exists(tokens) || fs.statSync(tokens).isDirectory() || !fs.readFileSync(tokens, 'utf8').trim()) refuse(`The design tokens file "${plan.tokens_path || ''}" named in the build plan is missing or empty. Screens take their colours, type and spacing from it.`);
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
    st.audits = [];
    st.ready_turn = null;
    log(ctx.state, 'submitted', stage.id, `round ${st.round}`);
    saveState(ctx.solutionDir, ctx.state);
    console.log(`Stage "${stage.id}" submitted (round ${st.round}). Required audits, each by a fresh agent: ${stage.auditors.join(', ')}.`);
    for (const n of notes) console.log(n);
  },

  audit({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    const stage = requireStage(pos[1]);
    requireCurrent(ctx, stage.id, 'be audited');
    const st = ctx.state.stages[stage.id];
    if (st.status !== 'submitted' && st.status !== 'ready') refuse(`Stage "${stage.id}" is ${st.status}, so there is nothing to audit. Work is submitted first.`);
    const agent = String(opt.agent || '').replace(/^process-factory:/, '');
    if (!stage.auditors.includes(agent)) refuse(`"${agent}" does not audit stage "${stage.id}". Its auditors: ${stage.auditors.join(', ')}.`);
    const verdict = opt.verdict;
    if (!['pass', 'fail', 'upstream'].includes(verdict)) refuse('The verdict is pass, fail or upstream.');
    if (typeof opt.report !== 'string') refuse('An audit needs --report <file>: the auditor\'s written report.');
    const reportPath = path.resolve(ctx.solutionDir, opt.report);
    if (!isInside(path.join(ctx.solutionDir, 'reports'), reportPath) || !exists(reportPath) || fs.statSync(reportPath).size < 200) refuse(`Report ${opt.report} must be a real report saved under reports/ in the solution folder.`);
    if (st.submitted_at && fs.statSync(reportPath).mtimeMs < Date.parse(st.submitted_at) - 2000) refuse(`Report ${opt.report} is older than this submission. Each round is audited afresh and gets its own report.`);
    const counts = {};
    for (const key of ['blocking', 'major', 'minor']) {
      const n = Number(opt[key]);
      if (!Number.isInteger(n) || n < 0) refuse(`An audit states its findings: --blocking N --major N --minor N.`);
      counts[key] = n;
    }
    const digest = currentDigest(ctx.rootDir, ctx.solutionDir, stage.id);
    if (digest !== st.digest) refuse(`Files of stage "${stage.id}" changed after it was submitted. Run begin, then submit again, and every auditor audits again.`);
    requireSystemUnchanged(ctx, stage.id);
    let target = null;
    let effective = verdict;
    if (verdict === 'upstream') {
      target = requireStage(String(opt.target || ''));
      if (stageIndex(target.id) > stageIndex(stage.id)) refuse(`An upstream verdict names an earlier stage than "${stage.id}".`);
      // "Upstream" to the stage under audit simply means this stage must change.
      if (target.id === stage.id) { effective = 'fail'; target = null; }
    }
    const reportRel = path.relative(ctx.solutionDir, reportPath).split(path.sep).join('/');
    if (st.audits.some((a) => a.digest === digest && a.agent !== agent && a.report === reportRel)) refuse(`Report ${reportRel} already belongs to another auditor of this round. Each auditor writes its own report.`);
    const entry = { agent, verdict: effective, ...counts, report: reportRel, summary: typeof opt.summary === 'string' ? opt.summary : '', at: now(), round: st.round, digest };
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
      }
    } else if (!counts.blocking && !counts.major) {
      refuse(`A ${effective} verdict names at least one blocking or major finding.`);
    }

    // Every auditor of the round reports before anything moves, so that no
    // verdict is lost and the maker gets all findings at once.
    st.audits = st.audits.filter((a) => !(a.agent === agent && a.digest === digest)).filter((a) => a.digest === digest).concat(entry);
    log(ctx.state, `audit-${effective}`, stage.id, `${agent}: ${entry.summary}`);
    const waiting = stage.auditors.filter((name) => !st.audits.some((a) => a.agent === name));
    if (waiting.length) {
      saveState(ctx.solutionDir, ctx.state);
      console.log(`Recorded: ${agent} says ${effective}. Still to report: ${waiting.join(', ')}.`);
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
      console.log(`Upstream change needed. Stage "${earliest.target}" is reopened. These stages run again, in order, each with its audits and the user's confirmation: ${rerun.join(' > ')}.`);
      console.log(`Reports for the maker of "${earliest.target}": ${[...ups, ...fails].map((a) => a.report).join(', ')}`);
      return;
    }
    if (fails.length) {
      st.last_failure = { round: st.round, reports: fails.map((a) => a.report), summary: fails.map((a) => `${a.agent}: ${a.summary}`).join(' | ') };
      st.status = 'in_progress';
      st.round += 1;
      st.ready_turn = null;
      saveState(ctx.solutionDir, ctx.state);
      console.log(`Stage "${stage.id}" failed its audit and is back in progress (round ${st.round}). The maker (${stage.maker}) fixes the findings in ${st.last_failure.reports.join(', ')}, then: submit ${ctx.slug} ${stage.id}. Every auditor audits again.`);
      if (st.round > MAX_ROUNDS_BEFORE_ESCALATION) console.log(`This stage has now failed ${st.round - 1} time(s). Tell the user plainly what keeps failing, then carry on unless they decide otherwise.`);
      return;
    }
    st.status = 'ready';
    st.ready_turn = readTurn(ctx.rootDir);
    saveState(ctx.solutionDir, ctx.state);
    console.log(`All audits passed for "${stage.id}". It now waits for the user. Present the stage to them, end your turn, and record their answer with: confirm ${ctx.slug} ${stage.id} --by <name> --words "<their reply>"`);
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
    requireSystemUnchanged(ctx, stage.id);
    const turn = readTurn(ctx.rootDir);
    if (st.ready_turn !== null && turn !== null && turn <= st.ready_turn) {
      refuse(`The user has not written since the audits of "${stage.id}" passed. Present the stage to them, end your turn, and wait for their reply. Never confirm on their behalf.`);
    }
    st.confirmed = { by: opt.by, words: opt.words.trim(), at: now(), digest, base: st.base, round: st.round };
    if (stage.id === DIRECTION_STAGE) delete ctx.state.design_system_kept;
    st.status = 'confirmed';
    log(ctx.state, 'confirmed', stage.id, `${opt.by}: "${opt.words.trim()}"`);
    saveState(ctx.solutionDir, ctx.state);
    if (stage.id === 'spec') {
      const spec = loadSpec(ctx.solutionDir);
      fs.writeFileSync(path.join(ctx.solutionDir, 'spec.md'), renderSpec(spec, `Confirmed by ${opt.by} on ${st.confirmed.at.slice(0, 10)}. Locked at ${digest.slice(0, 12)}.`));
    }
    const upcoming = STAGES[stageIndex(stage.id) + 1];
    console.log(`Stage "${stage.id}" is confirmed and locked.${turn === null ? ' (Turn guard inactive: hooks are not running here.)' : ''}`);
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
      const c = context(opt, slug);
      return { slug, name: c.state.name, stages: stageRows(c), next: nextAction(c), recent: c.state.history.slice(-6) };
    });
    if (opt.json) { console.log(JSON.stringify(all, null, 2)); return; }
    for (const s of all) {
      console.log(`\n${s.name} (${s.slug})`);
      for (const r of s.stages) console.log(`  ${r.mark} ${r.id.padEnd(16)} ${r.label}`);
      console.log(`  Next: ${s.next.instruction.split('\n')[0]}`);
      if (pos[0]) { console.log('  Recent:'); for (const h of s.recent) console.log(`    ${h.at.slice(0, 16).replace('T', ' ')} ${h.event} ${h.stage} ${h.detail}`); }
    }
  },

  system({ opt }) {
    const ctx = context(opt, null);
    const sys = readDesignSystem(ctx.rootDir);
    const digest = designSystemDigest(ctx.rootDir);
    const pins = solutions(ctx.rootDir).map((slug) => {
      const dir = path.join(ctx.rootDir, slug);
      const lock = readSystemLock(dir);
      const state = loadState(dir);
      return { slug, version: lock ? lock.version : null, current: Boolean(lock && lock.digest === digest), kept: Boolean(lock && lock.digest !== digest && state && systemPinHolds(ctx.rootDir, dir, state)) };
    });
    const result = { folder: `${ROOT_DIRNAME}/${DESIGN_SYSTEM_DIRNAME}`, version: sys ? sys.version : null, digest, pins };
    if (opt.json) { console.log(JSON.stringify(result, null, 2)); return; }
    console.log(`Design system ${result.folder}: version ${result.version ?? 'unknown'}, digest ${digest || 'none (empty)'}`);
    console.log(`To pin it, ${SYSTEM_LOCK} holds: ${JSON.stringify({ version: result.version, digest })}`);
    for (const p of pins) console.log(`  ${p.slug}: ${p.version === null ? 'not pinned yet' : `pinned to version ${p.version}${p.current ? ' (current)' : p.kept ? ' (older, kept by the user)' : ' (older: the user decides to adopt or keep)'}`}`);
  },

  'keep-pin'({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    if (typeof opt.by !== 'string' || typeof opt.words !== 'string' || !opt.words.trim()) refuse('Keeping the pin is the user\'s decision: --by <name> --words "<their reply>".');
    const st = ctx.state.stages[DIRECTION_STAGE];
    const lock = readSystemLock(ctx.solutionDir);
    if (!st.confirmed || !lock) refuse(`The design direction of ${ctx.slug} is not confirmed, so there is no pin to keep.`);
    const current = designSystemDigest(ctx.rootDir);
    if (lock.digest === current) refuse(`${ctx.slug} is already on the design system as it stands. Nothing to keep.`);
    const sys = readDesignSystem(ctx.rootDir) || {};
    ctx.state.design_system_kept = { system_digest: current, system_version: sys.version ?? null, lock_digest: lock.digest, lock_version: lock.version ?? null, by: opt.by, words: opt.words.trim(), at: now() };
    log(ctx.state, 'kept-pin', DIRECTION_STAGE, `${opt.by}: "${opt.words.trim()}" (stays on version ${lock.version}, system is at ${sys.version})`);
    saveState(ctx.solutionDir, ctx.state);
    console.log(`${ctx.slug} stays on design system version ${lock.version}. If the system changes again, the user is asked again.`);
  },

  stages() {
    for (const s of STAGES) console.log(`${s.id.padEnd(16)} ${s.title} (${s.steps}). Maker: ${s.maker}. Auditors: ${s.auditors.join(', ')}.`);
  },
};

function stageRows(ctx) {
  return STAGES.map((stage, i) => {
    const st = ctx.state.stages[stage.id];
    const v = stageValidity(ctx.rootDir, ctx.solutionDir, ctx.state, i);
    let mark = ' ';
    let label = st.status.replace('_', ' ');
    if (v.valid) { mark = 'x'; label = `confirmed by ${st.confirmed.by} on ${st.confirmed.at.slice(0, 10)}`; }
    else if (st.status === 'confirmed') { mark = '!'; label = v.reason === 'drift' ? 'changed after confirmation' : v.reason === 'system-changed' ? 'the shared design system changed: adopt or keep the pin' : 'must run again: upstream changed'; }
    else if (st.status === 'stale') { mark = '~'; label = 'must run again: upstream changed'; }
    else if (st.status === 'ready') { mark = '?'; label = 'audits passed, waiting for the user'; }
    else if (st.status === 'submitted') { mark = '>'; label = `in audit (${st.audits.filter((a) => a.digest === st.digest).length}/${stage.auditors.length} auditors have reported)`; }
    else if (st.status === 'in_progress') { mark = '>'; label = `in progress, round ${st.round}`; }
    return { id: stage.id, title: stage.title, status: st.status, valid: v.valid, mark, label, round: st.round };
  });
}

function nextAction(ctx) {
  const open = firstOpenStage(ctx.rootDir, ctx.solutionDir, ctx.state);
  if (!open) return { stage: null, action: 'done', instruction: 'Every stage is confirmed and unchanged, and the product is ready to deploy. Tell the user where the deployment guide and the go-live checklist are, and which steps are theirs. Changes start with reopen on the earliest stage they touch.' };
  const stage = STAGES[open.index];
  const st = ctx.state.stages[stage.id];
  const base = { stage: stage.id, title: stage.title, framework_steps: stage.steps, maker: stage.maker, auditors: stage.auditors, round: st.round };
  if (open.reason === 'drift') return { ...base, action: 'drift', instruction: driftMessage(ctx, stage.id) };
  if (open.reason === 'system-changed') return { ...base, action: 'design-system-changed', instruction: `${systemChangedMessage(ctx)}\nTell the user in plain words what changed in the system (its changelog in ${ROOT_DIRNAME}/${DESIGN_SYSTEM_DIRNAME}/system.json), ask which they want, and end your turn.` };
  if (open.reason === 'upstream-changed' || st.status === 'pending' || st.status === 'stale' || st.status === 'confirmed') {
    const rerun = st.status !== 'pending';
    return { ...base, action: 'begin', rerun, instruction: `Run: begin ${ctx.slug} ${stage.id}\nThen dispatch the maker agent "${stage.maker}".${rerun ? ' This is a rerun after an upstream change: the maker rechecks its earlier work against what changed upstream and updates it.' : ''}` };
  }
  if (st.status === 'in_progress') {
    const failure = st.last_failure && st.last_failure.round === st.round - 1 ? ` Give it the audit reports of the failed round and have it answer every finding: ${(st.last_failure.reports || [st.last_failure.report]).join(', ')}.` : '';
    const reopened = st.reopened && !st.audits.length && st.round > 1 ? ` Reason it was reopened: ${st.reopened.reason}` : '';
    return { ...base, action: 'work', instruction: `Dispatch the maker agent "${stage.maker}" for stage "${stage.id}".${failure}${reopened}\nWhen it reports done, run: submit ${ctx.slug} ${stage.id}` };
  }
  if (st.status === 'submitted') {
    const waiting = stage.auditors.filter((name) => !st.audits.some((a) => a.agent === name && a.digest === st.digest));
    return { ...base, action: 'audit', waiting, instruction: `Dispatch a fresh auditor for each of: ${waiting.join(', ')}. Record every verdict, whatever the others said, with: audit ${ctx.slug} ${stage.id} --agent <name> --verdict pass|fail|upstream [--target <stage>] --report reports/<file> --blocking N --major N --minor N --summary "..."` };
  }
  return { ...base, action: 'confirm', audits: st.audits, instruction: `Audits passed. Present stage "${stage.id}" to the user in plain words and end your turn. After they reply with a clear yes, run: confirm ${ctx.slug} ${stage.id} --by <name> --words "<their reply>". If they ask for a change instead, run begin again and rework.` };
}

function printNext(r) {
  if (r.stage) console.log(`Stage: ${r.stage} (${r.title}; model steps ${r.framework_steps})`);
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

const PROFILE_TEMPLATE = `# Factory profile

Standing technology defaults. Every solution in this workspace starts from them, and every agent reads this file.
Write what is fixed. Leave a line as "open" to let the factory recommend from the research.

- Platform (web, desktop, mobile): open
- Stack (language, framework, database): open
- Hosting and deployment: open
- Interface language(s): open
- Code conventions: open
- Constraints that always apply (client hosting, offline use, devices on the floor): none stated

## Brand

Brand facts are the user's, like business facts. Write them in their words. The design lead builds the design system from them and never invents one.

- Name as shown to users: open
- Logo (file path): open
- Colours: open
- Typefaces: open
- Tone of voice: open

## Reusable catalog

Patterns proven in one solution and reusable in the next go here, sorted as core, config or extension.
`;

const DESIGN_SYSTEM_TEMPLATE = {
  'system.json': JSON.stringify({
    version: 0,
    note: 'Empty until the first design direction builds version 1. Brand facts come only from the user: see the Brand section of profile.md.',
    brand: {},
    interface_languages: [],
    changelog: [],
  }, null, 2) + '\n',
  'tokens.json': JSON.stringify({ color: {}, type: {}, space: {}, radius: {}, elevation: {}, modes: { light: {}, dark: {} } }, null, 2) + '\n',
  'components.md': '# Components\n\nEmpty until the first design direction. Each component: purpose, states, when to use it, accessibility notes, touch size per device.\n',
  'patterns.md': '# Interaction patterns\n\nEmpty until the first design direction.\n',
  'content-guide.md': '# Content guide\n\nEmpty until the first design direction. Voice and tone, message formulas, capitalisation, numbers and dates, per interface language.\n',
  'preview/index.html': '<!doctype html>\n<meta charset="utf-8">\n<title>Design system</title>\n<p>Empty until the first design direction renders every token and component here.</p>\n',
};

const HELP = `process-factory orchestrator

  init <slug> --name "Name"          create a solution workspace
  next <slug> [--json]               the one action allowed now
  begin <slug> <stage>               start or rework the current stage
  submit <slug> <stage>              hand the stage to its auditors
  audit <slug> <stage> --agent A --verdict pass|fail|upstream [--target S]
        --report reports/F --blocking N --major N --minor N --summary "..."
  confirm <slug> <stage> --by NAME --words "their reply"
  reopen <slug> <stage> --reason "..."   change a confirmed stage; later stages run again
  verify <slug> [--stage S]          are the stages before S confirmed and unchanged?
  check <slug> [--json]              spec gap checker
  render <slug>                      write spec.md from spec.json
  trace <slug> [--json]              where each spec id shows up in design, code and tests
  status [slug] [--json]             where each solution stands
  system [--json]                    the shared design system: version, digest, which solution pins what
  keep-pin <slug> --by NAME --words "their reply"
                                     the user keeps an older design system pin
  stages                             the pipeline

Stages in order: ${STAGE_IDS.join(' > ')}
`;

const [cmd, ...rest] = process.argv.slice(2);
try {
  if (!cmd || cmd === 'help' || cmd === '--help' || !commands[cmd]) {
    console.log(HELP);
    if (cmd && cmd !== 'help' && cmd !== '--help') process.exitCode = 1;
  } else {
    commands[cmd](parseArgs(rest));
  }
} catch (e) {
  if (e instanceof Refusal) {
    console.error(`REFUSED: ${e.message}`);
    process.exitCode = 1;
  } else {
    throw e;
  }
}
