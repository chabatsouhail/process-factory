// The takeover: standing in for the user while they are away.
import path from 'node:path';
import {
  allowedIn, choiceName, DATA_MEANS, DESIGN_PHASES, importing, INTERFACE_FILE, interfaceAnswers, LEAD_ROLE, phaseName, pipelineOf, readJson, TAKEOVER_FILE,
  TAKEOVER_TOUCHES, TAKEOVER_WAITS, takeoverStanding, WORDS_DIRNAME, writeJson,
} from '../lib.mjs';
import { TAKEOVER_KINDS, takeoverMark, takeoverMarks } from '../spec.mjs';
import { touchedSince } from '../unsaved.mjs';
import { live } from './base.mjs';
import { MAX_ROUNDS_BEFORE_ESCALATION, MIN_WHY_CHARS, now, refuse, tryState } from './core.mjs';
import { solutions } from './record.mjs';
import { lockDir } from './saving.mjs';
import { openQuestions } from './words.mjs';

// ---------- takeover ----------
// While the user is away the Product Manager (the lead conversation) can
// stand in for them, so that the work does not stop. It starts on the user's
// own message and ends with their next one. While it runs the Product
// Manager decides what the user would decide and confirms phases for them.
// What never changes: every auditor still passes a phase before it is
// confirmed, and nobody overrules one. The user picks one of three. With
// Full Permissions everything is decided and done for them, and data and
// files that git holds no copy of may be changed or deleted; which ones
// were is shown to them when they are back (unsaved.mjs). With Restricted Permissions three
// things wait for them: an export, putting the product online, and any
// change to such data and files. Custom Instructions is Full with what they
// wrote, and their words win where they differ. Opening accounts or
// spending money is lifted by no choice, only by
// their own words naming it; erasing git history is lifted by nothing. The
// hooks refuse what waits (guard.mjs).
// Everything decided for the user is kept, with the reason, and shown to
// them first when they are back. A phase confirmed for them is theirs to
// keep or reopen, and nothing is exported until they have kept every one.

// How many of the user's latest messages may make up the start of a
// takeover: the request, their choice on the card, their own instructions.
export const TAKEOVER_START_MESSAGES = 3;
export function writeTakeover(rootDir, record) {
  writeJson(path.join(rootDir, TAKEOVER_FILE), record);
}
// The first message the user writes ends a takeover. Every command looks.
export function settleTakeover(rootDir) {
  const s = takeoverStanding(rootDir);
  if (!s.record.active || s.ended_by === null) return;
  // Which files git holds no copy of were changed or deleted is settled here.
  let touched = null;
  try { touched = touchedSince(rootDir, s.record.active.n, { close: true }); } catch { /* shown as unknown */ }
  const done = { ...s.record.active, ended_at: now(), ended_by: s.ended_by, ...(touched ? { unsaved: { ...(s.record.active.unsaved || {}), touched } } : {}) };
  writeTakeover(rootDir, { n: s.record.n, active: null, log: [...s.record.log, done] });
  live.takeoverNotice = `TAKEOVER ${done.n} HAS ENDED: ${done.by} wrote again (message ${s.ended_by}). From now on nothing is decided or confirmed for them, and nothing is refused in their name any more. Before anything else, show them what was decided while they were away, riskiest first: run "takeover report" and give them the page it writes. Each phase confirmed for them is theirs to keep or reopen, in their own words.${touched && touched.length ? ` ${touched.length} file(s) that git holds no copy of were changed or deleted while they were away: the report lists them.` : ''}`;
}
export function requireTakeover(ctx, verb) {
  const s = takeoverStanding(ctx.rootDir);
  if (s.active) return s.active;
  if (s.unverifiable) refuse(`A takeover is on record, but the record of the user's messages cannot be checked on this machine, so nothing shows that they are still away. Nothing is decided for them here: you cannot ${verb}. Tell them where things stand and end your turn.`);
  refuse(`No takeover is running, so you cannot ${verb}. Only the user's own words decide: present it to them and end your turn. A takeover starts only when they ask for one (/atelier:takeover), and ends with their next message.`);
}
// "--for-user --why ..." on a command that records a decision of the user:
// the Product Manager decides it for them. Only in a takeover, and only with
// the reason the user would agree, which they read when they are back.
export function forUser(ctx, opt, verb) {
  if (!opt['for-user']) return null;
  if (opt.by !== undefined || opt.words !== undefined) refuse('Give a decision once: the user\'s own (--by and --words), or yours for them in a takeover (--for-user --why "...").');
  const tk = requireTakeover(ctx, verb);
  const why = typeof opt.why === 'string' ? opt.why.trim() : '';
  if (why.length < MIN_WHY_CHARS) refuse(`Deciding for the user needs the reason they would say yes: --why "<from their goal, their own words and what the auditors found>". Reread the goal in the spec, what they wrote (${path.basename(ctx.rootDir)}/${WORDS_DIRNAME}/, the notes, the words they confirmed) and the audit reports first, and write the reason in full sentences: they read it when they are back. If you cannot write one honestly, do not ${verb}.`);
  return { tk, why, by: `${LEAD_ROLE} for ${tk.by}` };
}
// One line of what happened in the takeover, kept for the user's return.
export function takeoverEntry(rootDir, entry) {
  const s = takeoverStanding(rootDir);
  if (!s.active) return;
  s.active.entries = [...(Array.isArray(s.active.entries) ? s.active.entries : []), { at: now(), ...entry }];
  writeTakeover(rootDir, { n: s.record.n, active: s.active, log: s.record.log });
}
export function touchesOf(opt) {
  const list = typeof opt.touches === 'string' ? opt.touches.split(',').map((x) => x.trim()).filter(Boolean) : [];
  const off = list.filter((x) => !TAKEOVER_TOUCHES.includes(x));
  if (off.length) refuse(`--touches names what an answer bears on, so that the user sees it first: ${TAKEOVER_TOUCHES.join(', ')} (several with commas). Not: ${off.join(', ')}.`);
  return list;
}
// A spec may hold answers the Product Manager gave for the user in a
// takeover, in place of their own words. Each names its takeover. It counts
// while that takeover runs, or when the user has since confirmed a spec that
// held it. Anything else was never decided by anyone.
export function takeoverMarkProblems(ctx, spec) {
  const marks = takeoverMarks(spec);
  if (!marks.length) return [];
  const tk = takeoverStanding(ctx.rootDir).active;
  let kept = [];
  try { kept = takeoverMarks(readJson(path.join(lockDir(ctx.solutionDir, importing(ctx.state) ? 'process-found' : 'spec'), 'files', 'spec.json'))); } catch { /* no confirmed copy */ }
  const same = (a, b) => a.where === b.where && a.n === b.n && a.kind === b.kind && a.why === b.why && a.statement === b.statement;
  const out = [];
  for (const m of marks) {
    if (!takeoverMark(m)) { out.push(`ASK USER ${m.where}: its "takeover" mark is not complete. It reads { "n": <the takeover's number>, "kind": "${TAKEOVER_KINDS.join('" | "')}", "why": "<why this answer>" }, with "touches" (${TAKEOVER_TOUCHES.join(', ')}) when it bears on one of them.`); continue; }
    if ((tk && m.n === tk.n) || kept.some((k) => same(k, m))) continue;
    out.push(`ASK USER ${m.where}: it is marked as decided for the user in takeover ${m.n}, and no such takeover is running. Only the user's own words settle it now: take the mark away, so that it stands as the team's proposal and they answer it on the review page.`);
  }
  return out;
}
// What the form chosen for a design phase asks of it, for a refusal.
export function formNote(ctx, stageId) {
  if (!DESIGN_PHASES[stageId]) return '';
  const all = interfaceAnswers(ctx.solutionDir);
  const a = all.phases[stageId];
  if (!all.declared) return ` No ${INTERFACE_FILE} says which form this phase takes for this product, so it is drawn as screens.`;
  return a.applies ? ` The design direction chose this form for the phase: ${a.form} (${INTERFACE_FILE}).` : ` The design direction says the question of this phase does not apply to this product (${INTERFACE_FILE}): the phase holds that one file, with the reason.`;
}
// Everything the user reads first when they are back, riskiest first.
// The files git holds no copy of that were changed or deleted in a takeover.
export function unsavedFor(rootDir, tk) {
  const u = tk.unsaved || {};
  let touched = null;
  try { touched = touchedSince(rootDir, tk.n); } catch { /* unreadable */ }
  if (!touched && Array.isArray(u.touched)) touched = u.touched;
  return { count: u.count || 0, failed: u.failed || null, known: Boolean(touched), touched: touched || [], closed: Boolean(tk.ended_at) };
}
export function awayData(rootDir, tk) {
  const entries = Array.isArray(tk.entries) ? tk.entries : [];
  const slugs = solutions(rootDir);
  const goals = [];
  const fromSpec = [];
  const phases = [];
  const failing = [];
  const open = [];
  for (const slug of slugs) {
    const dir = path.join(rootDir, slug);
    const state = tryState(dir);
    if (!state) continue;
    let spec = null;
    try { spec = readJson(path.join(dir, 'spec.json')); } catch { /* none */ }
    for (const m of spec ? takeoverMarks(spec) : []) {
      if (m.n !== tk.n) continue;
      if (m.where === 'goal') goals.push({ slug, name: state.name || slug, text: m.statement, why: m.why });
      else fromSpec.push({ slug, kind: m.kind, text: `${m.where}: ${m.statement}`, why: m.why, touches: Array.isArray(m.touches) ? m.touches : [], stage: 'spec' });
    }
    for (const stage of pipelineOf(state)) {
      const st = state.stages[stage.id];
      const c = st.confirmed && st.confirmed.takeover;
      if (c && c.n === tk.n) phases.push({ slug, name: state.name || slug, stage: stage.id, title: phaseName(stage.id), why: c.why, at: st.confirmed.at, endorsed: c.endorsed || null, valid: st.status === 'confirmed' });
      else if (!st.confirmed && st.last_failure && (st.fails || 0) >= MAX_ROUNDS_BEFORE_ESCALATION) failing.push({ slug, name: state.name || slug, title: phaseName(stage.id), round: st.round, summary: st.last_failure.summary, reports: st.last_failure.reports || [] });
    }
    for (const q of openQuestions(state)) open.push({ slug, id: q.id, text: q.text, stage: q.stage });
  }
  const decided = [...fromSpec, ...entries.filter((e) => e.kind === 'choice' || e.kind === 'assumption')];
  const sensitive = decided.filter((e) => e.kind === 'assumption' && (e.touches || []).length);
  return {
    takeover: tk,
    unsaved: unsavedFor(rootDir, tk),
    goals,
    sensitive,
    assumptions: decided.filter((e) => e.kind === 'assumption' && !(e.touches || []).length),
    choices: decided.filter((e) => e.kind === 'choice'),
    phases,
    notes: entries.filter((e) => e.kind === 'note'),
    waiting: entries.filter((e) => e.kind === 'waiting'),
    done: entries.filter((e) => e.kind === 'done'),
    failing,
    open,
  };
}
// What became of the files git holds no copy of, in plain lines.
export function unsavedLines(u) {
  if (!u.known) return `Files git holds no copy of: ${u.failed ? `they could not be listed when the takeover started (${u.failed})` : 'the list made when the takeover started is not on this machine'}, so nothing shows which were changed or deleted.`;
  if (!u.touched.length) return `Files git holds no copy of: none of the ${u.count} that existed when the takeover started was changed or deleted${u.closed ? '' : ' so far'}.`;
  return [`Files git holds no copy of that were changed or deleted${u.closed ? '' : ' so far'} (nothing can put them back):`, ...u.touched.map((k) => `  - ${k.path} (${k.what})`)].join('\n');
}
// The limits of a running takeover, said with every instruction.
export function takeoverNote(ctx, tk) {
  const allowed = Object.keys(TAKEOVER_WAITS).filter((k) => allowedIn(ctx.rootDir, tk, k));
  const waits = Object.keys(TAKEOVER_WAITS).filter((k) => !allowed.includes(k));
  const u = tk.unsaved || {};
  const free = Boolean(allowedIn(ctx.rootDir, tk, 'data'));
  const copies = ` Files git tracks need no care: git keeps every version, so source files, specs and designs are changed or deleted wherever the work needs it. ${free ? `Data and files that git holds no copy of may be changed or deleted where the work needs it. Nothing can put them back, so say each such change with its reason (takeover decide); ${u.failed ? 'which files those are could not be listed here.' : `the ${u.count || 0} such files found when this takeover started are listed, and ${tk.by} is shown which of them were touched.`}` : `Data and files from before this takeover that git holds no copy of (${u.failed ? 'they could not be listed here' : `${u.count || 0} files here`}, and any data kept on a server) are left exactly as they are: work on new files or on copies you make. The workshop refuses a change to them by a file tool and by the shell commands it knows; it cannot see every command, so you run none that would change them.`} ${DATA_MEANS}`;
  return `\nTAKEOVER ${tk.n} IS RUNNING (${choiceName(tk.choice)}): you stand in for ${tk.by} until they write again. Do not stop to ask them anything: decide what they would decide, from their goal and their own words, and record every decision with its reason (takeover decide, answer --decided, confirm --for-user). What they never said: a preference you decide and mark as a choice; a fact you assume with the most cautious answer, mark as an assumption, and have built as a setting where it can be. The auditors are never skipped and never overruled.${waits.length ? ` These wait for them and are only noted (takeover waiting). The workshop refuses the commands it knows for them; it cannot see every other way to do them, so you take none: ${waits.map((k) => TAKEOVER_WAITS[k]).join('; ')}.` : ''}${allowed.length ? ` Allowed for this takeover only, by their choice or by name: ${allowed.map((k) => TAKEOVER_WAITS[k]).join('; ')}.` : ''}${(tk.leave || []).length ? ` They told you to leave these subjects to them, so a question about one stays open and the work carries on around it: ${tk.leave.join('; ')}.` : ''}${(tk.note_on || []).length ? ` They asked for a note of every change in: ${tk.note_on.join('; ')} (takeover note).` : ''}${tk.instructions ? ` Their instructions for this takeover, as you understood them: ${tk.instructions}` : ''}${copies}`;
}
