// The statements of phase 1, one by one.
//
// Everything the spec says about the product is a point: the goal, each
// measure of success, each thing left out on purpose, where it runs and on
// what, each numbered item of the model, each step, each state change, each
// field the product keeps, each term. Every point says where it comes from:
//
//   "from": { "note": "notes/01-intake.md", "words": "<the user's own words, as that note quotes them>" }
//   "from": { "proposed": "<why the team proposes it>" }
//
// A point marked as the user's states what the quotation says and nothing
// more. What the team adds to it is a point of its own, under "adds":
//
//   "adds": [{ "says": "<what the team adds>", "why": "<why>" }]
//
// A state change already uses "from" for the state it leaves, so it says
// where it comes from under "origin": { "note", "words" } or { "proposed" }.
//
// An item read from the code of an imported product carries "origin": "code".
//
// Where a point stands is worked out here, never declared:
//   said      the user's own words
//   agreed    proposed, and the user agreed to exactly this text
//   asked     proposed, and the user asked for a change to exactly this text
//   proposed  proposed, and the user has not answered it as it reads now
//   takeover  decided for the user by the Product Manager while they were away
//   code      read from the code of an imported product
// The user's answers are kept by the orchestrator with the fingerprint of the
// text they answered, so a point that is reworded afterwards is open again.
import crypto from 'node:crypto';

const arr = (v) => (Array.isArray(v) ? v : []);
const text = (v) => (typeof v === 'string' ? v.trim() : '');
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const plain = (s) => String(s).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);

export const SPEC_FORMAT = 5;
export const NUMBERED = ['outcomes', 'actors', 'entities', 'events', 'rules', 'records', 'exceptions', 'config', 'assumptions', 'extensions'];
// The parts of "technology" that are statements about the product.
export const TECH_FIELDS = ['platform', 'interface', 'devices', 'hosting', 'stack', 'ui_language', 'constraints'];
const OPEN = /^open$/i;
const MIN_PROPOSED = 20;
const MIN_WORDS = 3;
export const POINTS_HELP = 'Every statement of phase 1 says where it comes from: "from": { "note": "notes/<file>", "words": "<the user\'s own words, as that note quotes them>" } for what the user said, or "from": { "proposed": "<why the team proposes it>" } for what they did not say. That holds for the goal, each measure of success, each thing left out on purpose, each numbered item, each step, each state change (which says it under "origin", since its "from" is the state it leaves), each field of an entity, each term of the glossary, and for where and on what the product runs ("technology": { "from": { "platform": {...}, "devices": {...}, "hosting": {...} } }). A statement marked as theirs says what the quotation says and nothing more: what the team adds to it stands under "adds": [{ "says": "<what is added>", "why": "<why>" }] and counts as proposed.';

// What a point says, without where it comes from and without the points it holds.
function bare(item, drop = []) {
  const copy = { ...item };
  for (const k of ['from', 'adds', 'answers', 'takeover', ...drop]) delete copy[k];
  return copy;
}
const print = (value) => sha(JSON.stringify(sorted(value))).slice(0, 8);
const sentence = (...parts) => parts.map(text).filter(Boolean).join(' ').replace(/\s+/g, ' ');

// The words of a point, as a person reads them.
function wordsOf(kind, item) {
  switch (kind) {
    case 'goal': return sentence(item.statement);
    case 'actor': return sentence(`${text(item.name)}.`, arr(item.goals).map((g) => `Wants: ${g}.`).join(' '), text(item.work_context), arr(item.constraints).join('. '));
    case 'entity': return sentence(`${text(item.name)}:`, item.description, arr(item.states).length ? `It can be: ${arr(item.states).map((s) => text(s && s.name)).join(', ')}.` : '');
    case 'event': return sentence(`${text(item.name)}.`, item.description);
    case 'step': return sentence(`${text(item.name)}:`, item.action, item.decision ? `Then: ${item.decision}` : '');
    case 'transition': return `From “${text(item.from)}” to “${text(item.to)}”.`;
    case 'attribute': return sentence(`${text(item.name)}${item.required ? ' (always filled in)' : ''}${text(item.type) ? `, ${text(item.type)}` : ''}.`, item.notes);
    case 'record': return sentence(`${text(item.name)}:`, item.evidence_of, text(item.retention) ? `Kept: ${item.retention}.` : '');
    case 'exception': return sentence(`${text(item.name)}:`, item.condition, item.handling, item.result);
    case 'config': return sentence(`${text(item.name)}:`, item.description, item.default !== undefined && item.default !== '' ? `Usually: ${item.default}.` : '');
    case 'extension': return sentence(`${text(item.name)}:`, item.description);
    case 'term': return sentence(`${text(item.term)}:`, item.definition);
    default: return sentence(item.statement || item.name);
  }
}
const KIND_OF = { outcomes: 'outcome', actors: 'actor', entities: 'entity', events: 'event', rules: 'rule', records: 'record', exceptions: 'exception', config: 'config', assumptions: 'assumption', extensions: 'extension' };
export const KIND_WORDS = {
  goal: 'The goal', measure: 'How success is measured', out: 'Left out on purpose', technology: 'Where and on what it runs', outcome: 'What it is for', actor: 'Who uses it', entity: 'What it is about',
  event: 'What starts things', step: 'A step', transition: 'A change of state', attribute: 'What is kept', rule: 'A rule', record: 'What is kept as proof', exception: 'When something goes wrong',
  config: 'A setting', assumption: 'An assumption', extension: 'An optional part', term: 'A word', add: 'Added by the team',
};
const TECH_WORDS = { platform: 'Where it runs', interface: 'How people use it', devices: 'On what', hosting: 'Where it is hosted', stack: 'What it is built with', ui_language: 'Its language', constraints: 'Limits' };
const techText = (field, value) => `${TECH_WORDS[field]}: ${field === 'devices' ? arr(value).map((d) => (typeof d === 'string' ? d : `${text(d && d.name)}${text(d && d.size) ? ` (${d.size})` : ''}`)).join('; ') : Array.isArray(value) ? value.join('; ') : text(value)}`;
const techSet = (field, value) => (Array.isArray(value) ? value.length > 0 : Boolean(text(value)) && !OPEN.test(text(value)));

// Every point of a spec: [{ key, kind, id, text, digest, from, item, holder, care }].
export function pointsOf(spec) {
  const out = [];
  if (!spec || typeof spec !== 'object') return out;
  const push = (key, kind, item, value, words, extra = {}) => {
    out.push({ key, kind, id: extra.id || key, text: words, digest: print(value), from: item ? (kind === 'transition' ? (item.origin && typeof item.origin === 'object' ? item.origin : undefined) : item.from) : undefined, item, ...extra });
    arr(item && item.adds).forEach((a, i) => { if (a && typeof a === 'object') out.push({ key: `${key}+${i + 1}`, kind: 'add', id: extra.id || key, text: text(a.says), digest: print({ says: text(a.says) }), from: { proposed: text(a.why) }, item: a, holder: key, added: true }); });
  };
  const goal = obj(spec.goal);
  if (text(goal.statement) || text(goal.problem)) push('goal', 'goal', goal, { problem: text(goal.problem), statement: text(goal.statement) }, wordsOf('goal', goal));
  arr(goal.success_measures).forEach((m, i) => { const item = typeof m === 'string' ? { statement: m } : obj(m); push(text(item.id) || `M-${String(i + 1).padStart(2, '0')}`, 'measure', item, { statement: text(item.statement) }, text(item.statement)); });
  arr(obj(spec.solution).out_of_scope).forEach((m, i) => { const item = typeof m === 'string' ? { statement: m } : obj(m); push(text(item.id) || `OUT-${String(i + 1).padStart(2, '0')}`, 'out', item, { statement: text(item.statement) }, text(item.statement)); });
  const tech = obj(spec.technology);
  for (const field of TECH_FIELDS) if (techSet(field, tech[field])) out.push({ key: `technology.${field}`, kind: 'technology', id: `technology.${field}`, text: techText(field, tech[field]), digest: print(field === 'platform' ? { platform: tech.platform, reason: text(tech.platform_reason) } : tech[field]), from: obj(tech.from)[field], item: null, field });
  for (const section of NUMBERED) for (const item of arr(spec[section])) {
    if (!item || typeof item !== 'object' || !text(item.id)) continue;
    const kind = KIND_OF[section];
    push(item.id, kind, item, bare(item, ['steps', 'transitions', 'attributes']), wordsOf(kind, item), { care: section === 'rules' && item.care === true });
    if (section === 'entities') {
      for (const a of arr(item.attributes)) if (a && typeof a === 'object' && text(a.name)) push(`${item.id}.${text(a.name)}`, 'attribute', a, bare(a), wordsOf('attribute', a), { holder: item.id });
      for (const t of arr(item.transitions)) if (t && typeof t === 'object' && text(t.id)) push(t.id, 'transition', t, { ...bare({ ...t, from: undefined }), from_state: text(t.from), ...(typeof t.origin === 'object' ? { origin: undefined } : {}) }, wordsOf('transition', t), { holder: item.id });
    }
  }
  for (const w of arr(spec.workflows)) {
    if (!w || typeof w !== 'object') continue;
    for (const s of arr(w.steps)) if (s && typeof s === 'object' && text(s.id)) push(s.id, 'step', s, bare(s), wordsOf('step', s), { holder: w.id });
  }
  for (const g of arr(spec.glossary)) if (g && typeof g === 'object' && text(g.term)) push(`glossary.${plain(g.term).replace(/ /g, '-')}`, 'term', g, bare(g), wordsOf('term', g));
  return out;
}

// Where a point says it comes from.
export function originOf(point) {
  const from = obj(point && point.from);
  if (text(from.note)) return { kind: 'said', note: text(from.note), words: text(from.words) };
  if (text(from.proposed)) return { kind: 'proposed', why: text(from.proposed) };
  if (point && point.item && point.item.origin === 'code') return { kind: 'code' };
  if (point && point.added) return { kind: 'proposed', why: '' };
  return { kind: 'unmarked' };
}

// What is wrong with the marks. quotes: [{ rel, words }], the quotations in
// notes/ (each already checked as the user's own).
export function pointsProblems(spec, quotes, { unmarked = true } = {}) {
  const problems = [];
  if (Number(spec && spec.workshop_spec) !== SPEC_FORMAT) problems.push(`spec.json says "workshop_spec": ${JSON.stringify(spec && spec.workshop_spec)}. The spec of this workshop is written in format ${SPEC_FORMAT}: "workshop_spec": ${SPEC_FORMAT}.`);
  const byNote = new Map();
  for (const q of quotes) byNote.set(q.rel, `${byNote.get(q.rel) || ''} ${plain(q.words)} `);
  const seen = new Set();
  for (const p of pointsOf(spec)) {
    if (seen.has(p.key)) problems.push(`${p.key} is there twice.`);
    seen.add(p.key);
    if (!p.text) { problems.push(`${p.key} says nothing.`); continue; }
    const o = originOf(p);
    if (o.kind === 'code') continue;
    if (o.kind === 'unmarked') { if (unmarked) problems.push(`${p.key} does not say where it comes from.`); continue; }
    if (o.kind === 'proposed') { if (o.why.length < MIN_PROPOSED) problems.push(`${p.key} is ${p.added ? 'added by the team' : 'marked as proposed'}, and "${o.why}" does not say why the team proposes it.`); continue; }
    if (p.care) { problems.push(`${p.key} is marked as care any sound build takes ("care": true) and as the user's words. Care is the team's proposal: what the user said is a rule like any other.`); continue; }
    if (!byNote.has(o.note)) { problems.push(`${p.key} is marked as the user's words from ${o.note}, and that note holds no quotation of theirs (lines that start with ">").`); continue; }
    const words = plain(o.words);
    if (words.split(' ').filter(Boolean).length < MIN_WORDS) problems.push(`${p.key} is marked as the user's words, and "words" quotes fewer than ${MIN_WORDS} words of them.`);
    else if (!byNote.get(o.note).includes(` ${words} `)) problems.push(`${p.key} is marked as the user's words, and "${o.words.slice(0, 100)}" is not in any quotation of ${o.note}. Quote them as the note has them, or mark it as proposed.`);
  }
  for (const key of Object.keys(obj(obj(spec.technology).from))) if (!TECH_FIELDS.includes(key)) problems.push(`"technology.from" names "${key}". It marks: ${TECH_FIELDS.join(', ')}.`);
  return problems;
}

// The user's answers on record: { <key>: { answer: 'agree' | 'change', digest, comment, turn, at } }.
export function standingOf(point, answers) {
  const o = originOf(point);
  if (o.kind === 'said') return { state: 'said', ...o };
  if (o.kind === 'code') return { state: 'code' };
  const a = obj(answers)[point.key];
  const tk = point.item && point.item.takeover;
  if (tk && typeof tk === 'object' && Number.isInteger(tk.n) && !(a && a.digest === point.digest)) return { state: 'takeover', why: text(tk.why) || o.why || '', takeover: tk };
  if (a && a.digest === point.digest) return { state: a.answer === 'agree' ? 'agreed' : 'asked', why: o.why || '', answer: a };
  return { state: 'proposed', why: o.why || '', ...(a ? { changed_since: a } : {}) };
}
export function standing(spec, answers) {
  return pointsOf(spec).map((p) => ({ ...p, ...standingOf(p, answers) }));
}
export function countsOf(rows) {
  const c = { said: 0, agreed: 0, asked: 0, proposed: 0, takeover: 0, code: 0, care: 0, total: rows.length };
  for (const r of rows) { c[r.state] += 1; if (r.care && r.state === 'proposed') c.care += 1; }
  return c;
}
export const STATE_WORDS = { said: 'your words', agreed: 'proposed, and you agreed', asked: 'you asked for a change', proposed: 'proposed, not yet answered', takeover: 'decided for you while you were away', code: 'read from the code' };

// The quotation of each "said" point beside what was written from it, the
// widest gap first: how many more words the statement holds than the quotation.
export function gapRows(spec) {
  const rows = [];
  for (const p of pointsOf(spec)) {
    const o = originOf(p);
    if (o.kind !== 'said') continue;
    const [q, s] = [plain(o.words).split(' ').filter(Boolean), plain(p.text).split(' ').filter(Boolean)];
    const quoted = new Set(q);
    rows.push({ key: p.key, note: o.note, words: o.words, text: p.text, quoted: q.length, stated: s.length, new_words: s.filter((w) => w.length > 3 && !quoted.has(w)).length });
  }
  return rows.sort((a, b) => b.new_words - a.new_words || b.stated - a.stated);
}
// Numbers and limits a statement holds that its quotation does not.
export function numbersNotSaid(spec) {
  const out = [];
  const nums = (s) => new Set((String(s).match(/\b\d+(?:[.,]\d+)?\b/g) || []));
  for (const p of pointsOf(spec)) {
    const o = originOf(p);
    if (o.kind !== 'said') continue;
    const said = nums(o.words);
    const extra = [...nums(p.text.replace(/\b(?:MSG|EX|EV|RC|RK|AS|TK|SL|[EAWSRTOCQXM])-\d{2,}\b/g, ''))].filter((n) => !said.has(n));
    if (extra.length) out.push({ key: p.key, numbers: extra });
  }
  return out;
}

// What changed between two hand-ins, by point: { added, changed, removed }.
// before: { key: digest } as kept at the earlier hand-in.
export const digestsOf = (spec) => Object.fromEntries(pointsOf(spec).map((p) => [p.key, p.digest]));
export function pointsDiff(before, spec) {
  const now = digestsOf(spec);
  const was = obj(before);
  return {
    added: Object.keys(now).filter((k) => !(k in was)),
    changed: Object.keys(now).filter((k) => k in was && was[k] !== now[k]),
    removed: Object.keys(was).filter((k) => !(k in now)),
    total: Object.keys(now).length,
  };
}

// ---------- questions for the user ----------
// A question is a fact only the user knows, asked open, or a fork: a real
// choice between two or three ways the product could go, each told as a
// short story. Nothing else is asked in the chat.
//   { "id": "Q-01", "kind": "fact", "question": "On what will you use it?", "about": ["A-01"] }
//   { "id": "Q-02", "kind": "fork", "question": "You wrote down the wrong day. What then?", "options": [{ "label": "Change it", "story": "..." }, { "label": "Drop it and note it again", "story": "..." }] }
// An answered question names the note that holds the user's reply:
//   "answer": { "note": "notes/answers.md", "words": "<their words>" }
// and says "passed": true when they left the choice to the team.
// An import also asks, of behaviour nobody can explain: intended, or a bug?
export const QUESTION_KINDS = ['fact', 'fork', 'intended-or-bug'];
export const MAX_FORKS = 3;
export const QUESTIONS_HELP = `A question for the user reads { "id": "Q-01", "kind": "fact", "question": "<asked open, with no answer offered>?" } for something only they know, or { "id": "Q-02", "kind": "fork", "question": "<the situation>?", "options": [{ "label": "<a few words>", "story": "<what then happens, told with the people of the walks>" }, ...] } for a real choice between two or three ways the product could go. At most ${MAX_FORKS} forks are open at a time. Everything else the team would decide is written into the spec as proposed and answered by the user on the review page. Once they answered: "answer": { "note": "notes/<file>", "words": "<their words, as that note quotes them>" }, with "passed": true when they left the choice to the team.`;
export function questionsOf(spec) {
  return arr(spec && spec.open_questions).filter((q) => q && typeof q === 'object' && text(q.id)).map((q) => ({
    id: q.id, kind: q.kind, question: text(q.question), options: arr(q.options).filter((o) => o && typeof o === 'object').map((o) => ({ label: text(o.label), story: text(o.story) })),
    about: arr(q.about), answer: q.answer && typeof q.answer === 'object' ? { note: text(q.answer.note), words: text(q.answer.words) } : null, passed: q.passed === true,
    digest: print({ kind: q.kind, question: text(q.question), options: arr(q.options).map((o) => [text(o && o.label), text(o && o.story)]) }),
  }));
}
export function questionsProblems(spec, quotes) {
  const problems = [];
  const all = questionsOf(spec);
  const byNote = new Map();
  for (const q of quotes) byNote.set(q.rel, `${byNote.get(q.rel) || ''} ${plain(q.words)} `);
  for (const q of all) {
    if (!QUESTION_KINDS.includes(q.kind)) { problems.push(`${q.id} does not say what kind of question it is ("kind": "fact" for something only the user knows, "fork" for a choice between ways the product could go).`); continue; }
    if (q.kind === 'intended-or-bug') continue;
    if (q.question.length < 12 || !q.question.endsWith('?')) problems.push(`${q.id} is not written as a question, ending with a question mark.`);
    if (q.kind === 'fact' && q.options.length) problems.push(`${q.id} is a fact only the user knows, and it offers answers ("options"). A fact is asked open.`);
    if (q.kind === 'fork') {
      if (q.options.length < 2 || q.options.length > 3) problems.push(`${q.id} is a fork with ${q.options.length} option(s). A fork puts two or three ways the product could go.`);
      for (const o of q.options) if (o.label.length < 3 || o.story.length < 40) problems.push(`${q.id}: an option needs a "label" of a few words and a "story" that tells what then happens.`);
    }
    if (q.answer) {
      const words = plain(q.answer.words);
      if (!byNote.has(q.answer.note)) problems.push(`${q.id} is answered from ${q.answer.note}, and that note holds no quotation of the user (lines that start with ">").`);
      else if (!words || !byNote.get(q.answer.note).includes(` ${words} `)) problems.push(`${q.id}: its answer "${q.answer.words.slice(0, 100)}" is not in any quotation of ${q.answer.note}.`);
    }
  }
  const forks = all.filter((q) => q.kind === 'fork' && !q.answer);
  if (forks.length > MAX_FORKS) problems.push(`${forks.length} forks are open (${forks.map((q) => q.id).join(', ')}). At most ${MAX_FORKS} are put to the user at a time: the team proposes the others in the spec, and the user answers them on the review page.`);
  return problems;
}
