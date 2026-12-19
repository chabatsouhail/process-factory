#!/usr/bin/env node
// process-factory orchestrator. It owns the stage order, the audit gates, the
// user confirmations and the locks. Agents do the work; this script decides
// what may happen next. No dependencies beyond Node itself.
import fs from 'node:fs';
import path from 'node:path';
import {
  ROOT_DIRNAME, ROOT_MARKER, STAGES, STAGE_IDS, stageIndex, sha256, readJson, writeJson, exists,
  findRoot, listFiles, stageArtifacts, currentDigest, loadBuildPlan, loadState, saveState, emptyStage,
  chainOf, stageValidity, firstOpenStage, readTurn, readMessages, findQuoted, readAuditReport, isInside, SKIP_DIRS,
  DESIGN_SYSTEM_DIRNAME, DIRECTION_STAGE, VISUAL_STAGE, VERSIONS_DIRNAME, SYSTEM_INDEX, SYSTEM_PARTS, PART_NAMES, partOfStage,
  MESSAGE_TEXTS, PROTOTYPE_TOKENS, designSystemDir, versionDir, partDir, partDigest, digestPaths,
  publishedVersions, latestVersion, readSystemIndex, readManifest, readPartLock, comparePart, compareSystems, partPinHolds,
} from './lib.mjs';
import { checkSpec, renderSpec, emptySpec, specIds } from './spec.mjs';

const MAX_ROUNDS_BEFORE_ESCALATION = 3;
const MIN_DEPLOY_GUIDE_CHARS = 300;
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

function context(opt, slug, { mustExist = true } = {}) {
  const rootDir = opt.root ? path.resolve(opt.root) : findRoot(process.cwd());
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
  const scan = (base, rels) => {
    const found = new Set();
    for (const rel of rels) for (const file of listFiles(path.resolve(base, rel))) {
      if (generated.has(file)) continue;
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
      if (source === 'assumption') {
        if (!String(fact.confirmed_words || '').trim()) problems.push(`ASK USER brand ${key}: "${fact.value}" is an assumption the user has not confirmed in their own words.`);
      } else if (!source || !isInside(rootDir, path.resolve(rootDir, source)) || !exists(path.resolve(rootDir, source))) {
        problems.push(`Brand fact "${key}" names no source the user wrote ("${source}"). Use "profile.md", a notes file such as "<slug>/notes/01-....md", or "assumption" with confirmed_words.`);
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
  if (latest !== pending.base) refuse(`Design system version ${latest} was published while stage "${stageId}" of ${ctx.slug} was in audit. Run begin, have the design lead bring its changes onto ${DESIGN_SYSTEM_DIRNAME}/${VERSIONS_DIRNAME}/v${latest}/${part}/ as version ${latest + 1}, and submit again so every auditor sees it.`);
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
    const st = loadState(dir);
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
function requireUserWords(ctx, words, afterTurn, verb) {
  const turn = readTurn(ctx.rootDir);
  const messages = readMessages(ctx.rootDir);
  if (turn === null || messages === null) return null; // hooks not active: nothing to check against
  const found = findQuoted(messages, words, afterTurn);
  if (found) return found;
  const recent = messages.filter((m) => afterTurn === null || afterTurn === undefined || m.turn > afterTurn);
  const last = recent[recent.length - 1];
  const shown = last && last.text.trim() ? ` Their latest message reads: "${last.text.trim().replace(/\s+/g, ' ').slice(0, 300)}".` : ' No message of theirs with words is on record since then.';
  refuse(`--words must quote the user's own message, word for word, and "${String(words).trim().slice(0, 120)}" is not in anything they wrote since they could ${verb}.${shown} Quote the part of their reply that gives the decision. If their reply does not give it, ask them and end your turn.`);
}

function requireUserWrote(ctx, latest, verb, words) {
  const entry = readSystemIndex(ctx.rootDir).versions.find((v) => v.version === latest);
  const turn = readTurn(ctx.rootDir);
  if (entry && Number.isFinite(entry.turn) && turn !== null && turn <= entry.turn) refuse(`The user has not written since design system version ${latest} was published. Tell them in plain words what changed, end your turn, and ${verb} only with their own reply. Never decide it on their behalf.`);
  if (words !== undefined) requireUserWords(ctx, words, entry && Number.isFinite(entry.turn) ? entry.turn : null, verb);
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
    const state = loadState(solutionDir);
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
    const found = opt.root ? path.resolve(opt.root) : findRoot(process.cwd());
    const rootDir = found || path.join(process.cwd(), ROOT_DIRNAME);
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
    for (const d of ['notes', 'reports', 'design/direction', 'design/visual', 'architecture', 'rollout/guides']) fs.mkdirSync(path.join(solutionDir, d), { recursive: true });
    writeJson(path.join(solutionDir, 'spec.json'), emptySpec(name, slug));
    const state = { factory_state: 1, slug, name, created_at: now(), stages: Object.fromEntries(STAGE_IDS.map((id) => [id, emptyStage()])), history: [] };
    log(state, 'created', 'spec', name);
    saveState(solutionDir, state);
    console.log(`Created ${path.relative(process.cwd(), solutionDir) || solutionDir}`);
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
    st.status = 'in_progress';
    st.audits = [];
    st.carry = null;
    st.ready_turn = null;
    st.confirmed = null;
    log(ctx.state, 'began', stage.id, `round ${st.round}${was === 'stale' ? ', rerun after an upstream change' : ''}${typeof opt.reason === 'string' ? ': ' + opt.reason : ''}`);
    saveState(ctx.solutionDir, ctx.state);
    console.log(`Stage "${stage.id}" is in progress (round ${st.round}). Maker: ${stage.maker}. When the work is done: submit ${ctx.slug} ${stage.id}`);
    if (seeded) console.log(seeded);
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
    saveState(ctx.solutionDir, ctx.state);
    const due = stage.auditors.filter((name) => !st.audits.some((a) => a.agent === name));
    console.log(`Stage "${stage.id}" submitted (round ${st.round}). Required audits, each by a fresh agent: ${due.join(', ')}.`);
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
    if (!stage.auditors.includes(agent)) refuse(`"${agent}" does not audit stage "${stage.id}". Its auditors: ${stage.auditors.join(', ')}.`);
    if (typeof opt.report !== 'string') refuse('An audit needs --report <file>: the auditor\'s written report.');
    const reportPath = path.resolve(ctx.solutionDir, opt.report);
    if (!isInside(path.join(ctx.solutionDir, 'reports'), reportPath) || !exists(reportPath) || fs.statSync(reportPath).size < 200) refuse(`Report ${opt.report} must be a real report saved under reports/ in the solution folder.`);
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
      st.carry = { round: st.round, audits: st.audits.filter((a) => a.verdict === 'pass' && !ALWAYS_REAUDIT.has(a.agent)) };
      st.status = 'in_progress';
      st.round += 1;
      st.ready_turn = null;
      saveState(ctx.solutionDir, ctx.state);
      const again = stage.auditors.filter((name) => !st.carry.audits.some((a) => a.agent === name));
      console.log(`Stage "${stage.id}" failed its audit and is back in progress (round ${st.round}). The maker (${stage.maker}) fixes the findings in ${st.last_failure.reports.join(', ')}, then: submit ${ctx.slug} ${stage.id}. These audit again: ${again.join(', ')}.`);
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
    requireSystemBase(ctx, stage.id);
    const turn = readTurn(ctx.rootDir);
    if (st.ready_turn !== null && turn !== null && turn <= st.ready_turn) {
      refuse(`The user has not written since the audits of "${stage.id}" passed. Present the stage to them, end your turn, and wait for their reply. Never confirm on their behalf.`);
    }
    const quoted = requireUserWords(ctx, opt.words, st.ready_turn, `confirm "${stage.id}"`);
    st.confirmed = { by: opt.by, words: opt.words.trim(), at: now(), digest, base: st.base, round: st.round };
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
    const latest = latestVersion(ctx.rootDir);
    const index = readSystemIndex(ctx.rootDir);
    const versions = publishedVersions(ctx.rootDir).map((n) => {
      const e = index.versions.find((v) => v.version === n) || {};
      return { version: n, kind: e.kind || '', solution: e.solution || '', summary: e.summary || '', changes: e.changes || [] };
    });
    const pins = solutions(ctx.rootDir).map((slug) => {
      const dir = path.join(ctx.rootDir, slug);
      const state = loadState(dir);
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
    requireUserWrote(ctx, latest, 'keep the older version', opt.words);
    const on = Math.min(...(changed.length ? changed.map((p) => p.lock.version) : locks.map((l) => l.version)));
    ctx.state.design_system_kept = { version: latest, lock_version: on, by: opt.by, words: opt.words.trim(), at: now() };
    log(ctx.state, 'kept-pin', SYSTEM_PARTS[changed.length ? changed[0].part : 'rules'].stage, `${opt.by}: "${opt.words.trim()}" (stays on version ${on}, latest is ${latest})`);
    saveState(ctx.solutionDir, ctx.state);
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
      if (partDigest(b.copy) !== b.lock.digest) refuse(`The design system copy of ${ctx.slug} in ${SYSTEM_PARTS[b.part].dir}/ has changes of its own that are not published. The design lead brings them onto ${DESIGN_SYSTEM_DIRNAME}/${VERSIONS_DIRNAME}/v${latest}/${b.part}/ by hand, in the stage that owns them.`);
      if (b.st.status === 'submitted' || b.st.status === 'ready') refuse(`Stage "${SYSTEM_PARTS[b.part].stage}" of ${ctx.slug} is in audit or waiting for the user. Run begin first, then adopt.`);
    }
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
      console.log(`${ctx.slug} adopts design system version ${latest}. Its patterns, content rules or brand voice changed, so these stages run again, in order: ${rerun.join(' > ')}.`);
      return;
    }
    if (!behind.some((b) => b.st.confirmed)) {
      log(state, 'adopted', SYSTEM_PARTS[behind[0].part].stage, `${words} (version ${from} to ${latest})`);
      saveState(solutionDir, state);
      console.log(`${ctx.slug} now works on design system version ${latest}. The stage that holds what changed is not confirmed yet, so the design lead carries on against it.`);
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
    else if (st.status === 'confirmed') { mark = '!'; label = v.reason === 'drift' ? 'changed after confirmation' : v.reason === 'system-changed' ? 'a newer design system changes what this was designed against: adopt it or keep this version' : 'must run again: upstream changed'; }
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
  if (open.reason === 'system-changed') return { ...base, action: 'design-system-changed', instruction: `${systemChangedMessage(ctx)}\nTell the user in plain words what changed and what each choice costs, ask which they want, and end your turn.` };
  if (open.reason === 'upstream-changed' || st.status === 'pending' || st.status === 'stale' || st.status === 'confirmed') {
    const rerun = st.status !== 'pending';
    return { ...base, action: 'begin', rerun, instruction: `Run: begin ${ctx.slug} ${stage.id}\nThen dispatch the maker agent "${stage.maker}".${rerun ? ' This is a rerun after an upstream change: the maker rechecks its earlier work against what changed upstream and updates it.' : ''}${earlierScreensNote(ctx, stage.id)}` };
  }
  if (st.status === 'in_progress') {
    const failure = st.last_failure && st.last_failure.round === st.round - 1 ? ` Give it the audit reports of the failed round and have it answer every finding: ${(st.last_failure.reports || [st.last_failure.report]).join(', ')}.` : '';
    const reopened = st.reopened && !st.audits.length && st.round > 1 ? ` Reason it was reopened: ${st.reopened.reason}` : '';
    return { ...base, action: 'work', instruction: `Dispatch the maker agent "${stage.maker}" for stage "${stage.id}".${failure}${reopened}${earlierScreensNote(ctx, stage.id)}\nWhen it reports done, run: submit ${ctx.slug} ${stage.id}` };
  }
  if (st.status === 'submitted') {
    const waiting = stage.auditors.filter((name) => !st.audits.some((a) => a.agent === name && a.digest === st.digest));
    const carried = st.audits.filter((a) => a.digest === st.digest && a.carried_from).map((a) => a.agent);
    return { ...base, action: 'audit', waiting, carried, instruction: `Dispatch a fresh auditor for each of: ${waiting.join(', ')}.${carried.length ? ` (${carried.join(', ')} passed the round before and ${carried.length > 1 ? 'are' : 'is'} not dispatched again.)` : ''} Record every verdict, whatever the others said, with: audit ${ctx.slug} ${stage.id} --agent <name> --report reports/<file> (the verdict and the counts are read from the report)` };
  }
  return { ...base, action: 'confirm', audits: st.audits, instruction: `Audits passed. Present stage "${stage.id}" to the user in plain words and end your turn. After they reply with a clear yes, run: confirm ${ctx.slug} ${stage.id} --by <name> --words "<their reply, word for word>". Words they did not write are refused. If they ask for a change instead, run begin again and rework.` };
}

// A solution that was designed before the design direction existed already
// has screens the user confirmed. Its first design direction starts from them.
function earlierScreensNote(ctx, stageId) {
  if (stageId === VISUAL_STAGE && ctx.state.stages[VISUAL_STAGE].carried_look) return ` This solution already has a look, made in its design direction before this stage existed (${SYSTEM_PARTS.look.dir}/). Tell the design lead to start from it: check it against the components the wireframes use, and keep what the user approved wherever it serves.`;
  if (stageId !== DIRECTION_STAGE || readPartLock(ctx.solutionDir, 'rules')) return '';
  const had = ['design/prototype/index.html', 'design/wireframes/index.html'].filter((rel) => exists(path.join(ctx.solutionDir, rel)));
  if (!had.length) return '';
  return ` This solution already has screens the user confirmed before the design direction existed (${had.join(', ')}). Tell the design lead to derive the direction from them, so that what the user approved stands wherever the rules allow.`;
}

// Auditors whose check is a run, not a read: they audit every round, also
// after they passed, because any change to the work can change the result.
const ALWAYS_REAUDIT = new Set(['domain-guardian', 'tester']);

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

const BRAND_SECTION = `## Brand

Brand facts are the user's, like business facts. Write them in their words. The design lead builds the design system from them and never invents one.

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
  submit <slug> <stage>              hand the stage to its auditors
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
