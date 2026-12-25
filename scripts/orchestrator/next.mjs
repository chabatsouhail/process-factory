// What comes next: one step at a time, the task of every agent, and what the
// user is told at a confirmation.
import fs from 'node:fs';
import path from 'node:path';
import * as D from '../design.mjs';
import * as FACTS from '../facts.mjs';
import {
  asTyped, exists, firstOpenStage, importing, LEAD_ROLE, loadBuildPlan, LOCKS_DIRNAME, makersOf, NET_STEP, netPath, OtherVersion, phaseName, phaseWord,
  pipelineOf, requiredFiles, roleTitle, ROOT_DIRNAME, saveState, SPRINT_CHECKERS, STAGE_IDS, stageValidity, takeoverStanding, Tampered, unendorsedStages,
  whatElseOf, who, whoAll, WORDS_DIRNAME, writeFileAtomic, writeJson,
} from '../lib.mjs';
import * as PT from '../points.mjs';
import { TAKEOVER_KINDS, takeoverMark } from '../spec.mjs';
import { NotTheSaved } from './base.mjs';
import { briefRel } from './brief.mjs';
import { PLUGIN_DIR, now, refuse } from './core.mjs';
import { browserNote, dispatchLine, dispatchOf, planInterface } from './handin.mjs';
import { guideBook, guideLines, guidebookOn, reviewPath } from './pages.mjs';
import { runProofProblems } from './proof.mjs';
import { changeSeen, driftMessage, loadSpec, log, noteRefused, systemChangedMessage, untouchedDiff, untouchedMessage, wordsKey } from './record.mjs';
import { TESTS_REVIEW, handInMark, runsBecause, settleTests, short } from './rerun.mjs';
import { checkpoint } from './saving.mjs';
import { sprintBoard, sprintDir, sprintLabel } from './sprints.mjs';
import { AFTER_STEPS, beforeSteps, beforeStepsLine, stepBoard, stepLabel, stepReport } from './system.mjs';
import { takeoverNote } from './takeover.mjs';
import { requireHooks, requireUserWords } from './versions.mjs';
import { DRAFT_READ, QUESTION_CHECKER, draftReadProblem, noteKey, openQuestions, questionsNote, quoted, writeNote } from './words.mjs';

// ---------- commands ----------

export function answerSpecQuestion(ctx, id, opt) {
  const st = ctx.state.stages.spec;
  if (!st || st.status !== 'in_progress') refuse(`${id} is a question of the spec, and an answer is written into spec.json: that needs phase 1 in progress (it is ${st ? st.status : 'not part of this product'}).`);
  const spec = loadSpec(ctx.solutionDir);
  const raw = (Array.isArray(spec.open_questions) ? spec.open_questions : []).find((x) => x && x.id === id);
  const q = PT.questionsOf(spec).find((x) => x.id === id);
  if (!q) refuse(`No question "${id}" in the spec of ${ctx.slug}.`);
  if (typeof opt.by !== 'string' || typeof opt.words !== 'string' || !opt.words.trim()) refuse(`An answer records who gave it and their own words: answer ${ctx.slug} ${id} --by <name> --message <the number of their message> (or --words "<the whole sentence of theirs that answers it>"). Add --passed when they left the choice to the team.`);
  const turn = requireHooks(ctx);
  const asked = (ctx.state.asked ||= {});
  const rec = asked[id];
  if (turn !== null) {
    if (!rec) refuse(`${id} was not put to the user yet, so nothing they wrote answers it. The orchestrator writes the message that puts it: ask ${ctx.slug} . Post it, end your turn, and record their reply then.`);
    if (rec.digest !== q.digest) refuse(`${id} was reworded after it was put to the user, so what they wrote answers another question. Put it again (ask ${ctx.slug}), end your turn, and record their reply then.`);
  }
  const from = requireUserWords(ctx, opt, rec ? rec.turn : null, `answer ${id}`, rec ? rec.at : null);
  const words = from ? (asTyped(from.text, opt.words) || opt.words) : opt.words.trim();
  const note = from ? writeNote(ctx, 'answers.md', `${id}: ${q.question}`, from, words) : null;
  if (!from) {
    // No hook keeps their messages here, and the user switched the check off: the words are kept as given.
    const file = path.join(ctx.solutionDir, 'notes', 'answers.md');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    writeFileAtomic(file, `${exists(file) ? `${fs.readFileSync(file, 'utf8').trimEnd()}\n\n` : '# answers\n\n'}## ${id}: ${q.question}\n\nGiven by ${opt.by}, not checked against a record of their messages\n\n${quoted(words)}\n`);
    ctx.state.accepted_notes.push(noteKey(words));
  }
  raw.answer = { note: note || 'notes/answers.md', words: words.replace(/\s+/g, ' ').trim() };
  if (opt.passed) raw.passed = true; else delete raw.passed;
  writeJson(path.join(ctx.solutionDir, 'spec.json'), spec);
  asked[id] = { ...(rec || { digest: q.digest, turn: null, at: now() }), digest: q.digest, answer: { key: wordsKey(raw.answer.words), turn: from ? from.turn : null, by: opt.by, at: now(), ...(from ? {} : { unchecked: true }) } };
  log(ctx.state, 'question-answered', 'spec', `${id} ${opt.by}: "${raw.answer.words.slice(0, 200)}"`);
  saveState(ctx.solutionDir, ctx.state);
  checkpoint(ctx, `question ${id} answered`);
  const left = PT.questionsOf(spec).filter((x) => !x.answer);
  console.log(`${id} is answered, and the user's words are copied into ${raw.answer.note} and into spec.json as they typed them.${opt.passed ? ' They left the choice to the team: the statement that settles it is written as proposed, and they see it on the review page.' : ''} ${left.length ? `Still without an answer: ${left.map((x) => x.id).join(', ')}.` : `Every question of the spec is answered. The ${roleTitle('spec-writer')} now writes what follows from the answers, each statement marked with the words it comes from.`}`);
}
export function stageRows(ctx) {
  return pipelineOf(ctx.state).map((stage, i) => {
    const st = ctx.state.stages[stage.id];
    const v = stageValidity(ctx.rootDir, ctx.solutionDir, ctx.state, i);
    let mark = ' ';
    let label = st.status.replace('_', ' ');
    const tko = st.confirmed && st.confirmed.takeover;
    const unv = st.confirmed && st.confirmed.unvouched;
    if (v.valid && unv && !unv.endorsed) { mark = '+'; label = `reads as confirmed by ${st.confirmed.by} in a record the orchestrator did not sign, NOT ENDORSED YET: the user's to keep or reopen`; }
    else if (v.valid) { mark = tko && !tko.endorsed ? '+' : 'x'; label = `${st.confirmed.as_found ? 'recorded as found, ' : ''}${tko ? (tko.endorsed ? `confirmed for ${tko.for} in takeover ${tko.n}, kept by ${tko.endorsed.by} on ${String(tko.endorsed.at).slice(0, 10)}` : `confirmed for ${tko.for} by the ${LEAD_ROLE} in takeover ${tko.n} on ${st.confirmed.at.slice(0, 10)}, NOT ENDORSED YET: theirs to keep or reopen`) : `confirmed by ${st.confirmed.by} on ${st.confirmed.at.slice(0, 10)}`}${st.confirmed.unchecked ? ' (not checked against their messages)' : ''}${st.confirmed.carried ? `, kept through change ${st.confirmed.carried.change}` : ''}`; }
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
// What to do next. When the tests changed under verdicts that were given on
// them, that is said first, in the answer itself.
export function nextAction(ctx) {
  const movedTests = settleTests(ctx);
  const r = nextStepOf(ctx);
  if (movedTests) { r.tests_changed = true; r.instruction = `${movedTests}\n${r.instruction}`; }
  return writeTasks(ctx, r);
}
// The task message of every agent is written here, by code, from what the
// orchestrator knows: the Project Manager hands over one line that names the
// file, and adds no opinion of the work, because it has nothing to compose.
export function tasksOf(ctx, r) {
  if (!r || !r.stage) return [];
  const audit = (agent, report, part) => ({ agent, kind: 'audit', report, part });
  switch (r.action) {
    case 'audit': return r.waiting.map((a) => audit(a, `reports/${r.stage}/${a}-r${r.round}.md`));
    case 'sprint-check': return [audit(r.due, `${sprintDir(r.sprint.id)}/${r.due}-r${r.sprint.round}.md`, `sprints/${r.sprint.id}`)].map((t) => ({ ...t, round: r.sprint.round }));
    case 'step-check': return [{ ...audit('design-auditor', r.report, 'steps'), round: `${r.step.n}-${r.step.round}` }];
    case 'draft-read': return [{ agent: 'domain-guardian', kind: 'draft read', report: DRAFT_READ, label: 'draft' }];
    case 'question-check': return [{ agent: QUESTION_CHECKER, kind: 'question check', label: 'questions' }];
    case 'sprint-build': return [{ agent: 'builder', kind: 'work', part: `sprints/${r.sprint.id}`, round: r.sprint.round }];
    case 'step-build': return [{ agent: 'design-lead', kind: 'work', part: 'steps', round: `${r.step.n}-${r.step.round}` }];
    case 'work': return /(^|\n|\. )Dispatch /.test(r.instruction) ? (r.makers && r.makers.length ? r.makers : [r.maker]).map((agent) => ({ agent, kind: 'work' })) : [];
    default: return [];
  }
}
export function confirmMessage(ctx, stage, st, { page, minors, settled, stepWhys }) {
  const passed = st.audits.filter((a) => a.digest === st.digest && a.verdict === 'pass');
  const reports = [...makersOf(stage).map((m) => `reports/${stage.id}/${m}-r${st.round}.md`), ...passed.map((a) => a.report)].filter(Boolean);
  const elsePoints = [];
  for (const rel of [...new Set(reports)]) {
    let body = null;
    try { body = whatElseOf(fs.readFileSync(path.join(ctx.solutionDir, rel), 'utf8')); } catch { /* a report that is not there says nothing */ }
    if (!body || /^[\s\-*>_]*(nothing|none)\b/i.test(body)) continue;
    elsePoints.push(`From ${rel}:\n${body}`);
  }
  const lines = [
    `${ctx.state.name || ctx.slug}: ${phaseName(stage.id)} is ready for you to confirm.`,
    '',
    stage.auditors.length ? `Checked in round ${st.round} by: ${passed.map((a) => roleTitle(a.agent)).join(', ')}. Each passed it with no blocking and no major finding.` : 'The orchestrator checked it itself, by running the product\'s own commands.',
    page ? `Open this page to look at it, try it and comment on it: ${page}` : '',
  ];
  if (guidebookOn(ctx)) {
    const book = guideBook(ctx);
    if (book && book.walks.length) {
      const { short, count } = guideLines(ctx, book);
      lines.push('', `What to check: the first tab of that page is the guidebook, with ${book.walks.length} walk(s) through the product, ${count.checked} marked as working so far. Each opens with its goal, so you can try it before you open the steps. With ten minutes, take ${short.join(', ')}. Mark each walk, press "Copy my results" and paste them here.${stage.id === 'spec' ? ' The page opens with "What we need from you": answer each proposal there with Agree or Change.' : ''}`);
    }
  }
  const index = STAGE_IDS.indexOf(stage.id);
  if (index >= 0) lines.push('', index < STAGE_IDS.indexOf('prototype') ? 'How it was checked: on paper. The auditors read every rule and followed every path by hand. Nothing can be clicked as the product before the prototype, so the walks are read, not tried.' : index < STAGE_IDS.indexOf('build') ? 'How it was checked: on paper and in the prototype, which you can click. No code of the product exists yet, so nothing was tested.' : 'How it was checked: the orchestrator ran the tests itself in a clean copy and opened every place of the product.');
  const pending = st.system;
  if (pending && pending.publish) lines.push('', 'Your yes publishes a new version of the design system, which every product of this workshop can then take.');
  if ((st.gaps_left || []).length) lines.push('', 'Left out of this phase on purpose. Say whether you agree with each:', ...st.gaps_left.map((g) => `- ${g.id}: ${g.why}`));
  if (stepWhys.length) lines.push('', 'The steps of the design system were confirmed for you while the phase was built, for these reasons:', ...stepWhys.map((w) => `- ${w}`));
  if (settled.length) lines.push('', 'Questions that were closed without asking you, and why:', ...settled.map((q) => `- ${q.id}: ${q.reason}`));
  if (minors) lines.push('', `${minors} minor finding(s) travel with this phase: ${[...new Set(st.audits.filter((a) => a.minor).map((a) => a.report))].join(', ')}.`);
  const late = st.audits.flatMap((a) => (a.late || []).map((t) => `- ${t} (${roleTitle(a.agent)}, ${a.report})`));
  for (const r of stepBoard(ctx, stage.id).rows) for (const t of (r.check && r.check.late) || []) late.push(`- ${t} (${roleTitle(r.check.agent)}, step ${r.n}, ${r.check.report})`);
  if (late.length) lines.push('', 'Seen late: points an auditor saw only in a later round, in a part the rework had not touched. They did not hold the phase back. Say if one of them should be dealt with before you confirm:', ...late);
  if (elsePoints.length) lines.push('', 'What this product may need that nobody was asked for:', ...elsePoints);
  const order = pipelineOf(ctx.state);
  const after = order[order.findIndex((x) => x.id === stage.id) + 1];
  lines.push('', `After your yes: ${after ? `${phaseName(after.id)} begins` : 'every phase is confirmed, and the product is ready to release'}.`, 'Reply with a clear yes to confirm it, or say what you want changed.');
  return lines.filter((l, i) => !(l === '' && lines[i - 1] === '')).join('\n');
}
// Which parts of an agent's instructions are for another situation than the
// one it is dispatched in. Decided here, from the record, and named in its
// task file, so that it does not weigh rules that cannot apply.
export const SITUATIONS = FACTS.SITUATIONS;
export function agentHeadings(agent) {
  try { return fs.readFileSync(path.join(PLUGIN_DIR, 'agents', `${agent}.md`), 'utf8').split(/\r?\n/).filter((l) => /^## /.test(l)).map((l) => l.replace(/^## /, '').replace(/\s*\[(complete|starting points)\]\s*$/, '').trim()); } catch { return []; }
}
export function situationOf(ctx, r, t) {
  let extensions = true;
  try { extensions = (loadSpec(ctx.solutionDir).extensions || []).length > 0; } catch { /* a spec that cannot be read yet rules nothing out */ }
  return { stage: r.stage, kind: t.kind, importing: importing(ctx.state), imported: Boolean(ctx.state.imported), rerun: Boolean(runsBecause(ctx, r.stage)) || (ctx.state.releases || 0) > 0, sprint: Boolean(r.sprint), step: Boolean(r.step), extensions };
}
export function skippedSections(ctx, r, t) {
  const x = situationOf(ctx, r, t);
  const out = [];
  for (const h of agentHeadings(t.agent)) for (const rule of SITUATIONS) { const m = rule.heading.exec(h); if (m && !rule.when(x, m)) { out.push(`"${h}" (${rule.why})`); break; } }
  return out;
}
export function writeTasks(ctx, r) {
  const tasks = tasksOf(ctx, r);
  if (!tasks.length) return r;
  r.tasks = [];
  for (const t of tasks) {
    const rel = `${t.part && t.part.startsWith('sprints/') ? sprintDir(r.sprint.id) : `reports/${r.stage}${t.part === 'steps' ? '/steps' : ''}`}/task-${t.agent}-${t.label || `r${t.round || r.round}`}.md`;
    const skip = skippedSections(ctx, r, t);
    const lines = [
      `# Task for the ${roleTitle(t.agent)} (${t.agent})`,
      '',
      'The orchestrator wrote this file. It is your whole task: what the Project Manager says beside it adds nothing to it and takes nothing from it.',
      '',
      `- Product: ${ctx.slug}`,
      `- Phase ${r.phase} of ${r.of}: ${r.title} (stage "${r.stage}")`,
      `- Round: ${t.round || r.round}`,
      `- Your part: ${t.kind}`,
      `- Plugin root: ${PLUGIN_DIR}`,
      `- Workspace: ${ctx.solutionDir}`,
      ...(r.hand_in ? [`- Fingerprint of the hand-in: ${r.hand_in}`] : []),
      ...(r.brief ? [`- The orchestrator's brief: ${r.brief}`] : []),
      ...(t.report ? [`- Save your report as: ${t.report}`] : []),
      ...(r.dispatch && r.dispatch.agent === t.agent && r.dispatch.sent_back ? [`- This work was sent back ${r.dispatch.sent_back} time(s).`] : []),
      '',
      '## What of your instructions applies now',
      '',
      `Read the section for stage "${r.stage}" in skills/workshop-rules/reference/stages.md, not the sections of other stages.${importing(ctx.state) ? '' : ' skills/workshop-rules/reference/import.md is not for you now.'}`,
      ...(skip.length ? ['These sections of your own instructions are for another situation. Skip them:', ...skip.map((x) => `- ${x}`)] : ['Every section of your own instructions applies.']),
      '',
      '## The step, as the orchestrator gave it to the Project Manager',
      '',
      r.instruction,
      '',
    ];
    const file = path.join(ctx.solutionDir, rel);
    const text = lines.join('\n');
    let same = false;
    try { same = fs.readFileSync(file, 'utf8') === text; } catch { /* not written yet */ }
    if (!same) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); }
    r.tasks.push({ agent: t.agent, kind: t.kind, file: rel, message: `Your task is written by the orchestrator in ${path.join(ctx.solutionDir, rel)}. Read it and do what it says.` });
  }
  r.instruction += `\nThe task message of each agent is written, and is the only thing you give it:\n${r.tasks.map((t) => `  ${t.agent}: "${t.message}"`).join('\n')}`;
  return r;
}
export function nextStepOf(ctx) {
  const changed = untouchedDiff(ctx);
  if (changed.length) { changeSeen(ctx, changed); return { stage: null, action: 'files-changed', changed, instruction: untouchedMessage(ctx, changed) }; }
  const open = firstOpenStage(ctx.rootDir, ctx.solutionDir, ctx.state);
  const tk = takeoverStanding(ctx.rootDir).active;
  const toKeep = unendorsedStages(ctx.state);
  // What was confirmed for the user while they were away is theirs to keep
  // or reopen, and they are shown it before anything else goes on.
  const keepNote = !tk && toKeep.length ? `\n${toKeep.length} phase(s) of ${ctx.slug} were confirmed for the user during a takeover, or taken from a record the orchestrator did not sign, and wait for their word: ${toKeep.join(', ')}. Show them what was decided while they were away first (takeover report writes the page), riskiest first. For each phase they say keep or reopen, in their own words: endorse ${ctx.slug} <stage> --by <name> --words "<their reply>" (endorse ${ctx.slug} --all ... when they keep everything), or reopen ${ctx.slug} <stage> --reason "..." --by <name> --words "<their reply>". Nothing is exported until every one is kept.` : '';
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
export function releaseNote(ctx) {
  return ` This build replaces a release the user confirmed before, kept in ${path.basename(ctx.rootDir)}/${ctx.slug}/${LOCKS_DIRNAME}/build/files/. People may be working with that release: data it created must survive. Tell the Software Engineer and the QA Engineer: the new release is reached from the old one by migrations, and the QA Engineer proves the upgrade on a database the old release made.`;
}
export function nextStep(ctx, open, stage, st, base, tk = null) {
  if (open.reason === 'drift') return { ...base, action: 'drift', instruction: driftMessage(ctx, stage.id) };
  if (open.reason === 'system-changed') return { ...base, action: 'design-system-changed', instruction: `${systemChangedMessage(ctx)}\nTell the user in plain words what changed and what each choice costs, ask which they want, and end your turn.` };
  const build = stage.id === 'build';
  const release = build && ctx.state.releases ? releaseNote(ctx) : '';
  if (open.reason === 'upstream-changed' || st.status === 'pending' || st.status === 'stale' || st.status === 'confirmed') {
    const rerun = st.status !== 'pending';
    const because = rerun ? runsBecause(ctx, stage.id) : '';
    return { ...base, action: 'begin', rerun, instruction: `Run: begin ${ctx.slug} ${stage.id}\n${build ? 'Then run next again: the build runs in sprints, one slice at a time.' : `Then dispatch ${makerLine(stage)}.`}${rerun ? (because || ' This is a rerun after an upstream change: the maker rechecks its earlier work against what changed upstream and updates it.') : ''}${importNote(ctx, stage)}${release}` };
  }
  if (st.status === 'in_progress') {
    const board = build ? sprintBoard(ctx) : null;
    if (board && board.current) return sprintStep(ctx, board, base, release);
    const failure = st.last_failure && st.last_failure.round === st.round - 1 ? ` Give it the audit reports of the failed round and have it answer every finding: ${(st.last_failure.reports || [st.last_failure.report]).join(', ')}.` : '';
    const reopened = st.reopened && !st.audits.length && st.round > 1 ? ` Reason it was reopened: ${st.reopened.reason}` : '';
    if (stage.id === 'spec' && !importing(ctx.state)) return specStep(ctx, stage, st, base, tk, `${failure}${reopened}${runsBecause(ctx, stage.id)}`);
    const steps = stepBoard(ctx, stage.id);
    const dispatch = dispatchOf(build ? 'builder' : stage.maker, st.fails || 0);
    if (steps.rows.length) {
      const early = beforeSteps(ctx, stage.id);
      if (early.length) return { ...base, action: 'work', dispatch, before_steps: early, instruction: beforeStepsLine(ctx, stage, early) };
    }
    if (steps.current) return designStep(ctx, stage, steps, base);
    // After the last step: the files of the phase that are still missing are
    // named, and when none is, the phase is handed in.
    const lacking = steps.rows.length ? [...new Set([...requiredFiles(ctx.solutionDir, stage), ...(AFTER_STEPS[stage.id] || [])])].filter((rel) => !exists(path.join(ctx.solutionDir, rel))) : [];
    if (steps.rows.length && !lacking.length && !failure && !reopened) return { ...base, action: 'work', dispatch, instruction: `All ${steps.rows.length} steps of the design system in this phase are confirmed, and every file the phase must hold is there. Run: submit ${ctx.slug} ${stage.id}\nIf it refuses, give the ${roleTitle(stage.maker)} the refusal word for word, and run next again when it reports done.` };
    const stepsDone = steps.rows.length ? ` All ${steps.rows.length} steps of the design system in this phase are confirmed. The ${roleTitle(stage.maker)} now finishes the other files of the phase ("After the steps are confirmed" in its instructions)${lacking.length ? `: still missing ${lacking.join(', ')}` : ''}.` : '';
    if (build && !failure && !reopened) return { ...base, action: 'work', dispatch, instruction: `Every sprint has passed (${board.passed} of ${board.total}). Run: submit ${ctx.slug} build\nThe orchestrator then writes the generated files, reads the interface code against the design system and runs the tests itself in a clean copy (when it says MORE TO RUN, run: prove ${ctx.slug}). Every auditor of the phase then checks the whole product once. If submit refuses (the release guide, a generated file), dispatch the ${who('builder')} for exactly that, then submit again.${release}` };
    return { ...base, action: 'work', dispatch, instruction: `Dispatch ${makerLine(stage)} for stage "${stage.id}".${stepsDone}${dispatchLine(dispatch)}${failure}${reopened}${runsBecause(ctx, stage.id)}${importNote(ctx, stage)}${release}\nWhen ${makersOf(stage).length > 1 ? 'they report' : 'it reports'} done, run: submit ${ctx.slug} ${stage.id}${stage.auditors.length ? '' : ' (the orchestrator then checks the survey itself, by running the product\'s own commands)'}` };
  }
  if (st.status === 'submitted') {
    const allWaiting = stage.auditors.filter((name) => !st.audits.some((a) => a.agent === name && a.digest === st.digest));
    // The Senior Software Engineer reads the tests the QA Engineer wrote, so it waits for the QA Engineer's verdict.
    const later = build && allWaiting.includes('tester') ? allWaiting.filter((name) => name === 'code-reviewer') : [];
    const waiting = allWaiting.filter((name) => !later.includes(name));
    const carried = st.audits.filter((a) => a.digest === st.digest && a.carried_from).map((a) => a.agent);
    const proof = build && runProofProblems(ctx, st.digest).length ? `First run: prove ${ctx.slug} (the orchestrator runs the tests itself, in a clean copy, reads the result of every test and opens every place of the product; when it says MORE TO RUN, run it again; when it says FAILED, the ${roleTitle('tester')} or the ${roleTitle('builder')} corrects what it names). ` : '';
    const brief = briefRel(stage.id, st.round);
    return { ...base, action: 'audit', waiting, later, carried, hand_in: handInMark(st.digest), brief, instruction: `${proof}Dispatch a fresh auditor for each of: ${whoAll(waiting)}.${later.length ? ` The ${roleTitle('code-reviewer')} is dispatched after the ${roleTitle('tester')}'s verdict is recorded, because it reviews the tests the ${roleTitle('tester')} writes: run next again then.` : ''} Give each the round (${st.round}), the fingerprint of this hand-in (${handInMark(st.digest)}) and the orchestrator's brief, ${brief}.${build ? ' Each checks the whole product, not one slice.' : ''}${carried.length ? ` (${carried.join(', ')} passed the round before and ${carried.length > 1 ? 'are' : 'is'} not dispatched again.)` : ''} Record every verdict, whatever the others said, with: audit ${ctx.slug} ${stage.id} --agent <name> --report reports/<file> (the verdict and the counts are read from the report; the first verdict an auditor gives in a round stands)` };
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
  if (tk) return { ...base, action: 'confirm-for-user', audits: st.audits, minor_findings: minors, gaps_left: st.gaps_left || [], review_page: page, instruction: `${stage.auditors.length ? 'Audits passed' : 'The orchestrator\'s own checks passed'} for ${phaseName(stage.id)} (stage "${stage.id}"). ${tk.by} is away and you stand in for them, so do not wait. Before you confirm for them, reread three things: the goal in the spec; what they wrote (${path.basename(ctx.rootDir)}/${WORDS_DIRNAME}/, ${ctx.slug}/notes/); and every audit report of this round (${[...new Set(st.audits.map((a) => a.report))].join(', ') || 'none'}), the minor findings included. Then write why they would say yes to this phase as it stands, and run: confirm ${ctx.slug} ${stage.id} --for-user --why "<the reason, in full sentences they will read>". If what you reread shows they would not say yes, do not confirm: save what you found in notes/, run begin again and have the maker rework it. If you cannot tell, leave the phase unconfirmed and say so in the report.${travel}` };
  // What the user is told is composed here, from the record: the Project
  // Manager posts it as it is, so nothing of its own stands between the
  // checked work and the person.
  const message = confirmMessage(ctx, stage, st, { page, minors, settled, stepWhys });
  return { ...base, action: 'confirm', audits: st.audits, minor_findings: minors, gaps_left: st.gaps_left || [], review_page: page, message, instruction: `${stage.auditors.length ? 'Audits passed' : 'The orchestrator\'s own checks passed'}.${page ? '' : ` Write the review page first (review ${ctx.slug} ${stage.id}) and run next again.`} Post the message below to the user as it is, in their language, adding nothing of your own, and end your turn. After they reply with a clear yes, run: confirm ${ctx.slug} ${stage.id} --by <name> --words "<their reply, word for word>". Words they did not write are refused. If they comment or ask for a change instead, save their words in notes/, run begin again and have the maker rework from their words.\n----\n${message}\n----` };
}
// The one step of the design system that is due: build it, check it, or decide on it.
export function designStep(ctx, stage, steps, base) {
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
export const makerLine = (stage) => (makersOf(stage).length > 1 ? `the makers, one after the other: ${whoAll(makersOf(stage))}` : `the maker, ${who(stage.maker)}`);
// What every agent of an import step is told.
export function importNote(ctx, stage) {
  if (!importing(ctx.state)) return '';
  return ` This is an import: tell every agent that it records the product as it is today and changes no file of it${stage.id === NET_STEP ? ` (the QA Engineer adds tests in ${netPath(ctx.solutionDir) || 'the folder the survey names'}/ and nowhere else)` : ''}. Every fact read from the code names its file and line; odd behaviour is listed as "intended or bug?" and never fixed here.`;
}
// The one step of the sprint that is due: build the slice, or check it.
export function sprintStep(ctx, board, base, release) {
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
// Phase 1, one move at a time. What comes next is read from the files and
// the record, never from what anyone says was done: the Business Analyst
// writes, a Domain Expert reads the draft, the user is asked once, each answer
// is recorded from their reply, the Business Analyst works the answers in,
// and only then is the phase handed in.
export function specStep(ctx, stage, st, base, tk, why) {
  const mtime = (file) => { try { return fs.statSync(file).mtimeMs; } catch { return 0; } };
  const notesDir = path.join(ctx.solutionDir, 'notes');
  const newestNote = Math.max(0, ...(exists(notesDir) ? fs.readdirSync(notesDir) : []).filter((f) => f.endsWith('.md')).map((f) => mtime(path.join(notesDir, f))));
  const lastMove = Math.max(0, ...(ctx.state.history || []).filter((h) => h.stage === 'spec' && ['began', 'reopened', 'audit-fail', 'audit-upstream'].includes(h.event)).map((h) => Date.parse(h.at) || 0));
  const report = `reports/spec/${stage.maker}-r${st.round}.md`;
  const wrote = mtime(path.join(ctx.solutionDir, report));
  const dispatch = dispatchOf(stage.maker, st.fails || 0);
  let spec = null;
  try { spec = loadSpec(ctx.solutionDir); } catch { /* not written yet */ }
  const asked = ctx.state.asked || {};
  const open = spec ? PT.questionsOf(spec).filter((q) => !q.answer && !takeoverMark(((spec.open_questions || []).find((x) => x && x.id === q.id) || {}).takeover)) : [];
  const answered = spec ? PT.questionsOf(spec).filter((q) => q.answer && asked[q.id] && asked[q.id].answer && Date.parse(asked[q.id].answer.at) > wrote) : [];
  // The Business Analyst has not worked since something changed: the phase began, an audit failed, the user wrote.
  if (!wrote || answered.length || wrote < lastMove - 1000 || wrote < newestNote - 1000) {
    const worked = answered.length ? ` The user answered ${answered.map((q) => q.id).join(', ')} (notes/answers.md): it works each answer into the model and marks what follows from it with those words.` : wrote && wrote < newestNote - 1000 ? ' The user wrote since it last worked (notes/): it works what they said into the model.' : '';
    return { ...base, action: 'work', dispatch, instruction: `Dispatch ${makerLine(stage)} for stage "spec".${dispatchLine(dispatch)}${why}${worked}\nWhen it reports done, run next again: it says whether the user is asked first, or the phase is handed in.` };
  }
  const unput = open.filter((q) => !(asked[q.id] && asked[q.id].digest === q.digest));
  if (open.length && tk) return { ...base, action: 'work', dispatch, instruction: `${open.length} question(s) of the spec are open (${open.map((q) => q.id).join(', ')}), and ${tk.by} is away. Decide each for them, unless it is about a subject they kept for themselves: write on the question in spec.json "takeover": { "n": ${tk.n}, "kind": "${TAKEOVER_KINDS.join('" | "')}", "why": "<why they would agree>" } and work the choice into the model as proposed. A question about a subject they kept stays open, and this phase waits for them. Then run next again.` };
  if (unput.length) {
    const draft = Object.keys(asked).length ? null : draftReadProblem(ctx);
    if (draft) return { ...base, action: 'draft-read', instruction: `${draft}\nThen run next again.` };
    return { ...base, action: 'ask', questions: unput.map((q) => q.id), instruction: `Run: ask ${ctx.slug}\nIt prints the one message that asks the user. Post it as it is, in their language, and end your turn. Add nothing to it and take nothing out.` };
  }
  if (open.length) return { ...base, action: 'answers', questions: open.map((q) => q.id), instruction: `The user was asked ${open.map((q) => q.id).join(', ')} and has not answered ${open.length === 1 ? 'it' : 'all of them'} on record. When they have replied: run messages to find the number of their reply, then for each question it answers: answer ${ctx.slug} <Q-id> --by <name> --message <number> when the whole message answers it, or --words "<the whole sentence of theirs that answers it>" (add --passed when they left the choice to the team). What else they wrote about the product goes into a note: quote ${ctx.slug} --message <number> --to notes/<file>.md. A question they did not answer is asked again, by itself, in one line. Then run next again.` };
  return { ...base, action: 'work', dispatch, instruction: `The ${roleTitle(stage.maker)} has worked in everything on record, and no question waits for the user. Run: submit ${ctx.slug} spec\nIf it refuses, give the ${roleTitle(stage.maker)} the refusal word for word, and run next again when it reports done.` };
}
// Auditors whose check is a run, not a read: they audit every round, also
// after they passed, because any change to the work can change the result.
export const ALWAYS_REAUDIT = new Set(FACTS.ALWAYS_REAUDIT);
export function damagedMessage(rootDir, slug, e) {
  if (e instanceof NotTheSaved) return e.message;
  if (e instanceof OtherVersion) {
    const file = String(e.message).split(' was written by')[0];
    if (!slug && /state\.json$/.test(file)) { slug = path.basename(path.dirname(file)); rootDir = path.dirname(path.dirname(file)); }
  }
  if (e instanceof OtherVersion) return `${slug || 'This product'} was made with another version of Atelier, and this version does not carry such a product on: its records in ${path.basename(rootDir || ROOT_DIRNAME)}/${slug || '<slug>'}/ are left as they are and are not read. To work on the product, record its code as it is today: import ${slug || '<slug>'} --name "<its name>" (the old records are set aside, whole). Tell the user.`;
  const file = String(e.message).split(' was changed by')[0].split(' cannot be read')[0].split(' is not a workshop')[0];
  if (/state\.json$/.test(file)) { if (!slug) slug = path.basename(path.dirname(file)); rootDir = path.dirname(path.dirname(file)); noteRefused(rootDir, path.dirname(file)); }
  const name = slug || 'a product';
  const way = `The orchestrator puts back the newest record it signed itself, the one from before the last command or the last save, with: restore ${slug || '<slug>'} state`;
  if (e instanceof Tampered) return `The progress record of ${name} was changed by something other than the orchestrator (${file}): its signature does not hold. Nothing goes on from a record nobody can vouch for. Tell the user. ${way}. If newer work was pulled in by hand, run: sync. If the user says the record is right as it stands, they are shown what differs first: accept-state ${slug || '<slug>'}. Its files stay closed until then, and the other products are not affected.`;
  return `The progress record of ${name} is damaged: ${e.message}. ${way}. Tell the user. Its files stay closed until then, and the other products are not affected.`;
}
export function printNext(r) {
  if (r.stage) console.log(`${r.word === 'import step' ? 'Import step' : 'Phase'} ${r.phase} of ${r.of}: ${r.title} (stage "${r.stage}"; model steps ${r.framework_steps})`);
  if (r.sprint) console.log(`Sprint: ${r.sprint.n} of ${r.sprint.total}, slice ${r.sprint.id}${r.sprint.name ? ` "${r.sprint.name}"` : ''}, round ${r.sprint.round}`);
  console.log(`Action: ${r.action}`);
  console.log(r.instruction);
}
export function formatCheck(result) {
  const lines = [];
  const s = result.stats || {};
  if (s.steps !== undefined) lines.push(`Spec v${s.version}: ${s.entities} entities, ${s.workflows} workflows, ${s.steps} steps, ${s.rules} rules, ${s.events} events, ${s.records} records, ${s.exceptions} exceptions, ${s.actors} actors, ${s.outcomes} outcomes.`);
  lines.push(result.ok ? 'No gaps block this spec.' : `${result.errors.length} gap(s) in the model and ${result.blockers.length} point(s) only the user can settle must be closed.`);
  for (const e of result.errors) lines.push(`GAP      ${e.where}: ${e.message}`);
  for (const b of result.blockers) lines.push(`ASK USER ${b.where}: ${b.message}`);
  for (const w of result.warnings) lines.push(`WARNING  ${w.where}: ${w.message}`);
  return lines.join('\n');
}
export const DESIGN_SYSTEM_TEMPLATE = {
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
