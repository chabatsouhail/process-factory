// The user's words: the notes, the domain questions, and the one message that
// asks them.
import fs from 'node:fs';
import path from 'node:path';
import { namesId } from '../checks.mjs';
import { usageOf } from '../costs.mjs';
import * as G from '../guidebook.mjs';
import {
  exists, findQuoted, importing, isInside, LEAD_ROLE, listFiles, MIN_CLAUDE_CODE, plainWords, readReceipt, readTurn, roleTitle, sha256, trustedMessages,
  who, WORDS_DIRNAME, writeFileAtomic,
} from '../lib.mjs';
import * as PT from '../points.mjs';
import { takeoverMark } from '../spec.mjs';
import { MIN_REPORT_BYTES, now, refuse } from './core.mjs';
import { listed } from './handin.mjs';
import { agreedOf } from './pages.mjs';
import { counted, keepReport, loadSpec, log, ranAgent, wordsKey } from './record.mjs';
import { requireHooks, unchecked } from './versions.mjs';

// ---------- the user's words in the notes ----------
// The notes are the only source of domain facts, so what a note gives as the
// user's own words must be theirs. In a note, a quotation (lines that start
// with ">") is the user speaking, word for word. Each one is looked up in the
// signed record of their messages. One that was found once stays accepted,
// since the record lives on one machine and the notes travel with the
// project. Anything else in a note (what a file they handed over says, a
// summary) is written as plain text and says where it comes from.
export const noteKey = (words) => sha256(`note\n${plainWords(words)}`);
export function noteQuotes(solutionDir) {
  const out = [];
  const dir = path.join(solutionDir, 'notes');
  for (const file of listFiles(dir).filter((f) => /\.(md|markdown|txt)$/i.test(f))) {
    let text;
    try { text = fs.readFileSync(file, 'utf8'); } catch { continue; }
    let block = [];
    const close = () => { const words = block.join('\n').trim(); if (plainWords(words)) out.push({ rel: path.relative(solutionDir, file).split(path.sep).join('/'), words }); block = []; };
    for (const line of text.split(/\r?\n/)) { const m = line.match(/^\s{0,3}>\s?(.*)$/); if (m) block.push(m[1]); else if (block.length) close(); }
    if (block.length) close();
  }
  return out;
}
export function notesProblems(ctx) {
  const quotes = noteQuotes(ctx.solutionDir);
  const fresh = quotes.filter((q) => !ctx.state.accepted_notes.includes(noteKey(q.words)));
  if (!fresh.length) return [];
  const trusted = trustedMessages(ctx.rootDir);
  if (trusted === null) { requireHooks(ctx); if (unchecked(ctx)) { for (const q of fresh) ctx.state.accepted_notes.push(noteKey(q.words)); return []; } }
  const messages = trusted && !trusted.problem ? trusted.messages : [];
  const problems = [];
  for (const q of fresh) {
    if (findQuoted(messages, q.words, null)) ctx.state.accepted_notes.push(noteKey(q.words));
    else problems.push(`${q.rel} quotes the user with words that are in no message of theirs: "${q.words.replace(/\s+/g, ' ').slice(0, 140)}${q.words.length > 140 ? '…' : ''}"`);
  }
  return problems;
}
export const notesHelp = (rootDir) => `In notes/, a quotation (lines that start with ">") is the user's own words, copied from their message without a change: the orchestrator copies it with quote <slug> --message <n> --to notes/<file>.md, so nobody types it again. ${path.basename(rootDir)}/${WORDS_DIRNAME}/ holds every message word for word, with its number. What is not their own words (what a file they handed over says, a summary of a call) is written as plain text that names where it comes from.`;
// ---------- domain questions ----------
// Makers and auditors raise questions only the user can answer, in their
// reports. The orchestrator keeps each one open until the user's answer is
// recorded, and a stage cannot be confirmed while one is open.

export function domainQuestionsIn(text) {
  const after = text.split(/^##[ \t]+Domain questions[ \t]*$/mi)[1];
  if (after === undefined) return '';
  const body = after.split(/^#{1,2}[ \t]+\S/m)[0].trim();
  const plain = body.replace(/^[\s>*\-"'“”_.]+/, '').trim();
  if (!plain || (plain.length < 120 && /^(none|no questions?|nothing|n\/a|aucune?)\b/i.test(plain))) return '';
  return body;
}
// Each line of that section that ends with a question mark is one question
// of its own, so that each is put, answered and closed by itself.
export function registerQuestions(ctx, stageId, from, reportRel, text) {
  const body = domainQuestionsIn(text);
  if (!body) return null;
  const list = ctx.state.questions || (ctx.state.questions = []);
  const round = ctx.state.stages[stageId].round;
  if (list.some((q) => q.report === reportRel && q.round === round && q.stage === stageId)) return null;
  const lines = body.split(/\r?\n/).map((l) => l.replace(/^[\s>*\-•\d.)]+/, '').trim()).filter((l) => l.endsWith('?') && l.length >= 12);
  const ids = [];
  for (const one of lines.length ? lines : [body.replace(/\s+/g, ' ')]) {
    const id = `DQ-${String(list.length + 1).padStart(2, '0')}`;
    list.push({ id, stage: stageId, round, from, report: reportRel, text: one.replace(/\s+/g, ' ').slice(0, 600), at: now(), turn: readTurn(ctx.rootDir), status: 'open' });
    log(ctx.state, 'question', stageId, `${id} from ${from} (${reportRel})`);
    ids.push(id);
  }
  return ids.join(', ');
}
export const openQuestions = (state) => (state.questions || []).filter((q) => q.status === 'open');
export function questionsNote(ctx) {
  const open = openQuestions(ctx.state);
  if (!open.length) return '';
  const proposed = open.filter((q) => q.proposal);
  const ask = open.filter((q) => !q.proposal);
  const waits = proposed.length ? `\nQuestions the ${roleTitle(QUESTION_CHECKER)} judges before they close:\n${proposed.map((q) => `  ${proposalLine(q).replace('<slug>', ctx.slug)}`).join('\n')}` : '';
  if (!ask.length) return waits;
  return `${waits}\nOpen domain questions (no stage can be confirmed while one is open). They are put to the user in one message, which the orchestrator writes: ask ${ctx.slug} . Post it as it is, end your turn, then record their reply to each with: answer ${ctx.slug} <id> --by <name> --message <the number of their message> (or --words "<the whole sentence of theirs that answers it>")\n${ask.map((q) => `  ${q.id}${q.for_user ? ` (the ${roleTitle(QUESTION_CHECKER)} says it needs the user: ${q.for_user.report})` : ''} from ${q.from} at ${q.stage} (${q.report}): ${q.text.slice(0, 240)}${q.text.length > 240 ? '…' : ''}`).join('\n')}`;
}
// A question closed without the user: the Product Manager proposes it, and a
// fresh Domain Expert, who did not propose it, agrees or does not.
export const QUESTION_CHECKER = 'domain-guardian';
// The report on disk is the one its agent wrote: the guard lets nobody else
// write it and keeps a receipt of each write, outside the project. Where no
// hook runs there is no receipt, and the confirmation says "not checked".
export function writerProblem(ctx, rel, agent) {
  if (readTurn(ctx.rootDir) === null) return null;
  const file = path.join(ctx.solutionDir, rel);
  const r = readReceipt(file);
  const why = !r ? 'no agent wrote it through the guard on this machine' : r.agent !== agent ? `it was written by the agent "${r.agent}"` : r.sha !== sha256(fs.readFileSync(file)) ? 'it was changed after its agent wrote it' : null;
  return why ? `Report ${rel} is not taken: ${why}. A report counts when the agent it names (${agent}) wrote it itself with its file tools, in a run of its own, and nothing changed it since. Dispatch a fresh ${roleTitle(agent)} and have it write the report. A report written in another session or on another machine has no receipt here and is written again. (Needs Claude Code ${MIN_CLAUDE_CODE} or newer, which tells the guard which agent makes a call.)` : null;
}
export function requireWriter(ctx, rel, agent) {
  const off = writerProblem(ctx, rel, agent);
  if (off) refuse(off);
  const r = readReceipt(path.join(ctx.solutionDir, rel));
  return ranAt(r);
}
// What Claude Code said of the run that wrote a report: the model, the
// effort, and what its transcript shows it used.
export const ranAt = (r) => (r ? { model: r.model, effort: r.effort, ...usageOf(r) } : {});
export const ranWriting = (ctx, rel) => ranAt(readReceipt(path.join(ctx.solutionDir, rel)));
export const questionReport = (q) => `reports/questions/${q.id}-r${q.proposal.n}.md`;
export const proposalLine = (q) => `${q.id}: the ${LEAD_ROLE} proposes to close it without the user, because ${q.proposal.why.replace(/[.\s]+$/, '')}. Dispatch a fresh ${who(QUESTION_CHECKER)} with the question, that reason and the report that raised it (${q.report}). It writes ${questionReport(q)}: first line "# Question ${q.id} by ${QUESTION_CHECKER}, round ${q.proposal.n}", then "Verdict: agree" or "Verdict: disagree", then why, from the spec and the user's own words. Then: answer <slug> ${q.id} --checked`;
export function checkSettled(ctx, q) {
  if (!q.proposal) refuse(`Nothing was proposed for ${q.id}. A question that needs nothing from the user is closed in two steps: answer ${ctx.slug} ${q.id} --settled "<why>", then the ${roleTitle(QUESTION_CHECKER)} agrees.`);
  const rel = questionReport(q);
  const file = path.join(ctx.solutionDir, rel);
  if (!exists(file) || fs.statSync(file).size < MIN_REPORT_BYTES) refuse(`${rel} is not there, or too short to be a judgement. ${proposalLine(q).replace('<slug>', ctx.slug)}`);
  const text = fs.readFileSync(file, 'utf8');
  const heading = (text.split(/\r?\n/).find((l) => /^#\s/.test(l)) || '');
  if (!namesId(q.id, heading) || !new RegExp(`\\bby\\s+(?:atelier:)?${QUESTION_CHECKER}\\b`, 'i').test(heading) || !new RegExp(`\\bround\\s+${q.proposal.n}\\b`, 'i').test(heading)) refuse(`${rel} does not open with "# Question ${q.id} by ${QUESTION_CHECKER}, round ${q.proposal.n}". Only the ${roleTitle(QUESTION_CHECKER)}'s own report on this proposal counts.`);
  const verdicts = [...text.matchAll(/^[ \t]*(?:\*\*)?Verdict:(?:\*\*)?[ \t]*(agree|disagree)\b/gmi)].map((m) => m[1].toLowerCase());
  if (verdicts.length !== 1) refuse(`${rel} holds ${verdicts.length ? 'more than one verdict' : 'no line "Verdict: agree" or "Verdict: disagree"'}. The ${roleTitle(QUESTION_CHECKER)} corrects its report. Nobody else edits it.`);
  const ran = requireWriter(ctx, rel, QUESTION_CHECKER);
  keepReport(ctx, rel);
  ranAgent(ctx, q.stage, QUESTION_CHECKER, 'checker', { where: q.id, ...ran, ...counted(verdicts[0] === 'agree' ? 'pass' : 'fail', { blocking: 0, major: 0, minor: 0 }) });
  if (verdicts[0] === 'agree') {
    Object.assign(q, { status: 'settled', reason: q.proposal.why, checked: { by: QUESTION_CHECKER, report: rel, at: now() }, closed_at: now() });
    delete q.proposal;
    log(ctx.state, 'question-settled', q.stage, `${q.id}: ${q.reason} (${QUESTION_CHECKER} agrees, ${rel})`);
    return true;
  }
  q.for_user = { report: rel, at: now(), proposed: q.proposal.why };
  delete q.proposal;
  log(ctx.state, 'question-kept', q.stage, `${q.id}: ${QUESTION_CHECKER} does not agree that it needs nothing from the user (${rel})`);
  return false;
}
// The user's words, put into a file by the orchestrator and not typed again.
export const quoted = (text) => String(text).trim().split(/\r?\n/).map((l) => `> ${l}`.trimEnd()).join('\n');
export function writeNote(ctx, rel, heading, message, only = null) {
  const file = path.resolve(ctx.solutionDir, 'notes', rel.replace(/^notes\//, ''));
  if (!isInside(path.join(ctx.solutionDir, 'notes'), file) || !/\.md$/i.test(file)) refuse(`"${rel}" is not a note. The user's words go into a .md file in the solution's notes/ folder.`);
  const words = only === null ? message.text.trim() : only;
  const before = exists(file) ? `${fs.readFileSync(file, 'utf8').trimEnd()}\n\n` : `# ${path.basename(file, '.md')}\n\n`;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  writeFileAtomic(file, `${before}## ${heading}\n\nMessage ${message.turn}, ${String(message.at).slice(0, 16).replace('T', ' ')} UTC\n\n${quoted(words)}\n`);
  ctx.state.accepted_notes.push(noteKey(words));
  return path.relative(ctx.solutionDir, file).split(path.sep).join('/');
}
// ---------- asking the user ----------
// Everything the user is asked in the chat goes out in one message, which the
// orchestrator writes from the files: what the team understood, told back;
// the facts only they know, asked open; at most three real choices, each as
// two or three short stories; and the questions raised in reports. Everything
// else the team would decide is a proposal in the spec, answered on the
// review page. What was put, and when, is kept in the signed record: an
// answer counts only when the user wrote it after the question was put, to
// the question as it read then.
export const DRAFT_READ = 'reports/spec/domain-guardian-draft.md';
export const MIN_UNDERSTOOD = 80;
export function draftReadProblem(ctx) {
  const file = path.join(ctx.solutionDir, DRAFT_READ);
  const how = `Before the user is asked anything in phase 1, a fresh ${who('domain-guardian')} reads the draft (spec.json, ${G.WALKS_FILE}, the notes) for what only the user can know and the draft does not ask. It writes ${DRAFT_READ}: first line "# Draft read of spec by domain-guardian", then what is missing, and a last line "Verdict: ask" when the questions of the draft are the right ones, or "Verdict: add" with the questions to add. The ${roleTitle('spec-writer')} adds those to "open_questions" before the user is asked.`;
  if (!exists(file) || fs.statSync(file).size < MIN_REPORT_BYTES) return `${DRAFT_READ} is not there. ${how}`;
  const forged = writerProblem(ctx, DRAFT_READ, 'domain-guardian');
  if (forged) return forged;
  const text = fs.readFileSync(file, 'utf8');
  if (!/^#\s+Draft read of spec by (?:atelier:)?domain-guardian\b/im.test(text)) return `${DRAFT_READ} does not open with "# Draft read of spec by domain-guardian". ${how}`;
  const verdicts = [...text.matchAll(/^[ \t]*(?:\*\*)?Verdict:(?:\*\*)?[ \t]*(ask|add)\b/gmi)].map((m) => m[1].toLowerCase());
  if (verdicts.length !== 1) return `${DRAFT_READ} holds ${verdicts.length ? 'more than one verdict' : 'no line "Verdict: ask" or "Verdict: add"'}. ${how}`;
  if (verdicts[0] === 'add') return `The ${roleTitle('domain-guardian')} found questions the draft does not ask (${DRAFT_READ}). The ${roleTitle('spec-writer')} adds them to "open_questions" in spec.json, and a fresh ${roleTitle('domain-guardian')} reads the draft again.`;
  if (fs.statSync(file).mtimeMs < fs.statSync(path.join(ctx.solutionDir, 'spec.json')).mtimeMs) return `spec.json changed after the ${roleTitle('domain-guardian')} read the draft. A fresh one reads it again. ${how}`;
  return null;
}
export function composeAsk(ctx) {
  const st = ctx.state.stages.spec;
  const inSpec = st && st.status === 'in_progress' && !importing(ctx.state);
  const lines = [];
  const put = [];
  let waiting = 0;
  if (inSpec) {
    const spec = loadSpec(ctx.solutionDir);
    const off = PT.questionsProblems(spec, noteQuotes(ctx.solutionDir));
    if (off.length) refuse(`The questions of the draft cannot be put to the user as they are:\n${listed(off)}\n${PT.QUESTIONS_HELP}`);
    const open = PT.questionsOf(spec).filter((q) => !q.answer && !takeoverMark((spec.open_questions.find((x) => x.id === q.id) || {}).takeover));
    const first = !Object.keys(ctx.state.asked || {}).length;
    if (first) {
      const told = String(spec.understood || '').trim();
      if (told.length < MIN_UNDERSTOOD) refuse(`The first message to the user opens with what the team understood, told back in a few plain sentences, so that they can say what is wrong before anything is built on it. spec.json has no "understood" yet (at least ${MIN_UNDERSTOOD} characters, in the user's language, with no id and no word of the workshop).`);
      const draft = draftReadProblem(ctx);
      if (draft) refuse(draft);
      lines.push('Here is what I understood. Tell me what is wrong or missing.', '', told, '');
    }
    const facts = open.filter((q) => q.kind !== 'fork');
    const forks = open.filter((q) => q.kind === 'fork');
    if (facts.length) lines.push(first ? 'A few things only you know:' : 'Some things only you know:', ...facts.map((q, i) => `${i + 1}. ${q.question}`), '');
    if (forks.length) {
      lines.push(`${forks.length === 1 ? 'One choice' : `${forks.length} choices`} where the product could go more than one way. Which is closer to what you want?`, '');
      forks.forEach((q, i) => { lines.push(`${String.fromCharCode(65 + i)}. ${q.question}`, ...q.options.map((o) => `   - ${o.label}: ${o.story}`), ''); });
    }
    for (const q of open) put.push({ key: q.id, digest: q.digest });
    waiting = PT.standing(spec, agreedOf(ctx)).filter((p) => p.state === 'proposed').length;
  }
  const raised = openQuestions(ctx.state).filter((q) => !q.proposal);
  if (raised.length) lines.push(put.length ? 'The team also asks:' : 'The team has questions only you can answer:', ...raised.map((q) => `- ${q.text}`), '');
  if (inSpec && waiting) lines.push(`Everything else is written down as the team's proposal (${waiting} statement${waiting === 1 ? '' : 's'}). You will see each on the review page, where you can agree or change it. You do not need to answer them here.`);
  return { text: lines.join('\n').trim(), put, raised, inSpec };
}
// An answer in the spec counts when the orchestrator recorded it: from a
// message the user wrote after the question was put, to the question as it reads.
export function answersProblems(ctx, spec) {
  if (importing(ctx.state)) return [];
  const asked = ctx.state.asked || {};
  const out = [];
  for (const q of PT.questionsOf(spec)) {
    if (!q.answer) continue;
    const rec = asked[q.id];
    const how = `Put it to the user (ask ${ctx.slug}), end your turn, and record their reply with: answer ${ctx.slug} ${q.id} --by <name> --message <the number of their message>`;
    if (!rec || !rec.answer) out.push(`ASK USER ${q.id}: spec.json holds an answer the orchestrator did not record. ${how}`);
    else if (rec.digest !== q.digest) out.push(`ASK USER ${q.id}: the question was reworded after the user answered it, so their answer was to another question. ${how}`);
    else if (rec.answer.key !== wordsKey(q.answer.words)) out.push(`ASK USER ${q.id}: the answer in spec.json is not the one the orchestrator recorded from the user's message ${rec.answer.turn ?? ''}. Nobody types their words again. ${how}`);
  }
  return out;
}
