// A change reruns only what it touches: what changed, which phases stand, and
// the trace from the spec to the work.
import fs from 'node:fs';
import path from 'node:path';
import { checkBreaks } from '../breaks.mjs';
import { changeBetween, idsIn } from '../change.mjs';
import { namesId } from '../checks.mjs';
import * as D from '../design.mjs';
import {
  chainOf, currentDigest, DIRECTION_STAGE, exists, idsOf, importing, interfaceAnswers, listFiles, loadBuildPlan, MESSAGE_TEXTS, partOfStage, partPinHolds,
  phaseListFile, phaseName, PROTOTYPE_TOKENS, readJson, readPhaseList, roleTitle, saveState, specTestsDigest, stageIndex, STAGES, stageValidity,
  VISUAL_STAGE, whoAll, writeJson,
} from '../lib.mjs';
import { reachOf, refusingRules, renderSpec, specIds } from '../spec.mjs';
import { Refusal } from './base.mjs';
import { MIN_WHY_CHARS, now } from './core.mjs';
import { PROTOTYPE_OPENERS, conformRunning, conformSource, placesOf, planInterface } from './handin.mjs';
import { extensionsProblems } from './product.mjs';
import { breakDuty } from './proof.mjs';
import { loadSpec, lockedFiles, log } from './record.mjs';
import { lockDir } from './saving.mjs';
import { sprintDir } from './sprints.mjs';
import { PROTOTYPE_COMPONENTS, generatedProblems } from './system.mjs';
import { asFoundIds, buildPlanProblems, seedPart } from './versions.mjs';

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

export function openChange(ctx, targetId, reason, by, kind, full) {
  const { state } = ctx;
  if (importing(state)) return null;
  if (!state.change) state.change = { n: (Array.isArray(state.changes) ? state.changes.length : 0) + 1, opened_at: now(), root: targetId, reasons: [], wide: [], ids: [], steps: [] };
  const change = state.change;
  if (stageIndex(targetId) < stageIndex(change.root)) change.root = targetId;
  change.reasons.push({ stage: targetId, reason, by, kind: kind || null, at: now() });
  if (full) change.wide.push('every later phase was asked to run again');
  return change;
}
export function reopenFrom(ctx, targetId, reason, by, { full = false, kind = null } = {}) {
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
export function rerunLine(ctx, rerun) {
  const later = rerun.slice(1);
  if (!later.length) return 'No later phase has started, so nothing else runs again.';
  if (!ctx.state.change) return `These run again, in order, each with its audits and the user's confirmation: ${rerun.join(' > ')}.`;
  if (ctx.state.change.wide.length) return `Every phase after it runs again, in order, each with its audits and the user's confirmation: ${later.join(' > ')}.`;
  return `After the user confirms it, the orchestrator checks each later phase in order (${later.join(' > ')}): one that the change does not touch keeps its confirmation, shown with the evidence, and one that it touches runs again in full.`;
}
// The files of a stage as the user last confirmed them: path -> content.
export function keptFiles(ctx, stageId) {
  const dir = lockDir(ctx.solutionDir, stageId);
  let manifest;
  try { manifest = readJson(path.join(dir, 'manifest.json')).files; } catch { return null; }
  const out = new Map();
  for (const rel of Object.keys(manifest || {})) { try { out.set(rel, fs.readFileSync(path.join(dir, 'files', rel))); } catch { return null; } }
  return out;
}
export function filesNow(ctx, stageId) {
  const out = new Map();
  for (const [rel, file] of lockedFiles(ctx.rootDir, ctx.solutionDir, stageId).files) out.set(rel, fs.readFileSync(file));
  return out;
}
// What the files of a stage hold now against the confirmation kept aside.
// Called before the new confirmation is sealed over the old copy.
export function stageChange(ctx, stageId) {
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
export function changeReach(ctx) {
  try { return reachOf(loadSpec(ctx.solutionDir), ctx.state.change.ids); } catch (e) { if (e instanceof Refusal) return null; throw e; }
}
// A change to one of these reaches a phase whatever its files name: the
// phase is made from that part of the spec as a whole.
export const ALWAYS_REACHED = [
  [/^E-\d/, ['architecture', 'build'], (ids) => `${ids.length > 1 ? 'entities' : 'the entity'} ${short(ids)} changed, and the data model and the code hold ${ids.length > 1 ? 'their' : 'its'} fields and states`],
  [/^T-\d/, ['architecture', 'build'], (ids) => `${ids.length > 1 ? 'transitions' : 'the transition'} ${short(ids)} changed, and the state machines and the code enforce ${ids.length > 1 ? 'them' : 'it'}`],
  [/^A-\d/, ['tasks', 'rollout'], (ids) => `${ids.length > 1 ? 'actors' : 'the actor'} ${short(ids)} changed, and the tasks, the guides and the rollout are made for each actor`],
  [/^O-\d/, ['rollout'], (ids) => `${ids.length > 1 ? 'outcomes' : 'the outcome'} ${short(ids)} changed, and the rollout is planned and measured against ${ids.length > 1 ? 'them' : 'it'}`],
];
export const short = (list, n = 10) => `${list.slice(0, n).join(', ')}${list.length > n ? ` and ${list.length - n} more` : ''}`;
// Why a later phase must run again in this change, or null when nothing in
// it is touched. With `ahead`, only what can be told before its turn comes.
export function touchReason(ctx, stageId, { ahead = false } = {}) {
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
export function settleChange(ctx, stageId, diff) {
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
export function runsBecause(ctx, stageId) {
  const change = ctx.state.change;
  if (!change) return '';
  const step = [...change.steps].reverse().find((x) => x.stage === stageId && x.decision === 'runs');
  if (!step) return '';
  return ` It runs again in change ${change.n} because ${step.why}. Tell the maker and every auditor what changed${change.ids.length ? ` (${short(change.ids, 20)})` : ''}: the maker reworks what that touches and leaves the rest as the user confirmed it, and the auditors check the whole phase.`;
}
// The sprints of an earlier build that still stand in a change: those whose
// slice covers nothing that changed. Every other slice is built again.
export function keptSprints(ctx, st) {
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
export function traceReport(ctx) {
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
export const TESTS_REVIEW = 'The QA Engineer\'s tests';
// The rules code cannot break are its to judge, so it names each of them there.
export function testsReviewProblem(text, left = []) {
  const after = String(text).split(new RegExp(`^##[ \\t]+${TESTS_REVIEW.replace(/'/g, "['’]")}[ \\t]*$`, 'mi'))[1];
  const body = after === undefined ? '' : after.split(/^#{1,2}[ \t]+\S/m)[0].trim();
  const unnamed = left.filter((x) => !namesId(x.id, body));
  if (body.length >= MIN_WHY_CHARS && unnamed.length) return `its section "## ${TESTS_REVIEW}" does not name ${unnamed.map((x) => x.id).join(', ')}. The orchestrator breaks each rule on purpose and its test must fail; ${unnamed.length > 1 ? 'these' : 'this one'} it cannot break safely, so whether the test would fail is the ${roleTitle('code-reviewer')}'s to say, id by id.`;
  return body.length >= MIN_WHY_CHARS ? null : `it has no section "## ${TESTS_REVIEW}" that says what was found in them: whether each test would fail if the rule it names were broken, and what the orchestrator's run of them showed.`;
}
// What the orchestrator's run of a sprint showed when it broke the rules, and
// the ids it could not break.
export function readRunOf(ctx, row, rec) {
  try { return readJson(path.join(ctx.solutionDir, sprintDir(row.id), `run-r${rec.round}.json`)).broken || {}; } catch { return {}; }
}
export const sprintLeft = (ctx, row, rec) => readRunOf(ctx, row, rec).left_to_review || [];
// The same for the whole product, from the build plan's test folders as they stand.
export function leftToReview(ctx) {
  return checkBreaks(path.dirname(ctx.rootDir), loadBuildPlan(ctx.solutionDir) || {}, breakDuty(ctx).ids).left;
}
// The tests the user accepts are the tests that were run and read. The QA
// Engineer's tests stay free while the build is audited, so a verdict of the
// two who answer for them holds only for the tests as they stood when it was
// recorded. Tests that changed since send both back to audit, and say so.
export const TEST_READERS = ['tester', 'code-reviewer'];
export function settleTests(ctx) {
  const st = ctx.state.stages.build;
  if (!st || (st.status !== 'submitted' && st.status !== 'ready')) return null;
  const now_ = specTestsDigest(ctx.rootDir, ctx.solutionDir);
  const moved = st.audits.filter((a) => a.digest === st.digest && TEST_READERS.includes(a.agent) && 'tests' in a && a.tests !== now_);
  if (!moved.length) return null;
  st.audits = st.audits.filter((a) => !(a.digest === st.digest && TEST_READERS.includes(a.agent)));
  st.status = 'submitted';
  st.ready_turn = null;
  log(ctx.state, 'tests-changed', 'build', `after ${moved.map((a) => a.agent).join(', ')} reported`);
  saveState(ctx.solutionDir, ctx.state);
  return `The ${roleTitle('tester')}'s tests changed after ${whoAll(moved.map((a) => a.agent))} reported on them, so ${moved.length > 1 ? 'those verdicts no longer hold' : 'that verdict no longer holds'}: a verdict stands for the tests that were run and read, and for no others. The ${roleTitle('tester')} and the ${roleTitle('code-reviewer')} audit this round again, the ${roleTitle('tester')} first. Run: next ${ctx.slug}`;
}
// The places built once this slice is: its own and those of the slices before it.
export function placesUpTo(ctx, row) {
  const plan = loadBuildPlan(ctx.solutionDir) || {};
  const slices = (Array.isArray(plan.slices) ? plan.slices : []).filter((x) => x && typeof x === 'object');
  const at = slices.findIndex((x) => x.id === row.id);
  return [...new Set(slices.slice(0, at + 1).flatMap(placesOf))];
}
// The checks code makes at a hand-in, written down for the auditors.
export function handInChecks(ctx, where, round) {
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
export const HAND_IN_CHARS = 12;
export const handInMark = (digest) => String(digest || '').slice(0, HAND_IN_CHARS);
export const countGaps = (group) => Object.values(group).reduce((n, list) => n + list.length, 0);
export function formatGaps(group) {
  return Object.entries(group).filter(([, list]) => list.length).map(([name, list]) => `  ${name.replace(/_/g, ' ')}: ${list.join(', ')}`).join('\n');
}
// The risks of a build plan that are well formed: [{ id, harm, prevented_by }].
export function planRisks(plan) {
  return (Array.isArray(plan && plan.risks) ? plan.risks : []).filter((r) => r && typeof r === 'object' && /^RK-\d{2,}$/.test(String(r.id || '')));
}
// The solution's message catalog, design/direction/messages.json: which
// messages exist, what each must tell the person, and in which languages.
// The wording itself is written at the wireframes stage (MESSAGE_TEXTS).
export function loadMessages(solutionDir) {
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
// The help quotes a message as the product words it: wherever a help file
// names a message, the wording of that message stands in the same file, in one
// of the languages of the catalog.
export function helpQuoteProblems(solutionDir) {
  const loaded = loadTexts(solutionDir);
  const help = readPhaseList(solutionDir, 'rollout').filesFor('help');
  const plain = (t) => String(t).normalize('NFKC').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\s+/g, ' ').trim();
  const out = [];
  for (const rel of help.length ? help : ['rollout/guides']) for (const file of listFiles(path.resolve(solutionDir, rel))) {
    let content;
    try { content = fs.readFileSync(file, 'utf8'); } catch { continue; }
    const text = plain(content);
    for (const id of [...new Set(content.match(/\bMSG-\d{2,}\b/g) || [])]) {
      const wordings = Object.values(loaded.texts[id] || {}).filter((t) => typeof t === 'string' && t.trim());
      if (!wordings.length) { out.push(`${path.relative(solutionDir, file).split(path.sep).join('/')} names ${id}, and ${MESSAGE_TEXTS} holds no wording for it.`); continue; }
      if (!wordings.some((t) => text.includes(plain(t)))) out.push(`${path.relative(solutionDir, file).split(path.sep).join('/')} names ${id} without its wording: “${wordings[0]}”.`);
    }
  }
  return out;
}

// The languages of the catalog against the language the spec names. The spec
// holds it in the user's words, so each code is looked for under every name
// the language goes by.
const LANGUAGE_CODES = 'aa ab af ak am an ar as av ay az ba be bg bi bm bn bo br bs ca ce ch co cr cs cv cy da de dv dz ee el en eo es et eu fa ff fi fj fo fr fy ga gd gl gn gu gv ha he hi ho hr ht hu hy hz ia id ig ii ik is it iu ja jv ka kg ki kj kk kl km kn ko kr ks ku kv kw ky la lb lg li ln lo lt lu lv mg mh mi mk ml mn mr ms mt my na nb nd ne ng nl nn no nr nv ny oc oj om or os pa pl ps pt qu rm rn ro ru rw sa sc sd se sg si sk sl sm sn so sq sr ss st su sv sw ta te tg th ti tk tl tn to tr ts tt ug uk ur uz ve vi vo wa wo xh yi yo za zh zu'.split(' ');
export function languageProblems(uiLanguage, codes) {
  const text = ` ${String(uiLanguage || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ')} `;
  if (!text.trim()) return [];
  const namesOf = (code) => {
    const base = code.toLowerCase().split(/[-_]/)[0];
    const names = new Set([base, code.toLowerCase()]);
    for (const loc of LANGUAGE_CODES) { try { const n = new Intl.DisplayNames([loc], { type: 'language' }).of(base); if (n && n.toLowerCase() !== base) names.add(n.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()); } catch { /* a locale this Node does not know */ } }
    return [...names].filter((n) => n.length > 1);
  };
  const out = [];
  for (const code of codes) if (!namesOf(code).some((n) => text.includes(` ${n} `))) out.push(`The catalog of messages is written for "${code}" (${(() => { try { return new Intl.DisplayNames(['en'], { type: 'language' }).of(code.split(/[-_]/)[0]); } catch { return code; } })()}), and the interface language of the spec, “${String(uiLanguage).trim()}”, does not name it.`);
  return out;
}

export function loadTexts(solutionDir) {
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
