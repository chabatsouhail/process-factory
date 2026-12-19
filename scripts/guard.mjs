#!/usr/bin/env node
// Hook guard for process-factory. Two jobs, both silent unless they block:
//   prompt  count the user's messages and keep their words, so a stage can
//           only be confirmed with words the user actually wrote since its
//           audits passed
//   edit    keep the file tools out of locked stages, out of stages whose
//           turn has not come, and out of the orchestrator's own state
// It fails open: any error here lets the action through.
import fs from 'node:fs';
import path from 'node:path';
import {
  ROOT_MARKER, TURN_FILE, MESSAGES_FILE, MESSAGES_KEPT, MESSAGE_MAX_CHARS, readMessages, STAGES, STAGE_IDS, findRoot, exists, loadState, stageArtifacts,
  stageValidity, firstOpenStage, isInside, outsideBuildLock, DESIGN_SYSTEM_DIRNAME, SYSTEM_PARTS,
} from './lib.mjs';

function readInput() {
  try { return JSON.parse(fs.readFileSync(0, 'utf8') || '{}'); } catch { return {}; }
}

function deny(reason) {
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason } }));
}

function onPrompt(input) {
  const root = findRoot(input.cwd || process.env.CLAUDE_PROJECT_DIR || process.cwd());
  if (!root) return;
  const file = path.join(root, TURN_FILE);
  let n = 0;
  try { n = parseInt(fs.readFileSync(file, 'utf8'), 10) || 0; } catch { /* first message */ }
  fs.writeFileSync(file, String(n + 1));
  // Keep what the user wrote. A confirmation is accepted only when it quotes
  // one of these messages, so nobody can confirm in the user's name.
  const text = typeof input.prompt === 'string' ? input.prompt.slice(0, MESSAGE_MAX_CHARS) : '';
  const kept = (readMessages(root) || []).concat({ turn: n + 1, at: new Date().toISOString(), text }).slice(-MESSAGES_KEPT);
  fs.writeFileSync(path.join(root, MESSAGES_FILE), JSON.stringify(kept, null, 2));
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
    if (base === 'state.json' || base === TURN_FILE || base === MESSAGES_FILE || base === ROOT_MARKER) {
      deny('This file belongs to the process-factory orchestrator. Change stages only through scripts/factory.mjs (begin, submit, audit, confirm, reopen).');
      return;
    }
  }

  const slugs = fs.readdirSync(root).filter((d) => exists(path.join(root, d, 'state.json')));

  // The published design system is written by the orchestrator alone, when
  // the user confirms a stage that changed it. A solution's own copy follows
  // the rules of the stage that holds it, below.
  if (isInside(path.join(root, DESIGN_SYSTEM_DIRNAME), target)) {
    deny(`${path.basename(root)}/${DESIGN_SYSTEM_DIRNAME}/ holds the published versions of the design system. Nobody edits them. To change the system, the design lead edits the solution's own copy: the rules in <slug>/${SYSTEM_PARTS.rules.dir}/ during its design direction, the look in <slug>/${SYSTEM_PARTS.look.dir}/ during its visual design system stage. The orchestrator publishes a changed copy as the next version when the user confirms that stage.`);
    return;
  }
  for (const slug of slugs) {
    const solutionDir = path.join(root, slug);
    const state = loadState(solutionDir);
    if (!state) continue;
    const open = firstOpenStage(root, solutionDir, state);
    for (let i = 0; i < STAGES.length; i++) {
      const id = STAGE_IDS[i];
      const art = stageArtifacts(root, solutionDir, id);
      const { base, rels } = art;
      if (!rels.some((rel) => isInside(path.resolve(base, rel), target))) continue;
      const st = state.stages[id];
      // The tester's own spec tests, and files the build plan declares as
      // test leftovers, are not part of the build's lock.
      if (id === 'build' && outsideBuildLock(art, target) && open && open.index === i && st.status !== 'pending') continue;
      if (open && i === open.index && open.reason === 'drift') {
        deny(`Files of stage "${id}" of ${slug} changed after the user confirmed it. Tell the user. To change the stage properly, run: node scripts/factory.mjs reopen ${slug} ${id} --reason "..." . To undo the change, restore the files from version control with a shell command.`);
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
