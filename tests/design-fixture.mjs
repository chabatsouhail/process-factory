// A whole, valid design system model for the example spec (leave requests),
// with a prototype and a product that follow it. The tests start from it and
// plant one fault at a time. Every function returns { <path>: <content> }.
const J = (v) => JSON.stringify(v, null, 2) + '\n';
const LONG = (s) => `${s} This is written out in full so that a reader can act on it.`;

// ---------- phase 2: principles, interaction and content ----------
export const PRINCIPLES = `# Principles

## The answer before the reason
When being brief and being complete pull apart, the person first reads where their request stands, and the reason comes second.

## Nothing final by accident
When speed and safety pull apart, a step that cannot be taken back asks once more before it is carried out.
`;
export const PATTERNS = {
  patterns: [
    { id: 'ask-and-answer', when: 'A person asks for something and the product answers at once.', starts: 'The person presses the main action.', sees: 'The answer in the same place, above the form.', long: 'The action shows that it is working after one second.', fails: 'A notice says what happened and what to do next.', back: 'The form keeps what was entered.' },
    { id: 'confirm-first', when: 'A person takes a step that cannot be taken back.', starts: 'The person presses the final action.', sees: 'A question that names what will happen.', long: 'The action shows that it is working after one second.', fails: 'A notice says nothing was changed.', back: 'Declining the question changes nothing.' },
  ],
  choose: [
    { ask: 'Can the step never be taken back?', if: { undo: false }, pattern: 'confirm-first' },
    { ask: 'Otherwise, it is asked and answered', pattern: 'ask-and-answer' },
  ],
};
// The same patterns with one more, which no other pattern is changed for.
export const morePatterns = (id = 'keep-what-was-typed') => ({
  patterns: [...PATTERNS.patterns, { id, when: 'The work is interrupted before it is handed in.', starts: 'The person leaves the place.', sees: 'What was entered, when they come back.', long: 'Nothing waits.', fails: 'A notice says what could not be kept.', back: 'The place is as it was left.' }],
  choose: PATTERNS.choose,
});
export const MORE_PATTERNS = morePatterns();
// The same patterns with one answer changed.
export const OTHER_PATTERNS = { patterns: PATTERNS.patterns.map((x) => (x.id === 'ask-and-answer' ? { ...x, sees: 'The answer on a page of its own.' } : x)), choose: PATTERNS.choose };
// The same look with another blue: every token that points at it changes.
export const otherLook = (hex = '#b91c1c') => ({ tokens: { ...TOKENS, primitive: { ...TOKENS.primitive, blue: { ...TOKENS.primitive.blue, 700: hex } } } });
export const MEANINGS = {
  meanings: [
    { id: 'ask-leave', kind: 'action', means: 'The employee submits a leave request for approval.', from: ['S-01'] },
    { id: 'approve', kind: 'action', means: 'The supervisor approves a submitted leave request.', from: ['S-03'] },
    { id: 'reject', kind: 'action', means: 'The supervisor rejects a submitted leave request for good.', from: ['S-04', 'T-02'] },
    { id: 'cancel', kind: 'action', means: 'The employee cancels a leave request for good.', from: ['S-06', 'T-03', 'T-04'] },
    { id: 'refused', kind: 'feedback', means: 'A rule of the company refused what the person asked for.', from: ['R-01', 'R-02', 'R-03', 'R-04', 'R-05'] },
    { id: 'trouble', kind: 'feedback', means: 'Something outside the usual course happened to the request.', from: ['EX-01', 'EX-02', 'EX-03', 'EX-04'] },
    { id: 'request-status', kind: 'state', means: 'The state a leave request is in at this moment.', from: ['E-01'] },
  ],
  people: ['A-01', 'A-02', 'A-03'].map((actor) => ({ actor, contrast: 4.5, target: 44 })),
};
// `refused` names more rules that can refuse an action (a spec with extensions).
export function directionFiles({ refused = [], patterns = PATTERNS } = {}) {
  const meanings = { ...MEANINGS, meanings: MEANINGS.meanings.map((m) => (m.id === 'refused' ? { ...m, from: [...m.from, ...refused] } : m)) };
  return {
    'design/direction/system/principles.md': PRINCIPLES,
    'design/direction/system/patterns.json': J(patterns),
    'design/direction/system/content-guide.md': '# Content guide\n\n## Voice\nPlain and direct.\n',
    'design/direction/meanings.json': J(meanings),
  };
}

// ---------- phase 4: the marks ----------
export const STATES = ['default', 'refused', 'failed'];
export const MARKS = {
  places: [{
    id: 'PL-01', name: 'Leave request', pattern: 'ask-and-answer', states: STATES,
    marks: [
      { id: 'MK-01', meaning: 'ask-leave', weight: 'main' },
      { id: 'MK-02', meaning: 'approve', weight: 'support' },
      { id: 'MK-03', meaning: 'reject', weight: 'support' },
      { id: 'MK-04', meaning: 'cancel', weight: 'quiet' },
      { id: 'MK-05', meaning: 'refused', in: ['refused'], message: 'MSG-01' },
      { id: 'MK-06', meaning: 'trouble', in: ['failed'], message: 'MSG-06' },
      { id: 'MK-07', meaning: 'request-status' },
      // Each further refusal and exception of the leave requests shows its message here.
      ...['MSG-02', 'MSG-03', 'MSG-04', 'MSG-05'].map((message, i) => ({ id: `MK-${String(8 + i).padStart(2, '0')}`, meaning: 'refused', in: ['refused'], message })),
      ...['MSG-07', 'MSG-08', 'MSG-09'].map((message, i) => ({ id: `MK-${String(12 + i).padStart(2, '0')}`, meaning: 'trouble', in: ['failed'], message })),
    ],
  }],
};
export const marksFiles = (marks = MARKS) => ({ 'design/wireframes/marks.json': J(marks) });

// ---------- phase 5: foundations, tokens, components, choosing rules ----------
const OUT = (why) => ({ applies: false, why: LONG(why) });
export const FOUNDATIONS = {
  foundations: {
    colour: { answer: 'Blue for what a person can do, red for what cannot be taken back, ink on paper for what is read.' },
    typography: { answer: 'One system typeface in two sizes: the text size, and a larger one that names the place.' },
    spacing: { answer: 'A small distance inside a thing, a larger one between things that stand apart.' },
    sizing: { answer: 'Whatever a person presses is at least as large as a fingertip.' },
    layout: OUT('Every place is one column of things, so nothing is arranged across.'),
    shape: { answer: 'Things a person can press have a thin outline and slightly rounded corners.' },
    elevation: OUT('Nothing lies above anything else in this product.'),
    icons: OUT('The product uses words only, no signs.'),
    motion: OUT('Nothing moves in this product.'),
    timing: OUT('Nothing waits or moves, so no duration is set.'),
  },
};
const sem = (value, foundation, means, extra = {}) => ({ value: `{primitive.${value}}`, foundation, means: LONG(means), use_when: LONG('Use it where the meaning it names shows.'), never_when: LONG('Never use it for a thing with another meaning.'), goes_with: [], ...extra });
export const TOKENS = {
  primitive: {
    blue: { 700: '#1d4ed8', 900: '#1e3a8a' }, red: { 700: '#b91c1c' }, amber: { 900: '#78350f' }, ink: '#111827', paper: '#ffffff', mist: '#f1f5f9',
    size: { 1: '4px', 2: '8px', 4: '16px', hit: '44px', text: '1rem', title: '1.5rem' },
    face: 'system-ui, sans-serif', heavy: '700', line: '1px', round: '6px',
  },
  semantic: {
    color: {
      action: sem('blue.700', 'colour', 'The colour of what a person can do.', { goes_with: ['color.on-strong'], for: ['ask-leave', 'approve'] }),
      'action-near': sem('blue.900', 'colour', 'The colour of an action under the pointer.', { goes_with: ['color.on-strong'] }),
      final: sem('red.700', 'colour', 'The colour of a step that cannot be taken back.', { goes_with: ['color.on-strong'], for: ['reject', 'cancel'] }),
      'on-strong': sem('paper', 'colour', 'Text that stands on a strong colour.'),
      text: sem('ink', 'colour', 'Text that is read.', { goes_with: ['color.surface', 'color.calm'], for: ['request-status'] }),
      surface: sem('paper', 'colour', 'What text stands on.'),
      calm: sem('mist', 'colour', 'The ground of a notice that a rule refused something.', { for: ['refused'] }),
      warn: sem('amber.900', 'colour', 'Text of a notice that something went wrong.', { goes_with: ['color.surface'], for: ['trouble'] }),
    },
    font: {
      face: sem('face', 'typography', 'The one typeface of the product.'),
      text: sem('size.text', 'typography', 'The size of text that is read.'),
      title: sem('size.title', 'typography', 'The size of the name of a place.'),
      heavy: sem('heavy', 'typography', 'The weight of the name of a place.'),
    },
    space: {
      inside: sem('size.2', 'spacing', 'The distance between a thing and its own edge.'),
      between: sem('size.4', 'spacing', 'The distance between things that stand apart.'),
      tight: sem('size.1', 'spacing', 'The distance between things that belong together.'),
    },
    hit: sem('size.hit', 'sizing', 'The smallest size of something a person presses.'),
    edge: sem('line', 'shape', 'The outline of something a person can press.'),
    corner: sem('round', 'shape', 'The corner of something a person can press.'),
  },
  component: {},
};
const v = (property, token, extra = {}) => ({ property, token: `{semantic.${token}}`, ...extra });
const TEXT = [v('font-family', 'font.face'), v('font-size', 'font.text')];
export const COMPONENTS = {
  components: [
    {
      id: 'button', purpose: 'The one way to act on a leave request.', serves: ['ask-leave', 'approve', 'reject', 'cancel'], acts: true, element: 'button', target: '{semantic.hit}',
      variants: [
        { id: 'primary', means: 'The one action that completes the task in this place.', one_per_place: true },
        { id: 'secondary', means: 'An action that supports the main one.' },
        { id: 'final', means: 'An action that cannot be taken back.' },
      ],
      states: ['default', 'hover'], parts: [{ id: 'root' }],
      values: [
        ...TEXT, v('padding', 'space.inside'), v('border-width', 'edge'), v('border-radius', 'corner'),
        v('color', 'color.on-strong', { variant: 'primary' }), v('background-color', 'color.action', { variant: 'primary' }), v('border-color', 'color.action', { variant: 'primary' }),
        v('background-color', 'color.action-near', { variant: 'primary', state: 'hover' }),
        v('color', 'color.text', { variant: 'secondary' }), v('background-color', 'color.surface', { variant: 'secondary' }), v('border-color', 'color.text', { variant: 'secondary' }),
        v('color', 'color.on-strong', { variant: 'final' }), v('background-color', 'color.final', { variant: 'final' }), v('border-color', 'color.final', { variant: 'final' }),
      ],
    },
    {
      id: 'notice', purpose: 'Tells the person what happened and what to do next.', serves: ['refused', 'trouble'], element: 'p',
      variants: [{ id: 'refusal', means: 'A rule refused what was asked.' }, { id: 'fault', means: 'Something went wrong outside the usual course.' }],
      states: ['default'], parts: [{ id: 'root' }],
      values: [
        ...TEXT, v('padding', 'space.inside'),
        v('color', 'color.text', { variant: 'refusal' }), v('background-color', 'color.calm', { variant: 'refusal' }),
        v('color', 'color.warn', { variant: 'fault' }), v('background-color', 'color.surface', { variant: 'fault' }),
      ],
    },
    {
      id: 'status', purpose: 'Says which state a leave request is in.', serves: ['request-status'], element: 'p',
      variants: [{ id: 'plain', means: 'The state, in words.' }], states: ['default'], parts: [{ id: 'root' }],
      values: [...TEXT, v('color', 'color.text')],
    },
    {
      id: 'title', purpose: 'Names the place a person is in.', serves: [], arranges: 'It names the place and heads everything in it.', element: 'h1',
      variants: [{ id: 'place', means: 'The name of the place.' }], states: ['default'], parts: [{ id: 'root' }],
      values: [v('font-family', 'font.face'), v('font-size', 'font.title'), v('font-weight', 'font.heavy'), v('color', 'color.text')],
    },
  ],
};
export const CHOOSING = {
  families: [
    { kind: 'action', questions: [
      { ask: 'Can it never be taken back?', if: { undo: false }, then: { component: 'button', variant: 'final' } },
      { ask: 'Is it the one action that completes the task?', if: { weight: 'main' }, then: { component: 'button', variant: 'primary' } },
      { ask: 'Otherwise, it supports the main action', then: { component: 'button', variant: 'secondary' } },
    ] },
    { kind: 'feedback', questions: [
      { ask: 'Did a rule refuse what was asked?', if: { meaning: 'refused' }, then: { component: 'notice', variant: 'refusal' } },
      { ask: 'Otherwise, something went wrong', then: { component: 'notice', variant: 'fault' } },
    ] },
    { kind: 'state', questions: [{ ask: 'Every state is said in words', then: { component: 'status', variant: 'plain' } }] },
  ],
};
export function lookFiles({ tokens = TOKENS, components = COMPONENTS, choosing = CHOOSING, foundations = FOUNDATIONS } = {}) {
  return {
    'design/visual/system/foundations.json': J(foundations),
    'design/visual/system/tokens.json': J(tokens),
    'design/visual/system/components.json': J(components),
    'design/visual/system/choosing.json': J(choosing),
  };
}

// ---------- what a person meets: one place, in three states ----------
export const CHOICES = 'design/visual/choices.json';
export const WORDING = (id) => `Wording of ${id}.`;
// The things of the place in one state, as the choosing rules resolve them.
const things = (state) => [
  { ds: 'title', variant: 'place', text: 'Leave request' },
  { ds: 'status', variant: 'plain', mark: 'MK-07', text: 'Submitted' },
  ...MARKS.places[0].marks.filter((m) => m.message && (m.in || []).includes(state)).map((m) => ({ ds: 'notice', variant: state === 'refused' ? 'refusal' : 'fault', mark: m.id, message: m.message, text: WORDING(m.message) })),
  { ds: 'button', variant: 'primary', mark: 'MK-01', text: 'Ask for leave' },
  { ds: 'button', variant: 'secondary', mark: 'MK-02', text: 'Approve' },
  { ds: 'button', variant: 'final', mark: 'MK-03', text: 'Reject' },
  { ds: 'button', variant: 'final', mark: 'MK-04', text: 'Cancel' },
];
const TAG = { title: 'h1', status: 'p', notice: 'p', button: 'button' };
const tagOf = (t) => `<${TAG[t.ds]} data-ds="${t.ds}" data-variant="${t.variant}"${t.mark ? ` data-mark="${t.mark}"` : ''}${t.message ? ` data-message="${t.message}"` : ''}${TAG[t.ds] === 'button' ? ' type="button"' : ''}>${t.text}</${TAG[t.ds]}>`;
const ARRANGE = 'body{margin:0}main{display:flex;flex-direction:column;align-items:flex-start;gap:var(--space-between);padding:var(--space-between)}h1,p{margin:0}';

// The prototype: one page per state, every thing a component of the system.
// `change(things, state)` plants a fault; `head` adds to the page's head.
// A click moves to the page the walk comes to next, named in the address after "#".
export const MOVES = '<script>document.addEventListener("click", (e) => { const next = location.hash.slice(1).split(",").filter(Boolean); if (e.target.closest("button") && next.length) location.href = next[0] + ".html#" + next.slice(1).join(","); });</script>';
export const PRODUCT_MOVES = '<script>document.addEventListener("click", (e) => { const next = location.hash.slice(1).split(",").filter(Boolean); if (e.target.closest("button") && next.length) location.href = "request.html?state=" + next[0] + "#" + next.slice(1).join(","); });</script>';
export function prototypeFiles({ change = (list) => list, head = '', states = STATES } = {}) {
  head = `${MOVES}${head}`;
  const out = {};
  for (const state of states) {
    out[`design/prototype/${state === 'default' ? 'index' : state}.html`] = `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Leave request</title>\n<link rel="stylesheet" href="tokens.css"><link rel="stylesheet" href="components.css">\n<style>${ARRANGE}</style>${head}</head>\n<body><main data-place="PL-01" data-state="${state}">\n${change(things(state), state).map((t) => (typeof t === 'string' ? t : tagOf(t))).join('\n')}\n</main></body></html>\n`;
  }
  out['design/prototype/openers.json'] = J({ openers: states.map((state) => ({ place: 'PL-01', state, url: `design/prototype/${state === 'default' ? 'index' : state}.html` })) });
  return out;
}

// How each place is opened: written by the QA Engineer, among its tests.
export const OPENERS = 'tests/spec-tests/openers.json';
// The product: each component built once in app/components/, the place built
// from them in app/pages/. Paths are relative to the project folder.
export function productFiles({ change = (list) => list, head = '', extra = {} } = {}) {
  head = `${PRODUCT_MOVES}${head}`;
  const build = (ds) => `// The component "${ds}" of the design system, built once.\nwindow.ui = window.ui || {};\nwindow.ui['${ds}'] = (o) => '<${TAG[ds]} data-ds="${ds}" data-variant="' + o.variant + '"' + (o.mark ? ' data-mark="' + o.mark + '"' : '') + (o.message ? ' data-message="' + o.message + '"' : '') + '${TAG[ds] === 'button' ? ' type="button"' : ''}>' + o.text + '</${TAG[ds]}>';\n`;
  const out = {};
  for (const ds of Object.keys(TAG)) out[`app/components/${ds}.js`] = build(ds);
  const byState = Object.fromEntries(STATES.map((s) => [s, change(things(s), s)]));
  out['app/pages/request.js'] = `// The place PL-01, built from the components of the design system.\nconst state = new URLSearchParams(location.search).get('state') || 'default';\nconst THINGS = ${JSON.stringify(byState, null, 1)};\nconst place = document.getElementById('place');\nplace.setAttribute('data-place', 'PL-01');\nplace.setAttribute('data-state', state);\nplace.innerHTML = THINGS[state].map((t) => (typeof t === 'string' ? t : window.ui[t.ds](t))).join('');\n`;
  out['app/pages/request.html'] = `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Leave request</title>\n<link rel="stylesheet" href="../tokens.css"><link rel="stylesheet" href="../components.css">\n<style>${ARRANGE}</style>${head}</head>\n<body><main id="place"></main>\n${Object.keys(TAG).map((ds) => `<script src="../components/${ds}.js"></script>`).join('\n')}\n<script src="request.js"></script>\n</body></html>\n`;
  out[OPENERS] = J({ openers: STATES.map((state) => ({ place: 'PL-01', state, url: `app/pages/request.html?state=${state}`, steps: [{ for: '[data-ds]' }] })) });
  return { ...out, ...extra };
}
// What the build plan says about the interface of that product.
export const PLAN_INTERFACE = { paths: ['app/pages', 'app/components'], components: 'app/components', components_css: 'app/components.css', open: { kind: 'browser', openers: OPENERS } };
// The QA Engineer's tests: each is named with the id it proves, and fails when
// that rule is broken. In this product a rule is a line that names it, and a
// broken one says so. Whether real behaviour is broken and noticed is tested
// on a product with real behaviour, in breaks.test.mjs.
const LOOK_FOR = `const fs = require('node:fs');
const path = require('node:path');
const code = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (['node_modules', '.git', 'workshop', 'breaks.json', 'spec-tests'].includes(d.name) ? [] : d.isDirectory() ? code(path.join(dir, d.name)) : [fs.readFileSync(path.join(dir, d.name), 'utf8')]));
const all = code(process.cwd()).join('\\n');
const holds = (id) => { if (all.includes(id + ' BROKEN')) throw new Error(id + ' does not hold'); };
`;
export const specTests = (ids, body = null) => `const test = require('node:test');\n${body ? '' : LOOK_FOR}${ids.map((id) => `test('${id} holds', ${body || `() => holds('${id}')`});`).join('\n')}\n`;
// How the Software Engineer says each of those rules is broken: { file: content }.
// \`read\` gives the code files as { file: content }; \`folderOf\` the tests folder an entry belongs to.
export function breaksFor(ids, code, folderOf) {
  const out = {};
  for (const id of ids) {
    const hit = Object.entries(code).map(([file, content]) => [file, [`// ${id}\n`, `"${id}"`].find((f) => content.split(f).length === 2)]).find(([, find]) => find);
    if (!hit) continue;
    const [file, find] = hit;
    (out[`${folderOf(file)}/breaks.json`] ||= []).push({ id, file, find, replace: find.replace(id, `${id} BROKEN`), effect: `What ${id} forbids is let through.` });
  }
  return Object.fromEntries(Object.entries(out).map(([file, breaks]) => [file, J({ breaks })]));
}

// ---------- any spec, and a product that is printed, not drawn ----------
// What a Head of Design and a UX Designer would write for a spec the fixture
// above was not made for: the fewest meanings that cover it, one place, and a
// look for text in a terminal.
const DESIGN = await import('../scripts/design.mjs');
export function meaningsFor(spec, { target = 44 } = {}) {
  const sit = DESIGN.situations(spec);
  const finalSteps = new Set(sit.stepOf.values());
  const human = (spec.actors || []).filter((a) => a.kind === 'human').map((a) => a.id);
  const steps = (spec.workflows || []).flatMap((w) => w.steps || []).filter((s) => human.includes(s.actor) && !finalSteps.has(s.id)).map((s) => s.id);
  const meanings = [{ id: 'act', kind: 'action', means: 'The person carries out a step of the process.', from: [steps[0] || (spec.workflows[0].steps[0] || {}).id] }];
  if (sit.finals.length) meanings.push({ id: 'end', kind: 'action', means: 'The person takes a step that cannot be taken back.', from: sit.finals });
  if (sit.rules.length + sit.exceptions.length) meanings.push({ id: 'refused', kind: 'feedback', means: 'The product could not do what was asked, and says why.', from: [...sit.rules, ...sit.exceptions] });
  meanings.push({ id: 'state', kind: 'state', means: 'The state the thing is in at this moment.', from: [spec.entities[0].id] });
  return { meanings, people: human.map((actor) => (target ? { actor, contrast: 4.5, target } : { actor, contrast: 4.5, why_not: { target: 'This person types commands and hits nothing with a finger or a pointer.' } })) };
}
// One place in one state that shows every meaning once.
export function marksFor(meanings) {
  const mains = meanings.filter((m) => m.kind === 'action');
  return { places: [{ id: 'PL-01', name: 'The one place', pattern: 'ask-and-answer', states: ['default'], marks: meanings.map((m, i) => ({ id: `MK-${String(i + 1).padStart(2, '0')}`, meaning: m.id, ...(m.kind === 'action' ? { weight: m === mains[0] ? 'main' : 'support' } : {}) })) }] };
}
const HUES = ['#0e7490', '#b91c1c', '#a16207', '#15803d', '#7e22ce', '#be185d', '#1d4ed8', '#334155'];
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(';');
// A look for printed text: one component, a line, in one variant per meaning.
export function terminalLook(meanings) {
  const out = (why) => ({ applies: false, why: LONG(why) });
  const foundations = { foundations: {
    colour: { answer: 'Each kind of line is printed in one colour of its own, so that a person scanning the output tells them apart.' },
    typography: { answer: 'The terminal sets the typeface; the line of the main action is printed in bold.' },
    spacing: out('A terminal prints line under line, so nothing is spaced.'), sizing: out('The terminal sets the size of its text.'), layout: out('Every line starts at the left edge.'),
    shape: out('Text has no outline.'), elevation: out('Nothing lies above anything else.'), icons: out('It prints words only.'), motion: out('Nothing moves.'), timing: out('Nothing waits.'),
  } };
  const tokens = { primitive: { hue: Object.fromEntries(meanings.map((m, i) => [m.id, HUES[i % HUES.length]])), on: 'on' }, semantic: { color: {}, strong: { value: '{primitive.on}', foundation: 'typography', means: LONG('Bold text.'), use_when: LONG('Use it for the line of the main action.'), never_when: LONG('Never use it for any other line.'), goes_with: [] } }, component: {} };
  for (const m of meanings) tokens.semantic.color[m.id] = { value: `{primitive.hue.${m.id}}`, foundation: 'colour', means: LONG(`The colour of a line that shows "${m.id}".`), use_when: LONG('Use it where that meaning shows.'), never_when: LONG('Never use it for a line with another meaning.'), goes_with: [], for: [m.id] };
  const components = { components: [{
    id: 'line', purpose: 'One line of output: one fact, said once.', serves: meanings.map((m) => m.id),
    variants: meanings.map((m) => ({ id: m.id, means: `A line that shows "${m.id}".` })), states: ['default'], parts: [{ id: 'root' }],
    values: meanings.flatMap((m) => [{ property: 'fg', token: `{semantic.color.${m.id}}`, variant: m.id }, ...(m === meanings.find((x) => x.kind === 'action') ? [{ property: 'bold', token: '{semantic.strong}', variant: m.id }] : [])]),
  }] };
  const family = (kind) => { const list = meanings.filter((m) => m.kind === kind); return list.length ? [{ kind, questions: list.map((m, i) => (i < list.length - 1 ? { ask: `Does it mean "${m.id}"?`, if: { meaning: m.id }, then: { component: 'line', variant: m.id } } : { ask: `Otherwise, it means "${m.id}"`, then: { component: 'line', variant: m.id } })) }] : []; };
  const choosing = { families: ['action', 'state', 'feedback'].flatMap(family) };
  return { 'design/visual/system/foundations.json': J(foundations), 'design/visual/system/tokens.json': J(tokens), 'design/visual/system/components.json': J(components), 'design/visual/system/choosing.json': J(choosing) };
}
// A program that prints the place: the component is built once, in `dir`/ui/,
// and the program prints each mark through it. `change(lines)` plants a fault.
export function terminalProduct({ dir = 'build', tests = 'checks', meanings, marks = marksFor(meanings), change = (lines) => lines, bold = [meanings.find((x) => x.kind === 'action').id] } = {}) {
  const hue = Object.fromEntries(meanings.map((m, i) => [m.id, rgb(HUES[i % HUES.length])]));
  const lines = change(marks.places[0].marks.map((mk) => ({ mark: mk.id, variant: mk.meaning, text: `A line for ${mk.meaning}` })));
  return {
    [`${dir}/ui/line.js`]: `// The component "line" of the design system, built once.\nconst HUE = ${JSON.stringify(hue)};\nconst BOLD = ${JSON.stringify(bold)};\nmodule.exports = (o) => '\\u001b]5113;ds=line;variant=' + o.variant + (o.mark ? ';mark=' + o.mark : '') + '\\u0007' + '\\u001b[38;2;' + HUE[o.variant] + (BOLD.includes(o.variant) ? ';1' : '') + 'm' + o.text + '\\u001b[0m' + '\\u001b]5113;end\\u0007';\n`,
    [`${dir}/ui/place.js`]: `// Says which place is printed, and in which state.\nmodule.exports = (id, state) => '\\u001b]5113;place=' + id + ';state=' + state + '\\u0007';\n`,
    [`${dir}/show.js`]: `// Prints the place PL-01 through the components of the design system. ${marks.places[0].marks.map((m) => m.id).join(' ')}\nconst line = require('./ui/line.js');\nconst place = require('./ui/place.js');\nprocess.stdout.write(place('PL-01', 'default'));\nfor (const o of ${JSON.stringify(lines)}) process.stdout.write(line(o) + '\\n');\n`,
    [`${tests}/spec-tests/openers.json`]: J({ openers: [{ place: 'PL-01', state: 'default', run: `node ${dir}/show.js` }] }),
  };
}
export const terminalInterface = (dir = 'build', tests = 'checks') => ({ paths: [dir], components: `${dir}/ui`, open: { kind: 'terminal', openers: `${tests}/spec-tests/openers.json` } });
