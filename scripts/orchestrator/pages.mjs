// What the user opens: the guidebook, the review pages, the page of the design
// system.
import fs from 'node:fs';
import path from 'node:path';
import { listEditions, readEdition } from '../editions.mjs';
import * as G from '../guidebook.mjs';
import { runTimeout } from '../import.mjs';
import {
  comparePart, currentDigest, DESIGN_SYSTEM_DIRNAME, designSystemDir, exists, importing, interfaceAnswers, latestVersion, loadBuildPlan, PART_NAMES,
  partDir, readJson, readPartLock, readSystemIndex, REVIEW_DIRNAME, roleTitle, sha256, stageDef, stageIndex, SYSTEM_PARTS, versionDir, VISUAL_STAGE,
  writeFileAtomic, writeJson,
} from '../lib.mjs';
import * as PT from '../points.mjs';
import { renderReview, renderReviewIndex, STYLE as REVIEW_STYLE } from '../review.mjs';
import { screenSizes } from '../screens.mjs';
import { renderSystemPage } from '../system-page.mjs';
import { context, now, refuse } from './core.mjs';
import { listed, planInterface } from './handin.mjs';
import { runsOff } from './product.mjs';
import { editionAgreed, editionStanding, editionTested } from './proof.mjs';
import { loadSpec, ranCheck, solutions } from './record.mjs';
import { short, traceReport } from './rerun.mjs';
import { checkpoint } from './saving.mjs';
import { sprintBoard } from './sprints.mjs';
import { noteQuotes } from './words.mjs';

// ---------- the guidebook ----------
// One set of walks, written in phase 1, that each later phase adds a layer
// to (guidebook.mjs). The orchestrator holds every layer to the one before
// it, follows the routes of phases 6 and 8 itself, and keeps the user's marks.
export function guideSpec(ctx) { try { return loadSpec(ctx.solutionDir); } catch { return null; } }
// A product made here has its guidebook from phase 1 on. An imported one is
// read from its code and has none: which of the two a product is stands in
// its signed record, never in a file an agent writes.
export const guidebookOn = (ctx) => !importing(ctx.state);
export const agreedOf = (ctx) => ctx.state.agreed || {};
export const guideMarks = (ctx) => (ctx.state.guidebook && ctx.state.guidebook.marks) || {};
export function guideBook(ctx) {
  const spec = guideSpec(ctx);
  return spec && !importing(ctx.state) ? G.readGuidebook(ctx.rootDir, ctx.solutionDir, spec, agreedOf(ctx)) : null;
}
// Where a walk stands, by the phase that added its last layer.
export function walkLabel(ctx, w) {
  const st = ctx.state.stages[w.level] || {};
  const n = stageIndex(w.level) + 1;
  if (st.status === 'confirmed') return { text: `confirmed in phase ${n}`, cls: 'passed' };
  if (st.status === 'ready') return { text: `phase ${n}: passed by the auditors, waits for you`, cls: 'checking' };
  if (st.status === 'submitted') return { text: `phase ${n}: with the auditors`, cls: '' };
  return { text: `phase ${n}: being worked on`, cls: 'building' };
}
export const GUIDE_NOTES = {
  'design-direction': 'What is decided here is how the product behaves and speaks everywhere: under each refusal and exception below is what the product must tell the person, from the message catalogue of this phase.',
  'visual-system': 'What is decided here is the look. The walks stay as they are; they are followed again, with this look, in the prototype.',
  architecture: 'What is decided here is how the product is built. The walks stay as they are; each sprint of the next phase is checked by following them on the product.',
  rollout: 'What is decided here is how the product reaches its people. Their guides name the walks below.',
};
export function guidebookPart(ctx, stageId = null) {
  const book = guideBook(ctx);
  if (!book) return null;
  const html = G.guidebookHtml({ solutionDir: ctx.solutionDir, slug: ctx.slug, name: ctx.state.name || ctx.slug, book, marks: guideMarks(ctx), stageId, labelOf: (w) => walkLabel(ctx, w), note: stageId ? GUIDE_NOTES[stageId] || '' : '', ask: stageId === 'spec' || (!stageId && ctx.state.stages.spec.status !== 'confirmed') });
  return { book, html, style: G.GUIDE_STYLE, script: G.GUIDE_SCRIPT };
}
export function writeGuidebook(ctx) {
  const part = guidebookPart(ctx);
  if (!part) return null;
  const file = path.join(ctx.solutionDir, G.GUIDE_PAGE);
  writeFileAtomic(file, G.guidebookPage({ name: ctx.state.name || ctx.slug, html: part.html, pageStyle: REVIEW_STYLE }));
  return { book: part.book, rel: path.relative(path.dirname(ctx.rootDir), file).split(path.sep).join('/') };
}
// What the Product Manager tells the user to check, written by code.
export function guideLines(ctx, book) {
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
export function guideHint(ctx) {
  if (!guidebookOn(ctx)) return '';
  const book = guideBook(ctx);
  if (!book) return '';
  const { short, count } = guideLines(ctx, book);
  return `\nThe first tab of the review page is the guidebook: ${book.walks.length} walk(s) the user can follow to check this phase, ${count.checked} of them marked as working so far. Tell them to start there, and that with ten minutes the route is ${short.join(', ')}. They mark each walk, press "Copy my results" and paste them into the chat; then run: guidebook ${ctx.slug} record. A walk they mark as wrong blocks the confirmation until it is put right.`;
}
// The layer a phase adds, checked against the layers before it.
// Returns { due, checks: [{ name, problems, help }], notes }.
export function guideLayer(ctx, stageId) {
  const out = { due: false, checks: [], notes: [] };
  if (!guidebookOn(ctx) || !G.LAYER_STAGES.includes(stageId)) return out;
  const spec = loadSpec(ctx.solutionDir);
  const answers = interfaceAnswers(ctx.solutionDir);
  if (stageId === 'spec') {
    out.due = true;
    out.checks.push({ name: 'where each statement comes from', problems: PT.pointsProblems(spec, noteQuotes(ctx.solutionDir)), help: PT.POINTS_HELP });
    out.checks.push({ name: 'the questions for the user', problems: PT.questionsProblems(spec, noteQuotes(ctx.solutionDir)), help: PT.QUESTIONS_HELP });
    out.checks.push({ name: 'the walks against the process', problems: G.walksProblems(spec, G.readWalks(ctx.solutionDir)), help: G.WALKS_HELP });
    return out;
  }
  const walks = G.readWalks(ctx.solutionDir);
  const before = walks.problem ? [walks.problem] : G.walksProblems(spec, walks);
  if (before.length) { out.due = true; out.checks.push({ name: 'the walks against the process', problems: [`The walks of phase 1 do not hold, so nothing can be added to them: ${before[0]}${before.length > 1 ? ` (and ${before.length - 1} more)` : ''}`], help: G.WALKS_HELP }); return out; }
  if (stageId === 'tasks') {
    out.due = true;
    const tasks = G.readTasks(ctx.solutionDir);
    const problems = G.tasksProblems(spec, walks, tasks);
    out.checks.push({ name: 'the task steps against the walks', problems, help: G.TASKS_HELP });
    return out;
  }
  const tasks = exists(path.join(ctx.solutionDir, G.TASKS_FILE)) ? G.readTasks(ctx.solutionDir) : null;
  if (!tasks) return out;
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
export function guideGate(ctx, stageId) {
  const layer = guideLayer(ctx, stageId);
  for (const check of layer.checks) {
    ranCheck(ctx, stageId, `guidebook: ${check.name}`, check.problems.length);
    if (check.problems.length) refuse(`The guidebook cannot take the layer of "${stageId}" (${check.name}):\n${listed(check.problems)}\n${check.help}`);
  }
  return layer;
}
// Follows the routes of a level. complete: every walk must have its route.
export function followWalks(ctx, level, { cwd, complete, where = null }) {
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
  const off = G.routeProblems(route, due, kind, rel, level === 'build' ? { command: (typeof plan.run_command === 'string' && plan.run_command.trim()) || null, expect: G.expectations(ctx.solutionDir, due) } : {});
  if (off.length) return { ...none, applies: true, problems: off };
  if (!due.length) return none;
  if (runsOff()) return { ...none, applies: true, problems: ['The orchestrator follows every walk itself, and runs are switched off here (ATELIER_RUN). Nobody\'s word stands in for that.'] };
  const sizes = kind === 'browser' ? screenSizes(spec) : [];
  const i = level === 'build' ? planInterface(plan) : null;
  const res = G.followRoute({ solutionDir: ctx.solutionDir, level, route, due, kind, sizes, cwd, start: i ? i.open.start || null : null, base: i ? i.open.base || null : null, wait: i ? i.open.wait : null, timeout: runTimeout() });
  if (res.record) writeJson(path.join(ctx.solutionDir, G.ROUTE_RECORDS[level]), { ...res.record, ...(where ? { where } : {}), files: currentDigest(ctx.rootDir, ctx.solutionDir, level), routes: Object.fromEntries(due.map((r) => [r.walk.id, sha256(JSON.stringify(route.walks.get(r.walk.id)))])) });
  return { applies: true, followed: Boolean(res.record), problems: res.problems, count: due.length, of: all.length, ids: due.map((r) => r.walk.id), sizes: sizes.length };
}
// ---------- review pages ----------
// When the audits of a phase have passed, and after every sprint, the
// orchestrator writes a page the user can explore: the work as it is about to
// be confirmed, what each auditor checked, what was sent back and fixed. It
// is made from the files, never written by an agent, and it is one file that
// opens anywhere.
export function writeReview(ctx, stageId) {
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
export const reviewPath = (ctx, stageId) => {
  const file = path.join(ctx.solutionDir, REVIEW_DIRNAME, stageId, 'index.html');
  return exists(file) ? path.relative(path.dirname(ctx.rootDir), file).split(path.sep).join('/') : null;
};
// ---------- the page of the design system ----------
// The user can ask to see the design system at any time. A solution's page
// shows its own copy, a draft included; the shared page shows the latest
// published version. The link the page was published at is kept beside it.
export const SYSTEM_PAGE = 'index.html';
export const SYSTEM_LINK = 'link.json';
export function systemOwner(slug, opt) {
  const all = context(opt, null);
  const slugs = solutions(all.rootDir);
  if (slug || slugs.length === 1) { const ctx = context(opt, slug || slugs[0]); return { ctx, dir: path.join(ctx.solutionDir, DESIGN_SYSTEM_DIRNAME) }; }
  if (!slugs.length) refuse('There is no solution in this workspace yet, so there is no design system to show.');
  if (!latestVersion(all.rootDir)) refuse(`No version of the design system is published yet, so the solutions share none. Name the one whose own draft to show: system show <slug>. Solutions: ${slugs.join(', ')}.`);
  return { ctx: all, dir: designSystemDir(all.rootDir) };
}
export const systemLink = (dir) => { try { const { url } = readJson(path.join(dir, SYSTEM_LINK)); return typeof url === 'string' ? url : null; } catch { return null; } };
export function partStanding(ctx, part, latest) {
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
export function showSystem(slug, opt) {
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
export function linkSystem(slug, url, opt) {
  if (!/^https:\/\/[^\s<>"']+$/.test(String(url || ''))) refuse('Usage: system link [slug] <url>, with the https address the page was published at.');
  const { ctx, dir } = systemOwner(slug, opt);
  if (!exists(path.join(dir, SYSTEM_PAGE))) refuse(`The page is not written yet. First: system show${ctx.slug ? ` ${ctx.slug}` : ''}`);
  writeJson(path.join(dir, SYSTEM_LINK), { url, at: now() });
  console.log(`Kept: the design system of ${ctx.state ? ctx.state.name || ctx.slug : 'all solutions'} is at ${url}`);
  checkpoint(ctx, 'design system link kept');
}
export function editionRows(ctx) {
  let spec;
  try { spec = loadSpec(ctx.solutionDir); } catch { return []; }
  const build = ctx.state.stages.build;
  const built = Boolean(build && build.status === 'confirmed' && build.confirmed);
  const digest = built ? currentDigest(ctx.rootDir, ctx.solutionDir, 'build') : null;
  return listEditions(ctx.solutionDir).map((id) => { const r = readEdition(ctx.solutionDir, id, spec); return { id, name: r.edition ? r.edition.name : '', for: r.edition ? r.edition.for : [], extensions: r.edition ? r.edition.extensions : [], settings: r.edition ? Object.keys(r.edition.settings).length : 0, problems: r.problems, agreed: editionAgreed(ctx, id), standing: editionStanding(ctx, id), tested: built ? editionTested(ctx, id, digest) : null }; });
}
// What is wrong in the editions against the spec as it stands.
export function editionProblems(ctx) {
  let spec;
  try { spec = loadSpec(ctx.solutionDir); } catch { return []; }
  return listEditions(ctx.solutionDir).flatMap((id) => readEdition(ctx.solutionDir, id, spec).problems);
}
