// The commands of the record: the user's messages, accepting and restoring,
// saving, the takeover.
import fs from 'node:fs';
import path from 'node:path';
import { commitAndPush, currentBranch, openRepo, productBranch, switchedOff, syncWork } from '../git.mjs';
import {
  allowedIn, asTyped, AWAY_PAGE, CHOICE_LIFTS, choiceName, Damaged, exists, findQuoted, firstOpenStage, forgetStateSignature, idsOf, listFiles, loadState,
  MESSAGES_FILE, NEVER_IN_TAKEOVER, OtherVersion, PART_NAMES, partDir, partOfStage, phaseName, plainWords, readJson, readManifest, readMessages, readTurn,
  readWorkspace, saveState, stageIndex, stageValidity, SYSTEM_PARTS, TAKEOVER_CHOICES, TAKEOVER_TOUCHES, TAKEOVER_WAITS, takeoverStanding, trustedMessages,
  unendorsedStages, USER_ROLE, WORDS_DIRNAME, WORKSPACE_FILE, writeFileAtomic, writeJson,
} from '../lib.mjs';
import { compareWithSaved, signedHere, takeSaved } from '../origin.mjs';
import { keysInReach, reachLines } from '../reach.mjs';
import { renderAway } from '../review.mjs';
import { TAKEOVER_KINDS } from '../spec.mjs';
import { saveAsLeft, startList } from '../unsaved.mjs';
import { MIN_REASON_CHARS, context, now, refuse, tryState, wordsByNumber, workspaceRoot } from './core.mjs';
import { browserNote } from './handin.mjs';
import { writeReview } from './pages.mjs';
import {
  changeSeen, lastEntry, log, noteRefused, recordDiff, refusedNote, requireStage, restoreUntouched, settleUntouched, signedCopies, solutions,
  untouchedDiff, untouchedMessage,
} from './record.mjs';
import { checkpoint, lockDiff, lockDir, saveWork } from './saving.mjs';
import { TAKEOVER_START_MESSAGES, awayData, requireTakeover, takeoverEntry, takeoverNote, touchesOf, unsavedLines, writeTakeover } from './takeover.mjs';
import { requireHooks, requireUserWords } from './versions.mjs';
import { quoted, writeNote } from './words.mjs';

export const commandsRecord = {
  // The user's latest messages, with the numbers a decision can be given by.
  messages({ opt }) {
    const ctx = context(opt, null);
    const trusted = trustedMessages(ctx.rootDir);
    if (trusted === null) { console.log('No message of the user is on record in this workspace: the hooks have not run here.'); return; }
    if (trusted.problem) { console.log('The record of the user\'s messages was signed on another machine and cannot be checked here. Their next message starts a record that can.'); return; }
    const n = Math.max(1, Math.min(50, parseInt(opt.last || '', 10) || 8));
    const list = trusted.messages.slice(-n);
    if (opt.json) { console.log(JSON.stringify(list.map((m) => ({ message: m.turn, at: m.at, text: m.text })), null, 2)); return; }
    if (!list.length) { console.log('No message of the user is on record yet.'); return; }
    for (const m of list) console.log(`message ${m.turn}, ${String(m.at).slice(0, 16).replace('T', ' ')} UTC${m.arrived ? ' (passed on to this session later)' : ''}: ${m.text.trim().replace(/\s+/g, ' ').slice(0, 400)}${m.text.trim().length > 400 ? '…' : ''}`);
    console.log('A decision of theirs is recorded by quoting it (--words "...") or by its number (--message <n>).');
  },

  // The user's own words, copied by the orchestrator to where they belong.
  quote({ pos, opt }) {
    const n = opt.message;
    const only = opt.only;
    delete opt.message;
    const ctx = context(opt, pos[0]);
    const usage = 'quote <slug> --message <the number of their message> --to <notes/<file>.md | brand.<fact>> [--only "<the part of it that says it>"]';
    if (!ctx.state || typeof opt.to !== 'string' || n === undefined) refuse(`Usage: ${usage}   (see the numbers with: messages)`);
    const o = { message: n };
    wordsByNumber(ctx.rootDir, o);
    const message = trustedMessages(ctx.rootDir).messages.find((m) => m.turn === o.message_turn);
    let words = message.text.trim();
    if (only !== undefined) {
      words = typeof only === 'string' ? asTyped(message.text, only) : null;
      if (!words) refuse(`Message ${n} does not hold "${String(only).slice(0, 120)}". --only names a part of that message, word for word; the orchestrator then copies it as they typed it.`);
    }
    const to = opt.to.trim();
    if (/^notes\//.test(to)) {
      const rel = writeNote(ctx, to, typeof opt.title === 'string' && opt.title.trim() ? opt.title.trim().replace(/\s+/g, ' ') : `What the user wrote`, message, words);
      saveState(ctx.solutionDir, ctx.state);
      checkpoint(ctx, `the user's words copied into ${rel}`);
      console.log(`Copied into ${rel}, as they typed it.`);
      return;
    }
    const one = words.replace(/\s+/g, ' ');
    const open = firstOpenStage(ctx.rootDir, ctx.solutionDir, ctx.state);
    const brand = /^brand\.([\w-]+)$/.exec(to);
    if (!brand) refuse(`"${to}" is neither a note nor a brand fact. A statement of the spec quotes the user through a note: copy their words into notes/ here, and the statement names that note and the words ("from"). Usage: ${usage}`);
    const part = PART_NAMES.find((p) => { const m = readManifest(partDir(ctx.solutionDir, p), p); return m && m.brand && m.brand[brand[1]]; });
    if (!part) refuse(`No brand fact "${brand[1]}" stands in the design system of ${ctx.slug} yet.`);
    if (!open || partOfStage(open.id) !== part || ctx.state.stages[open.id].status !== 'in_progress') refuse(`The brand fact "${brand[1]}" is written while its phase is being worked on, and it is not.`);
    const file = path.join(partDir(ctx.solutionDir, part), SYSTEM_PARTS[part].manifest);
    const data = readJson(file);
    data.brand[brand[1]].confirmed_words = one;
    writeJson(file, data);
    checkpoint(ctx, `the user's words recorded for ${to}`);
    console.log(`Recorded for ${to}, as they typed it: "${one.slice(0, 300)}"`);
  },

  // The user has one of their messages taken out of what the project keeps.
  strike({ pos, opt }) {
    const ctx = context(opt, null);
    const n = Number(pos[0]);
    if (!Number.isInteger(n) || n < 1) refuse('Usage: strike <the number of the message> --by NAME --words "their request"   (see the numbers with: messages)');
    if (typeof opt.by !== 'string' || typeof opt.words !== 'string' || !opt.words.trim()) refuse('Taking a message out is the user\'s decision: --by <name> --words "<their request>" (or --message <number>).');
    requireHooks(ctx);
    requireUserWords(ctx, opt, null, 'ask for this');
    const dir = path.join(ctx.rootDir, WORDS_DIRNAME);
    const heading = new RegExp(`^## [^\\n]*\\bmessage ${n}[ \\t]*$`, 'm');
    let done = null;
    for (const file of listFiles(dir)) {
      const text = fs.readFileSync(file, 'utf8');
      const at = text.search(heading);
      if (at < 0) continue;
      const bodyStart = text.indexOf('\n', at) + 1;
      const next = text.slice(bodyStart).search(/^## /m);
      const end = next < 0 ? text.length : bodyStart + next;
      fs.writeFileSync(file, `${text.slice(0, bodyStart)}\n(Taken out on ${now().slice(0, 10)} at the user's request.)\n${next < 0 ? '' : '\n'}${text.slice(end)}`);
      done = file;
      break;
    }
    // The signed record keeps the number and the time, without the words.
    const record = path.join(ctx.rootDir, MESSAGES_FILE);
    const list = readMessages(ctx.rootDir);
    if (list && list.some((m) => m.turn === n)) { writeFileAtomic(record, JSON.stringify(list.map((m) => (m.turn === n ? { turn: m.turn, at: m.at, text: '', struck: true } : m)), null, 2)); done = done || record; }
    if (!done) refuse(`No message ${n} is kept in ${path.basename(ctx.rootDir)}/${WORDS_DIRNAME}/. See the numbers with: messages`);
    console.log(`Message ${n} is taken out of ${path.basename(ctx.rootDir)}/${WORDS_DIRNAME}/ and of the record. Tell the user two things plainly: a confirmation that quoted it stands, with the words it quoted; and the earlier saves in the repository's history still hold the message, because the workshop never rewrites history. Removing it from the history is a step for whoever administers the repository.`);
    const repo = openRepo(ctx.rootDir);
    if (repo && !switchedOff('ATELIER_COMMIT')) {
      const rel = repo.rel(dir);
      if (repo.git(['add', '-A', '--', rel]).status === 0) { const saved = commitAndPush(ctx.rootDir, repo, [rel], `A message taken out at the user's request (message ${n})`, 'Removed by Atelier at the user\'s word.'); if (saved.line) console.log(saved.line); }
    }
  },

  // The check of the user's words against their messages, for this project.
  unchecked({ pos, opt }) {
    const ctx = context(opt, null);
    const now_ = readWorkspace(ctx.rootDir);
    if (!pos[0]) { console.log(now_.unchecked ? `The check is switched OFF for this project since ${String(now_.unchecked.at).slice(0, 10)}: where no hook runs, the user's words are recorded as given and marked "not checked". To switch it on again: unchecked off` : 'The check is on: nothing is recorded in the user\'s name unless it is in a message of theirs.'); return; }
    if (pos[0] !== 'on' && pos[0] !== 'off') refuse('Usage: unchecked [on|off]. "on" lets the workshop record the user\'s words without checking them, where no hook runs. Only the user decides that.');
    if (pos[0] === 'off') { delete now_.unchecked; writeJson(path.join(ctx.rootDir, WORKSPACE_FILE), now_); console.log('The check is on again: nothing is recorded in the user\'s name unless it is in a message of theirs.'); return; }
    if (readTurn(ctx.rootDir) !== null || readMessages(ctx.rootDir) !== null) refuse('The hooks run in this workspace, so the user\'s words are checked and the check cannot be switched off. If a command was refused, read why: their next message usually settles it.');
    writeJson(path.join(ctx.rootDir, WORKSPACE_FILE), { ...now_, unchecked: { at: now(), note: typeof opt.note === 'string' ? opt.note : '' } });
    console.log('The check is switched OFF for this project. No hook runs here, so from now on the workshop records what it is given as the user\'s words without checking it, and marks every such confirmation "not checked", in the status and on the review pages. This is the user\'s decision alone: if they did not ask for it in their own words, switch it on again now (unchecked off) and tell them.');
  },

  // The user says that a state file changed outside the orchestrator is right.
  'accept-state'({ pos, opt }) {
    const rootDir = workspaceRoot(opt);
    const slug = pos[0];
    if (!rootDir || !slug || !/^[a-z0-9][a-z0-9-]*$/.test(slug)) refuse('Usage: accept-state <slug> --by NAME --words "their reply"');
    wordsByNumber(rootDir, opt);
    const solutionDir = path.join(rootDir, slug);
    if (!exists(path.join(solutionDir, 'state.json'))) refuse(`No solution "${slug}" in ${rootDir}.`);
    // Which record can still be vouched for: one this machine signed, or the last one saved.
    let vouched = null;
    let from = '';
    if (signedHere(solutionDir)) {
      let holds = true;
      try { loadState(solutionDir); } catch (e) { if (e instanceof OtherVersion || !(e instanceof Damaged)) throw e; holds = false; }
      if (holds) refuse(`The progress record of ${slug} is the one the orchestrator signed, so there is nothing to accept.`);
      const copy = signedCopies(rootDir, solutionDir)[0];
      if (copy) { vouched = copy.state; from = copy.where; }
    } else {
      const c = compareWithSaved(rootDir, solutionDir);
      if (c.ok) refuse(`The progress record of ${slug} is the saved one, so there is nothing to accept.`);
      try { const r = openRepo(rootDir).git(['show', `${c.source}:./${c.rel}`]); if (r.status === 0) { vouched = JSON.parse(r.stdout); from = `the last save (${c.where})`; } } catch { /* nothing to compare it with */ }
    }
    const seen = noteRefused(rootDir, solutionDir);
    const state = loadState(solutionDir, { verify: false });
    const ctx = { rootDir, solutionDir, state, slug };
    const diff = recordDiff(vouched, state);
    console.log(`The progress record of ${slug} is not one the orchestrator can vouch for. ${vouched ? `Against ${from}, it differs in this:` : 'No record that it can vouch for is left to compare it with, so every confirmation in it counts as not endorsed.'}`);
    for (const line of diff.lines) console.log(`- ${line}`);
    if (vouched && !diff.lines.length) console.log('- Nothing a phase rests on: only entries the orchestrator keeps for itself.');
    const ask = `Show the user these differences in plain words and end your turn. Only words they write after seeing them take the record back: accept-state ${slug} --by <name> --words "<their reply>". To go back to the record the orchestrator can vouch for instead: restore ${slug} state`;
    if (typeof opt.by !== 'string' || typeof opt.words !== 'string' || !opt.words.trim()) refuse(`Taking a record that something else changed is the user's decision. ${ask}`);
    requireHooks(ctx);
    if (seen.fresh) refuse(`This change is reported only now, so nothing the user wrote before can be about it. ${ask}`);
    requireUserWords(ctx, opt, seen.turn, 'decide this', seen.at);
    // A confirmation that the last vouched record does not hold counts as not
    // endorsed, like one given for the user in a takeover: theirs to keep or reopen.
    for (const id of diff.unvouched) state.stages[id].confirmed.unvouched = { at: now(), endorsed: null };
    log(state, 'state-accepted', idsOf(state)[0], `${opt.by}: "${opt.words.trim().slice(0, 300)}"${diff.unvouched.length ? ` (not endorsed: ${diff.unvouched.join(', ')})` : ''}`);
    saveState(solutionDir, state);
    try { fs.rmSync(refusedNote(solutionDir), { force: true }); } catch { /* nothing kept */ }
    console.log(`The progress record of ${slug} is taken as it stands, on ${opt.by}'s word, and signed again.${diff.unvouched.length ? ` ${diff.unvouched.map((id) => phaseName(id)).join('; ')} ${diff.unvouched.length > 1 ? 'read' : 'reads'} as confirmed in it, and the orchestrator never recorded that confirmation: ${diff.unvouched.length > 1 ? 'they count' : 'it counts'} as not endorsed, and nothing is exported, until the user keeps ${diff.unvouched.length > 1 ? 'each' : 'it'} in their own words (endorse ${slug} <stage> --by <name> --words "<their reply>") or it is reopened.` : ''} Run: status ${slug}`);
  },

  restore({ pos, opt }) {
    // The progress record itself, from the last save on the server.
    if (pos[1] === 'state') {
      const { rootDir } = context(opt, null);
      const dir = path.join(rootDir, pos[0]);
      if (!/^[a-z0-9][a-z0-9-]*$/.test(pos[0]) || !exists(path.join(dir, 'state.json'))) refuse(`No solution "${pos[0]}" in ${rootDir}.`);
      if (signedHere(dir)) {
        let holds = true;
        try { loadState(dir); } catch (e) { if (e instanceof OtherVersion || !(e instanceof Damaged)) throw e; holds = false; }
        if (holds) refuse(`The progress record of ${pos[0]} is the one the orchestrator signed. Nothing was changed.`);
        const copy = signedCopies(rootDir, dir)[0];
        if (!copy) refuse(`No copy of the progress record of ${pos[0]} that the orchestrator signed is left on this machine: neither the one from before the last command nor the last save. Tell the user. If they say the record is right as it stands, it is their decision: accept-state ${pos[0]}`);
        const file = path.join(dir, 'state.json');
        try { fs.copyFileSync(file, `${file}.refused`); } catch { /* nothing to keep */ }
        fs.writeFileSync(file, copy.text);
        try { fs.rmSync(refusedNote(dir), { force: true }); } catch { /* nothing kept */ }
        const last = lastEntry(copy.state);
        console.log(`The progress record of ${pos[0]} is again the newest one the orchestrator signed itself: ${copy.where}.${last ? ` Its last entry: ${last.event}${last.stage ? ` (${last.stage})` : ''}, ${String(last.at).slice(0, 16).replace('T', ' ')}.` : ''} Whatever was recorded after that is not in it and is done again. What stood here is kept beside it, in state.json.refused. Tell the user what was found. Next: status ${pos[0]}`);
        return;
      }
      const c = takeSaved(rootDir, dir);
      if (!c) refuse(`The progress record of ${pos[0]} is the last saved one already, or there is no saved one to take. Nothing was changed.`);
      console.log(`The progress record of ${pos[0]} is the last saved one again (${c.where}). What stood here is kept beside it, in state.json.bak. Tell the user what was found. Next: status ${pos[0]}`);
      return;
    }
    const ctx = context(opt, pos[0]);
    // Files changed where no work is open: a phase after the open one, or a recorded report.
    const off = untouchedDiff(ctx).find((d) => d.stage === pos[1]);
    if (off) {
      const done = restoreUntouched(ctx, off);
      if (done.lost.length) refuse(`These could not be put back, because the kept copy is gone or was changed too: ${done.lost.join(', ')}. Put them back from version control (the orchestrator saves after every step), or, if the user says they are right as they stand: accept-files ${ctx.slug} --by <name> --words "<their own words>".`);
      log(ctx.state, 'restored', off.stage === 'reports' ? null : off.stage, `put back ${done.back.length}, removed ${done.removed.length}`);
      saveState(ctx.solutionDir, ctx.state);
      const list = (label, items) => (items.length ? ` ${label}: ${items.join(', ')}.` : '');
      console.log(`${off.stage === 'reports' ? 'The recorded reports are' : `The files of phase "${off.stage}" are`} as the orchestrator last saw them again.${list('Put back', done.back)}${list('Removed', done.removed)}`);
      return;
    }
    if (pos[1] === 'reports') refuse('No recorded report has changed, so there is nothing to restore.');
    const stage = requireStage(ctx, pos[1]);
    const open = firstOpenStage(ctx.rootDir, ctx.solutionDir, ctx.state);
    if (!open || open.id !== stage.id || open.reason !== 'drift') refuse(`Stage "${stage.id}" of ${ctx.slug} has not changed since the user confirmed it, so there is nothing to restore.`);
    const diff = lockDiff(ctx.rootDir, ctx.solutionDir, stage.id);
    if (!diff) refuse(`No copy of stage "${stage.id}" as confirmed was kept (it was confirmed before the orchestrator kept one). Put the files back from version control, or run: reopen ${ctx.slug} ${stage.id} --reason "..."`);
    const kept = path.join(lockDir(ctx.solutionDir, stage.id), 'files');
    for (const rel of diff.added) fs.rmSync(path.join(diff.base, rel), { force: true });
    for (const rel of [...diff.changed, ...diff.removed]) {
      const to = path.join(diff.base, rel);
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.copyFileSync(path.join(kept, rel), to);
    }
    if (!stageValidity(ctx.rootDir, ctx.solutionDir, ctx.state, stageIndex(stage.id)).valid) refuse(`The files of stage "${stage.id}" were put back from the kept copy, but the stage still does not match what the user confirmed. Run: reopen ${ctx.slug} ${stage.id} --reason "..."`);
    log(ctx.state, 'restored', stage.id, `changed ${diff.changed.length}, added ${diff.added.length}, removed ${diff.removed.length}`);
    saveState(ctx.solutionDir, ctx.state);
    checkpoint(ctx, `phase ${stageIndex(stage.id) + 1} ${stage.id} put back as confirmed`);
    const list = (label, items) => (items.length ? ` ${label}: ${items.join(', ')}.` : '');
    console.log(`Stage "${stage.id}" is as the user confirmed it again.${list('Put back', [...diff.changed, ...diff.removed])}${list('Removed', diff.added)}`);
  },

  // The user says the files that changed where no work is open are right as
  // they stand. Their own words are kept, and work goes on from those files.
  'accept-files'({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    const diff = untouchedDiff(ctx);
    if (!diff.length) refuse(`No file of ${ctx.slug} changed where no work is open, so there is nothing to accept.`);
    if (typeof opt.by !== 'string' || !opt.by.trim() || typeof opt.words !== 'string' || !opt.words.trim()) refuse(`Accepting changed files records who said so and their own words: accept-files ${ctx.slug} --by <name> --words "<their own words>".`);
    requireHooks(ctx);
    const seen = changeSeen(ctx, diff);
    if (seen.fresh) refuse(`This change is reported only now, so nothing the user wrote before can be about it.\n${untouchedMessage(ctx, diff)}\nTell the user what changed and end your turn: only words they write after seeing it accept the files.`);
    requireUserWords(ctx, opt, seen.turn, 'accept these files', seen.at);
    delete ctx.state.change_seen;
    const names = diff.map((d) => `${d.stage}: ${[...d.added, ...d.changed, ...d.removed].join(', ')}`).join(' | ');
    log(ctx.state, 'files-accepted', null, `${opt.by}: "${opt.words.trim()}" (${names})`);
    settleUntouched(ctx, { accept: true });
    saveState(ctx.solutionDir, ctx.state);
    checkpoint(ctx, 'changed files accepted by the user');
    console.log(`Accepted on ${opt.by}'s word. Work goes on from the files as they stand: ${names}`);
  },

  save({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    if (!ctx.state) refuse('Usage: save <slug>');
    if (switchedOff('ATELIER_COMMIT')) { console.log('Saving to git is switched off (ATELIER_COMMIT).'); return; }
    if (!openRepo(ctx.rootDir)) { console.log('Not saved: this project is not a git repository.'); return; }
    const open = firstOpenStage(ctx.rootDir, ctx.solutionDir, ctx.state);
    const line = saveWork(ctx, `${ctx.state.name || ctx.slug}: ${typeof opt.note === 'string' && opt.note.trim() ? opt.note.trim() : 'work in progress'}${open ? ' (not confirmed)' : ''}`, `Saved by Atelier so that no work is lost (solution "${ctx.slug}").`, { quiet: true, withBuild: Boolean(ctx.state.stages.build) && ctx.state.stages.build.status !== 'pending' });
    console.log(line || 'Nothing new to save: git and the remote already hold this work.');
  },

  sync({ opt }) {
    const ctx = context(opt, null);
    const repo = openRepo(ctx.rootDir);
    if (!repo) { console.log('This project is not a git repository, so there is nothing to bring in. The work is in this folder only.'); return; }
    const before = String(repo.git(['rev-parse', '-q', '--verify', 'HEAD']).stdout || '').trim();
    const result = syncWork(ctx.rootDir, repo);
    // A state file that newer saves from the product's branch brought in is
    // another session's: it is taken as git holds it and signed here again.
    const after = String(repo.git(['rev-parse', '-q', '--verify', 'HEAD']).stdout || '').trim();
    if (before && after && before !== after) for (const slug of solutions(ctx.rootDir)) {
      const rel = repo.rel(path.join(ctx.rootDir, slug, 'state.json'));
      const clean = !String(repo.git(['status', '--porcelain', '--', rel]).stdout || '').trim();
      if (clean && repo.git(['diff', '--quiet', before, after, '--', rel]).status !== 0) forgetStateSignature(path.join(ctx.rootDir, slug));
    }
    console.log(result.line);
    if (!result.ok) { process.exitCode = 1; return; }
    const own = currentBranch(repo);
    const branch = productBranch(ctx.rootDir, repo);
    if (own && branch && own !== branch) console.log(`This copy has branch "${own}" checked out. The workshop saves to "${branch}" all the same, so the next session finds the work there.`);
    for (const slug of solutions(ctx.rootDir)) {
      const st = tryState(path.join(ctx.rootDir, slug));
      if (!st) { console.log(`  ${slug}: its state file is damaged. Run: status ${slug}`); continue; }
      const c = { ...ctx, solutionDir: path.join(ctx.rootDir, slug), state: st, slug };
      const open = firstOpenStage(c.rootDir, c.solutionDir, st);
      console.log(`  ${slug}: ${open ? `${phaseName(open.id)}, ${st.stages[open.id].status.replace('_', ' ')}${['in_progress', 'submitted', 'ready'].includes(st.stages[open.id].status) ? ' (work the user has not confirmed yet; it carries on from here)' : ''}` : 'every phase is confirmed'}. Run: next ${slug}`);
    }
  },

  branch({ pos, opt }) {
    const ctx = context(opt, null);
    const repo = openRepo(ctx.rootDir);
    if (pos[0]) {
      if (!/^[A-Za-z0-9][A-Za-z0-9._\/-]*$/.test(pos[0]) || pos[0].includes('..')) refuse(`"${pos[0]}" is not a branch name.`);
      writeJson(path.join(ctx.rootDir, WORKSPACE_FILE), { ...readWorkspace(ctx.rootDir), branch: pos[0] });
      console.log(`Every session of this workspace now saves to branch "${pos[0]}". Run "sync" at the start of a session to bring that branch in.`);
      return;
    }
    const branch = repo ? productBranch(ctx.rootDir, repo) : readWorkspace(ctx.rootDir).branch;
    console.log(branch ? `This workspace saves to branch "${branch}"${repo && currentBranch(repo) && currentBranch(repo) !== branch ? ` (this copy has "${currentBranch(repo)}" checked out)` : ''}. To name another: branch <name>` : 'No branch is set: this project is not a git repository yet.');
  },

  // The Product Manager stands in for the user while they are away.
  takeover({ pos, opt }) {
    const ctx = context(opt, null);
    const { rootDir } = ctx;
    const sub = pos[0] || 'status';
    const s = takeoverStanding(rootDir);
    const usage = `Usage:
  takeover start --by NAME --choice <${Object.keys(TAKEOVER_CHOICES).join(' | ')}> [--instructions "<their instructions, as you understood them>"]
        ${Object.keys(TAKEOVER_WAITS).filter((k) => !NEVER_IN_TAKEOVER.includes(k)).map((k) => `[--allow-${k} "<their words>"]`).join(' ')}
        [--hold "<${CHOICE_LIFTS.custom.join(' | ')}>"]   what their instructions keep for them although Custom Instructions would lift it
        [--leave "<a subject they keep for themselves> | <another>"] [--note-on "<a part they want every change noted in> | <another>"]
  takeover decide <slug> --kind <${TAKEOVER_KINDS.join(' | ')}> --text "<what you decided>" --why "<why>" [--touches ${TAKEOVER_TOUCHES.join(',')}] [--stage <stage>]
  takeover note <slug> --text "<what changed, in a part they asked to have noted>"
  takeover waiting <slug> --what <${Object.keys(TAKEOVER_WAITS).join(' | ')}> --text "<what waits for them, and what is ready>"
  takeover report [--json]     what was decided while they were away, riskiest first, and the page for them
  takeover [status] [--json]   whether a takeover runs, and its limits`;
    if (sub === 'status') {
      if (opt.json) { console.log(JSON.stringify({ running: Boolean(s.active), takeover: s.active, ended: s.record.log.slice(-1)[0] || null, unverifiable: Boolean(s.unverifiable) }, null, 2)); return; }
      if (s.active) { console.log(`Takeover ${s.active.n} is running since ${String(s.active.started_at).slice(0, 16).replace('T', ' ')} UTC, for ${s.active.by} (${choiceName(s.active.choice)}). It ends with their next message.${takeoverNote(ctx, s.active)}`); return; }
      if (s.unverifiable) { console.log('A takeover is on record, but the record of the user\'s messages cannot be checked on this machine, so it gives no authority here. Their next message ends it and starts a record that can be checked.'); return; }
      const last = s.record.log.slice(-1)[0];
      // Asked before a takeover starts, while the user is still there to act on it.
      reachLines(keysInReach(path.dirname(rootDir), rootDir)).forEach((l) => console.log(l));
      console.log(last ? `No takeover is running. Takeover ${last.n} ended on ${String(last.ended_at).slice(0, 16).replace('T', ' ')} UTC, when ${last.by} wrote again. What it decided: takeover report` : 'No takeover is running, and none has run in this workspace.');
      return;
    }
    if (sub === 'start') {
      if (s.active) refuse(`Takeover ${s.active.n} is already running. It ends with the user's next message.`);
      if (typeof opt.by !== 'string' || !opt.by.trim()) refuse(usage);
      const choice = String(opt.choice || '');
      if (!TAKEOVER_CHOICES[choice]) refuse(`--choice says what the user picked: ${Object.entries(TAKEOVER_CHOICES).map(([k, v]) => `"${k}" for ${v}`).join(', ')}.\n${usage}`);
      const turn = readTurn(rootDir);
      const trusted = trustedMessages(rootDir);
      if (turn === null || trusted === null) refuse('A takeover starts on the user\'s own message and ends with their next one. No message of theirs is on record in this workspace, because the plugin\'s hooks do not run here, so nothing could tell when they are back. A takeover cannot be started. Tell them plainly.');
      if (trusted.problem) refuse('The record of the user\'s messages cannot be checked on this machine, so nothing shows that they asked for a takeover. Tell them where things stand and end your turn: their next message is signed with a new key, and they can ask again.');
      const recent = trusted.messages.filter((m) => m.turn > turn - TAKEOVER_START_MESSAGES && m.text.trim());
      // A takeover is asked for, not mentioned: the message begins with the
      // command or with the words "take over". "A deputy can take over the
      // approval" is a sentence about their business.
      const asks = (m) => /^(?:atelier )?take ?over( |$)/.test(plainWords(m.text));
      // The first of them that asks: what they wrote after it (their pick, their
      // instructions) belongs to the same request, also when it says "take over" again.
      const asked = recent.find(asks);
      if (!asked) refuse(`A takeover starts only when the user asks for one: a message of theirs that begins with /atelier:takeover or with the words "take over". None of their last ${TAKEOVER_START_MESSAGES} messages does (see: messages). A message that only holds those words somewhere is about something else. If they asked earlier and wrote about something else since, they are here: ask them.`);
      const start = trusted.messages.filter((m) => m.turn >= asked.turn);
      const says = (m, words) => ` ${plainWords(m.text)} `.includes(` ${words} `);
      const picks = start.filter((m) => m.turn > asked.turn).map((m) => (Object.keys(TAKEOVER_CHOICES).find((k) => says(m, plainWords(TAKEOVER_CHOICES[k]))) || null)).filter(Boolean);
      const picked = picks.length ? picks[picks.length - 1] : null;
      if (picked && picked !== choice) refuse(`The user picked "${TAKEOVER_CHOICES[picked]}" (see: messages), not what this command says. Start with --choice ${picked}.`);
      // Full Permissions lifts what would wait for them, so it rests on a message of theirs that says it.
      if (CHOICE_LIFTS[choice].length && !picked) refuse(`${TAKEOVER_CHOICES[choice]} lets you export, put the product online and change data and files that git holds no copy of, so it starts only on a message of the user that holds those two words: their pick on the card, or the words typed. None does (see: messages). Where the choice was made on a popup that leaves no message, ask them to type "${TAKEOVER_CHOICES[choice]}", or start with --choice restricted.`);
      const instructions = typeof opt.instructions === 'string' ? opt.instructions.trim() : '';
      const split = (v) => (typeof v === 'string' ? v.split('|').map((x) => x.trim()).filter(Boolean) : []);
      const allow = [];
      for (const key of Object.keys(TAKEOVER_WAITS)) {
        const words = opt[`allow-${key}`];
        if (words === undefined) continue;
        if (NEVER_IN_TAKEOVER.includes(key)) refuse(`Nothing allows ${TAKEOVER_WAITS[key]} while a takeover runs, whatever the user chose or wrote: it is what lets everything else be undone. If they asked for it, it waits for them: they do it themselves, or ask for it once they are back.`);
        if (typeof words !== 'string' || !words.trim() || !findQuoted(start, words, null)) refuse(`--allow-${key} quotes the user's own words, from the message(s) that started this takeover, that allow ${TAKEOVER_WAITS[key]}. ${typeof words === 'string' && words.trim() ? `"${words.trim().slice(0, 120)}" is not in them.` : 'It names no words.'} Only what they name is allowed: a general "do whatever you need" allows none of them. If they did not name it, it waits for them.`);
        allow.push({ what: key, words: words.trim() });
      }
      const leave = split(opt.leave);
      const noteOn = split(opt['note-on']);
      const hold = split(opt.hold);
      const lifts = CHOICE_LIFTS[choice];
      for (const k of hold) if (!CHOICE_LIFTS.custom.includes(k)) refuse(`--hold names what the user's instructions keep for them although ${TAKEOVER_CHOICES.custom} would lift it: ${CHOICE_LIFTS.custom.join(' | ')}. "${k}" is not one of them.`);
      const lifted = allow.filter((x) => lifts.includes(x.what)).map((x) => `--allow-${x.what}`);
      if (lifted.length) refuse(`${TAKEOVER_CHOICES[choice]} already lifts ${lifts.map((k) => TAKEOVER_WAITS[k]).join('; ')}, so ${lifted.join(', ')} adds nothing. Leave it out.`);
      const never = Object.keys(TAKEOVER_WAITS).filter((k) => !CHOICE_LIFTS.full.includes(k) && !NEVER_IN_TAKEOVER.includes(k)).map((k) => `--allow-${k}`).join(', ');
      if (choice !== 'custom' && (instructions || leave.length || noteOn.length || hold.length || allow.some((x) => CHOICE_LIFTS.full.includes(x.what)))) refuse(`${TAKEOVER_CHOICES[choice]} is the takeover as it stands. Instructions, a subject to leave, a part to note, something to hold back or to allow belong to ${TAKEOVER_CHOICES.custom}: start with --choice custom if that is what they picked. The only thing added to this choice is what no choice lifts and they named in their own words: ${never}.`);
      if (choice === 'custom' && !instructions) refuse(`${TAKEOVER_CHOICES.custom} is offered only when the user wrote instructions with their request, and it needs them: --instructions "<their instructions, as you understood them>". If they wrote none, the choice is between ${TAKEOVER_CHOICES.full} and ${TAKEOVER_CHOICES.restricted}.`);
      // Before anything is decided for them: git holds the work as they left
      // it, and the files it holds no copy of are listed as they stand.
      const n = s.record.n + 1;
      let unsaved;
      try {
        const saved = saveAsLeft(rootDir, n);
        unsaved = { count: startList(rootDir, n).length, saved };
      } catch (e) { unsaved = { failed: String((e && (e.code || e.message)) || e).slice(0, 160) }; }
      const record = { n, by: opt.by.trim(), started_at: now(), turn, asked_turn: asked.turn, choice, choice_checked: Boolean(picked), instructions, allow, hold, leave, note_on: noteOn, unsaved, keys: keysInReach(path.dirname(rootDir), rootDir).filter((k) => k.kind !== 'other'), entries: [] };
      writeTakeover(rootDir, { n: record.n, active: record, log: s.record.log });
      for (const slug of solutions(rootDir)) { const dir = path.join(rootDir, slug); const st = tryState(dir); if (st) { log(st, 'takeover-started', idsOf(st)[0], `takeover ${record.n} for ${record.by} (${choice})`); saveState(dir, st); } }
      console.log(`Takeover ${record.n} has started, for ${record.by}, on their message ${asked.turn}${picked ? '' : ' (their choice on the popup is recorded as you gave it: no message of theirs holds it)'}. It ends with their next message.${takeoverNote(ctx, record)}`);
      if (unsaved.saved) console.log(unsaved.saved);
      reachLines(record.keys).forEach((l) => console.log(l));
      const eyes = browserNote();
      if (eyes) console.log(`${eyes} Tell the user before they leave: the work would stop there without them.`);
      if (leave.length) console.log('Say to them now, in one or two plain sentences, how far the work can get with those subjects left open: a phase that cannot be finished without one of them waits for them.');
      console.log('Carry on: run next <slug> and do what it says, phase after phase, to the end.');
      return;
    }
    if (sub === 'report') {
      const tk = s.active || s.record.log.slice(-1)[0];
      if (!tk) refuse('No takeover has run in this workspace, so there is nothing to report.');
      const data = awayData(rootDir, tk);
      const file = path.join(rootDir, AWAY_PAGE);
      writeFileAtomic(file, renderAway(data));
      const rel = path.relative(path.dirname(rootDir), file).split(path.sep).join('/');
      if (opt.json) { console.log(JSON.stringify({ page: rel, ...data }, null, 2)); return; }
      const line = (e) => `  - ${e.slug ? `[${e.slug}] ` : ''}${e.text}${(e.touches || []).length ? ` (bears on: ${e.touches.join(', ')})` : ''}${e.why ? `\n    Why: ${e.why}` : ''}`;
      const part = (title, list) => { if (list.length) { console.log(`${title}:`); list.forEach((e) => console.log(line(e))); } };
      console.log(`While ${tk.by} was away: takeover ${tk.n}, ${s.active ? 'still running' : `ended ${String(tk.ended_at).slice(0, 16).replace('T', ' ')} UTC`}. In this order, riskiest first:`);
      part('1. The goal chosen for them', data.goals.map((g) => ({ slug: g.slug, text: g.text, why: g.why })));
      part('2. Assumptions that bear on money, law, safety or personal data', data.sensitive);
      part('3. Other assumptions (facts they never stated, taken with the most cautious answer)', data.assumptions);
      part('4. Choices (preferences they never stated, decided for them)', data.choices);
      part('5. Phases confirmed for them, and why they would say yes', data.phases.map((p) => ({ slug: p.slug, text: `${p.title}${p.endorsed ? ` (kept by ${p.endorsed.by})` : ''}`, why: p.why })));
      part('6. What they asked to have noted', data.notes);
      part('Waiting for them', data.waiting);
      part('Done because they allowed it', data.done);
      console.log(unsavedLines(data.unsaved));
      part('Phases the auditors keep sending back, not confirmed', data.failing.map((x) => ({ slug: x.slug, text: `${x.title}, round ${x.round}: ${x.summary}` })));
      part('Questions left open for them', data.open.map((q) => ({ slug: q.slug, text: `${q.id}: ${q.text.replace(/\s+/g, ' ').slice(0, 300)}` })));
      console.log(`The page for them: ${rel} (one file that opens anywhere). ${s.active ? 'It is written again each time this command runs.' : 'Give it to them before anything else, with the list above in plain words. For each phase confirmed for them they say, in their own words, keep or reopen: endorse <slug> <stage> --by <name> --words "<their reply>" (or endorse <slug> --all ... when they keep everything), or reopen <slug> <stage> --reason "..." --by <name> --words "<their reply>". Nothing is exported until every phase is kept.'}`);
      return;
    }
    if (!['decide', 'note', 'waiting'].includes(sub)) refuse(usage);
    const tk = requireTakeover(ctx, `record a takeover ${sub}`);
    const slug = pos[1];
    if (!slug || !solutions(rootDir).includes(slug)) refuse(`Name the solution it belongs to. Known: ${solutions(rootDir).join(', ') || 'none'}.\n${usage}`);
    const text = typeof opt.text === 'string' ? opt.text.trim() : '';
    if (text.length < MIN_REASON_CHARS) refuse(`--text says it in a full sentence the user will read when they are back.\n${usage}`);
    if (sub === 'decide') {
      const kind = String(opt.kind || '');
      const why = typeof opt.why === 'string' ? opt.why.trim() : '';
      if (!TAKEOVER_KINDS.includes(kind) || why.length < MIN_REASON_CHARS) refuse(`A decision made for the user says what sort it is and why. "choice": a preference they never stated. "assumption": a fact they never stated, taken with the most cautious answer and built as a setting where it can be.\n${usage}`);
      takeoverEntry(rootDir, { kind, slug, stage: typeof opt.stage === 'string' ? opt.stage : null, text, why, touches: touchesOf(opt) });
      console.log(`Kept for ${tk.by}'s return (${kind}${touchesOf(opt).length ? `, bears on ${touchesOf(opt).join(', ')}` : ''}).`);
    } else if (sub === 'note') {
      takeoverEntry(rootDir, { kind: 'note', slug, text });
      console.log(`Noted for ${tk.by}'s return.`);
    } else {
      const what = String(opt.what || '');
      if (!TAKEOVER_WAITS[what]) refuse(`--what names what waits: ${Object.keys(TAKEOVER_WAITS).join(', ')}.\n${usage}`);
      if (allowedIn(rootDir, tk, what)) refuse(`${tk.by} allowed ${TAKEOVER_WAITS[what]} for this takeover, so it does not wait.`);
      takeoverEntry(rootDir, { kind: 'waiting', slug, what, text });
      console.log(`Kept for ${tk.by}'s return: ${TAKEOVER_WAITS[what]} waits for them.`);
    }
    const st = tryState(path.join(rootDir, slug));
    if (st) checkpoint({ rootDir, solutionDir: path.join(rootDir, slug), state: st, slug }, `takeover ${tk.n}: ${sub} recorded`);
  },

  // The user keeps a phase that was confirmed for them in a takeover. Their
  // own words turn it into a confirmation like any other.
  endorse({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    const usage = 'Usage: endorse <slug> <stage> --by NAME --words "their reply"   (or: endorse <slug> --all --by NAME --words "their reply", when they keep every phase)';
    if (!ctx.state) refuse(usage);
    const waiting = unendorsedStages(ctx.state);
    const ids = opt.all ? waiting : [pos[1]];
    if (!opt.all && !pos[1]) refuse(usage);
    if (!waiting.length) refuse(`No phase of ${ctx.slug} waits for the user's word: none was confirmed for them in a takeover or taken from a record the orchestrator did not sign, or they kept them all.`);
    for (const id of ids) if (!waiting.includes(id)) refuse(`Stage "${id}" of ${ctx.slug} does not wait for the user's word, or they already kept it. Waiting for their word: ${waiting.join(', ')}.`);
    if (typeof opt.by !== 'string' || typeof opt.words !== 'string' || !opt.words.trim()) refuse(`Keeping a phase is the user's decision, in their own words. ${usage}`);
    if (takeoverStanding(ctx.rootDir).active) refuse('The takeover is still running: the user has not written since it started, so they cannot have kept anything yet.');
    requireHooks(ctx);
    const record = takeoverStanding(ctx.rootDir).record;
    const of = (n) => record.log.find((t) => t.n === n) || null;
    let quoted = null;
    for (const id of ids) {
      const c = ctx.state.stages[id].confirmed;
      const tk = c.takeover && !c.takeover.endorsed ? of(c.takeover.n) : null;
      quoted = requireUserWords(ctx, opt, tk ? tk.turn : null, `keep "${id}"`, tk ? tk.started_at : (c.unvouched && c.unvouched.at) || null);
    }
    for (const id of ids) {
      const c = ctx.state.stages[id].confirmed;
      const kept = { by: opt.by, words: opt.words.trim(), at: now(), ...(quoted ? { message_turn: quoted.turn } : { unchecked: true }) };
      if (c.takeover && !c.takeover.endorsed) { c.takeover.endorsed = kept; log(ctx.state, 'endorsed', id, `${opt.by} keeps what was confirmed for them in takeover ${c.takeover.n}: "${opt.words.trim().slice(0, 300)}"`); }
      if (c.unvouched && !c.unvouched.endorsed) { c.unvouched.endorsed = kept; log(ctx.state, 'endorsed', id, `${opt.by} keeps a confirmation taken from a record the orchestrator did not sign: "${opt.words.trim().slice(0, 300)}"`); }
    }
    saveState(ctx.solutionDir, ctx.state);
    for (const id of ids) writeReview(ctx, id);
    checkpoint(ctx, `${ids.length > 1 ? `${ids.length} phases` : `phase ${stageIndex(ids[0]) + 1} ${ids[0]}`} kept by the ${USER_ROLE} after a takeover`);
    const left = unendorsedStages(ctx.state);
    console.log(`Kept by ${opt.by}, in their own words: ${ids.map((id) => phaseName(id)).join('; ')}. ${ids.length > 1 ? 'These are' : 'This is'} now confirmed like any phase they confirmed themselves.${left.length ? ` Still waiting for their word: ${left.join(', ')}.` : ' Every phase confirmed for them is kept: the product can be exported again.'}`);
  },
};
