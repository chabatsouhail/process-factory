// What a solution really cost, and which checks found something: one line for
// each agent run that was handed in and for each check code made. Nothing is
// decided from it here and no check is skipped because of it. It exists so
// that the person who decides later which checks a small product can do
// without has numbers of real products in front of them.
//
// What it does not hold: an agent that was sent out and handed nothing in, a
// report that had to be written again, and the tokens an agent used. The
// hooks and commands of this plugin do not see those.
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

const add = (map, key, make) => { if (!map.has(key)) map.set(key, make()); return map.get(key); };
export function sumCosts({ lines, unread }) {
  const phases = new Map();
  const checkers = new Map();
  const checks = new Map();
  for (const x of lines) {
    const found = Object.fromEntries(LEVELS.map((k) => [k, Number(x[k]) || 0]));
    const p = add(phases, x.phase || 'other', () => ({ phase: x.phase || 'other', makers: 0, checkers: 0, code_checks: 0, code_found: 0, blocking: 0, major: 0, minor: 0 }));
    if (x.check) {
      p.code_checks++;
      if (x.found) p.code_found++;
      const c = add(checks, x.check, () => ({ check: x.check, ran: 0, found_something: 0, findings: 0 }));
      c.ran++;
      if (x.found) { c.found_something++; c.findings += x.found; }
    } else if (x.as === 'maker') p.makers++;
    else {
      p.checkers++;
      for (const k of LEVELS) p[k] += found[k];
      const key = `${x.agent} ${x.phase}`;
      const c = add(checkers, key, () => ({ agent: x.agent, phase: x.phase, runs: 0, sent_back: 0, blocking: 0, major: 0, minor: 0 }));
      c.runs++;
      if (x.sent_back) c.sent_back++;
      for (const k of LEVELS) c[k] += found[k];
    }
  }
  const all = [...phases.values()];
  return {
    since: lines.length ? lines[0].at : null,
    agent_runs: all.reduce((n, p) => n + p.makers + p.checkers, 0),
    phases: all,
    checkers: [...checkers.values()],
    code_checks: [...checks.values()],
    unread,
  };
}
