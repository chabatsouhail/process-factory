#!/usr/bin/env node
// Hook guard for atelier. Two jobs, both silent unless they block:
//   prompt  count the user's messages and keep their words, signed, so a
//           stage can only be confirmed with words the user actually wrote
//           since its audits passed; and save those words to the project the
//           moment they arrive, so that nothing the user said is lost with
//           a machine
//   edit    keep the file tools out of locked stages, out of stages whose
//           turn has not come, and out of the orchestrator's own records
//   bash    keep shell commands away from the orchestrator's own records:
//           the state files, the locks, the record of the user's messages
//           and the keys that sign them
// It fails open on an error of its own, with one exception: a solution whose
// state file cannot be read stays closed, and the others stay guarded.
import fs from 'node:fs';
import path from 'node:path';
import {
  ROOT_NAMES, TURN_FILE, MESSAGES_FILE, MESSAGES_KEPT, MESSAGE_MAX_CHARS, LOCK_FILE, LOCKS_DIRNAME, REVIEW_DIRNAME, WORDS_DIRNAME, WORDS_MAX_CHARS, WORKSPACE_FILE, readMessages, idsOf, importing, netPath, NET_STEP, IMPORT_DIRNAME, findRoot, rootsFor, exists, loadState, stageArtifacts,
  stageValidity, firstOpenStage, isInside, inIgnored, inSpecTests, isRuntimeFile, DESIGN_SYSTEM_DIRNAME, SYSTEM_PARTS, writeFileAtomic,
  ensureKey, signMessage, signedMarker, STAGE_IDS, IMPORT_IDS, TAKEOVER_FILE, AWAY_PAGE,
} from './lib.mjs';
import { saveFileNow } from './git.mjs';

function readInput() {
  try { return JSON.parse(fs.readFileSync(0, 'utf8') || '{}'); } catch { return {}; }
}

function deny(reason) {
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason } }));
}

// Turns that Claude Code starts by itself also reach this hook. They are not
// the user writing, so they are neither counted nor kept.
const NOT_THE_USER = /^\s*<(task-notification|system-reminder)\b/i;

// In a claude.ai project, what the person writes reaches the session inside an
// envelope, beside words of other sessions. Only the person's own parts are
// theirs; an envelope without any is not the user writing.
// Each part is one message of theirs. A message that another session passes
// on was written earlier than it arrives here: when the envelope says when,
// that time is kept, so that an old "yes" cannot confirm what was shown later.
const ENVELOPE = /<coordinator-relay>|<wake\b[^>]*>/i;
function writtenAt(tag, arrived) {
  const m = tag.match(/\b(?:at|ts|time|sent[-_]at|written[-_]at|timestamp|created[-_]at)="([^"]+)"/i);
  if (!m) return arrived;
  const raw = m[1].trim();
  const ms = /^\d{10}(\.\d+)?$/.test(raw) ? Number(raw) * 1000 : /^\d{13}$/.test(raw) ? Number(raw) : Date.parse(raw);
  // A time that cannot be read, or one in the future, says nothing.
  return Number.isFinite(ms) && ms > 0 && ms <= Date.parse(arrived) ? new Date(ms).toISOString() : arrived;
}
function theUsersMessages(prompt, arrived) {
  if (!ENVELOPE.test(prompt)) return [{ text: prompt, at: arrived }];
  const parts = [];
  const plain = (t) => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&').trim();
  const take = (m) => parts.push({ index: m.index, text: plain(m[2]), at: writtenAt(m[1], arrived) });
  for (const m of prompt.matchAll(/(<cited\b[^>]*\bauthor="user"[^>]*>)([\s\S]*?)<\/cited>/gi)) take(m);
  for (const m of prompt.matchAll(/(<message\b(?=[^>]*\bfrom="human")(?=[^>]*\btrust="principal")[^>]*>)([\s\S]*?)<\/message>/gi)) take(m);
  return parts.filter((x) => x.text).sort((a, b) => a.index - b.index).map(({ text, at }) => ({ text, at }));
}

// The user's words, word for word, in a file of the project that is saved to
// git at once: one file per day, one entry per message. People read it; the
// signed record beside it is what a confirmation is checked against.
function keepWords(root, n, at, words) {
  const file = path.join(root, WORDS_DIRNAME, `${at.slice(0, 10)}.md`);
  const cut = words.length > WORDS_MAX_CHARS;
  const body = cut ? `${words.slice(0, WORDS_MAX_CHARS)}\n\n(Cut here: the message was ${words.length} characters long.)` : words;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (!exists(file)) fs.writeFileSync(file, `# What the user wrote on ${at.slice(0, 10)}\n\nKept word for word by Atelier, the moment each message arrived. Nobody edits this file.\n`);
  fs.appendFileSync(file, `\n## ${at.slice(11, 19)} UTC, message ${n}\n\n${body.trim()}\n`);
  saveFileNow(root, file, `The user wrote (message ${n})`);
}

function onPrompt(input) {
  const arrived = new Date().toISOString();
  const written = theUsersMessages(typeof input.prompt === 'string' ? input.prompt : '', arrived).filter((m) => m.text.trim() && !NOT_THE_USER.test(m.text));
  if (!written.length) return;
  const key = ensureKey();
  for (const root of rootsFor(input.cwd || process.env.CLAUDE_PROJECT_DIR || process.cwd())) {
    try {
      const kept = readMessages(root) || [];
      const file = path.join(root, TURN_FILE);
      let n = 0;
      try { n = parseInt(fs.readFileSync(file, 'utf8'), 10) || 0; } catch { /* first message */ }
      // The counter never goes back, even if its file was lost.
      n = Math.max(n, ...kept.map((m) => m.turn)) + 1;
      // The record as it stood when signing started here is the user's: sign it once.
      if (key && !exists(signedMarker(root))) {
        for (const m of kept) m.sig = signMessage(key, m);
        fs.mkdirSync(path.dirname(signedMarker(root)), { recursive: true });
        fs.writeFileSync(signedMarker(root), `${root}\n`);
      }
      const entries = written.map((m, i) => {
        const entry = { turn: n + i, at: m.at, text: m.text.slice(0, MESSAGE_MAX_CHARS) };
        // A message that was passed on keeps the moment it reached this session too.
        if (m.at !== arrived) entry.arrived = arrived;
        if (key) entry.sig = signMessage(key, entry);
        return entry;
      });
      writeFileAtomic(path.join(root, MESSAGES_FILE), JSON.stringify(kept.concat(entries).slice(-MESSAGES_KEPT), null, 2));
      fs.writeFileSync(file, String(n + entries.length - 1));
      entries.forEach((entry, i) => { try { keepWords(root, entry.turn, entry.at, written[i].text); } catch { /* the signed record above is what counts */ } });
    } catch { /* fail open for this workspace */ }
  }
}

function onEdit(input) {
  const ti = input.tool_input || {};
  const raw = ti.file_path || ti.notebook_path;
  if (!raw) return;
  const target = path.resolve(input.cwd || process.cwd(), raw);
  const root = findRoot(path.dirname(target)) || findRoot(input.cwd || process.env.CLAUDE_PROJECT_DIR || process.cwd());
  if (!root) return;

  // The first file edit in a workspace starts the user-message counter. From
  // then on the orchestrator knows the hooks are running, and a stage can be
  // confirmed only after the user has written since its audits passed. That
  // holds for the very first turn too.
  const turnFile = path.join(root, TURN_FILE);
  if (!exists(turnFile)) { try { fs.writeFileSync(turnFile, '0'); } catch { /* fail open */ } }

  if (isInside(root, target)) {
    const base = path.basename(target);
    const segments = path.relative(root, target).split(path.sep);
    const inLocks = segments[1] === LOCKS_DIRNAME;
    if (base === 'state.json' || base === 'state.json.bak' || base === TURN_FILE || base === MESSAGES_FILE || ROOT_NAMES.some((n) => n.marker === base) || base === LOCK_FILE || inLocks || (segments.length === 1 && (base === WORKSPACE_FILE || base === TAKEOVER_FILE || base === AWAY_PAGE))) {
      deny('This file belongs to the atelier orchestrator. Change stages only through scripts/workshop.mjs (begin, submit, sprint, audit, confirm, reopen, restore, branch).');
      return;
    }
    if (segments[1] === REVIEW_DIRNAME) {
      deny('The review pages are written by the orchestrator from the files of each phase, so that they show exactly what the user confirms. Nobody edits them. To change what a page shows, change the phase\'s own files in its stage, then run: node scripts/workshop.mjs review <slug> <stage>');
      return;
    }
    if ((segments[1] === IMPORT_DIRNAME && (base === 'baseline.json' || /-check\.json$/.test(base))) || segments.slice(1).join('/') === 'reports/build/run-proof.json' || (segments[1] === 'reports' && /^brief-r\d+\.md$/.test(base))) {
      deny('This file is the orchestrator\'s own record of what it compared, checked or ran. Nobody edits it. It is written again by the command that made it (import, submit, sprint submit, prove).');
      return;
    }
    if (segments[1] === 'run' || (segments.length === 2 && (base === 'run.json' || base === 'exports.json'))) {
      deny('This belongs to the orchestrator: the edition chosen for trying, the copy made to try it, and the exports. A copy is made again each time, so an edit there is lost and never reaches the product. Change the product in its own code, through the build, and the choice with: node scripts/workshop.mjs run <slug> --edition <name>');
      return;
    }
    if (segments[0] === WORDS_DIRNAME) {
      deny('This folder holds what the user wrote, word for word, kept by the hook the moment each message arrived. Nobody edits it. What the user says about the process and the people in it also goes, verbatim, in the solution\'s notes/ folder.');
      return;
    }
  }

  const slugs = fs.readdirSync(root).filter((d) => exists(path.join(root, d, 'state.json'))).sort();

  // The published design system is written by the orchestrator alone, when
  // the user confirms a stage that changed it. A solution's own copy follows
  // the rules of the stage that holds it, below.
  if (isInside(path.join(root, DESIGN_SYSTEM_DIRNAME), target)) {
    deny(`${path.basename(root)}/${DESIGN_SYSTEM_DIRNAME}/ holds the published versions of the design system. Nobody edits them. To change the system, the Head of Design edits the solution's own copy: the rules in <slug>/${SYSTEM_PARTS.rules.dir}/ during its design direction, the look in <slug>/${SYSTEM_PARTS.look.dir}/ during its visual design system stage. The orchestrator publishes a changed copy as the next version when the user confirms that stage.`);
    return;
  }
  for (const slug of slugs) {
    const solutionDir = path.join(root, slug);
    let state;
    try { state = loadState(solutionDir); } catch {
      // A damaged state file: this solution stays closed, the others stay guarded.
      if (isInside(solutionDir, target)) {
        deny(`The state file of ${slug} cannot be read, so its stages cannot be checked and its files stay closed. Tell the user. The orchestrator says how to put the state back: node scripts/workshop.mjs status ${slug}`);
        return;
      }
      continue;
    }
    if (!state) continue;
    let open;
    try { open = firstOpenStage(root, solutionDir, state); } catch { continue; }
    // While a product is imported, no file of it changes. The one place that
    // is added to is the safety net, while its step is being worked on.
    if (importing(state) && !isInside(root, target) && isInside(path.dirname(root), target)) {
      const net = netPath(solutionDir);
      const netOpen = net && isInside(path.resolve(path.dirname(root), net), target) && open && open.id === NET_STEP && state.stages[NET_STEP].status === 'in_progress';
      if (!netOpen) {
        deny(`${slug} is being imported: an import records the product as it is and changes no file of it. ${net ? `The only place it adds to is the safety net, ${net}/, while the step "${NET_STEP}" is in progress.` : 'Nothing of the product is written.'} What looks wrong is listed as "intended or bug?" for the user, never fixed here.`);
        return;
      }
    }
    const ids = idsOf(state);
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      const art = stageArtifacts(root, solutionDir, id);
      const { base, rels } = art;
      if (!rels.some((rel) => isInside(path.resolve(base, rel), target))) continue;
      const st = state.stages[id];
      if (id === 'build') {
        // Files that using the product creates, and files the build plan
        // declares as leftovers of a run, are never part of the lock.
        if (inIgnored(art, target) || isRuntimeFile(target)) continue;
        // The QA Engineer's own tests are free while the build is worked on or audited.
        if (inSpecTests(art, target) && open && open.index === i && ['in_progress', 'submitted', 'ready'].includes(st.status)) continue;
      }
      if (open && i === open.index && open.reason === 'drift') {
        deny(`Files of stage "${id}" of ${slug} changed after the user confirmed it. Tell the user. To see what changed and put it back as confirmed, run: node scripts/workshop.mjs restore ${slug} ${id} . To change the stage properly, run: node scripts/workshop.mjs reopen ${slug} ${id} --reason "..." .`);
        return;
      }
      if (st.status === 'confirmed' && stageValidity(root, solutionDir, state, i).valid) {
        deny(`Stage "${id}" of ${slug} was confirmed by the user and is locked. To change it, run: node scripts/workshop.mjs reopen ${slug} ${id} --reason "..." . Every later stage then runs again with its audits.`);
        return;
      }
      if (open && i > open.index) {
        deny(`Stage order is enforced for ${slug}: "${open.id}" must be audited and confirmed by the user before files of "${id}" are written.`);
        return;
      }
      if (open && i === open.index && st.status !== 'in_progress') {
        deny(`Stage "${id}" of ${slug} is ${st.status.replace('_', ' ')}. Run: node scripts/workshop.mjs begin ${slug} ${id} before changing its files.`);
        return;
      }
    }
  }
}

// A shell command can write anywhere, so the file guard above does not see
// it. A command that names one of the orchestrator's own records is refused,
// unless it only reads. What those records hold is also given by the
// orchestrator's own commands.
const STAGE_NAMES = [...STAGE_IDS, ...IMPORT_IDS].join('|');
const OWN_RECORDS = [
  [/\bstate\.json\b/, 'a state file'],
  [/\.messages\.json\b|(?:^|[\s\/"'=])\.turn\b/, 'the record of the user\'s messages'],
  [new RegExp(`\\b${WORDS_DIRNAME}\\/`), 'the user\'s words'],
  [new RegExp(`\\b${LOCKS_DIRNAME}\\/(?:${STAGE_NAMES})\\b|\\b(?:${ROOT_NAMES.map((n) => n.dir).join('|')})\\/[\\w-]+\\/${LOCKS_DIRNAME}\\b`), 'the copy of what the user confirmed'],
  [/\.claude\/atelier\b|\bATELIER_HOME\b/, 'the keys that sign the records'],
  [/\brun-proof\.json\b|\bbaseline\.json\b|\bexports\.json\b|\bbrief-r\d+\.md\b/, 'a record the orchestrator wrote of what it ran or checked'],
  [/\btakeover\.json\b|\bwhile-you-were-away\.html\b/, 'the record of a takeover'],
  [/\bATELIER_(?:RUN|COMMIT|PUSH|RUN_TIMEOUT)\s*=/, 'a switch of the orchestrator'],
];
function onBash(input) {
  const command = String((input.tool_input || {}).command || '');
  if (!command.trim()) return;
  if (!rootsFor(input.cwd || process.env.CLAUDE_PROJECT_DIR || process.cwd()).length) return;
  const hit = OWN_RECORDS.find(([pattern]) => pattern.test(command));
  if (!hit) return;
  // Reading is harmless: a command that only reads, and sends nothing into a file, may name them.
  const readOnly = /^\s*(?:cat|head|tail|less|wc|ls|stat|file|grep|rg|jq|diff|git\s+(?:diff|log|show|status|ls-files|blame))\b/.test(command) && !/[>;&|`$]|\btee\b/.test(command);
  if (readOnly && hit[1] !== 'the keys that sign the records' && hit[1] !== 'a switch of the orchestrator') return;
  deny(`This command names ${hit[1]}, which belongs to the Atelier orchestrator. No shell command writes, moves, deletes or copies it, and its switches are the user's to set. To see where a product stands: node scripts/workshop.mjs status <slug> --json (or changes, questions, sprint). To change a stage: begin, submit, audit, confirm, reopen, restore. Run the orchestrator's command on its own, without naming these files.`);
}

try {
  const mode = process.argv[2];
  const input = readInput();
  if (mode === 'prompt') onPrompt(input);
  else if (mode === 'edit') onEdit(input);
  else if (mode === 'bash') onBash(input);
} catch { /* fail open */ }
process.exit(0);
