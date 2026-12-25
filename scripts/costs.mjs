// What a solution really cost, and which checks found something: one line for
// each agent run that was handed in and for each check code made. Nothing is
// decided from it here and no check is skipped because of it. It exists so
// that the person who decides later which checks a small product can do
// without has numbers of real products in front of them.
//
// The tokens and the minutes of an agent run are read from the transcript
// Claude Code keeps of that agent on this machine, which the receipt of its
// report names. Where there is none, the run is counted without them.
//
// What it does not hold: an agent that was sent out and handed nothing in,
// and a report that had to be written again.
import fs from 'node:fs';
import path from 'node:path';

export const COSTS_FILE = 'costs.jsonl';
const LEVELS = ['blocking', 'major', 'minor'];

// Never stops the work it counts: a line that cannot be written is lost.
export function note(solutionDir, line) {
  try { fs.appendFileSync(path.join(solutionDir, COSTS_FILE), `${JSON.stringify({ at: new Date().toISOString(), ...line })}\n`); } catch { /* the count is one short */ }
}

export function readCosts(solutionDir) {
  let text = '';
  try { text = fs.readFileSync(path.join(solutionDir, COSTS_FILE), 'utf8'); } catch { /* nothing counted yet */ }
  const lines = [];
  let unread = 0;
  for (const raw of text.split('\n').filter((l) => l.trim())) {
    let x = null;
    try { x = JSON.parse(raw); } catch { /* counted as unread */ }
    if (x && typeof x === 'object' && (x.agent || x.check)) lines.push(x); else unread++;
  }
  return { lines, unread };
}

// What one agent run used, from its own transcript: each answer of the model
// once, by its id, and the time from its first line to its last.
export function usageOf(receipt) {
  if (!receipt || !receipt.transcript || !receipt.agent_id) return {};
  const file = path.join(receipt.transcript.replace(/\.jsonl$/, ''), 'subagents', `agent-${receipt.agent_id}.jsonl`);
  let text = '';
  try { text = fs.readFileSync(file, 'utf8'); } catch { return {}; }
  const answers = new Map();
  let first = null; let last = null;
  for (const raw of text.split('\n')) {
    if (!raw.trim()) continue;
    let x = null;
    try { x = JSON.parse(raw); } catch { continue; }
    const t = Date.parse(x && x.timestamp);
    if (Number.isFinite(t)) { if (first === null || t < first) first = t; if (last === null || t > last) last = t; }
    const m = x && x.type === 'assistant' && x.message;
    if (m && m.usage && typeof m.usage === 'object') answers.set(m.id || answers.size, m.usage);
  }
  if (!answers.size) return {};
  const sum = (k) => [...answers.values()].reduce((n, u) => n + (Number(u[k]) || 0), 0);
  return {
    tokens: { input: sum('input_tokens'), output: sum('output_tokens'), cache_read: sum('cache_read_input_tokens'), cache_write: sum('cache_creation_input_tokens') },
    minutes: first !== null && last !== null ? Math.round((last - first) / 6000) / 10 : null,
  };
}
const TOKEN_KINDS = ['input', 'output', 'cache_read', 'cache_write'];
const noTokens = () => Object.fromEntries(TOKEN_KINDS.map((k) => [k, 0]));
const addUse = (to, x) => { if (x.tokens && typeof x.tokens === 'object') { to.measured++; for (const k of TOKEN_KINDS) to.tokens[k] += Number(x.tokens[k]) || 0; to.minutes += Number(x.minutes) || 0; } };

const add = (map, key, make) => { if (!map.has(key)) map.set(key, make()); return map.get(key); };
export function sumCosts({ lines, unread }) {
  const phases = new Map();
  const checkers = new Map();
  const checks = new Map();
  for (const x of lines) {
    const found = Object.fromEntries(LEVELS.map((k) => [k, Number(x[k]) || 0]));
    const p = add(phases, x.phase || 'other', () => ({ phase: x.phase || 'other', makers: 0, checkers: 0, code_checks: 0, code_found: 0, blocking: 0, major: 0, minor: 0, measured: 0, tokens: noTokens(), minutes: 0 }));
    if (x.check) {
      p.code_checks++;
      if (x.found) p.code_found++;
      const c = add(checks, x.check, () => ({ check: x.check, ran: 0, found_something: 0, findings: 0 }));
      c.ran++;
      if (x.found) { c.found_something++; c.findings += x.found; }
    } else if (x.as === 'maker') { p.makers++; addUse(p, x); }
    else {
      p.checkers++;
      addUse(p, x);
      for (const k of LEVELS) p[k] += found[k];
      const key = `${x.agent} ${x.phase}`;
      const c = add(checkers, key, () => ({ agent: x.agent, phase: x.phase, runs: 0, sent_back: 0, blocking: 0, major: 0, minor: 0, ran_at: [] }));
      c.runs++;
      if (x.sent_back) c.sent_back++;
      // The model and effort Claude Code said the agent ran at, when it said so.
      const at = [x.model, x.effort ? `${x.effort} effort` : ''].filter(Boolean).join(', ');
      if (at && !c.ran_at.includes(at)) c.ran_at.push(at);
      for (const k of LEVELS) c[k] += found[k];
    }
  }
  const all = [...phases.values()];
  return {
    since: lines.length ? lines[0].at : null,
    agent_runs: all.reduce((n, p) => n + p.makers + p.checkers, 0),
    measured_runs: all.reduce((n, p) => n + p.measured, 0),
    tokens: Object.fromEntries(TOKEN_KINDS.map((k) => [k, all.reduce((n, p) => n + p.tokens[k], 0)])),
    minutes: Math.round(all.reduce((n, p) => n + p.minutes, 0) * 10) / 10,
    phases: all,
    checkers: [...checkers.values()],
    code_checks: [...checks.values()],
    unread,
  };
}
