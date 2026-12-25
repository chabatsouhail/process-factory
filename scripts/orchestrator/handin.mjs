// What code decides at a hand-in: who is dispatched, the gaps a maker leaves,
// the checks of the work.
import fs from 'node:fs';
import path from 'node:path';
import { browserProblem, packModel, readOpeners, runningCheck, sourceCheck } from '../checks.mjs';
import * as D from '../design.mjs';
import { runTimeout } from '../import.mjs';
import { interfaceAnswers, listFiles, loadBuildPlan, phaseListFile, readJson, roleTitle } from '../lib.mjs';
import { screenSizes } from '../screens.mjs';
import { MIN_REASON_CHARS, PLUGIN_DIR } from './core.mjs';
import { runsOff } from './product.mjs';
import { loadSpec } from './record.mjs';
import { loadTexts } from './rerun.mjs';
import { conforms, generatedFiles, readAsOf, solutionModel } from './system.mjs';

// ---------- gaps a maker leaves ----------
// An id of the spec that a phase should name and does not is a gap. A gap
// blocks the hand-in unless the maker lists it, with its reason, in the
// phase's own list: "gaps": [{ "id": "...", "why": "..." }]. The user is
// shown each one when they confirm.
export function gapsLeft(ctx, stageId, group) {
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
export const MODELS = ['haiku', 'sonnet', 'opus', 'fable'];
export const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];
export function dispatchOf(agent, failed = 0) {
  let text = '';
  try { text = fs.readFileSync(path.join(PLUGIN_DIR, 'agents', `${agent}.md`), 'utf8').split(/^---\s*$/m)[1] || ''; } catch { /* an agent without a file keeps its defaults */ }
  const own = (key, list) => { const m = new RegExp(`^${key}:\\s*(\\S+)`, 'm').exec(text); return m && list.includes(m[1]) ? m[1] : null; };
  const up = (list, v) => (v ? list[Math.min(list.indexOf(v) + 1, list.length - 1)] : null);
  const [model, effort] = [own('model', MODELS), own('effort', EFFORTS)];
  return { agent, effort: failed >= 2 ? up(EFFORTS, effort) : effort, model: failed >= 3 ? up(MODELS, model) : model, sent_back: failed, raised: failed >= 2 };
}
export const dispatchLine = (d) => (d.raised ? ` This work was sent back ${d.sent_back} times, so dispatch the ${roleTitle(d.agent)} with ${d.effort ? `effort "${d.effort}"` : 'more effort'}${d.sent_back >= 3 && d.model ? ` and the model "${d.model}"` : ''} for this run.` : '');
// ---------- what code checks at a hand-in ----------
export const planInterface = (plan) => {
  const i = plan && plan.interface && typeof plan.interface === 'object' && !Array.isArray(plan.interface) ? plan.interface : {};
  const open = i.open && typeof i.open === 'object' ? i.open : {};
  const str = (v) => (typeof v === 'string' && v.trim() ? v.trim() : '');
  return { given: Boolean(plan && plan.interface), paths: (Array.isArray(i.paths) ? i.paths : []).map(str).filter(Boolean), components: str(i.components), components_css: str(i.components_css), open: { kind: str(open.kind), start: str(open.start), base: str(open.base), wait: Number(open.wait) > 0 ? Number(open.wait) : null, openers: str(open.openers) } };
};
// The places a slice of the build plan builds.
export const placesOf = (slice) => (Array.isArray(slice && slice.places) ? slice.places.filter((p) => typeof p === 'string') : []);
// The model, packed for the readers, with the choices as they were resolved
// when the visual design system was confirmed.
export function conformModel(ctx) {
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
export const dueOf = (model, places) => {
  const choices = model.choices.choices.filter((c) => !places || places.includes(c.place));
  const states = model.marks.places.filter((p) => !places || places.includes(p.id)).flatMap((p) => p.states.map((s) => ({ place: p.id, state: s })));
  return { choices, states };
};
export const findingLine = (f) => `${f.file && f.file !== '.' ? `${f.file}${f.line ? `:${f.line}` : ''}: ` : ''}${f.text.charAt(0).toUpperCase()}${f.text.slice(1)}`;
// Source: every look value in the interface code is a token, and each
// component is built once. `places` limits it to what is built so far.
export function conformSource(ctx, where, places = null) {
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
export function conformRunning(ctx, where, { cwd = null, places = null } = {}) {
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
export const PROTOTYPE_OPENERS = 'design/prototype/openers.json';
// Said at the start and with every next step, so that a missing browser is
// found by the user on the first day and not by a hand-in on the last.
export function browserNote(ctx = null) {
  if (ctx) { const i = interfaceAnswers(ctx.solutionDir); if (i.declared && i.read_as !== 'browser') return ''; }
  const lack = browserProblem();
  return lack ? `NOT READY TO CHECK SCREENS: ${lack} If the product has screens, the orchestrator opens each of them itself from the prototype on, and nothing can be handed in there without it.` : '';
}
export const listed = (problems, n = 30) => `- ${problems.slice(0, n).join('\n- ')}${problems.length > n ? `\n- and ${problems.length - n} more` : ''}`;
