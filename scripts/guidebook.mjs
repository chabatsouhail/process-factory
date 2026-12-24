// The guidebook: one set of walks that grows with the phases, so that the
// user knows what to check when a phase waits for them.
//
// A walk is one concrete example of a workflow from start to end, with named
// people: the normal case, each branch, each refusal and each exception.
// Phase 1 writes the walks. Each later phase adds one layer to the same
// walks, in a file of its own, and never rewrites an earlier layer:
//
//   phase 1  walks.json                     the walks, told step by step
//   phase 3  design/tasks.json              the steps of each task, and its ranking
//   phase 4  design/wireframes/guide.json   where each task step happens, and what shows after it
//   phase 6  design/prototype/guide.json    the route through the prototype: what to click and type
//   phase 8  <tests>/spec-tests/guidebook.json   the same route through the product
//
// What must show after a step is always older than the work being checked:
// the route of phase 6 is held to what phase 4 said, the route of phase 8 to
// the same. The maker of a phase writes how, never what must happen.
//
// The orchestrator follows every route itself, in a browser or a shell, and
// writes the instructions the user reads from what it found there. No agent
// writes an instruction. No dependencies beyond Node itself.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { sha256, readJson, exists, plainWords, loadBuildPlan, AUDIT_TESTS_DIRNAME, MESSAGE_TEXTS, interfaceAnswers, GUIDE_LAYERS, GUIDE_ROUTE_NAME, GUIDE_DIRNAME } from './lib.mjs';
import { refusingRules } from './spec.mjs';
import { parseTerminal, parseSpeech, findBrowser } from './checks.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const arr = (v) => (Array.isArray(v) ? v : []);
const text = (v) => (typeof v === 'string' ? v.trim() : '');
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

export const WALKS_FILE = GUIDE_LAYERS.spec;
export const TASKS_FILE = GUIDE_LAYERS.tasks;
export const TASKS_DOC = 'design/tasks.md';
export const PLACES_FILE = GUIDE_LAYERS.wireframes;
export const PROTOTYPE_ROUTE = GUIDE_LAYERS.prototype;
export { GUIDE_DIRNAME };
export const LAYER_STAGES = ['spec', 'tasks', 'wireframes', 'prototype', 'build'];
export const GUIDE_PAGE = `${GUIDE_DIRNAME}/index.html`;
export const ROUTE_RECORDS = { prototype: `${GUIDE_DIRNAME}/prototype.json`, build: `${GUIDE_DIRNAME}/build.json` };
export const SHOTS_DIR = `${GUIDE_DIRNAME}/shots`;
const MARKS = 'design/wireframes/marks.json';
const CATALOG = 'design/direction/messages.json';

// The route through the product belongs to the QA Engineer, with its tests.
export function productRouteRel(plan) {
  const named = text(plan && plan.guidebook);
  if (named) return named;
  const tests = arr(plan && plan.test_paths).filter((p) => typeof p === 'string' && p.trim());
  return tests.length ? `${tests[0].replace(/\/+$/, '')}/${AUDIT_TESTS_DIRNAME}/${GUIDE_ROUTE_NAME}` : null;
}

export const hasWalks = (solutionDir) => exists(path.join(solutionDir, WALKS_FILE));

function load(file) {
  if (!exists(file)) return { data: null, problem: 'is missing' };
  try { const data = readJson(file); return data && typeof data === 'object' && !Array.isArray(data) ? { data, problem: null } : { data: null, problem: 'is not a JSON object' }; } catch (e) { return { data: null, problem: `is not valid JSON (${e.message})` }; }
}

// ---------- the spec, as the walks need it ----------

function specIndex(spec) {
  const steps = new Map();
  const workflows = new Map();
  for (const w of arr(spec.workflows)) {
    workflows.set(w.id, w);
    for (const s of arr(w.steps)) if (s && s.id) steps.set(s.id, { step: s, workflow: w });
  }
  const by = (key) => new Map(arr(spec[key]).filter((x) => x && x.id).map((x) => [x.id, x]));
  return { steps, workflows, actors: by('actors'), rules: by('rules'), exceptions: by('exceptions'), refusing: new Set(refusingRules(spec).map((r) => (typeof r === 'string' ? r : r.id))) };
}
const isHuman = (ix, actorId) => (ix.actors.get(actorId) || {}).kind === 'human';

// ---------- where a statement of phase 1 comes from ----------
// From format 4 on, every numbered item of the model says whether it is the
// user's own words or the team's proposal:
//   "from": { "note": "notes/01-intake.md", "words": "<their words, as quoted there>" }
//   "from": { "proposed": "<why the team proposes it>" }
// An item read from the code of an imported product keeps "origin": "code".
export const ORIGIN_SECTIONS = ['outcomes', 'actors', 'entities', 'events', 'rules', 'records', 'exceptions', 'config'];
const MIN_PROPOSED = 20;
const MIN_WORDS = 3;
export const ORIGIN_HELP = 'Every numbered item of the model says where it comes from: "from": { "note": "notes/<file>", "words": "<the user\'s own words, as that note quotes them>" } for what the user said, or "from": { "proposed": "<why the team proposes it>" } for what they did not say. Nothing is marked as theirs that is not in their notes.';

export function originItems(spec) {
  const out = [];
  for (const key of ORIGIN_SECTIONS) for (const item of arr(spec[key])) if (item && item.id) out.push(item);
  for (const w of arr(spec.workflows)) for (const s of arr(w.steps)) if (s && s.id) out.push(s);
  return out;
}
export function originOf(item) {
  const from = obj(item && item.from);
  if (text(from.note)) return { kind: 'user', note: text(from.note), words: text(from.words) };
  if (text(from.proposed)) return { kind: 'proposed', why: text(from.proposed) };
  if (item && item.origin === 'code') return { kind: 'code' };
  if (item && item.origin === 'user') return { kind: 'user', note: text(item.source), words: text(item.confirmed_words) };
  return { kind: 'unmarked' };
}
// quotes: [{ rel, words }], the quotations in notes/ (each already checked as the user's own).
export function originProblems(spec, quotes) {
  const problems = [];
  const byNote = new Map();
  for (const q of quotes) byNote.set(q.rel, `${byNote.get(q.rel) || ''} ${plainWords(q.words)}`);
  for (const item of originItems(spec)) {
    const o = originOf(item);
    if (o.kind === 'code') continue;
    if (o.kind === 'unmarked') { problems.push(`${item.id} does not say where it comes from.`); continue; }
    if (o.kind === 'proposed') { if (o.why.length < MIN_PROPOSED) problems.push(`${item.id} is marked as proposed, and "${o.why}" does not say why the team proposes it.`); continue; }
    if (!byNote.has(o.note)) { problems.push(`${item.id} is marked as the user's words from ${o.note}, and that note holds no quotation of theirs (lines that start with ">").`); continue; }
    const words = plainWords(o.words);
    if (words.split(' ').filter(Boolean).length < MIN_WORDS) problems.push(`${item.id} is marked as the user's words, and "words" quotes fewer than ${MIN_WORDS} words of them.`);
    else if (!byNote.get(o.note).includes(words)) problems.push(`${item.id} is marked as the user's words, and "${o.words.slice(0, 100)}" is not in any quotation of ${o.note}. Quote them as the note has them, or mark the item as proposed.`);
  }
  return problems;
}
export function originCounts(spec) {
  const c = { user: 0, proposed: 0, code: 0, unmarked: 0, total: 0 };
  for (const item of originItems(spec)) { c[originOf(item).kind]++; c.total++; }
  return c;
}

// ---------- phase 1: the walks ----------
export const WALKS_HELP = `${WALKS_FILE} holds the walks: { "cast": [{ "id": "P-01", "actor": "A-01", "name": "<a first name>" }], "walks": [{ "id": "WK-01", "workflow": "W-01", "name": "<what happens in this example>", "goal": "<what the person sets out to do, in their words>", "steps": [{ "step": "S-01", "who": "P-01", "tells": "<one plain sentence: what happens at this step in this example, with its sample values>" }] }] }. A step where a rule refuses carries "refused_by": "<rule id>", and one where an exception arises carries "exception": "<exception id>". Every workflow has a walk in which nothing goes wrong, and every step, every branch, every refusing rule and every exception is in a walk.`;
const MIN_TELLS = 20;

export function readWalks(solutionDir) {
  const { data, problem } = load(path.join(solutionDir, WALKS_FILE));
  if (problem) return { cast: [], walks: [], problem: `${WALKS_FILE} ${problem}.` };
  return { cast: arr(data.cast).filter((c) => c && typeof c === 'object'), walks: arr(data.walks).filter((w) => w && typeof w === 'object'), problem: null };
}
const wentWrong = (ws) => text(ws.refused_by) || text(ws.exception);
export const walkKind = (walk, firstOfWorkflow) => (arr(walk.steps).some((s) => text(s.exception)) ? 'exception' : arr(walk.steps).some((s) => text(s.refused_by)) ? 'refusal' : firstOfWorkflow ? 'normal' : 'branch');

export function walksProblems(spec, read) {
  if (read.problem) return [read.problem];
  const ix = specIndex(spec);
  const problems = [];
  const cast = new Map();
  for (const c of read.cast) {
    if (!/^P-\d{2,}$/.test(text(c.id))) { problems.push(`A member of the cast has the id "${text(c.id)}". Ids read P-01, P-02 and so on.`); continue; }
    if (cast.has(c.id)) problems.push(`${c.id} is in the cast twice.`);
    cast.set(c.id, c);
    if (!isHuman(ix, c.actor)) problems.push(`${c.id} plays "${text(c.actor)}", which is not a human actor of the spec.`);
    if (!text(c.name)) problems.push(`${c.id} has no name. A walk is told with people who have names.`);
  }
  const seen = new Set();
  const inWalk = { steps: new Set(), edges: new Set(), exceptions: new Set(), rules: new Set(), clean: new Set() };
  for (const w of read.walks) {
    const id = text(w.id);
    if (!/^WK-\d{2,}$/.test(id)) { problems.push(`A walk has the id "${id}". Ids read WK-01, WK-02 and so on.`); continue; }
    if (seen.has(id)) problems.push(`${id} is there twice.`);
    seen.add(id);
    const wf = ix.workflows.get(w.workflow);
    if (!wf) { problems.push(`${id} walks "${text(w.workflow)}", which is not a workflow of the spec.`); continue; }
    if (text(w.name).length < 8) problems.push(`${id} has no name that says what happens in it.`);
    if (text(w.goal).length < 8) problems.push(`${id} has no goal: what the person sets out to do, in their own words.`);
    const steps = arr(w.steps).filter((s) => s && typeof s === 'object');
    if (!steps.length) { problems.push(`${id} has no steps.`); continue; }
    const first = arr(wf.steps)[0];
    if (first && steps[0].step !== first.id) problems.push(`${id} starts at ${text(steps[0].step)}, and ${wf.id} starts at ${first.id}.`);
    steps.forEach((ws, i) => {
      const found = ix.steps.get(ws.step);
      if (!found || found.workflow.id !== wf.id) { problems.push(`${id}, step ${i + 1}: "${text(ws.step)}" is not a step of ${wf.id}.`); return; }
      const s = found.step;
      inWalk.steps.add(s.id);
      if (isHuman(ix, s.actor)) {
        const who = cast.get(ws.who);
        if (!who) problems.push(`${id}, step ${i + 1} (${s.id}): a person does this step, and "who" names nobody of the cast.`);
        else if (who.actor !== s.actor) problems.push(`${id}, step ${i + 1} (${s.id}): ${who.id} plays ${who.actor}, and this step is done by ${s.actor}.`);
      }
      if (text(ws.tells).length < MIN_TELLS) problems.push(`${id}, step ${i + 1} (${s.id}): "tells" does not say what happens at this step in this example.`);
      if (text(ws.exception)) {
        const x = ix.exceptions.get(ws.exception);
        if (!x) problems.push(`${id}, step ${i + 1}: "${ws.exception}" is not an exception of the spec.`);
        else { if (!arr(x.arises_at).some((at) => at === s.id || at === wf.id)) problems.push(`${id}, step ${i + 1}: ${x.id} does not arise at ${s.id} (the spec says: ${arr(x.arises_at).join(', ') || 'nowhere'}).`); inWalk.exceptions.add(x.id); }
      }
      if (text(ws.refused_by)) {
        if (!ix.refusing.has(ws.refused_by)) problems.push(`${id}, step ${i + 1}: "${ws.refused_by}" is not a rule of the spec that can refuse.`);
        else inWalk.rules.add(ws.refused_by);
      }
      const prev = steps[i - 1];
      if (prev && ix.steps.has(prev.step)) {
        const before = ix.steps.get(prev.step).step;
        if (arr(before.next).includes(s.id)) inWalk.edges.add(`${before.id}>${s.id}`);
        else if (!wentWrong(prev) && before.id !== s.id) problems.push(`${id}, step ${i + 1}: ${s.id} does not follow ${before.id} in the spec (after it come: ${arr(before.next).join(', ') || 'nothing'}).`);
      }
      if (i === steps.length - 1 && arr(s.next).length && !wentWrong(ws)) problems.push(`${id} stops at ${s.id}, and the workflow goes on from there (${arr(s.next).join(', ')}). A walk ends where the workflow ends, or where something stops it.`);
    });
    if (!steps.some(wentWrong)) inWalk.clean.add(wf.id);
  }
  // Coverage: nothing of the process is left without an example.
  for (const [id, { step, workflow }] of ix.steps) {
    if (!inWalk.steps.has(id)) problems.push(`No walk passes ${id} (${text(step.name)}).`);
    for (const next of arr(step.next)) if (ix.steps.has(next) && ix.steps.get(next).workflow.id === workflow.id && !inWalk.edges.has(`${id}>${next}`)) problems.push(`No walk goes from ${id} to ${next}: every branch of a workflow has its example.`);
  }
  for (const id of ix.workflows.keys()) if (arr(ix.workflows.get(id).steps).length && !inWalk.clean.has(id)) problems.push(`${id} has no walk in which nothing goes wrong.`);
  for (const id of ix.exceptions.keys()) if (!inWalk.exceptions.has(id)) problems.push(`No walk shows exception ${id}.`);
  for (const id of ix.refusing) if (!inWalk.rules.has(id)) problems.push(`No walk shows rule ${id} refusing.`);
  for (const actor of new Set([...ix.steps.values()].map((x) => x.step.actor).filter((a) => isHuman(ix, a)))) if (![...cast.values()].some((c) => c.actor === actor)) problems.push(`Nobody of the cast plays ${actor}.`);
  return problems;
}

// ---------- phase 3: the tasks ----------
export const TASKS_HELP = `${TASKS_FILE} holds the tasks: { "tasks": [{ "id": "TK-01", "name": "<in the actor's words>", "actor": "A-01", "goal": "", "starts": "<what starts it>", "done": "<what done looks like>", "often": "<how often it is done, as the notes say>", "costs": "<what it costs when it goes wrong>", "priority": 1, "steps": [{ "id": "TK-01.1", "does": "<what the person does>", "covers": ["S-01"], "needs": "<what they need in front of them to decide, when they decide>" }], "paths": [{ "when": "<the id of a refusing rule or an exception>", "at": "TK-01.2", "steps": [{ "id": "TK-01.A1", "does": "<what the person meets, and does next>" }] }] }] }. "priority" ranks the tasks of one actor: 1 is the one done most often or costing most when it goes wrong. ${TASKS_DOC} is written from this file by the orchestrator.`;

export function readTasks(solutionDir) {
  const { data, problem } = load(path.join(solutionDir, TASKS_FILE));
  if (problem) return { tasks: [], problem: `${TASKS_FILE} ${problem}.` };
  return { tasks: arr(data.tasks).filter((t) => t && typeof t === 'object'), problem: null };
}
const taskSteps = (task) => [...arr(task.steps), ...arr(task.paths).flatMap((p) => arr(p && p.steps))].filter((s) => s && typeof s === 'object');

export function tasksProblems(spec, walks, read) {
  if (read.problem) return [read.problem];
  const ix = specIndex(spec);
  const problems = [];
  const ids = new Set();
  const stepIds = new Set();
  const covered = new Set();
  const priorities = new Map();
  for (const t of read.tasks) {
    const id = text(t.id);
    if (!/^TK-\d{2,}$/.test(id)) { problems.push(`A task has the id "${id}". Ids read TK-01, TK-02 and so on.`); continue; }
    if (ids.has(id)) problems.push(`${id} is there twice.`);
    ids.add(id);
    if (!isHuman(ix, t.actor)) problems.push(`${id}: "${text(t.actor)}" is not a human actor of the spec.`);
    for (const key of ['name', 'goal', 'starts', 'done', 'often', 'costs']) if (!text(t[key])) problems.push(`${id} does not say "${key}".`);
    if (!Number.isInteger(t.priority) || t.priority < 1) problems.push(`${id} has no "priority": a whole number, 1 for the most important task of its actor.`);
    else { const key = `${t.actor}#${t.priority}`; if (priorities.has(key)) problems.push(`${id} and ${priorities.get(key)} both have priority ${t.priority} for ${t.actor}. A ranking gives each task of an actor its own place.`); priorities.set(key, id); }
    if (!arr(t.steps).length) problems.push(`${id} has no steps.`);
    const own = new Set();
    for (const s of taskSteps(t)) {
      const sid = text(s.id);
      if (!sid.startsWith(`${id}.`) || sid.length <= id.length + 1) { problems.push(`${id}: a step has the id "${sid}". The steps of a task read ${id}.1, ${id}.2 and so on; a step of a path may read ${id}.A1.`); continue; }
      if (stepIds.has(sid)) problems.push(`${sid} is there twice.`);
      stepIds.add(sid); own.add(sid);
      if (text(s.does).length < 8) problems.push(`${sid} does not say what the person does.`);
    }
    for (const s of arr(t.steps)) for (const c of arr(s && s.covers)) {
      const found = ix.steps.get(c);
      if (!found) problems.push(`${text(s.id)} covers "${c}", which is not a step of the spec.`);
      else if (found.step.actor !== t.actor) problems.push(`${text(s.id)} covers ${c}, which ${found.step.actor} does, and ${id} is a task of ${text(t.actor)}.`);
      else covered.add(c);
    }
    for (const p of arr(t.paths)) {
      if (!p || typeof p !== 'object') continue;
      if (!ix.exceptions.has(p.when) && !ix.refusing.has(p.when)) problems.push(`${id}: a path is for "${text(p.when)}", which is neither an exception nor a refusing rule of the spec.`);
      if (!arr(t.steps).some((s) => s && s.id === p.at)) problems.push(`${id}: the path for ${text(p.when)} starts at "${text(p.at)}", which is not a step of this task.`);
      if (!arr(p.steps).length) problems.push(`${id}: the path for ${text(p.when)} has no steps. It says what the person meets and what they do next.`);
    }
  }
  for (const [id, { step }] of ix.steps) if (isHuman(ix, step.actor) && !covered.has(id)) problems.push(`No task step covers ${id} (${text(step.name)}), which ${step.actor} does.`);
  if (!problems.length) for (const r of resolveAll(spec, walks, read.tasks)) problems.push(...r.problems);
  return [...new Set(problems)];
}

// tasks.md is written from tasks.json: each task under its own heading, so
// that everything that reads the document keeps working, and nobody keeps
// two versions of the tasks in step by hand.
export function renderTasksDoc(spec, tasks) {
  const ix = specIndex(spec);
  const name = (id) => text((ix.actors.get(id) || {}).name) || id;
  const out = ['# Tasks', '', `Written by the workshop from \`${TASKS_FILE}\`. Do not edit: change that file.`, ''];
  const actors = [...new Set(tasks.map((t) => t.actor))];
  for (const actor of actors) {
    out.push(`Ranking for ${name(actor)} (${actor}), most important first: ${tasks.filter((t) => t.actor === actor).sort((a, b) => a.priority - b.priority).map((t) => `${t.id} ${text(t.name)}`).join('; ')}.`, '');
  }
  for (const t of [...tasks].sort((a, b) => actors.indexOf(a.actor) - actors.indexOf(b.actor) || a.priority - b.priority)) {
    out.push(`## ${t.id} ${text(t.name)}`, '', `- Actor: ${name(t.actor)} (${t.actor})`, `- Goal: ${text(t.goal)}`, `- Starts when: ${text(t.starts)}`, `- Done when: ${text(t.done)}`, `- How often: ${text(t.often)}`, `- What a mistake costs: ${text(t.costs)}`, `- Rank for this actor: ${t.priority}`, '', '### Steps', '');
    arr(t.steps).forEach((s, i) => out.push(`${i + 1}. ${text(s.does)}${arr(s.covers).length ? ` (${arr(s.covers).join(', ')})` : ''}${text(s.needs) ? ` Needs to decide: ${text(s.needs)}` : ''}`));
    for (const p of arr(t.paths)) {
      const at = arr(t.steps).findIndex((s) => s.id === p.at) + 1;
      out.push('', `### When ${p.when} happens at step ${at}`, '');
      arr(p.steps).forEach((s, i) => out.push(`${i + 1}. ${text(s.does)}`));
    }
    out.push('');
  }
  return `${out.join('\n').replace(/\n{3,}/g, '\n\n').trim()}\n`;
}

// ---------- joining the layers ----------
// One walk, with every layer that exists so far laid over its steps.
function resolveWalk(ix, walk, cast, tasks) {
  const problems = [];
  const rows = [];
  let lastTaskStep = null;
  arr(walk.steps).forEach((ws, i) => {
    const found = ix.steps.get(ws.step);
    if (!found) return;
    const s = found.step;
    const human = isHuman(ix, s.actor);
    const row = { n: i + 1, step: s, human, who: cast.get(ws.who) || null, tells: text(ws.tells), exception: text(ws.exception) || null, refused_by: text(ws.refused_by) || null, task_steps: [] };
    rows.push(row);
    if (!tasks) return;
    const when = row.refused_by || row.exception;
    const add = (t, x, inPath, by) => {
      if (x.id === lastTaskStep) return;
      lastTaskStep = x.id;
      row.task_steps.push({ id: x.id, task: t.id, task_name: text(t.name), priority: t.priority, does: text(x.does), needs: text(x.needs), path: inPath, ...(by ? { by } : {}) });
    };
    // What a person does when a refusal or an exception reaches them: their
    // task up to the step where they meet it, then the steps of its path.
    const along = (t, p, by) => {
      const upTo = arr(t.steps).findIndex((m) => m && m.id === p.at) + 1;
      for (const x of arr(t.steps).slice(0, upTo)) if (!human || by || arr(x.covers).includes(s.id)) add(t, x, null, by);
      for (const x of arr(p.steps)) add(t, x, p.when, by);
    };
    if (human) {
      const holding = tasks.filter((t) => arr(t.steps).some((x) => arr(x && x.covers).includes(s.id)));
      if (!holding.length) { problems.push(`${walk.id}, step ${i + 1}: no task step covers ${s.id}.`); return; }
      if (!when) for (const t of holding) for (const x of arr(t.steps)) { if (arr(x.covers).includes(s.id)) add(t, x, null, null); }
      else {
        const t = holding.find((task) => arr(task.paths).some((p) => p && p.when === when && arr(task.steps).some((m) => m && m.id === p.at)));
        if (!t) problems.push(`${walk.id}, step ${i + 1}: ${when} happens at ${s.id}, and no task that covers ${s.id} has a path for it ("paths": [{ "when": "${when}", "at": "<its task step>", "steps": [...] }]).`);
        else along(t, t.paths.find((p) => p && p.when === when), null);
      }
    }
    // Someone else deals with an exception: their part of the walk follows.
    const x = row.exception ? ix.exceptions.get(row.exception) : null;
    if (x && isHuman(ix, x.handled_by) && (!human || x.handled_by !== s.actor)) {
      const t = tasks.find((task) => task.actor === x.handled_by && arr(task.paths).some((p) => p && p.when === x.id));
      if (!t) problems.push(`${walk.id}, step ${i + 1}: ${x.id} is dealt with by ${x.handled_by}, and no task of theirs has a path for it ("paths": [{ "when": "${x.id}", "at": "<the task step where they learn of it>", "steps": [...] }]).`);
      else along(t, t.paths.find((p) => p && p.when === x.id), t.actor);
    }
  });
  return { rows, problems };
}
export function resolveAll(spec, walks, tasks) {
  const ix = specIndex(spec);
  const cast = new Map(walks.cast.map((c) => [c.id, c]));
  const firsts = new Set();
  return walks.walks.map((walk) => {
    const first = !firsts.has(walk.workflow) && !arr(walk.steps).some(wentWrong);
    if (first) firsts.add(walk.workflow);
    const r = resolveWalk(ix, walk, cast, tasks && tasks.length ? tasks : null);
    return { walk, kind: walkKind(walk, first), workflow: ix.workflows.get(walk.workflow) || { id: walk.workflow }, ...r, human_steps: r.rows.flatMap((row) => row.task_steps) };
  });
}

// ---------- phase 4: where each task step happens ----------
export const PLACES_HELP = `${PLACES_FILE} says where each task step happens: { "steps": [{ "task_step": "TK-01.1", "at": { "place": "PL-01", "state": "default" }, "uses": ["MK-01"], "then": { "place": "PL-02", "state": "default", "message": "MSG-01" } }] }. "at" is the place and state the person is in, "uses" the marks they act on there, in order, and "then" what shows once the step is done ("message" when the product tells them something). Every step of every task has its entry, the steps of its paths included.`;

function readMarksFile(solutionDir) {
  const { data } = load(path.join(solutionDir, MARKS));
  const places = new Map();
  for (const p of arr(data && data.places)) if (p && p.id) places.set(p.id, p);
  return places;
}
function readCatalog(solutionDir) {
  const { data } = load(path.join(solutionDir, CATALOG));
  return arr(data && data.messages).filter((m) => m && m.id);
}
export function readWording(solutionDir) {
  const { data } = load(path.join(solutionDir, MESSAGE_TEXTS));
  return obj(data && data.messages);
}
export function readPlaces(solutionDir) {
  const { data, problem } = load(path.join(solutionDir, PLACES_FILE));
  if (problem) return { steps: new Map(), problem: `${PLACES_FILE} ${problem}.` };
  return { steps: new Map(arr(data.steps).filter((s) => s && typeof s === 'object' && text(s.task_step)).map((s) => [s.task_step, s])), problem: null };
}
// Which page of the wireframes shows which place, for a product drawn as pages.
export function placePages(dir) {
  const pages = new Map();
  let files = [];
  try { files = fs.readdirSync(dir, { recursive: true }).map(String).filter((f) => /\.html?$/i.test(f)).sort(); } catch { return pages; }
  for (const f of files) {
    let html = '';
    try { html = fs.readFileSync(path.join(dir, f), 'utf8'); } catch { continue; }
    const rel = f.split(path.sep).join('/');
    const links = [...html.matchAll(/href\s*=\s*["']([^"'#?]+)/gi)].map((m) => path.posix.normalize(path.posix.join(path.posix.dirname(rel), m[1])));
    for (const m of html.matchAll(/data-place\s*=\s*["']([^"']+)["']/gi)) { if (!pages.has(m[1])) pages.set(m[1], []); pages.get(m[1]).push({ file: rel, links }); }
  }
  return pages;
}
export function placesProblems(solutionDir, spec, walks, tasks, read) {
  if (read.problem) return [read.problem];
  const problems = [];
  const places = readMarksFile(solutionDir);
  const catalog = readCatalog(solutionDir);
  const spot = (where, at, label) => {
    const a = obj(at);
    const p = places.get(a.place);
    if (!p) { problems.push(`${where}: "${label}" names the place "${text(a.place)}", which the marks do not hold.`); return null; }
    if (!arr(p.states).includes(a.state)) { problems.push(`${where}: "${label}" names the state "${text(a.state)}" of ${p.id}, which that place does not have (${arr(p.states).join(', ')}).`); return null; }
    return p;
  };
  const shows = (p, state, mark) => { const m = arr(p.marks).find((x) => x && x.id === mark); return m && (!arr(m.in).length || arr(m.in).includes(state)) ? m : null; };
  for (const t of tasks) {
    for (const s of taskSteps(t)) {
      const e = read.steps.get(s.id);
      if (!e) { problems.push(`${s.id} (${text(s.does).slice(0, 60)}) has no entry: nothing says where it happens.`); continue; }
      const at = spot(s.id, e.at, 'at');
      const then = spot(s.id, e.then, 'then');
      if (at) for (const mark of arr(e.uses)) if (!shows(at, e.at.state, mark)) problems.push(`${s.id}: it uses ${mark}, which does not show in ${at.id} in the state "${e.at.state}".`);
      if (at && !arr(e.uses).length && !text(e.only_reads)) problems.push(`${s.id}: "uses" names nothing the person acts on. A step in which they only read says so: "only_reads": "<what they read>".`);
      const msg = text(obj(e.then).message);
      if (then && msg && !arr(then.marks).some((m) => m && m.message === msg && (!arr(m.in).length || arr(m.in).includes(e.then.state)))) problems.push(`${s.id}: after it, ${then.id} in the state "${e.then.state}" should show ${msg}, and no mark of that place shows that message there.`);
    }
    // A path for a refusal or an exception ends with the person being told.
    for (const p of arr(t.paths)) {
      const due = catalog.filter((m) => arr(m.covers).includes(p.when)).map((m) => m.id);
      if (due.length && !arr(p.steps).some((s) => due.includes(text(obj((read.steps.get(s.id) || {}).then).message)))) problems.push(`${t.id}: on the path for ${p.when}, no step shows the message that speaks for it (${due.join(' or ')}) under "then".`);
    }
  }
  for (const id of read.steps.keys()) if (!tasks.some((t) => taskSteps(t).some((s) => s.id === id))) problems.push(`An entry is for "${id}", which is not a step of any task.`);
  // For pages: the walk can be clicked through, from each place to the next.
  const a = interfaceAnswers(solutionDir).phases.wireframes;
  if (!problems.length && a.applies && a.html) {
    const pages = placePages(path.join(solutionDir, path.dirname(a.open)));
    for (const id of new Set([...read.steps.values()].flatMap((e) => [obj(e.at).place, obj(e.then).place]))) if (!pages.has(id)) problems.push(`No page of the wireframes shows ${id} (data-place="${id}" on its main element), so the guidebook cannot take the user to it.`);
    if (!problems.length) for (const r of resolveAll(spec, walks, tasks)) {
      for (const ts of r.human_steps) {
        const e = read.steps.get(ts.id);
        const [from, to] = [obj(e.at).place, obj(e.then).place];
        if (from === to) continue;
        const targets = new Set(pages.get(to).map((p) => p.file));
        if (!pages.get(from).some((p) => p.links.some((l) => targets.has(l)))) problems.push(`${r.walk.id}, ${ts.id}: no link leads from a page of ${from} to a page of ${to}, so the walk cannot be clicked through.`);
      }
    }
  }
  return [...new Set(problems)];
}

// ---------- phases 6 and 8: the route ----------
export const ROUTE_HELP = 'A route says what to do at each step of each walk, in a form the orchestrator can follow: { "start": "<the page to open, or a path under the address the product answers at>", "prepare": "<for the product: a command that puts the sample data in place>", "walks": [{ "walk": "WK-01", "start": "<only when this walk opens another page first>", "open": [<actions before the first step, such as signing in as the person of the walk>], "steps": [{ "task_step": "TK-01.1", "do": [{ "click": "<selector>" }, { "fill": "<selector>", "value": "<the sample value of the walk>" }, { "choose": "<selector of a list>", "value": "<the option>" }, { "for": "<selector to wait for>" }] }] }] }. Where a small screen is reached another way, "on": { "phone": [<actions>] } on a step gives the actions there. For a product used by typing commands an action reads { "run": "<the command>", "stdin": "<what is typed into it>", "expect": "<words it must print>" }. The steps of a walk are its task steps, in order, as the walks and the tasks give them. Nothing says what must show: that comes from the wireframes.';
const ACTION_KEYS = ['click', 'fill', 'choose', 'for', 'wait', 'run'];

export function readRoute(file, label) {
  const { data, problem } = load(file);
  if (problem) return { start: null, prepare: null, walks: new Map(), problem: `${label} ${problem}.` };
  return { start: text(data.start) || null, prepare: text(data.prepare) || null, walks: new Map(arr(data.walks).filter((w) => w && typeof w === 'object' && text(w.walk)).map((w) => [w.walk, w])), problem: null };
}
// due: the resolved walks the route must hold. kind: browser | terminal | speech.
export function routeProblems(route, due, kind, label) {
  if (route.problem) return [route.problem];
  const problems = [];
  if (kind === 'browser' && !route.start) problems.push(`${label} names no "start": the page every walk opens first.`);
  const actionProblem = (a) => {
    if (!a || typeof a !== 'object') return 'is not an action';
    const keys = ACTION_KEYS.filter((k) => a[k] !== undefined);
    if (keys.length !== 1) return `names ${keys.length ? keys.join(' and ') : 'none of'} ${keys.length ? '' : ACTION_KEYS.join(', ')}`.trim();
    if (kind === 'browser' && keys[0] === 'run') return 'runs a command, and this product is read in a browser';
    if (kind !== 'browser' && keys[0] !== 'run') return `is "${keys[0]}", and this product is used by commands: an action reads { "run": "<command>" }`;
    if ((keys[0] === 'fill' || keys[0] === 'choose') && typeof a.value !== 'string') return `"${keys[0]}" has no "value"`;
    return null;
  };
  for (const r of due) {
    const w = route.walks.get(r.walk.id);
    if (!w) { problems.push(`${r.walk.id} (${text(r.walk.name)}) has no route.`); continue; }
    const want = r.human_steps.map((s) => s.id);
    const got = arr(w.steps).map((s) => text(s && s.task_step));
    if (JSON.stringify(want) !== JSON.stringify(got)) { problems.push(`${r.walk.id}: its route goes through ${got.join(', ') || 'no step'}, and the walk goes through ${want.join(', ')}. A route has one entry for each task step of the walk, in that order.`); continue; }
    if (w.start !== undefined && !text(w.start)) problems.push(`${r.walk.id}: "start" is empty. It names the page this walk opens first, when that is not the page every walk opens.`);
    for (const a of arr(w.open)) { const p = actionProblem(a); if (p) problems.push(`${r.walk.id}, "open": an action ${p}.`); }
    for (const s of arr(w.steps)) {
      const lists = [arr(s.do), ...Object.values(obj(s.on)).map(arr)];
      if (!arr(s.do).length && !text(s.only_reads)) problems.push(`${r.walk.id}, ${s.task_step}: "do" holds no action. A step in which the person only reads says so: "only_reads": "<what they read>".`);
      for (const list of lists) for (const a of list) { const p = actionProblem(a); if (p) problems.push(`${r.walk.id}, ${s.task_step}: an action ${p}.`); }
    }
  }
  for (const id of route.walks.keys()) if (!due.some((r) => r.walk.id === id) && !/^WK-\d{2,}$/.test(id)) problems.push(`A route is for "${id}", which is not a walk.`);
  return problems;
}

// What must show after each task step, from the wireframes: never from the route.
function expectations(solutionDir, due) {
  const places = hasPlaces(solutionDir) ? readPlaces(solutionDir).steps : new Map();
  const wording = readWording(solutionDir);
  const names = readMarksFile(solutionDir);
  const out = {};
  for (const r of due) for (const s of r.human_steps) {
    const then = obj((places.get(s.id) || {}).then);
    if (!text(then.place)) continue;
    out[s.id] = { place: then.place, state: text(then.state), place_name: text((names.get(then.place) || {}).name) || then.place, message: text(then.message) || null, wording: then.message ? Object.values(obj(wording[then.message])).map(String) : [] };
  }
  return out;
}
export const hasPlaces = (solutionDir) => exists(path.join(solutionDir, PLACES_FILE));

// Follows a route and returns { problems, record }. The record holds, for each
// walk, what was done and found at each step: the labels of the things acted
// on as the page has them, and a picture of each action.
//   level: 'prototype' | 'build'; cwd: where pages and commands are found;
//   start/base/wait: how the product is started and where it answers (build).
export function followRoute({ solutionDir, level, route, due, kind, sizes = [], cwd, start = null, base = null, wait = null, chrome = null, timeout = 120 }) {
  const expect = expectations(solutionDir, due);
  const shotsDir = path.join(solutionDir, SHOTS_DIR, level);
  fs.rmSync(shotsDir, { recursive: true, force: true });
  const walks = due.map((r) => ({ id: r.walk.id, ...route.walks.get(r.walk.id) }));
  const problems = [];
  let record = { level, kind, at: new Date().toISOString(), walks: [] };
  if (route.prepare && level === 'build') {
    const p = spawnSync(route.prepare, { cwd, shell: true, encoding: 'utf8', timeout: timeout * 1000, env: { ...process.env, CI: '1' } });
    if (p.error || p.status !== 0) return { problems: [`The sample data could not be put in place: "${route.prepare}" ${p.error ? `did not run (${p.error.message})` : `ended with exit code ${p.status}`}.${p.stderr ? ` ${String(p.stderr).trim().slice(-300)}` : ''}`], record: null };
  }
  if (kind === 'browser') {
    chrome = chrome || findBrowser();
    if (!chrome) return { problems: ['The walks are followed in a browser, and none was found on this machine (ATELIER_BROWSER names it).'], record: null };
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'atelier-walk-'));
    try {
      const [inFile, outFile] = [path.join(tmp, 'in.json'), path.join(tmp, 'out.json')];
      fs.writeFileSync(inFile, JSON.stringify({ chrome, cwd, start, base, wait, page: route.start, walks, expect, sizes, shots: shotsDir }));
      const r = spawnSync(process.execPath, [path.join(HERE, 'walk-browser.mjs'), inFile, outFile], { encoding: 'utf8', timeout: (timeout + walks.length * Math.max(1, sizes.length) * 45) * 1000 });
      let out = null;
      try { out = JSON.parse(fs.readFileSync(outFile, 'utf8')); } catch { /* told below */ }
      if (!out) return { problems: [`The walks could not be followed: the browser program ${r.error ? `stopped (${r.error.message})` : `ended with exit code ${r.status}`}.${r.stderr ? ` ${r.stderr.trim().slice(-400)}` : ''}`], record: null };
      if (!out.ok) return { problems: [`The walks could not be followed: ${out.error}`], record: null };
      record.walks = out.walks;
      record.sizes = sizes.map((s) => `${s.width}x${s.height}`);
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  } else {
    // What a command prints says which place it is, as the product's openers
    // already require, and each message it shows stands in a marked span.
    const read = kind === 'speech' ? parseSpeech : parseTerminal;
    const plain = (parsed) => parsed.runs.map((r) => r.text).join('').replace(/\n{3,}/g, '\n\n').trim();
    for (const w of walks) {
      const done = { id: w.id, ok: true, steps: [] };
      const stop = (task_step, words) => { done.ok = false; done.error = { task_step, text: words }; };
      for (const s of arr(w.steps)) {
        const stepOut = { task_step: s.task_step, actions: [], shows: null };
        const want = expect[s.task_step];
        let last = null;
        for (const a of arr(s.do)) {
          const r = spawnSync(a.run, { cwd, shell: true, encoding: 'utf8', input: typeof a.stdin === 'string' ? a.stdin : '', timeout: timeout * 1000, maxBuffer: 8 * 1024 * 1024, env: { ...process.env, CI: '1' } });
          if (r.error) { stop(s.task_step, `"${a.run}" did not run (${r.error.message}).`); break; }
          last = read(`${r.stdout || ''}`);
          const shown = plain(last);
          stepOut.actions.push({ kind: 'run', command: a.run, typed: typeof a.stdin === 'string' ? a.stdin : '', printed: shown.split('\n').slice(0, 16).join('\n').slice(0, 1400) });
          if (text(a.expect) && !plainWords(`${shown} ${r.stderr || ''}`).includes(plainWords(a.expect))) { stop(s.task_step, `"${a.run}" did not ${kind === 'speech' ? 'say' : 'print'} "${a.expect}".`); break; }
        }
        if (done.ok && want && last) {
          const at = last.place;
          const said = last.spans.filter((x) => x.message).map((x) => ({ id: x.message, text: String(x.text || '').replace(/\s+/g, ' ').trim() }));
          const m = want.message ? said.find((x) => x.id === want.message) : null;
          if (!at || at.place !== want.place || (want.state && at.state !== want.state)) stop(s.task_step, `After this step the person should be at ${want.place_name} (${want.place}${want.state ? `, state "${want.state}"` : ''}), as phase 4 has it, and what came out ${at ? `says it is ${at.place}, state "${at.state}"` : 'does not say which place it is'}.`);
          else if (want.message && !m) stop(s.task_step, `After this step message ${want.message} should show ("${want.wording[0] || ''}"), and it does not.`);
          else if (m && want.wording.length && !want.wording.some((w2) => printedHolds(m.text, w2))) stop(s.task_step, `Message ${want.message} reads "${m.text.slice(0, 140)}", and it is worded "${want.wording[0].slice(0, 140)}".`);
          else stepOut.shows = { place: want.place, place_name: want.place_name, state: want.state, message: want.message, message_text: m ? m.text : null };
        }
        done.steps.push(stepOut);
        if (!done.ok) break;
      }
      record.walks.push(done);
    }
  }
  for (const w of record.walks) if (!w.ok) problems.push(`${w.id}${w.error && w.error.task_step ? `, ${w.error.task_step}` : ''}${w.error && w.error.size ? ` (in a window of ${w.error.size})` : ''}: ${w.error ? w.error.text : 'it could not be followed.'}`);
  record.expect = expect;
  return { problems, record };
}
// A message with a place for a value ({name}) fits any value there.
const printedHolds = (printed, wording) => new RegExp(`^${String(wording).replace(/\s+/g, ' ').trim().replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\\?\{[^{}]*\\?\}/g, '.+')}$`).test(String(printed).replace(/\s+/g, ' ').trim());

// ---------- the whole guidebook, as it stands ----------
// Reads every layer that exists and joins them. Nothing here refuses: a layer
// that does not hold yet is simply not shown.
export function readGuidebook(rootDir, solutionDir, spec) {
  if (!hasWalks(solutionDir)) return null;
  const walks = readWalks(solutionDir);
  if (walks.problem) return null;
  const tasksRead = exists(path.join(solutionDir, TASKS_FILE)) ? readTasks(solutionDir) : { tasks: [] };
  const resolved = resolveAll(spec, walks, tasksRead.tasks);
  const places = hasPlaces(solutionDir) ? readPlaces(solutionDir).steps : new Map();
  const marks = readMarksFile(solutionDir);
  const plan = loadBuildPlan(solutionDir) || {};
  const productRel = productRouteRel(plan);
  const routes = {
    prototype: exists(path.join(solutionDir, PROTOTYPE_ROUTE)) ? readRoute(path.join(solutionDir, PROTOTYPE_ROUTE), PROTOTYPE_ROUTE) : null,
    build: productRel && exists(path.resolve(path.dirname(rootDir), productRel)) ? readRoute(path.resolve(path.dirname(rootDir), productRel), productRel) : null,
  };
  const records = Object.fromEntries(Object.entries(ROUTE_RECORDS).map(([level, rel]) => [level, load(path.join(solutionDir, rel)).data]));
  const catalog = readCatalog(solutionDir);
  const wording = readWording(solutionDir);
  const ix = specIndex(spec);
  const pagesOf = (() => { const a = interfaceAnswers(solutionDir).phases.wireframes; return a.applies && a.html ? placePages(path.join(solutionDir, path.dirname(a.open))) : new Map(); })();
  const out = [];
  for (const r of resolved) {
    const parts = { walks: sha256(JSON.stringify([r.walk, r.rows.map((row) => [row.step, row.refused_by && ix.rules.get(row.refused_by), row.exception && ix.exceptions.get(row.exception), arr(row.step.rules).map((id) => ix.rules.get(id))])])) };
    if (r.human_steps.length) parts.tasks = sha256(JSON.stringify(r.human_steps));
    const where = r.human_steps.map((s) => places.get(s.id)).filter(Boolean);
    if (where.length && where.length === r.human_steps.length) parts.places = sha256(JSON.stringify([where, where.map((e) => wording[obj(e.then).message] || null)]));
    const done = {};
    for (const level of ['prototype', 'build']) {
      const route = routes[level] && routes[level].walks.get(r.walk.id);
      const rec = records[level] && arr(records[level].walks).find((w) => w.id === r.walk.id && w.ok);
      const made = route && rec && records[level].routes && records[level].routes[r.walk.id] === sha256(JSON.stringify(route));
      if (made) { parts[level] = records[level].routes[r.walk.id]; done[level] = rec; }
    }
    const level = done.build ? 'build' : done.prototype ? 'prototype' : parts.places ? 'wireframes' : parts.tasks ? 'tasks' : 'spec';
    const messagesFor = (id) => catalog.filter((m) => arr(m.covers).includes(id));
    out.push({
      ...r, parts, level, digest: sha256(JSON.stringify(parts)).slice(0, 8), done,
      priority: r.human_steps.length ? Math.min(...r.human_steps.map((s) => (Number.isInteger(s.priority) ? s.priority : 99))) : 99,
      rows: r.rows.map((row) => ({
        ...row,
        origin: originOf(row.step),
        rules: arr(row.step.rules).map((id) => ix.rules.get(id)).filter(Boolean).map((rule) => ({ id: rule.id, statement: text(rule.statement), origin: originOf(rule) })),
        refusal: row.refused_by ? { id: row.refused_by, statement: text((ix.rules.get(row.refused_by) || {}).statement), origin: originOf(ix.rules.get(row.refused_by)), says: messagesFor(row.refused_by).map((m) => text(m.says)) } : null,
        went_wrong: row.exception ? { id: row.exception, name: text((ix.exceptions.get(row.exception) || {}).name), handling: text((ix.exceptions.get(row.exception) || {}).handling), origin: originOf(ix.exceptions.get(row.exception)), says: messagesFor(row.exception).map((m) => text(m.says)) } : null,
        task_steps: row.task_steps.map((ts) => {
          const e = places.get(ts.id);
          const at = e && marks.get(obj(e.at).place);
          const then = e && marks.get(obj(e.then).place);
          return { ...ts, where: e && at && then ? {
            place: at.id, place_name: text(at.name) || at.id, state: text(e.at.state), page: (pagesOf.get(at.id) || [])[0] ? pagesOf.get(at.id)[0].file : null,
            uses: arr(e.uses), only_reads: text(e.only_reads),
            then_name: text(then.name) || then.id, then_state: text(e.then.state), then_same: at.id === then.id && e.at.state === e.then.state,
            message: text(obj(e.then).message) || null, message_words: Object.values(obj(wording[obj(e.then).message]))[0] || null,
          } : null };
        }),
      })),
    });
  }
  return { walks: out, cast: walks.cast, origins: originCounts(spec), marked: Number(spec.workshop_spec) >= 4, has: { tasks: tasksRead.tasks.length > 0, places: places.size > 0, prototype: Boolean(records.prototype), build: Boolean(records.build) }, records };
}

// The order the user reads the walks in: what matters most first.
const KIND_ORDER = { normal: 0, branch: 1, refusal: 2, exception: 3 };
export function ordered(book) {
  return [...book.walks].sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.priority - b.priority || a.walk.id.localeCompare(b.walk.id));
}
// What to check with ten minutes: the walk through the most important task of
// each actor, or, before the tasks exist, the plain walk of each workflow.
export function shortRoute(book) {
  const out = [];
  const plain = ordered(book).filter((w) => w.kind === 'normal');
  if (!book.has.tasks) return plain.map((w) => w.walk.id);
  const actors = new Set(book.walks.flatMap((w) => w.rows.filter((r) => r.human).map((r) => r.step.actor)));
  for (const actor of actors) {
    const best = [...plain, ...ordered(book)].filter((w) => w.rows.some((r) => r.step.actor === actor && r.task_steps.length)).sort((a, b) => Math.min(...a.rows.filter((r) => r.step.actor === actor).flatMap((r) => r.task_steps.map((t) => t.priority))) - Math.min(...b.rows.filter((r) => r.step.actor === actor).flatMap((r) => r.task_steps.map((t) => t.priority))))[0];
    if (best && !out.includes(best.walk.id)) out.push(best.walk.id);
  }
  return out;
}

// ---------- the user's marks ----------
// The guidebook page keeps the user's marks in their browser until they paste
// them into the chat. The pasted message is theirs, word for word, and the
// orchestrator reads the marks out of it:
//   - WK-01 [1a2b3c4d] works
//   - WK-02 [5e6f7a8b] wrong, step 3: the button should say Send
export const RESULTS_OPENING = 'My guidebook results for';
const RESULT_LINE = /^\s*[-*•]?\s*(WK-\d{2,})\s*\[([0-9a-f]{8})\]\s*(works|wrong)\b(?:\s*,\s*step\s*(\d+))?\s*(?::\s*(.*))?$/i;
export function parseResults(message) {
  const out = [];
  for (const line of String(message || '').split(/\r?\n/)) {
    const m = RESULT_LINE.exec(line);
    if (m) out.push({ walk: m[1].toUpperCase(), digest: m[2].toLowerCase(), mark: m[3].toLowerCase(), step: m[4] ? Number(m[4]) : null, comment: text(m[5]) });
  }
  return out;
}
const LEVEL_PHASE = { spec: 1, tasks: 3, wireframes: 4, prototype: 6, build: 8 };
export const levelPhase = (level) => LEVEL_PHASE[level];
// How each walk stands against the marks on record: { id, mark, current, stale, what }.
export function standing(book, marks) {
  return book.walks.map((w) => {
    const m = obj(marks)[w.walk.id];
    if (!m) return { id: w.walk.id, mark: null };
    if (m.digest === w.digest) return { id: w.walk.id, mark: m.mark, current: true, m };
    const was = obj(m.parts);
    const changed = Object.keys(was).filter((k) => w.parts[k] !== was[k]);
    const added = Object.keys(w.parts).filter((k) => !(k in was));
    return { id: w.walk.id, mark: m.mark, current: false, deeper: !changed.length && added.length > 0, changed, added, m };
  });
}
export const wrongMarks = (book, marks) => standing(book, marks).filter((s) => s.mark === 'wrong');
export const checkedCount = (book, marks) => ({ checked: standing(book, marks).filter((s) => s.mark === 'works' && s.current).length, of: book.walks.length });

// ---------- the page ----------
const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const LAYER_WORDS = { walks: 'the story', tasks: 'the task steps', places: 'where each step happens', prototype: 'the steps in the prototype', build: 'the steps in the product' };
const QUESTIONS = {
  spec: ['Is this how it goes, or should go?', 'Is a step missing?', 'Is anything marked as proposed wrong?'],
  tasks: ['Is this the order you would do it in?', 'Is anything you need in order to decide missing?'],
  wireframes: ['Is everything you need there, under the name you would use?', 'Is anything in your way?'],
  prototype: ['Try it with only the goal first. Could you?', 'After each step, did you see what the guide says?'],
  build: ['Try it with only the goal first. Could you?', 'After each step, did you see what the guide says?'],
};
const MAX_SHOT_BYTES = 5 * 1024 * 1024;

function originBadge(o) {
  if (o.kind === 'user') return `<span class="gb-o gb-yours" title="${esc(`${o.note}: “${o.words}”`)}">your words</span>`;
  if (o.kind === 'proposed') return `<span class="gb-o gb-prop" title="${esc(o.why)}">proposed by the team</span>`;
  if (o.kind === 'code') return '<span class="gb-o">read from the code</span>';
  return '';
}

function instructionsHtml(solutionDir, rec, ts, budget) {
  const step = arr(rec.steps).find((s) => s.task_step === ts.id);
  if (!step) return '';
  const lines = [];
  for (const a of arr(step.actions)) {
    let line = '';
    const what = a.label ? `<strong>${esc(a.label)}</strong>` : 'the outlined control';
    if (a.kind === 'click') line = `Click ${what}.`;
    else if (a.kind === 'fill') line = `Type <code>${esc(a.value)}</code> in ${what}.`;
    else if (a.kind === 'choose') line = `Choose <strong>${esc(a.value)}</strong> in ${what}.`;
    else if (a.kind === 'run') line = `Run <code>${esc(a.command)}</code>${a.typed ? ` and type <code>${esc(a.typed.trim())}</code>` : ''}.${a.printed ? `<pre>${esc(a.printed)}</pre>` : ''}`;
    if (!line) continue;
    let shot = '';
    if (a.shot) {
      const file = path.join(solutionDir, SHOTS_DIR, rec.level || '', a.shot);
      try { const size = fs.statSync(file).size; if (budget.left >= size) { budget.left -= size; shot = `<details class="gb-shot"><summary>Picture</summary><img alt="" loading="lazy" src="data:image/jpeg;base64,${fs.readFileSync(file).toString('base64')}"></details>`; } else budget.cut = true; } catch { /* no picture */ }
    }
    lines.push(`<li>${line}${shot}</li>`);
  }
  if (!lines.length && ts.where && ts.where.only_reads) lines.push(`<li>Read: ${esc(ts.where.only_reads)}</li>`);
  const sh = step.shows;
  const see = sh ? `<p class="gb-see">You should see: <strong>${esc(sh.place_name || sh.place)}</strong>${sh.state && sh.state !== 'default' ? ` (${esc(sh.state)})` : ''}${sh.message_text ? `, with the message “${esc(sh.message_text)}”` : ''}.</p>` : '';
  return `<ol class="gb-do">${lines.join('')}</ol>${see}`;
}

function walkHtml(solutionDir, w, st, ctx, budget) {
  const label = ctx.labelOf(w);
  const recorded = st.mark ? (st.current ? `You marked this <strong>${st.mark === 'works' ? 'works' : 'something’s wrong'}</strong> on ${esc(String(st.m.at).slice(0, 10))}${st.m.comment ? `: “${esc(st.m.comment)}”` : ''}.`
    : st.deeper ? `You marked this ${st.mark === 'works' ? 'works' : 'wrong'} before ${esc(st.added.map((k) => LAYER_WORDS[k]).join(' and '))} existed. There is more to check now.`
      : `Changed since you checked: ${esc([...st.changed, ...st.added].map((k) => LAYER_WORDS[k]).join(', '))}. Your mark (${st.mark === 'works' ? 'works' : 'wrong'}) was for the earlier state.`) : '';
  const rec = w.done.build || w.done.prototype || null;
  const recLevel = w.done.build ? 'build' : 'prototype';
  const steps = w.rows.map((row) => {
    const who = row.who ? esc(row.who.name) : row.human ? '' : 'The product';
    const wrong = row.refusal ? `<div class="gb-wrong"><strong>Refused here</strong> by the rule: ${esc(row.refusal.statement)} ${originBadge(row.refusal.origin)}${row.refusal.says.length ? `<br>The product must tell them: ${esc(row.refusal.says.join(' '))}` : ''}</div>`
      : row.went_wrong ? `<div class="gb-wrong"><strong>What goes wrong here:</strong> ${esc(row.went_wrong.name)}. ${esc(row.went_wrong.handling)} ${originBadge(row.went_wrong.origin)}${row.went_wrong.says.length ? `<br>The product must tell them: ${esc(row.went_wrong.says.join(' '))}` : ''}</div>` : '';
    const rules = row.rules.length ? `<details class="gb-rules"><summary>${row.rules.length} rule${row.rules.length > 1 ? 's' : ''} at this step</summary><ul>${row.rules.map((r) => `<li>${esc(r.statement)} ${originBadge(r.origin)}</li>`).join('')}</ul></details>` : '';
    const detail = row.task_steps.length ? `<details class="gb-how"${ctx.open ? ' open' : ''}><summary>${rec ? 'Show me the steps' : w.level === 'wireframes' ? 'Where this happens' : 'The steps of this task'}</summary>${row.task_steps.map((ts) => {
      const where = ts.where ? `<p class="gb-where">On <strong>${esc(ts.where.place_name)}</strong>${ts.where.state && ts.where.state !== 'default' ? ` (${esc(ts.where.state)})` : ''}${ts.where.page && ctx.screens ? ` <button type="button" class="gb-goto" data-goto="${esc(ts.where.page)}">Show this screen</button>` : ''}${!rec ? `. Afterwards: ${ts.where.then_same ? 'the same place' : `<strong>${esc(ts.where.then_name)}</strong>${ts.where.then_state && ts.where.then_state !== 'default' ? ` (${esc(ts.where.then_state)})` : ''}`}${ts.where.message_words ? `, with the message “${esc(ts.where.message_words)}”` : ''}.` : ''}</p>` : '';
      return `<div class="gb-ts"><p><span class="id">${esc(ts.id)}</span> ${esc(ts.does)}${ts.path ? ' <span class="gb-o">when it goes wrong</span>' : ''}</p>${ts.needs ? `<p class="muted">Needs in order to decide: ${esc(ts.needs)}</p>` : ''}${where}${rec ? instructionsHtml(solutionDir, { ...rec, level: recLevel }, ts, budget) : ''}</div>`;
    }).join('')}</details>` : '';
    return `<li class="gb-step" data-n="${row.n}"><p><strong>${who}</strong>${who ? ': ' : ''}${esc(row.tells)} ${originBadge(row.origin)}</p>${wrong}${rules}${detail}<button type="button" class="gb-flag" data-step="${row.n}">Something’s wrong at this step</button></li>`;
  }).join('');
  const qs = QUESTIONS[w.level].map((q) => `<li>${esc(q)}</li>`).join('');
  return `<article class="gb-walk" id="${esc(w.walk.id)}" data-walk="${esc(w.walk.id)}" data-digest="${esc(w.digest)}" data-short="${ctx.short.includes(w.walk.id) ? '1' : ''}">
<h3><span class="id">${esc(w.walk.id)}</span> ${esc(text(w.walk.name))} <span class="pill ${label.cls}">${esc(label.text)}</span>${ctx.short.includes(w.walk.id) ? ' <span class="pill checking">ten-minute route</span>' : ''}</h3>
<p class="lead">Goal: ${esc(text(w.walk.goal))}</p>
<p class="muted">${esc(text(w.workflow.name) || w.workflow.id)} · ${w.kind === 'normal' ? 'the plain case' : w.kind === 'branch' ? 'another way it can go' : w.kind === 'refusal' ? 'a rule refuses' : 'something goes wrong'}${w.level === 'build' ? ' · on the product' : w.level === 'prototype' ? ' · in the prototype' : ''}</p>
${recorded ? `<p class="gb-rec">${recorded}</p>` : ''}
<ol class="gb-steps">${steps}</ol>
<ul class="gb-qs">${qs}</ul>
<div class="gb-mark"><button type="button" class="btn gb-works">Works</button><button type="button" class="btn gb-bad">Something’s wrong</button><span class="gb-mine muted"></span><textarea class="gb-note" placeholder="What is wrong, in your words" hidden></textarea></div>
</article>`;
}

export const GUIDE_STYLE = `
.gb-walk{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:16px 20px;margin:0 0 14px}
.gb-walk h3{margin-top:0}.gb-steps{padding-left:1.3em}.gb-step{margin:0 0 12px}.gb-step p{margin:.2em 0}
.gb-o{display:inline-block;font-size:12.5px;border:1px solid var(--line);border-radius:999px;padding:0 8px;color:var(--muted);white-space:nowrap}
.gb-yours{border-color:var(--ok);color:var(--ok)}.gb-prop{border-color:var(--warn);color:var(--warn)}
.gb-wrong{border-left:4px solid var(--warn);background:var(--soft);padding:6px 12px;border-radius:0 8px 8px 0;margin:6px 0}
.gb-how,.gb-rules{margin:6px 0}.gb-ts{border-left:2px solid var(--line);padding:2px 0 2px 12px;margin:8px 0}
.gb-do{margin:.3em 0;padding-left:1.3em}.gb-do li{margin:.25em 0}.gb-see{border-left:4px solid var(--ok);padding:4px 10px;background:var(--soft);border-radius:0 8px 8px 0}
.gb-shot img{max-width:100%;border:1px solid var(--line);border-radius:8px;margin-top:6px;display:block}
.gb-qs{color:var(--muted);font-size:15px}.gb-rec{border-left:4px solid var(--accent);padding:4px 10px;background:var(--soft);border-radius:0 8px 8px 0}
.gb-mark{display:flex;gap:8px;align-items:center;flex-wrap:wrap;border-top:1px solid var(--line);padding-top:10px;margin-top:10px}
.gb-mark .on{background:var(--ok);color:#fff;border-color:var(--ok)}.gb-mark .gb-bad.on{background:var(--warn);border-color:var(--warn)}
.gb-note{flex-basis:100%;min-height:64px;font:inherit;padding:8px;border-radius:8px;border:1px solid var(--line);background:var(--bg);color:var(--ink)}
.gb-flag,.gb-goto{font:inherit;font-size:13px;border:1px solid var(--line);background:var(--bg);color:var(--muted);border-radius:999px;padding:2px 10px;cursor:pointer}
.gb-flag.on{background:var(--warn);color:#fff;border-color:var(--warn)}
.gb-bar{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:0 0 14px}.gb-bar .grow{flex:1}
.gb-out{width:100%;min-height:120px;font:14px/1.5 ui-monospace,Menlo,monospace;padding:10px;border-radius:8px;border:1px solid var(--line);background:var(--bg);color:var(--ink)}
.gb-sum{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:14px 20px;margin:0 0 14px}
`;

// Runs in the page. Marks stay in this browser until they are pasted into the chat.
export const GUIDE_SCRIPT = `
(function(){
var root=document.getElementById('guidebook');if(!root)return;
var KEY='atelier-guidebook:'+root.getAttribute('data-slug');
var store={};try{store=JSON.parse(localStorage.getItem(KEY)||'{}')||{};}catch(e){}
function keep(){try{localStorage.setItem(KEY,JSON.stringify(store));}catch(e){}draw();}
var walks=[].slice.call(root.querySelectorAll('.gb-walk'));
function draw(){var n=0;walks.forEach(function(w){var id=w.getAttribute('data-walk'),m=store[id];if(m&&m.digest!==w.getAttribute('data-digest')){delete store[id];m=null;}
  var works=w.querySelector('.gb-works'),bad=w.querySelector('.gb-bad'),note=w.querySelector('.gb-note'),mine=w.querySelector('.gb-mine');
  works.className='btn gb-works'+(m&&m.mark==='works'?' on':'');bad.className='btn gb-bad'+(m&&m.mark==='wrong'?' on':'');
  note.hidden=!(m&&m.mark==='wrong');if(m&&document.activeElement!==note)note.value=m.comment||'';
  mine.textContent=m?'Not sent yet: paste your results into the chat.':'';
  [].slice.call(w.querySelectorAll('.gb-flag')).forEach(function(b){b.className='gb-flag'+(m&&m.mark==='wrong'&&String(m.step)===b.getAttribute('data-step')?' on':'');});
  if(m)n++;});
  var c=document.getElementById('gb-count');if(c)c.textContent=n?n+' result'+(n>1?'s':'')+' to send':'Nothing marked yet';
  var out=document.getElementById('gb-out');if(out)out.value=text();}
function text(){var lines=[root.getAttribute('data-opening')];walks.forEach(function(w){var id=w.getAttribute('data-walk'),m=store[id];if(!m)return;
  lines.push('- '+id+' ['+m.digest+'] '+m.mark+(m.mark==='wrong'&&m.step?', step '+m.step:'')+(m.mark==='wrong'&&(m.comment||'').trim()?': '+m.comment.trim().replace(/\\n+/g,' '):''));});return lines.join('\\n');}
walks.forEach(function(w){var id=w.getAttribute('data-walk'),d=w.getAttribute('data-digest');
  w.querySelector('.gb-works').onclick=function(){store[id]=store[id]&&store[id].mark==='works'?undefined:{mark:'works',digest:d};if(!store[id])delete store[id];keep();};
  w.querySelector('.gb-bad').onclick=function(){if(store[id]&&store[id].mark==='wrong'){delete store[id];}else{store[id]={mark:'wrong',digest:d,comment:''};}keep();if(store[id])w.querySelector('.gb-note').focus();};
  w.querySelector('.gb-note').oninput=function(e){if(store[id]){store[id].comment=e.target.value;try{localStorage.setItem(KEY,JSON.stringify(store));}catch(x){}var out=document.getElementById('gb-out');if(out)out.value=text();}};
  [].slice.call(w.querySelectorAll('.gb-flag')).forEach(function(b){b.onclick=function(){var s=b.getAttribute('data-step');if(store[id]&&store[id].mark==='wrong'&&String(store[id].step)===s){delete store[id].step;}else{store[id]={mark:'wrong',digest:d,step:Number(s),comment:(store[id]&&store[id].comment)||''};}keep();w.querySelector('.gb-note').focus();};});});
var only=document.getElementById('gb-short');if(only)only.onclick=function(){var on=only.getAttribute('aria-pressed')!=='true';only.setAttribute('aria-pressed',on?'true':'false');walks.forEach(function(w){w.hidden=on&&!w.getAttribute('data-short');});};
var copy=document.getElementById('gb-copy');if(copy)copy.onclick=function(){var out=document.getElementById('gb-out');out.hidden=false;out.value=text();out.focus();out.select();var done=function(){document.getElementById('gb-copied').textContent='Copied. Paste it into the chat.';};
  try{if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(out.value).then(done,function(){document.execCommand('copy')&&done();});else if(document.execCommand('copy'))done();}catch(e){}};
[].slice.call(root.querySelectorAll('.gb-goto')).forEach(function(b){b.onclick=function(){if(window.atelierShowScreen)window.atelierShowScreen(b.getAttribute('data-goto'));};});
draw();
})();
`;

// The guidebook as a part of a page. stageId: the phase a review page is for,
// or null for the whole guidebook. labelOf(walk) -> { text, cls }.
export function guidebookHtml({ solutionDir, slug, name, book, marks, stageId = null, labelOf, screens = false, note = '' }) {
  const stand = new Map(standing(book, marks).map((s) => [s.id, s]));
  const short = shortRoute(book);
  const budget = { left: MAX_SHOT_BYTES, cut: false };
  const ctx = { labelOf, short, screens, open: false };
  const groups = new Map();
  for (const w of ordered(book)) { if (!groups.has(w.workflow.id)) groups.set(w.workflow.id, { workflow: w.workflow, walks: [] }); groups.get(w.workflow.id).walks.push(w); }
  const count = checkedCount(book, marks);
  const wrong = wrongMarks(book, marks);
  const o = book.origins;
  const origins = book.marked ? `<p>Of the ${o.total} statements of phase 1, <strong>${o.user}</strong> are your own words and <strong>${o.proposed}</strong> are the team's proposals${o.code ? `, and ${o.code} were read from the code` : ''}. Each is marked where it shows. Hold the pointer over a mark to see the words or the reason.</p>` : '<p class="muted">This product\'s phase 1 was written before each statement said whether it is your words or a proposal, so the marks are not shown.</p>';
  const stageNote = stageId && !['spec', 'tasks', 'wireframes', 'prototype', 'build'].includes(stageId) ? `<p class="honest">This phase adds no step to the walks. ${esc(note)}</p>` : note ? `<p class="honest">${esc(note)}</p>` : '';
  const body = [...groups.values()].map((g) => `<h2>${esc(text(g.workflow.name) || g.workflow.id)}</h2>${g.walks.map((w) => walkHtml(solutionDir, w, stand.get(w.walk.id), ctx, budget)).join('\n')}`).join('\n');
  return `<div id="guidebook" data-slug="${esc(slug)}" data-opening="${esc(`${RESULTS_OPENING} ${name}:`)}">
<div class="gb-sum"><p class="lead">${book.walks.length} walk${book.walks.length === 1 ? '' : 's'} through ${groups.size} workflow${groups.size === 1 ? '' : 's'}. On record: ${count.checked} marked “works” as they stand now${wrong.length ? `, <span class="warn">${wrong.length} marked “something’s wrong” (${wrong.map((s) => esc(s.id)).join(', ')})</span>` : ''}.</p>
${origins}
<p class="muted">Each walk is one example, told with people who have names. It opens with the goal: try it before you open the steps. Mark each walk, then press “Copy my results” and paste them into the chat. Until then nothing reaches the workshop, and another browser or device does not have your marks.</p>${stageNote}${budget.cut ? '<p class="muted">Some pictures were left out to keep this page small: those of the walks further down.</p>' : ''}</div>
<div class="gb-bar"><button type="button" class="btn" id="gb-short" aria-pressed="false">Only the ten-minute route (${short.length})</button><span class="grow muted" id="gb-count"></span><span class="muted" id="gb-copied"></span><button type="button" class="btn primary" id="gb-copy">Copy my results</button></div>
<textarea class="gb-out" id="gb-out" readonly hidden></textarea>
${body}
</div>`;
}

export function guidebookPage({ name, html, pageStyle }) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(name)}: guidebook</title><style>${pageStyle}${GUIDE_STYLE}.primary{background:var(--accent);color:var(--accent-ink);border-color:var(--accent);font-weight:600}</style></head>
<body><header class="top"><div class="eyebrow">Guidebook</div><h1>${esc(name)}</h1><p class="muted">Every workflow of the product as examples you can follow, as far as the work has come. Made by the workshop from the files as they stand, on ${esc(new Date().toISOString().slice(0, 16).replace('T', ' '))} UTC.</p></header>
<main>${html}</main><script>${GUIDE_SCRIPT}</script></body></html>
`;
}
