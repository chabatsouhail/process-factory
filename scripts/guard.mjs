#!/usr/bin/env node
// Hook guard for process-factory. Two jobs, both silent unless they block:
//   prompt  count the user's messages and keep their words, signed, so a
//           stage can only be confirmed with words the user actually wrote
//           since its audits passed
//   edit    keep the file tools out of locked stages, out of stages whose
//           turn has not come, and out of the orchestrator's own records
// It fails open on an error of its own, with one exception: a solution whose
// state file cannot be read stays closed, and the others stay guarded.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  ROOT_DIRNAME, ROOT_MARKER, TURN_FILE, MESSAGES_FILE, MESSAGES_KEPT, MESSAGE_MAX_CHARS, LOCK_FILE, LOCKS_DIRNAME, readMessages, STAGES, STAGE_IDS, findRoot, rootsFor, exists, loadState, stageArtifacts,
  stageValidity, firstOpenStage, isInside, inIgnored, inSpecTests, isRuntimeFile, DESIGN_SYSTEM_DIRNAME, SYSTEM_PARTS, writeFileAtomic,
  keyDir, readKey, signMessage, signedMarker,
} from './lib.mjs';

function readInput() {
  try { return JSON.parse(fs.readFileSync(0, 'utf8') || '{}'); } catch { return {}; }
}

function deny(reason) {
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason } }));
}

// The workspaces a session folder belongs to: the one at or above it, or,
// when the session was opened above the project, those up to three levels below.
function ensureKey() {
  const existing = readKey();
  if (existing) return existing;
  try {
    fs.mkdirSync(keyDir(), { recursive: true, mode: 0o700 });
    fs.writeFileSync(path.join(keyDir(), 'key'), crypto.randomBytes(32).toString('hex') + '\n', { mode: 0o600, flag: 'wx' });
  } catch { /* another session made it first, or the folder cannot be written */ }
  return readKey();
}

// Turns that Claude Code starts by itself also reach this hook. They are not
// the user writing, so they are neither counted nor kept.
const NOT_THE_USER = /^\s*<(task-notification|system-reminder)\b/i;

// In a claude.ai project, what the person writes reaches the session inside an
// envelope, beside words of other sessions. Only the person's own parts are
// theirs; an envelope without any is not the user writing.
const ENVELOPE = /<coordinator-relay>|<wake\b[^>]*>/i;
function theUsersWords(prompt) {
  if (!ENVELOPE.test(prompt)) return prompt;
  const parts = [];
  for (const m of prompt.matchAll(/<cited\b[^>]*\bauthor="user"[^>]*>([\s\S]*?)<\/cited>/gi)) parts.push(m[1]);
  for (const m of prompt.matchAll(/<message\b(?=[^>]*\bfrom="human")(?=[^>]*\btrust="principal")[^>]*>([\s\S]*?)<\/message>/gi)) parts.push(m[1]);
  const plain = (t) => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&').trim();
  return parts.map(plain).filter(Boolean).join('\n\n');
}

function onPrompt(input) {
  const text = theUsersWords(typeof input.prompt === 'string' ? input.prompt : '').slice(0, MESSAGE_MAX_CHARS);
  if (!text.trim() || NOT_THE_USER.test(text)) return;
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
      const entry = { turn: n, at: new Date().toISOString(), text };
      if (key) entry.sig = signMessage(key, entry);
      writeFileAtomic(path.join(root, MESSAGES_FILE), JSON.stringify(kept.concat(entry).slice(-MESSAGES_KEPT), null, 2));
      fs.writeFileSync(file, String(n));
    } catch { /* fail open for this workspace */ }
  }
}

function onEdit(input) {
  const ti = input.tool_input || {};
  const raw = ti.file_path || ti.notebook_path;
  if (!raw) return;
  const target = path.resolve(input.cwd || process.cwd(), raw);
  const root = findRoot(path.dirname(target)) || findRoot(input.cwd || process.env.CLAUDE_PROJECT_DIR || process.cwd());
  if (!root || !exists(path.join(root, ROOT_MARKER))) return;

  // The first file edit in a workspace starts the user-message counter. From
  // then on the orchestrator knows the hooks are running, and a stage can be
  // confirmed only after the user has written since its audits passed. That
  // holds for the very first turn too.
  const turnFile = path.join(root, TURN_FILE);
  if (!exists(turnFile)) { try { fs.writeFileSync(turnFile, '0'); } catch { /* fail open */ } }

  if (isInside(root, target)) {
    const base = path.basename(target);
    const inLocks = path.relative(root, target).split(path.sep)[1] === LOCKS_DIRNAME;
    if (base === 'state.json' || base === 'state.json.bak' || base === TURN_FILE || base === MESSAGES_FILE || base === ROOT_MARKER || base === LOCK_FILE || inLocks) {
      deny('This file belongs to the process-factory orchestrator. Change stages only through scripts/factory.mjs (begin, submit, audit, confirm, reopen, restore).');
      return;
    }
  }

  const slugs = fs.readdirSync(root).filter((d) => exists(path.join(root, d, 'state.json'))).sort();

  // The published design system is written by the orchestrator alone, when
  // the user confirms a stage that changed it. A solution's own copy follows
  // the rules of the stage that holds it, below.
  if (isInside(path.join(root, DESIGN_SYSTEM_DIRNAME), target)) {
    deny(`${path.basename(root)}/${DESIGN_SYSTEM_DIRNAME}/ holds the published versions of the design system. Nobody edits them. To change the system, the design lead edits the solution's own copy: the rules in <slug>/${SYSTEM_PARTS.rules.dir}/ during its design direction, the look in <slug>/${SYSTEM_PARTS.look.dir}/ during its visual design system stage. The orchestrator publishes a changed copy as the next version when the user confirms that stage.`);
    return;
  }
  for (const slug of slugs) {
    const solutionDir = path.join(root, slug);
    let state;
    try { state = loadState(solutionDir); } catch {
      // A damaged state file: this solution stays closed, the others stay guarded.
      if (isInside(solutionDir, target)) {
        deny(`The state file of ${slug} cannot be read, so its stages cannot be checked and its files stay closed. Tell the user. The orchestrator says how to put the state back: node scripts/factory.mjs status ${slug}`);
        return;
      }
      continue;
    }
    if (!state) continue;
    let open;
    try { open = firstOpenStage(root, solutionDir, state); } catch { continue; }
    for (let i = 0; i < STAGES.length; i++) {
      const id = STAGE_IDS[i];
      const art = stageArtifacts(root, solutionDir, id);
      const { base, rels } = art;
      if (!rels.some((rel) => isInside(path.resolve(base, rel), target))) continue;
      const st = state.stages[id];
      if (id === 'build') {
        // Files that using the product creates, and files the build plan
        // declares as leftovers of a run, are never part of the lock.
        if (inIgnored(art, target) || isRuntimeFile(target)) continue;
        // The tester's own tests are free while the build is worked on or audited.
        if (inSpecTests(art, target) && open && open.index === i && ['in_progress', 'submitted', 'ready'].includes(st.status)) continue;
      }
      if (open && i === open.index && open.reason === 'drift') {
        deny(`Files of stage "${id}" of ${slug} changed after the user confirmed it. Tell the user. To see what changed and put it back as confirmed, run: node scripts/factory.mjs restore ${slug} ${id} . To change the stage properly, run: node scripts/factory.mjs reopen ${slug} ${id} --reason "..." .`);
        return;
      }
      if (st.status === 'confirmed' && stageValidity(root, solutionDir, state, i).valid) {
        deny(`Stage "${id}" of ${slug} was confirmed by the user and is locked. To change it, run: node scripts/factory.mjs reopen ${slug} ${id} --reason "..." . Every later stage then runs again with its audits.`);
        return;
      }
      if (open && i > open.index) {
        deny(`Stage order is enforced for ${slug}: "${open.id}" must be audited and confirmed by the user before files of "${id}" are written.`);
        return;
      }
      if (open && i === open.index && st.status !== 'in_progress') {
        deny(`Stage "${id}" of ${slug} is ${st.status.replace('_', ' ')}. Run: node scripts/factory.mjs begin ${slug} ${id} before changing its files.`);
        return;
      }
    }
  }
}

try {
  const mode = process.argv[2];
  const input = readInput();
  if (mode === 'prompt') onPrompt(input);
  else if (mode === 'edit') onEdit(input);
} catch { /* fail open */ }
process.exit(0);
