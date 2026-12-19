#!/usr/bin/env node
// Hook guard for process-factory. Two jobs, both silent unless they block:
//   prompt  count the user's messages, so a stage can only be confirmed
//           after the user has actually written since its audits passed
//   edit    keep the file tools out of locked stages, out of stages whose
//           turn has not come, and out of the orchestrator's own state
// It fails open: any error here lets the action through.
import fs from 'node:fs';
import path from 'node:path';
import {
  ROOT_MARKER, TURN_FILE, STAGES, STAGE_IDS, findRoot, exists, loadState, stageArtifacts,
  stageValidity, firstOpenStage, isInside, outsideBuildLock, DESIGN_SYSTEM_DIRNAME, DIRECTION_STAGE,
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
    if (base === 'state.json' || base === TURN_FILE || base === ROOT_MARKER) {
      deny('This file belongs to the process-factory orchestrator. Change stages only through scripts/factory.mjs (begin, submit, audit, confirm, reopen).');
      return;
    }
  }

  const slugs = fs.readdirSync(root).filter((d) => exists(path.join(root, d, 'state.json')));

  // The shared design system changes only through an audited stage: while
  // some solution's design direction is open and in progress.
  if (isInside(path.join(root, DESIGN_SYSTEM_DIRNAME), target)) {
    const inDirection = slugs.some((slug) => {
      const state = loadState(path.join(root, slug));
      if (!state) return false;
      const open = firstOpenStage(root, path.join(root, slug), state);
      return open && open.id === DIRECTION_STAGE && state.stages[DIRECTION_STAGE].status === 'in_progress';
    });
    if (!inDirection) {
      deny(`The shared design system in ${path.basename(root)}/${DESIGN_SYSTEM_DIRNAME}/ changes only during a design direction stage that is in progress, so that every change is audited and confirmed. To change it, reopen the design direction of a solution: node scripts/factory.mjs reopen <slug> ${DIRECTION_STAGE} --reason "..."`);
      return;
    }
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
