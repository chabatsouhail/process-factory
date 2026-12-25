// The commands that show something and change nothing of the work.
import fs from 'node:fs';
import path from 'node:path';
import { COSTS_FILE, readCosts, sumCosts } from '../costs.mjs';
import { BASE, BASE_NAME } from '../editions.mjs';
import * as FACTS from '../facts.mjs';
import * as G from '../guidebook.mjs';
import {
  Damaged, firstOpenStage, idsOf, IMPORT_STEPS, importing, LEAD_ROLE, loadBuildPlan, makersOf, readTurn, roleTitle, saveState, SPRINT_CHECKERS, STAGES,
  stageValidity, takeoverStanding, trustedMessages, unendorsedStages, USER_ROLE, whoAll,
} from '../lib.mjs';
import { checkSpec, renderSpec, specIds } from '../spec.mjs';
import { Refusal } from './base.mjs';
import { context, now, refuse } from './core.mjs';
import { listed } from './handin.mjs';
import { damagedMessage, formatCheck, nextAction, stageRows } from './next.mjs';
import { editionRows, guideBook, guideLines, writeGuidebook, writeReview } from './pages.mjs';
import { lastExports } from './product.mjs';
import { loadSpec, log, requireStage, solutions } from './record.mjs';
import { countGaps, formatGaps, short, traceReport } from './rerun.mjs';
import { checkpoint } from './saving.mjs';
import { generatedFiles, writeGenerated } from './system.mjs';
import { RELEASE_QUESTIONS, requireUserWords } from './versions.mjs';
import { openQuestions, quoted } from './words.mjs';

export const commandsViews = {
  check({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    const result = checkSpec(loadSpec(ctx.solutionDir));
    if (opt.json) console.log(JSON.stringify(result, null, 2));
    else console.log(formatCheck(result));
    if (!result.ok) process.exitCode = 1;
  },

  render({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    const lock = (ctx.state.stages.spec || {}).confirmed;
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
      try {
        const c = context(opt, slug);
        return { slug, name: c.state.name, importing: importing(c.state), imported: Boolean(c.state.imported), stages: stageRows(c), next: nextAction(c), recent: c.state.history.slice(-6), questions: openQuestions(c.state), unendorsed: unendorsedStages(c.state), change: c.state.change || null, release: c.state.releases || 0, editions: [{ id: BASE, name: BASE_NAME, for: [], extensions: [], settings: 0, problems: [], agreed: true, standing: null, tested: null }, ...editionRows(c)].map((e) => { const last = lastExports(c).get(e.id); return { ...e, exported_release: last ? last.release : null, exported_at: last ? last.at : null, behind: Boolean(last) && last.release < (c.state.releases || 0) }; }) };
      } catch (e) {
        if (!(e instanceof Damaged)) throw e;
        return { slug, damaged: damagedMessage(ctx.rootDir, slug, e) };
      }
    });
    if (opt.json) { console.log(JSON.stringify(all, null, 2)); return; }
    const running = takeoverStanding(ctx.rootDir).active;
    if (running) console.log(`TAKEOVER ${running.n} IS RUNNING: the ${LEAD_ROLE} stands in for ${running.by} until they write again (see: takeover).`);
    for (const s of all) {
      if (s.damaged) { console.log(`\n${s.slug}\n  ! ${s.damaged}`); continue; }
      console.log(`\n${s.name} (${s.slug})${s.importing ? ', being imported' : s.imported ? ', imported' : ''}`);
      for (const r of s.stages) console.log(`  ${r.mark} ${r.phase}. ${`${r.title} (${r.id})`.padEnd(62)} ${r.label}`);
      console.log(`  Next: ${s.next.instruction.split('\n')[0]}`);
      if (s.change) console.log(`  Change ${s.change.n} is running${s.change.ids.length ? `: ${short(s.change.ids, 12)}` : ''} (see: changes ${s.slug})`);
      if (s.editions.length > 1 || s.editions.some((e) => e.exported_release !== null)) for (const e of s.editions) console.log(`  Edition ${e.name || e.id}${e.for.length ? ` (for ${e.for.join(', ')})` : ''}: ${e.problems.length ? `needs correcting (${e.problems[0]})` : `${e.id === BASE ? 'the core alone' : e.extensions.length ? `extensions ${e.extensions.join(', ')}` : 'no extension'}${e.settings ? `; ${e.settings} setting(s) differ from the standard` : ''}`}${e.standing ? `; ${e.standing.toUpperCase()} (edition ${s.slug} ${e.id} --by <name> --words "<their reply>")` : ''}${e.tested === false ? `; NOT TESTED SINCE IT OR THE PRODUCT CHANGED (prove ${s.slug})` : ''}; ${e.exported_release === null ? 'never exported' : e.behind ? `EXPORTED AT RELEASE ${e.exported_release}, the product is at release ${s.release}: its export misses what changed since` : `exported at release ${e.exported_release}, up to date`}`);
      if (s.unendorsed.length) console.log(`  Confirmed for the user in a takeover, waiting for their word (keep or reopen): ${s.unendorsed.join(', ')}. Not exported until then. See: takeover report`);
      if (s.questions.length) console.log(`  Open domain questions: ${s.questions.map((q) => q.id).join(', ')} (see: questions ${s.slug})`);
      if (pos[0]) { console.log('  Recent:'); for (const h of s.recent) console.log(`    ${h.at.slice(0, 16).replace('T', ' ')} ${h.event} ${h.stage} ${h.detail}`); }
    }
  },

  generate({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    const open = firstOpenStage(ctx.rootDir, ctx.solutionDir, ctx.state);
    const st = open ? ctx.state.stages[open.id] : null;
    if (!open || !['prototype', 'build'].includes(open.id) || st.status !== 'in_progress') refuse('"generate" writes the tokens and the component styles into the prototype, and the tokens, the component styles, the message wording and the settings into the code. It runs while the prototype phase or the build phase is in progress. Every hand-in writes them too, so nobody has to remember to.');
    const files = generatedFiles(ctx, open.id);
    if (!files.length) refuse(open.id === 'prototype' ? 'Nothing is generated for this prototype: it is not made of pages that open in a browser, so it reads the tokens of the design system itself (design/visual/system/tokens.json).' : 'The build plan names no tokens_path, messages_path or settings_path, so there is nothing to generate.');
    const wrote = writeGenerated(ctx, open.id);
    for (const label of wrote) console.log(`Wrote ${label}`);
    if (!wrote.length) console.log('Every generated file is already what the design system, the message wording and the settings produce.');
  },

  // What the product cost so far and which checks found something. It is read
  // by the person who decides; no command skips a check because of it.
  costs({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    if (!ctx.state) refuse('Usage: costs <slug> [--json]');
    const sum = sumCosts(readCosts(ctx.solutionDir));
    let size = null;
    try {
      const spec = loadSpec(ctx.solutionDir);
      const plan = loadBuildPlan(ctx.solutionDir) || {};
      size = { ids_in_the_spec: Object.values(specIds(spec)).flat().length, slices: Array.isArray(plan.slices) ? plan.slices.length : 0 };
    } catch (e) { if (!(e instanceof Refusal)) throw e; }
    if (opt.json) { console.log(JSON.stringify({ solution: ctx.slug, size, ...sum }, null, 2)); return; }
    if (!sum.since) { console.log(`Nothing is counted for ${ctx.slug} yet. Every agent run that is handed in, and every check the orchestrator makes, is counted from its next hand-in on.`); return; }
    console.log(`${ctx.state.name}: ${sum.agent_runs} agent run(s) handed in since ${sum.since.slice(0, 10)}${size ? `, for a product of ${size.ids_in_the_spec} id(s) in the spec and ${size.slices} slice(s)` : ''}.`);
    const levels = (x) => ['blocking', 'major', 'minor'].filter((k) => x[k]).map((k) => `${x[k]} ${k}`).join(', ') || 'nothing';
    console.log('By phase:');
    for (const p of sum.phases) console.log(`  ${p.phase}: ${p.makers} run(s) that made something, ${p.checkers} that checked it and found ${levels(p)}; ${p.code_checks} check(s) by code, ${p.code_found} of them found something`);
    if (sum.checkers.length) console.log('Who checked, and what came of it:');
    for (const c of sum.checkers) console.log(`  ${roleTitle(c.agent)} at ${c.phase}: ${c.runs} run(s), sent the work back ${c.sent_back} time(s), found ${levels(c)}${c.ran_at.length ? ` (ran at ${c.ran_at.join('; ')})` : ''}`);
    if (sum.code_checks.length) console.log('What the orchestrator checked by code:');
    for (const c of sum.code_checks) console.log(`  ${c.check}: ran ${c.ran} time(s), found something ${c.found_something} time(s)`);
    if (sum.unread) console.log(`${sum.unread} line(s) of ${COSTS_FILE} cannot be read and are not counted.`);
    const k = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} million` : n >= 1e3 ? `${Math.round(n / 1e3)} thousand` : String(n));
    if (sum.measured_runs) console.log(`Tokens and time, read from the transcripts of ${sum.measured_runs} of ${sum.agent_runs} agent run(s): ${k(sum.tokens.input + sum.tokens.cache_write)} tokens read new, ${k(sum.tokens.cache_read)} read again from the cache, ${k(sum.tokens.output)} written, in ${sum.minutes} minute(s) of agent time.`);
    else console.log('Tokens and time are not known: Claude Code keeps the transcript of an agent on the machine it ran on, and none was found here.');
    for (const p of sum.phases.filter((x) => x.measured)) console.log(`  ${p.phase}: ${k(p.tokens.input + p.tokens.cache_write)} read new, ${k(p.tokens.cache_read)} from the cache, ${k(p.tokens.output)} written, ${Math.round(p.minutes * 10) / 10} minute(s)`);
    console.log('Not counted: an agent that handed nothing in, a report that had to be written again, and what the Product Manager itself used. A check that found nothing here may still find something in the next product: nothing is skipped because of these numbers.');
  },

  // The guidebook: every workflow as walks the user can follow, as far as the
  // work has come. With no more words it writes the page and changes nothing.
  guidebook({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    if (!ctx.state) refuse('Usage: guidebook <slug> [record | withdraw <walk>]');
    const sub = pos[1] || 'show';
    if (importing(ctx.state)) refuse(`${ctx.slug} is being imported: an import records the product as it is. Its walks come with the first change made to it.`);
    const g = (ctx.state.guidebook ||= { marks: {} });
    g.marks ||= {};
    if (!G.hasWalks(ctx.solutionDir)) refuse(`${ctx.slug} has no guidebook yet: its walks are written in phase 1, with the spec (${G.WALKS_FILE}).`);
    if (sub === 'show') {
      const page = writeGuidebook(ctx);
      if (!page) refuse(`The guidebook of ${ctx.slug} cannot be made: ${G.readWalks(ctx.solutionDir).problem || 'its spec cannot be read'}`);
      const { lines, short, count } = guideLines(ctx, page.book);
      if (opt.json) { console.log(JSON.stringify({ page: page.rel, walks: page.book.walks.map((w) => ({ id: w.walk.id, name: w.walk.name, workflow: w.workflow.id, kind: w.kind, level: w.level, digest: w.digest })), marks: G.standing(page.book, g.marks).map(({ m, ...rest }) => ({ ...rest, comment: m ? m.comment : undefined })), ten_minutes: short, checked: count }, null, 2)); return; }
      console.log(`Wrote ${page.rel}: the guidebook of ${ctx.state.name || ctx.slug}, ${page.book.walks.length} walk(s), ${count.checked} marked as working by the user as they stand now.`);
      console.log(lines.join('\n'));
      console.log(`Give the user that page: one file they can open anywhere. With ten minutes, the route is ${short.join(', ')}. They mark each walk, press "Copy my results" and paste them into the chat; then: guidebook ${ctx.slug} record`);
      checkpoint(ctx, 'guidebook written');
      return;
    }
    const book = guideBook(ctx);
    if (!book) refuse(`The guidebook of ${ctx.slug} cannot be read: ${G.readWalks(ctx.solutionDir).problem || 'its spec cannot be read'}`);
    if (sub === 'record') {
      // The marks are read from the user's own message, never from what the command says.
      let message;
      const turn = readTurn(ctx.rootDir);
      if (turn === null) {
        if (typeof opt.text !== 'string' || !opt.text.includes(G.RESULTS_OPENING)) refuse(`No hook keeps the user's messages here, so their results are given as they pasted them: --text "<the whole message, which starts with '${G.RESULTS_OPENING}'>".`);
        message = { turn: null, at: now(), text: opt.text };
      } else {
        const trusted = trustedMessages(ctx.rootDir);
        if (trusted === null || trusted.problem) refuse('No message of the user that can be trusted is on record in this workspace, so no result can be recorded in their name. Their next message is kept.');
        message = [...trusted.messages].reverse().find((m) => String(m.text).includes(G.RESULTS_OPENING));
        if (!message) refuse(`Nothing the user wrote holds guidebook results (a message that starts with "${G.RESULTS_OPENING}"). They press "Copy my results" on the guidebook and paste what it copies into the chat. A mark is theirs alone: never write one for them.`);
        if (g.recorded_turn && message.turn <= g.recorded_turn) { console.log(`The user's latest results (message ${message.turn}) are already on record. Nothing new to record.`); return; }
      }
      const results = G.parseResults(message.text);
      const answers = G.parseAnswers(message.text);
      if (!results.length && !answers.length) refuse('That message opens like guidebook results and holds no line that can be read as one ("- WK-01 [1a2b3c4d] works"). Ask the user to press "Copy my results" again and paste it whole.');
      const byId = new Map(book.walks.map((w) => [w.walk.id, w]));
      const done = [];
      const old = [];
      for (const r of results) {
        const w = byId.get(r.walk);
        if (!w) { old.push(`${r.walk}: there is no such walk now`); continue; }
        if (w.digest !== r.digest) { old.push(`${r.walk}: it changed after the page they marked it on was made`); continue; }
        g.marks[r.walk] = { mark: r.mark, digest: w.digest, parts: w.parts, level: w.level, ...(r.step ? { step: r.step } : {}), ...(r.comment ? { comment: r.comment } : {}), at: message.at || now(), turn: message.turn };
        done.push(r);
      }
      // Their answers to the team's proposals, each bound to the text it was given to.
      const pointOf = new Map(book.points.map((p) => [p.key, p]));
      const agreed = (ctx.state.agreed ||= {});
      const answered = [];
      for (const a of answers) {
        const p = pointOf.get(a.key);
        if (!p) { old.push(`${a.key}: there is no such statement now`); continue; }
        if (p.digest !== a.digest) { old.push(`${a.key}: it was reworded after the page they answered it on was made`); continue; }
        if (p.state === 'said' || p.state === 'code') continue;
        agreed[a.key] = { answer: a.answer, digest: p.digest, ...(a.comment ? { comment: a.comment } : {}), at: message.at || now(), turn: message.turn };
        answered.push(a);
      }
      if (message.turn !== null) g.recorded_turn = message.turn;
      log(ctx.state, 'guidebook-marks', null, `${done.filter((r) => r.mark === 'works').length} works, ${done.filter((r) => r.mark === 'wrong').length} wrong; ${answered.filter((a) => a.answer === 'agree').length} proposals agreed, ${answered.filter((a) => a.answer === 'change').length} to change`);
      saveState(ctx.solutionDir, ctx.state);
      const page = writeGuidebook(ctx);
      checkpoint(ctx, 'the user\'s guidebook results recorded');
      const wrong = done.filter((r) => r.mark === 'wrong');
      console.log(`Recorded from the user's own message: ${done.filter((r) => r.mark === 'works').length} walk(s) work, ${wrong.length} wrong.`);
      for (const r of wrong) console.log(`  WRONG ${r.walk}${r.step ? `, step ${r.step}` : ''} (${String(byId.get(r.walk).walk.name).trim()}): "${r.comment || 'no comment given'}"`);
      const change = answered.filter((a) => a.answer === 'change');
      if (answered.length) console.log(`Their answers to the team's proposals: ${answered.length - change.length} agreed, ${change.length} to change.`);
      for (const a of change) console.log(`  CHANGE ${a.key} (${pointOf.get(a.key).text.slice(0, 120)}): "${a.comment || 'no comment given'}"`);
      if (change.length) console.log(`Each statement they asked to change blocks the confirmation of phase 1 until it reads differently. What they wrote is their own words: copy it into a note (quote ${ctx.slug} --message ${message.turn ?? '<n>'} --to notes/<file>.md), and the ${roleTitle('spec-writer')} rewrites the statement from it${ctx.state.stages.spec.status === 'confirmed' ? ` (phase 1 is confirmed: reopen ${ctx.slug} spec --reason "...")` : ''}.`);
      if (old.length) console.log(`Not recorded, because the guidebook has moved on since their page was made:\n${listed(old)}\nGive them the fresh page${page ? ` (${page.rel})` : ''} and ask them to look at those again.`);
      if (wrong.length) console.log(`Each wrong mark blocks every confirmation until it is put right. Decide which phase the fault belongs to, by what the user wrote: the story is phase 1, the order of the steps phase 3, where things are phase 4, how it looks or responds phases 5 and 6, what the product really does phase 8. If the phase is the one in progress, its maker fixes it; if it is confirmed, reopen it (reopen ${ctx.slug} <stage> --reason "<their words>"). Then the user checks the walk again.`);
      return;
    }
    if (sub === 'withdraw') {
      const id = String(pos[2] || '').toUpperCase();
      const m = g.marks[id];
      if (!m) refuse(`No mark of the user is on record for "${id}".`);
      if (typeof opt.by !== 'string' || typeof opt.words !== 'string' || !opt.words.trim()) refuse('A mark is taken back in the user\'s own words: --by <name> --words "<their reply>".');
      const quoted = requireUserWords(ctx, opt, m.turn, `take back their mark on ${id}`, m.at);
      delete g.marks[id];
      log(ctx.state, 'guidebook-mark-withdrawn', null, `${id} (${m.mark}) by ${opt.by}: "${opt.words.trim()}"${quoted ? '' : ' (not checked)'}`);
      saveState(ctx.solutionDir, ctx.state);
      writeGuidebook(ctx);
      checkpoint(ctx, `the user took back their mark on ${id}`);
      console.log(`The mark on ${id} ("${m.mark}") is taken back, in the user's words.`);
      return;
    }
    refuse('Usage: guidebook <slug> [record | withdraw <walk> --by <name> --words "..." | open <phase> | add <phase>]');
  },

  review({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    if (!ctx.state) refuse('Usage: review <slug> [stage]');
    const ids = pos[1] ? [requireStage(ctx, pos[1]).id] : idsOf(ctx.state).filter((id) => ctx.state.stages[id].status !== 'pending');
    if (!ids.length) { console.log('Nothing to review yet: no phase has started.'); return; }
    for (const id of ids) {
      const page = writeReview(ctx, id);
      console.log(page.rel ? `Wrote ${page.rel}` : page.error);
    }
    checkpoint(ctx, 'review pages written');
  },

  // Facts of the workshop that exist in code, for the texts that refer to them.
  facts({ pos }) {
    const topic = pos[0];
    if (!topic) { console.log(`Facts the orchestrator holds in code. Run: facts <topic>\n${Object.entries(FACTS.FACT_TOPICS).map(([k, v]) => `  ${k}: ${v}`).join('\n')}`); return; }
    const text = FACTS.factsText(topic, { releaseQuestions: RELEASE_QUESTIONS });
    if (text === null) refuse(`"${topic}" is no topic of facts. Topics: ${Object.keys(FACTS.FACT_TOPICS).join(', ')}.`);
    console.log(text);
  },

  stages() {
    const show = (list) => list.forEach((x, i) => console.log(`${i + 1}. ${x.title} (stage "${x.id}"; model steps: ${x.steps}).\n   Maker${makersOf(x).length > 1 ? 's' : ''}: ${whoAll(makersOf(x))}.\n   ${x.auditors.length ? `Auditors: ${whoAll(x.auditors)}.` : 'Checked by the orchestrator itself, which runs the product\'s own commands.'}${x.id === 'build' ? `\n   In sprints, one per slice: each is checked by ${whoAll(SPRINT_CHECKERS)}; all auditors check the whole product after the last sprint.` : ''}`));
    show(STAGES);
    console.log(`\nAn existing product is imported in five steps (import <slug> --name "Name"), which change no file of it:`);
    show(IMPORT_STEPS);
    console.log(`The user is the ${USER_ROLE}: they confirm every phase and every step, last.`);
  },
};
