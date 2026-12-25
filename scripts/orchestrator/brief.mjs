// The brief the orchestrator writes for the auditors of a hand-in.
import fs from 'node:fs';
import path from 'node:path';
import { BREAKS_FILE } from '../breaks.mjs';
import * as D from '../design.mjs';
import * as G from '../guidebook.mjs';
import {
  hasList, idsOf, LEAD_ROLE, loadBuildPlan, phaseListFile, phaseName, phaseQuestions, readAuditReport, readPhaseList, roleTitle, stageValidity,
  writeFileAtomic,
} from '../lib.mjs';
import * as PT from '../points.mjs';
import { checkSpec } from '../spec.mjs';
import { now } from './core.mjs';
import { planInterface } from './handin.mjs';
import { formatCheck, stageRows } from './next.mjs';
import { agreedOf, guideBook, guidebookOn } from './pages.mjs';
import { BREAKS_PROOF, RUN_PROOF, releaseRunLines, systemReport } from './proof.mjs';
import { loadSpec } from './record.mjs';
import { countGaps, formatGaps, handInMark, leftToReview, planRisks, traceReport } from './rerun.mjs';
import { sprintDir } from './sprints.mjs';
import { conforms, stepBoard } from './system.mjs';
import { openQuestions } from './words.mjs';

// ---------- the brief for the auditors ----------
// At every hand-in the orchestrator writes down what it checked itself: that
// the phases before stand, what the gap checker and the trace say, where the
// design system stands, what a change reached. The auditors read it. They
// run nothing, so an auditor that only reads needs no shell.
export const briefRel = (stageId, round, sprintId = null) => (sprintId ? `${sprintDir(sprintId)}/brief-r${round}.md` : `reports/${stageId}/brief-r${round}.md`);
// How the list of a phase is written, for a refusal.
export function listHelp(stageId) {
  return `${phaseListFile(stageId)} is written before the work: { "phase": "${stageId}", "needs": [{ "need": "<what this product needs>", "answers": "<question id>", "in": ["<file or folder of this phase>"] }], "leaves_out": [{ "answers": "<question id>", "why": "<the reason>" }], "own_questions": [{ "id": "<short id>", "question": "<a question this product raises>?" }] }. The questions of this phase:\n${phaseQuestions(stageId).map((q) => `    ${q.id}: ${q.question}${q.fixed ? ' (always answered)' : ''}`).join('\n')}`;
}
// The findings of the reports that failed the round before: { agent: Set of "F-n" }.
export function findingsOf(ctx, reports) {
  const out = new Map();
  for (const rel of reports || []) {
    let text = '';
    try { text = fs.readFileSync(path.join(ctx.solutionDir, rel), 'utf8'); } catch { continue; }
    const agent = readAuditReport(text).agent;
    if (!agent) continue;
    out.set(agent, new Set([...text.matchAll(/^#{2,4}[ \t]*(F-\d+)[ \t]*\(/gmi)].map((m) => m[1].toUpperCase())));
  }
  return out;
}
// A round that answers a failed audit, in any phase.
export const isRework = (st) => Boolean(st.last_failure && st.last_failure.round === st.round - 1);
// The files of the phase that this hand-in changed against the one that failed.
export function changedFiles(st) {
  if (!isRework(st) || !st.files_at || !st.files_before || st.files_before.round !== st.round - 1) return null;
  const now_ = st.files_at.files;
  const was = st.files_before.files;
  const own = (rel) => !rel.startsWith('reports/');
  return {
    changed: Object.keys(now_).filter((rel) => own(rel) && rel in was && was[rel] !== now_[rel]).sort(),
    added: Object.keys(now_).filter((rel) => own(rel) && !(rel in was)).sort(),
    removed: Object.keys(was).filter((rel) => own(rel) && !(rel in now_)).sort(),
  };
}
export const REWORK_RULE = 'A round that answers a failed audit is held to that audit. Each blocking or major finding says, on a line of its own under its heading, which of two kinds it is: "Kind: not fixed: F-<n>", for a finding of your own report of the round before that still stands, or "Kind: from the rework: <file>", for a fault in a file this hand-in changed (the brief lists them). A point you see only now, in a part the rework did not touch, is written with the heading "### F-<n> (late) <short title>": it counts among the minor findings, does not hold the phase back, is shown to the user at the confirmation and travels to the next phase. Only what makes the work unusable is blocking whenever it is seen.';
// What a report of a rework round must hold for each finding that fails it.
export function reworkAuditProblems(ctx, st, agent, read) {
  const out = [];
  if (!isRework(st)) {
    for (const f of read.findings.filter((x) => x.severity === 'late')) out.push(`${f.id} is marked "late", and this is not a round that answers a failed audit: in a first round every point has its severity.`);
    return out;
  }
  const mine = [...findingsOf(ctx, st.last_failure.reports)].find(([a]) => a === agent);
  const before = mine ? mine[1] : new Set();
  const files = changedFiles(st);
  const touched = files ? new Set([...files.changed, ...files.added, ...files.removed]) : null;
  for (const f of read.findings.filter((x) => x.severity === 'major' || x.severity === 'blocking')) {
    if (!f.kind) { if (f.severity === 'major') out.push(`${f.id} (major) has no "Kind:" line.`); continue; }
    if (f.kind === 'not fixed') {
      const ids = (f.about.match(/F-\d+/gi) || []).map((x) => x.toUpperCase());
      if (!ids.length || !ids.every((id) => before.has(id))) out.push(`${f.id} says "not fixed: ${f.about}", and ${before.size ? `your report of round ${st.last_failure.round} holds ${[...before].join(', ')}` : `you failed nothing in round ${st.last_failure.round}`}.`);
    } else if (touched) {
      const named = [...touched].filter((rel) => f.about.includes(rel) || f.about.includes(path.basename(rel)));
      if (!named.length) out.push(`${f.id} says "from the rework: ${f.about}", and that names no file this hand-in changed (${[...touched].join(', ') || 'it changed none'}).`);
    }
  }
  return out;
}
// A hand-in that answers a failed audit adds nothing but what a finding asked
// for, or what the user said.
export function reworkProblems(ctx, st, spec) {
  if (!st.points_at || !st.last_failure || st.last_failure.round !== st.round - 1 || st.points_at.round !== st.round - 1) return [];
  const diff = PT.pointsDiff(st.points_at.digests, spec);
  const findings = findingsOf(ctx, st.last_failure.reports);
  const byKey = new Map(PT.pointsOf(spec).map((p) => [p.key, p]));
  const out = [];
  for (const key of diff.added) {
    const p = byKey.get(key);
    if (PT.originOf(p).kind === 'said') continue;
    const m = /^(?:atelier:)?([a-z][a-z-]*)\s+(F-\d+)$/i.exec(String((p.item && p.item.answers) || '').trim());
    if (!m) out.push(`${key} is new and says neither which finding it answers nor that the user said it: ${p.text.slice(0, 120)}`);
    else if (!findings.has(m[1].toLowerCase()) || !findings.get(m[1].toLowerCase()).has(m[2].toUpperCase())) out.push(`${key} says it answers "${p.item.answers}", and no report that failed round ${st.last_failure.round} holds that finding (${[...findings].map(([a, f]) => `${a}: ${[...f].join(', ') || 'none'}`).join('; ') || 'no report could be read'}).`);
  }
  return out;
}
// Phase 1 for its auditors: what the user said beside what was written from
// it, and what this hand-in changed.
export function briefPoints(ctx, st, spec) {
  const rows = PT.standing(spec, agreedOf(ctx));
  const c = PT.countsOf(rows);
  const cut = (t, n) => (String(t).length > n ? `${String(t).slice(0, n)}…` : String(t)).replace(/\|/g, '/').replace(/\s+/g, ' ');
  const lines = ['## Where each statement comes from', '', `${c.total} statements: ${c.said} in the user's own words, ${c.agreed} proposed and agreed to by the user, ${c.proposed} proposed and not answered${c.care ? ` (${c.care} of them care any sound build takes)` : ''}${c.asked ? `, ${c.asked} the user asked to change` : ''}${c.takeover ? `, ${c.takeover} decided in a takeover` : ''}. The orchestrator checked that every quotation is in the note it names, and every note quotation in a message the user wrote. Whether a statement says more than its quotation is yours to judge:`, ''];
  const gaps = PT.gapRows(spec);
  if (gaps.length) {
    lines.push('| Statement | The user\'s words | What was written from them | Words not in the quotation |', '| --- | --- | --- | --- |', ...gaps.slice(0, 60).map((g) => `| ${g.key} | “${cut(g.words, 160)}” | ${cut(g.text, 220)} | ${g.new_words} |`), '');
    if (gaps.length > 60) lines.push(`(${gaps.length - 60} more, each with fewer new words than the last row.)`, '');
  }
  const numbers = PT.numbersNotSaid(spec);
  if (numbers.length) lines.push(`Numbers a statement holds that its quotation does not, each of which the user never gave: ${numbers.map((n) => `${n.key} (${n.numbers.join(', ')})`).join('; ')}. Each is a finding unless the quotation implies it.`, '');
  if (st.points_before) {
    const d = PT.pointsDiff(st.points_before, spec);
    const byKey = new Map(rows.map((p) => [p.key, p]));
    lines.push('## Since the last hand-in', '', `${d.added.length} added, ${d.changed.length} changed, ${d.removed.length} removed, of ${d.total} now. Audit these first: what was not touched was audited before.`, '');
    for (const key of d.added) { const p = byKey.get(key); lines.push(`- ADDED ${key} (${PT.STATE_WORDS[p.state]}${p.item && p.item.answers ? `; answers ${p.item.answers}` : ''}): ${cut(p.text, 200)}`); }
    for (const key of d.changed) { const p = byKey.get(key); lines.push(`- CHANGED ${key} (${PT.STATE_WORDS[p.state]}): ${cut(p.text, 200)}`); }
    if (d.removed.length) lines.push(`- REMOVED: ${d.removed.join(', ')}`);
    lines.push('');
  }
  return lines;
}
// How many actions each walk takes, counted from the route the orchestrator
// follows, so that no auditor counts them by reading.
export const COUNTED_ACTIONS = ['click', 'fill', 'choose', 'run'];
export function actionCounts(ctx, level) {
  const rel = level === 'prototype' ? G.PROTOTYPE_ROUTE : G.productRouteRel(loadBuildPlan(ctx.solutionDir) || {});
  if (!rel) return [];
  const file = level === 'prototype' ? path.join(ctx.solutionDir, rel) : path.resolve(path.dirname(ctx.rootDir), rel);
  if (!fs.existsSync(file)) return [];
  const route = G.readRoute(file, rel);
  if (route.problem) return [];
  const count = (list) => (Array.isArray(list) ? list.filter((a) => a && typeof a === 'object' && COUNTED_ACTIONS.some((k) => k in a)).length : 0);
  return [...route.walks.values()].map((w) => ({ walk: w.walk, actions: (Array.isArray(w.steps) ? w.steps : []).reduce((n, st) => n + count(st && st.do), 0), before: count(w.open) }));
}
export function actionCountLines(ctx, stageId) {
  const rows = actionCounts(ctx, stageId);
  if (!rows.length) return [];
  let names = new Map();
  try { const book = guideBook(ctx); names = new Map((book ? book.walks : []).map((w) => [w.walk.id, String(w.walk.name || '').trim()])); } catch { /* the counts stand without the names */ }
  return ['## The actions of each walk, counted by the orchestrator', '', `Counted from the route the orchestrator followed: every click, entry, choice and command of the steps of a walk. Use these numbers where your instructions ask for a count of actions, and do not count again by reading. Whether a count is within what the direction set for that person is yours to judge.`, '', ...rows.map((r) => `- ${r.walk}${names.get(r.walk) ? ` (${names.get(r.walk)})` : ''}: ${r.actions} action(s)${r.before ? `, after ${r.before} to get in` : ''}`), ''];
}
export function writeBrief(ctx, stageId, { digest, round, sprint = null }) {
  const { state } = ctx;
  const lines = [`# Brief for the auditors of ${phaseName(stageId)}${sprint ? `, sprint ${sprint.id}` : ''}, round ${round}`, '', `Written by the orchestrator at this hand-in (${now()}). Nobody edits it. It replaces the commands an auditor would run.`, ''];
  lines.push('## The hand-in', '', `Fingerprint of the files handed in: ${handInMark(digest)}`, 'A report is of this round, and says so in its first heading.', '');
  const stNow = state.stages[stageId];
  if (!sprint && stNow && isRework(stNow)) {
    const files = changedFiles(stNow);
    const say = (label, list) => (list.length ? [`- ${label}: ${list.join(', ')}`] : []);
    lines.push('## This round answers a failed audit', '', `Round ${stNow.last_failure.round} failed: ${stNow.last_failure.reports.join(', ')}.`, ...(files ? [...say('Changed', files.changed), ...say('New', files.added), ...say('Gone', files.removed), ...(files.changed.length + files.added.length + files.removed.length ? [] : ['- No file of the phase differs from the hand-in that failed.'])] : []), '', 'First say for each finding of your own report of that round whether it is closed. Then audit what changed. What did not change was audited in that round.', '', REWORK_RULE, '');
  }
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
  if (stageId === 'spec' && guidebookOn(ctx)) { try { lines.push(...briefPoints(ctx, state.stages.spec, loadSpec(ctx.solutionDir))); } catch { /* the gap checker above says why the spec cannot be read */ } }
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
  if (!sprint && (stageId === 'prototype' || stageId === 'build')) lines.push(...actionCountLines(ctx, stageId));
  if (stageId === 'rollout') lines.push(...releaseRunLines(ctx));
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
