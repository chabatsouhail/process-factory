// The review page of a phase: one self-contained HTML file, written by the
// orchestrator from the files the user is about to confirm. It shows the work
// in a form that can be explored (a process to walk, tasks to flip through,
// screens to click), what every auditor checked, what was sent back and
// fixed, and lets the user note comments to paste into the chat. No agent
// writes it and nothing in it is retyped. No dependencies beyond Node itself.
import fs from 'node:fs';
import path from 'node:path';
import {
  STAGES, stageIndex, stageDef, makersOf, pipelineOf, IMPORT_IDS, IMPORT_DIRNAME, roleTitle, readJson, exists, listFiles, readAuditReport, loadBuildPlan,
  SYSTEM_PARTS, USER_ROLE, MESSAGE_TEXTS, SPRINT_CHECKERS, REVIEW_DIRNAME,
  DESIGN_PHASES, DESIGN_PHASE_IDS, interfaceAnswers, notApplicableFile, INTERFACE_FILE, LEAD_ROLE, TAKEOVER_WAITS, liftsOf, choiceName, DATA_MEANS,
  phaseQuestions, hasList, readPhaseList, WHAT_ELSE, whatElseOf, brandKeys,
} from './lib.mjs';
import { takeoverMark, WIDER_QUESTIONS } from './spec.mjs';
import { deviceNames } from './screens.mjs';
import { standing as pointsStanding, countsOf, questionsOf, STATE_WORDS, KIND_WORDS } from './points.mjs';

const MAX_SCREEN_FILES = 150;
const MAX_SCREEN_BYTES = 8 * 1024 * 1024;
const MAX_ASSET_BYTES = 400 * 1024;
const MAX_IMAGES_BYTES = 6 * 1024 * 1024;

const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const readText = (file) => { try { return fs.readFileSync(file, 'utf8'); } catch { return ''; } };
const readData = (file) => { try { return readJson(file); } catch { return null; } };
const list = (v) => (Array.isArray(v) ? v : []);

// ---------- markdown, as far as the workshop's own files use it ----------

function inline(text) {
  let t = esc(text);
  t = t.replace(/`([^`]+)`/g, '<code>$1</code>');
  t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  t = t.replace(/(^|[\s(])\*([^*\s][^*]*)\*(?=[\s).,;:!?]|$)/g, '$1<em>$2</em>');
  t = t.replace(/\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g, '<a href="$2" rel="noopener">$1</a>');
  t = t.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
  return t;
}

export function md(text) {
  const lines = String(text || '').replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let i = 0;
  const cells = (line) => line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    const fence = line.match(/^\s*```/);
    if (fence) {
      const body = [];
      i++;
      while (i < lines.length && !/^\s*```/.test(lines[i])) body.push(lines[i++]);
      i++;
      out.push(`<pre>${esc(body.join('\n'))}</pre>`);
      continue;
    }
    const h = line.match(/^(#{1,6})\s+(.*)$/);
    if (h) { const n = Math.min(6, h[1].length + 1); out.push(`<h${n}>${inline(h[2])}</h${n}>`); i++; continue; }
    if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) { out.push('<hr>'); i++; continue; }
    if (/^\s*\|/.test(line) && i + 1 < lines.length && /^\s*\|?[\s:|-]+\|[\s:|-]*$/.test(lines[i + 1])) {
      const head = cells(line);
      i += 2;
      const rows = [];
      while (i < lines.length && /^\s*\|/.test(lines[i])) rows.push(cells(lines[i++]));
      out.push(`<div class="scroll"><table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
      continue;
    }
    if (/^\s*>/.test(line)) {
      const body = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) body.push(lines[i++].replace(/^\s*>\s?/, ''));
      out.push(`<blockquote>${md(body.join('\n'))}</blockquote>`);
      continue;
    }
    const item = (l) => l.match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
    if (item(line)) {
      // Nested lists by indentation.
      const stack = [];
      let html = '';
      while (i < lines.length) {
        const m = item(lines[i]);
        if (!m) {
          if (lines[i].trim() && /^\s{2,}/.test(lines[i]) && stack.length) { html += ` ${inline(lines[i].trim())}`; i++; continue; }
          break;
        }
        const indent = m[1].length;
        const tag = /\d/.test(m[2]) ? 'ol' : 'ul';
        while (stack.length && stack[stack.length - 1].indent > indent) html += `</li></${stack.pop().tag}>`;
        if (!stack.length || stack[stack.length - 1].indent < indent) { stack.push({ indent, tag }); html += `<${tag}><li>`; } else html += '</li><li>';
        const box = m[3].match(/^\[([ xX])\]\s+(.*)$/);
        html += box ? `<span class="box">${box[1] === ' ' ? '☐' : '☑'}</span> ${inline(box[2])}` : inline(m[3]);
        i++;
      }
      while (stack.length) html += `</li></${stack.pop().tag}>`;
      out.push(html);
      continue;
    }
    const para = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,6}\s|\s*```|\s*\||\s*>|\s*([-*+]|\d+[.)])\s)/.test(lines[i])) para.push(lines[i++].trim());
    if (para.length) out.push(`<p>${inline(para.join(' '))}</p>`);
    else { out.push(`<p>${inline(line.trim())}</p>`); i++; }
  }
  return out.join('\n');
}

// Splits a document at the headings that match, keeping what stands before
// the first one as an opening part.
function splitAt(text, isStart) {
  const parts = [];
  let current = { title: '', lines: [] };
  let fenced = false;
  for (const line of String(text || '').replace(/\r\n/g, '\n').split('\n')) {
    if (/^\s*```/.test(line)) fenced = !fenced;
    const h = !fenced && line.match(/^(#{1,6})\s+(.*)$/);
    if (h && isStart(h[1].length, h[2])) {
      if (current.title || current.lines.join('').trim()) parts.push(current);
      current = { title: h[2].trim(), lines: [] };
    } else current.lines.push(line);
  }
  if (current.title || current.lines.join('').trim()) parts.push(current);
  return parts.map((p) => ({ title: p.title, body: p.lines.join('\n').replace(/^\s*#\s+.*\n/, (m) => (p.title ? m : '')).trim() }));
}

const sectionsOf = (text) => splitAt(text, (level) => level === 2);

function sectionBody(text, heading) {
  const found = splitAt(text, (level) => level <= 2).find((p) => p.title.toLowerCase() === heading.toLowerCase());
  return found ? found.body.trim() : '';
}

// ---------- what a page is made of ----------

const table = (head, rows, empty = 'Nothing here.') => (rows.length
  ? `<div class="scroll"><table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
  : `<p class="muted">${esc(empty)}</p>`);

const idTag = (id) => `<span class="id">${esc(id)}</span>`;
const facts = (pairs) => `<dl class="facts">${pairs.filter(([, v]) => v !== undefined && v !== null && String(v).trim() !== '').map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v}</dd>`).join('')}</dl>`;

// A part the user can comment on.
const block = (label, html) => `<section class="block" data-c="${esc(label)}">${html}</section>`;

const tabPlain = (label, html) => ({ label, html });
const tabDoc = (label, text, missing, intro = '') => {
  if (!String(text || '').trim()) return { label, html: `${intro}<p class="muted">${esc(missing || 'This file is empty or missing.')}</p>` };
  const parts = sectionsOf(text);
  return { label, html: intro + parts.map((p) => block(p.title || label, `${p.title ? `<h3>${inline(p.title)}</h3>` : ''}${md(p.body)}`)).join('\n') };
};
// Cards to flip through: [{ title, html, tags }].
const tabCards = (label, cards, intro = '') => ({ label, html: cards.length
  ? `${intro}<div class="cards">${cards.map((c) => `<article class="card" data-title="${esc(c.title)}" data-tags="${esc((c.tags || []).join('|'))}" data-c="${esc(c.title)}">${c.html}</article>`).join('\n')}</div>`
  : `${intro}<p class="muted">Nothing to show here yet.</p>` });
const cardsFromDoc = (text) => sectionsOf(text).map((p) => ({ title: p.title || 'Overview', html: `<h3>${inline(p.title || 'Overview')}</h3>${md(p.body)}`, tags: [] }));

// ---------- screens: a folder of HTML made into one clickable viewer ----------

const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.ico': 'image/x-icon' };
const NAV_SCRIPT = '<script>document.addEventListener("click",function(e){var a=e.target&&e.target.closest?e.target.closest("a[href]"):null;if(!a)return;var h=a.getAttribute("href");if(!h||/^(#|[a-z][a-z0-9+.-]*:)/i.test(h))return;e.preventDefault();parent.postMessage({pfNav:h},"*");},true);<\/script>';

function inlineAssets(html, fileDir, rootDir) {
  const local = (ref) => {
    if (!ref || /^([a-z][a-z0-9+.-]*:|\/\/|#)/i.test(ref)) return null;
    const abs = path.resolve(fileDir, ref.split(/[?#]/)[0]);
    const rel = path.relative(rootDir, abs);
    if (rel.startsWith('..') || path.isAbsolute(rel)) return null;
    try { return fs.statSync(abs).isFile() && fs.statSync(abs).size <= MAX_ASSET_BYTES ? abs : null; } catch { return null; }
  };
  let out = html.replace(/<link\b[^>]*>/gi, (tag) => {
    if (!/rel\s*=\s*["']?stylesheet/i.test(tag)) return tag;
    const href = (tag.match(/href\s*=\s*["']([^"']+)["']/i) || [])[1];
    const file = local(href);
    return file ? `<style>/* ${esc(href)} */\n${readText(file).replace(/<\/style/gi, '<\\/style')}</style>` : tag;
  });
  out = out.replace(/<script\b([^>]*)\bsrc\s*=\s*["']([^"']+)["']([^>]*)>\s*<\/script>/gi, (tag, a, src, b) => {
    const file = local(src);
    return file ? `<script${a}${b}>${readText(file).replace(/<\/script/gi, '<\\/script')}</script>` : tag;
  });
  out = out.replace(/(<img\b[^>]*\bsrc\s*=\s*["'])([^"']+)(["'])/gi, (tag, a, src, b) => {
    const file = local(src);
    const mime = file && MIME[path.extname(file).toLowerCase()];
    return mime ? `${a}data:${mime};base64,${fs.readFileSync(file).toString('base64')}${b}` : tag;
  });
  return /<\/body>/i.test(out) ? out.replace(/<\/body>/i, `${NAV_SCRIPT}</body>`) : out + NAV_SCRIPT;
}

function tabScreens(label, dir, relShown, intro, entry = 'index.html') {
  if (!exists(path.join(dir, entry))) return { label, html: `<p class="muted">${esc(relShown)}/${esc(entry)} is missing.</p>` };
  const files = {};
  const names = [];
  let bytes = 0;
  let cut = false;
  for (const file of listFiles(dir)) {
    if (!/\.html?$/i.test(file)) continue;
    const name = path.relative(dir, file).split(path.sep).join('/');
    const html = inlineAssets(readText(file), path.dirname(file), dir);
    if (names.length >= MAX_SCREEN_FILES || bytes + html.length > MAX_SCREEN_BYTES) { cut = true; break; }
    bytes += html.length;
    files[name] = html;
    const title = (html.match(/<title[^>]*>([^<]*)<\/title>/i) || [])[1];
    const task = [...new Set([...html.matchAll(/data-task\s*=\s*["']([^"']+)["']/gi)].map((m) => m[1]))].join(', ');
    names.push({ name, title: (title || '').trim() || name, task });
  }
  names.sort((a, b) => (a.name === entry ? -1 : b.name === entry ? 1 : a.name.localeCompare(b.name)));
  const data = JSON.stringify({ entry, files, names }).replace(/</g, '\\u003c');
  return { label, wide: true, html: `${intro || ''}${cut ? '<p class="muted">Only the first screens are shown here: the folder is too large for one page. Open the files themselves for the rest.</p>' : ''}<div class="screens" data-c="${esc(label)}"><script type="application/json">${data}</script></div><p class="muted">The files themselves are in <code>${esc(relShown)}/</code>; <code>${esc(entry)}</code> opens by double click.</p>` };
}

// ---------- a design phase in the form chosen for the product ----------
// Phases 4, 5 and 6 answer a question. When the answer is pages that open in
// a browser, the page shows them in a viewer to click through. Any other
// form is shown as it is written: the file to open first, then the others.
const TEXT_FILE = /\.(md|markdown|txt|json|ya?ml|csv|tsv|log|sh|ps1|bat|toml|ini|xml|svg|cast)$/i;
const MAX_FORM_BYTES = 400 * 1024;
function formIntro(stageId, a, declared) {
  const q = DESIGN_PHASES[stageId].question;
  if (!a.applies) return `<p class="lead">This phase's question: ${esc(q)}</p><p class="warn">It was judged not to apply to this product. The reason: ${esc(a.why)}</p>`;
  return `<p class="lead">This phase answers: ${esc(q)}</p>${declared ? `<p class="muted">The form chosen for this product: <strong>${esc(a.form)}</strong>. Why: ${esc(a.why)}</p>` : ''}`;
}
function tabForm(label, solutionDir, stageId, viewerIntro) {
  const all = interfaceAnswers(solutionDir);
  const a = all.phases[stageId];
  const intro = formIntro(stageId, a, all.declared);
  if (!a.applies) return tabDoc(label, readText(path.join(solutionDir, notApplicableFile(stageId))), `${notApplicableFile(stageId)} is missing.`, intro);
  const open = path.join(solutionDir, a.open);
  if (a.html) {
    const dir = path.dirname(open);
    return tabScreens(label, dir, path.relative(solutionDir, dir).split(path.sep).join('/'), `${intro}${viewerIntro || ''}`, path.basename(open));
  }
  const dir = path.join(solutionDir, stageId === 'visual-system' ? path.dirname(a.open) : DESIGN_PHASES[stageId].dir);
  const files = [open, ...listFiles(dir).filter((x) => x !== open).sort()].filter((x, i, l) => l.indexOf(x) === i && exists(x));
  let bytes = 0;
  const shown = [];
  for (const file of files) {
    const rel = path.relative(solutionDir, file).split(path.sep).join('/');
    if (rel === MESSAGE_TEXTS || /(^|\/)system\//.test(rel.replace(/^design\/visual\//, '')) || /tokens\.json$/.test(rel)) continue;
    let size = 0;
    try { size = fs.statSync(file).size; } catch { continue; }
    if (!TEXT_FILE.test(file) || bytes + size > MAX_FORM_BYTES) { shown.push(block(rel, `<h3><code>${esc(rel)}</code></h3><p class="muted">Not shown here (${TEXT_FILE.test(file) ? 'the page would grow too large' : 'not a text file'}). Open the file itself.</p>`)); continue; }
    bytes += size;
    const text = readText(file);
    shown.push(block(rel, `<h3><code>${esc(rel)}</code>${file === open ? ' <span class="pill passed">open this first</span>' : ''}</h3>${/\.(md|markdown)$/i.test(file) ? md(text) : `<pre>${esc(text)}</pre>`}`));
  }
  return { label, html: `${intro}${shown.join('\n') || '<p class="muted">Nothing is written yet.</p>'}` };
}

// ---------- the spec, made walkable ----------

function specNames(spec) {
  const names = new Map();
  const put = (id, text) => { if (id) names.set(id, String(text || '').trim()); };
  for (const a of list(spec.actors)) put(a.id, a.name);
  for (const e of list(spec.entities)) { put(e.id, e.name); for (const t of list(e.transitions)) put(t.id, `${e.name}: ${t.from} to ${t.to}`); }
  for (const w of list(spec.workflows)) { put(w.id, w.name); for (const s of list(w.steps)) put(s.id, s.name); }
  for (const r of list(spec.rules)) put(r.id, r.statement);
  for (const r of list(spec.records)) put(r.id, r.name);
  for (const x of list(spec.exceptions)) put(x.id, x.name);
  for (const o of list(spec.outcomes)) put(o.id, o.statement);
  for (const ev of list(spec.events)) put(ev.id, ev.name);
  for (const c of list(spec.config)) put(c.id, c.name);
  for (const a of list(spec.assumptions)) put(a.id, a.statement);
  return names;
}

const named = (names, id) => `${idTag(id)} ${esc(names.get(id) || '')}`;
const namedList = (names, ids) => (list(ids).length ? `<ul class="tight">${list(ids).map((id) => `<li>${named(names, id)}</li>`).join('')}</ul>` : '');

function lifecycleSvg(entity) {
  const states = list(entity.states).map((s) => s && s.name).filter(Boolean);
  const transitions = list(entity.transitions).filter((t) => t && states.includes(t.from) && states.includes(t.to));
  if (!states.length) return '';
  const depth = new Map();
  const initial = list(entity.states).filter((s) => s && s.initial).map((s) => s.name);
  let frontier = initial.length ? initial : [states[0]];
  frontier.forEach((s) => depth.set(s, 0));
  while (frontier.length) {
    const next = [];
    for (const s of frontier) for (const t of transitions) if (t.from === s && !depth.has(t.to)) { depth.set(t.to, depth.get(s) + 1); next.push(t.to); }
    frontier = next;
  }
  const deepest = Math.max(0, ...depth.values());
  for (const s of states) if (!depth.has(s)) depth.set(s, deepest + 1);
  const columns = [];
  for (const s of states) (columns[depth.get(s)] = columns[depth.get(s)] || []).push(s);
  const W = 150, H = 40, GX = 90, GY = 34, PAD = 20;
  const rows = Math.max(...columns.map((c) => (c ? c.length : 0)));
  const pos = new Map();
  columns.forEach((col, x) => (col || []).forEach((s, y) => pos.set(s, { x: PAD + x * (W + GX), y: PAD + y * (H + GY) + ((rows - col.length) * (H + GY)) / 2 })));
  const width = PAD * 2 + columns.length * W + (columns.length - 1) * GX;
  const height = PAD * 2 + rows * H + (rows - 1) * GY + 46;
  const meta = new Map(list(entity.states).map((s) => [s.name, s]));
  let edges = '';
  transitions.forEach((t, k) => {
    const a = pos.get(t.from), b = pos.get(t.to);
    let d, lx, ly;
    if (b.x > a.x) {
      const x1 = a.x + W, y1 = a.y + H / 2, x2 = b.x, y2 = b.y + H / 2;
      d = `M${x1},${y1} C${x1 + GX / 2},${y1} ${x2 - GX / 2},${y2} ${x2},${y2}`;
      lx = (x1 + x2) / 2; ly = (y1 + y2) / 2 - 6;
    } else if (b.x === a.x) {
      // Within one column: around the right side, clear of the boxes between.
      const x1 = a.x + W, y1 = a.y + H / 2 + 8, x2 = b.x + W, y2 = b.y + H / 2 + (b.y > a.y ? -8 : 8);
      const out = x1 + GX * 0.45 + (k % 2) * 10;
      d = `M${x1},${y1} C${out},${y1} ${out},${y2} ${x2},${y2}`;
      lx = out - 2; ly = (y1 + y2) / 2 + 4;
    } else {
      // Back to an earlier state: an arc below the boxes.
      const x1 = a.x + W / 2, y1 = a.y + H, x2 = b.x + W / 2, y2 = b.y + H;
      const dip = Math.max(y1, y2) + 26 + (k % 3) * 8;
      d = `M${x1},${y1} C${x1},${dip} ${x2},${dip} ${x2},${y2 + 2}`;
      lx = (x1 + x2) / 2; ly = dip - 4;
    }
    edges += `<path d="${d}" class="edge" marker-end="url(#arrow)"/><text x="${lx}" y="${ly}" class="edge-label" text-anchor="middle">${esc(t.id || '')}</text>`;
  });
  const boxes = states.map((s) => {
    const p = pos.get(s);
    const m = meta.get(s) || {};
    return `<g><rect x="${p.x}" y="${p.y}" width="${W}" height="${H}" rx="8" class="state${m.initial ? ' initial' : ''}${m.final ? ' final' : ''}"/><text x="${p.x + W / 2}" y="${p.y + H / 2 + 5}" text-anchor="middle" class="state-label">${esc(s.length > 20 ? `${s.slice(0, 19)}…` : s)}</text></g>`;
  }).join('');
  return `<div class="scroll"><svg viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="Lifecycle of ${esc(entity.name)}"><defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" class="arrow"/></marker></defs>${edges}${boxes}</svg></div>`;
}

function lifecycleHtml(spec, names) {
  const steps = new Map();
  for (const w of list(spec.workflows)) for (const s of list(w.steps)) steps.set(s.id, s);
  const entities = list(spec.entities).filter((e) => e && list(e.states).length);
  if (!entities.length) return '<p class="muted">No record in this process moves through states.</p>';
  return entities.map((e) => block(`Lifecycle of ${e.name}`, `<h3>${idTag(e.id)} ${esc(e.name)}</h3><p>${esc(e.description || '')}</p>${lifecycleSvg(e)}
    <p class="muted">A box with a thick border is where a record starts; a dashed box is an end. Any move that is not drawn here is refused.</p>
    ${table(['State', 'What it means'], list(e.states).map((s) => [`<strong>${esc(s.name)}</strong>${s.initial ? ' (start)' : ''}${s.final ? ' (end)' : ''}`, esc(s.meaning || '')]))}
    ${table(['Move', 'From', 'To', 'Caused by', 'Allowed only when'], list(e.transitions).map((t) => [idTag(t.id), esc(t.from), esc(t.to), t.by ? named(names, t.by) : '', namedList(names, t.rules)]), 'No move between states is defined.')}`)).join('\n');
}

function specTabs(spec, names, answers = {}) {
  const points = pointsStanding(spec, answers);
  const counts = countsOf(points);
  const stateOf = (key) => { const p = points.find((x) => x.key === key); return p ? ` <span class="muted">(${esc(STATE_WORDS[p.state])})</span>` : ''; };
  const goal = spec.goal || {};
  const sol = spec.solution || {};
  const tech = spec.technology || {};
  const story = block('The goal', `<h3>The problem</h3><p>${esc(goal.problem || 'Not stated yet.')}</p><h3>What the product must achieve</h3><p class="lead">${esc(goal.statement || 'Not stated yet.')}</p>
    <h3>How success is measured</h3>${list(goal.success_measures).length ? `<ul>${list(goal.success_measures).map((m) => `<li>${esc(m && m.statement)}${stateOf(m && m.id)}</li>`).join('')}</ul>` : '<p class="muted">No measure yet.</p>'}
    <p class="${points.some((p) => p.key === 'goal' && (p.state === 'said' || p.state === 'agreed')) ? 'said' : 'warn'}">The goal: ${esc(STATE_WORDS[(points.find((p) => p.key === 'goal') || {}).state] || 'not stated')}.${takeoverMark(goal.takeover) ? ` It was chosen for you by the ${esc(LEAD_ROLE)} while you were away (takeover ${esc(goal.takeover.n)}). Why: ${esc(goal.takeover.why)}` : ''}</p>`)
    + block('The process today and tomorrow', facts([['In one sentence', esc(sol.summary)], ['Today', esc(sol.current_process)], ['With the product', esc(sol.target_process)], ['Left out on purpose', list(sol.out_of_scope).length ? `<ul class="tight">${list(sol.out_of_scope).map((x) => `<li>${esc(x && x.statement)}${stateOf(x && x.id)}</li>`).join('')}</ul>` : '']]))
    + block('Where it runs', facts([['Where it runs', esc(tech.platform)], ['Why', esc(tech.platform_reason)], ['Who or what uses it, and how', esc(tech.interface)], ['Devices', esc(deviceNames(spec).join(', '))], ['Interface language', esc(tech.ui_language)], ['Stack', esc(tech.stack)], ['Hosting', esc(tech.hosting)], ['Constraints', esc(list(tech.constraints).join('; '))]]));

  const exceptionsAt = new Map();
  for (const x of list(spec.exceptions)) for (const at of list(x.arises_at)) (exceptionsAt.get(at) || exceptionsAt.set(at, []).get(at)).push(x);
  const transitions = new Map();
  for (const e of list(spec.entities)) for (const t of list(e.transitions)) transitions.set(t.id, { ...t, entity: e.name });
  const walk = [];
  for (const w of list(spec.workflows)) {
    list(w.steps).forEach((s, i) => {
      const t = s.transition && transitions.get(s.transition);
      const ex = exceptionsAt.get(s.id) || [];
      walk.push({ title: `${s.id} ${s.name || ''}`, tags: [w.name || w.id], html: `<p class="muted">${esc(w.name || '')}, step ${i + 1} of ${list(w.steps).length}${i === 0 && w.trigger ? `. Starts when: ${esc(names.get(w.trigger) || w.trigger)}` : ''}</p>
        <h3>${idTag(s.id)} ${esc(s.name || '')}</h3>
        ${facts([['Who', s.actor ? named(names, s.actor) : ''], ['What happens', esc(s.action)], ['The decision here', esc(s.decision)], ['The record changes', t ? `${esc(t.entity)}: <strong>${esc(t.from)}</strong> to <strong>${esc(t.to)}</strong> ${idTag(t.id)}` : ''], ['Rules that apply', namedList(names, s.rules)], ['Proof kept', namedList(names, s.records)], ['Next', namedList(names, s.next)]])}
        ${ex.length ? `<h4>What can go wrong here</h4>${ex.map((x) => `<div class="edge-case"><strong>${idTag(x.id)} ${esc(x.name)}</strong><p>When: ${esc(x.condition)}</p><p>Handled by ${x.handled_by ? named(names, x.handled_by) : 'nobody named'}: ${esc(x.handling)}</p><p>Ends as: ${esc(x.result)}</p></div>`).join('')}` : ''}` });
    });
  }
  // Every statement of the phase with where it comes from, the ones that
  // are not the user's words first.
  const ORDER = { asked: 0, proposed: 1, takeover: 2, agreed: 3, said: 4, code: 5 };
  const from = (p) => (p.state === 'said' ? `“${esc(p.words)}” <span class="muted">(${esc(p.note)})</span>` : p.state === 'code' ? 'read from the code' : `${esc(p.why)}${p.state === 'asked' && p.answer.comment ? `<br><strong>You wrote:</strong> “${esc(p.answer.comment)}”` : ''}`);
  const sorted = [...points].sort((a, b) => ORDER[a.state] - ORDER[b.state]);
  const qs = questionsOf(spec);
  const waiting = `${block('Where each statement comes from', `<h3>Where each statement comes from</h3><p class="lead">${counts.total} statements: ${counts.said} in your own words, ${counts.agreed} proposed by the team and agreed to by you, ${counts.proposed + counts.asked + counts.takeover} proposed and not agreed to${counts.asked ? ` (${counts.asked} you asked to change)` : ''}${counts.takeover ? ` (${counts.takeover} decided while you were away)` : ''}${counts.code ? `, ${counts.code} read from the code` : ''}.</p><p class="muted">You answer the proposals in the first tab, under “What we need from you”.</p>${table(['', 'What', 'Statement', 'Where it stands', 'Your words, or why the team proposes it'], sorted.map((p) => [idTag(p.key), esc(KIND_WORDS[p.kind] || ''), esc(p.text), esc(STATE_WORDS[p.state]) + (p.care ? ' <span class="muted">(care any sound build takes)</span>' : ''), from(p)]), 'Nothing yet.')}`)}
    ${block('What you were asked', `<h3>What you were asked, and what you answered</h3>${table(['', 'Question', 'Your answer'], qs.map((q) => [idTag(q.id), esc(q.question) + (q.options.length ? `<ul class="tight">${q.options.map((o) => `<li><strong>${esc(o.label)}:</strong> ${esc(o.story)}</li>`).join('')}</ul>` : ''), q.answer ? `“${esc(q.answer.words)}”${q.passed ? ' <span class="muted">(you left the choice to the team)</span>' : ''}` : '<span class="warn">not answered yet</span>']), 'Nothing was asked.')}`)}`;
  return [
    tabPlain('The goal', story),
    tabCards('Walk the process', walk, '<p class="muted">One step at a time, in order, with the rules that apply and what can go wrong at that step.</p>'),
    tabPlain('Roles', list(spec.actors).map((a) => block(a.name || a.id, `<h3>${idTag(a.id)} ${esc(a.name)} <span class="muted">(${esc(a.kind || '')})</span></h3>${facts([['Wants', list(a.goals).length ? `<ul class="tight">${list(a.goals).map((g) => `<li>${esc(g)}</li>`).join('')}</ul>` : ''], ['Works under', list(a.constraints).length ? `<ul class="tight">${list(a.constraints).map((g) => `<li>${esc(g)}</li>`).join('')}</ul>` : ''], ['Where and on what', esc(a.work_context)]])}`)).join('\n') || '<p class="muted">No role yet.</p>'),
    tabPlain('Record lifecycle', lifecycleHtml(spec, names)),
    tabPlain('Rules', block('Rules', table(['', 'Rule', 'Kind', 'Enforced by', 'Same everywhere?', 'Applies to', 'Source'], list(spec.rules).map((r) => [idTag(r.id), esc(r.statement), esc(r.kind), esc(r.enforced_by), esc(r.variability), esc(list(r.applies_to).join(', ')), esc(r.source)])))),
    // The three questions asked beyond the steps, each with the items that answer it.
    tabPlain('Beyond the steps', block('Beyond the steps', '<p class="muted">Three questions are asked of every product beyond its steps. Each is answered by the items named here, or by "nothing" with the reason.</p>' + Object.entries(WIDER_QUESTIONS).map(([key, q]) => { const a = (spec.wider && spec.wider[key]) || {}; const found = list(a.found); return `<h3>${esc(q.question)}</h3>${found.length ? `<p>${namedList(names, found)}</p>` : `<p>${a.nothing ? `Nothing: ${esc(a.nothing)}` : '<span class="muted">Not answered yet.</span>'}</p>`}`; }).join('\n'))),
    tabPlain('Exceptions', list(spec.exceptions).map((x) => block(`${x.id} ${x.name}`, `<h3>${idTag(x.id)} ${esc(x.name)}</h3>${facts([['When', esc(x.condition)], ['Arises at', namedList(names, x.arises_at)], ['Handled by', x.handled_by ? named(names, x.handled_by) : ''], ['How', esc(x.handling)], ['Ends as', esc(x.result)]])}`)).join('\n') || '<p class="muted">No exception yet.</p>'),
    tabPlain('Proof and settings', block('Records', `<h3>What is kept as proof</h3>${table(['', 'Record', 'Proves', 'Written at', 'Kept for'], list(spec.records).map((r) => [idTag(r.id), esc(r.name), esc(r.evidence_of), r.created_at_step ? named(names, r.created_at_step) : '', esc(r.retention)]))}`) + block('Settings', `<h3>What can be set without code</h3>${table(['', 'Setting', 'What it does', 'Default'], list(spec.config).map((c) => [idTag(c.id), esc(c.name), esc(c.description), esc(c.default)]), 'No setting.')}`) + block('Glossary', `<h3>Your words</h3>${table(['Term', 'Meaning'], list(spec.glossary).map((g) => [`<strong>${esc(g.term)}</strong>`, esc(g.definition)]), 'No term yet.')}`)),
    tabPlain('Where it all comes from', waiting),
  ];
}

// ---------- the tabs of each phase ----------

function messageTabs(solutionDir, names) {
  const catalog = readData(path.join(solutionDir, 'design/direction/messages.json')) || {};
  const texts = (readData(path.join(solutionDir, MESSAGE_TEXTS)) || {}).messages || {};
  const langs = list(catalog.languages);
  const rows = list(catalog.messages).map((m) => [idTag(m.id), namedList(names, m.covers), esc(m.says || ''), ...langs.map((l) => esc((texts[m.id] || {})[l] || ''))]);
  return { langs, html: table(['', 'Speaks for', 'What it must tell the person', ...langs.map((l) => `Wording (${l})`)], rows, 'No message in the catalog yet.') };
}

function brandHtml(solutionDir, part) {
  const sys = readData(path.join(solutionDir, SYSTEM_PARTS[part].dir, SYSTEM_PARTS[part].manifest)) || {};
  const brand = sys.brand && typeof sys.brand === 'object' ? sys.brand : {};
  return table(['Brand fact', 'Value', 'Where it comes from'], brandKeys(part, sys).map((k) => [esc(k), esc((brand[k] || {}).value ?? ''), brand[k] && brand[k].source === 'assumption' ? `Proposed, and confirmed in your words: “${esc(brand[k].confirmed_words || '')}”` : esc((brand[k] || {}).source || '')]), 'No brand fact yet.');
}

function taskCards(solutionDir, spec, names) {
  const text = readText(path.join(solutionDir, 'design/tasks.md'));
  const parts = splitAt(text, (level, title) => level >= 2 && /\bTK-\d{2,}\b/.test(title));
  const actors = list(spec.actors).filter((a) => a && a.kind === 'human');
  const exceptions = new Map(list(spec.exceptions).map((x) => [x.id, x]));
  return parts.map((p) => {
    const all = `${p.title}\n${p.body}`;
    const tags = actors.filter((a) => new RegExp(`\\b${a.id}\\b`).test(all) || (a.name && all.toLowerCase().includes(String(a.name).toLowerCase()))).map((a) => a.name);
    const edges = [...new Set(all.match(/\bEX-\d{2,}\b/g) || [])].map((id) => exceptions.get(id)).filter(Boolean);
    const isTask = /\bTK-\d{2,}\b/.test(p.title);
    return { title: p.title || 'Overview', tags, html: `<h3>${inline(p.title || 'Overview')}</h3>${md(p.body)}${isTask ? `<h4>Edge cases in this task</h4>${edges.length ? edges.map((x) => `<div class="edge-case"><strong>${idTag(x.id)} ${esc(x.name)}</strong><p>When: ${esc(x.condition)}</p><p>Handled by ${x.handled_by ? named(names, x.handled_by) : 'nobody named'}: ${esc(x.handling)}</p><p>Ends as: ${esc(x.result)}</p></div>`).join('') : '<p class="muted">This task names no exception of the process.</p>'}` : ''}` };
  });
}

function proofHtml(solutionDir, spec, names, trace) {
  const proof = readData(path.join(solutionDir, 'reports/build/run-proof.json'));
  const found = new Set(list(trace && trace.as_found));
  const must = (trace ? trace.must_prove : []).filter((id) => !found.has(id));
  const by = new Map(list(proof && proof.proven).filter((p) => p && typeof p.id === 'string').map((p) => [p.id, list(p.tests)]));
  const proven = must.filter((id) => by.has(id)).length;
  const whole = list(proof && proof.runs).find((r) => r && r.broken && !r.broken.note);
  const broke = whole ? ((readData(path.join(solutionDir, 'reports/build/breaks-proof.json')) || {}).ids || {}) : {};
  const left = new Map(list(whole && whole.broken.left_to_review).map((x) => [x.id, x.why]));
  const checked = (id) => (left.has(id) ? `Not broken by code: ${esc(left.get(id))} The Senior Software Engineer read this test instead.` : broke[id] ? `Broken on purpose: ${esc(broke[id].effect || '')} The test then failed.` : '<span class="muted">not broken</span>');
  const run = proof ? `<p>The workshop ran the tests itself, in a clean copy, with <code>${esc(proof.command || '')}</code>, and read the result of every single test. ${proof.ok ? 'Every run passed.' : proof.complete ? 'Not every run passed.' : 'Not every run is done yet.'}</p>` : '<p class="muted">The workshop has not run the tests of the whole product yet.</p>';
  return `${run}<p>${proven} of ${must.length} rules, state changes and exceptions that the system must enforce are proven: a test named with the id ran and passed.</p>${whole ? `<p>To see that a test really checks its rule, the workshop breaks the rule on purpose in a copy, and that test must then fail. This was so for ${must.filter((id) => broke[id] && !left.has(id)).length}. ${left.size ? `${left.size} cannot be broken safely by code, and the Senior Software Engineer read their tests instead: they are marked below.` : ''}</p>` : ''}${table(['', 'What must hold', 'Proven by', ...(whole ? ['Does the test notice?'] : [])], must.map((id) => [idTag(id), esc(names.get(id) || ''), by.has(id) ? by.get(id).map((t) => `<div><code>${esc(t)}</code></div>`).join('') : '<span class="muted">not proven yet</span>', ...(whole ? [checked(id)] : [])]))}`;
}

// ---------- the design system model ----------
const STEP_TITLES = { 1: 'Principles', 2: 'Interaction and content', 3: 'Component list', 4: 'Foundations', 5: 'Tokens', 6: 'Components and choosing rules' };
function stepsHtml(state, stageId) {
  const steps = (state.stages[stageId] && state.stages[stageId].steps) || {};
  const rows = Object.entries(steps).map(([n, r]) => [esc(`${n}. ${STEP_TITLES[n] || ''}`), esc(r.status === 'confirmed' ? 'confirmed' : String(r.status || '').replace('_', ' ')), r.confirmed ? esc(r.confirmed.as_published ? `Unchanged from design system version ${r.confirmed.as_published}, which was confirmed before.` : r.confirmed.why || '') : '', r.check ? `<code>${esc(r.check.report)}</code>` : '']);
  return `<p class="muted">The design system is built one step at a time. Each step is checked by code, then by the Design QA Analyst, then confirmed by the ${esc(LEAD_ROLE)}, with the reason below. You confirm the whole phase.</p>${table(['Step', 'Stands', `Why the ${esc(LEAD_ROLE)} confirmed it`, 'Checked in'], rows, 'No step has been handed in yet.')}`;
}
function patternsHtml(solutionDir) {
  const data = readData(path.join(solutionDir, 'design/direction/system/patterns.json')) || {};
  const meanings = readData(path.join(solutionDir, 'design/direction/meanings.json')) || {};
  return `<h3>Interaction patterns</h3>${table(['Pattern', 'When', 'What starts it', 'What the person sees', 'When it takes long', 'When it fails'], list(data.patterns).map((x) => [`<code>${esc(x.id)}</code>`, esc(x.when), esc(x.starts), esc(x.sees), esc(x.long), esc(x.fails)]))}<h3>Which pattern a situation takes</h3>${table(['Question', 'Pattern'], list(data.choose).map((x) => [esc(x.ask), `<code>${esc(x.pattern)}</code>`]))}<h3>What a thing on a screen can mean</h3><p class="muted">The UX Designer marks each thing a person meets with one of these meanings. Code then turns each mark into one component.</p>${table(['Meaning', 'Kind', 'What it means', 'From the spec'], list(meanings.meanings).map((x) => [`<code>${esc(x.id)}</code>`, esc(x.kind), esc(x.means), list(x.from).map(idTag).join(' ')]))}`;
}
function componentsHtml(solutionDir) {
  const data = readData(path.join(solutionDir, 'design/visual/system/components.json')) || {};
  const rules = readData(path.join(solutionDir, 'design/visual/system/choosing.json')) || {};
  const made = readData(path.join(solutionDir, 'design/visual/choices.json')) || {};
  const comps = table(['Component', 'What it is for', 'Variants', 'Shows these meanings'], list(data.components).map((c) => [`<code>${esc(c.id)}</code>`, esc(c.purpose), list(c.variants).map((v) => `<div><code>${esc(v.id)}</code>: ${esc(v.means)}</div>`).join(''), list(c.serves).map((m) => `<code>${esc(m)}</code>`).join(' ')]));
  const picked = table(['Place', 'Mark', 'Meaning', 'Component', 'Variant', 'Decided by the question'], list(made.choices).map((c) => [idTag(c.place), idTag(c.mark), `<code>${esc(c.meaning)}</code>`, `<code>${esc(c.component)}</code>`, `<code>${esc(c.variant)}</code>`, esc(c.ask || '')]), 'Not computed yet: the components and the choosing rules come first.');
  return `<h3>Components</h3>${comps}<h3>Choosing rules</h3><p class="muted">For each kind of thing, the questions are asked in order and the first that fits decides. Nobody picks a component by eye.</p>${list(rules.families).map((f) => `<h4>${esc(f.kind)}</h4>${table(['Question', 'Component', 'Variant'], list(f.questions).map((q) => [esc(q.ask), `<code>${esc(q.then && q.then.component)}</code>`, `<code>${esc(q.then && q.then.variant)}</code>`]))}`).join('')}<h3>What each mark of the wireframes shows as</h3><p class="muted">Computed by the workshop from the marks and the choosing rules.</p>${picked}`;
}

function sprintsHtml(solutionDir, names, sprints) {
  if (!sprints || !sprints.total) return '<p class="muted">The sprint plan comes from the build plan of the architecture.</p>';
  const label = { pending: 'not started', building: 'being fixed after a failed check', checking: 'built, being checked', passed: 'works, checked' };
  return `<p class="lead">${sprints.passed} of ${sprints.total} sprints done.</p>` + sprints.rows.map((r) => {
    const report = r.round ? readText(path.join(solutionDir, `reports/build/sprints/${r.id}/builder-r${r.round}.md`)) : '';
    const now = sectionBody(report, 'For the user');
    return block(`Sprint ${r.n}: ${r.name || r.id}`, `<h3><span class="pill ${r.status}">${esc(label[r.status] || r.status)}</span> Sprint ${r.n}: ${esc(r.name || r.id)} ${idTag(r.id)}</h3>
      ${r.done_when ? `<p>Done when: ${esc(r.done_when)}</p>` : ''}
      ${r.status === 'passed' && now ? `<h4>What works now, and how to try it</h4>${md(now)}` : ''}
      ${r.checks.length ? `<h4>Checked by</h4><ul>${r.checks.map((c) => `<li>${esc(roleTitle(c.agent))}: <strong>${esc(c.verdict)}</strong>, round ${esc(c.round)} (${esc(c.blocking)} blocking, ${esc(c.major)} major, ${esc(c.minor)} minor). ${esc(c.summary || '')}</li>`).join('')}</ul>` : ''}
      ${r.last_failure ? `<p class="muted">Sent back in round ${esc(r.last_failure.round)}: ${esc(r.last_failure.summary)}</p>` : ''}
      <details><summary>What this sprint covers (${r.covers.length})</summary>${namedList(names, r.covers)}</details>`);
  }).join('\n');
}

function screenshotsHtml(solutionDir) {
  const dir = path.join(solutionDir, 'reports/build/screens');
  let bytes = 0;
  const shots = [];
  for (const file of exists(dir) ? listFiles(dir) : []) {
    const mime = MIME[path.extname(file).toLowerCase()];
    if (!mime) continue;
    const size = fs.statSync(file).size;
    if (bytes + size > MAX_IMAGES_BYTES) break;
    bytes += size;
    shots.push(`<figure data-c="Screenshot ${esc(path.basename(file))}"><img alt="${esc(path.basename(file))}" src="data:${mime};base64,${fs.readFileSync(file).toString('base64')}"><figcaption>${esc(path.basename(file).replace(/\.[a-z]+$/i, '').replace(/[-_]+/g, ' '))}</figcaption></figure>`);
  }
  return shots.length ? `<div class="shots">${shots.join('')}</div>` : '<p class="muted">No screenshot was saved for this build (they go in <code>reports/build/screens/</code>). Run the product to see it: the commands are under "Try it".</p>';
}

// The list of a phase, as the user reads it: every question of the phase,
// what this product needs for it and where that is, and what was left out
// and why. Then one tab per text file the list names that no other tab shows.
function listTab(solutionDir, stageId) {
  const list = readPhaseList(solutionDir, stageId);
  const all = [...phaseQuestions(stageId), ...list.own_questions];
  const rows = all.map((q) => {
    const needs = list.needs.filter((n) => n.answers === q.id);
    const out = list.leaves_out.find((l) => l.answers === q.id);
    return [`${esc(q.question)}${list.own_questions.includes(q) ? ' <span class="muted">(a question of this product\'s own)</span>' : ''}`,
      needs.length ? `<ul class="tight">${needs.map((n) => `<li>${esc(n.need)} <span class="muted">In ${n.in.map((f) => `<code>${esc(f)}</code>`).join(', ')}</span></li>`).join('')}</ul>` : out ? `<span class="warn">Left out for this product.</span> ${esc(out.why)}` : '<span class="warn">Not answered.</span>'];
  });
  return tabPlain('What this product needs here', block('What this product needs here', `<p>Before making anything, the maker of this phase wrote down what this product needs from it. Each line is a question every product is asked in this phase, with this product's own answer. A question left out is left out for the reason given: say so if the reason does not hold, or if something this product needs is not here.</p>${table(['The question', 'What this product needs, and where it is'], rows, 'No list was written for this phase.')}`));
}
function listedDocTabs(solutionDir, stageId, shown) {
  const list = readPhaseList(solutionDir, stageId);
  const seen = new Set(shown);
  const out = [];
  for (const n of list.needs) for (const rel of n.in) {
    const abs = path.join(solutionDir, rel);
    const files = exists(abs) && fs.statSync(abs).isDirectory() ? listFiles(abs).map((f) => path.relative(solutionDir, f).split(path.sep).join('/')) : [rel];
    for (const f of files) {
      if (seen.has(f) || [...seen].some((dir) => f.startsWith(`${dir}/`)) || !/\.(md|txt)$/i.test(f)) continue;
      seen.add(f);
      out.push(tabDoc(path.basename(f).replace(/\.(md|txt)$/i, '').replace(/[-_]+/g, ' ').replace(/^./, (c) => c.toUpperCase()), readText(path.join(solutionDir, f))));
    }
  }
  return out;
}
// What the fixed tabs of each phase already show, so that it is not shown twice.
const SHOWN = {
  'design-direction': ['design/direction/interaction.md', 'design/direction/content-guide.md', 'design/direction/system'],
  tasks: ['design/tasks.md', 'design/information-architecture.md'],
  'visual-system': ['design/visual/visual.md', 'design/visual/system'],
  prototype: ['design/usability-test.md'],
  architecture: ['architecture/architecture.md', 'architecture/data-model.md'],
  rollout: ['rollout/rollout-plan.md', 'rollout/hypercare.md', 'rollout/full-deployment.md', 'rollout/guides'],
};

function stageTabs(ctx, spec, names) {
  const { solutionDir, stageId } = ctx;
  const tabs = fixedTabs(ctx, spec, names);
  if (!hasList(solutionDir, stageId) || !readPhaseList(solutionDir, stageId).declared) return tabs;
  return [listTab(solutionDir, stageId), ...tabs, ...listedDocTabs(solutionDir, stageId, SHOWN[stageId] || [])];
}

function fixedTabs(ctx, spec, names) {
  const { solutionDir, stageId, trace, sprints } = ctx;
  const file = (rel) => readText(path.join(solutionDir, rel));
  // A file that not every product has is shown when this product has it.
  const doc = (label, rel) => (file(rel).trim() ? [tabDoc(label, file(rel))] : []);
  const cards = (label, rel, intro = '') => (file(rel).trim() ? [tabCards(label, cardsFromDoc(file(rel)), intro)] : []);
  const plan = loadBuildPlan(solutionDir) || {};
  switch (stageId) {
    case 'spec': return specTabs(spec, names, (ctx.state && ctx.state.agreed) || {});
    case 'design-direction': {
      const roles = cardsFromDoc(file('design/direction/interaction.md'));
      const actors = list(spec.actors).filter((a) => a && a.kind === 'human');
      for (const c of roles) c.tags = actors.filter((a) => c.html.toLowerCase().includes(String(a.name || '').toLowerCase()) || c.html.includes(a.id)).map((a) => a.name);
      return [
        ...(roles.length ? [tabCards('Rules per role', roles, '<p class="muted">How the product behaves for each role, where they are, in the time they have. Nothing is drawn yet: these are the rules everything a person meets will follow.</p>')] : []),
        tabPlain('Messages', block('Messages', `<p>Every moment the product can refuse an action or meet an exception has a message. Here is what each one must tell the person. The exact wording is written with the wireframes.</p>${messageTabs(solutionDir, names).html}`)),
        tabDoc('How it speaks', `${file('design/direction/content-guide.md')}\n\n${file('design/direction/system/content-guide.md')}`),
        ...(file('design/direction/system/principles.md').trim() ? [tabDoc('Principles', file('design/direction/system/principles.md'))] : []),
        tabPlain('Patterns and meanings', block('Patterns and meanings', patternsHtml(solutionDir))),
        tabPlain('Steps', block('Steps', stepsHtml(ctx.state, stageId))),
        tabPlain('Name and tone', block('Name and tone', brandHtml(solutionDir, 'rules'))),
        tabPlain('The interface and its three phases', interfaceHtml(solutionDir)),
      ];
    }
    case 'tasks': return [
      tabCards('Tasks', taskCards(solutionDir, spec, names), '<p class="muted">What each role has to get done, one task at a time: the steps, the decisions, and the edge cases that surface in it. Pick a role to see only its tasks.</p>'),
      ...doc('How the tasks hang together', 'design/information-architecture.md'),
    ];
    case 'wireframes': return [
      tabForm(interfaceAnswers(solutionDir).declared ? 'What the user meets' : 'Screens', solutionDir, 'wireframes', '<p class="muted">Grey boxes on purpose: placement, controls and real wording, no look yet. Click through them as you would use them.</p>'),
      tabPlain('Wording', block('Wording of the messages', messageTabs(solutionDir, names).html)),
    ];
    case 'visual-system': return interfaceAnswers(solutionDir).phases['visual-system'].applies ? [
      tabForm(interfaceAnswers(solutionDir).declared ? 'How it presents itself' : 'Components', solutionDir, 'visual-system', '<p class="muted">Every colour, type size and component, each in every state the interface uses it in.</p>'),
      ...doc('Where each is used', 'design/visual/visual.md'),
      tabPlain('Components and how they are chosen', block('Components', componentsHtml(solutionDir))),
      tabPlain('Steps', block('Steps', stepsHtml(ctx.state, stageId))),
      tabPlain('What makes it recognisable', block('What makes it recognisable', brandHtml(solutionDir, 'look'))),
    ] : [tabForm('How it presents itself', solutionDir, 'visual-system')];
    case 'prototype': return [
      tabForm(interfaceAnswers(solutionDir).declared ? 'Something to try' : 'Prototype', solutionDir, 'prototype', '<p class="muted">The real look, clickable from start to done for every task, exceptions included. Nothing is saved: state changes are simulated in the page.</p>'),
      ...doc('Test with real users', 'design/usability-test.md'),
    ];
    case 'architecture': return [
      tabPlain('Technology in plain words', block('Technology', facts([['Stack', esc(plan.stack)], ['Set up with', plan.setup_command ? `<code>${esc(plan.setup_command)}</code>` : ''], ['Run with', plan.run_command ? `<code>${esc(plan.run_command)}</code>` : ''], ['Tested with', plan.test_command ? `<code>${esc(plan.test_command)}</code>` : ''], ['Release guide', esc(plan.deploy_guide)], ['Code in', esc(list(plan.code_paths).join(', '))], ['Tests in', esc(list(plan.test_paths).join(', '))]]))),
      ...cards('Architecture', 'architecture/architecture.md'),
      ...doc('What it keeps', 'architecture/data-model.md'),
      tabPlain('Risks', block('Risks', `<p>What could harm the people who use this product, or what they keep in it, and where each risk is prevented. These are this product's own risks, named from its spec. Each is built, and proven by a test in phase 8. Say so if a harm you can think of is not here.</p>${table(['', 'The harm', 'Where it is prevented'], list(plan.risks).map((r) => [idTag(r.id), esc(r.harm), esc(r.prevented_by)]), 'No risk is named.')}`)),
      tabPlain('Ready to release', releaseHtml(plan)),
      tabPlain('State diagrams', lifecycleHtml(spec, names)),
      tabPlain('Sprint plan', block('Sprint plan', `<p>Phase 8 builds the product in this order, one sprint per row. After each sprint you get a note on what works and how to try it.</p>${table(['Sprint', 'Slice', 'Delivers', 'Done when', 'Needs first', 'Covers'], list(plan.slices).map((x, i) => [String(i + 1), idTag(x.id), esc(x.name), esc(x.done_when), esc(list(x.depends_on).join(', ')), `<details><summary>${list(x.covers).length} items</summary>${namedList(names, x.covers)}</details>`]))}`)
        + block('Not in code, on purpose', `<h3>Not in code, on purpose</h3>${table(['', 'What', 'Why'], list(plan.not_in_code).map((w) => [idTag(w.id), esc(names.get(w.id) || ''), esc(w.reason)]), 'Everything in the process is realized in code.')}`)),
    ];
    case 'build': return [
      tabPlain('Sprints', sprintsHtml(solutionDir, names, sprints)),
      tabPlain('Each rule and its test', block('Proof', proofHtml(solutionDir, spec, names, trace))),
      tabPlain('Screenshots', screenshotsHtml(solutionDir)),
      tabPlain('Try it', block('Try it', facts([['Set up', plan.setup_command ? `<code>${esc(plan.setup_command)}</code>` : ''], ['Run', plan.run_command ? `<code>${esc(plan.run_command)}</code>` : ''], ['Run the tests', plan.test_command ? `<code>${esc(plan.test_command)}</code>` : ''], ['Code', esc(list(plan.code_paths).join(', '))]])) + (plan.deploy_guide ? tabDoc('', readText(path.resolve(path.dirname(ctx.rootDir), String(plan.deploy_guide))), 'The release guide is not written yet.').html : '')),
    ];
    case 'rollout': {
      const guides = exists(path.join(solutionDir, 'rollout/guides')) ? listFiles(path.join(solutionDir, 'rollout/guides')).filter((f) => /\.md$/i.test(f)) : [];
      return [
        ...cards('First limited release', 'rollout/rollout-plan.md', '<p class="muted">The checklist comes first. Steps marked as yours are yours alone: whatever opens an account, spends money, puts the product where people reach it, and the decision to release.</p>'),
        ...(guides.length ? [tabCards('Help for the people who use it', guides.flatMap((g) => { const name = path.basename(g, '.md'); return cardsFromDoc(readText(g)).map((c) => ({ ...c, title: `${name}: ${c.title}`, tags: [name] })); }), '<p class="muted">How each kind of user finds out what to do. Pick one to read only theirs.</p>')] : []),
        ...doc('Close watch', 'rollout/hypercare.md'),
        ...doc('Release to everyone', 'rollout/full-deployment.md'),
      ];
    }
    // ---- importing a product that exists: everything below is "as found" ----
    case 'survey': {
      const survey = readData(path.join(solutionDir, IMPORT_DIRNAME, 'survey.json')) || {};
      const check = readData(path.join(solutionDir, IMPORT_DIRNAME, 'survey-check.json')) || {};
      const ran = list(check.runs).map((r) => [esc(r.what), `<code>${esc(r.command)}</code>`, r.ok ? '<span class="pill passed">ran, exit 0</span>' : `<span class="pill building">${r.timed_out ? 'stopped after its time limit' : `exit ${esc(r.exit)}`}</span>`, `${esc(r.seconds)} s`]);
      return [
        tabPlain('What was found', block('Survey', `<p>${esc(survey.summary || '')}</p>${facts([['Verdict', survey.verdict === 'import' ? 'This product can be imported.' : survey.verdict === 'blocked' ? `<span class="warn">It cannot be imported as it is: ${esc(list(survey.blockers).join('; '))}</span>` : ''], ['Built with', esc(survey.stack)], ['Code in', esc(list(survey.code_paths).join(', '))], ['Its own tests in', esc(list(survey.test_paths).join(', ') || 'none')], ['Data', esc(survey.data)], ['Starts here', survey.can_start ? 'yes' : `no: ${esc(survey.cannot_reason || '')}`], ['Tests can run here', survey.can_run_tests ? 'yes' : `no: ${esc(survey.cannot_reason || '')}`], ['Safety-net tests will go in', `<code>${esc(survey.net_path)}</code> (the only place of the product that gains files)`], ['Estimated cost', survey.estimate ? `${esc(survey.estimate.agent_runs)} agent runs. ${esc(survey.estimate.note || '')}` : '']])}`)
          + block('Processes', `<h3>Processes it carries out</h3><ul>${list(survey.processes).map((x) => `<li>${esc(typeof x === 'string' ? x : x.name || JSON.stringify(x))}</li>`).join('')}</ul>`)
          + block('Secrets', `<h3>Secrets it needs</h3><p class="muted">Named only. No secret is copied into the workshop's files.</p>${table(['Secret', 'Kept in'], list(survey.secrets).map((x) => [esc(x.name), esc(x.where)]), 'It needs none.')}`)),
        tabPlain('What the workshop ran itself', block('Runs', `<p>The survey's claims were checked by running the product's own commands, not taken on trust.</p>${table(['What', 'Command', 'Result', 'Took'], ran, 'Nothing was run.')}${check.product_untouched ? '<p class="fixed">After the runs, every file of the product was compared with its fingerprint from before the import: nothing changed.</p>' : ''}`)),
        tabDoc('The survey in full', file(`${IMPORT_DIRNAME}/survey.md`)),
      ];
    }
    case 'process-found': return [
      ...specTabs(spec, names),
      tabPlain('Where each fact comes from', block('Origins', `<p>Every item is marked: <strong>from the code</strong>, with the file and line it was read from, or <strong>from your words</strong>. What is from the code describes the product as it stands. It is not asked of you again until a change touches it.</p>${originsHtml(spec)}`)),
      tabPlain('Intended or bug?', block('Oddities', `<p>Behaviour that looked odd in the code. Nothing here was fixed: each is listed for you to call intended or a bug.</p>${table(['', 'What was seen', 'Where', 'Your answer'], list(spec.open_questions).filter((q) => q && q.kind === 'intended-or-bug').map((q) => [idTag(q.id), esc(q.question), esc(list(q.evidence).map((e) => `${e.file}:${e.line}`).join(', ')), q.answer ? `“${esc(q.answer && q.answer.words)}”` : '<span class="warn">not answered yet</span>']), 'Nothing odd was found.')}`)),
    ];
    case 'design-found': return [
      tabCards('Tasks', taskCards(solutionDir, spec, names), '<p class="muted">What each role gets done in the product today, read from its screens.</p>'),
      tabDoc('Screens as found', file('design/wireframes/as-found.md')),
      tabDoc('App map', file('design/information-architecture.md')),
      tabDoc('How it behaves and speaks', file('design/direction/as-found.md')),
      tabDoc('How it looks', file('design/visual/as-found.md')),
      tabDoc('How to open each screen', file('design/prototype/as-found.md')),
    ];
    case 'architecture-found': return [
      tabPlain('Technology in plain words', block('Technology', facts([['Stack', esc(plan.stack)], ['Set up with', plan.setup_command ? `<code>${esc(plan.setup_command)}</code>` : ''], ['Run with', plan.run_command ? `<code>${esc(plan.run_command)}</code>` : ''], ['Tested with', plan.test_command ? `<code>${esc(plan.test_command)}</code>` : ''], ['Code in', esc(list(plan.code_paths).join(', '))], ['Tests in', esc(list(plan.test_paths).join(', '))]]))),
      tabCards('Architecture as found', cardsFromDoc(file('architecture/architecture.md'))),
      tabDoc('Data model', file('architecture/data-model.md')),
      tabDoc('Where it falls short of the workshop\'s standards', file('architecture/standards.md')),
      tabPlain('Safety net', block('Proof', `<p>These tests hold the product's behaviour as it is today. They pass on the untouched code, and must pass again after every later change.</p>${proofHtml(solutionDir, spec, names, trace)}`)),
    ];
    case 'rollout-found': return [tabDoc('How it runs today', file('rollout/as-found.md'))];
    default: return [];
  }
}

// What the design direction decided about the interface: what it is, and
// the form each of the three phases takes for this product, with the reason.
function interfaceHtml(solutionDir) {
  const all = interfaceAnswers(solutionDir);
  if (!all.declared) return `<p class="muted">This product was designed before the form of its interface was chosen per product: it is drawn as screens (no <code>${esc(INTERFACE_FILE)}</code>).</p>`;
  return block('The interface', `<h3>The interface of this product</h3><p class="lead">${esc(all.interface)}</p><p class="muted">An interface is any point where someone, or something, exchanges with the product. The three phases after the tasks each answer one question about it, in the form chosen here for this product.</p>${table(['Phase', 'Its question', 'The form for this product', 'Why'], DESIGN_PHASE_IDS.map((id) => { const a = all.phases[id]; return [esc(stageDef(id).title), esc(DESIGN_PHASES[id].question), a.applies ? esc(a.form) : '<span class="warn">does not apply to this product</span>', esc(a.why)]; }))}`);
}

// What "ready to release" means for this product, from the build plan.
const RELEASE_LABELS = { reaches_users: 'How it reaches the people who use it', first_use: 'What must exist before first use', data_safety: 'Where their data lives, and how it survives', update_and_rollback: 'How a release is replaced and taken back', when_it_fails: 'How a failure is noticed' };
function releaseHtml(plan) {
  const rel = plan.release && typeof plan.release === 'object' ? plan.release : null;
  if (!rel) return '<p class="muted">This build plan was written before "ready to release" was answered per product.</p>';
  const answers = rel.answers && typeof rel.answers === 'object' ? rel.answers : {};
  return block('Ready to release', `<h3>What ready to release means for this product</h3><p class="lead">${esc(rel.what || '')}</p>${table(['Question', 'For this product'], Object.entries(RELEASE_LABELS).map(([k, label]) => { const a = answers[k]; return [esc(label), a && typeof a === 'object' && a.applies === false ? `<span class="warn">Does not apply.</span> ${esc(a.why || '')}` : esc(typeof a === 'string' ? a : '')]; }))}<p class="muted">The build is finished when each of these is true of the product, and the release guide says how.</p>`);
}

function originsHtml(spec) {
  const rows = [];
  const add = (item, kind) => { if (item && item.id) rows.push([idTag(item.id), esc(kind), esc(item.name || item.statement || ''), item.origin === 'code' ? `from the code: ${esc(list(item.evidence).map((e) => `${e.file}:${e.line}`).join(', '))}` : item.from && item.from.note ? `from your words: “${esc(item.from.words)}” (${esc(item.from.note)})` : item.from && item.from.proposed ? `proposed by the team: ${esc(item.from.proposed)}` : '<span class="warn">not marked</span>']); };
  for (const [section, kind] of [['outcomes', 'outcome'], ['actors', 'actor'], ['entities', 'entity'], ['events', 'event'], ['workflows', 'workflow'], ['rules', 'rule'], ['records', 'record'], ['exceptions', 'exception'], ['config', 'setting']]) for (const item of list(spec[section])) add(item, kind);
  for (const w of list(spec.workflows)) for (const x of list(w.steps)) add(x, 'step');
  for (const e of list(spec.entities)) for (const t of list(e.transitions)) add({ ...t, name: `${t.from} to ${t.to}` }, 'state change');
  return table(['', 'Kind', 'What', 'Comes from'], rows, 'Nothing recorded yet.');
}

// ---------- what the auditors did ----------

function reportsOf(solutionDir, dirRel) {
  const dir = path.join(solutionDir, dirRel);
  const out = [];
  let files = [];
  try { files = fs.readdirSync(dir); } catch { return out; }
  for (const f of files) {
    const m = f.match(/^([a-z][a-z-]*)-r(\d+)\.md$/);
    if (!m) continue;
    const text = readText(path.join(dir, f));
    out.push({ agent: m[1], round: Number(m[2]), rel: `${dirRel}/${f}`, text, read: readAuditReport(text) });
  }
  return out.sort((a, b) => a.round - b.round);
}

function findingsOf(text) {
  return splitAt(text, (level) => level <= 4).filter((p) => /^F-\d+\s*\((blocking|major|minor|late)\)/i.test(p.title));
}

function checksTab(ctx) {
  const { solutionDir, stageId, state } = ctx;
  const stage = stageDef(stageId);
  const importStep = IMPORT_IDS.includes(stageId);
  const st = state.stages[stageId];
  const reports = reportsOf(solutionDir, `reports/${stageId}`);
  const current = (st.audits || []).filter((a) => a.digest === st.digest);
  const before = stageIndex(stageId) < stageIndex('build');
  const honest = importStep
    ? (stageId === 'survey'
      ? 'No agent audits the survey. The workshop checked it itself: it ran the product\'s own commands and compared every file of the product with its fingerprint from before.'
      : stageId === 'architecture-found'
        ? 'The safety-net tests were run on the untouched product, and the workshop ran the test command itself as well. Before and after this step, every file of the product was compared with its fingerprint from before the import.'
        : 'This step describes the product as it stands. The auditors checked the description against the code and the screens. Before and after it, every file of the product was compared with its fingerprint from before the import: nothing was changed.')
    : stageId === 'build'
    ? 'From this phase on, edge cases are tested for real: the workshop runs the tests itself in a clean copy and reads the result of each one. A rule, state change or exception counts as proven only when a test named with its id ran and passed.'
    : before
      ? 'In this phase the edge cases were checked on paper: the auditors read every rule and exception and walked every path by hand. Nothing has been run yet, because there is no product yet. From phase 8 on, each one is proven by a test that runs.'
      : 'The product behind this plan was tested by running it in phase 8. The plan itself was checked on paper, and the release guide was followed in a clean copy.';
  const cards = stage.auditors.map((agent) => {
    const mine = reports.filter((r) => r.agent === agent && r.read.verdict);
    const audit = current.find((a) => a.agent === agent);
    const final = audit ? mine.find((r) => r.rel === audit.report) || mine[mine.length - 1] : mine[mine.length - 1];
    const earlier = mine.filter((r) => r !== final && r.read.verdict !== 'pass' && (!final || r.round < final.round));
    const verdict = audit ? audit.verdict : final ? final.read.verdict : null;
    const sentBack = earlier.map((r) => `<div class="sent-back"><p><strong>Round ${r.round}: sent back</strong> (${esc(r.read.verdict)}${r.read.target ? `, to ${esc(r.read.target)}` : ''}).</p>${findingsOf(r.text).map((f) => `<details><summary>${inline(f.title)}</summary>${md(f.body)}</details>`).join('') || '<p class="muted">See the report.</p>'}${verdict === 'pass' ? `<p class="fixed">Reworked, and passed by the same auditor in round ${esc(audit ? audit.carried_from || audit.round : final.round)}.</p>` : ''}</div>`).join('');
    const minors = final && verdict === 'pass' ? findingsOf(final.text).filter((f) => /\(minor\)/i.test(f.title)) : [];
    return { title: roleTitle(agent), tags: [], html: `<h3>${esc(roleTitle(agent))} ${verdict ? `<span class="pill ${verdict === 'pass' ? 'passed' : 'building'}">${esc(verdict)}</span>` : '<span class="pill pending">has not reported yet</span>'}</h3>
      ${audit ? `<p class="muted">${audit.carried_from ? `Passed in round ${esc(audit.carried_from)} and was not asked again when others sent the work back.` : `Round ${esc(audit.round)}.`} ${esc(audit.blocking)} blocking, ${esc(audit.major)} major, ${esc(audit.minor)} minor findings. Report: <code>${esc(audit.report)}</code></p>` : ''}
      ${final ? `<h4>What was checked</h4>${md(sectionBody(final.text, 'Checked')) || '<p class="muted">The report lists no checks.</p>'}` : ''}
      ${minors.length ? `<h4>Small points let through</h4>${minors.map((f) => `<details><summary>${inline(f.title)}</summary>${md(f.body)}</details>`).join('')}` : ''}
      ${sentBack ? `<h4>What was sent back, and fixed</h4>${sentBack}` : ''}
      ${final && sectionBody(final.text, 'For the user') ? `<h4>In its own words</h4>${md(sectionBody(final.text, 'For the user'))}` : ''}
      ${final && whatElseOf(final.text) ? `<h4>${esc(WHAT_ELSE)}, beyond its checklist</h4>${md(whatElseOf(final.text))}` : ''}` };
  });
  for (const who of [...makersOf(stage)].reverse()) {
    const maker = reports.filter((r) => r.agent === who && !r.read.verdict).pop();
    if (maker) cards.unshift({ title: `${roleTitle(who)} (${importStep ? 'recorded it' : 'built it'})`, tags: [], html: `<h3>${esc(roleTitle(who))} <span class="muted">${importStep ? 'recorded' : 'built'} this ${importStep ? 'step' : 'phase'}, round ${maker.round}</span></h3>${md(sectionBody(maker.text, 'For the user')) || ''}${sectionBody(maker.text, 'Decisions') ? `<h4>Decisions it made, with reasons</h4>${md(sectionBody(maker.text, 'Decisions'))}` : ''}${whatElseOf(maker.text) ? `<h4>${esc(WHAT_ELSE)}, beyond its instructions</h4>${md(whatElseOf(maker.text))}` : ''}` });
  }
  const sprintNote = stageId === 'build' ? `<p>Each sprint was checked by the ${SPRINT_CHECKERS.map(roleTitle).join(' and the ')} before the next one started (see the Sprints tab). The auditors below check the whole product once, after the last sprint.</p>` : '';
  const settled = (state.questions || []).filter((q) => q.stage === stageId);
  const questions = settled.length ? block('Questions raised', `<h3>Questions the team raised in this phase</h3>${table(['', 'From', 'Question', 'Outcome'], settled.map((q) => [idTag(q.id), esc(roleTitle(q.from)), esc(q.text), q.status === 'answered' ? `You answered: “${esc(q.words)}”` : q.status === 'settled' ? `Closed without asking you: ${esc(q.reason)}` : '<span class="warn">still open</span>']))}`) : '';
  // What the workshop checked itself, and what the maker left out on purpose.
  const own = readData(path.join(solutionDir, `reports/${stageId}/checks-r${st.round}.json`)) || (stageId === 'build' ? readData(path.join(solutionDir, 'reports/build/read.json')) : null);
  const ownNote = own ? `<p>The workshop itself read ${stageId === 'build' ? 'the product' : 'this phase'} against the design system: every look value is a value of the design system, each mark shows as the component the choosing rules give, and each message shows the wording of the catalogue. ${own.running || own.of ? `It opened ${esc((own.running || own).of)} views (each place, in each state${list((own.running || own).sizes).length ? `, in windows of ${list((own.running || own).sizes).map((z) => `${esc(z.width)} by ${esc(z.height)}`).join(', ')}, the sizes of your users' devices` : ''}) to read what is really shown, whether the page fits and whether anything is cut off.` : ''}</p>` : '';
  const left = list(st.gaps_left);
  const gaps = left.length ? block('Left out on purpose', `<h3>Left out of this phase on purpose</h3><p>The maker left these out and says why. The auditors judged each reason. Do you agree?</p>${table(['', 'What it is', 'Why it was left out'], left.map((g) => [idTag(g.id), esc(specNames(readData(path.join(solutionDir, 'spec.json')) || {}).get(g.id) || ''), esc(g.why)]))}`) : '';
  return { label: 'How it was checked', html: `<p class="honest">${esc(honest)}</p>${ownNote}${gaps}${sprintNote}<div class="cards">${cards.map((c) => `<article class="card" data-title="${esc(c.title)}" data-tags="" data-c="Check by ${esc(c.title)}">${c.html}</article>`).join('\n')}</div>${questions}` };
}

// ---------- the page ----------

export const STYLE = `
:root{--bg:#f6f5f2;--panel:#fff;--ink:#1c1b19;--muted:#6b6862;--line:#dedbd3;--accent:#1f4e79;--accent-ink:#fff;--ok:#1d6b43;--warn:#a04a00;--soft:#eef2f6}
@media (prefers-color-scheme:dark){:root{--bg:#15161a;--panel:#1e2026;--ink:#ecebe7;--muted:#a09d96;--line:#33363d;--accent:#8ab8e6;--accent-ink:#10202f;--ok:#6fcf97;--warn:#f0a35e;--soft:#252a33}}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
header.top{padding:28px 20px 16px;max-width:1100px;margin:0 auto}
header.top .eyebrow{color:var(--muted);font-size:14px;letter-spacing:.04em;text-transform:uppercase}
h1{font-size:30px;line-height:1.2;margin:.2em 0 .3em;text-wrap:balance}
h2{font-size:22px}h3{font-size:18px;margin:1.1em 0 .4em}h4{font-size:15px;margin:1.2em 0 .3em;text-transform:uppercase;letter-spacing:.04em;color:var(--muted)}
h5,h6{font-size:15px;margin:1em 0 .3em}
p{margin:.5em 0}.lead{font-size:19px}.muted{color:var(--muted)}.warn{color:var(--warn);font-weight:600}
.status{display:inline-block;padding:6px 12px;border-radius:999px;background:var(--soft);font-weight:600}
.status.ready{background:var(--accent);color:var(--accent-ink)}.status.confirmed{background:var(--ok);color:#fff}
.howto{max-width:1100px;margin:0 auto;padding:0 20px 8px;color:var(--muted);font-size:15px}
nav.tabs{position:sticky;top:0;z-index:5;background:var(--bg);border-bottom:1px solid var(--line)}
nav.tabs .in{max-width:1100px;margin:0 auto;padding:0 12px;display:flex;gap:2px;overflow-x:auto}
nav.tabs button{font:inherit;background:none;border:0;border-bottom:3px solid transparent;color:var(--muted);padding:12px 12px 9px;cursor:pointer;white-space:nowrap}
nav.tabs button[aria-selected=true]{color:var(--ink);border-bottom-color:var(--accent);font-weight:600}
main{max-width:1100px;margin:0 auto;padding:18px 20px 140px}
main.wide{max-width:1500px}
.tab[hidden]{display:none}
.block,.card{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:16px 20px;margin:0 0 14px;position:relative}
.block>h3:first-child,.card>h3:first-of-type{margin-top:0}.block>h3,.card>h3{padding-right:104px}
.scroll{overflow-x:auto}table{border-collapse:collapse;width:100%;font-size:15px}th,td{text-align:left;vertical-align:top;padding:8px 10px;border-bottom:1px solid var(--line)}th{color:var(--muted);font-weight:600;white-space:nowrap}
code,pre{font:13.5px/1.5 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}code{background:var(--soft);padding:1px 5px;border-radius:5px}pre{background:var(--soft);padding:12px;border-radius:8px;overflow-x:auto}
.id{font:12.5px ui-monospace,Menlo,Consolas,monospace;color:var(--muted);border:1px solid var(--line);border-radius:5px;padding:0 5px;white-space:nowrap}
dl.facts{display:grid;grid-template-columns:minmax(120px,190px) 1fr;gap:6px 16px;margin:.6em 0}dl.facts dt{color:var(--muted)}dl.facts dd{margin:0}
ul.tight{margin:0;padding-left:1.1em}.box{font-size:18px}
.said{border-left:4px solid var(--ok);padding:6px 12px;background:var(--soft);border-radius:0 8px 8px 0}
.honest{border-left:4px solid var(--accent);padding:10px 14px;background:var(--soft);border-radius:0 8px 8px 0}
.edge-case,.sent-back{border:1px dashed var(--line);border-radius:8px;padding:8px 12px;margin:8px 0}.fixed{color:var(--ok);font-weight:600}
.pill{display:inline-block;font-size:13px;font-weight:600;padding:2px 9px;border-radius:999px;background:var(--soft);vertical-align:middle}
.pill.passed{background:var(--ok);color:#fff}.pill.building{background:var(--warn);color:#fff}.pill.checking{background:var(--accent);color:var(--accent-ink)}
details{margin:6px 0}summary{cursor:pointer}
svg{max-width:none}.state{fill:var(--panel);stroke:var(--ink);stroke-width:1.2}.state.initial{stroke-width:3}.state.final{stroke-dasharray:5 3}.state-label{font:13px system-ui,sans-serif;fill:var(--ink)}
.edge{fill:none;stroke:var(--muted);stroke-width:1.4}.arrow{fill:var(--muted)}.edge-label{font:11px ui-monospace,Menlo,monospace;fill:var(--muted)}
.cards-ui{display:grid;grid-template-columns:260px 1fr;gap:16px;align-items:start}
.cards-ui .index{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:8px;max-height:72vh;overflow:auto;position:sticky;top:60px}
.cards-ui .index button{display:block;width:100%;text-align:left;font:inherit;font-size:15px;background:none;border:0;border-radius:8px;padding:8px 10px;color:var(--ink);cursor:pointer}
.cards-ui .index button[aria-current=true]{background:var(--accent);color:var(--accent-ink)}
.chips{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 10px}.chips button{font:inherit;font-size:14px;border:1px solid var(--line);background:var(--panel);color:var(--ink);border-radius:999px;padding:4px 12px;cursor:pointer}.chips button[aria-pressed=true]{background:var(--ink);color:var(--bg)}
.flip{display:flex;justify-content:space-between;align-items:center;gap:10px;margin:0 0 10px}.flip button,.btn{font:inherit;border:1px solid var(--line);background:var(--panel);color:var(--ink);border-radius:8px;padding:7px 14px;cursor:pointer}.flip button:disabled{opacity:.4;cursor:default}
.screens-ui{display:grid;grid-template-columns:240px 1fr;gap:14px;align-items:start}
.screens-ui .index{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:8px;max-height:80vh;overflow:auto}
.screens-ui .index button{display:block;width:100%;text-align:left;font:inherit;font-size:14px;background:none;border:0;border-radius:8px;padding:7px 9px;color:var(--ink);cursor:pointer}
.screens-ui .index button[aria-current=true]{background:var(--accent);color:var(--accent-ink)}.screens-ui .index small{display:block;opacity:.75}
.screens-ui .stage{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:10px}
.screens-ui .bar{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:8px;font-size:14px}
.screens-ui iframe{width:100%;height:76vh;border:1px solid var(--line);border-radius:8px;background:#fff;display:block;margin:0 auto}
.shots{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:14px}.shots figure{margin:0;background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:10px;position:relative}.shots img{max-width:100%;border-radius:6px;display:block}.shots figcaption{font-size:14px;color:var(--muted);margin-top:6px}
.cbtn{position:absolute;top:10px;right:10px;font:inherit;font-size:13px;border:1px solid var(--line);background:var(--bg);color:var(--muted);border-radius:999px;padding:3px 10px;cursor:pointer}
.cbtn.has{background:var(--accent);color:var(--accent-ink);border-color:var(--accent)}
.cbox{margin-top:10px;border-top:1px solid var(--line);padding-top:10px}.cbox textarea,#general{width:100%;min-height:74px;font:inherit;padding:8px;border-radius:8px;border:1px solid var(--line);background:var(--bg);color:var(--ink)}
#drawer{position:fixed;left:0;right:0;bottom:0;background:var(--panel);border-top:1px solid var(--line);box-shadow:0 -6px 24px rgba(0,0,0,.12);z-index:10}
#drawer .in{max-width:1100px;margin:0 auto;padding:10px 20px;display:flex;gap:12px;align-items:center;flex-wrap:wrap}
#drawer .grow{flex:1;min-width:180px}#drawer .primary{background:var(--accent);color:var(--accent-ink);border-color:var(--accent);font-weight:600}
#sheet{max-width:1100px;margin:0 auto;padding:0 20px 14px}#sheet[hidden]{display:none}#sheet textarea{width:100%;min-height:170px;font:14px/1.5 ui-monospace,Menlo,monospace;padding:10px;border-radius:8px;border:1px solid var(--line);background:var(--bg);color:var(--ink)}
ul.phases{list-style:none;padding:0}ul.phases li{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:12px 16px;margin:0 0 10px;display:flex;gap:12px;align-items:center;flex-wrap:wrap}ul.phases a{color:var(--accent);font-weight:600}
@media (max-width:760px){.cards-ui,.screens-ui{grid-template-columns:1fr}.cards-ui .index{position:static;max-height:220px}.screens-ui .index{max-height:200px}dl.facts{grid-template-columns:1fr}dl.facts dt{margin-top:6px}h1{font-size:24px}}
@media print{nav.tabs,#drawer,.cbtn{display:none}.tab[hidden]{display:block}}
`;

const SCRIPT = `
(function(){
var META=JSON.parse(document.getElementById('meta').textContent);
var KEY='pf-review:'+META.slug+':'+META.stage;
var store={};try{store=JSON.parse(localStorage.getItem(KEY)||'{}')||{};}catch(e){}
function keep(){try{localStorage.setItem(KEY,JSON.stringify(store));}catch(e){}count();}
function el(t,a,x){var n=document.createElement(t);for(var k in a||{})n.setAttribute(k,a[k]);if(x!=null)n.textContent=x;return n;}
// tabs
var tabs=[].slice.call(document.querySelectorAll('.tab')),nav=document.querySelector('nav.tabs .in'),main=document.querySelector('main');
function show(i){tabs.forEach(function(t,k){t.hidden=k!==i;nav.children[k].setAttribute('aria-selected',k===i?'true':'false');});main.className=tabs[i].getAttribute('data-wide')?'wide':'';try{history.replaceState(null,'','#'+(i+1));}catch(e){}}
tabs.forEach(function(t,i){var b=el('button',{type:'button',role:'tab'},t.getAttribute('data-label'));b.onclick=function(){show(i);window.scrollTo(0,0);};nav.appendChild(b);});
show(Math.min(tabs.length-1,Math.max(0,(parseInt(location.hash.slice(1),10)||1)-1)));
// cards to flip through
[].slice.call(document.querySelectorAll('.cards')).forEach(function(box){
  var cards=[].slice.call(box.children),tags=[],tag=null,at=0;
  cards.forEach(function(c){(c.getAttribute('data-tags')||'').split('|').forEach(function(t){if(t&&tags.indexOf(t)<0)tags.push(t);});});
  var ui=el('div',{'class':'cards-ui'}),index=el('div',{'class':'index'}),side=el('div'),chips=el('div',{'class':'chips'}),flip=el('div',{'class':'flip'});
  var prev=el('button',{type:'button'},'← Previous'),next=el('button',{type:'button'},'Next →'),where=el('span',{'class':'muted'});
  flip.appendChild(prev);flip.appendChild(where);flip.appendChild(next);
  box.parentNode.insertBefore(ui,box);if(tags.length>1)side.appendChild(chips);side.appendChild(flip);side.appendChild(box);ui.appendChild(index);ui.appendChild(side);
  function visible(){return cards.filter(function(c){return !tag||(c.getAttribute('data-tags')||'').split('|').indexOf(tag)>=0;});}
  function draw(){var v=visible();if(at>=v.length)at=0;index.innerHTML='';cards.forEach(function(c){c.hidden=true;});
    v.forEach(function(c,i){c.hidden=i!==at;var b=el('button',{type:'button','aria-current':i===at?'true':'false'},c.getAttribute('data-title'));b.onclick=function(){at=i;draw();};index.appendChild(b);});
    prev.disabled=at<=0;next.disabled=at>=v.length-1;where.textContent=v.length?(at+1)+' of '+v.length:'none';}
  prev.onclick=function(){at--;draw();};next.onclick=function(){at++;draw();};
  if(tags.length>1){var all=el('button',{type:'button','aria-pressed':'true'},'Everyone');chips.appendChild(all);
    function press(b,t){[].slice.call(chips.children).forEach(function(x){x.setAttribute('aria-pressed','false');});b.setAttribute('aria-pressed','true');tag=t;at=0;draw();}
    all.onclick=function(){press(all,null);};tags.forEach(function(t){var b=el('button',{type:'button','aria-pressed':'false'},t);b.onclick=function(){press(b,t);};chips.appendChild(b);});}
  draw();
});
// screens
[].slice.call(document.querySelectorAll('.screens')).forEach(function(box){
  var data=JSON.parse(box.querySelector('script').textContent),cur=data.entry,trail=[];
  var ui=el('div',{'class':'screens-ui'}),index=el('div',{'class':'index'}),stage=el('div',{'class':'stage'}),bar=el('div',{'class':'bar'}),frame=el('iframe',{title:'Screen'});
  var back=el('button',{type:'button','class':'btn'},'← Back'),home=el('button',{type:'button','class':'btn'},'Start'),name=el('span',{'class':'muted'});
  var sizes=[['Phone','390px'],['Tablet','820px'],['Full','100%']];
  bar.appendChild(back);bar.appendChild(home);sizes.forEach(function(s){var b=el('button',{type:'button','class':'btn'},s[0]);b.onclick=function(){frame.style.width=s[1];};bar.appendChild(b);});bar.appendChild(name);
  stage.appendChild(bar);stage.appendChild(frame);ui.appendChild(index);ui.appendChild(stage);box.appendChild(ui);
  function resolve(href){var p=href.split('#')[0].split('?')[0];if(!p)return cur;var base=cur.split('/').slice(0,-1),out=p.charAt(0)==='/'?[]:base;p.split('/').forEach(function(s){if(s==='..')out.pop();else if(s&&s!=='.')out.push(s);});var r=out.join('/');if(data.files[r]==null&&data.files[r+'/index.html']!=null)r+='/index.html';return r;}
  function go(f,push){if(data.files[f]==null)return;if(push&&f!==cur)trail.push(cur);cur=f;frame.srcdoc=data.files[f];name.textContent=f;box.setAttribute('data-c','Screen '+f);
    [].slice.call(index.children).forEach(function(b){b.setAttribute('aria-current',b.getAttribute('data-f')===f?'true':'false');});back.disabled=!trail.length;}
  data.names.forEach(function(n){var b=el('button',{type:'button','data-f':n.name},n.title);if(n.task){b.appendChild(el('small',null,n.task));}b.onclick=function(){go(n.name,true);};index.appendChild(b);});
  back.onclick=function(){if(trail.length)go(trail.pop(),false);};home.onclick=function(){go(data.entry,true);};
  window.addEventListener('message',function(e){if(e.source===frame.contentWindow&&e.data&&e.data.pfNav)go(resolve(String(e.data.pfNav)),true);});
  go(cur,false);
});
// comments
function count(){var n=Object.keys(store).filter(function(k){return store[k]&&store[k].trim();}).length;document.getElementById('count').textContent=n?n+' comment'+(n>1?'s':'')+' noted':'No comment yet';
  [].slice.call(document.querySelectorAll('.cbtn')).forEach(function(b){var has=!!(store[b.getAttribute('data-k')]||'').trim();b.className='cbtn'+(has?' has':'');b.textContent=has?'Your comment':'Comment';});}
[].slice.call(document.querySelectorAll('[data-c]')).forEach(function(host){
  if(host.className==='screens')return attachScreens(host);
  var b=el('button',{type:'button','class':'cbtn','data-k':host.getAttribute('data-c')},'Comment');host.appendChild(b);
  b.onclick=function(){var k=host.getAttribute('data-c'),open=host.querySelector('.cbox');if(open){open.remove();return;}var box=el('div',{'class':'cbox'}),ta=el('textarea',{placeholder:'What should change here, or what is unclear?'});ta.value=store[k]||'';ta.oninput=function(){store[k]=ta.value;keep();};box.appendChild(ta);host.appendChild(box);ta.focus();};
});
function attachScreens(host){var box=el('div',{'class':'cbox'}),ta=el('textarea',{placeholder:'Comment on the screen that is showing'});var last=null;
  function sync(){var k=host.getAttribute('data-c');if(k!==last){last=k;ta.value=store[k]||'';}}
  ta.oninput=function(){store[host.getAttribute('data-c')]=ta.value;keep();};setInterval(sync,300);box.appendChild(ta);host.appendChild(box);}
var general=document.getElementById('general');general.value=store['']||'';general.oninput=function(){store['']=general.value;keep();};
function text(){var lines=['My comments on '+META.phase+' of '+META.name+':'];Object.keys(store).forEach(function(k){var v=(store[k]||'').trim();if(v&&k)lines.push('- ['+k+'] '+v.replace(/\\n+/g,' '));});if((store['']||'').trim())lines.push('- '+store[''].trim().replace(/\\n+/g,' '));return lines.join('\\n');}
document.getElementById('copy').onclick=function(){var sheet=document.getElementById('sheet'),ta=document.getElementById('out');ta.value=text();sheet.hidden=false;ta.focus();ta.select();var done=function(){document.getElementById('copied').textContent='Copied. Paste it into the chat.';};
  try{if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(ta.value).then(done,function(){document.execCommand('copy')&&done();});else if(document.execCommand('copy'))done();}catch(e){}};
document.getElementById('toggle').onclick=function(){var s=document.getElementById('sheet');s.hidden=!s.hidden;document.getElementById('out').value=text();};
general.addEventListener('input',function(){document.getElementById('out').value=text();});
document.getElementById('clear').onclick=function(){store={};keep();general.value='';[].slice.call(document.querySelectorAll('.cbox')).forEach(function(b){if(!b.parentNode.classList.contains('screens'))b.remove();});document.getElementById('out').value='';};
count();
})();
`;

function statusLine(state, stageId, sprints) {
  const st = state.stages[stageId];
  const tko = st.confirmed && st.confirmed.takeover;
  if (st.status === 'confirmed' && tko) return tko.endorsed
    ? { cls: 'confirmed', text: `Confirmed for you by the ${LEAD_ROLE} while you were away (takeover ${tko.n}), and kept by ${tko.endorsed.by} on ${String(tko.endorsed.at).slice(0, 10)}: “${tko.endorsed.words}”` }
    : { cls: 'ready', text: `Confirmed for you by the ${LEAD_ROLE} on ${String(st.confirmed.at).slice(0, 10)}, while you were away (takeover ${tko.n}). Not endorsed yet: it is yours to keep or reopen. Why it judged you would say yes: ${tko.why}` };
  const unv = st.confirmed && st.confirmed.unvouched;
  if (st.status === 'confirmed' && unv && !unv.endorsed) return { cls: 'ready', text: `This phase reads as confirmed by ${st.confirmed.by} in a progress record that the orchestrator did not write itself, taken back on ${String(unv.at).slice(0, 10)}. Not endorsed yet: it is yours to keep or reopen.` };
  if (st.status === 'confirmed' && st.confirmed) return { cls: 'confirmed', text: `Confirmed by ${st.confirmed.by} on ${String(st.confirmed.at).slice(0, 10)}: “${st.confirmed.words}”${st.confirmed.as_found ? ' (as found, when the product was imported)' : ''}${st.confirmed.carried ? ` (kept through change ${st.confirmed.carried.change}: nothing in it was touched)` : ''}` };
  if (st.status === 'ready') return { cls: 'ready', text: 'Every auditor has passed this phase. It waits for your confirmation.' };
  if (st.status === 'submitted') return { cls: '', text: 'The auditors are checking this phase. Nothing here is final yet.' };
  if (stageId === 'build' && sprints && sprints.total) return { cls: '', text: `In progress: ${sprints.passed} of ${sprints.total} sprints done. You confirm nothing until the last sprint has passed and the whole product is audited.` };
  return { cls: '', text: 'In progress. Nothing here is final yet.' };
}

export function renderReview(ctx) {
  const { solutionDir, slug, state, stageId } = ctx;
  const stage = stageDef(stageId);
  const importStep = IMPORT_IDS.includes(stageId);
  const total = (importStep ? IMPORT_IDS : STAGES).length;
  const makers = makersOf(stage).map(roleTitle);
  const spec = readData(path.join(solutionDir, 'spec.json')) || {};
  const names = specNames(spec);
  const name = state.name || slug;
  const phase = `${importStep ? 'import step' : 'phase'} ${stageIndex(stageId) + 1}, ${stage.title}`;
  // The guidebook comes first: it says what to check before anything is read.
  const tabs = [...(ctx.guidebook ? [{ label: 'Guidebook', html: ctx.guidebook.html }] : []), ...stageTabs(ctx, spec, names), checksTab(ctx)];
  const status = statusLine(state, stageId, ctx.sprints);
  const meta = JSON.stringify({ slug, stage: stageId, name, phase }).replace(/</g, '\\u003c');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(name)}: ${esc(stage.title)}</title>
<style>${STYLE}${ctx.guidebook ? ctx.guidebook.style : ''}</style>
</head>
<body>
<header class="top">
  <div class="eyebrow">${esc(name)} · ${importStep ? 'Import step' : 'Phase'} ${stageIndex(stageId) + 1} of ${total}</div>
  <h1>${esc(stage.title)}</h1>
  <p><span class="status ${status.cls}">${esc(status.text)}</span></p>
  <p class="muted">${importStep ? 'Recorded' : 'Built'} by the ${esc(makers.join(' and the '))}. Checked by ${stage.auditors.length ? `the ${esc(stage.auditors.map(roleTitle).join(', the '))}` : 'the workshop itself, by running the product'}. You, the ${esc(USER_ROLE)}, confirm last.</p>
</header>
<p class="howto">This page was made by the workshop from the files of this phase as they stand, on ${esc(new Date().toISOString().slice(0, 16).replace('T', ' '))} UTC. To comment, press Comment beside anything, then “Copy my comments” below and paste them into the chat: they are kept as your words and go back to the ${esc(makers.join(' and the '))}. Writing in the chat directly works just as well. Your comments are kept in this browser only until you paste them into the chat: nothing reaches the workshop before that, and another browser or device does not have them.</p>
<nav class="tabs" role="tablist"><div class="in"></div></nav>
<main>
${tabs.map((t) => `<div class="tab" data-label="${esc(t.label)}"${t.wide ? ' data-wide="1"' : ''} hidden>\n${t.html}\n</div>`).join('\n')}
</main>
<div id="drawer">
  <div class="in"><span id="count" class="grow">No comment yet</span><span id="copied" class="muted"></span><button type="button" class="btn" id="toggle">Show</button><button type="button" class="btn" id="clear">Clear</button><button type="button" class="btn primary" id="copy">Copy my comments</button></div>
  <div id="sheet" hidden><label class="muted" for="general">A comment on the phase as a whole</label><textarea id="general" style="min-height:60px;font:inherit"></textarea><p class="muted">What will be pasted into the chat:</p><textarea id="out" readonly></textarea></div>
</div>
<script type="application/json" id="meta">${meta}</script>
<script>${SCRIPT}</script>${ctx.guidebook ? `\n<script>${ctx.guidebook.script}</script>` : ''}
</body>
</html>
`;
}

export function renderReviewIndex({ solutionDir, slug, state }) {
  const name = state.name || slug;
  const label = { pending: 'not started', in_progress: 'in progress', submitted: 'being audited', ready: 'waits for your confirmation', confirmed: 'confirmed', stale: 'must run again' };
  const stages = pipelineOf(state);
  const rows = stages.map((stage, i) => {
    const id = stage.id;
    const st = state.stages[id];
    const has = exists(path.join(solutionDir, REVIEW_DIRNAME, id, 'index.html'));
    return `<li><strong>${i + 1}.</strong> ${has ? `<a href="${id}/index.html">${esc(stage.title)}</a>` : esc(stage.title)} <span class="pill ${st.status === 'confirmed' ? 'passed' : st.status === 'ready' ? 'checking' : ''}">${esc(label[st.status] || st.status)}</span>${st.confirmed ? `<span class="muted">by ${esc(st.confirmed.by)}, ${esc(String(st.confirmed.at).slice(0, 10))}${st.confirmed.takeover && !st.confirmed.takeover.endorsed ? ': confirmed for you while you were away, yours to keep or reopen' : ''}</span>` : ''}</li>`;
  }).join('\n');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(name)}: review pages</title><style>${STYLE}</style></head>
<body><header class="top"><div class="eyebrow">Review pages</div><h1>${esc(name)}</h1><p class="muted">One page per phase, made by the workshop from the files of that phase when its audits pass, and again when you confirm it.</p></header>
<main>${exists(path.join(solutionDir, 'guidebook', 'index.html')) ? '<p class="lead"><a href="../guidebook/index.html">The guidebook</a>: every workflow as examples you can follow, as far as the work has come.</p>' : ''}<ul class="phases">${rows}</ul></main></body></html>
`;
}

// ---------- "While you were away" ----------
// What the Product Manager decided for the user during a takeover, riskiest
// first, on one page that opens anywhere. Made from the takeover's record
// and the state of every solution, never written by an agent.
export function renderAway(data) {
  const tk = data.takeover;
  const who = esc(tk.by);
  const when = (iso) => esc(String(iso || '').slice(0, 16).replace('T', ' '));
  const item = (e) => `<li>${e.slug ? `<span class="id">${esc(e.slug)}</span> ` : ''}${esc(e.text)}${(e.touches || []).length ? ` <span class="pill building">bears on ${esc(e.touches.join(', '))}</span>` : ''}${e.why ? `<p class="muted">Why: ${esc(e.why)}</p>` : ''}</li>`;
  const part = (n, title, lead, list, empty) => `<section class="block"><h2>${n ? `${n}. ` : ''}${esc(title)}</h2>${lead ? `<p class="muted">${esc(lead)}</p>` : ''}${list.length ? `<ul>${list.map(item).join('')}</ul>` : `<p class="muted">${esc(empty)}</p>`}</section>`;
  const allowed = (tk.allow || []).map((a) => `${TAKEOVER_WAITS[a.what] || a.what} (your words: “${a.words}”)`);
  const byChoice = liftsOf(tk);
  const lifted = byChoice.map((k) => TAKEOVER_WAITS[k]);
  const waits = Object.keys(TAKEOVER_WAITS).filter((k) => !(tk.allow || []).some((a) => a.what === k) && !byChoice.includes(k)).map((k) => TAKEOVER_WAITS[k]);
  const u = data.unsaved || { known: false, touched: [] };
  const copies = `<section class="block"><h2>Data and files git holds no copy of</h2><p class="muted">Git keeps every version of the files it tracks, so those can always be put back. The files it does not track were listed when the takeover started (${esc(u.count || 0)} of them). These were changed or deleted since, and nothing can put them back.</p>${
    !u.known ? `<p>${u.failed ? `They could not be listed when the takeover started (${esc(u.failed)})` : 'The list is not on this machine'}, so nothing shows which were changed or deleted.</p>`
      : u.touched.length ? `<ul>${u.touched.map((k) => `<li><code>${esc(k.path)}</code> <span class="pill ${k.what === 'deleted' ? 'building' : 'checking'}">${esc(k.what)}</span></li>`).join('')}</ul>` : '<p class="muted">None was changed or deleted.</p>'}<p class="muted">${esc(DATA_MEANS)}</p></section>`;
  const phases = data.phases.map((p) => `<li><span class="id">${esc(p.slug)}</span> <strong>${esc(p.title)}</strong> ${p.endorsed ? `<span class="pill passed">kept by ${esc(p.endorsed.by)}</span>` : '<span class="pill checking">yours to keep or reopen</span>'}<p class="muted">Why it judged you would say yes: ${esc(p.why)}</p><p class="muted">Its review page: <code>${esc(p.slug)}/${REVIEW_DIRNAME}/${esc(p.stage)}/index.html</code></p></li>`).join('');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>While you were away</title><style>${STYLE}</style></head>
<body><header class="top"><div class="eyebrow">Takeover ${esc(tk.n)} · ${tk.ended_at ? `ended ${when(tk.ended_at)} UTC, when you wrote again` : 'still running'}</div><h1>While you were away</h1>
<p class="muted">From ${when(tk.started_at)} UTC the ${esc(LEAD_ROLE)} stood in for ${who}, with ${esc(choiceName(tk.choice))}. Every auditor still passed each phase before it was confirmed. Everything below was decided for you. The riskiest comes first.</p></header>
<main>
<section class="block"><h2>What you allowed and what you kept</h2>
${tk.instructions ? `<p>Your instructions, as they were understood: ${esc(tk.instructions)}</p>` : `<p>No instructions of your own: the takeover ran with ${esc(choiceName(tk.choice))}.</p>`}
<p>Waited for you whatever happened: ${esc(waits.join('; ') || 'nothing')}.</p>
${lifted.length ? `<p>Done without waiting for you, by your choice of ${esc(choiceName(tk.choice))}: ${esc(lifted.join('; '))}.</p>` : ''}
${allowed.length ? `<p>Allowed by name, for this takeover only: ${esc(allowed.join('; '))}.</p>` : ''}
${(tk.leave || []).length ? `<p>Subjects you kept for yourself: ${esc(tk.leave.join('; '))}.</p>` : ''}
${list(tk.keys).length ? `<p class="warn">Keys that were within reach while you were away: ${list(tk.keys).map((k) => `<code>${esc(k.name)}</code> in ${esc(k.where)}`).join(', ')}. Nothing here shows whether one was used. Take them out of the project and keep them only where the product runs.</p>` : ''}</section>
${part(1, 'The goal chosen for you', 'Everything else is built towards it. If it is wrong, reopen phase 1.', data.goals.map((g) => ({ slug: g.slug, text: g.text, why: g.why })), 'No goal was chosen for you: every goal carries your own words.')}
${part(2, 'Assumptions about money, law, safety or personal data', 'Facts you never stated, taken with the most cautious answer and built as a setting where that was possible.', data.sensitive, 'None.')}
${part(3, 'Other assumptions', 'Facts you never stated, taken with the most cautious answer.', data.assumptions, 'None.')}
${part(4, 'Choices', 'Preferences you never stated, decided for you.', data.choices, 'None.')}
<section class="block"><h2>5. Phases confirmed for you</h2><p class="muted">Each is yours to keep or reopen. Say it in your own words in the chat, phase by phase or for all of them. A phase you keep becomes a confirmation like any you gave yourself. Nothing is exported until you have kept every one.</p>${phases ? `<ul>${phases}</ul>` : '<p class="muted">No phase was confirmed for you.</p>'}</section>
${part(6, 'What you asked to have noted', '', data.notes, 'Nothing was noted.')}
${part(0, 'Waiting for you', 'Not done, because these are yours alone.', data.waiting, 'Nothing waits for you.')}
${data.done.length ? part(0, 'Done because you allowed it', '', data.done, '') : ''}
${copies}
${part(0, 'Phases the auditors keep sending back', 'Not confirmed: nobody overrules an auditor.', data.failing.map((x) => ({ slug: x.slug, text: `${x.title}, round ${x.round}: ${x.summary}` })), 'None.')}
${part(0, 'Questions left open for you', '', data.open.map((q) => ({ slug: q.slug, text: `${q.id}: ${String(q.text).replace(/\s+/g, ' ').slice(0, 400)}` })), 'None.')}
</main></body></html>
`;
}
