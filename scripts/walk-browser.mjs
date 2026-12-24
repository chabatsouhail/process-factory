#!/usr/bin/env node
// Follows the walks of the guidebook in a headless browser, the way a person
// would: it opens the product or the prototype, does each action of each step,
// and after each step compares what shows with what the wireframes said must
// show. It records the label of everything it acted on, as the page has it,
// and takes a picture of each action with the thing outlined, so that the
// instructions the user reads are written from what is really there.
// Run by the orchestrator: walk-browser.mjs <input.json> <output.json>.
//
// Input:  { chrome, cwd, start, base, wait, page, sizes: [{ width, height, kind, touch }], shots,
//           walks: [{ id, open: [action], steps: [{ task_step, do: [action], on: { <kind>: [action] } }] }],
//           expect: { <task step>: { place, state, place_name, message, wording: [text] } } }
// Output: { ok, error, walks: [{ id, ok, error: { task_step, size, text }, steps: [{ task_step, actions: [{ kind, label, value, shot }], shows }] }] }
import fs from 'node:fs';
import path from 'node:path';
import { sleep, launch, connect, startProduct, waitForBase, address, openPage } from './browser.mjs';

const [inputFile, outputFile] = process.argv.slice(2);
const input = JSON.parse(fs.readFileSync(inputFile, 'utf8'));
const FIND_MS = 6000;
const SHOW_MS = 6000;
const OUTLINE = '3px solid #e8590c';

// ---------- what runs inside the page ----------
// Finds the thing an action is for, and says what a person would call it.
function find(selector) {
  let el;
  try { el = document.querySelector(selector); } catch { return { bad: true }; }
  if (!el) return null;
  const clean = (t) => String(t || '').replace(/\s+/g, ' ').trim();
  const r = el.getBoundingClientRect();
  const cs = getComputedStyle(el);
  const visible = r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none';
  const byIds = (ids) => clean(String(ids || '').split(/\s+/).map((id) => { const x = document.getElementById(id); return x ? x.textContent : ''; }).join(' '));
  const tag = el.tagName.toLowerCase();
  let label = clean(el.getAttribute('aria-label')) || byIds(el.getAttribute('aria-labelledby'));
  if (!label && /^(input|select|textarea)$/.test(tag)) {
    const type = (el.getAttribute('type') || '').toLowerCase();
    if (['submit', 'button', 'reset'].includes(type)) label = clean(el.value);
    if (!label && el.labels && el.labels.length) label = clean([...el.labels].map((l) => { const c = l.cloneNode(true); c.querySelectorAll('input,select,textarea').forEach((x) => x.remove()); return c.textContent; }).join(' '));
    if (!label) label = clean(el.getAttribute('placeholder')) || clean(el.getAttribute('title')) || clean(el.getAttribute('name'));
  }
  if (!label) label = clean(el.textContent).slice(0, 80) || clean((el.querySelector('img[alt]') || el).getAttribute('alt')) || clean(el.getAttribute('title'));
  return { visible, disabled: el.matches(':disabled,[aria-disabled="true"]'), label, tag, list: tag === 'select' };
}
function outline(selector, how) {
  const el = document.querySelector(selector);
  if (!el) return;
  if (how) { el.setAttribute('data-atelier-was', el.style.outline || ''); el.style.outline = how; el.style.outlineOffset = '2px'; el.scrollIntoView({ block: 'center', inline: 'nearest' }); } else { el.style.outline = el.getAttribute('data-atelier-was') || ''; el.style.outlineOffset = ''; el.removeAttribute('data-atelier-was'); }
}
function act(kind, selector, value) {
  const el = document.querySelector(selector);
  if (!el) return 'it is no longer there';
  const fire = () => { el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
  if (kind === 'click') { el.click(); return null; }
  if (kind === 'fill') {
    el.focus();
    if (el.isContentEditable) { el.textContent = value; fire(); return null; }
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : el.tagName === 'INPUT' ? HTMLInputElement.prototype : null;
    if (!proto) return 'it is not a field a person can type in';
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
    fire();
    return null;
  }
  if (kind === 'choose') {
    if (el.tagName !== 'SELECT') return 'it is not a list to choose from (a <select>). Something else that is chosen by clicking takes a "click" action';
    const clean = (t) => String(t || '').replace(/\s+/g, ' ').trim();
    const option = [...el.options].find((o) => clean(o.textContent) === clean(value) || o.value === value);
    if (!option) return `it has no option "${value}" (it has: ${[...el.options].map((o) => clean(o.textContent)).slice(0, 12).join(', ')})`;
    el.value = option.value;
    fire();
    return null;
  }
  return 'unknown action';
}
// What the page shows now: the places in sight, and the messages in sight.
function showing() {
  const seen = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
  return {
    ready: document.readyState === 'complete',
    places: [...document.querySelectorAll('[data-place]')].filter(seen).map((el) => ({ place: el.getAttribute('data-place'), states: (el.getAttribute('data-state') || '').split(/\s+/).filter(Boolean) })),
    messages: [...document.querySelectorAll('[data-message]')].filter(seen).map((el) => ({ id: el.getAttribute('data-message'), text: (el.textContent || '').replace(/\s+/g, ' ').trim() })),
  };
}

const fits = (shown, wording) => new RegExp(`^${String(wording).replace(/\s+/g, ' ').trim().replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\\?\{[^{}]*\\?\}/g, '.+')}$`).test(shown);
const call = (fn, ...args) => `(${fn.toString()})(${args.map((a) => JSON.stringify(a)).join(', ')})`;

// A page that is moving to another one cannot answer: ask again.
async function ask(page, expression, ms = 4000) {
  const until = Date.now() + ms;
  for (;;) {
    try { return await page.evaluate(expression); } catch (e) { if (Date.now() > until) throw e; await sleep(120); }
  }
}

async function doAction(page, a, record, shot) {
  if (Number(a.wait) > 0) { await sleep(Math.min(Number(a.wait), 10000)); return; }
  const kind = ['click', 'fill', 'choose', 'for'].find((k) => typeof a[k] === 'string');
  if (!kind) throw new Error('An action is none of: { "click": "<selector>" }, { "fill": "<selector>", "value": "..." }, { "choose": "<selector>", "value": "..." }, { "for": "<selector>" }, { "wait": <milliseconds> }.');
  const selector = a[kind];
  const until = Date.now() + FIND_MS;
  let found;
  for (;;) {
    found = await ask(page, call(find, selector));
    if (found && found.bad) throw new Error(`"${selector}" is not a selector a browser understands.`);
    if (found && (found.visible || kind === 'for')) break;
    if (Date.now() > until) throw new Error(found ? `"${selector}" is on the page and cannot be seen, so a person cannot ${kind === 'for' ? 'see' : kind} it.` : `Nothing on the page answers to "${selector}"${kind === 'for' ? ' after 6 seconds' : `, so there is nothing to ${kind}`}.`);
    await sleep(120);
  }
  if (kind === 'for') return;
  if (found.disabled) throw new Error(`${found.label ? `"${found.label}"` : `"${selector}"`} is switched off at this point, so a person cannot ${kind} it.`);
  const entry = { kind, label: found.label, ...(kind === 'click' ? {} : { value: String(a.value ?? '') }) };
  if (record && !found.label) throw new Error(`The thing at "${selector}" has no name a person could be told: no text, no label, no aria-label. The guide cannot say "${kind} …" about it.`);
  if (record && shot) {
    await ask(page, call(outline, selector, OUTLINE));
    await sleep(80);
    try {
      const { data } = await page.send('Page.captureScreenshot', { format: 'jpeg', quality: 50, captureBeyondViewport: false });
      fs.mkdirSync(path.dirname(shot), { recursive: true });
      fs.writeFileSync(shot, Buffer.from(data, 'base64'));
      entry.shot = path.basename(shot);
    } catch { /* the guide goes without this picture */ }
    await ask(page, call(outline, selector, ''));
  }
  const problem = await ask(page, call(act, kind, selector, String(a.value ?? '')));
  if (problem) throw new Error(`"${selector}": ${problem}.`);
  if (record) record.push(entry);
  await sleep(150);
}

// After a step: is the person where the wireframes said they would be?
async function arrived(page, want) {
  const until = Date.now() + SHOW_MS;
  let now;
  let why;
  for (;;) {
    now = await ask(page, call(showing));
    why = null;
    const at = now.places.find((p) => p.place === want.place && (!want.state || p.states.includes(want.state)));
    if (!now.ready) why = 'the page was still loading';
    else if (!at) why = `the person should now be on ${want.place_name} (${want.place}${want.state ? `, state "${want.state}"` : ''}), as the wireframes have it, and what shows is ${now.places.length ? now.places.map((p) => `${p.place}, state "${p.states.join(' ')}"`).join(' and ') : 'no place at all (no element in sight carries data-place)'}`;
    else if (want.message) {
      const m = now.messages.find((x) => x.id === want.message);
      if (!m) why = `message ${want.message} should now show ("${want.wording[0] || ''}"), and it does not${now.messages.length ? ` (in sight: ${now.messages.map((x) => x.id).join(', ')})` : ''}`;
      else if (want.wording.length && !want.wording.some((w) => fits(m.text, w))) why = `message ${want.message} reads "${m.text.slice(0, 140)}", and it is worded "${want.wording[0].slice(0, 140)}"`;
      else return { ok: true, message_text: m.text };
    } else return { ok: true };
    if (Date.now() > until) return { ok: false, why };
    await sleep(150);
  }
}

async function followWalk(cdp, walk, size, record) {
  const out = { id: walk.id, ok: true, steps: [] };
  const page = await openPage(cdp, size, { fresh: true });
  let at = null;
  try {
    await page.go(address(walk.start || input.page, input));
    for (const a of Array.isArray(walk.open) ? walk.open : []) await doAction(page, a, null, null);
    let n = 0;
    for (const step of walk.steps || []) {
      at = step.task_step;
      const entry = { task_step: step.task_step, actions: [], shows: null };
      const own = step.on && Array.isArray(step.on[size.kind]) ? step.on[size.kind] : null;
      for (const a of own || step.do || []) await doAction(page, a, record ? entry.actions : null, record ? path.join(input.shots, `${walk.id}-${String(++n).padStart(2, '0')}.jpg`) : null);
      const want = input.expect[step.task_step];
      if (want) {
        const r = await arrived(page, want);
        if (!r.ok) throw new Error(`After this step ${r.why}.`);
        entry.shows = { place: want.place, place_name: want.place_name, state: want.state, message: want.message, message_text: r.message_text || null };
      }
      out.steps.push(entry);
    }
  } catch (e) {
    out.ok = false;
    out.error = { task_step: at, size: `${size.width}x${size.height}`, text: e.message };
  } finally {
    await page.close();
  }
  return out;
}

async function main() {
  if (typeof WebSocket === 'undefined') throw new Error('Following a walk in a browser needs Node 22 or later.');
  const sizes = input.sizes && input.sizes.length ? input.sizes : [{ width: 1280, height: 800, kind: 'desktop', touch: false }];
  const product = startProduct(input);
  const browser = launch(input.chrome);
  try {
    await waitForBase(product, input);
    const cdp = await connect(await browser.ready);
    const walks = [];
    for (const walk of input.walks) {
      // The first size writes the guide; the others only have to get through.
      let done = await followWalk(cdp, walk, sizes[0], true);
      for (const size of sizes.slice(1)) {
        if (!done.ok) break;
        const again = await followWalk(cdp, walk, size, false);
        if (!again.ok) done = { ...done, ok: false, error: again.error };
      }
      walks.push(done);
    }
    cdp.close();
    return { ok: true, walks };
  } finally {
    browser.close();
    product.stop();
  }
}

let result;
try { result = await main(); } catch (e) { result = { ok: false, error: e.message, walks: [] }; }
fs.writeFileSync(outputFile, JSON.stringify(result));
process.exit(0);
