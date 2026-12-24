#!/usr/bin/env node
// What the hooks of atelier call. It asks guard-rules.mjs whether an action
// may go on, and it refuses the action whenever no answer comes: the rules
// throw, cannot be loaded, get input they cannot read, or take too long. A
// guard that breaks and lets everything through guards nothing.
//
// It stays small and imports nothing that can break with the rules, which
// run in a thread of their own so that even a loop without an end is cut off.
//
// The user can lift a refusal that comes from a broken guard, and nobody
// else can: by writing "unblock atelier" on a line of its own. For a day, an
// action the guard cannot judge then goes through, and each one is told. What
// a working guard refuses stays refused. The message is never what breaks:
// the prompt hook lets every message of the user through.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const PASS_HOURS = 24;
const PHRASE = 'unblock atelier';
// Below the time limits in hooks/hooks.json: a hook that Claude Code cuts off
// lets the action through, so this one answers before that.
const LIMIT_MS = (mode) => Number(process.env.ATELIER_GUARD_LIMIT_MS) || (mode === 'prompt' ? 50000 : 20000);
const passFile = () => path.join(process.env.ATELIER_HOME || path.join(os.homedir(), '.claude', 'atelier'), 'guard-pass.json');
const say = (o) => fs.writeSync(1, JSON.stringify(o));
const line = (e) => String((e && e.message) || e).replace(/\s+/g, ' ').trim().slice(0, 400);

if (isMainThread) await main();
else {
  const { judge } = await import('./guard-rules.mjs');
  parentPort.postMessage({ refusal: judge(workerData.mode, workerData.input) });
}

async function main() {
  const mode = process.argv[2];
  let input = {};
  let outcome;
  try {
    const raw = fs.readFileSync(0, 'utf8');
    try { input = JSON.parse(raw); } catch (e) { throw new Error(`what the hook was given cannot be read (${line(e)})`); }
    if (!input || typeof input !== 'object') { input = {}; throw new Error('what the hook was given is not an object'); }
    outcome = await ask(mode, input);
  } catch (e) { outcome = { error: line(e) }; }
  if (mode === 'prompt') await onPrompt(input, outcome);
  else if (outcome.error) broken(input, outcome.error);
  else if (outcome.refusal) refuse(outcome.refusal);
  process.exit(0);
}

function ask(mode, input) {
  return new Promise((resolve) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: { mode, input } });
    const timer = setTimeout(() => resolve({ error: `it gave no answer in ${LIMIT_MS(mode) / 1000} seconds` }), LIMIT_MS(mode));
    const done = (o) => { clearTimeout(timer); resolve(o); };
    worker.on('message', done);
    worker.on('error', (e) => done({ error: line(e) }));
    worker.on('exit', (code) => done({ error: `it stopped without an answer (exit code ${code})` }));
  });
}

function refuse(reason) {
  say({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason } });
}

// The guard could not judge this action. Outside a workspace of atelier it
// has nothing to guard, and says nothing.
function broken(input, why) {
  if (!nearWorkspace(input)) return;
  const pass = readPass();
  if (pass) { say({ systemMessage: `Atelier's guard is broken (${why}) and let this action through unchecked, because you wrote "${PHRASE}". That holds until ${pass.until.slice(0, 16).replace('T', ' ')} UTC.` }); return; }
  refuse(`Atelier's guard is broken, so this action is refused: it could not be checked. What went wrong: ${why}. Do not try another way to do the same thing. Tell the user, in plain words, what went wrong and that they have two ways on. (1) Reinstall or update the Atelier plugin, which is the lasting repair. (2) Write "${PHRASE}" on a line of its own in a message: for ${PASS_HOURS} hours, actions the guard cannot check then go through unchecked, while everything it can check stays guarded. Only a message of theirs does that. Then end your turn.`);
}

async function onPrompt(input, outcome) {
  const notes = [];
  try {
    const { theUsersMessages } = await import('./said.mjs');
    const lines = theUsersMessages(typeof input.prompt === 'string' ? input.prompt : '', new Date().toISOString()).flatMap((m) => m.text.split(/\r?\n/));
    if (lines.some((l) => l.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim() === PHRASE)) {
      const until = new Date(Date.now() + PASS_HOURS * 3600 * 1000).toISOString();
      fs.mkdirSync(path.dirname(passFile()), { recursive: true, mode: 0o700 });
      fs.writeFileSync(passFile(), JSON.stringify({ until }));
      notes.push(`The user wrote "${PHRASE}": until ${until.slice(0, 16).replace('T', ' ')} UTC, an action that Atelier's guard cannot check because the guard itself is broken goes through unchecked. What the guard can check stays guarded.`);
    }
  } catch (e) { if (nearWorkspace(input)) notes.push(`Atelier could not tell whether the user lifted a refusal: ${line(e)}. Tell them.`); }
  if (outcome.error && nearWorkspace(input)) notes.push(`Atelier could not record this message of the user (${outcome.error}), so nothing in it can be used to confirm a phase or answer a question. Tell them, and that reinstalling or updating the Atelier plugin is the repair.`);
  if (notes.length) say({ hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: notes.join('\n') } });
}

function readPass() {
  try { const p = JSON.parse(fs.readFileSync(passFile(), 'utf8')); return Date.parse(p.until) > Date.now() && Date.parse(p.until) <= Date.now() + PASS_HOURS * 3600 * 1000 ? p : null; } catch { return null; }
}

// Is this action near a workspace? Asked without the rules, which may be what
// is broken: at or above the folder and the file at hand, then up to three
// folders below. When that cannot be told either, the answer is yes.
function nearWorkspace(input) {
  try {
    const is = (dir) => (path.basename(dir) === 'workshop' && fs.existsSync(path.join(dir, '.workshop-root'))) || (path.basename(dir) === 'factory' && fs.existsSync(path.join(dir, '.factory-root')));
    const holds = (dir) => is(dir) || is(path.join(dir, 'workshop')) || is(path.join(dir, 'factory'));
    const cwd = path.resolve(String(input.cwd || process.env.CLAUDE_PROJECT_DIR || process.cwd()));
    const ti = input.tool_input && typeof input.tool_input === 'object' ? input.tool_input : {};
    const file = ti.file_path || ti.notebook_path;
    for (const start of [cwd, ...(file ? [path.dirname(path.resolve(cwd, String(file)))] : [])]) {
      for (let dir = start; ; dir = path.dirname(dir)) { if (holds(dir)) return true; if (path.dirname(dir) === dir) break; }
    }
    let seen = 0;
    const below = (dir, depth) => {
      let entries;
      try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return false; }
      return entries.some((d) => d.isDirectory() && !d.name.startsWith('.') && d.name !== 'node_modules' && ++seen <= 3000 && (holds(path.join(dir, d.name)) || (depth < 3 && below(path.join(dir, d.name), depth + 1))));
    };
    return below(cwd, 1);
  } catch { return true; }
}
