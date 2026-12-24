// The page of the design system: what a product looks like, how it behaves
// and how it speaks, on one self-contained HTML file the user opens whenever
// they want. The orchestrator writes it from the files of the design system
// as they stand, whichever phase the product is in: what is not made yet is
// named, and never drawn as if it were. No agent writes it and nothing in it
// is retyped.
import fs from 'node:fs';
import path from 'node:path';
import { brandKeys, readManifest, listFiles } from './lib.mjs';
import { md } from './review.mjs';
import {
  FOUNDATIONS, tokenTable, resolveToken, tokensCss, componentsCss, specimen, refOf, parseColour, parsePx, contrast, valuesOf,
  CHOICES_FILE, MARKS_FILE, MEANINGS_FILE,
} from './design.mjs';

const MAX_IMAGE_BYTES = 400 * 1024;
const MAX_IMAGES_BYTES = 6 * 1024 * 1024;
const IMAGES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.webp': 'image/webp' };

const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const arr = (v) => (Array.isArray(v) ? v : []);
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const text = (v) => (typeof v === 'string' ? v.trim() : '');
const say = (id) => { const t = String(id ?? '').replace(/[.-]+/g, ' ').trim(); return t.charAt(0).toUpperCase() + t.slice(1); };
const readText = (dir, rel) => { try { return fs.readFileSync(path.join(dir, rel), 'utf8'); } catch { return ''; } };
const readData = (dir, rel) => { try { return obj(JSON.parse(readText(dir, rel).replace(/^\uFEFF/, ''))); } catch { return {}; } };
// A document without its own title, or nothing when only a title is there.
const docOf = (dir, rel) => readText(dir, rel).replace(/^\uFEFF?\s*#\s+[^\n]*(\n|$)/, '').trim();
// The empty template of a document is prose alone: what was written has sections.
const written = (dir, rel) => { const t = docOf(dir, rel); return /^##\s/m.test(t) ? md(t) : ''; };
const table = (head, rows) => `<div class="scroll"><table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
// A raw value put into a style attribute sets that one property and no other.
const inStyle = (v) => { const t = String(v ?? '').trim(); return /[;{}<>]|url\s*\(|expression\s*\(/i.test(t) ? '' : esc(t); };

// ---------- the look, read without judging it ----------
// The checks of the phase judge the files. This page shows what is there, a
// draft included, so an entry that is not whole yet is shown as far as it goes.
function readLook(dir) {
  const tokens = readData(dir, 'tokens.json');
  const known = tokenTable(tokens);
  const components = arr(readData(dir, 'components.json').components).filter((c) => c && text(c.id)).map((c) => {
    const target = refOf(c.target);
    const parts = arr(c.parts).map((p) => ({ id: text(p && p.id), element: text(p && p.element) })).filter((p) => p.id);
    return {
      id: text(c.id), purpose: text(c.purpose), serves: arr(c.serves).map(text).filter(Boolean), arranges: text(c.arranges), element: text(c.element),
      variants: arr(c.variants).map((v) => ({ id: text(v && v.id), means: text(v && v.means) })).filter((v) => v.id),
      states: arr(c.states).map(text).filter(Boolean), parts: parts.length ? parts : [{ id: 'root', element: '' }],
      target: target && known.has(target) ? target : null,
      values: arr(c.values).map((v) => ({ part: text(v && v.part) || 'root', variant: text(v && v.variant) || '*', state: text(v && v.state) || '*', property: text(v && v.property), token: refOf(v && v.token) })).filter((v) => v.property && known.has(v.token)),
    };
  });
  return { tokens, known, components, foundations: readData(dir, 'foundations.json'), choosing: readData(dir, 'choosing.json') };
}

// ---------- one token, shown as what it is ----------
const isColour = (v) => Boolean(parseColour(v)) || /^(hsla?|hwb|lab|lch|oklab|oklch|color)\(/i.test(String(v ?? '').trim());
function tokenSample(value, foundation, usedAs) {
  const v = inStyle(value);
  if (!v) return '';
  if (isColour(value)) return `<span class="swatch" style="background:${v}"></span>`;
  const px = parsePx(value);
  if (usedAs.has('border-radius')) return `<span class="shape" style="border-radius:${v}"></span>`;
  if ([...usedAs].some((p) => /^(border|outline)(-[a-z]+)?-width$/.test(p))) return `<span class="shape" style="border-width:${v}"></span>`;
  if (foundation === 'elevation' || usedAs.has('box-shadow')) return `<span class="raised" style="box-shadow:${v}"></span>`;
  if (foundation === 'typography' || [...usedAs].some((p) => p.startsWith('font-'))) {
    if (usedAs.has('font-weight') || (/^[1-9]00$/.test(String(value).trim()))) return `<span class="type" style="font-weight:${v}">Aa 123</span>`;
    if (px !== null) return `<span class="type" style="font-size:${Math.min(px, 72)}px">Aa 123</span>`;
    if (usedAs.has('font-family') || String(value).includes(',')) return `<span class="type" style="font-family:${v}">Aa Bb Cc 0123456789</span>`;
    return '';
  }
  if (px !== null && px > 0 && ['spacing', 'sizing'].includes(foundation)) return `<span class="bar" style="width:${Math.min(px, 280)}px"></span>`;
  return '';
}

function tokenCards(look, keys) {
  const usedAs = new Map();
  const note = (key, property) => { for (let k = key; k && look.known.has(k); k = refOf(look.known.get(k).value)) { if (usedAs.has(k) && usedAs.get(k).has(property)) break; usedAs.set(k, (usedAs.get(k) || new Set()).add(property)); } };
  for (const c of look.components) for (const v of c.values) note(v.token, v.property);
  return `<div class="tokens">${keys.map((key) => {
    const t = look.known.get(key);
    const value = resolveToken(look.known, key);
    const mine = parseColour(value);
    const pairs = arr(t.goes_with).map((name) => { const other = parseColour(resolveToken(look.known, `semantic.${name}`)); return mine && other ? `${say(name)}: contrast ${contrast(mine, other).toFixed(1)} to 1` : say(name); });
    return `<article class="token">${tokenSample(value, text(t.foundation), usedAs.get(key) || new Set())}<h4>${esc(say(t.path))}</h4><p class="value"><code>${esc(value ?? 'points at nothing')}</code></p>${text(t.means) ? `<p>${esc(t.means)}</p>` : ''}${text(t.use_when) || text(t.never_when) || pairs.length ? `<details><summary>When to use it</summary>${text(t.use_when) ? `<p><strong>When.</strong> ${esc(t.use_when)}</p>` : ''}${text(t.never_when) ? `<p><strong>Never.</strong> ${esc(t.never_when)}</p>` : ''}${pairs.length ? `<p><strong>Goes with.</strong> ${esc(pairs.join('; '))}</p>` : ''}</details>` : ''}</article>`;
  }).join('')}</div>`;
}

// ---------- the sections ----------
const TITLES = { colour: 'Colour', typography: 'Type', spacing: 'Spacing', sizing: 'Size', layout: 'Layout', shape: 'Shape', elevation: 'What lies above what', icons: 'Icons', motion: 'Motion', timing: 'Timing' };

function recognisable(rulesDir, lookDir) {
  const rows = [];
  for (const [part, dir] of [['rules', rulesDir], ['look', lookDir]]) {
    const sys = readManifest(dir, part) || {};
    for (const key of brandKeys(part, sys)) {
      const fact = obj(obj(sys.brand)[key]);
      if (!text(String(fact.value ?? ''))) continue;
      rows.push([esc(say(key)), esc(fact.value), fact.source === 'assumption' ? (text(fact.confirmed_words) ? `Proposed, and confirmed in your words: “${esc(fact.confirmed_words)}”` : 'Proposed, not confirmed by you yet') : `From ${esc(fact.source || 'an unnamed source')}`]);
    }
  }
  const root = path.join(lookDir, 'assets');
  let left = MAX_IMAGES_BYTES;
  const others = [];
  const pictures = [];
  for (const file of fs.existsSync(root) ? listFiles(root) : []) {
    const rel = path.relative(root, file).split(path.sep).join('/');
    const mime = IMAGES[path.extname(file).toLowerCase()];
    const size = fs.statSync(file).size;
    if (!mime || size > MAX_IMAGE_BYTES || size > left) { others.push(rel); continue; }
    left -= size;
    pictures.push(`<figure><img alt="${esc(rel)}" src="data:${mime};base64,${fs.readFileSync(file).toString('base64')}"><figcaption>${esc(rel)}</figcaption></figure>`);
  }
  if (!rows.length && !pictures.length && !others.length) return '';
  return `${rows.length ? table(['', 'What it is', 'Where it comes from'], rows) : ''}${pictures.length ? `<div class="pictures">${pictures.join('')}</div>` : ''}${others.length ? `<p class="muted">Kept with the design system and not shown on this page: ${others.map((o) => `<code>${esc(o)}</code>`).join(', ')}.</p>` : ''}`;
}

function foundationSections(look) {
  const given = obj(look.foundations.foundations);
  const own = arr(look.foundations.own).filter((o) => o && text(o.id));
  const asked = [...FOUNDATIONS.map(([id, question]) => ({ id, question, title: TITLES[id] || say(id), ...obj(given[id]) })), ...own.map((o) => ({ ...o, title: say(o.id) }))];
  const shown = [...look.known].filter(([, t]) => t.tier === 'semantic');
  const out = [];
  const leftOut = [];
  for (const f of asked) {
    const keys = shown.filter(([, t]) => text(t.foundation) === f.id).map(([k]) => k);
    if (f.applies === false) leftOut.push(f);
    if (!text(f.answer) && !keys.length) continue;
    out.push({ id: `f-${f.id}`, title: f.title, html: `${text(f.answer) ? `<p class="lead">${esc(f.answer)}</p>` : ''}${keys.length ? tokenCards(look, keys) : ''}${f.id === 'typography' && keys.length ? '<p class="muted">A typeface shows as itself here only on a device that has it.</p>' : ''}` });
  }
  const ids = new Set(asked.map((f) => f.id));
  const rest = shown.filter(([, t]) => !ids.has(text(t.foundation))).map(([k]) => k);
  if (rest.length) out.push({ id: 'f-values', title: out.length ? 'Other values' : 'Colours, sizes and other values', html: tokenCards(look, rest) });
  if (leftOut.length) out.push({ id: 'f-left-out', title: 'What this product does without', html: table(['', 'Why'], leftOut.map((f) => [esc(f.title), esc(f.why)])) });
  return out;
}

// Where a component shows, from what the workshop computed for each mark of
// the wireframes. Only a product has places, a published version has none.
function placesOf(solutionDir) {
  const names = new Map(arr(readData(solutionDir, MARKS_FILE).places).filter((p) => p && p.id).map((p) => [p.id, text(p.name) || p.id]));
  const out = new Map();
  for (const c of arr(readData(solutionDir, CHOICES_FILE).choices)) out.set(c.component, (out.get(c.component) || new Set()).add(names.get(c.place) || c.place));
  return out;
}

const NOT_A_PAGE = new Set(['fg', 'bg', 'bold', 'dim', 'italic', 'underline', 'inverse', 'voice', 'rate', 'pitch', 'volume', 'emphasis', 'pause']);
const SPOKEN = new Set(['voice', 'rate', 'pitch', 'volume', 'emphasis', 'pause']);
const isOn = (v) => v !== undefined && !/^(|off|no|none|false|0)$/i.test(String(v ?? '').trim());

// The ground a sample stands on: white, or near black for text that only
// reads on a dark ground and brings none of its own.
function groundFor(look, c, variant, state, property = 'color', ground = 'background-color') {
  const values = valuesOf(c, 'root', variant, state);
  if (values[ground]) return 'light';
  const own = values[property];
  const ink = own ? parseColour(resolveToken(look.known, own)) : null;
  return ink && contrast(ink, [255, 255, 255]) < contrast(ink, [20, 21, 24]) ? 'dark' : 'light';
}
function lineSample(look, c, variant, state) {
  const v = Object.fromEntries(Object.entries(valuesOf(c, 'root', variant.id, state)).map(([p, key]) => [p, resolveToken(look.known, key)]));
  const style = [isColour(v.fg) ? `color:${inStyle(v.fg)}` : '', isColour(v.bg) ? `background:${inStyle(v.bg)}` : '', isOn(v.bold) ? 'font-weight:700' : '', isOn(v.dim) ? 'opacity:.6' : '', isOn(v.italic) ? 'font-style:italic' : '', isOn(v.underline) ? 'text-decoration:underline' : '', isOn(v.inverse) ? 'filter:invert(1)' : ''].filter(Boolean).join(';');
  return `<span class="line" style="${style}">${esc(say(variant.id))}</span>`;
}

function componentHtml(look, c, meanings, places) {
  const designed = c.values.length > 0 && c.variants.length > 0;
  const kind = c.values.some((v) => SPOKEN.has(v.property)) ? 'speech' : c.values.some((v) => NOT_A_PAGE.has(v.property)) ? 'terminal' : 'page';
  const states = c.states.length ? c.states : ['default'];
  const at = places.get(c.id);
  const facts = [
    c.serves.length ? `<p><strong>Used to show:</strong> ${c.serves.map((m) => esc(meanings.get(m) || say(m))).join(' ')}</p>` : c.arranges ? `<p>${esc(c.arranges)}</p>` : '',
    at ? `<p><strong>Where it shows:</strong> ${esc([...at].join(', '))}</p>` : '',
  ].join('');
  if (!designed) return `<article class="component" id="c-${esc(c.id)}"><h3>${esc(say(c.id))}</h3><p>${esc(c.purpose)}</p>${facts}<p class="muted">On the list, and not designed yet.</p></article>`;
  const cell = (v, s) => (kind === 'page' ? `<div class="stage ${groundFor(look, c, v.id, s)}"><div class="ds"><template shadowrootmode="open"><style>:host{all:initial;display:block;font-family:system-ui,sans-serif}${componentsCss([c], 'from components.json', { held: true }).replace(/</g, '\\3c ')}</style>${specimen(c, v, s)}</template></div></div>` : `<div class="stage ${groundFor(look, c, v.id, s, 'fg', 'bg')}">${lineSample(look, c, v, s)}</div>`);
  const samples = kind === 'speech' ? '<p class="muted">This is spoken, so there is nothing to look at: its voice is in the values below.</p>' : '';
  const variants = c.variants.map((v) => `<div class="variant"><div><h4>${esc(say(v.id))}</h4><p>${esc(v.means)}</p></div>${kind === 'speech' ? '' : `<div class="states">${states.map((s) => `<figure>${cell(v, s)}<figcaption>${esc(s === 'default' ? 'at rest' : say(s).toLowerCase())}</figcaption></figure>`).join('')}</div>`}</div>`).join('');
  const rows = c.values.map((v) => [esc(say(v.part === 'root' ? 'the whole' : v.part)), esc(v.variant === '*' ? 'all' : say(v.variant)), esc(v.state === '*' ? 'all' : say(v.state)), `<code>${esc(v.property)}</code>`, esc(say(v.token.replace(/^(semantic|component)\./, ''))), `<code>${esc(resolveToken(look.known, v.token))}</code>`]);
  return `<article class="component" id="c-${esc(c.id)}"><h3>${esc(say(c.id))}</h3><p>${esc(c.purpose)}</p>${facts}${samples}${variants}<details><summary>Every value it takes</summary>${table(['Part', 'Variant', 'State', 'Property', 'Value from', 'Which is'], rows)}</details></article>`;
}

function behaviour(rulesDir) {
  const data = readData(rulesDir, 'patterns.json');
  const patterns = arr(data.patterns).filter((x) => x && x.id);
  if (!patterns.length) return docOf(rulesDir, 'patterns.md') ? md(docOf(rulesDir, 'patterns.md')) : '';
  const choose = arr(data.choose);
  return `${patterns.map((x) => `<article class="component"><h3>${esc(say(x.id))}</h3><p>${esc(x.when)}</p><dl>${[['It starts when', x.starts], ['The person sees', x.sees], ['When it takes long', x.long], ['When it fails', x.fails], ['Going back', x.back]].filter(([, v]) => text(v)).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl></article>`).join('')}${choose.length ? `<h3>Which one an action follows</h3>${table(['The first question that fits decides', 'It follows'], choose.map((x) => [esc(x.ask), esc(say(x.pattern))]))}` : ''}`;
}

const chosen = (look) => arr(look.choosing.families).filter((f) => f && arr(f.questions).length).map((f) => `<h3>${esc(say(f.kind))}</h3>${table(['The first question that fits decides', 'Component', 'Variant'], arr(f.questions).map((q) => [esc(q.ask), esc(say(obj(q.then).component)), esc(say(obj(q.then).variant))]))}`).join('');

// ---------- the page ----------
const STYLE = `
:root{--pg-bg:#f6f5f2;--pg-panel:#fff;--pg-ink:#1c1b19;--pg-muted:#66635d;--pg-line:#dedbd3;--pg-accent:#1f4e79;--pg-soft:#eef0f2}
:root{color-scheme:light}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]){--pg-bg:#15161a;--pg-panel:#1e2026;--pg-ink:#ecebe7;--pg-muted:#a9a69f;--pg-line:#33363d;--pg-accent:#8ab8e6;--pg-soft:#252a33}}
:root[data-theme=dark]{--pg-bg:#15161a;--pg-panel:#1e2026;--pg-ink:#ecebe7;--pg-muted:#a9a69f;--pg-line:#33363d;--pg-accent:#8ab8e6;--pg-soft:#252a33}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]){color-scheme:dark}}:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box}html{scroll-behavior:smooth;-webkit-text-size-adjust:100%}
body{margin:0;background:var(--pg-bg);color:var(--pg-ink);font:16px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
header.top,.frame{max-width:1240px;margin:0 auto;padding:0 20px}header.top{padding-top:32px;padding-bottom:12px}
h1{font-size:32px;line-height:1.2;margin:.1em 0 .35em;text-wrap:balance}h2{font-size:24px;margin:0 0 .5em}h3{font-size:18px;margin:1.2em 0 .4em}h4{font-size:15px;margin:.2em 0}
p{margin:.45em 0;max-width:72ch}.lead{font-size:18px}.muted,figcaption,.value{color:var(--pg-muted)}
.standing{margin:0;padding:0;list-style:none}.standing li{margin:.25em 0}
.frame{display:grid;grid-template-columns:210px minmax(0,1fr);gap:32px;padding-bottom:80px}
nav{position:sticky;top:0;align-self:start;max-height:100vh;overflow:auto;padding:20px 0;font-size:15px}nav a{display:block;padding:5px 0;color:var(--pg-muted);text-decoration:none}nav a:hover,nav a:focus-visible{color:var(--pg-ink);text-decoration:underline}
main>section{padding:20px 0 28px;border-top:1px solid var(--pg-line);scroll-margin-top:0}
.tokens{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:14px}
.token,.component,.missing{background:var(--pg-panel);border:1px solid var(--pg-line);border-radius:10px;padding:14px 16px;overflow:hidden}.component,.missing{margin:0 0 16px}.component>h3:first-child{margin-top:0}
.token p{font-size:14.5px;margin:.3em 0}.swatch{display:block;height:72px;margin:-14px -16px 12px;border-bottom:1px solid var(--pg-line)}
.bar{display:block;height:14px;max-width:100%;background:var(--pg-accent);margin-bottom:10px}.shape{display:block;width:72px;height:44px;border:2px solid var(--pg-ink);margin-bottom:10px}.raised{display:block;width:90px;height:48px;background:#fff;margin:6px 6px 16px}.type{display:block;line-height:1.25;margin-bottom:8px;overflow-wrap:anywhere}
.variant{display:grid;grid-template-columns:minmax(150px,240px) minmax(0,1fr);gap:18px;padding:14px 0;border-top:1px solid var(--pg-line)}.variant p{font-size:14.5px}
.states{display:flex;flex-wrap:wrap;gap:16px}.states figure{margin:0;max-width:100%}.stage{padding:18px;border-radius:8px;border:1px solid var(--pg-line);overflow:auto}.stage.light{background:#fff}.stage.dark{background:#141518}.stage .line{font:15px/1.5 ui-monospace,Menlo,Consolas,monospace;color:#1c1b19}.stage.dark .line{color:#eee}figcaption{font-size:13.5px;margin-top:4px}
.pictures{display:flex;flex-wrap:wrap;gap:16px;margin-top:14px}.pictures figure{margin:0}.pictures img{display:block;max-width:260px;max-height:160px;background:#fff;border:1px solid var(--pg-line);border-radius:8px;padding:10px}
.scroll{overflow-x:auto}table{border-collapse:collapse;width:100%;font-size:15px}th,td{text-align:left;vertical-align:top;padding:7px 12px 7px 0;border-bottom:1px solid var(--pg-line)}th{color:var(--pg-muted);font-weight:600}
code{font:13.5px/1.5 ui-monospace,Menlo,Consolas,monospace;overflow-wrap:anywhere}pre{overflow-x:auto;background:var(--pg-soft);padding:12px;border-radius:8px}details{margin-top:8px}summary{cursor:pointer;color:var(--pg-muted)}dl{display:grid;grid-template-columns:150px 1fr;gap:4px 16px;margin:.6em 0}dt{color:var(--pg-muted)}dd{margin:0}
@media (max-width:820px){.frame{display:block}nav{position:static;max-height:none;display:flex;flex-wrap:wrap;gap:0 16px;padding:8px 0 16px}.variant{grid-template-columns:1fr;gap:6px}dl{grid-template-columns:1fr}dd{margin-bottom:6px}h1{font-size:26px}}
@media print{nav{display:none}.frame{display:block}}
`;
// A browser that does not read the samples' own trees from the file gets them here.
const SCRIPT = `document.querySelectorAll('.ds>template').forEach(function(t){var h=t.parentNode;if(h.shadowRoot)return;h.attachShadow({mode:'open'}).appendChild(t.content);t.remove();});`;

// `standing` are the lines that say how far each part is, `versions` the
// published versions; both are the orchestrator's own. `solutionDir` is null
// for the shared design system itself.
export function renderSystemPage({ name, rulesDir, lookDir, solutionDir = null, standing = [], versions = [], phases, visualApplies = { applies: true } }) {
  const look = readLook(lookDir);
  const meanings = new Map(solutionDir ? arr(readData(solutionDir, MEANINGS_FILE).meanings).filter((m) => m && m.id).map((m) => [m.id, text(m.means)]) : []);
  const places = solutionDir ? placesOf(solutionDir) : new Map();
  const found = (rel) => (solutionDir ? docOf(solutionDir, rel) : '');
  const sections = [];
  const missing = [];
  const add = (id, title, html, phase) => { if (html) sections.push({ id, title, html }); else if (phase) missing.push([esc(title), esc(phase)]); };

  add('recognisable', 'What makes it recognisable', recognisable(rulesDir, lookDir), phases.look);
  add('principles', 'Principles', written(rulesDir, 'principles.md'), phases.rules);
  const foundations = foundationSections(look);
  sections.push(...foundations);
  const oldList = docOf(lookDir, 'components.md');
  if (visualApplies.applies) {
    if (!foundations.length) missing.push(['Colour, type, spacing and the other foundations', esc(phases.look)]);
    add('components', 'Components', look.components.length ? look.components.map((c) => componentHtml(look, c, meanings, places)).join('') : oldList ? md(oldList) : '', phases.look);
  } else sections.push({ id: 'no-look', title: 'No look of its own', html: `<p>${esc(visualApplies.why)}</p>` });
  add('behaviour', 'How it behaves', behaviour(rulesDir), phases.rules);
  add('words', 'How it speaks', written(rulesDir, 'content-guide.md'), phases.rules);
  add('choosing', 'How a component is chosen', chosen(look), visualApplies.applies && !oldList ? phases.look : '');
  add('found-look', 'The look, as found when the product was imported', found('design/visual/as-found.md') ? md(found('design/visual/as-found.md')) : '');
  add('found-rules', 'How it behaves and speaks, as found when the product was imported', found('design/direction/as-found.md') ? md(found('design/direction/as-found.md')) : '');
  add('versions', 'Published versions', versions.length ? table(['Version', 'What it brought', 'From', 'On'], [...versions].reverse().map((v) => [esc(v.version), esc(v.summary), esc(v.solution), esc(String(v.at || '').slice(0, 10))])) : '');

  const css = Object.keys(look.tokens).length ? tokensCss(look.tokens, 'from tokens.json').replace(':root {', '.ds {').replace(/</g, '\\3c ') : '';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(name)}: design system</title>
<meta name="claude:search" content="The design system of a product on one page: its colours, type, spacing and components in every state, how it behaves and speaks, and what is not made yet. Also called a style guide or component library.">
<style>${STYLE}</style>
<style>${css}</style>
</head>
<body>
<header class="top">
  <h1>${esc(name)}: design system</h1>
  <ul class="standing">${standing.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>
  <p class="muted">Made by the workshop from the design system's own files, as they stood on ${esc(new Date().toISOString().slice(0, 16).replace('T', ' '))} UTC. To change something you see here, say it in the chat.</p>
</header>
<div class="frame">
<nav aria-label="On this page">${sections.map((s) => `<a href="#${esc(s.id)}">${esc(s.title)}</a>`).join('')}</nav>
<main>
${missing.length ? `<div class="missing"><h3>Not made yet</h3>${table(['', 'Made in'], missing)}</div>` : ''}
${sections.map((s) => `<section id="${esc(s.id)}"><h2>${esc(s.title)}</h2>\n${s.html}\n</section>`).join('\n')}
</main>
</div>
<script>${SCRIPT}</script>
</body>
</html>
`;
}
