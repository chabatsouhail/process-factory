// The commands that move a phase: begin, hand-in, audit, confirmation, change.
import fs from 'node:fs';
import path from 'node:path';
import { browserProblem } from '../checks.mjs';
import * as D from '../design.mjs';
import { secretLines } from '../editions.mjs';
import * as G from '../guidebook.mjs';
import {
  asTyped, chainOf, currentDigest, DESIGN_PHASES, DIRECTION_STAGE, exists, firstOpenStage, hasList, idsOf, IMPORT_STEPS, importing, interfaceAnswers,
  isInside, latestVersion, LEAD_ROLE, listFiles, loadBuildPlan, makersOf, MESSAGE_TEXTS, notApplicableFile, partOfStage, phaseListFile, phaseName,
  phaseWord, readAuditReport, readPhaseList, readSurvey, readTurn, requiredFiles, roleTitle, saveState, sha256, specTestsDigest, SPRINT_CHECKERS,
  STAGE_IDS, stageIndex, stageValidity, SYSTEM_PARTS, TAKEOVER_TOUCHES, USER_ROLE, VISUAL_STAGE, WHAT_ELSE, whatElseProblem, who, whoAll, writeFileAtomic,
  writeJson,
} from '../lib.mjs';
import * as PT from '../points.mjs';
import { checkSpec, renderSpec, TAKEOVER_KINDS, takeoverMark } from '../spec.mjs';
import { Refusal, live } from './base.mjs';
import { REWORK_RULE, listHelp, reworkAuditProblems, reworkProblems, writeBrief } from './brief.mjs';
import {
  CHANGE_LABEL, MAX_ROUNDS_BEFORE_ESCALATION, MIN_DEPLOY_GUIDE_CHARS, MIN_REASON_CHARS, MIN_REPORT_BYTES, MIN_WHY_CHARS, PROTOTYPE_OVERLAY, context, now,
  refuse,
} from './core.mjs';
import { browserNote, conformSource, gapsLeft, listed } from './handin.mjs';
import { ALWAYS_REAUDIT, answerSpecQuestion, formatCheck, nextAction, printNext, releaseNote } from './next.mjs';
import { editionProblems, guideBook, guideGate, guideHint, guideMarks, guidebookOn, writeReview } from './pages.mjs';
import { completeImport, createSolution, extensionsProblems, importGates, requireUntouched, syncRunFolder } from './product.mjs';
import { prove, releaseRun, runProofProblems } from './proof.mjs';
import { counted, driftMessage, keepReport, loadSpec, lockedFiles, log, ranAgent, ranCheck, requireCurrent, requireStage, systemChangedMessage } from './record.mjs';
import {
  TEST_READERS, countGaps, formatGaps, handInChecks, handInMark, helpQuoteProblems, keptSprints, leftToReview, loadTexts, reopenFrom, rerunLine, settleChange, settleTests,
  stageChange, testsReviewProblem, traceReport,
} from './rerun.mjs';
import { SECRET_HELP, buildSecrets, checkpoint, saveWork, sealFiles } from './saving.mjs';
import { sprintBoard, sprintCheck, sprintLabel, sprintSubmit } from './sprints.mjs';
import { conforms, solutionModel, stepBoard, stepChecked, stepDecide, stepReopen, stepSubmit, stepsApplying, stepsProblems, writeGenerated } from './system.mjs';
import { forUser, formNote, requireTakeover, takeoverEntry, takeoverMarkProblems, touchesOf } from './takeover.mjs';
import {
  planStandards, publishSystem, requireHooks, requireStandards, requireSystemBase, requireUserWords, seedPart, validateBuildPlan, validateDirection,
  validateVisual,
} from './versions.mjs';
import {
  QUESTION_CHECKER, answersProblems, checkSettled, composeAsk, notesHelp, notesProblems, openQuestions, proposalLine, questionsNote, quoted, ranWriting,
  registerQuestions, requireWriter, writeNote,
} from './words.mjs';

export const commandsPhases = {
  // The one message that puts everything the user is asked in the chat.
  ask({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    if (!ctx.state) refuse('Usage: ask <slug>');
    const turn = readTurn(ctx.rootDir);
    const m = composeAsk(ctx);
    if (!m.put.length && !m.raised.length && !(m.inSpec && !Object.keys(ctx.state.asked || {}).length)) { console.log(`Nothing waits to be put to the user of ${ctx.slug} in the chat.`); return; }
    const asked = (ctx.state.asked ||= {});
    const at = now();
    const fresh = m.put.filter((x) => !asked[x.key] || asked[x.key].digest !== x.digest);
    for (const x of fresh) asked[x.key] = { digest: x.digest, turn, at };
    if (m.inSpec && !asked.understood) asked.understood = { digest: sha256(String(loadSpec(ctx.solutionDir).understood || '')).slice(0, 8), turn, at };
    for (const q of m.raised) if (!q.put) q.put = { turn, at };
    log(ctx.state, 'asked', m.inSpec ? 'spec' : null, `${m.put.length} question(s) of the spec, ${m.raised.length} from reports`);
    saveState(ctx.solutionDir, ctx.state);
    checkpoint(ctx, 'the questions for the user written');
    if (opt.json) { console.log(JSON.stringify({ text: m.text, questions: m.put.map((x) => x.key), raised: m.raised.map((q) => q.id) }, null, 2)); return; }
    console.log(`Post this to the user as it is, in their language, adding nothing and leaving nothing out, then end your turn. It is the only message that asks them anything until they answer.\n\n----- message for the user -----\n${m.text}\n----- end of the message -----\n`);
    console.log(`When they answer: copy their message into the notes (quote ${ctx.slug} --message <n> --to notes/<file>.md), and record the answer to each question from it${m.put.length ? `: answer ${ctx.slug} <${m.put.map((x) => x.key).join(' | ')}> --by <name> --words "<the whole sentence of theirs that answers it>"` : ''}${m.raised.length ? `${m.put.length ? '; and' : ':'} answer ${ctx.slug} <${m.raised.map((q) => q.id).join(' | ')}> --by <name> --words "..."` : ''}. A question they leave to the team: add --passed. One they did not answer stays open: it goes out again with the next "ask".`);
  },

  init({ pos, opt }) {
    const slug = pos[0];
    if (!slug || !/^[a-z0-9][a-z0-9-]*$/.test(slug)) refuse('Usage: init <slug> --name "Solution name". The slug uses lowercase letters, digits and hyphens.');
    const made = createSolution(opt, slug, null);
    checkpoint(made.ctx, 'solution created');
    console.log(`Created ${path.relative(process.cwd(), made.ctx.solutionDir) || made.ctx.solutionDir}`);
    made.lines.forEach((l) => console.log(l));
    const eyes = browserNote();
    if (eyes) console.log(`${eyes} Tell the user now.`);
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
    const stage = requireStage(ctx, pos[1]);
    requireCurrent(ctx, stage.id, 'begin');
    // From here on the orchestrator opens the screens itself: better to stop
    // before the work than at its hand-in.
    if (['prototype', 'build'].includes(stage.id) && conforms(ctx) && interfaceAnswers(ctx.solutionDir).read_as === 'browser' && browserProblem()) refuse(`${phaseName(stage.id)} cannot begin on this machine: ${browserProblem()} The orchestrator opens every screen itself in this phase, at the sizes of the users' devices, and nobody's word stands in for that. Nothing was started or lost. Tell the user.`);
    const st = ctx.state.stages[stage.id];
    if (st.status === 'pending' || st.status === 'stale' || st.status === 'confirmed') st.round += 1;
    else if (st.status === 'submitted' || st.status === 'ready') st.round += 1;
    const seeded = partOfStage(stage.id) ? seedPart(ctx, partOfStage(stage.id)) : '';
    const was = st.status;
    // A round that starts for any reason but a failed audit (the user brought
    // something new, something before it changed) starts the count again.
    if (was !== 'in_progress') st.fails = 0;
    // A new run of the build, after something before it changed, runs every
    // sprint again. A build that is only reworked keeps the sprints it passed.
    if (stage.id === 'build' && ['pending', 'stale', 'confirmed'].includes(was)) st.sprints = keptSprints(ctx, st);
    st.status = 'in_progress';
    st.audits = [];
    st.carry = null;
    st.ready_turn = null;
    st.confirmed = null;
    log(ctx.state, 'began', stage.id, `round ${st.round}${was === 'stale' ? ', rerun after an upstream change' : ''}${typeof opt.reason === 'string' ? ': ' + opt.reason : ''}`);
    saveState(ctx.solutionDir, ctx.state);
    checkpoint(ctx, `${phaseWord(stage.id)} ${stageIndex(stage.id) + 1} ${stage.id} started, round ${st.round}`);
    if (importing(ctx.state)) requireUntouched(ctx, stage.id);
    console.log(`${phaseName(stage.id)} (stage "${stage.id}") is in progress, round ${st.round}. Maker${makersOf(stage).length > 1 ? 's' : ''}: ${whoAll(makersOf(stage))}.${stage.id === 'build' ? '' : ` When the work is done: submit ${ctx.slug} ${stage.id}`}`);
    if (stage.id === 'build') {
      const board = sprintBoard(ctx);
      const stand = board.rows.filter((r) => r.status === 'passed').length;
      if (stand && board.current) console.log(`${stand} of ${board.total} sprint(s) stand from the build before: their slices cover nothing that changed. The whole product is still audited once at the end, and every rule is proven again by the QA Engineer's run.`);
      console.log(board.current
        ? `It runs in ${board.total} sprint(s), one per slice of the build plan, in the plan's order. Each sprint: the ${roleTitle('builder')} builds one slice, the ${SPRINT_CHECKERS.map(roleTitle).join(' and the ')} check it, a fail is fixed before the next slice, and the user gets a short note. Run: next ${ctx.slug}`
        : board.total ? `Every sprint of this build stands from before. The ${roleTitle('builder')} makes the change, then: submit ${ctx.slug} build` : `No slice of the build plan needs building. The ${roleTitle('builder')} makes the change, then: submit ${ctx.slug} build`);
    }
    if (seeded) console.log(seeded);
    const steps = stepsApplying(ctx, stage.id);
    if (steps.length) console.log(`The design system is built here in ${steps.length} step(s): ${steps.map((x) => `${x.n} ${x.title}`).join(', ')}. Each is handed in, checked by the orchestrator and by the ${roleTitle('design-auditor')}, and confirmed by you, the ${LEAD_ROLE}, before the next opens. Run: next ${ctx.slug}`);
    if (stage.id === 'build' && ctx.state.releases) console.log(releaseNote(ctx));
    if ((st.fails || 0) >= MAX_ROUNDS_BEFORE_ESCALATION) console.log(`Note: the auditors sent this stage back ${st.fails} times in a row. Tell the user plainly why it keeps coming back before going on.`);
  },

  submit({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    const stage = requireStage(ctx, pos[1]);
    requireCurrent(ctx, stage.id, 'be submitted');
    const st = ctx.state.stages[stage.id];
    if (st.status !== 'in_progress') refuse(`Stage "${stage.id}" is ${st.status}. Run "begin ${ctx.slug} ${stage.id}" before submitting work.`);
    live.dryRun = Boolean(opt.dry);
    // What code derives is written by code, at every hand-in.
    const wroteNow = stage.id === 'prototype' ? writeGenerated(ctx, 'prototype') : [];
    // The tasks are data, and the document people read is written from them.
    if (stage.id === 'tasks' && guidebookOn(ctx)) {
      guideGate(ctx, 'tasks');
      writeFileAtomic(path.join(ctx.solutionDir, G.TASKS_DOC), G.renderTasksDoc(loadSpec(ctx.solutionDir), G.readTasks(ctx.solutionDir).tasks));
    }
    const missing = requiredFiles(ctx.solutionDir, stage).filter((rel) => !exists(path.join(ctx.solutionDir, rel)));
    // A phase that builds the design system is handed in when its steps
    // stand: what the orchestrator writes at the last step is not asked for before.
    if (D.stepsOf(stage.id).length && !importing(ctx.state)) {
      const open = stepsProblems(ctx, stage.id);
      if (open.length) refuse(`${phaseName(stage.id)} is not ready:\n- ${open.join('\n- ')}`);
    }
    if (missing.length) refuse(`Stage "${stage.id}" is not complete. Missing: ${missing.join(', ')}.${formNote(ctx, stage.id)}`);
    if (DESIGN_PHASES[stage.id] && !interfaceAnswers(ctx.solutionDir).phases[stage.id].applies) {
      const rel = notApplicableFile(stage.id);
      if (fs.readFileSync(path.join(ctx.solutionDir, rel), 'utf8').trim().length < MIN_WHY_CHARS) refuse(`${rel} is only a stub. It says, for the user who confirms this phase, why its question does not apply to this product ("${DESIGN_PHASES[stage.id].question}") and what the next phases work from instead.`);
    }
    // The phase's own list: what this product needs from the phase, held as
    // strictly as any file the orchestrator names itself.
    if (hasList(ctx.solutionDir, stage.id)) {
      const list = readPhaseList(ctx.solutionDir, stage.id);
      if (list.problems.length) refuse(`The list of what ${ctx.slug} needs from "${stage.id}" does not hold:\n- ${list.problems.join('\n- ')}\n${listHelp(stage.id)}`);
    }
    // Every maker's report says what else this product needs.
    const makerReports = makersOf(stage).map((maker) => `reports/${stage.id}/${maker}-r${st.round}.md`).filter((rel) => exists(path.join(ctx.solutionDir, rel)));
    if (!makerReports.length && STAGE_IDS.includes(stage.id) && stage.id !== 'build') refuse(`Stage "${stage.id}" cannot be handed in without its maker's report, reports/${stage.id}/${makersOf(stage)[0]}-r${st.round}.md: what was made, the decisions with their reasons, and the section "## ${WHAT_ELSE}".`);
    for (const rel of makerReports) {
      requireWriter(ctx, rel, path.basename(rel).replace(/-r\d+\.md$/, ''));
      const lacking = whatElseProblem(fs.readFileSync(path.join(ctx.solutionDir, rel), 'utf8'));
      if (lacking) refuse(`Report ${rel} is not complete: ${lacking}`);
    }
    const notes = [];
    let proveAfter = false;
    const misquoted = notesProblems(ctx);
    if (misquoted.length) refuse(`The notes of ${ctx.slug} give words as the user's that the user did not write, so nothing can be built on them:\n- ${misquoted.slice(0, 20).join('\n- ')}${misquoted.length > 20 ? `\n- and ${misquoted.length - 20} more` : ''}\n${notesHelp(ctx.rootDir)}`);
    if (importing(ctx.state)) importGates(ctx, stage, notes);
    if (stage.id === 'spec' || stage.id === 'process-found') {
      const result = checkSpec(loadSpec(ctx.solutionDir));
      ranCheck(ctx, stage.id, 'gaps in the spec', result.errors.length + result.blockers.length);
      if (!result.ok) refuse(`The spec has gaps, so it cannot go to audit. Close model gaps from the user's notes, and put every ASK USER point to the user.\n${formatCheck(result)}`);
      const spec = loadSpec(ctx.solutionDir);
      // What was read from the code of an imported product stands as found
      // until a change touches it. From then on it says what the user wants,
      // so it is marked like every other statement: their words, or a proposal.
      if (ctx.state.imported && st.previous) {
        const diff = stageChange(ctx, 'spec');
        const touched = new Set(diff ? diff.ids : []);
        const still = PT.pointsOf(spec).filter((p) => touched.has(p.id) && p.item && p.item.origin === 'code').map((p) => `${p.key}: this change touches it, and it is still marked as read from the code. It now says what the user wants: mark where it comes from ("from"), and take "origin": "code" and its evidence away.`);
        if (still.length) refuse(`The spec cannot go to audit:\n${listed(still)}\n${PT.POINTS_HELP}`);
      }
      // A question is answered by words the user wrote after it was put to them.
      const early = answersProblems(ctx, spec);
      if (early.length) refuse(`The spec cannot go to audit:\n${listed(early)}`);
      fs.writeFileSync(path.join(ctx.solutionDir, 'spec.md'), renderSpec(spec, 'Draft. In audit, not yet confirmed.'));
      if (result.warnings.length) notes.push(`${result.warnings.length} warning(s) for the auditor to judge. Run: check ${ctx.slug}`);
      const forged = takeoverMarkProblems(ctx, spec);
      if (forged.length) refuse(`The spec cannot go to audit:\n${forged.join('\n')}`);
      // Every statement says whose it is, and every part of the process has its example.
      if (stage.id === 'spec' && guidebookOn(ctx)) {
        guideGate(ctx, 'spec');
        const grown = reworkProblems(ctx, st, spec);
        if (grown.length) refuse(`This hand-in answers a failed audit, and it adds statements that answer no finding:\n${listed(grown)}\nA rework is held to its findings: each statement it adds names the finding it answers ("answers": "<auditor> F-<n>", as the report numbers it), or is the user's own words ("from": { "note", "words" }). What the team would add beyond that waits for a round of its own, or is left out.`);
      }
    }
    st.system = null;
    const part = partOfStage(stage.id);
    if (part) {
      const result = part === 'rules' ? validateDirection(ctx) : validateVisual(ctx);
      // The orchestrator writes the pin: the version and digest of the part
      // of the design system this solution is designed against.
      if (result) {
        writeJson(path.join(ctx.solutionDir, SYSTEM_PARTS[part].lock), result.pin);
        st.system = { part, publish: result.publish, base: result.latest, version: result.pin.version };
      }
      if (result) notes.push(result.publish ? `The ${part} of the design system of ${ctx.slug} ${part === 'rules' ? 'differ' : 'differs'} from what is published. The design system becomes version ${result.pin.version} for every solution when the user confirms this stage.` : `${ctx.slug} is pinned to published design system version ${result.pin.version} for its ${part}.`);
    }
    if (stage.id === 'wireframes') {
      const loaded = loadTexts(ctx.solutionDir);
      if (!loaded.ok) refuse(`The wireframes are not ready. Every message of the catalog needs its wording in ${MESSAGE_TEXTS}, in every interface language:\n- ${loaded.problems.join('\n- ')}`);
      // Each thing a person meets is marked with what it means. Which
      // component shows it is computed later, never chosen here.
      if (D.has(ctx.solutionDir, D.MEANINGS_FILE) && interfaceAnswers(ctx.solutionDir).phases.wireframes.applies) {
        const off = D.has(ctx.solutionDir, D.MARKS_FILE) ? solutionModel(ctx).marks.problems : D.readMarks(ctx.solutionDir).problems;
        if (off.length) refuse(`The wireframes are not ready: the marks do not hold.\n${listed([...new Set(off)])}`);
      }
      notes.push(...guideGate(ctx, 'wireframes').notes);
    }
    if (stage.id === 'prototype') {
      if (exists(path.join(ctx.solutionDir, PROTOTYPE_OVERLAY))) refuse(`${PROTOTYPE_OVERLAY} adds tokens for the prototype alone. Every look value comes from the design system: a value that is lacking is added there by the ${who('design-lead')} (reopen ${ctx.slug} ${VISUAL_STAGE} --reason "..."), and this file is taken away.`);
      for (const label of wroteNow) notes.push(`Wrote ${label} from the design system.`);
      // Code checks the prototype against the design system itself.
      const checked = handInChecks(ctx, 'prototype', st.round);
      if (checked.applies) ranCheck(ctx, 'prototype', 'screens opened and read at the users\' sizes', checked.problems.length);
      if (checked.problems.length) refuse(`The prototype does not follow the design system. The orchestrator read its files and opened every place in every state:\n${listed(checked.problems)}\nThe ${who(stage.maker)} corrects the prototype. A value, a component or a variant that is lacking is added to the design system by the ${who('design-lead')}, never worked around. The full list: ${checked.rel}`);
      if (checked.applies) notes.push(`The orchestrator checked the prototype against the design system: its source, the component each mark shows as, and what each of the ${checked.record.running ? checked.record.running.of : 0} place-and-state pairs really shows. All hold (${checked.rel}).`);
      notes.push(...guideGate(ctx, 'prototype').notes);
    }
    if (stage.id === 'architecture') validateBuildPlan(ctx);
    if (stage.id === 'build') {
      const board = sprintBoard(ctx);
      if (board.current) refuse(`The build is handed to its auditors after the last sprint, and ${sprintLabel(board, board.current)} has not passed (${board.passed} of ${board.total} done). Run: next ${ctx.slug}`);
      const plan = loadBuildPlan(ctx.solutionDir) || {};
      const projectDir = path.dirname(ctx.rootDir);
      for (const key of ['code_paths', 'test_paths']) for (const p of plan[key] || []) if (!listFiles(path.resolve(projectDir, p)).length) refuse(`"${p}" from the build plan holds no files yet.`);
      const lacking = (Array.isArray(plan.project_files) ? plan.project_files : []).filter((p) => !exists(path.resolve(projectDir, p)));
      if (lacking.length) refuse(`The build plan lists these under "project_files", and they are not there: ${lacking.join(', ')}. The product cannot be set up, tested or deployed without them.`);
      const secrets = buildSecrets(ctx);
      if (secrets.length) refuse(`The build cannot be handed in: ${secrets.length > 1 ? 'these files look' : 'this file looks'} like a secret.\n- ${secretLines(secrets).join('\n- ')}\n${SECRET_HELP}`);
      if (planStandards(ctx, plan).guide) {
        const guide = path.resolve(projectDir, String(plan.deploy_guide || ''));
        if (!plan.deploy_guide || !exists(guide) || fs.statSync(guide).isDirectory() || fs.readFileSync(guide, 'utf8').trim().length < MIN_DEPLOY_GUIDE_CHARS) refuse(`The build is not ready to release: the release guide "${plan.deploy_guide || ''}" is missing or only a stub. A build is finished when someone who was not there can get it to the people who use it from the guide, by the answers the build plan gives under "release".`);
      }
      requireStandards(ctx);
      for (const label of writeGenerated(ctx, 'build')) notes.push(`Wrote ${label} again: it was not what the design system, the message wording and the settings produce. Nobody edits those files by hand.`);
      const source = conformSource(ctx, 'build');
      if (source.applies) ranCheck(ctx, 'build', 'interface code against the design system', source.problems.length);
      if (source.problems.length) refuse(`The interface code does not follow the design system:\n${listed(source.problems)}\nA value, a component or a variant that is lacking is added to the design system by the ${who('design-lead')}, never worked around.`);
      const apart = extensionsProblems(ctx, { complete: true });
      if (apart.length) refuse(`The build is not ready: an extension does not stand apart from the shared code.\n- ${apart.join('\n- ')}`);
      proveAfter = true;
    }
    if (stage.id === 'rollout') {
      const lacking = traceReport(ctx).gaps.rollout.actors_without_guide;
      if (lacking.length) refuse(`Everyone who uses the product can find out how to do their tasks and what to do when it refuses them. Nothing that ${phaseListFile('rollout')} names for the question "help" names: ${lacking.join(', ')}. Each person who uses the product has their help there, in a file that names their actor id: a guide of their own, or, where a separate guide would never reach them, a note that says where the help is inside the product and why.`);
      const unquoted = helpQuoteProblems(ctx.solutionDir);
      if (unquoted.length) refuse(`The help quotes each message exactly as the product words it (${MESSAGE_TEXTS}):\n${listed(unquoted)}\nCopy the wording as it stands, or leave the message id out of that file.`);
    }
    // An id of the spec this phase should name and does not is a gap. It
    // blocks the hand-in, unless the maker lists it with its reason.
    const trace = traceReport(ctx);
    const group = stage.id === 'build' ? null : trace.gaps[stage.id];
    st.gaps_left = [];
    if (group) ranCheck(ctx, stage.id, 'ids of the spec left out', countGaps(group));
    if (group && countGaps(group)) {
      const left = gapsLeft(ctx, stage.id, group);
      const open = Object.fromEntries(Object.entries(group).map(([name, list]) => [name, list.filter((id) => left.unlisted.includes(id))]));
      if (left.unlisted.length) refuse(`"${stage.id}" leaves these ids of the spec out, and nothing says why:\n${formatGaps(open)}\nEach one is put where it belongs in this phase's files. One that is left out on purpose is listed, with the reason the user will read when they confirm, in ${phaseListFile(stage.id)}: "gaps": [{ "id": "<the id>", "why": "<the reason>" }].`);
      st.gaps_left = left.listed;
      notes.push(`Left out by the maker, each with its reason, for the auditors to judge and the user to see: ${left.listed.map((g) => `${g.id} (${g.why})`).join('; ')}`);
    }
    if (opt.dry) {
      // Every check of a hand-in ran, and nothing of the record changes.
      live.lastCtx = null;
      console.log(`"${stage.id}" would be handed in as it stands: every check the orchestrator makes at a hand-in holds. Nothing was recorded. To hand it in: submit ${ctx.slug} ${stage.id}`);
      for (const n of notes) console.log(n);
      return;
    }
    st.digest = currentDigest(ctx.rootDir, ctx.solutionDir, stage.id);
    if (!st.digest) refuse(`Stage "${stage.id}" has no files to submit.`);
    // What phase 1 said at each hand-in, statement by statement, so that the
    // next one can be told apart from it.
    if (stage.id === 'spec' && guidebookOn(ctx)) {
      const digests = PT.digestsOf(loadSpec(ctx.solutionDir));
      st.points_before = st.points_at ? st.points_at.digests : null;
      st.points_at = { round: st.round, digests };
    }
    // What each file of the phase held at each hand-in, so that a rework round
    // can be told what changed.
    {
      const files = Object.fromEntries([...lockedFiles(ctx.rootDir, ctx.solutionDir, stage.id).files].map(([rel, file]) => [rel, sha256(fs.readFileSync(file)).slice(0, 16)]));
      st.files_before = st.files_at && st.files_at.round !== st.round ? st.files_at : (st.files_before || null);
      st.files_at = { round: st.round, files };
    }
    st.base = chainOf(ctx.state, stageIndex(stage.id) - 1);
    st.status = 'submitted';
    st.submitted_at = now();
    // After a failed round, the auditors who passed do not audit again, except
    // those whose check must be repeated on every change (ALWAYS_REAUDIT).
    const carried = st.carry && st.carry.round === st.round - 1 ? st.carry.audits : [];
    st.audits = carried.map((a) => ({ ...a, digest: st.digest, round: st.round, carried_from: a.carried_from || a.round }));
    st.carry = null;
    st.ready_turn = null;
    for (const maker of makersOf(stage)) ranAgent(ctx, stage.id, maker, 'maker', { round: st.round, ...ranWriting(ctx, `reports/${stage.id}/${maker}-r${st.round}.md`) });
    log(ctx.state, 'submitted', stage.id, `round ${st.round}`);
    for (const maker of makersOf(stage)) {
      const makerReport = `reports/${stage.id}/${maker}-r${st.round}.md`;
      if (!exists(path.join(ctx.solutionDir, makerReport))) continue;
      const asked = registerQuestions(ctx, stage.id, maker, makerReport, fs.readFileSync(path.join(ctx.solutionDir, makerReport), 'utf8'));
      if (asked) notes.push(`The ${roleTitle(maker)} raised domain questions in ${makerReport}, kept as ${asked}. They go to the user, and no stage can be confirmed while one is open.`);
    }
    if (!stage.auditors.length) {
      // A step no agent audits: the orchestrator's own checks above were its audit.
      st.status = 'ready';
      st.ready_turn = readTurn(ctx.rootDir);
      st.ready_at = now();
      if (st.ready_turn !== null) ctx.state.hooks_seen = true;
      saveState(ctx.solutionDir, ctx.state);
      const page = writeReview(ctx, stage.id);
      checkpoint(ctx, `${phaseWord(stage.id)} ${stageIndex(stage.id) + 1} ${stage.id} checked by the workshop, waits for the ${USER_ROLE}`);
      console.log(`Stage "${stage.id}" is handed in and passed the orchestrator's own checks. It now waits for the user. Present it to them with its review page${page.rel ? ` (${page.rel})` : ''}, end your turn, and record their answer with: confirm ${ctx.slug} ${stage.id} --by <name> --words "<their reply>"${questionsNote(ctx)}${guideHint(ctx)}`);
      for (const n of notes) console.log(n);
      if (page.error) console.log(page.error);
      return;
    }
    saveState(ctx.solutionDir, ctx.state);
    if (stage.id === 'rollout') { const tried = releaseRun(ctx); console.log(tried.ok === true ? `The orchestrator put the confirmed build in a clean copy and ran its tests there: passed in ${tried.seconds} s. The result is in the brief.` : tried.ok === false ? `The orchestrator put the confirmed build in a clean copy and its tests FAIL there. The result is in the brief; the ${roleTitle('release-auditor')} reports it as an upstream finding against "build".` : `The confirmed build was not tried in a clean copy: ${tried.line}`); }
    const brief = writeBrief(ctx, stage.id, { digest: st.digest, round: st.round });
    checkpoint(ctx, `${phaseWord(stage.id)} ${stageIndex(stage.id) + 1} ${stage.id} handed to its auditors, round ${st.round}`);
    const due = stage.auditors.filter((name) => !st.audits.some((a) => a.agent === name));
    console.log(`Stage "${stage.id}" submitted (round ${st.round}, hand-in ${handInMark(st.digest)}). Required audits, each by a fresh agent: ${whoAll(due)}.`);
    console.log(`Give every auditor the brief the orchestrator wrote for this round, ${brief}: what it checked itself (the order of the phases, the gaps, the trace, the design system, what a change reached). Auditors that only read have no shell and work from it.`);
    if (st.audits.length) console.log(`Passed last round and carried, not audited again: ${st.audits.map((a) => a.agent).join(', ')}.`);
    for (const n of notes) console.log(n);
    // The orchestrator runs the tests itself, at once: nobody has to remember to.
    if (proveAfter) {
      console.log(`Now the orchestrator runs the tests itself, in a clean copy that holds only what the build plan names. The ${roleTitle('tester')}'s pass is recorded only with that run.`);
      try { prove(ctx); } catch (e) { if (!(e instanceof Refusal)) throw e; console.log(`NOT PROVEN: ${e.message}`); }
    }
  },

  audit({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    const stage = requireStage(ctx, pos[1]);
    requireCurrent(ctx, stage.id, 'be audited');
    const st = ctx.state.stages[stage.id];
    if (st.status !== 'submitted' && st.status !== 'ready') refuse(`Stage "${stage.id}" is ${st.status}, so there is nothing to audit. Work is submitted first.`);
    const agent = String(opt.agent || '').replace(/^atelier:/, '');
    const movedTests = stage.id === 'build' ? settleTests(ctx) : null;
    if (movedTests && !TEST_READERS.includes(agent)) console.log(movedTests);
    if (!stage.auditors.includes(agent)) refuse(`"${agent}" does not audit stage "${stage.id}". Its auditors: ${whoAll(stage.auditors)}.`);
    if (typeof opt.report !== 'string') refuse('An audit needs --report <file>: the auditor\'s written report.');
    const reportPath = path.resolve(ctx.solutionDir, opt.report);
    if (!isInside(path.join(ctx.solutionDir, 'reports'), reportPath) || !exists(reportPath) || fs.statSync(reportPath).size < MIN_REPORT_BYTES) refuse(`Report ${opt.report} must be a real report saved under reports/ in the solution folder.`);
    // The verdict and the counts are read from the report itself. What the
    // command says about them is only checked against it.
    const read = readAuditReport(fs.readFileSync(reportPath, 'utf8'));
    if (read.problems.length) refuse(`Report ${opt.report} cannot be read as an audit: ${read.problems.join('; ')}. The auditor (${agent}) corrects its report. Nobody else edits it.`);
    const lackingElse = whatElseProblem(fs.readFileSync(reportPath, 'utf8'));
    if (lackingElse) refuse(`Report ${opt.report} is not complete: ${lackingElse} The auditor (${agent}) completes its report. Nobody else edits it.`);
    if (read.agent !== agent) refuse(`Report ${opt.report} says it was written by "${read.agent}", not by "${agent}". Each auditor's audit is recorded from its own report.`);
    const ran = requireWriter(ctx, path.relative(ctx.solutionDir, reportPath).split(path.sep).join('/'), agent);
    if (read.round !== st.round) refuse(`Report ${opt.report} says it is of round ${read.round ?? '(none)'}, and "${stage.id}" is in round ${st.round}. Each round is audited afresh and gets its own report: its first heading ends with "round ${st.round}".`);
    const verdict = read.verdict;
    const counts = read.counts;
    for (const key of ['blocking', 'major', 'minor']) {
      if (read.listed[key] !== counts[key]) refuse(`Report ${opt.report} states ${counts[key]} ${key} finding(s) but lists ${read.listed[key]} under headings like "### F-1 (${key}) title". The auditor (${agent}) makes the two agree.`);
    }
    const held = reworkAuditProblems(ctx, st, agent, read);
    if (held.length) refuse(`Report ${opt.report} cannot be taken for round ${st.round}:\n${listed(held)}\n${REWORK_RULE} The auditor (${agent}) corrects its report. Nobody else edits it.`);
    const said = [];
    if (opt.verdict !== undefined && opt.verdict !== verdict) said.push(`--verdict ${opt.verdict} (the report says ${verdict})`);
    if (opt.target !== undefined && verdict === 'upstream' && opt.target !== read.target) said.push(`--target ${opt.target} (the report says ${read.target})`);
    for (const key of ['blocking', 'major', 'minor']) {
      if (opt[key] !== undefined && Number(opt[key]) !== counts[key]) said.push(`--${key} ${opt[key]} (the report says ${counts[key]})`);
    }
    if (said.length) refuse(`The command does not match report ${opt.report}: ${said.join(', ')}. The report decides. Record the audit with --agent and --report only.`);
    const digest = currentDigest(ctx.rootDir, ctx.solutionDir, stage.id);
    if (digest !== st.digest) refuse(`Files of stage "${stage.id}" changed after it was submitted. Run begin, then submit again, and every auditor audits again.`);
    if (importing(ctx.state)) requireUntouched(ctx, stage.id);
    requireSystemBase(ctx, stage.id);
    let target = null;
    let effective = verdict;
    if (verdict === 'upstream') {
      if (!read.target) refuse(`Report ${opt.report} gives an upstream verdict without naming the stage: "Verdict: upstream (target: <stage>)".`);
      target = requireStage(ctx, read.target);
      if (stageIndex(target.id) > stageIndex(stage.id)) refuse(`An upstream verdict names an earlier stage than "${stage.id}".`);
      // "Upstream" to the stage under audit simply means this stage must change.
      if (target.id === stage.id) { effective = 'fail'; target = null; }
    }
    const reportRel = path.relative(ctx.solutionDir, reportPath).split(path.sep).join('/');
    if (st.audits.some((a) => a.digest === digest && a.agent !== agent && a.report === reportRel)) refuse(`Report ${reportRel} already belongs to another auditor of this round. Each auditor writes its own report.`);
    // The first verdict an auditor gives in a round stands.
    const prior = st.audits.find((a) => a.digest === digest && a.agent === agent);
    if (prior) refuse(`${agent} already reported on this round of "${stage.id}": ${prior.verdict}${prior.carried_from ? ' (carried from the round before)' : ''}, in ${prior.report}. The first verdict of a round stands. A fail is answered by the maker's rework and a new round, never by a second report.`);
    const entry = { agent, verdict: effective, ...counts, late: read.late, report: reportRel, summary: (read.titles.slice(0, 3).join('; ') || (verdict === 'pass' ? 'no blocking or major finding' : 'see the report')), at: now(), round: st.round, digest };
    if (target) entry.target = target.id;
    if (stage.id === 'build' && TEST_READERS.includes(agent)) {
      // The Senior Software Engineer reads the QA Engineer's tests and the orchestrator's run of them, so it comes second.
      if (agent === 'code-reviewer' && !st.audits.some((a) => a.digest === digest && a.agent === 'tester')) refuse(`The ${roleTitle('code-reviewer')} audits the build after the ${roleTitle('tester')}: it reviews the code and the tests the ${roleTitle('tester')} wrote, with the result of the orchestrator's own run of them. Record the ${roleTitle('tester')}'s audit first.`);
      entry.tests = specTestsDigest(ctx.rootDir, ctx.solutionDir);
    }

    if (effective === 'pass') {
      if (counts.blocking || counts.major) refuse(`A pass with ${counts.blocking} blocking and ${counts.major} major finding(s) is not a pass. The verdict is fail, or upstream if an earlier stage must change.`);
      if (stage.id === 'spec' || stage.id === 'process-found') {
        const result = checkSpec(loadSpec(ctx.solutionDir));
        if (!result.ok) refuse(`The gap checker still reports problems, so the spec cannot pass.\n${formatCheck(result)}`);
      }
      if (stage.id === 'build') {
        const group = traceReport(ctx).gaps.build;
        if (countGaps(group)) refuse(`The build cannot pass while the spec is not fully traceable in code and tests:\n${formatGaps(group)}\nEach id appears in the code and in a test, or the confirmed build plan lists it under not_in_code with a reason.`);
        const apart = extensionsProblems(ctx, { complete: true });
        if (apart.length) refuse(`The build cannot pass while an extension does not stand apart from the shared code:\n- ${apart.join('\n- ')}`);
        if (TEST_READERS.includes(agent)) {
          const off = runProofProblems(ctx, st.digest);
          if (off.length) refuse(`The ${roleTitle(agent)}'s pass cannot be recorded without the orchestrator's own run of the tests as they stand:\n- ${off.join('\n- ')}`);
        }
        if (agent === 'code-reviewer') { const lack = testsReviewProblem(fs.readFileSync(reportPath, 'utf8'), leftToReview(ctx)); if (lack) refuse(`Report ${opt.report} is not complete: ${lack} The auditor (${agent}) completes its report. Nobody else edits it.`); }
      }
    } else if (!counts.blocking && !counts.major) {
      refuse(`A ${effective} verdict names at least one blocking or major finding.`);
    }

    // Every auditor of the round reports before anything moves, so that no
    // verdict is lost and the maker gets all findings at once.
    st.audits = st.audits.filter((a) => !(a.agent === agent && a.digest === digest)).filter((a) => a.digest === digest).concat(entry);
    keepReport(ctx, reportRel);
    ranAgent(ctx, stage.id, agent, 'checker', { round: st.round, ...ran, ...counted(effective, counts) });
    log(ctx.state, `audit-${effective}`, stage.id, `${agent}: ${entry.summary}`);
    const asked = registerQuestions(ctx, stage.id, agent, reportRel, fs.readFileSync(reportPath, 'utf8'));
    if (asked) console.log(`${agent} raised domain questions in ${reportRel}, kept as ${asked}. They go to the user, and no stage can be confirmed while one is open.`);
    const waiting = stage.auditors.filter((name) => !st.audits.some((a) => a.agent === name));
    const phase = `${phaseWord(stage.id)} ${stageIndex(stage.id) + 1} ${stage.id}`;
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
      console.log(`Upstream change needed. Stage "${earliest.target}" is reopened. ${rerunLine(ctx, rerun)}`);
      console.log(`Reports for the maker of "${earliest.target}": ${[...ups, ...fails].map((a) => a.report).join(', ')}`);
      return;
    }
    if (fails.length) {
      st.last_failure = { round: st.round, reports: fails.map((a) => a.report), summary: fails.map((a) => `${a.agent}: ${a.summary}`).join(' | ') };
      st.carry = { round: st.round, audits: st.audits.filter((a) => a.verdict === 'pass' && !ALWAYS_REAUDIT.has(a.agent)) };
      st.status = 'in_progress';
      st.round += 1;
      st.fails = (st.fails || 0) + 1;
      st.ready_turn = null;
      saveState(ctx.solutionDir, ctx.state);
      checkpoint(ctx, `${phase} failed its audit, round ${st.round - 1}`);
      const again = stage.auditors.filter((name) => !st.carry.audits.some((a) => a.agent === name));
      console.log(`Stage "${stage.id}" failed its audit and is back in progress (round ${st.round}). The maker${makersOf(stage).length > 1 ? 's' : ''}, ${whoAll(makersOf(stage))}, fix${makersOf(stage).length > 1 ? '' : 'es'} the findings in ${st.last_failure.reports.join(', ')}, then: submit ${ctx.slug} ${stage.id}. These audit again: ${again.join(', ')}.`);
      if (st.fails >= MAX_ROUNDS_BEFORE_ESCALATION) console.log(`This stage has now failed ${st.fails} time(s) in a row. Tell the user plainly what keeps failing, then carry on unless they decide otherwise.`);
      return;
    }
    st.status = 'ready';
    // The count of failed audits is of failures in a row on the same work.
    st.fails = 0;
    st.ready_turn = readTurn(ctx.rootDir);
    st.ready_at = now();
    if (st.ready_turn !== null) ctx.state.hooks_seen = true;
    saveState(ctx.solutionDir, ctx.state);
    const page = writeReview(ctx, stage.id);
    checkpoint(ctx, `${phase} passed its audits, waits for the ${USER_ROLE}`);
    console.log(`All audits passed for "${stage.id}". It now waits for the user. Present the phase to them with its review page${page.rel ? ` (${page.rel})` : ''}, end your turn, and record their answer with: confirm ${ctx.slug} ${stage.id} --by <name> --words "<their reply>"${questionsNote(ctx)}${guideHint(ctx)}`);
    if (page.error) console.log(page.error);
  },

  confirm({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    const stage = requireStage(ctx, pos[1]);
    requireCurrent(ctx, stage.id, 'be confirmed');
    const st = ctx.state.stages[stage.id];
    const movedTests = stage.id === 'build' ? settleTests(ctx) : null;
    if (movedTests) refuse(movedTests);
    if (st.status !== 'ready') refuse(`Stage "${stage.id}" is ${st.status}. ${opt['for-user'] ? 'Nobody confirms a phase before every auditor has passed it, in a takeover as on any other day: the auditors are never skipped and never overruled.' : 'The user confirms only after every audit has passed.'}`);
    // In a takeover the Product Manager confirms for the user, and says why
    // the user would say yes. On any other day only the user's own words do.
    const stand = forUser(ctx, opt, `confirm "${stage.id}" for the user`);
    if (stand) { opt.by = stand.by; opt.words = `(confirmed for ${stand.tk.by} during takeover ${stand.tk.n})`; }
    if (typeof opt.by !== 'string' || typeof opt.words !== 'string' || !opt.words.trim()) refuse('A confirmation records who gave it and their own words: --by <name> --words "<their reply>".');
    const digest = currentDigest(ctx.rootDir, ctx.solutionDir, stage.id);
    if (digest !== st.digest) refuse(`Files of stage "${stage.id}" changed after the audits. Run begin and submit again so the auditors see what the user will confirm.`);
    if (stage.id === 'build') {
      const off = runProofProblems(ctx, st.digest);
      if (off.length) refuse(`The build cannot be confirmed: the tests the user accepts are the tests that were run.\n- ${off.join('\n- ')}`);
    }
    requireSystemBase(ctx, stage.id);
    // A walk the user marked as wrong stands in the way until they say otherwise.
    const book = guidebookOn(ctx) ? guideBook(ctx) : null;
    if (book) {
      const wrong = G.wrongMarks(book, guideMarks(ctx));
      if (wrong.length) refuse(`"${stage.id}" cannot be confirmed while the user's own check says something is wrong:\n${listed(wrong.map((w) => `${w.id}${w.m.step ? `, step ${w.m.step}` : ''}: "${w.m.comment || 'no comment given'}" (marked ${String(w.m.at).slice(0, 10)}${w.current ? '' : ', and the walk has changed since'})`))}\nPut it right in the phase it belongs to, give the user the fresh guidebook (guidebook ${ctx.slug}), and record their new results: guidebook ${ctx.slug} record. If they say the mark no longer stands, take it back in their words: guidebook ${ctx.slug} withdraw <walk> --by <name> --words "<their reply>". Nobody else clears it.`);
    }
    // A statement the user asked to change stands in the way as it reads, and
    // the goal is theirs: said by them, or agreed to on the page.
    if (book && stage.id === 'spec' && !stand) {
      const asked = book.points.filter((p) => p.state === 'asked');
      if (asked.length) refuse(`"spec" cannot be confirmed while statements the user asked to change still read as they did:\n${listed(asked.map((p) => `${p.key}: "${p.answer.comment || 'no comment given'}" (${p.text.slice(0, 100)})`))}\nThe ${roleTitle('spec-writer')} rewrites each from what they wrote (begin and submit again), and they answer it again on the fresh page.`);
      const goal = book.points.find((p) => p.key === 'goal');
      if (goal && goal.state === 'proposed' && !takeoverMark(goal.item.takeover)) refuse(`The goal of ${ctx.slug} is the team's proposal, and the user has not agreed to it: "${goal.text}". It is the first thing under "What we need from you" on the review page. They press "Agree" or "Change" there and paste their results into the chat; then: guidebook ${ctx.slug} record`);
    }
    if (stage.id === 'spec' || stage.id === 'build') {
      const off = editionProblems(ctx);
      if (off.length) refuse(`The editions no longer fit the spec:\n- ${off.join('\n- ')}\nCorrect each edition with the user (which extensions it includes, which settings differ), then confirm.`);
    }
    if (importing(ctx.state)) {
      requireUntouched(ctx, stage.id);
      const survey = readSurvey(ctx.solutionDir) || {};
      if (stage.id === 'survey' && survey.verdict !== 'import') refuse(`The survey says this product cannot be imported as it is: ${(survey.blockers || []).join('; ') || 'see the survey'}. The user reads the survey; nothing goes on from here. When what blocks it is settled, run begin and have the survey made again. To take the import away: import ${ctx.slug} undo --by <name> --words "<their reply>"`);
    }
    const turn = requireHooks(ctx);
    const waiting = openQuestions(ctx.state);
    if (waiting.length) refuse(`Stage "${stage.id}" cannot be confirmed while a domain question is open: ${waiting.map((q) => q.id).join(', ')}.${questionsNote(ctx)}`);
    // A counter lower than at the audits was lost and started again: time decides then.
    if (!stand && st.ready_turn !== null && turn !== null && turn === st.ready_turn) {
      refuse(`The user has not written since the audits of "${stage.id}" passed. Present the stage to them, end your turn, and wait for their reply. Never confirm on their behalf.`);
    }
    const quoted = stand ? { turn: stand.tk.turn } : requireUserWords(ctx, opt, st.ready_turn, `confirm "${stage.id}"`, st.ready_at);
    // In a change: what this phase now holds against what was confirmed
    // before, read before the new confirmation is sealed over the old copy.
    const diff = ctx.state.change ? stageChange(ctx, stage.id) : null;
    st.confirmed = { by: opt.by, words: opt.words.trim(), at: now(), digest, base: st.base, round: st.round };
    if (stage.id === 'build') {
      st.confirmed.spec_tests = specTestsDigest(ctx.rootDir, ctx.solutionDir);
      ctx.state.releases = (ctx.state.releases || 0) + 1;
    }
    sealFiles(ctx.rootDir, ctx.solutionDir, stage.id);
    // How much of the guidebook the user had checked when they said yes.
    if (book) st.confirmed.walks = G.checkedCount(book, guideMarks(ctx));
    // And how many of the team's proposals they had answered.
    if (book && stage.id === 'spec') st.confirmed.points = book.counts;
    if (quoted) st.confirmed.message_turn = quoted.turn;
    else st.confirmed.unchecked = true;
    if (stand) {
      st.confirmed.takeover = { n: stand.tk.n, for: stand.tk.by, why: stand.why, endorsed: null };
      takeoverEntry(ctx.rootDir, { kind: 'confirmed', slug: ctx.slug, stage: stage.id, text: `${phaseName(stage.id)} confirmed for ${stand.tk.by}`, why: stand.why });
    }
    let published = null;
    if (partOfStage(stage.id)) {
      if (st.system && st.system.publish) published = publishSystem(ctx, partOfStage(stage.id), opt.by);
      const kept = ctx.state.design_system_kept;
      if (kept && kept.version !== latestVersion(ctx.rootDir)) delete ctx.state.design_system_kept;
    }
    st.status = 'confirmed';
    st.fails = 0;
    log(ctx.state, 'confirmed', stage.id, `${opt.by}: "${opt.words.trim()}"`);
    if (published) log(ctx.state, 'published', stage.id, `design system version ${published.version} (${published.kind})`);
    const settled = settleChange(ctx, stage.id, diff);
    const lastStep = importing(ctx.state) && stageIndex(stage.id) === IMPORT_STEPS.length - 1;
    if (lastStep) completeImport(ctx, opt.by, opt.words.trim(), st.confirmed.takeover || null);
    saveState(ctx.solutionDir, ctx.state);
    if (published) {
      console.log(`Design system version ${published.version} is published (${published.kind === 'first' ? 'the first version' : published.kind === 'additive' ? 'it only adds to the version before, so no other solution is interrupted' : 'it changes or removes things of the version before'}).`);
      if (published.asked.length) console.log(`These solutions were designed against something it changes, and their user decides to take it or keep their version: ${published.asked.join(', ')}.`);
    }
    if (stage.id === 'spec') {
      const spec = loadSpec(ctx.solutionDir);
      fs.writeFileSync(path.join(ctx.solutionDir, 'spec.md'), renderSpec(spec, `Confirmed by ${opt.by} on ${st.confirmed.at.slice(0, 10)}. Locked at ${digest.slice(0, 12)}.`));
    }
    const page = writeReview(ctx, stage.id);
    if (page.error) console.log(page.error);
    const committed = saveWork(ctx, `${ctx.state.name || ctx.slug}: ${stage.id} confirmed by ${opt.by}`, `Committed by Atelier when the ${USER_ROLE} confirmed ${phaseName(stage.id)} (solution "${ctx.slug}", round ${st.round}).`, { withBuild: !importing(ctx.state) && ctx.state.stages.build.status !== 'pending' });
    if (book) console.log(`On record with this confirmation: the user had marked ${st.confirmed.walks.checked} of the ${st.confirmed.walks.of} walk(s) of the guidebook as working.${st.confirmed.walks.checked < st.confirmed.walks.of ? ' Say so to them in one line: they can still follow the others at any time (/atelier:guidebook), and a fault found later reopens the phase it belongs to.' : ''}`);
    console.log(`Stage "${stage.id}" is confirmed${stand ? ` for ${stand.tk.by}, in takeover ${stand.tk.n}, and locked. It is theirs to keep or reopen when they are back: until they keep it in their own words it counts as not endorsed, and the product is not exported.` : ' and locked.'}${turn === null ? ' NOT CHECKED: no hook runs here and the user switched the check off for this project, so these words were recorded as given. Say so to the user.' : ''}`);
    if (committed) console.log(committed);
    if (stage.id === 'build') { const synced = syncRunFolder(ctx); if (synced) console.log(synced); }
    if (settled.length) console.log(`${settled.join('\n')}\nTell the user which phases did not run again and why, in plain words. They can ask for any of them to run all the same: reopen ${ctx.slug} <stage> --reason "..." --full`);
    if (lastStep) {
      console.log(`${ctx.state.name || ctx.slug} is imported. Its nine phases stand confirmed as found, exactly as recorded, and no file of the product was changed. From here it goes on like a product the workshop built: a change is asked for like any other (/atelier:build), reruns only what it touches, and the safety-net tests must pass after it. Tell the user, with what was listed as "intended or bug?" and what the product lacks against the workshop's standards (architecture/standards.md).`);
      return;
    }
    const open = firstOpenStage(ctx.rootDir, ctx.solutionDir, ctx.state);
    console.log(open ? `Next: ${['pending', 'stale', 'confirmed'].includes(ctx.state.stages[open.id].status) ? `begin ${ctx.slug} ${open.id}` : `next ${ctx.slug}`}` : 'Every stage is confirmed. The product is ready to release. Releasing it, from the checklist in the rollout plan, is the user\'s step.');
  },

  reopen({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    const stage = requireStage(ctx, pos[1]);
    if (typeof opt.reason !== 'string' || !opt.reason.trim()) refuse('Reopening needs --reason "why this stage must change".');
    if (opt.kind !== undefined && !CHANGE_LABEL.test(String(opt.kind))) refuse('--kind is a short label for the record, in small letters (for example "defect", "new language", "moved to another host"). What decides the work is the phase named: the earliest phase this change affects.');
    const st = ctx.state.stages[stage.id];
    if (st.status === 'pending') refuse(`Stage "${stage.id}" has not started yet, so there is nothing to reopen.`);
    const open = firstOpenStage(ctx.rootDir, ctx.solutionDir, ctx.state);
    if (open && stageIndex(stage.id) > open.index) refuse(`Stage "${open.id}" is still open and comes before "${stage.id}". "${stage.id}" is looked at again anyway once "${open.id}" is confirmed.`);
    // A change the user asked for is recorded in their own words.
    if (typeof opt.words === 'string' && opt.words.trim()) { requireHooks(ctx); requireUserWords(ctx, opt, null, 'ask for this change'); }
    const reason = `${opt.kind ? `[${opt.kind}] ` : ''}${opt.reason.trim()}${typeof opt.words === 'string' && opt.words.trim() ? ` (the user: "${opt.words.trim()}")` : ''}`;
    const rerun = reopenFrom(ctx, stage.id, reason, typeof opt.by === 'string' ? opt.by : 'orchestrator', { full: Boolean(opt.full), kind: opt.kind || null });
    saveState(ctx.solutionDir, ctx.state);
    checkpoint(ctx, `${phaseWord(stage.id)} ${stageIndex(stage.id) + 1} ${stage.id} reopened`);
    console.log(`Stage "${stage.id}" is reopened. ${rerunLine(ctx, rerun)}`);
  },

  changes({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    if (!ctx.state) refuse('Usage: changes <slug> [--json]');
    const all = [...(Array.isArray(ctx.state.changes) ? ctx.state.changes : []), ...(ctx.state.change ? [ctx.state.change] : [])];
    if (opt.json) { console.log(JSON.stringify(all, null, 2)); return; }
    if (!all.length) { console.log('No confirmed phase has been reopened, so there is no change to show.'); return; }
    for (const c of all) {
      console.log(`Change ${c.n}, started ${String(c.opened_at).slice(0, 10)} at "${c.root}"${c.closed_at ? `, finished ${String(c.closed_at).slice(0, 10)}` : ', still running'}`);
      for (const r of c.reasons) console.log(`  why: ${r.reason} (${r.by}, at ${r.stage})`);
      if (c.ids.length) console.log(`  what changed, by id: ${c.ids.join(', ')}`);
      if ((c.reach || []).length) console.log(`  what depends on that in the spec, and was reached too: ${c.reach.join(', ')}`);
      if (c.wide.length) console.log(`  could not be tied to ids, so every later phase ran: ${c.wide.join('; ')}`);
      for (const x of c.steps) console.log(x.decision === 'carried' ? `  ${x.stage}: did not run again. ${x.evidence}` : x.decision === 'runs' ? `  ${x.stage}: ran again because ${x.why}` : `  ${x.stage}: reworked and confirmed${x.changed && x.changed.length ? ` (changed ${x.changed.join(', ')})` : ''}`);
    }
  },

  verify({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    const upto = opt.stage ? stageIndex(requireStage(ctx, opt.stage).id) : idsOf(ctx.state).length;
    for (let i = 0; i < upto; i++) {
      const v = stageValidity(ctx.rootDir, ctx.solutionDir, ctx.state, i);
      if (!v.valid) {
        const id = idsOf(ctx.state)[i];
        refuse(v.reason === 'drift' ? driftMessage(ctx, id) : v.reason === 'system-changed' ? systemChangedMessage(ctx) : `Stage "${id}" is not confirmed (${v.reason}). ${opt.stage ? `Stage "${opt.stage}" cannot start.` : ''}`);
      }
    }
    const lock = (ctx.state.stages.spec || {}).confirmed;
    console.log(opt.stage
      ? `OK: every stage before "${opt.stage}" is confirmed and unchanged.${lock ? ` Spec v${loadSpec(ctx.solutionDir).version || 1} locked at ${lock.digest.slice(0, 12)}.` : ''}`
      : 'OK: every stage is confirmed and unchanged.');
  },

  questions({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    const list = ctx.state.questions || [];
    if (opt.json) { console.log(JSON.stringify(list, null, 2)); return; }
    if (!list.length) { console.log('No domain question has been raised.'); return; }
    for (const q of list) {
      const end = q.status === 'answered' ? `answered by ${q.by}: "${q.words}"` : q.status === 'decided' ? `decided for the user in takeover ${q.takeover.n} (${q.takeover.kind}): "${q.words}", because ${q.takeover.why}` : q.status === 'settled' ? `needed no answer from the user: ${q.reason}` : 'OPEN';
      console.log(`${q.id} ${end}\n  from ${q.from} at ${q.stage}, round ${q.round} (${q.report})\n  ${q.text}`);
    }
  },

  answer({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    if (/^Q-\d{2,}$/.test(String(pos[1] || ''))) return answerSpecQuestion(ctx, pos[1], opt);
    const q = (ctx.state.questions || []).find((x) => x.id === pos[1]);
    if (!q) refuse(`No domain question "${pos[1]}" in ${ctx.slug}. See: questions ${ctx.slug}`);
    if (q.status !== 'open') refuse(`${q.id} is already closed.`);
    if (opt.settled !== undefined) {
      // A point that seems to need nothing from the user. Whoever proposes
      // that does not decide it: the Domain Expert does. The reason is kept
      // and shown to the user when the stage is presented.
      if (typeof opt.settled !== 'string' || opt.settled.trim().length < MIN_REASON_CHARS) refuse(`Closing a question without the user needs its reason, in a sentence the ${roleTitle(QUESTION_CHECKER)} and the user can judge: --settled "<why it needs nothing from them>".`);
      if (q.for_user) refuse(`The ${roleTitle(QUESTION_CHECKER)} has judged ${q.id} already and says it needs the user (${q.for_user.report}). Put it to them, and record their reply with: answer ${ctx.slug} ${q.id} --by <name> --words "<their reply>"`);
      q.proposal = { n: (q.proposal ? q.proposal.n : 0) + 1, why: opt.settled.trim(), at: now() };
      log(ctx.state, 'question-proposed', q.stage, `${q.id} to be closed without the user: ${q.proposal.why}`);
      saveState(ctx.solutionDir, ctx.state);
      checkpoint(ctx, `question ${q.id}: closing it without the user is proposed`);
      console.log(`${q.id} stays open until the ${roleTitle(QUESTION_CHECKER)} agrees.\n${proposalLine(q).replace('<slug>', ctx.slug)}`);
      return;
    } else if (opt.checked) {
      if (!checkSettled(ctx, q)) {
        saveState(ctx.solutionDir, ctx.state);
        checkpoint(ctx, `question ${q.id} goes to the user`);
        console.log(`The ${roleTitle(QUESTION_CHECKER)} does not agree: ${q.id} needs the user. It stays open. Put it to them in plain words, with what ${q.for_user.report} says is at stake, and end your turn.`);
        return;
      }
    } else if (opt.decided !== undefined) {
      // In a takeover the Product Manager answers what the user never said:
      // a preference is decided for them, a fact is assumed with the most
      // cautious answer. Both are shown to them first when they are back.
      const tk = requireTakeover(ctx, `answer ${q.id} for the user`);
      const kind = String(opt.kind || '');
      if (typeof opt.decided !== 'string' || !opt.decided.trim() || !TAKEOVER_KINDS.includes(kind) || String(opt.why || '').trim().length < MIN_REASON_CHARS) refuse(`Deciding a question for the user records the answer, what sort of answer it is, and why: answer ${ctx.slug} ${q.id} --decided "<the answer>" --kind <${TAKEOVER_KINDS.join(' | ')}> --why "<why this answer>" [--touches ${TAKEOVER_TOUCHES.join(',')}]. "choice" is a preference they never stated. "assumption" is a fact they never stated, taken with the most cautious answer and built as a setting where it can be.`);
      const touches = touchesOf(opt);
      q.status = 'decided';
      q.by = `${LEAD_ROLE} for ${tk.by}`;
      q.words = opt.decided.trim();
      q.takeover = { n: tk.n, kind, why: opt.why.trim(), touches };
      q.closed_at = now();
      takeoverEntry(ctx.rootDir, { kind, slug: ctx.slug, stage: q.stage, text: `${q.id}: ${q.text.replace(/\s+/g, ' ').slice(0, 400)} Answer: ${q.words}`, why: opt.why.trim(), touches });
      log(ctx.state, 'question-decided', q.stage, `${q.id} decided for the user in takeover ${tk.n} (${kind}): "${q.words}"`);
    } else {
      let from = null;
      if (typeof opt.by !== 'string' || typeof opt.words !== 'string' || !opt.words.trim()) refuse('An answer records who gave it and their own words: answer <slug> <id> --by <name> --words "<their reply>". For a point that needs nothing from the user: --settled "<why>", and the Domain Expert has to agree.');
      const turn = requireHooks(ctx);
      if (turn !== null && !q.put) refuse(`${q.id} was not put to the user yet, so nothing they wrote answers it. The orchestrator writes the message that puts it: ask ${ctx.slug} . Post it, end your turn, and record their reply then.`);
      from = requireUserWords(ctx, opt, q.put ? q.put.turn : q.turn, `answer ${q.id}`, q.put ? q.put.at : q.at);
      q.status = 'answered';
      q.by = opt.by;
      q.words = opt.words.trim();
      q.closed_at = now();
      delete q.proposal;
      if (from) q.note = writeNote(ctx, 'answers.md', `${q.id}, asked by the ${roleTitle(q.from)}: ${q.text.replace(/\s+/g, ' ').slice(0, 300)}`, from, asTyped(from.text, opt.words) || opt.words);
      log(ctx.state, 'question-answered', q.stage, `${q.id} ${opt.by}: "${q.words}"`);
    }
    saveState(ctx.solutionDir, ctx.state);
    checkpoint(ctx, `question ${q.id} closed`);
    const left = openQuestions(ctx.state);
    console.log(`${q.id} is closed.${left.length ? ` Still open: ${left.map((x) => x.id).join(', ')}.` : ' No domain question is open.'}${q.note ? ` The user's words are copied into ${q.note}.` : ''}${q.status === 'answered' ? ' Reopen the spec if the answer changes how the process works.' : ''}`);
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

  step({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    const usage = `step ${ctx.slug || '<slug>'} [submit | check --agent design-auditor --report <file> | confirm --why "..." | back --why "..." | reopen <step> --why "..."]`;
    if (!ctx.state) refuse(`Usage: ${usage}`);
    if (pos[1] === 'submit') return stepSubmit(ctx);
    if (pos[1] === 'check') return stepChecked(ctx, opt);
    if (pos[1] === 'confirm') return stepDecide(ctx, opt, true);
    if (pos[1] === 'back') return stepDecide(ctx, opt, false);
    if (pos[1] === 'reopen') return stepReopen(ctx, pos[2], opt);
    if (pos[1]) refuse(`Unknown step command "${pos[1]}". Use: ${usage}`);
    const boards = [DIRECTION_STAGE, VISUAL_STAGE].filter((id) => ctx.state.stages[id]).map((id) => ({ stage: id, ...stepBoard(ctx, id) }));
    if (opt.json) { console.log(JSON.stringify(boards, null, 2)); return; }
    if (!boards.some((b) => b.rows.length)) { console.log('This product has no steps of the design system to run.'); return; }
    const label = { open: 'not built yet', submitted: `handed in, waits for the ${roleTitle('design-auditor')}`, checked: `checked, waits for the ${LEAD_ROLE}`, back: 'sent back', changed: 'changed since it was confirmed', confirmed: 'confirmed' };
    for (const b of boards) for (const r of b.rows) console.log(`  ${r.status === 'confirmed' ? 'x' : ' '} ${r.n}. ${r.title} (${phaseName(b.stage)}): ${label[r.status]}${r.round ? `, round ${r.round}` : ''}${r.confirmed ? (r.confirmed.as_published ? `, as published in version ${r.confirmed.as_published}` : `. Why: ${r.confirmed.why}`) : ''}`);
  },
};
