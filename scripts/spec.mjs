// Spec gap checker and renderer for the eight-part process model.
// A spec is plain JSON so that agents and scripts read the same source of truth.

import { readDevice, deviceNames, DEVICES_HELP } from './screens.mjs';

const PREFIX = {
  outcomes: 'O', actors: 'A', entities: 'E', events: 'EV', workflows: 'W',
  rules: 'R', records: 'RC', exceptions: 'EX', config: 'C', assumptions: 'AS', open_questions: 'Q', extensions: 'X',
};
const PLACEHOLDER = /^\s*(todo|tbd|to be defined|n\/a\?|\?+|…|\.{3,}|xxx+)\s*$/i;
const VAGUE = /\b(etc\.?|and so on|as needed|if needed|if necessary|as appropriate|appropriate(ly)?|usually|normally|sometimes|generally|quickly|soon|in time|timely|various|several|some cases|in general|si n[ée]cessaire|g[ée]n[ée]ralement|parfois|rapidement|normalement|le cas [ée]ch[ée]ant)(?![\w-])/i;
const ACTOR_KINDS = ['human', 'system', 'scheduled', 'external'];
// The kind of a rule is a word of the product's own. What the workshop needs
// to know about a rule is asked directly: who enforces it, and whether it can
// refuse an action ("refuses"). These four kinds are how a spec written
// before that question existed said that a rule can refuse.
const REFUSING_KINDS = new Set(['validation', 'permission', 'constraint', 'policy']);
// Rules the system enforces that can refuse an action. Each needs a message
// the person reads when it does.
export function refusingRules(spec) {
  return arr(spec && spec.rules).filter((r) => r && (r.enforced_by === 'system' || r.enforced_by === 'both') && (typeof r.refuses === 'boolean' ? r.refuses : REFUSING_KINDS.has(r.kind))).map((r) => r.id);
}
// Three questions every product is asked beyond its steps. Each is answered
// in the spec by the items that hold the answer, or by "nothing" with the
// reason. The parts each question breaks into are in the process-spec skill.
export const WIDER_QUESTIONS = {
  stops: { question: 'What could stop each step from going as described, and what happens then?', holds: ['EX'], held: 'exceptions' },
  always: { question: 'What must stay true the whole time the product is used, whatever step is under way?', holds: ['R'], held: 'rules' },
  situation: { question: 'What in the situation of the people who use it limits how they can use it?', holds: ['A', 'R'], held: 'actors (in their work context) or rules' },
};
const ENFORCERS = ['system', 'human', 'both'];
const VARIABILITY = ['core', 'config', 'extension'];

const arr = (v) => (Array.isArray(v) ? v : []);
const text = (v) => (typeof v === 'string' ? v.trim() : '');
// A step may cause one transition or one of several (a string or a list).
const stepTransitions = (s) => (Array.isArray(s.transition) ? s.transition : s.transition ? [s.transition] : []);

export function specIds(spec) {
  // Every ID the spec defines, by kind.
  const ids = { O: [], A: [], E: [], EV: [], W: [], S: [], T: [], R: [], RC: [], EX: [], C: [], AS: [], Q: [], X: [] };
  for (const [section, prefix] of Object.entries(PREFIX)) for (const item of arr(spec[section])) if (item && item.id) ids[prefix].push(item.id);
  for (const w of arr(spec.workflows)) for (const s of arr(w.steps)) if (s && s.id) ids.S.push(s.id);
  for (const e of arr(spec.entities)) for (const t of arr(e.transitions)) if (t && t.id) ids.T.push(t.id);
  return ids;
}

// ---------- what a change reaches ----------
// The items of a spec hang together: a step acts on an entity and is done by
// an actor, a rule applies to steps, a record is evidence of an entity, a
// transition belongs to its entity. When an item changes, what depends on it
// is reached by the change too, whether or not its own text changed:
//   - the items it holds (an entity's transitions, a workflow's steps),
//   - every item that names it,
//   - and for an entity, whose fields and states everything about it reads
//     and writes, also the rules, records and exceptions that name one of
//     its steps or transitions.
// Returns a Map: reached id -> the changed id it is reached through. The
// changed ids themselves are not in it.
export function reachOf(spec, changed) {
  const items = new Map(); // id -> { names: Set of ids its own text names, holds: [ids] }
  const namesIn = (node) => new Set(JSON.stringify(node ?? null).match(/\b(?:MSG|EX|EV|RC|RK|AS|TK|SL|[EAWSRTOCQX])-\d{2,}\b/g) || []);
  const add = (item, held = []) => { if (item && typeof item.id === 'string') items.set(item.id, { names: namesIn(item), holds: held.filter((x) => x && typeof x.id === 'string').map((x) => x.id) }); };
  for (const section of Object.keys(PREFIX)) for (const item of arr(spec && spec[section])) {
    if (!item || typeof item !== 'object') continue;
    if (section === 'workflows') { add({ ...item, steps: undefined }, arr(item.steps)); arr(item.steps).forEach((x) => add(x)); }
    else if (section === 'entities') { add({ ...item, transitions: undefined }, arr(item.transitions)); arr(item.transitions).forEach((x) => add(x)); }
    else add(item);
  }
  const naming = (id) => [...items].filter(([other, x]) => other !== id && x.names.has(id)).map(([other]) => other);
  const reach = new Map();
  const set = new Set(changed);
  const take = (id, through) => { if (!set.has(id) && !reach.has(id)) reach.set(id, through); };
  for (const id of changed) {
    const first = [...((items.get(id) || {}).holds || []), ...naming(id)];
    for (const x of first) take(x, id);
    if (/^E-\d/.test(id)) for (const x of first) if (/^[ST]-\d/.test(x)) for (const y of naming(x)) if (/^(?:R|RC|EX)-\d/.test(y)) take(y, id);
  }
  return reach;
}

// ---------- extensions ----------
// An extension is a named, optional part of the product, named after what
// it does. One edition may include it, several, or none yet. Every item that belongs to one says so ("extension": "X-01"). The
// steps of a workflow and the transitions of an entity that belong to an
// extension belong to it too. The standard product must work without any extension,
// so nothing of the standard product may depend on an item of an extension.
const OWNED_SECTIONS = ['actors', 'entities', 'events', 'workflows', 'rules', 'records', 'exceptions', 'config'];

// id -> the extension it belongs to, for every item that belongs to one.
export function extensionOwners(spec) {
  const owner = new Map();
  for (const section of OWNED_SECTIONS) for (const item of arr(spec && spec[section])) if (item && item.id && text(item.extension)) owner.set(item.id, text(item.extension));
  for (const w of arr(spec && spec.workflows)) for (const s of arr(w && w.steps)) { const x = text(s && s.extension) || text(w.extension); if (s && s.id && x) owner.set(s.id, x); }
  for (const e of arr(spec && spec.entities)) for (const t of arr(e && e.transitions)) { const x = text(t && t.extension) || text(e.extension); if (t && t.id && x) owner.set(t.id, x); }
  return owner;
}

// An extension may say that it needs another one ("requires") or cannot be
// used with another one ("excludes"). The given extensions with everything
// they need, directly or through another.
export function withRequired(spec, ids) {
  const byId = new Map(arr(spec && spec.extensions).filter((x) => x && x.id).map((x) => [x.id, x]));
  const out = new Set();
  const add = (id) => { if (out.has(id) || !byId.has(id)) return; out.add(id); arr(byId.get(id).requires).forEach(add); };
  arr(ids).forEach(add);
  return [...out].sort();
}

// What is wrong with a set of extensions used together: one that needs
// another that is not there, or two that cannot be used together.
export function setProblems(spec, ids) {
  const byId = new Map(arr(spec && spec.extensions).filter((x) => x && x.id).map((x) => [x.id, x]));
  const label = (id) => (byId.get(id) && text(byId.get(id).name) ? `${byId.get(id).name} (${id})` : id);
  const out = [];
  for (const id of ids) {
    const x = byId.get(id);
    if (!x) continue;
    for (const need of arr(x.requires)) if (!ids.includes(need)) out.push(`${label(id)} needs ${label(need)}, which is not included.`);
    for (const no of arr(x.excludes)) if (ids.includes(no) && !(id > no && arr((byId.get(no) || {}).excludes).includes(id))) out.push(`${label(id)} cannot be used together with ${label(no)}.`);
  }
  return out;
}

// The spec with only the given extensions in it, and what they need: the
// standard product alone when `keep` is empty. Items of the other extensions are taken out.
export function specWith(spec, keep = []) {
  const kept = new Set(withRequired(spec, keep));
  const stays = (item, inherited = '') => { const x = text(item && item.extension) || inherited; return !x || kept.has(x); };
  const out = JSON.parse(JSON.stringify(spec));
  for (const section of OWNED_SECTIONS) out[section] = arr(out[section]).filter((item) => stays(item));
  for (const w of arr(out.workflows)) w.steps = arr(w.steps).filter((s) => stays(s, text(w.extension)));
  for (const e of arr(out.entities)) if (Array.isArray(e.transitions)) e.transitions = e.transitions.filter((t) => stays(t, text(e.extension)));
  out.extensions = arr(out.extensions).filter((x) => x && kept.has(x.id)).map((x) => (Array.isArray(x.excludes) ? { ...x, excludes: x.excludes.filter((y) => kept.has(y)) } : x));
  return out;
}

// What the Product Manager decided for the user during a takeover, in place
// of the user's own words: { "n": <the takeover>, "kind": "choice" | "assumption",
// "why": "..." }. A choice is a preference the user never stated. An
// assumption is a fact they never stated, taken with the most cautious
// answer. The orchestrator checks that the takeover it names is real; the
// user sees every one of them first when they come back.
export const TAKEOVER_KINDS = ['choice', 'assumption'];
export function takeoverMark(mark) {
  return Boolean(mark && typeof mark === 'object' && Number.isInteger(mark.n) && mark.n >= 1 && TAKEOVER_KINDS.includes(mark.kind) && text(mark.why).length >= 20);
}
// Every such mark in a spec: [{ where, n, kind, why, statement, touches }].
export function takeoverMarks(spec) {
  const out = [];
  const goal = (spec && spec.goal) || {};
  if (goal.takeover && typeof goal.takeover === 'object') out.push({ where: 'goal', ...goal.takeover, statement: text(goal.statement) });
  for (const a of arr(spec && spec.assumptions)) if (a && a.takeover && typeof a.takeover === 'object') out.push({ where: a.id, ...a.takeover, statement: text(a.statement) });
  return out;
}

const WORKSHOP_ID = /\b(?:MSG|EX|EV|RC|RK|AS|TK|SL|[EAWSRTOCQX])-\d{2,}\b/g;

function checkExtensions(spec, err, warn) {
  const extensions = arr(spec.extensions);
  const known = new Set(extensions.map((x) => x && x.id).filter(Boolean));
  const owner = extensionOwners(spec);
  for (const x of extensions) {
    if (!text(x.name)) err(x.id, 'Extension has no name.');
    if (!text(x.description)) err(x.id, 'Extension does not say, in plain words, what it adds to the product.');
    if (x.id && ![...owner.values()].includes(x.id)) warn(x.id, 'Nothing belongs to this extension yet.');
    for (const key of ['requires', 'excludes']) for (const y of arr(x[key])) if (!known.has(y) || y === x.id) err(x.id, `"${key}" names "${y}", which is not another extension of this spec.`);
    if (x.id && withRequired(spec, arr(x.requires)).includes(x.id)) err(x.id, 'Needs itself through the extensions it requires. "requires" may not go in a circle.');
    for (const p of x.id ? setProblems(spec, withRequired(spec, [x.id])).filter((m) => /cannot be used/.test(m)) : []) err(x.id, `Cannot be used at all: with what it requires, ${p}`);
  }
  for (const [id, x] of owner) if (!known.has(x)) err(id, `Belongs to unknown extension "${x}". Extensions are named in the "extensions" list.`);
  for (const r of arr(spec.rules)) {
    if (r.variability === 'extension' && !text(r.extension)) err(r.id, 'Rule is marked extension but belongs to no extension. Name the extension it is part of ("extension": "X-01"), so that the product can run without it.');
    if (text(r.extension) && r.variability && r.variability !== 'extension') err(r.id, `Rule belongs to extension ${text(r.extension)} but is marked ${r.variability}. What belongs to an extension is an extension.`);
  }
  if (!owner.size) return;
  // Nothing of the standard product may point at an item of an extension, and
  // nothing of one extension at an item of another.
  const look = (item, where, inherited = '') => {
    if (!item || typeof item !== 'object') return;
    const mine = text(item.extension) || inherited;
    const copy = { ...item };
    delete copy.steps;
    delete copy.transitions;
    for (const ref of new Set(JSON.stringify(copy).match(WORKSHOP_ID) || [])) {
      const theirs = owner.get(ref);
      if (!theirs || ref === item.id || theirs === mine || (mine && withRequired(spec, [mine]).includes(theirs))) continue;
      err(item.id || where, mine
        ? `Belongs to extension ${mine} but depends on ${ref}, which belongs to extension ${theirs}. A product can have one without the other, unless ${mine} says that it needs ${theirs} ("requires": ["${theirs}"]).`
        : `Is part of the standard product but depends on ${ref}, which belongs to extension ${theirs}. The standard product must work without any extension: the extension attaches itself to the standard product (for a rule, through "applies_to"), never the other way round.`);
    }
  };
  for (const section of OWNED_SECTIONS) for (const item of arr(spec[section])) look(item, section);
  for (const w of arr(spec.workflows)) for (const s of arr(w.steps)) look(s, w.id, text(w.extension));
  for (const e of arr(spec.entities)) for (const t of arr(e.transitions)) look(t, e.id, text(e.extension));
}

export function checkSpec(spec, { whole = true } = {}) {
  const errors = [];
  const warnings = [];
  const blockers = [];
  const err = (where, message) => errors.push({ where, message });
  const warn = (where, message) => warnings.push({ where, message });

  if (!spec || typeof spec !== 'object' || Array.isArray(spec)) {
    return { ok: false, errors: [{ where: 'spec', message: 'The spec is not a JSON object.' }], blockers, warnings, stats: {} };
  }

  // Placeholders anywhere are gaps, not content. The product's own name and
  // folder are the exception: a to-do list may well be called Todo.
  const scan = (node, where) => {
    if (where === 'spec.solution.name' || where === 'spec.solution.slug') return;
    if (typeof node === 'string') { if (PLACEHOLDER.test(node)) err(where, `Placeholder text "${node.trim()}" instead of a fact.`); return; }
    if (Array.isArray(node)) { node.forEach((v, i) => scan(v, `${where}[${(v && v.id) || i}]`)); return; }
    if (node && typeof node === 'object') for (const [k, v] of Object.entries(node)) scan(v, `${where}.${k}`);
  };
  scan(spec, 'spec');

  // Solution and technology.
  const sol = spec.solution || {};
  if (!text(sol.name)) err('solution.name', 'The solution has no name.');
  if (!text(sol.summary)) err('solution.summary', 'No summary of what the solution is for.');
  if (!text(sol.current_process)) warn('solution.current_process', 'How people manage today is not described: what they do now to get this done, with or without a tool, and where it goes wrong.');
  if (!text(sol.target_process)) warn('solution.target_process', 'How it will be done with the product is not described: which actions people keep and which the product takes over.');
  // The product goal: what the solution must achieve. With the domain
  // knowledge, it makes or breaks everything downstream.
  const goal = spec.goal || {};
  if (!text(goal.problem)) err('goal.problem', 'The problem the product solves is not stated.');
  if (!text(goal.statement)) err('goal.statement', 'The product goal (what it must achieve) is not stated.');
  if (!arr(goal.success_measures).length) err('goal.success_measures', 'Nothing says how anyone will know the goal is reached.');
  if (text(goal.statement) && !text(goal.confirmed_words) && !takeoverMark(goal.takeover)) blockers.push({ where: 'goal', message: `Product goal not yet confirmed in the user's own words: ${text(goal.statement)}` });
  const tech = spec.technology || {};
  const platform = text(tech.platform);
  if (!platform || /^open$/i.test(platform)) err('technology.platform', 'Where the product runs is not decided. Say it in plain words (a website, a phone app, a program in a terminal and a service other programs call are four of many possible answers). It follows from where and on what each actor works, and the whole design depends on it.');
  else if (!text(tech.platform_reason)) warn('technology.platform_reason', 'No reason given for where the product runs.');
  // The interface in plain words: who or what exchanges with the product,
  // where, and how they give and receive information. Not picked from a list.
  if (!text(tech.interface)) {
    const message = 'Whether the product has an interface is not decided. Answer in plain words: does anyone or anything interact with this product, who or what, and how do they give it something and get something back? An interface is any point where someone, or something, exchanges with the product. It does not have to be a screen. The design phases follow this answer.';
    if (Number(spec.workshop_spec) >= 2) err('technology.interface', message); else warn('technology.interface', message);
  }
  // The devices say at which sizes every screen is opened and read.
  arr(tech.devices).forEach((d, i) => { const { problem } = readDevice(d); if (problem) (typeof d === 'string' ? warn : err)(`technology.devices[${i}]`, problem); });
  if (!arr(tech.devices).length) warn('technology.devices', `No device is named, so a product with screens is looked at as a phone and as a computer. ${DEVICES_HELP}`);
  if (!text(tech.stack) || /^open$/i.test(text(tech.stack))) warn('technology.stack', 'Stack is open. The Solution Architect will propose one at the architecture stage unless the user or the workshop profile names it.');

  // IDs: format and uniqueness.
  const seen = new Map();
  const register = (id, where, prefix) => {
    if (!text(id)) { err(where, 'Missing id.'); return; }
    if (!new RegExp(`^${prefix}-\\d{2,}$`).test(id)) err(where, `Id "${id}" should look like ${prefix}-01.`);
    if (seen.has(id)) err(where, `Id "${id}" is used twice (also at ${seen.get(id)}).`);
    seen.set(id, where);
  };
  for (const [section, prefix] of Object.entries(PREFIX)) arr(spec[section]).forEach((item, i) => register(item && item.id, `${section}[${i}]`, prefix));
  for (const w of arr(spec.workflows)) arr(w.steps).forEach((s, i) => register(s && s.id, `${w.id || 'workflow'}.steps[${i}]`, 'S'));
  for (const e of arr(spec.entities)) arr(e.transitions).forEach((t, i) => register(t && t.id, `${e.id || 'entity'}.transitions[${i}]`, 'T'));

  const ids = specIds(spec);
  const has = (kind, id) => ids[kind].includes(id);
  const anyId = (id) => seen.has(id);

  for (const section of ['outcomes', 'actors', 'entities', 'workflows']) {
    if (!arr(spec[section]).length) err(section, `No ${section} yet. The process model is incomplete without them.`);
  }

  // OUTCOME: why does the process exist?
  for (const o of arr(spec.outcomes)) {
    if (!text(o.statement)) err(o.id, 'Outcome has no statement.');
    if (!arr(o.measures).length) warn(o.id, 'Outcome has no measure. Without one, rollout cannot tell whether the solution works.');
  }

  // Index steps and transitions.
  const stepIndex = new Map();
  for (const w of arr(spec.workflows)) for (const s of arr(w.steps)) if (s && s.id) stepIndex.set(s.id, { step: s, workflow: w });
  const transitionIndex = new Map();
  for (const e of arr(spec.entities)) for (const t of arr(e.transitions)) if (t && t.id) transitionIndex.set(t.id, { transition: t, entity: e });

  // ACTORS: who makes things happen?
  const usedActors = new Set();
  for (const { step } of stepIndex.values()) if (step.actor) usedActors.add(step.actor);
  for (const x of arr(spec.exceptions)) if (x.handled_by) usedActors.add(x.handled_by);
  for (const a of arr(spec.actors)) {
    if (!text(a.name)) err(a.id, 'Actor has no name.');
    if (!ACTOR_KINDS.includes(a.kind)) err(a.id, `Actor kind must be one of: ${ACTOR_KINDS.join(', ')}.`);
    if (a.kind === 'human') {
      if (!arr(a.goals).length) warn(a.id, 'Human actor has no goals. User research is missing for this role.');
      if (!text(a.work_context)) warn(a.id, 'No work context (where, on what device, under what pressure). The platform and screens depend on it.');
    }
    if (a.id && !usedActors.has(a.id)) warn(a.id, 'Actor performs no step and handles no exception.');
  }

  // ENTITIES: what is involved, and how does it live?
  const usedEntities = new Set();
  for (const { step } of stepIndex.values()) if (step.entity) usedEntities.add(step.entity);
  for (const e of arr(spec.entities)) for (const r of arr(e.relationships)) if (r.to) { usedEntities.add(r.to); usedEntities.add(e.id); }
  for (const rc of arr(spec.records)) if (rc.entity) usedEntities.add(rc.entity);
  for (const e of arr(spec.entities)) {
    const where = e.id || 'entity';
    if (!text(e.name)) err(where, 'Entity has no name.');
    if (!arr(e.attributes).length) warn(where, 'Entity has no attributes.');
    for (const r of arr(e.relationships)) if (!has('E', r.to)) err(where, `Relationship points to unknown entity "${r.to}".`);
    if (e.id && !usedEntities.has(e.id)) warn(where, 'Entity takes part in no workflow step, record or relationship.');
    const kind = e.kind || 'lifecycle';
    if (kind === 'reference') continue;
    if (kind !== 'lifecycle') { err(where, 'Entity kind must be "lifecycle" or "reference".'); continue; }
    const states = arr(e.states);
    const names = states.map((s) => text(s.name));
    if (states.length < 2) { err(where, 'Entity has no lifecycle (fewer than two states). If it never changes state, mark it kind "reference".'); continue; }
    if (new Set(names).size !== names.length) err(where, 'Two states share a name.');
    const initial = states.filter((s) => s.initial);
    if (initial.length !== 1) err(where, `Entity needs exactly one initial state, found ${initial.length}.`);
    if (!states.some((s) => s.final)) warn(where, 'Entity has no final state.');
    const outgoing = new Map(names.map((n) => [n, []]));
    for (const t of arr(e.transitions)) {
      const tw = t.id || `${where} transition`;
      if (!names.includes(t.from)) err(tw, `Transition starts from unknown state "${t.from}".`);
      if (!names.includes(t.to)) err(tw, `Transition goes to unknown state "${t.to}".`);
      if (!text(t.by)) err(tw, 'Nothing causes this transition (no step or event in "by").');
      else if (!has('S', t.by) && !has('EV', t.by)) err(tw, `Transition cause "${t.by}" is not a known step or event.`);
      else if (has('S', t.by) && !stepTransitions(stepIndex.get(t.by).step).includes(t.id)) warn(tw, `Step ${t.by} causes this transition but does not name it in its "transition" field.`);
      for (const r of arr(t.rules)) if (!has('R', r)) err(tw, `Unknown rule "${r}".`);
      if (outgoing.has(t.from)) outgoing.get(t.from).push(t.to);
    }
    if (initial.length === 1) {
      const reached = new Set([text(initial[0].name)]);
      const queue = [text(initial[0].name)];
      while (queue.length) for (const to of outgoing.get(queue.shift()) || []) if (!reached.has(to)) { reached.add(to); queue.push(to); }
      for (const n of names) if (!reached.has(n)) err(where, `State "${n}" can never be reached.`);
    }
    for (const s of states) if (!s.final && !(outgoing.get(text(s.name)) || []).length) err(where, `State "${text(s.name)}" is a dead end: not final, yet nothing leads out of it.`);
  }

  // EVENTS: what happens?
  const usedEvents = new Set();
  for (const w of arr(spec.workflows)) if (w.trigger) usedEvents.add(w.trigger);
  for (const { transition } of transitionIndex.values()) if (transition.by) usedEvents.add(transition.by);
  for (const { step } of stepIndex.values()) for (const ev of arr(step.emits)) usedEvents.add(ev);
  for (const ev of arr(spec.events)) {
    if (!text(ev.name)) err(ev.id, 'Event has no name.');
    if (ev.id && !usedEvents.has(ev.id)) warn(ev.id, 'Nothing responds to this event and no step produces it.');
  }

  // WORKFLOW: how is the work coordinated?
  const exceptionTargets = new Set();
  for (const x of arr(spec.exceptions)) for (const at of arr(x.arises_at)) exceptionTargets.add(at);
  for (const w of arr(spec.workflows)) {
    const where = w.id || 'workflow';
    if (!text(w.name)) err(where, 'Workflow has no name.');
    if (!has('O', w.outcome)) err(where, 'Workflow does not point to an outcome. Why does it exist?');
    if (!text(w.trigger)) err(where, 'Nothing starts this workflow (no trigger event).');
    else if (!has('EV', w.trigger)) err(where, `Trigger "${w.trigger}" is not a known event.`);
    const steps = arr(w.steps);
    if (!steps.length) { err(where, 'Workflow has no steps.'); continue; }
    const own = new Set(steps.map((s) => s.id));
    let ends = 0;
    for (const s of steps) {
      const sw = s.id || `${where} step`;
      if (!text(s.name)) err(sw, 'Step has no name.');
      if (!has('A', s.actor)) err(sw, `Step has no known actor ("${s.actor || ''}"). Who performs it?`);
      if (!text(s.action)) err(sw, 'Step does not say what is done.');
      if (s.entity && !has('E', s.entity)) err(sw, `Unknown entity "${s.entity}".`);
      for (const tid of stepTransitions(s)) {
        const t = transitionIndex.get(tid);
        if (!t) err(sw, `Unknown transition "${tid}".`);
        else {
          if (s.entity && t.entity.id !== s.entity) err(sw, `Transition ${tid} belongs to ${t.entity.id}, not to ${s.entity}.`);
          if (t.transition.by !== s.id) warn(sw, `Transition ${tid} names "${t.transition.by}" as its cause, not this step.`);
        }
      }
      for (const r of arr(s.rules)) if (!has('R', r)) err(sw, `Unknown rule "${r}".`);
      for (const r of arr(s.records)) if (!has('RC', r)) err(sw, `Unknown record "${r}".`);
      for (const ev of arr(s.emits)) if (!has('EV', ev)) err(sw, `Unknown event "${ev}".`);
      for (const n of arr(s.next)) if (!own.has(n)) err(sw, `Next step "${n}" is not a step of this workflow.`);
      if (arr(s.next).length > 1 && !text(s.decision)) warn(sw, 'Step branches to several next steps but states no decision.');
      if (!arr(s.next).length) ends++;
    }
    if (!ends) warn(where, 'Workflow never ends: every step has a next step.');
    const reached = new Set([steps[0].id]);
    const queue = [steps[0]];
    while (queue.length) for (const n of arr(queue.shift().next)) if (!reached.has(n) && stepIndex.has(n)) { reached.add(n); queue.push(stepIndex.get(n).step); }
    for (const s of steps) if (s.id && !reached.has(s.id)) warn(s.id, 'Step cannot be reached from the first step of its workflow.');
    if (!exceptionTargets.has(w.id) && !steps.some((s) => exceptionTargets.has(s.id))) warn(where, 'No exception is described for this workflow. What happens when normality breaks?');
    if (!steps.some((s) => arr(s.records).length) && !arr(spec.records).some((r) => own.has(r.created_at_step))) warn(where, 'This workflow leaves no record. What persistent evidence remains?');
  }

  // RULES: how is it governed?
  const attachedRules = new Set();
  for (const { step } of stepIndex.values()) for (const r of arr(step.rules)) attachedRules.add(r);
  for (const { transition } of transitionIndex.values()) for (const r of arr(transition.rules)) attachedRules.add(r);
  const configured = new Set();
  for (const c of arr(spec.config)) for (const u of arr(c.used_by)) { configured.add(u); if (!anyId(u)) err(c.id, `Config item refers to unknown id "${u}".`); }
  for (const r of arr(spec.rules)) {
    if (!text(r.statement)) err(r.id, 'Rule has no statement.');
    if (!text(r.kind)) warn(r.id, 'Rule has no kind: one word of this product\'s own for what sort of rule it is.');
    if ((r.enforced_by === 'system' || r.enforced_by === 'both') && typeof r.refuses !== 'boolean') {
      const message = 'Rule does not say whether it can refuse an action ("refuses": true or false). A rule that can refuse needs a message the person reads when it does.';
      if (Number(spec.workshop_spec) >= 3) err(r.id, message); else if (!REFUSING_KINDS.has(r.kind)) warn(r.id, message);
    }
    if (!ENFORCERS.includes(r.enforced_by)) err(r.id, `Rule must say who enforces it: ${ENFORCERS.join(', ')}.`);
    if (r.variability && !VARIABILITY.includes(r.variability)) err(r.id, `Variability must be one of: ${VARIABILITY.join(', ')}.`);
    if (!r.variability) warn(r.id, 'Rule does not say whether it is core, config or extension.');
    for (const a of arr(r.applies_to)) if (!anyId(a)) err(r.id, `Rule applies to unknown id "${a}".`);
    if (!arr(r.applies_to).length && !attachedRules.has(r.id)) err(r.id, 'Nothing enforces this rule: no step, transition or entity is attached to it.');
    if (r.variability === 'config' && !configured.has(r.id)) warn(r.id, 'Rule is marked config but no config item carries its setting.');
  }

  // RECORDS: what persistent evidence remains?
  for (const rc of arr(spec.records)) {
    if (!text(rc.name)) err(rc.id, 'Record has no name.');
    if (!text(rc.evidence_of)) err(rc.id, 'Record does not say what it is evidence of.');
    if (!has('S', rc.created_at_step)) err(rc.id, `Record is created at unknown step "${rc.created_at_step || ''}".`);
    if (rc.entity && !has('E', rc.entity)) err(rc.id, `Unknown entity "${rc.entity}".`);
  }

  // EXCEPTIONS: what happens when normality breaks?
  for (const x of arr(spec.exceptions)) {
    if (!text(x.name)) err(x.id, 'Exception has no name.');
    if (!text(x.condition)) err(x.id, 'Exception does not say when it occurs.');
    if (!text(x.handling)) err(x.id, 'Exception has no handling path.');
    if (!has('A', x.handled_by)) err(x.id, `Exception is handled by unknown actor "${x.handled_by || ''}".`);
    if (!arr(x.arises_at).length) err(x.id, 'Exception does not say where it arises.');
    for (const at of arr(x.arises_at)) if (!has('S', at) && !has('W', at)) err(x.id, `Exception arises at unknown step or workflow "${at}".`);
  }

  // The three wider questions: each answered by the items that hold the
  // answer, or by "nothing" with the reason.
  const wider = spec.wider && typeof spec.wider === 'object' && !Array.isArray(spec.wider) ? spec.wider : {};
  for (const [key, q] of Object.entries(WIDER_QUESTIONS)) {
    const a = wider[key] && typeof wider[key] === 'object' ? wider[key] : {};
    const found = arr(a.found);
    const say = (message) => { if (Number(spec.workshop_spec) >= 3) err(`wider.${key}`, message); else warn(`wider.${key}`, message); };
    for (const id of found) if (!q.holds.some((kind) => has(kind, id))) err(`wider.${key}`, `"found" names "${id}", which is not one of this spec's ${q.held}.`);
    if (found.length && text(a.nothing)) err(`wider.${key}`, 'Says both what was found and that there is nothing.');
    if (!found.length && text(a.nothing).length < 20) say(`Not answered: ${q.question} Put the answers into the spec as ${q.held} and name them here ("found": [ids]), or say "nothing" with the reason, from what the user said.`);
  }

  // Assumptions and open questions.
  // Domain knowledge the user has not stated is an assumption, and an
  // assumption the user has not confirmed is a gap.
  for (const a of arr(spec.assumptions)) {
    if (!text(a.statement)) err(a.id, 'Assumption has no statement.');
    for (const about of arr(a.about)) if (!anyId(about)) warn(a.id, `Assumption is about unknown id "${about}".`);
    if (takeoverMark(a.takeover)) continue;
    if (!a.confirmed) blockers.push({ where: a.id, message: `Unconfirmed assumption: ${text(a.statement)}` });
    else if (!text(a.confirmed_words)) blockers.push({ where: a.id, message: `Assumption marked confirmed without the user's own words (confirmed_words): ${text(a.statement)}` });
  }

  // Vague wording hides missing domain knowledge.
  const vague = (where, value) => {
    const m = text(value).match(VAGUE);
    if (m) warn(where, `Vague wording "${m[0]}". Ask the user for the exact condition, number or list.`);
  };
  for (const r of arr(spec.rules)) vague(r.id, r.statement);
  for (const x of arr(spec.exceptions)) { vague(x.id, x.condition); vague(x.id, x.handling); }
  for (const { step } of stepIndex.values()) { vague(step.id, step.action); vague(step.id, step.decision); }
  for (const o of arr(spec.outcomes)) vague(o.id, o.statement);
  vague('goal.statement', goal.statement);
  for (const q of arr(spec.open_questions)) {
    if (!text(q.question)) err(q.id, 'Open question has no question.');
    if (q.blocking !== false && !text(q.answer)) blockers.push({ where: q.id, message: `Unanswered question: ${text(q.question)}` });
  }

  // Extensions: named, standing apart, and a product that is whole without them.
  checkExtensions(spec, err, warn);
  if (whole && arr(spec.extensions).length && !errors.length) {
    const alone = checkSpec(specWith(spec, []), { whole: false });
    for (const e of alone.errors) err(e.where, `Without any extension, the standard product has a gap: ${e.message}`);
    if (arr(spec.extensions).length > 1) for (const x of arr(spec.extensions)) {
      const one = checkSpec(specWith(spec, [x.id]), { whole: false });
      for (const e of one.errors) err(e.where, `With extension ${x.id} and nothing else${arr(x.requires).length ? ' but what it requires' : ''}, the product has a gap: ${e.message}`);
    }
  }

  const stats = {
    version: spec.version || 1,
    outcomes: ids.O.length, actors: ids.A.length, entities: ids.E.length, events: ids.EV.length,
    workflows: ids.W.length, steps: ids.S.length, transitions: ids.T.length, rules: ids.R.length,
    records: ids.RC.length, exceptions: ids.EX.length, config: ids.C.length, extensions: ids.X.length,
    assumptions_unconfirmed: arr(spec.assumptions).filter((a) => !a.confirmed).length,
    open_questions: arr(spec.open_questions).filter((q) => !text(q.answer)).length,
  };
  return { ok: errors.length === 0 && blockers.length === 0, errors, blockers, warnings, stats };
}

// ---------- rendering ----------

const cell = (v) => String(v ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
const table = (head, rows) => (rows.length ? [`| ${head.join(' | ')} |`, `| ${head.map(() => '---').join(' | ')} |`, ...rows.map((r) => `| ${r.map(cell).join(' | ')} |`), ''].join('\n') : '_None yet._\n');
const list = (items) => (arr(items).length ? arr(items).map((i) => `- ${i}`).join('\n') + '\n' : '_None yet._\n');

export function renderSpec(spec, lockLine) {
  const sol = spec.solution || {};
  const tech = spec.technology || {};
  const actorName = new Map(arr(spec.actors).map((a) => [a.id, a.name]));
  const out = [];
  out.push(`# ${sol.name || 'Untitled solution'}: process spec v${spec.version || 1}`, '');
  out.push(`> ${lockLine}`, '');
  out.push('This file is generated from `spec.json`. Change the JSON, never this file.', '');
  out.push('## Summary', '', sol.summary || '_Missing._', '');
  out.push('**How it is done today:** ' + (sol.current_process || '_missing_'), '');
  out.push('**How it will be done with the product:** ' + (sol.target_process || '_missing_'), '');
  if (arr(sol.out_of_scope).length) out.push('**Out of scope:**', '', list(sol.out_of_scope));
  const goal = spec.goal || {};
  out.push('## Product goal', '');
  out.push('**Problem:** ' + (goal.problem || '_missing_'), '');
  out.push('**Goal:** ' + (goal.statement || '_missing_'), '');
  out.push('**Reached when:**', '', list(goal.success_measures));
  out.push(goal.confirmed_words ? `Confirmed by the user: "${goal.confirmed_words}"` : takeoverMark(goal.takeover) ? `Chosen for the user by the Product Manager during takeover ${goal.takeover.n}, because: ${goal.takeover.why}` : '_Not yet confirmed by the user._', '');
  out.push('## Technology', '');
  out.push(table(['Item', 'Decision'], [
    ['Where it runs', `${tech.platform || 'open'}${tech.platform_reason ? ' (' + tech.platform_reason + ')' : ''}`],
    ['Interface', tech.interface || ''],
    ['Devices', deviceNames(spec).join(', ')],
    ['Stack', tech.stack || 'open'],
    ['Hosting', tech.hosting || 'open'],
    ['Interface language', tech.ui_language || ''],
    ['Constraints', arr(tech.constraints).join('; ')],
  ]));
  out.push('## Outcome: why the process exists', '');
  out.push(table(['Id', 'Outcome', 'Measured by'], arr(spec.outcomes).map((o) => [o.id, o.statement, arr(o.measures).join('; ')])));
  out.push('## Actors: who makes things happen', '');
  out.push(table(['Id', 'Actor', 'Kind', 'Goals', 'Work context', 'Constraints'], arr(spec.actors).map((a) => [a.id, a.name, a.kind, arr(a.goals).join('; '), a.work_context || '', arr(a.constraints).join('; ')])));
  out.push('## Entities: what is involved', '');
  for (const e of arr(spec.entities)) {
    out.push(`### ${e.id} ${e.name}${e.kind === 'reference' ? ' (reference data)' : ''}`, '', e.description || '', '');
    if (arr(e.attributes).length) out.push(table(['Attribute', 'Type', 'Required', 'Notes'], arr(e.attributes).map((a) => [a.name, a.type, a.required ? 'yes' : 'no', a.notes || ''])));
    if (arr(e.relationships).length) out.push(list(arr(e.relationships).map((r) => `${r.kind || 'relates to'} ${r.to}${r.notes ? ': ' + r.notes : ''}`)));
    if (arr(e.states).length) {
      out.push('**Lifecycle**', '', '```mermaid', 'stateDiagram-v2');
      const sid = (n) => String(n).replace(/[^A-Za-z0-9_]/g, '_');
      for (const s of arr(e.states)) { out.push(`  ${sid(s.name)}: ${s.name}`); if (s.initial) out.push(`  [*] --> ${sid(s.name)}`); if (s.final) out.push(`  ${sid(s.name)} --> [*]`); }
      for (const t of arr(e.transitions)) out.push(`  ${sid(t.from)} --> ${sid(t.to)}: ${t.id} by ${t.by}`);
      out.push('```', '');
      out.push(table(['Id', 'From', 'To', 'Caused by', 'Rules'], arr(e.transitions).map((t) => [t.id, t.from, t.to, t.by, arr(t.rules).join(', ')])));
    }
  }
  out.push('## Events: what happens', '');
  out.push(table(['Id', 'Event', 'Kind', 'Description'], arr(spec.events).map((ev) => [ev.id, ev.name, ev.kind || '', ev.description || ''])));
  out.push('## Workflows: how the work is coordinated', '');
  for (const w of arr(spec.workflows)) {
    out.push(`### ${w.id} ${w.name}`, '', `Starts on ${w.trigger || '?'} and serves outcome ${w.outcome || '?'}.`, '');
    out.push(table(['Step', 'Who', 'Does what', 'Entity', 'Transition', 'Rules', 'Records', 'Then'], arr(w.steps).map((s) => [
      `${s.id} ${s.name}`, actorName.get(s.actor) || s.actor, s.action + (s.decision ? ` Decision: ${s.decision}` : ''), s.entity || '', stepTransitions(s).join(', '),
      arr(s.rules).join(', '), arr(s.records).join(', '), arr(s.next).join(', ') || 'end',
    ])));
  }
  out.push('## Rules: how it is governed', '');
  out.push(table(['Id', 'Rule', 'Kind', 'Enforced by', 'Core, config or extension', 'Extension', 'Applies to', 'Source'], arr(spec.rules).map((r) => [r.id, r.statement, `${r.kind || ''}${r.refuses === true ? ' (can refuse)' : ''}`, r.enforced_by || '', r.variability || '', r.extension || '', arr(r.applies_to).join(', '), r.source || ''])));
  out.push('## Records: what evidence remains', '');
  out.push(table(['Id', 'Record', 'Evidence of', 'Created at', 'Entity', 'Retention'], arr(spec.records).map((r) => [r.id, r.name, r.evidence_of, r.created_at_step, r.entity || '', r.retention || ''])));
  out.push('## Exceptions: when normality breaks', '');
  out.push(table(['Id', 'Exception', 'When', 'Arises at', 'Handled by', 'Handling', 'Result'], arr(spec.exceptions).map((x) => [x.id, x.name, x.condition, arr(x.arises_at).join(', '), actorName.get(x.handled_by) || x.handled_by, x.handling, x.result || ''])));
  out.push('## Beyond the steps', '');
  out.push(table(['Question', 'Answered by'], Object.entries(WIDER_QUESTIONS).map(([k, q]) => { const a = (spec.wider || {})[k] || {}; return [q.question, arr(a.found).length ? arr(a.found).join(', ') : text(a.nothing) ? `Nothing: ${a.nothing}` : '']; })));
  out.push('## Configurable variation', '');
  out.push(table(['Id', 'Setting', 'Description', 'Default', 'Used by'], arr(spec.config).map((c) => [c.id, c.name, c.description || '', c.default ?? '', arr(c.used_by).join(', ')])));
  out.push('## Extensions: optional parts of the product', '');
  const owners = extensionOwners(spec);
  out.push(table(['Id', 'Extension', 'What it adds', 'What belongs to it'], arr(spec.extensions).map((x) => [x.id, x.name, x.description || '', [...owners].filter(([, o]) => o === x.id).map(([id]) => id).join(', ')])));
  out.push('## Assumptions', '');
  out.push(table(['Id', 'Assumption', 'About', 'Confirmed'], arr(spec.assumptions).map((a) => [a.id, a.statement, arr(a.about).join(', '), a.confirmed ? 'yes' : takeoverMark(a.takeover) ? `decided for the user in takeover ${a.takeover.n} (${a.takeover.kind}): ${a.takeover.why}` : 'no'])));
  out.push('## Open questions', '');
  out.push(table(['Id', 'Question', 'About', 'Blocking', 'Answer'], arr(spec.open_questions).map((q) => [q.id, q.question, arr(q.about).join(', '), q.blocking === false ? 'no' : 'yes', q.answer || ''])));
  if (arr(spec.glossary).length) { out.push('## Glossary', ''); out.push(table(['Term', 'Meaning'], arr(spec.glossary).map((g) => [g.term, g.definition]))); }
  return out.join('\n');
}

export function emptySpec(name, slug) {
  return {
    workshop_spec: 4,
    version: 1,
    solution: { name, slug, summary: '', current_process: '', target_process: '', out_of_scope: [] },
    goal: { problem: '', statement: '', success_measures: [], confirmed_words: '' },
    technology: { platform: 'open', platform_reason: '', interface: '', devices: [], stack: 'open', hosting: 'open', ui_language: '', constraints: [], source: '' },
    outcomes: [], actors: [], entities: [], events: [], workflows: [], rules: [], records: [], exceptions: [],
    wider: Object.fromEntries(Object.keys(WIDER_QUESTIONS).map((k) => [k, { found: [] }])),
    config: [], extensions: [], assumptions: [], open_questions: [], glossary: [],
  };
}
