// The build in sprints: the board, the checks of a slice, the plan.
import fs from 'node:fs';
import path from 'node:path';
import { BREAKS_HELP, checkBreaks } from '../breaks.mjs';
import { secretLines } from '../editions.mjs';
import {
  currentDigest, exists, isInside, loadBuildPlan, readAuditReport, readJson, roleTitle, saveState, SPRINT_CHECKERS, stageIndex, whatElseProblem, who,
  whoAll,
} from '../lib.mjs';
import { writeBrief } from './brief.mjs';
import { MAX_ROUNDS_BEFORE_ESCALATION, MIN_REPORT_BYTES, now, refuse } from './core.mjs';
import { conformSource, listed, placesOf } from './handin.mjs';
import { writeReview } from './pages.mjs';
import { extensionsProblems, syncRunFolder } from './product.mjs';
import { brokenLine, proveBudget, sprintRun } from './proof.mjs';
import { counted, keepReport, log, ranAgent, ranCheck, requireCurrent, requireStage } from './record.mjs';
import { countGaps, formatGaps, handInMark, placesUpTo, readRunOf, reopenFrom, rerunLine, sprintLeft, testsReviewProblem, traceReport } from './rerun.mjs';
import { SECRET_HELP, buildSecrets, checkpoint } from './saving.mjs';
import { conforms, writeGenerated } from './system.mjs';
import { requireStandards } from './versions.mjs';
import { registerQuestions, requireWriter } from './words.mjs';

// ---------- sprints ----------
// Development and Testing runs in sprints, one per slice of the confirmed
// build plan, in the plan's order. The Software Engineer builds one slice,
// the QA Engineer and the Senior Software Engineer check it, and a fail is
// fixed before the next slice starts. The user gets a note after every sprint
// and confirms nothing until the last one has passed and every auditor of the
// phase has checked the whole product.

export const sprintDir = (id) => `reports/build/sprints/${id}`;
export function sprintBoard(ctx) {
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
export const sprintLabel = (b, row) => `Sprint ${row.n} of ${b.total} (slice ${row.id}${row.name ? ` "${row.name}"` : ''})`;
export function sprintRecord(ctx, id) {
  const st = ctx.state.stages.build;
  if (!st.sprints || typeof st.sprints !== 'object') st.sprints = {};
  if (!st.sprints[id]) st.sprints[id] = { status: 'pending', round: 0, checks: [] };
  return st.sprints[id];
}
// What a slice must show before it passes: its system rules, transitions and
// exceptions in code and in tests, and for the QA Engineer a proving test each.
export function sliceDuties(ctx, row) {
  const trace = traceReport(ctx);
  const mine = new Set(row.covers);
  const gaps = Object.fromEntries(Object.entries(trace.gaps.build).filter(([name]) => name !== 'messages_not_in_code').map(([name, list]) => [name, list.filter((id) => mine.has(id))]));
  return { gaps, mustProve: trace.must_prove.filter((id) => mine.has(id)) };
}
export function requireSprint(ctx, verb) {
  requireCurrent(ctx, 'build', verb);
  const st = ctx.state.stages.build;
  if (st.status !== 'in_progress') refuse(`Stage "build" is ${st.status.replace('_', ' ')}. Sprints run while it is in progress.`);
  const board = sprintBoard(ctx);
  if (!board.total) refuse('The confirmed build plan lists no slice, so there is no sprint to run.');
  if (!board.current) refuse(`Every sprint has passed. Run: submit ${ctx.slug} build`);
  return { st, board, row: board.current };
}
export function sprintSubmit(ctx) {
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
  requireWriter(ctx, report, 'builder');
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
export function sprintCheck(ctx, opt) {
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
  const ran = requireWriter(ctx, reportRel, agent);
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
  ranAgent(ctx, 'build', agent, 'checker', { where: row.id, round: rec.round, ...ran, ...counted(verdict, counts) });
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
