// The design system model of atelier, as files that code reads.
//
// Six layers, each using only the layers above it:
//   1 principles                       design/direction/system/principles.md
//   2 interaction and content          design/direction/system/patterns.json, content-guide.md,
//                                      design/direction/meanings.json, messages.json
//   3 foundations                      design/visual/system/foundations.json
//   4 tokens, in three groups          design/visual/system/tokens.json
//   5 components and choosing rules    design/visual/system/components.json, choosing.json
//   6 screens                          the wireframes' marks (design/wireframes/marks.json),
//                                      the prototype, the product
//
// The UX Designer marks each thing a person meets with its meaning. Which
// component shows it is not chosen by anyone: this file computes it from the
// choosing rules, the same way every time.
//
// Every reader returns { problems, ... }. A problem is one plain sentence
// that says what is wrong and what the file must hold instead.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { specIds, refusingRules } from './spec.mjs';

// This file reads nothing from the rest of the workshop, so that every other
// script can read the model through it.
const exists = (p) => { try { fs.accessSync(p); return true; } catch { return false; } };
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const sha256 = (input) => crypto.createHash('sha256').update(input).digest('hex');

export const RULES_DIR = 'design/direction/system';
export const LOOK_DIR = 'design/visual/system';
export const PRINCIPLES_FILE = `${RULES_DIR}/principles.md`;
export const PATTERNS_FILE = `${RULES_DIR}/patterns.json`;
export const MEANINGS_FILE = 'design/direction/meanings.json';
export const MARKS_FILE = 'design/wireframes/marks.json';
export const FOUNDATIONS_FILE = `${LOOK_DIR}/foundations.json`;
export const TOKENS_FILE = `${LOOK_DIR}/tokens.json`;
export const COMPONENTS_FILE = `${LOOK_DIR}/components.json`;
export const CHOOSING_FILE = `${LOOK_DIR}/choosing.json`;
export const ASSETS_DIR = `${LOOK_DIR}/assets`;
// Written by code, never by an agent.
export const CHOICES_FILE = 'design/visual/choices.json';
export const EXCEPTIONS_FILE = 'design/visual/exceptions.json';

const MIN_WORDS = 20;
const SLUG = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const arr = (v) => (Array.isArray(v) ? v : []);
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const text = (v) => (typeof v === 'string' ? v.trim() : '');
const says = (v, n = MIN_WORDS) => text(v).length >= n;

function load(solutionDir, rel) {
  const file = path.join(solutionDir, rel);
  if (!exists(file)) return { missing: true, data: null, problems: [`${rel} is missing.`] };
  try {
    const data = readJson(file);
    if (!data || typeof data !== 'object' || Array.isArray(data)) return { data: null, problems: [`${rel} must be a JSON object.`] };
    return { data, problems: [] };
  } catch (e) { return { data: null, problems: [`${rel} is not valid JSON: ${e.message}`] }; }
}
export const has = (solutionDir, rel) => exists(path.join(solutionDir, rel));
const digestOf = (value) => sha256(JSON.stringify(value));
const fileDigest = (solutionDir, rel) => { try { return sha256(fs.readFileSync(path.join(solutionDir, rel))); } catch { return null; } };

// ---------- layer 1: principles ----------
export function readPrinciples(solutionDir) {
  const file = path.join(solutionDir, PRINCIPLES_FILE);
  if (!exists(file)) return { problems: [`${PRINCIPLES_FILE} is missing. It holds the principles of this design system: one "## " heading per principle, and under it what the principle decides when two good things pull apart.`], principles: [] };
  const parts = fs.readFileSync(file, 'utf8').split(/^## +/m).slice(1).map((p) => { const nl = p.indexOf('\n'); return { title: (nl < 0 ? p : p.slice(0, nl)).trim(), body: (nl < 0 ? '' : p.slice(nl + 1)).trim() }; });
  const problems = [];
  if (!parts.length) problems.push(`${PRINCIPLES_FILE} names no principle. Each one is a "## " heading with what it decides underneath.`);
  for (const p of parts) if (!says(p.body)) problems.push(`Principle "${p.title}" does not say what it decides. Write, under its heading, which of two good things wins when they pull apart, in a sentence a designer can act on.`);
  const seen = new Set();
  for (const p of parts) { if (seen.has(p.title.toLowerCase())) problems.push(`Principle "${p.title}" is written twice.`); seen.add(p.title.toLowerCase()); }
  return { problems, principles: parts };
}

// ---------- what the spec makes a design answer for ----------
// A step that cannot be undone is one that moves a thing into a final state:
// nothing leads out of a final state. Code reads that from the spec.
export function finalSteps(spec) {
  const out = new Map(); // transition id -> the step that causes it
  for (const e of arr(spec && spec.entities)) {
    const finals = new Set(arr(e.states).filter((s) => s && s.final).map((s) => s.name));
    for (const t of arr(e.transitions)) if (t && finals.has(t.to) && /^S-/.test(String(t.by || ''))) out.set(t.id, t.by);
  }
  return out;
}
// The situations a product must have an answer for: every rule that can
// refuse, every exception, every step that cannot be undone.
export function situations(spec) {
  const finals = finalSteps(spec);
  return {
    rules: refusingRules(spec),
    exceptions: specIds(spec).EX || [],
    finals: [...finals.keys()],
    stepOf: finals,
  };
}

// ---------- layer 2: patterns and meanings ----------
const PATTERN_ANSWERS = [
  ['starts', 'what starts it'],
  ['sees', 'what the person sees at once'],
  ['long', 'what happens if it takes long'],
  ['fails', 'what happens if it fails'],
  ['back', 'how the person goes back'],
];
export function readPatterns(solutionDir) {
  const { data, problems, missing } = load(solutionDir, PATTERNS_FILE);
  const help = `${PATTERNS_FILE} holds { "patterns": [{ "id": "<short-name>", "when": "<the repeated situation>", ${PATTERN_ANSWERS.map(([k, q]) => `"${k}": "<${q}>"`).join(', ')} }], "choose": [{ "ask": "<a question code can answer>", "if": { "undo": true }, "pattern": "<id>" }] }.`;
  if (!data) return { problems: missing ? [`${problems[0]} ${help}`] : problems, patterns: [], choose: [] };
  const patterns = [];
  const seen = new Set();
  if (!Array.isArray(data.patterns) || !data.patterns.length) problems.push(`${PATTERNS_FILE} lists no pattern. ${help}`);
  for (const p of arr(data.patterns)) {
    const id = text(p && p.id);
    if (!SLUG.test(id)) { problems.push(`Pattern id "${id}" is not a short name in small letters, digits and hyphens.`); continue; }
    if (seen.has(id)) problems.push(`Pattern "${id}" is listed twice. Every repeated situation has one answer.`);
    seen.add(id);
    if (!says(p.when)) problems.push(`Pattern "${id}" does not say when it applies ("when": the situation a person meets more than once).`);
    for (const [key, q] of PATTERN_ANSWERS) if (!says(p[key], 12)) problems.push(`Pattern "${id}" does not answer: ${q}? ("${key}")`);
    patterns.push({ id, when: text(p.when), ...Object.fromEntries(PATTERN_ANSWERS.map(([k]) => [k, text(p[k])])) });
  }
  const choose = arr(data.choose);
  problems.push(...tableProblems(choose, { what: 'pattern', known: seen, answer: (q) => text(q && q.pattern), where: `${PATTERNS_FILE} "choose"` }));
  return { problems, patterns, choose };
}

const KINDS = ['action', 'state', 'feedback'];
export function readMeanings(solutionDir, spec) {
  const { data, problems, missing } = load(solutionDir, MEANINGS_FILE);
  const help = `${MEANINGS_FILE} holds { "meanings": [{ "id": "<short-name>", "kind": "${KINDS.join(' | ')}", "means": "<what it is, in the words of the spec>", "from": ["<spec id>"] }], "people": [{ "actor": "A-01", "contrast": 4.5, "target": 44 }] }. A meaning is a kind of action, of state or of feedback that this product has. It is taken from the spec, and it names no component and no colour.`;
  if (!data) return { problems: missing ? [`${problems[0]} ${help}`] : problems, meanings: [], people: [], limits: { contrast: null, target: null } };
  const known = new Set(Object.values(specIds(spec)).flat());
  const sit = situations(spec);
  const meanings = [];
  const seen = new Set();
  if (!Array.isArray(data.meanings) || !data.meanings.length) problems.push(`${MEANINGS_FILE} lists no meaning. ${help}`);
  for (const m of arr(data.meanings)) {
    const id = text(m && m.id);
    if (!SLUG.test(id)) { problems.push(`Meaning id "${id}" is not a short name in small letters, digits and hyphens.`); continue; }
    if (seen.has(id)) problems.push(`Meaning "${id}" is listed twice.`);
    seen.add(id);
    if (!KINDS.includes(m.kind)) problems.push(`Meaning "${id}" has no kind. It is one of: ${KINDS.join(', ')}.`);
    if (!says(m.means)) problems.push(`Meaning "${id}" does not say what it is ("means"), in the words of the spec.`);
    const from = arr(m.from).filter((x) => typeof x === 'string');
    if (!from.length) problems.push(`Meaning "${id}" names no source in the spec ("from"). A meaning nobody can point to in the spec is not one of this product's.`);
    for (const x of from) if (!known.has(x)) problems.push(`Meaning "${id}" names "${x}" as its source, which the spec does not hold.`);
    // Whether it can be undone is read from the spec, never stated here.
    const undo = !from.some((x) => sit.stepOf.has(x) || [...sit.stepOf.values()].includes(x));
    meanings.push({ id, kind: m.kind, means: text(m.means), from, undo });
  }
  const covered = new Set(meanings.flatMap((m) => m.from));
  const lacking = [
    ...sit.rules.filter((id) => !covered.has(id)).map((id) => `rule ${id}, which can refuse an action`),
    ...sit.exceptions.filter((id) => !covered.has(id)).map((id) => `exception ${id}`),
    ...sit.finals.filter((id) => !covered.has(id) && !covered.has(sit.stepOf.get(id))).map((id) => `transition ${id} (step ${sit.stepOf.get(id)}), which cannot be undone`),
  ];
  if (lacking.length) problems.push(`These have no meaning, so nothing says how the product shows them: ${lacking.join('; ')}. Each is named in the "from" of a meaning.`);
  // What each person needs to read and to hit, as numbers code can hold the look to.
  const humans = arr(spec && spec.actors).filter((a) => a && a.kind === 'human').map((a) => a.id);
  const people = [];
  for (const p of arr(data.people)) {
    const actor = text(p && p.actor);
    if (!humans.includes(actor)) { problems.push(`"people" names "${actor}", who is not a person in the spec.`); continue; }
    const entry = { actor, contrast: null, target: null };
    for (const [key, low, high, what] of [['contrast', 1, 21, 'the lowest contrast between text and its background this person can read, as a ratio such as 4.5'], ['target', 1, 400, 'the smallest size of something this person must hit, in px']]) {
      const why = text(obj(p.why_not)[key]);
      if (typeof p[key] === 'number' && p[key] >= low && p[key] <= high) entry[key] = p[key];
      else if (!says(why)) problems.push(`"people" gives ${actor} no "${key}": ${what}. If it has no object for this person, say why under "why_not": { "${key}": "<the reason>" }.`);
    }
    people.push(entry);
  }
  for (const a of humans) if (!people.some((p) => p.actor === a) && !arr(data.people).some((p) => text(p && p.actor) === a)) problems.push(`"people" has no entry for ${a}. Each person who uses the product gets the numbers the look is held to: { "actor": "${a}", "contrast": <ratio>, "target": <px> }, taken from where and on what they work.`);
  const most = (key) => { const list = people.map((p) => p[key]).filter((n) => typeof n === 'number'); return list.length ? Math.max(...list) : null; };
  return { problems, meanings, people, limits: { contrast: most('contrast'), target: most('target') } };
}

// ---------- layer 6 begins in the wireframes: the marks ----------
const WEIGHTS = ['main', 'support', 'quiet'];
const MARK_KEYS = ['id', 'meaning', 'weight', 'in', 'message'];
export function readMarks(solutionDir, { meanings = [], patterns = [], spec = null, messages = [] } = {}) {
  const { data, problems, missing } = load(solutionDir, MARKS_FILE);
  const help = `${MARKS_FILE} holds { "places": [{ "id": "PL-01", "name": "<what the person calls it>", "pattern": "<a pattern of the design direction>", "states": ["<each state the place can be in>"], "marks": [{ "id": "MK-01", "meaning": "<a meaning of the design direction>", "weight": "${WEIGHTS.join(' | ')}", "in": ["<the states it shows in; left out: all>"], "message": "MSG-01" }] }] }. A mark says what a thing means. It names no component: code computes that.`;
  if (!data) return { problems: missing ? [`${problems[0]} ${help}`] : problems, places: [], marks: [] };
  const byMeaning = new Map(meanings.map((m) => [m.id, m]));
  const patternIds = new Set(patterns.map((p) => p.id));
  const messageIds = new Set(messages);
  const places = [];
  const marks = [];
  const seenPlace = new Set();
  const seenMark = new Set();
  if (!Array.isArray(data.places) || !data.places.length) problems.push(`${MARKS_FILE} lists no place. ${help}`);
  for (const pl of arr(data.places)) {
    const id = text(pl && pl.id);
    if (!/^PL-\d{2,}$/.test(id)) { problems.push(`Place id "${id}" should look like PL-01.`); continue; }
    if (seenPlace.has(id)) problems.push(`Place ${id} is listed twice.`);
    seenPlace.add(id);
    const states = arr(pl.states).map(text).filter(Boolean);
    if (!states.length) problems.push(`Place ${id} lists no state. Every place is in at least one state, and each state is opened and read when the prototype and the product are checked.`);
    for (const s of states) if (!SLUG.test(s)) problems.push(`State "${s}" of place ${id} is not a short name in small letters, digits and hyphens.`);
    if (new Set(states).size !== states.length) problems.push(`Place ${id} lists a state twice.`);
    const pattern = text(pl.pattern);
    if (!pattern) problems.push(`Place ${id} names no pattern. Each place is marked with the pattern of the design direction it follows.`);
    else if (!patternIds.has(pattern)) problems.push(`Place ${id} follows pattern "${pattern}", which the design direction does not hold. Its patterns: ${[...patternIds].join(', ') || 'none'}.`);
    const mine = [];
    for (const mk of arr(pl.marks)) {
      const mid = text(mk && mk.id);
      if (!/^MK-\d{2,}$/.test(mid)) { problems.push(`Mark id "${mid}" in place ${id} should look like MK-01.`); continue; }
      if (seenMark.has(mid)) problems.push(`Mark ${mid} is used twice. Each thing a person meets has its own mark.`);
      seenMark.add(mid);
      // A mark says what a thing means and nothing about how it looks: nobody picks.
      const beyond = Object.keys(mk).filter((k) => !MARK_KEYS.includes(k));
      if (beyond.length) problems.push(`Mark ${mid} says ${beyond.map((k) => `"${k}"`).join(', ')}. A mark holds ${MARK_KEYS.map((k) => `"${k}"`).join(', ')} and nothing else: the component and its variant are computed from the meaning by the choosing rules.`);
      const meaning = byMeaning.get(text(mk.meaning));
      if (!meaning) { problems.push(`Mark ${mid} has the meaning "${text(mk.meaning)}", which the design direction does not hold. A meaning that is lacking is added there first.`); continue; }
      const weight = mk.weight === undefined ? 'support' : mk.weight;
      if (!WEIGHTS.includes(weight)) problems.push(`Mark ${mid} has the weight "${mk.weight}". It is one of: ${WEIGHTS.join(', ')}. "main" is the one action that completes the task in this place.`);
      if (mk.weight !== undefined && meaning.kind !== 'action') problems.push(`Mark ${mid} has a weight, and its meaning "${meaning.id}" is not an action. Only an action is weighed.`);
      const shown = mk.in === undefined ? states : arr(mk.in).map(text);
      for (const s of shown) if (!states.includes(s)) problems.push(`Mark ${mid} shows in state "${s}", which place ${id} does not list.`);
      const message = text(mk.message);
      if (message && !messageIds.has(message)) problems.push(`Mark ${mid} names message "${message}", which the catalogue does not hold.`);
      const entry = { id: mid, place: id, meaning: meaning.id, kind: meaning.kind, weight, states: shown, message: message || null, undo: meaning.undo, pattern };
      mine.push(entry);
      marks.push(entry);
    }
    for (const s of states) {
      const mains = mine.filter((m) => m.kind === 'action' && m.weight === 'main' && m.states.includes(s));
      if (mains.length > 1) problems.push(`Place ${id} has ${mains.length} main actions in state "${s}" (${mains.map((m) => m.id).join(', ')}). One action completes the task in a place; the others support it.`);
    }
    places.push({ id, name: text(pl.name), pattern, states, marks: mine.map((m) => m.id) });
  }
  // Every situation of the spec has a mark where it arises.
  if (spec) {
    const sit = situations(spec);
    const shown = new Set(marks.flatMap((m) => byMeaning.get(m.meaning).from));
    const lacking = [
      ...sit.rules.filter((x) => !shown.has(x)).map((x) => `rule ${x}`),
      ...sit.exceptions.filter((x) => !shown.has(x)).map((x) => `exception ${x}`),
      ...sit.finals.filter((x) => !shown.has(x) && !shown.has(sit.stepOf.get(x))).map((x) => `transition ${x} (step ${sit.stepOf.get(x)})`),
    ];
    if (lacking.length) problems.push(`These situations of the spec have no mark, so no place shows them: ${lacking.join('; ')}. Each gets a mark, in the place where it arises, whose meaning names it.`);
  }
  return { problems, places, marks };
}

// ---------- a table of questions, first yes decides ----------
// Both tables of the system (which pattern, which component) are read the
// same way: questions in a fixed order, each with a condition code can test,
// and the first one that holds decides. A question without a condition is
// the "otherwise" and comes last.
const FACTS = {
  undo: (v) => typeof v === 'boolean',
  weight: (v) => WEIGHTS.includes(v) || (Array.isArray(v) && v.every((x) => WEIGHTS.includes(x))),
  meaning: (v) => typeof v === 'string' || (Array.isArray(v) && v.every((x) => typeof x === 'string')),
  pattern: (v) => typeof v === 'string' || (Array.isArray(v) && v.every((x) => typeof x === 'string')),
};
const holds = (cond, facts) => Object.entries(obj(cond)).every(([k, v]) => (Array.isArray(v) ? v.includes(facts[k]) : facts[k] === v));
function tableProblems(questions, { what, known, answer, where }) {
  const problems = [];
  const seen = new Set();
  let closed = false;
  arr(questions).forEach((q, i) => {
    const n = `Question ${i + 1} of ${where}`;
    if (!q || typeof q !== 'object') { problems.push(`${n} is not an object with "ask", "if" and its answer.`); return; }
    if (!says(q.ask, 8)) problems.push(`${n} has no "ask": the question in plain words, so that a person can follow why the answer was given.`);
    if (closed) problems.push(`${n} comes after a question without a condition, so it is never reached. The question without "if" is the last one.`);
    const cond = obj(q.if);
    for (const [k, v] of Object.entries(cond)) if (!FACTS[k] || !FACTS[k](v)) problems.push(`${n} tests "${k}", which code cannot answer. A condition tests: "undo" (true or false, read from the spec), "weight" (${WEIGHTS.join(', ')}), "meaning" (an id), "pattern" (the pattern of the place).`);
    const key = JSON.stringify(Object.keys(cond).sort().map((k) => [k, cond[k]]));
    if (seen.has(key)) problems.push(`${n} has the same condition as an earlier question, so one case would have two answers.`);
    seen.add(key);
    if (!Object.keys(cond).length) closed = true;
    const a = answer(q);
    if (!a) problems.push(`${n} names no ${what} as its answer.`);
    else if (!known.has(a)) problems.push(`${n} answers with ${what} "${a}", which the design system does not hold.`);
  });
  return problems;
}
const decide = (questions, facts) => { const i = arr(questions).findIndex((q) => q && holds(q.if, facts)); return i < 0 ? null : { question: i + 1, ask: text(questions[i].ask), rule: questions[i] }; };

// ---------- layer 3: foundations ----------
// Ten fixed questions. Each is answered for this product, or left out with
// the reason. The product adds its own.
export const FOUNDATIONS = [
  ['colour', 'Which colours does the product use, and what is each one for?'],
  ['typography', 'Which typefaces, sizes and weights carry the text, and what is each for?'],
  ['spacing', 'Which distances separate things, and what does each distance say about how they belong together?'],
  ['sizing', 'How large are the things a person reads, hits or scans?'],
  ['layout', 'How is a place arranged, at each width or length it can have?'],
  ['shape', 'Which outlines and corners do things have?'],
  ['elevation', 'What lies above what, and how does a person see it?'],
  ['icons', 'Which signs stand beside or in place of words, and from which one set?'],
  ['motion', 'What moves, and what does each movement tell the person?'],
  ['timing', 'How long does each kind of wait, movement and message last?'],
];
const ARRANGING = ['spacing', 'sizing', 'layout'];
export function readFoundations(solutionDir) {
  const { data, problems, missing } = load(solutionDir, FOUNDATIONS_FILE);
  const help = `${FOUNDATIONS_FILE} holds { "foundations": { ${FOUNDATIONS.map(([id]) => `"${id}": { "answer": "..." }`).slice(0, 2).join(', ')}, ... }, "own": [{ "id": "<short-name>", "question": "<a question this product raises>?", "answer": "..." }] }. A foundation with no object in this product reads { "applies": false, "why": "<the reason>" }. The ten questions:\n${FOUNDATIONS.map(([id, q]) => `    ${id}: ${q}`).join('\n')}`;
  if (!data) return { problems: missing ? [`${problems[0]} ${help}`] : problems, answered: [], left_out: [], own: [] };
  const given = obj(data.foundations);
  const answered = [];
  const leftOut = [];
  for (const [id, q] of FOUNDATIONS) {
    const a = given[id];
    if (a && typeof a === 'object' && a.applies === false) { if (says(a.why)) leftOut.push({ id, why: text(a.why) }); else problems.push(`Foundation "${id}" is left out without a reason. The user reads the reason: write "why".`); continue; }
    if (!a || !says(a.answer)) { problems.push(`Foundation "${id}" is not answered for this product. Its question: ${q} Answer it, or leave it out with { "applies": false, "why": "..." }.`); continue; }
    answered.push({ id, question: q, answer: text(a.answer) });
  }
  for (const k of Object.keys(given)) if (!FOUNDATIONS.some(([id]) => id === k)) problems.push(`"${k}" is not one of the ten foundations. A question of this product's own goes under "own".`);
  const own = [];
  for (const o of arr(data.own)) {
    const id = text(o && o.id);
    if (!SLUG.test(id) || FOUNDATIONS.some(([f]) => f === id)) { problems.push(`A foundation of the product's own needs an "id" of its own, in small letters, digits and hyphens ("${id}").`); continue; }
    if (!/\?\s*$/.test(text(o.question)) || !says(o.answer)) problems.push(`Foundation "${id}" of the product's own needs a "question" that ends with a question mark and an "answer".`);
    own.push({ id, question: text(o.question), answer: text(o.answer) });
    answered.push({ id, question: text(o.question), answer: text(o.answer), own: true });
  }
  return { problems, answered, left_out: leftOut, own };
}

// ---------- layer 4: tokens, in three groups ----------
//   primitive   the raw values, named for what they are
//   semantic    what a value is for; each points at a primitive and says in
//               four lines what it means, when to use it, when never, and
//               what it goes with
//   component   only where a component needs a value of its own; each points
//               at a semantic token
// A tokens file written before the groups existed is one flat tree of names
// and values. Its names stay, as semantic tokens; its values move to
// primitives; so everything generated from it keeps its name.
export const TIERS = ['primitive', 'semantic', 'component'];
const REF = /^\{(primitive|semantic|component)\.([^{}]+)\}$/;
const isLeafObject = (v) => v && typeof v === 'object' && !Array.isArray(v) && typeof v.value !== 'undefined' && (typeof v.value !== 'object' || v.value === null);
export const isFlatTokens = (tokens) => Boolean(tokens) && typeof tokens === 'object' && !TIERS.some((t) => t in tokens);
function leaves(tree, prefix = '', out = new Map()) {
  for (const [k, v] of Object.entries(obj(tree))) {
    const p = prefix ? `${prefix}.${k}` : k;
    if (isLeafObject(v)) out.set(p, v);
    else if (v && typeof v === 'object' && !Array.isArray(v)) leaves(v, p, out);
    else out.set(p, { value: v });
  }
  return out;
}
// Every token of a file, by tier and path, with what it points at.
export function tokenTable(tokens) {
  const table = new Map();
  if (isFlatTokens(tokens)) { for (const [p, leaf] of leaves(tokens)) table.set(`semantic.${p}`, { tier: 'semantic', path: p, value: leaf.value, flat: true }); return table; }
  for (const tier of TIERS) for (const [p, leaf] of leaves(tokens[tier])) table.set(`${tier}.${p}`, { tier, path: p, ...leaf });
  return table;
}
export const refOf = (value) => { const m = REF.exec(typeof value === 'string' ? value.trim() : ''); return m ? `${m[1]}.${m[2]}` : null; };
// The raw value a token ends at, or null when the chain breaks.
export function resolveToken(table, key, seen = new Set()) {
  const t = table.get(key);
  if (!t || seen.has(key)) return null;
  const next = refOf(t.value);
  if (!next) return t.tier === 'primitive' || t.flat ? t.value : null;
  seen.add(key);
  return resolveToken(table, next, seen);
}
export const resolveRef = (table, value) => { const key = refOf(value); return key ? resolveToken(table, key) : null; };
// The flat tree of an older file, in three groups, with the same names.
export function migrateTokens(flat) {
  const primitive = {};
  const semantic = {};
  const put = (tree, p, v) => { const keys = p.split('.'); let at = tree; keys.slice(0, -1).forEach((k) => { at = at[k] = obj(at[k]); }); at[keys[keys.length - 1]] = v; };
  for (const [p, leaf] of leaves(flat)) { put(primitive, p, leaf.value); put(semantic, p, { value: `{primitive.${p}}`, foundation: '', means: '', use_when: '', never_when: '', goes_with: [] }); }
  return { primitive, semantic, component: {} };
}
// What a comparison of two versions reads: each name with the value it ends
// at. A semantic token keeps the name it had in a flat file.
export function tokenValues(tokens) {
  const table = tokenTable(tokens || {});
  const out = new Map();
  for (const [key, t] of table) out.set(t.tier === 'semantic' ? t.path : key, JSON.stringify(resolveToken(table, key)));
  return out;
}

// Colours and sizes, as far as the checks need to read them.
export function parseColour(value) {
  const v = String(value ?? '').trim().toLowerCase();
  let m = /^#([0-9a-f]{3,8})$/.exec(v);
  if (m) {
    const h = m[1];
    if (h.length === 3 || h.length === 4) return [0, 1, 2].map((i) => parseInt(h[i] + h[i], 16));
    if (h.length === 6 || h.length === 8) return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
    return null;
  }
  m = /^rgba?\(\s*(\d+(?:\.\d+)?)[\s,]+(\d+(?:\.\d+)?)[\s,]+(\d+(?:\.\d+)?)(?:[\s,/]+[\d.]+%?)?\s*\)$/.exec(v);
  return m ? [1, 2, 3].map((i) => Math.round(Number(m[i]))) : null;
}
export function contrast(a, b) {
  const lum = (rgb) => { const [r, g, b2] = rgb.map((c) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b2; };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
export function parsePx(value) {
  if (typeof value === 'number') return value;
  const m = /^(-?\d*\.?\d+)(px|rem|em)?$/.exec(String(value ?? '').trim());
  return m ? Number(m[1]) * (m[2] === 'rem' || m[2] === 'em' ? 16 : 1) : null;
}

// `inherited` names the tokens of the published version this copy started
// from: another product may use what this one does not.
export function readTokens(solutionDir, { foundations = null, meanings = null, limits = {}, inherited = new Set() } = {}) {
  const { data, problems, missing } = load(solutionDir, TOKENS_FILE);
  const help = `${TOKENS_FILE} holds three groups: { "primitive": { "<name>": "<a raw value>" }, "semantic": { "<name>": { "value": "{primitive.<name>}", "foundation": "<which foundation it belongs to>", "means": "...", "use_when": "...", "never_when": "...", "goes_with": ["<another semantic token>"], "for": ["<a meaning>"] } }, "component": { "<component>": { "<name>": { "value": "{semantic.<name>}" } } } }.`;
  if (!data) return { problems: missing ? [`${problems[0]} ${help}`] : problems, table: new Map(), tokens: {} };
  if (isFlatTokens(data)) return { problems: [`${TOKENS_FILE} is still one flat list of names and values, from before tokens had three groups. Run "begin" for this stage: the orchestrator moves every value to a primitive and keeps every name as a semantic token, so nothing generated from them changes its name. The Head of Design then writes what each one means. ${help}`], table: tokenTable(data), tokens: data, flat: true };
  const table = tokenTable(data);
  const used = new Set();
  for (const [key, t] of table) {
    const target = refOf(t.value);
    if (t.tier === 'primitive') {
      if (target || (typeof t.value !== 'string' && typeof t.value !== 'number') || String(t.value).trim() === '') problems.push(`Primitive token ${t.path} must be a raw value (a colour, a size, a duration, a typeface), not a pointer and not empty.`);
      continue;
    }
    if (!target) { problems.push(`${t.tier === 'semantic' ? 'Semantic' : 'Component'} token ${t.path} holds the raw value ${JSON.stringify(t.value)}. A raw value lives in a primitive; this token points at one: "{${t.tier === 'semantic' ? 'primitive' : 'semantic'}.<name>}".`); continue; }
    if (!table.has(target)) { problems.push(`Token ${key} points at ${target}, which does not exist.`); continue; }
    if (t.tier === 'component' && target.startsWith('primitive.')) problems.push(`Component token ${t.path} points straight at a primitive (${target}). A component takes its values from semantic tokens, so that what a value is for is always said.`);
    if (t.tier === 'semantic' && target.startsWith('component.')) problems.push(`Semantic token ${t.path} points at a component token (${target}). The order is primitive, semantic, component.`);
    if (resolveToken(table, key) === null) problems.push(`Token ${key} ends nowhere: its chain of pointers loops or breaks.`);
    used.add(target);
  }
  const answered = foundations ? new Set(foundations.answered.map((f) => f.id)) : null;
  const serves = new Map();
  for (const [key, t] of table) {
    if (t.tier !== 'semantic') continue;
    for (const [line, what] of [['means', 'what it means'], ['use_when', 'when to use it'], ['never_when', 'when never to use it']]) if (!says(t[line], 12)) problems.push(`Semantic token ${t.path} does not say ${what} ("${line}").`);
    if (!Array.isArray(t.goes_with)) problems.push(`Semantic token ${t.path} does not say what it goes with ("goes_with": a list of semantic tokens, empty when it stands alone).`);
    for (const g of arr(t.goes_with)) if (!table.has(`semantic.${g}`)) problems.push(`Semantic token ${t.path} goes with "${g}", which is not a semantic token.`);
    const f = text(t.foundation);
    if (!f) problems.push(`Semantic token ${t.path} names no foundation ("foundation"): the one of the ten, or of the product's own, that it belongs to.`);
    else if (answered && !answered.has(f)) problems.push(`Semantic token ${t.path} belongs to foundation "${f}", which this product does not answer (it is left out, or not one of its foundations).`);
    for (const m of arr(t.for)) { if (!serves.has(m)) serves.set(m, []); serves.get(m).push(t.path); }
    // A colour and what it stands on must be readable by everyone who uses the product.
    if (limits.contrast && f === 'colour') for (const g of arr(t.goes_with)) {
      const other = table.get(`semantic.${g}`);
      if (!other || text(other.foundation) !== 'colour') continue;
      const [a, b] = [parseColour(resolveToken(table, key)), parseColour(resolveToken(table, `semantic.${g}`))];
      if (!a || !b) { problems.push(`The contrast of ${t.path} against ${g} cannot be computed: write the primitives they end at as #rrggbb or rgb(r, g, b).`); continue; }
      const c = contrast(a, b);
      if (c < limits.contrast) problems.push(`${t.path} against ${g} has a contrast of ${c.toFixed(2)} to 1. The design direction sets ${limits.contrast} to 1 as the lowest a person who uses this product can read.`);
    }
  }
  for (const [key, t] of table) if (t.tier === 'primitive' && !used.has(key) && !inherited.has(key)) problems.push(`Primitive token ${t.path} is used by no semantic token. A value nothing uses is taken out.`);
  // A meaning of another product of the workspace may stand under "for": only
  // this product's meanings are held to one token each.
  if (meanings) {
    for (const m of meanings) {
      const list = serves.get(m.id) || [];
      if (!list.length) problems.push(`The meaning "${m.id}" has no semantic token. One semantic token names it under "for".`);
      else if (list.length > 1) problems.push(`The meaning "${m.id}" has ${list.length} semantic tokens (${list.join(', ')}). Each meaning has one, so that it looks the same wherever it shows.`);
    }
  }
  return { problems, table, tokens: data, used };
}

// ---------- layer 5: components and the choosing rules ----------
// Which words a component definition may use for a value depends on how the
// product is read when it runs: a page in a browser, a terminal, or speech.
export const READ_AS = ['browser', 'terminal', 'speech'];
export const PROPERTIES = {
  terminal: ['fg', 'bg', 'bold', 'dim', 'italic', 'underline', 'inverse'],
  speech: ['voice', 'rate', 'pitch', 'volume', 'emphasis', 'pause'],
};
// The component list (step 3): everything the wireframes mark, nothing extra.
export function readComponentList(solutionDir, { meanings = [], marks = [], inherited = new Set() } = {}) {
  const { data, problems, missing } = load(solutionDir, COMPONENTS_FILE);
  const help = `${COMPONENTS_FILE} holds { "components": [{ "id": "<short-name>", "purpose": "<what it is for>", "serves": ["<a meaning the wireframes mark>"], "acts": true }] }. A component that only arranges others says so instead of serving a meaning: "arranges": "<what it arranges>".`;
  if (!data) return { problems: missing ? [`${problems[0]} ${help}`] : problems, components: [] };
  const marked = new Set(marks.map((m) => m.meaning));
  const components = [];
  const seen = new Set();
  if (!Array.isArray(data.components) || !data.components.length) problems.push(`${COMPONENTS_FILE} lists no component. ${help}`);
  for (const c of arr(data.components)) {
    const id = text(c && c.id);
    if (!SLUG.test(id)) { problems.push(`Component id "${id}" is not a short name in small letters, digits and hyphens.`); continue; }
    if (seen.has(id)) problems.push(`Component "${id}" is listed twice. Each component exists once.`);
    seen.add(id);
    if (!says(c.purpose)) problems.push(`Component "${id}" does not say what it is for ("purpose").`);
    const serves = arr(c.serves).map(text).filter(Boolean);
    const arranges = text(c.arranges);
    // A component the published design system already holds may serve another product.
    if (!serves.some((m) => marked.has(m)) && !says(arranges, 8) && !inherited.has(`ds:${id}`)) problems.push(`Component "${id}" serves no meaning the wireframes mark, so nothing in this product uses it. It is taken out, or it says what it arranges ("arranges").`);
    components.push({ ...c, id, serves, arranges, acts: c.acts === true });
  }
  const served = new Set(components.flatMap((c) => c.serves));
  const lacking = [...marked].filter((m) => !served.has(m));
  if (lacking.length) problems.push(`The wireframes mark these meanings, and no component serves them: ${lacking.join(', ')}.`);
  return { problems, components };
}
// The digest of the list alone, so that step 3 stays locked while step 6
// fills the same file in.
export const componentListDigest = (components) => digestOf(components.map((c) => [c.id, text(c.purpose), c.serves, c.arranges, c.acts]));

const DEFAULT_STATE = 'default';
// The whole definition (step 6): variants named by meaning, states, parts,
// and for each part the token each value comes from.
export function readComponents(solutionDir, { meanings = [], marks = [], table = new Map(), limits = {}, readAs = 'browser', inherited = new Set() } = {}) {
  const list = readComponentList(solutionDir, { meanings, marks, inherited });
  const problems = [...list.problems];
  const usedTokens = new Set();
  const components = [];
  for (const c of list.components) {
    const where = `Component "${c.id}"`;
    const variants = arr(c.variants).map((v) => ({ id: text(v && v.id), means: text(v && v.means), one_per_place: Boolean(v && v.one_per_place) }));
    if (!variants.length) problems.push(`${where} has no variant. It has at least one, named for what it means ("variants": [{ "id": "primary", "means": "the one action that completes the task in this place" }]), never for how it looks.`);
    for (const v of variants) {
      if (!SLUG.test(v.id)) problems.push(`${where} has a variant with the id "${v.id}", which is not a short name.`);
      if (!says(v.means, 12)) problems.push(`${where}, variant "${v.id}", does not say what it means ("means").`);
    }
    const states = arr(c.states).map(text).filter(Boolean);
    if (!states.includes(DEFAULT_STATE)) problems.push(`${where} lists no state "${DEFAULT_STATE}". Its states are listed, the state it rests in first ("states": ["${DEFAULT_STATE}", ...]).`);
    const parts = arr(c.parts).map((p) => ({ id: text(p && p.id), element: text(p && p.element) }));
    if (!parts.length) problems.push(`${where} lists no part. It has at least its "root" ("parts": [{ "id": "root" }]).`);
    else if (parts[0].id !== 'root') problems.push(`${where}: its first part is "root", the element that carries the component.`);
    const values = [];
    for (const v of arr(c.values)) {
      const part = text(v && v.part) || 'root';
      const variant = text(v && v.variant) || '*';
      const state = text(v && v.state) || '*';
      const property = text(v && v.property);
      const key = refOf(v && v.token);
      const at = `${where}, ${part} ${property || '(no property)'}${variant !== '*' ? ` in variant ${variant}` : ''}${state !== '*' ? ` in state ${state}` : ''}`;
      if (!parts.some((p) => p.id === part)) problems.push(`${at}: the part "${part}" is not one of its parts.`);
      if (variant !== '*' && !variants.some((x) => x.id === variant)) problems.push(`${at}: the variant "${variant}" is not one of its variants.`);
      if (state !== '*' && !states.includes(state)) problems.push(`${at}: the state "${state}" is not one of its states.`);
      if (!property) problems.push(`${at}: it names no property.`);
      else if (PROPERTIES[readAs] && !PROPERTIES[readAs].includes(property)) problems.push(`${at}: "${property}" is not something a ${readAs === 'terminal' ? 'terminal shows' : 'voice has'}. The properties: ${PROPERTIES[readAs].join(', ')}.`);
      if (!key) { problems.push(`${at}: its value is ${JSON.stringify(v && v.token)}, not a token. Every value of a component is "{semantic.<name>}" or "{component.<name>}".`); continue; }
      if (key.startsWith('primitive.')) problems.push(`${at}: it uses the primitive ${key} directly. A component takes its values from semantic tokens.`);
      else if (!table.has(key)) problems.push(`${at}: the token ${key} does not exist.`);
      else { usedTokens.add(key); values.push({ part, variant, state, property, token: key }); }
    }
    for (const p of parts) if (!values.some((v) => v.part === p.id)) problems.push(`${where}: its part "${p.id}" takes no value from a token, so nothing says how it looks.`);
    // Something a person must hit is as large as the design direction says.
    let target = null;
    if (c.acts && readAs === 'browser') {
      const key = refOf(c.target);
      if (!key || !table.has(key) || key.startsWith('primitive.')) problems.push(`${where} is something a person acts on, and names no size to hit ("target": "{semantic.<a size token>}").`);
      else {
        usedTokens.add(key);
        target = key;
        const px = parsePx(resolveToken(table, key));
        if (px === null) problems.push(`${where}: its target ${key} does not end at a size in px or rem.`);
        else if (limits.target && px < limits.target) problems.push(`${where}: its target is ${px}px. The design direction sets ${limits.target}px as the smallest thing a person who uses this product can hit.`);
      }
    }
    const def = { id: c.id, purpose: text(c.purpose), serves: c.serves, arranges: c.arranges, acts: c.acts, element: text(c.element), variants, states, parts, values, target };
    // Text on its background, in every variant and state, is readable.
    if (limits.contrast) {
      const [fg, bg] = readAs === 'terminal' ? ['fg', 'bg'] : ['color', 'background-color'];
      for (const p of parts) for (const v of variants.length ? variants : [{ id: '*' }]) for (const s of states.length ? states : [DEFAULT_STATE]) {
        const [a, b] = [valueOf(def, p.id, v.id, s, fg), valueOf(def, p.id, v.id, s, bg) || valueOf(def, 'root', v.id, s, bg)];
        const [ca, cb] = [a && parseColour(resolveToken(table, a)), b && parseColour(resolveToken(table, b))];
        if (!ca || !cb) continue;
        const ratio = contrast(ca, cb);
        if (ratio < limits.contrast) problems.push(`${where}, part ${p.id}, variant ${v.id}, state ${s}: its text against its background has a contrast of ${ratio.toFixed(2)} to 1, below the ${limits.contrast} to 1 the design direction sets.`);
      }
    }
    components.push(def);
  }
  return { problems: [...new Set(problems)], components, usedTokens };
}
// The token a part takes a property from, in one variant and state. The most
// exact line wins: variant and state, then state, then variant, then neither.
export function valueOf(def, part, variant, state, property) {
  const lines = def.values.filter((v) => v.part === part && v.property === property);
  const pick = (v, s) => lines.find((l) => l.variant === v && l.state === s);
  const hit = pick(variant, state) || pick('*', state) || pick(variant, '*') || pick('*', '*') || (state !== DEFAULT_STATE ? pick(variant, DEFAULT_STATE) || pick('*', DEFAULT_STATE) : null);
  return hit ? hit.token : null;
}
// Every property a part has a value for, in one variant and state.
export function valuesOf(def, part, variant, state) {
  const out = {};
  for (const property of new Set(def.values.filter((v) => v.part === part).map((v) => v.property))) { const t = valueOf(def, part, variant, state, property); if (t) out[property] = t; }
  return out;
}

export function readChoosing(solutionDir, { components = [], patterns = [] } = {}) {
  const { data, problems, missing } = load(solutionDir, CHOOSING_FILE);
  const help = `${CHOOSING_FILE} holds { "families": [{ "kind": "${KINDS.join(' | ')}", "questions": [{ "ask": "Can it never be undone?", "if": { "undo": false }, "then": { "component": "<id>", "variant": "<id>" } }, { "ask": "Otherwise", "then": { "component": "<id>", "variant": "<id>" } }] }] }. The questions of a family are asked in order, and the first one that holds decides.`;
  if (!data) return { problems: missing ? [`${problems[0]} ${help}`] : problems, families: new Map() };
  const byId = new Map(components.map((c) => [c.id, c]));
  const families = new Map();
  for (const f of arr(data.families)) {
    const kind = text(f && f.kind);
    if (!KINDS.includes(kind)) { problems.push(`A family of ${CHOOSING_FILE} is for "${kind}". A family is for one kind of meaning: ${KINDS.join(', ')}.`); continue; }
    if (families.has(kind)) { problems.push(`${CHOOSING_FILE} has two families for "${kind}", so a mark would have two answers. Each kind has one.`); continue; }
    const questions = arr(f.questions);
    problems.push(...tableProblems(questions, { what: 'component', known: new Set(byId.keys()), answer: (q) => text(obj(q && q.then).component), where: `the family "${kind}"` }));
    questions.forEach((q, i) => {
      const then = obj(q && q.then);
      const c = byId.get(text(then.component));
      if (c && !c.variants.some((v) => v.id === text(then.variant))) problems.push(`Question ${i + 1} of the family "${kind}" answers with variant "${text(then.variant)}" of "${c.id}", which that component does not have.`);
      for (const [k, v] of Object.entries(obj(q && q.if))) {
        // A meaning may be another product's; a pattern is the design system's own.
        if (k === 'pattern') for (const x of [v].flat()) if (!patterns.some((p) => p.id === x)) problems.push(`Question ${i + 1} of the family "${kind}" tests pattern "${x}", which the design direction does not hold.`);
      }
    });
    families.set(kind, questions);
  }
  return { problems, families };
}

// Turns every mark into one component and one variant. Refuses a mark that
// gets no answer, an answer that does not serve the mark's meaning, and two
// things in one place that both claim to be the only one.
export function resolveChoices({ marks, places, families, components, patterns = { choose: [] } }) {
  const problems = [];
  const byId = new Map(components.map((c) => [c.id, c]));
  const choices = [];
  for (const m of marks) {
    const facts = { undo: m.undo, weight: m.weight, meaning: m.meaning, pattern: m.pattern };
    const questions = families.get(m.kind);
    const hit = questions ? decide(questions, facts) : null;
    if (!hit) { problems.push(`Mark ${m.id} (${m.kind} "${m.meaning}", ${m.undo ? 'can be undone' : 'cannot be undone'}${m.kind === 'action' ? `, weight ${m.weight}` : ''}, in a place that follows "${m.pattern}") gets no answer from the choosing rules${questions ? '' : `: they have no family for "${m.kind}"`}. The Head of Design adds the question that decides it, or the component it lacks.`); continue; }
    const then = obj(hit.rule.then);
    const c = byId.get(text(then.component));
    if (!c) continue; // told by the table's own check
    if (!c.serves.includes(m.meaning)) problems.push(`Mark ${m.id} means "${m.meaning}", and question ${hit.question} of the family "${m.kind}" sends it to "${c.id}", which does not serve that meaning (it serves: ${c.serves.join(', ') || 'none'}).`);
    const way = m.kind === 'action' && arr(patterns.choose).length ? decide(patterns.choose, facts) : null;
    if (m.kind === 'action' && arr(patterns.choose).length && !way) problems.push(`Mark ${m.id} (action "${m.meaning}", ${m.undo ? 'can be undone' : 'cannot be undone'}) gets no answer from the questions that choose how an action is carried out (${PATTERNS_FILE}, "choose").`);
    choices.push({ mark: m.id, place: m.place, states: m.states, meaning: m.meaning, kind: m.kind, component: c.id, variant: text(then.variant), question: hit.question, ask: hit.ask, carried_out_by: way ? text(way.rule.pattern) : null, message: m.message });
  }
  for (const pl of places) for (const s of pl.states) {
    const here = choices.filter((c) => c.place === pl.id && c.states.includes(s));
    const only = here.filter((c) => { const v = (byId.get(c.component) || { variants: [] }).variants.find((x) => x.id === c.variant); return v && v.one_per_place; });
    const groups = new Map();
    for (const c of only) { const k = `${c.component}/${c.variant}`; groups.set(k, [...(groups.get(k) || []), c.mark]); }
    for (const [k, list] of groups) if (list.length > 1) problems.push(`Place ${pl.id}, state "${s}", has ${list.length} things that resolve to ${k} (${list.join(', ')}), and that variant shows once in a place.`);
  }
  return { problems, choices };
}

// ---------- the model of one solution, read whole ----------
// Each part is read only when its file is there, so that a product whose
// earlier phases were confirmed before this model existed still reads.
export function readModel(solutionDir, spec, { messages = [], readAs = 'browser', inherited = new Set() } = {}) {
  const model = { problems: [], readAs };
  const take = (name, result) => { model[name] = result; model.problems.push(...result.problems); return result; };
  model.hasMeanings = has(solutionDir, MEANINGS_FILE);
  model.hasMarks = has(solutionDir, MARKS_FILE);
  const patterns = has(solutionDir, PATTERNS_FILE) ? take('patterns', readPatterns(solutionDir)) : (model.patterns = { problems: [], patterns: [], choose: [] });
  const meanings = model.hasMeanings ? take('meanings', readMeanings(solutionDir, spec)) : (model.meanings = { problems: [], meanings: [], people: [], limits: {} });
  const marks = model.hasMarks ? take('marks', readMarks(solutionDir, { meanings: meanings.meanings, patterns: patterns.patterns, spec, messages })) : (model.marks = { problems: [], places: [], marks: [] });
  if (has(solutionDir, FOUNDATIONS_FILE)) take('foundations', readFoundations(solutionDir));
  const tokens = has(solutionDir, TOKENS_FILE) ? take('tokens', readTokens(solutionDir, { foundations: model.foundations || null, meanings: model.hasMeanings ? meanings.meanings : null, limits: meanings.limits, inherited })) : (model.tokens = { problems: [], table: new Map(), tokens: {} });
  if (has(solutionDir, COMPONENTS_FILE) && has(solutionDir, CHOOSING_FILE)) {
    const comps = take('components', readComponents(solutionDir, { meanings: meanings.meanings, marks: marks.marks, table: tokens.table, limits: meanings.limits, readAs, inherited }));
    const choosing = take('choosing', readChoosing(solutionDir, { components: comps.components, patterns: patterns.patterns }));
    take('choices', resolveChoices({ marks: marks.marks, places: marks.places, families: choosing.families, components: comps.components, patterns }));
    // A token nothing uses is taken out: a component, a meaning, or the
    // arranging of places must use it.
    const unused = [];
    for (const [key, t] of tokens.table) {
      if (t.tier === 'primitive' || t.flat || inherited.has(key)) continue;
      const pointedAt = [...tokens.table.values()].some((o) => refOf(o.value) === key);
      const arranging = t.tier === 'semantic' && ARRANGING.includes(text(t.foundation));
      if (!comps.usedTokens.has(key) && !pointedAt && !arranging && !(t.tier === 'semantic' && arr(t.for).length)) unused.push(key);
    }
    if (unused.length) { const p = `These tokens are used by no component, serve no meaning and arrange nothing: ${unused.join(', ')}. A token nothing uses is taken out.`; model.tokens.unused = unused; model.problems.push(p); model.choices.problems.push(p); }
  }
  return model;
}
// What the resolved choices were made from. A hand-in is checked against
// choices that were computed from the files as they stand.
export const choicesDigest = (solutionDir) => digestOf([MARKS_FILE, MEANINGS_FILE, PATTERNS_FILE, COMPONENTS_FILE, CHOOSING_FILE].map((rel) => fileDigest(solutionDir, rel)));
export function choicesContent(solutionDir, choices) {
  return JSON.stringify({ _note: 'Written by atelier from the marks of the wireframes and the choosing rules of the design system. Nobody edits it: change a mark or a rule, and it is computed again.', made_from: choicesDigest(solutionDir), choices }, null, 2) + '\n';
}

// ---------- the six steps ----------
// The design system is built in six steps. Each is handed in, checked by
// code and by the Design QA Analyst, and confirmed by the Product Manager
// before the next one opens.
export const STEPS = [
  { n: 1, id: 'principles', stage: 'design-direction', title: 'Principles', files: [PRINCIPLES_FILE], needs: [], guide: 'step-1-principles.md' },
  { n: 2, id: 'interaction', stage: 'design-direction', title: 'Interaction and content', files: [PATTERNS_FILE, `${RULES_DIR}/content-guide.md`, MEANINGS_FILE, 'design/direction/messages.json'], needs: [1], guide: 'step-2-interaction-and-content.md' },
  { n: 3, id: 'component-list', stage: 'visual-system', title: 'Component list', files: [COMPONENTS_FILE], needs: [], guide: 'step-3-component-list.md' },
  { n: 4, id: 'foundations', stage: 'visual-system', title: 'Foundations', files: [FOUNDATIONS_FILE], needs: [], guide: 'step-4-foundations.md' },
  { n: 5, id: 'tokens', stage: 'visual-system', title: 'Tokens', files: [TOKENS_FILE], needs: [4], guide: 'step-5-tokens.md' },
  { n: 6, id: 'components', stage: 'visual-system', title: 'Components and choosing rules', files: [COMPONENTS_FILE, CHOOSING_FILE], needs: [3, 5], guide: 'step-6-components-and-choosing-rules.md' },
];
export const stepsOf = (stageId) => STEPS.filter((s) => s.stage === stageId);
export const stepByKey = (key) => STEPS.find((s) => String(s.n) === String(key) || s.id === key) || null;

// What a step checks, by code. Returns the problems and the fingerprint of
// what the step holds.
export function checkStep(solutionDir, spec, step, { messages = [], readAs = 'browser', hasMarks = true, inherited = new Set() } = {}) {
  const problems = [];
  let digest;
  if (step.n === 1) {
    problems.push(...readPrinciples(solutionDir).problems);
    digest = digestOf(step.files.map((f) => fileDigest(solutionDir, f)));
  } else if (step.n === 2) {
    const patterns = readPatterns(solutionDir);
    const meanings = readMeanings(solutionDir, spec);
    problems.push(...patterns.problems, ...meanings.problems);
    if (!has(solutionDir, `${RULES_DIR}/content-guide.md`)) problems.push(`${RULES_DIR}/content-guide.md is missing: what the product calls each thing, in which voice and languages.`);
    // An action is carried out one way: code must be able to tell which.
    if (patterns.choose.length) for (const m of meanings.meanings.filter((x) => x.kind === 'action')) if (!decide(patterns.choose, { undo: m.undo, meaning: m.id })) problems.push(`The action "${m.id}" (${m.undo ? 'can be undone' : 'cannot be undone'}) gets no answer from the questions that choose how an action is carried out (${PATTERNS_FILE}, "choose").`);
    digest = digestOf(step.files.map((f) => fileDigest(solutionDir, f)));
  } else if (step.n === 3) {
    const meanings = readMeanings(solutionDir, spec);
    const marks = hasMarks ? readMarks(solutionDir, { meanings: meanings.meanings, patterns: readPatterns(solutionDir).patterns, spec, messages }) : { marks: [], problems: [] };
    const list = readComponentList(solutionDir, { meanings: meanings.meanings, marks: marks.marks, inherited });
    problems.push(...list.problems);
    digest = componentListDigest(list.components);
  } else if (step.n === 4) {
    problems.push(...readFoundations(solutionDir).problems);
    digest = digestOf(step.files.map((f) => fileDigest(solutionDir, f)));
  } else if (step.n === 5) {
    const meanings = has(solutionDir, MEANINGS_FILE) ? readMeanings(solutionDir, spec) : null;
    problems.push(...readTokens(solutionDir, { foundations: readFoundations(solutionDir), meanings: meanings ? meanings.meanings : null, limits: meanings ? meanings.limits : {}, inherited }).problems);
    digest = digestOf(step.files.map((f) => fileDigest(solutionDir, f)));
  } else {
    const model = readModel(solutionDir, spec, { messages, readAs, inherited });
    for (const part of ['components', 'choosing', 'choices']) problems.push(...(model[part] ? model[part].problems : [`${part === 'choices' ? CHOICES_FILE : part === 'components' ? COMPONENTS_FILE : CHOOSING_FILE} cannot be made: ${COMPONENTS_FILE} or ${CHOOSING_FILE} is missing.`]));
    digest = digestOf(step.files.map((f) => fileDigest(solutionDir, f)));
  }
  return { problems: [...new Set(problems)], digest };
}

// ---------- what code generates from the model ----------
const cssName = (key) => { const [tier, ...rest] = key.split('.'); const name = rest.join('-').toLowerCase().replace(/[^a-z0-9]+/g, '-'); return tier === 'semantic' ? `--${name}` : `--${tier}-${name}`; };
export const tokenVar = (key) => `var(${cssName(key)})`;
// Every name code generates for a token, with whether a place may use it
// directly: only the tokens that arrange (spacing, sizing, layout) may.
export function tokenNames(tokens) {
  const out = new Map();
  for (const [key, t] of tokenTable(tokens || {})) out.set(cssName(key), { key, tier: t.tier, arranging: t.tier === 'semantic' && ARRANGING.includes(text(t.foundation)) });
  return out;
}
export function tokensCss(tokens, note) {
  const table = tokenTable(tokens);
  const lines = [];
  for (const [key, t] of table) { const target = refOf(t.value); lines.push(`  ${cssName(key)}: ${target ? tokenVar(target) : t.value};`); }
  return `/* ${note} */\n:root {\n${lines.join('\n')}\n}\n`;
}
// The same tokens for code that reads data: every name with the value it ends at.
export function tokensJson(tokens, note) {
  const table = tokenTable(tokens);
  const out = { _note: note };
  const put = (tree, p, v) => { const keys = p.split('.'); let at = tree; keys.slice(0, -1).forEach((k) => { at = at[k] = obj(at[k]); }); at[keys[keys.length - 1]] = v; };
  for (const [key, t] of table) put(out, t.tier === 'semantic' ? t.path : key, resolveToken(table, key));
  return JSON.stringify(out, null, 2) + '\n';
}

// How a state of a component shows in a page.
const STATE_SELECTOR = { default: '', hover: ':hover', focus: ':focus-visible', active: ':active', disabled: ':is(:disabled,[aria-disabled="true"])' };
export const PSEUDO_STATES = { hover: 'hover', focus: 'focus-visible', active: 'active' };
const stateSelector = (s) => (s in STATE_SELECTOR ? STATE_SELECTOR[s] : `[data-state~="${s}"]`);
// A page that shows a component without anybody touching it holds the states
// a pointer or a keyboard brings (data-held).
const heldSelector = (s) => (s in PSEUDO_STATES ? `:is(${STATE_SELECTOR[s]},[data-held="${s}"])` : stateSelector(s));
// The style sheet of the components, for a product read in a browser. An
// element says which component it is (data-ds), which variant (data-variant)
// and which part (data-part); it takes every look value from here.
export function componentsCss(components, note, { held = false } = {}) {
  const inState = held ? heldSelector : stateSelector;
  const out = [`/* ${note} */`];
  for (const c of components) {
    const rank = (v) => (v.variant !== '*' ? 1 : 0) + (v.state !== '*' && v.state !== DEFAULT_STATE ? 2 : 0);
    const groups = new Map();
    for (const v of [...c.values].sort((a, b) => rank(a) - rank(b))) {
      const root = `[data-ds="${c.id}"]${v.variant !== '*' ? `[data-variant="${v.variant}"]` : ''}${v.state !== '*' ? inState(v.state) : ''}`;
      const sel = v.part === 'root' ? root : `${root} [data-part="${v.part}"]`;
      groups.set(sel, [...(groups.get(sel) || []), `  ${v.property}: ${tokenVar(v.token)};`]);
    }
    if (c.target) { const sel = `[data-ds="${c.id}"]`; groups.set(sel, [...(groups.get(sel) || []), `  min-height: ${tokenVar(c.target)};`, `  min-width: ${tokenVar(c.target)};`]); }
    for (const [sel, lines] of groups) out.push(`${sel} {\n${lines.join('\n')}\n}`);
  }
  return `${out.join('\n')}\n`;
}
// One component as a page shows it: in one variant, held in one state. An
// element that means something only inside another (a table cell, an option)
// is shown as a plain box, because its styles come from its markers.
const escapeHtml = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const STANDS_ALONE = /^(a|article|aside|blockquote|button|code|div|em|figure|footer|h[1-6]|header|input|label|li|nav|ol|p|pre|section|small|span|strong|textarea|ul)$/;
export function specimen(c, variant, state = DEFAULT_STATE) {
  const words = (id) => { const t = String(id).replace(/-+/g, ' '); return escapeHtml(t.charAt(0).toUpperCase() + t.slice(1)); };
  const tagFor = (element, usual) => { const t = String(element || '').toLowerCase(); return STANDS_ALONE.test(t) ? t : usual; };
  const inner = c.parts.slice(1);
  let tag = tagFor(c.element, 'div');
  if (inner.length && /^(p|h[1-6]|input|textarea)$/.test(tag)) tag = 'div';
  const shown = state === DEFAULT_STATE ? '' : state in PSEUDO_STATES ? ` data-held="${state}"` : state === 'disabled' ? ' aria-disabled="true"' : ` data-state="${escapeHtml(state)}"`;
  const at = `data-ds="${escapeHtml(c.id)}" data-variant="${escapeHtml(variant.id)}"${shown}${tag === 'button' ? ' type="button"' : ''}`;
  if (tag === 'input') return `<input ${at} value="${words(variant.id)}" aria-label="${words(variant.id)}">`;
  const parts = inner.map((p) => { const t = tagFor(p.element, 'span'); const own = `data-part="${escapeHtml(p.id)}"`; return t === 'input' ? `<input ${own} value="${words(p.id)}" aria-label="${words(p.id)}">` : `<${t} ${own}>${words(p.id)}</${t}>`; });
  return `<${tag} ${at}>${parts.length ? parts.join(' ') : words(variant.id)}</${tag}>`;
}
// One page that shows every component in every variant and state, made from
// the same files as everything else.
export function previewHtml({ name, components, tokens, note }) {
  const rows = components.map((c) => `<section><h2>${escapeHtml(c.id)}</h2><p>${escapeHtml(c.purpose)}</p>${c.variants.map((v) => c.states.map((s) => `<figure>${specimen(c, v, s)}<figcaption>${escapeHtml(v.id)}, ${escapeHtml(s)}: ${escapeHtml(v.means)}</figcaption></figure>`).join('\n')).join('\n')}</section>`).join('\n');
  return `<!doctype html>\n<!-- ${note} -->\n<html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(name)}: design system</title>\n<style>\n${tokensCss(tokens, note)}\n${componentsCss(components, note, { held: true })}\nbody{font-family:system-ui,sans-serif;margin:2rem}section{margin:0 0 2rem}figure{display:inline-block;margin:0 1.5rem 1rem 0;vertical-align:top}figcaption{font-size:.8rem;margin-top:.4rem;max-width:18rem}\n</style></head><body>\n<h1>${escapeHtml(name)}: every component, in every variant and state</h1>\n${rows}\n</body></html>\n`;
}

// ---------- exceptions, proven by code ----------
// Two kinds of look value do not come from the design system, and code
// proves each: a value the person supplies as data (the entry names the
// attribute of the spec that holds it), and content embedded from someone
// else (the entry names the outside service, which the architecture lists).
export function readExceptions(solutionDir, spec) {
  if (!has(solutionDir, EXCEPTIONS_FILE)) return { problems: [], data: [], embedded: [] };
  const { data, problems } = load(solutionDir, EXCEPTIONS_FILE);
  const out = { problems, data: [], embedded: [] };
  if (!data) return out;
  const attributes = new Set(arr(spec && spec.entities).flatMap((e) => arr(e.attributes).map((a) => `${e.id}.${a.name}`)));
  for (const x of arr(data.exceptions)) {
    if (x && x.kind === 'data') {
      const attribute = text(x.attribute);
      if (!attributes.has(attribute)) problems.push(`${EXCEPTIONS_FILE}: "${attribute}" is not an attribute of the spec. A value the person supplies names the attribute that holds it, as <entity id>.<attribute name>, for example ${[...attributes][0] || 'E-01.colour'}.`);
      else out.data.push({ attribute, property: text(x.property) });
    } else if (x && x.kind === 'embedded') {
      if (!says(x.service, 2)) problems.push(`${EXCEPTIONS_FILE}: content embedded from someone else names the outside service ("service").`);
      else out.embedded.push({ service: text(x.service) });
    } else problems.push(`${EXCEPTIONS_FILE}: an exception is one of two kinds: { "kind": "data", "attribute": "<entity id>.<attribute>", "property": "<the property it sets>" } or { "kind": "embedded", "service": "<the outside service>" }. Anything else that is lacking is added to the design system by the Head of Design.`);
  }
  return out;
}

// ---------- one version of the design system against another ----------
// What the published version a copy started from already holds: its tokens
// (by tier and name) and its components ("ds:<id>").
export function inheritedFrom(lookDir) {
  const out = new Set();
  try { for (const c of arr(readJson(path.join(lookDir, 'components.json')).components)) out.add(`ds:${text(c && c.id)}`); } catch { /* none published */ }
  try { for (const key of tokenTable(readJson(path.join(lookDir, 'tokens.json'))).keys()) out.add(key); } catch { /* none published */ }
  return out;
}
const slug = (heading) => String(heading).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
function mdSections(file) {
  const out = new Map();
  let body = '';
  try { body = fs.readFileSync(file, 'utf8'); } catch { return out; }
  for (const part of body.split(/^## +/m).slice(1)) { const nl = part.indexOf('\n'); out.set((nl < 0 ? part : part.slice(0, nl)).trim(), (nl < 0 ? '' : part.slice(nl + 1)).trim()); }
  return out;
}
const jsonOr = (file) => { try { return readJson(file); } catch { return null; } };
// A list kept as JSON in the new format and as "## " sections before it:
// each entry by its id, with what it holds when it is JSON.
function entries(dir, jsonFile, key, mdFile) {
  const data = jsonOr(path.join(dir, jsonFile));
  if (data && Array.isArray(data[key])) return { json: true, map: new Map(data[key].filter((x) => x && x.id).map((x) => [String(x.id), x])) };
  return { json: false, map: new Map([...mdSections(path.join(dir, mdFile))].map(([h, body]) => [slug(h), body])) };
}
// What changed between two folders of one part, as [{ what, breaking }].
// Brand facts and files of the look (logo, pictures) are compared by the caller.
export function compareDesign(part, oldDir, newDir) {
  const changes = [];
  const add = (what, breaking) => changes.push({ what, breaking });
  const bySection = (file, noun) => {
    const [a, b] = [mdSections(path.join(oldDir, file)), mdSections(path.join(newDir, file))];
    for (const [h, body] of a) { if (!b.has(h)) add(`${noun} "${h}" removed`, true); else if (b.get(h) !== body) add(`${noun} "${h}" changed`, true); }
    for (const h of b.keys()) if (!a.has(h)) add(`${noun} "${h}" added`, false);
  };
  const byEntry = (jsonFile, key, mdFile, noun, extends_) => {
    const [a, b] = [entries(oldDir, jsonFile, key, mdFile), entries(newDir, jsonFile, key, mdFile)];
    for (const [id, was] of a.map) {
      if (!b.map.has(id)) { add(`${noun} "${id}" removed`, true); continue; }
      const is = b.map.get(id);
      if (a.json !== b.json) { add(`${noun} "${id}" written again in the new format`, false); continue; }
      if (JSON.stringify(was) === JSON.stringify(is)) continue;
      if (extends_ && extends_(was, is)) add(`${noun} "${id}" extended`, false);
      else add(`${noun} "${id}" changed`, true);
    }
    for (const id of b.map.keys()) if (!a.map.has(id)) add(`${noun} "${id}" added`, false);
  };
  if (part === 'rules') {
    bySection('principles.md', 'principle');
    byEntry('patterns.json', 'patterns', 'patterns.md', 'pattern');
    bySection('content-guide.md', 'content guide section');
    return changes;
  }
  const [oldTokens, newTokens] = [tokenValues(jsonOr(path.join(oldDir, 'tokens.json')) || {}), tokenValues(jsonOr(path.join(newDir, 'tokens.json')) || {})];
  for (const [k, v] of oldTokens) { if (!newTokens.has(k)) add(`token ${k} removed`, true); else if (newTokens.get(k) !== v) add(`token ${k} changed`, true); }
  for (const k of newTokens.keys()) if (!oldTokens.has(k)) add(`token ${k} added`, false);
  // A component only grew when everything it held is still there.
  const within = (was, is, key) => arr(was[key]).every((x) => arr(is[key]).some((y) => JSON.stringify(x) === JSON.stringify(y)));
  byEntry('components.json', 'components', 'components.md', 'component', (was, is) => typeof was === 'object' && ['variants', 'states', 'parts', 'values'].every((k) => within(was, is, k)) && JSON.stringify(was.target ?? null) === JSON.stringify(is.target ?? null));
  const [oldF, newF] = [obj((jsonOr(path.join(oldDir, 'foundations.json')) || {}).foundations), obj((jsonOr(path.join(newDir, 'foundations.json')) || {}).foundations)];
  for (const [k, v] of Object.entries(oldF)) { if (!(k in newF)) add(`foundation "${k}" removed`, true); else if (JSON.stringify(v) !== JSON.stringify(newF[k])) add(`foundation "${k}" changed`, true); }
  for (const k of Object.keys(newF)) if (!(k in oldF)) add(`foundation "${k}" answered`, false);
  const families = (dir) => new Map(arr((jsonOr(path.join(dir, 'choosing.json')) || {}).families).filter((f) => f && f.kind).map((f) => [String(f.kind), JSON.stringify(f.questions ?? null)]));
  const [oldC, newC] = [families(oldDir), families(newDir)];
  for (const [k, v] of oldC) { if (!newC.has(k)) add(`choosing rules for "${k}" removed`, true); else if (newC.get(k) !== v) add(`choosing rules for "${k}" changed`, true); }
  for (const k of newC.keys()) if (!oldC.has(k)) add(`choosing rules for "${k}" added`, false);
  return changes;
}
