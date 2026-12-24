// What code checks at every hand-in of something a person will meet: the
// prototype, each sprint, the whole product. Nobody judges these: the same
// files give the same answer every time.
//
//   source   every look value in the interface code is a token; each component
//            is built once, in the components folder, and used from there
//   choice   each mark of the wireframes shows as the one component the
//            choosing rules computed, and nothing can be acted on without a mark
//   running  code opens every place in every state the wireframes list, reads
//            what really shows (a page in a browser, the text of a terminal,
//            the speech sent to a voice) and compares the values in use with
//            the tokens the component definitions name
//
// And the tests: the orchestrator runs the product's test command itself and
// reads the runner's result for every single test.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolveToken, valuesOf, ASSETS_DIR } from './design.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const arr = (v) => (Array.isArray(v) ? v : []);
const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

// ---------- the tests, read test by test ----------
// TAP is what most runners print (Node's own does when nobody watches).
export function parseTap(output) {
  const out = [];
  for (const line of String(output || '').split(/\r?\n/)) {
    const m = /^\s*(not ok|ok)\b\s*\d*\s*-?\s*(.*)$/.exec(line);
    if (!m) continue;
    const directive = /\s#\s*(skip|todo)\b/i.exec(m[2]);
    out.push({ name: m[2].replace(/\s#\s*(skip|todo)\b.*$/i, '').trim(), ok: m[1] === 'ok', skipped: Boolean(directive) });
  }
  return out;
}
// JUnit XML is what nearly every other runner can write.
export function parseJunit(xml) {
  const out = [];
  const unescape = (s) => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  const re = /<testcase\b([^>]*?)(\/>|>([\s\S]*?)<\/testcase>)/g;
  for (let m; (m = re.exec(String(xml || '')));) {
    const attr = (k) => { const a = new RegExp(`\\b${k}="([^"]*)"`).exec(m[1]); return a ? unescape(a[1]) : ''; };
    const body = m[3] || '';
    out.push({ name: `${attr('classname')} ${attr('name')}`.trim(), ok: !/<(failure|error)\b/.test(body), skipped: /<skipped\b/.test(body) });
  }
  return out;
}
// The results of one run: [{ name, ok, skipped }], or the reason none can be read.
export function testResults(plan, cwd, stdout) {
  const report = plan && plan.test_report && typeof plan.test_report === 'object' ? plan.test_report : {};
  const format = String(report.format || 'tap');
  let text = stdout;
  if (typeof report.path === 'string' && report.path.trim()) {
    const file = path.resolve(cwd, report.path.trim());
    try { text = fs.readFileSync(file, 'utf8'); } catch { return { tests: [], problem: `The test command wrote no result file at "${report.path}" (the build plan names it under "test_report").` }; }
  }
  const tests = format === 'junit' ? parseJunit(text) : format === 'tap' ? parseTap(text) : null;
  if (!tests) return { tests: [], problem: `The build plan gives "test_report": { "format": "${format}" }. The orchestrator reads "tap" or "junit".` };
  if (!tests.length) return { tests, problem: `The run names no single test, so nothing says which rule each test proves. The orchestrator reads the result of every test from the runner: ${format === 'tap' ? 'TAP lines ("ok 1 - R-01 refuses a second booking") on its output' : 'a JUnit XML file'}. The Solution Architect names how in the build plan: "test_report": { "format": "tap" | "junit", "path": "<the file the test command writes, when it is not its output>" }.` };
  return { tests, problem: null };
}
// The text of every test file the checker wrote: the files in a folder named
// spec-tests inside a test path.
export function checkerTestTexts(cwd, testPaths) {
  const out = [];
  const walk = (dir, inside) => {
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const file = path.join(dir, e.name);
      if (e.isDirectory()) { if (e.name !== 'node_modules' && e.name !== '.git') walk(file, inside || e.name === 'spec-tests'); }
      else if (inside && e.isFile()) { try { out.push(fs.readFileSync(file, 'utf8')); } catch { /* unreadable: holds nothing */ } }
    }
  };
  for (const rel of arr(testPaths)) walk(path.resolve(cwd, String(rel)), false);
  return out;
}
// Does this text name this id, and not a longer one that starts with it?
export const namesId = (id, text) => new RegExp(`(^|[^A-Za-z0-9-])${id}(?![A-Za-z0-9-])`).test(text);
// Which ids a run proves. An id is proven when a test named with it ran and
// passed, and no test named with it failed or was skipped.
export function provenBy(tests, ids, checkerTests = null) {
  const proven = [];
  const unproven = [];
  const holds = namesId;
  for (const id of ids) {
    const named = tests.filter((t) => holds(id, t.name));
    const bad = named.filter((t) => !t.ok || t.skipped);
    if (!named.length) unproven.push({ id, why: 'no test that ran is named with it' });
    else if (checkerTests !== null && !checkerTests.some((text) => holds(id, text))) unproven.push({ id, why: 'the tests named with it are the maker\'s own: no file in a spec-tests folder holds it' });
    else if (bad.length) unproven.push({ id, why: `"${bad[0].name}" ${bad[0].skipped ? 'was skipped' : 'failed'}` });
    else proven.push({ id, tests: named.map((t) => t.name) });
  }
  return { proven, unproven };
}

// ---------- the model, as the readers need it ----------
// Every component with the raw value each part takes for each property, in
// every variant and state; every token value; the choices; the messages.
export function packModel(model, { texts = {}, exceptions = { data: [], embedded: [] }, solutionDir = null } = {}) {
  const table = model.tokens.table;
  const components = {};
  for (const c of arr(model.components && model.components.components)) {
    const resolved = {};
    for (const v of c.variants) {
      resolved[v.id] = {};
      for (const s of c.states) {
        resolved[v.id][s] = {};
        for (const p of c.parts) {
          const props = {};
          for (const [prop, token] of Object.entries(valuesOf(c, p.id, v.id, s))) { const raw = resolveToken(table, token); if (raw !== null) props[prop] = raw; }
          resolved[v.id][s][p.id] = props;
        }
      }
    }
    components[c.id] = { acts: c.acts, variants: c.variants.map((v) => v.id), states: c.states, parts: c.parts.map((p) => p.id), resolved };
  }
  const tokens = [...new Set([...table.keys()].map((k) => resolveToken(table, k)).filter((v) => v !== null && v !== '').map(String))];
  let assets = [];
  if (solutionDir) {
    const dir = path.join(solutionDir, ASSETS_DIR);
    const walk = (d) => { let names = []; try { names = fs.readdirSync(d, { withFileTypes: true }); } catch { return; } for (const n of names) { if (n.isDirectory()) walk(path.join(d, n.name)); else assets.push(sha(fs.readFileSync(path.join(d, n.name)))); } };
    walk(dir);
  }
  return { components, tokens, choices: arr(model.choices && model.choices.choices), messages: texts, exceptions: { data: exceptions.data, embedded: exceptions.embedded.map((e) => e.service) }, limits: { target: (model.meanings.limits || {}).target || null }, assets, assets_dir: ASSETS_DIR };
}

// ---------- source ----------
const NAMED_COLOURS = new Set('aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen'.split(' '));
const LOOK_PROP = /^(color|background(-color|-image)?|border(-(top|right|bottom|left|inline|block|start|end))*(-(color|width|radius|style))?|border-(top|bottom)-(left|right)-radius|outline(-color|-width|-offset)?|font(-family|-size|-weight)?|line-height|letter-spacing|padding(-(top|right|bottom|left|inline|block))?(-(start|end))?|margin(-(top|right|bottom|left|inline|block))?(-(start|end))?|gap|row-gap|column-gap|box-shadow|text-shadow|fill|stroke|opacity|width|height|(min|max)-(width|height)|flex-basis|inset|top|right|bottom|left|transition(-duration|-delay)?|animation(-duration|-delay)?|z-index|--[a-z0-9-]+)$/;
const BARE_NUMBER_PROPS = /^(font-weight|line-height|opacity|z-index)$/;
const TEXT_FILE = /\.(html?|css|scss|sass|less|styl|js|jsx|mjs|cjs|ts|tsx|vue|svelte|astro|php|erb|ejs|hbs|mustache|twig|liquid|py|rb|go|rs|java|kt|swift|dart|cs|ex|exs|elm|clj|lua|sh|txt|xml|ssml|svg|tmpl|tpl|njk|pug|jinja|j2)$/i;
const kebab = (s) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
// What is literal in the value of a look property, or null.
function literalIn(prop, value) {
  const v = value.replace(/var\(\s*--[a-zA-Z0-9-]+\s*(,[^)]*)?\)/g, ' ').replace(/url\([^)]*\)/g, ' url ');
  let m = /#[0-9a-fA-F]{3,8}\b/.exec(v);
  if (m) return m[0];
  m = /\b(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(\s*[\d.]/i.exec(v);
  if (m) return `${m[1]}(...)`;
  m = /(^|[^\w.-])(-?\d*\.?\d+)(px|rem|em|pt|pc|cm|mm|in|ch|ex|ms|s)\b/.exec(v);
  if (m && Number(m[2]) !== 0) return `${m[2]}${m[3]}`;
  for (const word of v.toLowerCase().split(/[^a-z]+/)) if (NAMED_COLOURS.has(word) && /color|background|border|outline|fill|stroke|shadow|^--/.test(prop)) return word;
  if (BARE_NUMBER_PROPS.test(prop)) { m = /(^|[\s,'"`])(-?\d*\.?\d+)([\s,;'"`]|$)/.exec(v); if (m && Number(m[2]) !== 0 && !(prop === 'opacity' && Number(m[2]) === 1)) return m[2]; }
  if (/url/.test(v) && /background/.test(prop)) return 'a picture';
  return null;
}

// The interface code against the design system. Returns [{ rule, file, line, text }].
//   files       the absolute paths to read
//   base        what a file is named against
//   components  the folder where each component is built once (null for a prototype)
//   cssNames    the names code generated for the tokens: Map name -> { tier, arranging }
//   due         the choices whose places must be there now
export function sourceCheck({ files, base, components = null, cssNames, readAs, due = [], exceptions = { data: [] }, known = [] }) {
  const findings = [];
  const say = (rule, file, line, text) => { if (findings.length < 80) findings.push({ rule, file: path.relative(base, file).split(path.sep).join('/'), line, text }); };
  const inComponents = (file) => Boolean(components) && (file === components || file.startsWith(components + path.sep));
  const built = new Map(); // component id -> files of the components folder that build it
  const marksSeen = new Set();
  const local = new Set();
  const texts = [];
  for (const file of files) {
    if (!TEXT_FILE.test(file)) continue;
    let body;
    try { if (fs.statSync(file).size > 2 * 1024 * 1024) continue; body = fs.readFileSync(file, 'utf8'); } catch { continue; }
    texts.push({ file, body });
    for (const m of body.matchAll(/(--[a-zA-Z0-9-]+)\s*:/g)) local.add(m[1]);
    for (const m of body.matchAll(/\bMK-\d{2,}\b/g)) marksSeen.add(m[0]);
  }
  const dataAttributes = new Set(exceptions.data.map((x) => x.attribute));
  for (const { file, body } of texts) {
    const lines = body.split(/\r?\n/);
    const inside = inComponents(file);
    lines.forEach((line, i) => {
      const n = i + 1;
      if (readAs === 'browser') {
        // Declarations of look properties, in a style sheet, a style attribute or a style object.
        for (const m of line.matchAll(/(^|[;{\s"'`,(])(--[a-zA-Z0-9-]+|[a-zA-Z][a-zA-Z-]*)\s*:\s*([^;{}]+)/g)) {
          if (m[1] === '(') continue; // the condition of a media query cannot take a token
          const prop = kebab(m[2]);
          if (!LOOK_PROP.test(prop)) continue;
          const lit = literalIn(prop, m[3]);
          if (lit) say('source', file, n, `${prop} is given the literal ${lit}. Every look value is a token of the design system (var(--<token>)).`);
        }
        for (const m of line.matchAll(/["'`](#[0-9a-fA-F]{3,8})["'`]/g)) if (/^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(m[1]) && !/href|url|id\s*[=:]/i.test(line)) say('source', file, n, `the colour ${m[1]} is written out. Every look value is a token of the design system.`);
        for (const m of line.matchAll(/var\(\s*(--[a-zA-Z0-9-]+)/g)) {
          const t = cssNames.get(m[1]);
          if (!t) { if (!local.has(m[1])) say('source', file, n, `${m[1]} is no token of the design system.`); continue; }
          if (t.tier === 'primitive') { say('source', file, n, `${m[1]} is a primitive. Only the semantic tokens point at a primitive; everything else takes a semantic or a component token, which says what the value is for.`); continue; }
          if (!inside && !t.arranging) say('source', file, n, `${m[1]} is used outside ${components ? 'the components folder' : 'a component'}. A place arranges components with the spacing, sizing and layout tokens; every other value belongs to a component, which the design system styles.`);
        }
        if (/<link\b[^>]*rel=["']?stylesheet[^>]*href=["']?(https?:)?\/\//i.test(line) || /@import\s+(url\()?["']?(https?:)?\/\//i.test(line)) say('source', file, n, 'a style sheet is loaded from outside the product. The look comes from the design system alone.');
        if (!inside && components && /data-ds\b|dataset\.ds\b|dataDs\b/.test(line)) say('source', file, n, 'data-ds is written outside the components folder. A component is built once, there, and used from there: nothing else may call itself one.');
        for (const m of line.matchAll(/data-from\s*=\s*["'{`]+([^"'`}]+)/g)) if (!dataAttributes.has(m[1])) say('exception', file, n, `a value is said to come from "${m[1]}" (data-from), and no exception of this product names that attribute of the spec.`);
        if (inside) for (const m of line.matchAll(/data-ds["']?\s*[=:]\s*[{(]?\s*["'`]([a-z0-9-]+)["'`]/g)) built.set(m[1], new Set([...(built.get(m[1]) || []), file]));
      } else {
        const raw = readAs === 'terminal' ? /\\x1[bB]\[|\\033\[|\\u001[bB]\[|\\e\[|\u001b\[/ : /<\s*(prosody|emphasis|voice|break)\b/i;
        if (!inside && raw.test(line)) say('source', file, n, readAs === 'terminal' ? 'a colour or style sequence is written outside the components folder. Text is styled by a component of the design system, built once, there.' : 'speech is shaped (prosody, emphasis, voice or a pause) outside the components folder. Speech is shaped by a component of the design system, built once, there.');
        const marker = readAs === 'terminal' ? /5113;/ : /["'`]ds=/;
        if (!inside && components && marker.test(line)) say('source', file, n, 'a component marker is written outside the components folder. A component is built once, there, and used from there.');
        if (inside) for (const m of line.matchAll(/\bds=([a-z0-9-]+)/g)) built.set(m[1], new Set([...(built.get(m[1]) || []), file]));
      }
    });
  }
  if (components) {
    for (const id of new Set(due.map((c) => c.component))) {
      const where = [...(built.get(id) || [])];
      if (!where.length) say('source', components, 0, `the component "${id}" is built nowhere in the components folder, and marks of the wireframes resolve to it.`);
      else if (where.length > 1) say('source', where[1], 0, `the component "${id}" is built in ${where.length} files (${where.map((f) => path.relative(base, f)).join(', ')}). Each component is built once.`);
    }
    for (const id of built.keys()) if (!known.includes(id)) say('source', [...built.get(id)][0], 0, `"${id}" is built as a component, and the design system holds no component of that name.`);
  }
  for (const c of due) if (!marksSeen.has(c.mark)) say('choice', base, 0, `mark ${c.mark} (${c.kind} "${c.meaning}") stands nowhere in the interface code. Each thing the wireframes mark carries its mark where it is built.`);
  return findings;
}

// ---------- running: a terminal ----------
const ANSI_NAMES = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white'];
// A colour as a token states it, in the one form the comparison uses.
function terminalColour(raw) {
  const v = String(raw ?? '').trim().toLowerCase();
  if (!v || v === 'default') return 'default';
  let m = /^#([0-9a-f]{6})$/.exec(v);
  if (m) return `#${m[1]}`;
  m = /^#([0-9a-f]{3})$/.exec(v);
  if (m) return `#${m[1].split('').map((c) => c + c).join('')}`;
  m = /^(bright-)?([a-z]+)$/.exec(v);
  if (m && ANSI_NAMES.includes(m[2])) return `ansi:${(m[1] ? 90 : 30) + ANSI_NAMES.indexOf(m[2])}`;
  m = /^(?:256:)?(\d{1,3})$/.exec(v);
  if (m) return `256:${Number(m[1])}`;
  return v;
}
const flag = (raw) => (/^(on|true|yes|1)$/i.test(String(raw ?? '').trim()) ? 'on' : 'off');
const SPAN_KEYS = ['ds', 'variant', 'part', 'mark', 'message', 'state', 'place', 'from'];
const parseMarker = (body) => Object.fromEntries(String(body).split(';').map((kv) => kv.split('=')).filter(([k, v]) => SPAN_KEYS.includes(k) && v !== undefined).map(([k, v]) => [k, v.trim()]));
// What a terminal shows: the text in order, each piece with the component it
// stands in and the style it is printed in.
export function parseTerminal(output) {
  const runs = [];
  const spans = [];
  const stack = [];
  let place = null;
  const sgr = { fg: 'default', bg: 'default', bold: 'off', dim: 'off', italic: 'off', underline: 'off', inverse: 'off' };
  const re = /\u001b\]5113;([^\u0007\u001b]*)(?:\u0007|\u001b\\)|\u001b\[([0-9;]*)m|\u001b\[[0-9;?]*[A-Za-z]|\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)/g;
  let at = 0;
  const text = (s) => { if (!s) return; const span = [...stack].reverse().find((x) => x.ds) || null; const part = stack.length && stack[stack.length - 1].part ? stack[stack.length - 1].part : 'root'; if (span) span.text += s; for (const x of stack) if (x !== span && x.message) x.text += s; runs.push({ text: s, span, part, actual: { ...sgr } }); };
  const output2 = String(output || '');
  for (let m; (m = re.exec(output2));) {
    text(output2.slice(at, m.index));
    at = re.lastIndex;
    if (m[1] !== undefined) {
      if (m[1].trim() === 'end') { stack.pop(); continue; }
      const mk = parseMarker(m[1]);
      if (mk.place) { place = { place: mk.place, state: mk.state || '' }; continue; }
      const span = { ...mk, text: '' };
      stack.push(span);
      if (mk.ds) spans.push(span);
    } else if (m[2] !== undefined) {
      const codes = (m[2] || '0').split(';').map(Number);
      for (let i = 0; i < codes.length; i++) {
        const c = codes[i];
        if (c === 0) Object.assign(sgr, { fg: 'default', bg: 'default', bold: 'off', dim: 'off', italic: 'off', underline: 'off', inverse: 'off' });
        else if (c === 1) sgr.bold = 'on'; else if (c === 2) sgr.dim = 'on'; else if (c === 3) sgr.italic = 'on'; else if (c === 4) sgr.underline = 'on'; else if (c === 7) sgr.inverse = 'on';
        else if (c === 22) { sgr.bold = 'off'; sgr.dim = 'off'; } else if (c === 23) sgr.italic = 'off'; else if (c === 24) sgr.underline = 'off'; else if (c === 27) sgr.inverse = 'off';
        else if ((c >= 30 && c <= 37) || (c >= 90 && c <= 97)) sgr.fg = `ansi:${c}`;
        else if ((c >= 40 && c <= 47) || (c >= 100 && c <= 107)) sgr.bg = `ansi:${c - 10}`;
        else if (c === 39) sgr.fg = 'default'; else if (c === 49) sgr.bg = 'default';
        else if (c === 38 || c === 48) {
          const key = c === 38 ? 'fg' : 'bg';
          if (codes[i + 1] === 5) { sgr[key] = `256:${codes[i + 2]}`; i += 2; } else if (codes[i + 1] === 2) { sgr[key] = `#${[codes[i + 2], codes[i + 3], codes[i + 4]].map((x) => Number(x || 0).toString(16).padStart(2, '0')).join('')}`; i += 4; }
        }
      }
    }
  }
  text(output2.slice(at));
  return { place, runs, spans };
}

// ---------- running: speech ----------
// What is sent to a voice, as SSML: the words in order, each piece with the
// component it stands in and how it is spoken.
export function parseSpeech(ssml) {
  const runs = [];
  const spans = [];
  const stack = [];
  const shape = [];
  let place = null;
  const re = /<\s*(\/?)\s*([a-zA-Z:]+)([^>]*?)(\/?)\s*>/g;
  const attr = (s, k) => { const a = new RegExp(`\\b${k}\\s*=\\s*["']([^"']*)["']`).exec(s); return a ? a[1] : null; };
  const now = () => Object.assign({ voice: 'default', rate: 'default', pitch: 'default', volume: 'default', emphasis: 'default', pause: 'none' }, ...shape.map((x) => x.set));
  const text = (s) => { if (!s.trim()) return; const span = [...stack].reverse().find((x) => x.ds) || null; const part = stack.length && stack[stack.length - 1].part ? stack[stack.length - 1].part : 'root'; if (span) span.text += s; for (const x of stack) if (x !== span && x.message) x.text += s; runs.push({ text: s, span, part, actual: { ...now(), pause: span && span.pause ? span.pause : 'none' } }); };
  const body = String(ssml || '');
  let at = 0;
  for (let m; (m = re.exec(body));) {
    text(body.slice(at, m.index));
    at = re.lastIndex;
    const [closing, tag, rest] = [m[1] === '/', m[2].toLowerCase(), m[3]];
    if (tag === 'mark') {
      const name = attr(rest, 'name') || '';
      if (name.trim() === 'end') { stack.pop(); continue; }
      const mk = parseMarker(name);
      if (mk.place) { place = { place: mk.place, state: mk.state || '' }; continue; }
      const span = { ...mk, text: '', pause: null };
      stack.push(span);
      if (mk.ds) spans.push(span);
    } else if (tag === 'break') {
      const span = [...stack].reverse().find((x) => x.ds);
      if (span) span.pause = attr(rest, 'time') || attr(rest, 'strength') || 'default';
      else runs.push({ text: '(a pause)', span: null, part: 'root', actual: {} });
    } else if (['prosody', 'emphasis', 'voice'].includes(tag)) {
      if (closing) { const i = shape.map((x) => x.tag).lastIndexOf(tag); if (i >= 0) shape.splice(i, 1); } else {
        const set = tag === 'voice' ? { voice: attr(rest, 'name') || 'default' } : tag === 'emphasis' ? { emphasis: attr(rest, 'level') || 'moderate' } : Object.fromEntries(['rate', 'pitch', 'volume'].map((k) => [k, attr(rest, k)]).filter(([, v]) => v !== null));
        if (!m[4]) shape.push({ tag, set });
      }
    }
  }
  text(body.slice(at));
  return { place, runs, spans };
}

// What a terminal or a voice gave, against the design system.
function compareRuns(kind, parsed, packed, want) {
  const findings = [];
  const say = (rule, text) => { if (findings.length < 60) findings.push({ rule, text }); };
  const marker = kind === 'terminal' ? 'ESC ] 5113 ; place=<place id>;state=<state> BEL' : '<mark name="place=<place id>;state=<state>"/>';
  if (!parsed.place) return { opened: false, error: `What came out does not say which place it is (${marker}).`, findings };
  if (parsed.place.place !== want.place || parsed.place.state !== want.state) return { opened: false, error: `What opened is ${parsed.place.place}, state "${parsed.place.state}", not this place in this state.`, findings };
  const norm = (prop, raw) => (kind !== 'terminal' ? String(raw ?? '').trim().toLowerCase() || 'default' : prop === 'fg' || prop === 'bg' ? terminalColour(raw) : flag(raw));
  const defaults = kind === 'terminal' ? { fg: 'default', bg: 'default', bold: 'off', dim: 'off', italic: 'off', underline: 'off', inverse: 'off' } : { voice: 'default', rate: 'default', pitch: 'default', volume: 'default', emphasis: 'default', pause: 'none' };
  const said = new Set();
  const once = (rule, text) => { if (!said.has(text)) { said.add(text); say(rule, text); } };
  const data = new Map(packed.exceptions.data.map((x) => [x.attribute, x.property]));
  for (const run of parsed.runs) {
    if (!run.text.trim()) continue;
    const quote = `"${run.text.replace(/\s+/g, ' ').trim().slice(0, 40)}"`;
    if (!run.span) { once('element', `${quote} is ${kind === 'terminal' ? 'printed' : 'spoken'} outside any component of the design system.`); continue; }
    const def = packed.components[run.span.ds];
    if (!def) { once('element', `${quote} stands in the component "${run.span.ds}", which the design system does not hold.`); continue; }
    if (!def.variants.includes(run.span.variant || '')) { once('element', `${quote} stands in "${run.span.ds}" in the variant "${run.span.variant || ''}", which that component does not have (${def.variants.join(', ')}).`); continue; }
    if (!def.parts.includes(run.part)) { once('element', `${quote} stands in the part "${run.part}" of "${run.span.ds}", which has no such part.`); continue; }
    const state = run.span.state && def.states.includes(run.span.state) ? run.span.state : 'default';
    const expected = ((def.resolved[run.span.variant] || {})[state] || {})[run.part] || {};
    const free = run.span.from && data.has(run.span.from) ? data.get(run.span.from) : null;
    if (run.span.from && !data.has(run.span.from)) once('exception', `${quote} says a value of it comes from "${run.span.from}", and no exception of this product names that attribute of the spec.`);
    for (const prop of Object.keys(defaults)) {
      if (prop === free) continue;
      const should = prop in expected ? norm(prop, expected[prop]) : defaults[prop];
      const is = kind === 'terminal' ? run.actual[prop] : String(run.actual[prop] ?? defaults[prop]).trim().toLowerCase();
      if (is !== should) once('values', `${quote} (${run.span.ds}, ${run.span.variant}${run.part === 'root' ? '' : `, part ${run.part}`}): its ${prop} is ${is}, and the design system gives it ${should}.`);
    }
  }
  const here = packed.choices.filter((c) => c.place === want.place && c.states.includes(want.state));
  for (const c of here) {
    const span = parsed.spans.find((s) => s.mark === c.mark);
    if (!span || !span.text.trim()) { say('choice', `Mark ${c.mark} (${c.kind} "${c.meaning}") does not show. The wireframes put it in this place in this state.`); continue; }
    if (span.ds !== c.component || span.variant !== c.variant) say('choice', `Mark ${c.mark} (${c.kind} "${c.meaning}") shows as ${span.ds || 'no component'}${span.variant ? `, ${span.variant}` : ''}. The choosing rules give it ${c.component}, ${c.variant} (question ${c.question}: ${c.ask}).`);
    if (c.message && span.message !== c.message) say('message', `Mark ${c.mark} does not show message ${c.message}.`);
  }
  for (const span of parsed.spans) {
    if (span.mark && !here.some((c) => c.mark === span.mark)) say('choice', `Something carries mark ${span.mark}, which the wireframes do not put in this place in this state.`);
    if (!span.message) continue;
    const words = packed.messages[span.message];
    const shown = span.text.replace(/\s+/g, ' ').trim();
    if (!words) { say('message', `Message ${span.message} shows, and the catalogue does not hold it.`); continue; }
    const fits = Object.values(words).some((w) => new RegExp(`^${String(w).replace(/\s+/g, ' ').trim().replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\\?\{[^{}]*\\?\}/g, '.+')}$`).test(shown));
    if (!fits) say('message', `Message ${span.message} reads "${shown.slice(0, 120)}", and the catalogue words it "${String(Object.values(words)[0]).slice(0, 120)}".`);
  }
  return { opened: true, findings };
}

// ---------- running ----------
// The browser the orchestrator reads pages with: the one named in
// ATELIER_BROWSER, or the first Chrome or Chromium found on this machine.
export function findBrowser() {
  const named = (process.env.ATELIER_BROWSER || '').trim();
  if (named) return fs.existsSync(named) ? named : null;
  const fixed = ['/opt/pw-browsers/chromium', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/snap/bin/chromium',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'];
  for (const p of fixed) { try { if (fs.statSync(p).isFile()) return p; } catch { /* next */ } }
  for (const name of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'chrome', 'msedge']) {
    const r = spawnSync(process.platform === 'win32' ? 'where' : 'which', [name], { encoding: 'utf8' });
    const found = r.status === 0 ? r.stdout.split(/\r?\n/)[0].trim() : '';
    if (found) return found;
  }
  return null;
}
// What stands in the way of reading a page on this machine, or null. Asked
// at the start as well, so that nobody finds out at the end of a phase.
export function browserProblem() {
  if (typeof WebSocket === 'undefined') return `This machine runs Node ${process.versions.node}, and reading a page in a browser needs Node 22 or later. Install a newer Node.`;
  if (findBrowser()) return null;
  const named = (process.env.ATELIER_BROWSER || '').trim();
  return named ? `ATELIER_BROWSER names "${named}", and nothing is there.` : 'No Chrome or Chromium was found on this machine. Install Google Chrome or Chromium, or name the browser that is there: ATELIER_BROWSER=<path to it>.';
}
const OPENERS_HELP = 'The openers say how each place is brought into each state: { "openers": [{ "place": "PL-01", "state": "default", "url": "<a page, or a path>", "steps": [{ "click": "<selector>" }, { "fill": "<selector>", "value": "..." }, { "for": "<selector>" }] }] } for a product read in a browser (it is opened at every size the users\' devices have; where a small screen is reached another way, "on": { "phone": [<steps>] } gives the steps there), and { "place": "PL-01", "state": "default", "run": "<a command that prints that place in that state>" } for one read as a terminal or as speech.';
export function readOpeners(file) {
  let data;
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return { openers: [], problem: `${fs.existsSync(file) ? `The openers file is not valid JSON (${e.message}).` : 'The openers file is missing.'} ${OPENERS_HELP}` }; }
  return { openers: arr(data && data.openers).filter((o) => o && typeof o === 'object'), problem: null };
}

// Opens every place and state that is due and compares what shows with the
// design system. Returns { problems: [text], places: [{ place, state, opened, error, findings }] }.
//   due     [{ place, state }] that must be openable now
//   kind    browser | terminal | speech
//   sizes   what a page is opened at, for a browser (screens.mjs)
export function runningCheck({ kind, sizes = [], cwd, start = null, base = null, wait = null, openers, due, packed, timeout = 120 }) {
  const problems = [];
  const mine = [];
  for (const d of due) {
    const o = openers.find((x) => x.place === d.place && x.state === d.state);
    if (!o) { problems.push(`${d.place}, state "${d.state}": no opener brings it up, so it cannot be read. A place or a state that cannot be opened fails.`); continue; }
    if (kind === 'browser' ? typeof o.url !== 'string' || !o.url.trim() : typeof o.run !== 'string' || !o.run.trim()) { problems.push(`${d.place}, state "${d.state}": its opener names no ${kind === 'browser' ? '"url"' : '"run" command'}.`); continue; }
    mine.push(o);
  }
  let places = [];
  if (kind === 'browser' && mine.length) {
    const lack = browserProblem();
    if (lack) return { problems: [`${lack} The pages cannot be read without it, and the orchestrator does not take anyone's word for what a page shows.`], places: [] };
    const chrome = findBrowser();
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'atelier-read-'));
    try {
      const [inFile, outFile] = [path.join(tmp, 'in.json'), path.join(tmp, 'out.json')];
      fs.writeFileSync(inFile, JSON.stringify({ chrome, cwd, start, base, wait, openers: mine, sizes, model: packed }));
      const r = spawnSync(process.execPath, [path.join(HERE, 'read-browser.mjs'), inFile, outFile], { encoding: 'utf8', timeout: (timeout + mine.length * sizes.length * 30) * 1000 });
      let out = null;
      try { out = JSON.parse(fs.readFileSync(outFile, 'utf8')); } catch { /* told below */ }
      if (!out) return { problems: [`The pages could not be read: the reader ${r.error ? `stopped (${r.error.message})` : `ended with exit code ${r.status}`}.${r.stderr ? ` ${r.stderr.trim().slice(-400)}` : ''}`], places: [] };
      if (!out.ok) return { problems: [`The pages could not be read: ${out.error}`], places: [] };
      places = out.places;
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  } else if (mine.length) {
    for (const o of mine) {
      const r = spawnSync(o.run, { cwd, shell: true, encoding: 'utf8', input: typeof o.stdin === 'string' ? o.stdin : '', timeout: timeout * 1000, maxBuffer: 16 * 1024 * 1024, env: { ...process.env, CI: '1', FORCE_COLOR: '3', TERM: 'xterm-256color', COLORTERM: 'truecolor' } });
      if (r.error || r.status !== 0) { places.push({ place: o.place, state: o.state, opened: false, error: `"${o.run}" ${r.error ? `did not run (${r.error.message})` : `ended with exit code ${r.status}`}.${r.stderr ? ` ${String(r.stderr).trim().slice(-300)}` : ''}`, findings: [] }); continue; }
      const read = compareRuns(kind, kind === 'terminal' ? parseTerminal(r.stdout) : parseSpeech(r.stdout), packed, { place: o.place, state: o.state });
      places.push({ place: o.place, state: o.state, ...read });
    }
  }
  // What is off at every size is said once; what is off at some of them says where.
  const told = new Map();
  const tell = (p, line, once = false) => { if (!told.has(line)) told.set(line, []); if (p.size && !once) told.get(line).push(p.size); };
  for (const p of places) {
    if (!p.opened) tell(p, `${p.place}, state "${p.state}" cannot be opened: ${p.error} A place or a state that cannot be opened fails.`);
    for (const f of p.findings) if (f.rule !== 'opens') tell(p, `${p.place}, state "${p.state}": ${f.text}`, f.once);
  }
  const labels = sizes.map((s) => `${s.width}x${s.height}`);
  for (const [line, at] of told) {
    const where = [...new Set(at)];
    problems.push(where.length && where.length < labels.length ? `${line} (In a window of ${where.map((k) => { const s = sizes[labels.indexOf(k)]; return `${s.width} by ${s.height}, ${s.of[0]}`; }).join('; ')}.)` : line);
  }
  return { problems, places };
}
