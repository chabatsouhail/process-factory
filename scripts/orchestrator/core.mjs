// The record of a product: where the workshop is, reading and writing the
// state, and the context every command works in.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Damaged, exists, loadState, markerOf, ROOT_DIRNAME, rootsFor, trustedMessages } from '../lib.mjs';
import { compareWithSaved, signedHere } from '../origin.mjs';
import { NotTheSaved, Refusal, live } from './base.mjs';
import { MOVES_WORK, noteRefused, solutions, untouchedDiff, untouchedMessage } from './record.mjs';
import { settleTakeover } from './takeover.mjs';

export const MAX_ROUNDS_BEFORE_ESCALATION = 3;
export const MIN_DEPLOY_GUIDE_CHARS = 300;
// A reason someone will read and rely on is more than a word or two.
export const MIN_REASON_CHARS = 20;
export const MIN_WHY_CHARS = 60;
export const MIN_REPORT_BYTES = 200;
// A product has no tokens of its own: these two files are refused.
export const SOLUTION_TOKENS = 'design/visual/tokens.json';
export const PROTOTYPE_OVERLAY = 'design/prototype/tokens.json';
export const PLUGIN_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
// A change is sorted by one question: which is the earliest phase it
// affects? That phase is the one reopened. --kind is a label the Product
// Manager may add for the record, in its own words.
export const CHANGE_LABEL = /^[a-z][a-z0-9 -]{1,39}$/;
export const refuse = (msg) => { throw new Refusal(msg); };
export function parseArgs(argv) {
  const pos = [];
  const opt = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) opt[key] = true;
      else { opt[key] = next; i++; }
    } else pos.push(a);
  }
  return { pos, opt };
}
export const now = () => new Date().toISOString();
// The workspace a command works on: named with --root, at or above the current
// folder, or the only one below it (a session opened above the project).
export function workspaceRoot(opt) {
  if (opt.root) return path.resolve(opt.root);
  const found = rootsFor(process.cwd());
  if (found.length > 1) refuse(`Several workshop workspaces lie below ${process.cwd()}: ${found.join(', ')}. Run the command from inside the project you mean.`);
  return found[0] || null;
}
export function context(opt, slug, { mustExist = true } = {}) {
  const rootDir = workspaceRoot(opt);
  if (!rootDir || !markerOf(rootDir)) {
    if (mustExist) refuse(`No workshop workspace found from ${process.cwd()}. Run "init <slug> --name <name>" in the project folder first.`);
    return { rootDir: rootDir || path.join(process.cwd(), ROOT_DIRNAME) };
  }
  settleTakeover(rootDir);
  wordsByNumber(rootDir, opt);
  if (!slug) return { rootDir };
  if (!/^[a-z0-9][a-z0-9-]*$/.test(slug)) refuse(`"${slug}" is not a valid solution name. Use lowercase letters, digits and hyphens.`);
  const solutionDir = path.join(rootDir, slug);
  const state = openState(rootDir, solutionDir);
  if (!state && mustExist) refuse(`No solution "${slug}" in ${rootDir}. Known: ${solutions(rootDir).join(', ') || 'none'}.`);
  const ctx = { rootDir, solutionDir, state, slug };
  if (state) {
    live.lastCtx = ctx;
    if (MOVES_WORK.has(live.currentCommand)) { const diff = untouchedDiff(ctx); if (diff.length) refuse(untouchedMessage(ctx, diff)); }
  }
  return ctx;
}
// The user's decision can be given by the number of the message that holds
// it (--message 12) instead of quoting it (--words "..."): their words then
// never pass through a shell, where a quote mark or a dollar sign changes them.
export function wordsByNumber(rootDir, opt) {
  if (opt.message === undefined) return;
  if (opt.words !== undefined) refuse('Give the user\'s decision once: --words "<their reply>", or --message <the number of their message>.');
  const n = Number(opt.message);
  const trusted = trustedMessages(rootDir);
  if (!Number.isInteger(n) || !trusted || trusted.problem) refuse(`--message takes the number of a message of the user that is on record here${trusted && trusted.problem ? ', and the record cannot be checked on this machine until they write again' : ''}. See them with: messages`);
  const found = trusted.messages.find((m) => m.turn === n);
  if (!found || !found.text.trim()) refuse(`No message ${opt.message} of the user is on record. See the latest with: messages`);
  opt.words = found.text.trim().replace(/\s+/g, ' ');
  opt.message_turn = n;
}
export function openState(rootDir, solutionDir) {
  if (exists(path.join(solutionDir, 'state.json')) && !signedHere(solutionDir)) {
    const c = compareWithSaved(rootDir, solutionDir);
    const slug = path.basename(solutionDir);
    if (!c.ok) noteRefused(rootDir, solutionDir);
    if (!c.ok) throw new NotTheSaved(c.kind === 'behind'
      ? `The progress record of ${slug} on this machine is an earlier one than the last saved (${c.where}).${c.unreached || ''} Nothing goes on from it. ${c.can_sync ? 'Run: sync' : `This is not only a copy that is behind: the record alone was put back to an earlier state. Tell the user. To take the saved one: restore ${slug} state`}`
      : `The progress record of ${slug} on this machine is not the one last saved (${c.where}), and this machine did not write it: something other than the orchestrator changed it, or it was never saved.${c.unreached || ''} Nothing goes on from a record nobody can vouch for. Tell the user. To take the saved one: restore ${slug} state. If the user says the one here is right, they are shown what differs first: accept-state ${slug}. The other products are not affected.`);
    if (c.note) live.recordNotice = live.recordNotice ? `${live.recordNotice}\n${c.note}` : c.note;
  }
  return loadState(solutionDir);
}
// A solution's state, or null when its file is damaged: one damaged solution
// does not stop the others.
export function tryState(dir) {
  try { return openState(path.dirname(dir), dir); } catch (e) { if (e instanceof Damaged) return null; throw e; }
}
