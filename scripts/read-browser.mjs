#!/usr/bin/env node
// Opens places of a product in a headless browser and reads what they show.
// Run by the orchestrator, as a program of its own because a browser answers
// when it is ready, not at once: read-browser.mjs <input.json> <output.json>.
// It speaks to the browser through its own debugging channel. No dependencies
// beyond Node itself (22 or later, which brings WebSocket).
//
// Input:  { chrome, cwd, start, base, wait, openers: [{ place, state, url, steps, on }], sizes: [{ width, height, kind, touch }], model }
// Output: { ok, error, places: [{ place, state, size, opened, error, findings: [{ rule, text }] }] }
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const [inputFile, outputFile] = process.argv.slice(2);
const input = JSON.parse(fs.readFileSync(inputFile, 'utf8'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const LOAD_MS = 20000;

// ---------- what runs inside the page ----------
// One function, sent to the page as text. It compares what the page shows
// with the design system and returns what differs.
function inspect(model, want) {
  const findings = [];
  const say = (rule, text) => { if (findings.length < 60) findings.push({ rule, text }); };
  const root = document.querySelector('[data-place]');
  if (!root) return { findings: [{ rule: 'opens', text: 'The page shows no element that says which place it is (data-place="<place id>" data-state="<state>").' }], images: [], pseudo: [] };
  const shows = `${root.getAttribute('data-place')}, state "${root.getAttribute('data-state') || ''}"`;
  if (root.getAttribute('data-place') !== want.place || !(root.getAttribute('data-state') || '').split(/\s+/).includes(want.state)) return { findings: [{ rule: 'opens', text: `What opened is ${shows}, not this place in this state.` }], images: [], pseudo: [] };
  const style = (el) => getComputedStyle(el);
  const visible = (el) => { const r = el.getBoundingClientRect(); const cs = style(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0; };
  const name = (el) => { const t = (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40); return `<${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${typeof el.className === 'string' && el.className.trim() ? `.${el.className.trim().split(/\s+/).join('.')}` : ''}>${t ? ` "${t}"` : ''}`; };
  // A token's value as the browser states it for one property of one element.
  const probe = document.createElement('span');
  probe.setAttribute('data-atelier-probe', '');
  const cache = new Map();
  const norm = (prop, raw, el) => {
    const parent = el.parentElement || document.body;
    const size = style(el).fontSize;
    const key = `${prop}|${raw}|${size}|${style(parent).fontSize}`;
    if (cache.has(key)) return cache.get(key);
    let out = null;
    if (CSS.supports(prop, String(raw))) {
      parent.appendChild(probe);
      probe.style.cssText = '';
      probe.style.setProperty('font-size', size);
      // A width counts only where a line is drawn.
      probe.style.setProperty('border-style', 'solid');
      probe.style.setProperty('outline-style', 'solid');
      probe.style.setProperty(prop, String(raw));
      out = style(probe).getPropertyValue(prop);
      probe.remove();
    }
    cache.set(key, out);
    return out;
  };
  const LONG = {
    padding: ['padding-top', 'padding-right', 'padding-bottom', 'padding-left'],
    'border-color': ['border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color'],
    'border-width': ['border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width'],
    'border-radius': ['border-top-left-radius', 'border-top-right-radius', 'border-bottom-right-radius', 'border-bottom-left-radius'],
    gap: ['row-gap', 'column-gap'],
    background: ['background-color'],
    outline: ['outline-color'],
  };
  LONG.border = [...LONG['border-color'], ...LONG['border-width']];
  LONG.font = ['font-family', 'font-size', 'font-weight', 'line-height'];
  const NEUTRAL = { 'box-shadow': ['none'], 'line-height': ['normal'], 'letter-spacing': ['normal'], 'font-weight': ['400'], 'row-gap': ['normal', '0px'], 'column-gap': ['normal', '0px'] };
  const TEXT_PROPS = ['color', 'font-family', 'font-size', 'font-weight', 'line-height', 'letter-spacing'];
  const BOX_PROPS = ['background-color', ...LONG['border-color'], ...LONG['border-width'], ...LONG['border-radius'], ...LONG.padding, ...LONG.gap, 'box-shadow', 'outline-color'];
  const clear = (v) => /^rgba\(\s*\d+,\s*\d+,\s*\d+,\s*0\)$/.test(v) || v === 'transparent';
  const dataExceptions = new Map(model.exceptions.data.map((x) => [x.attribute, x.property]));
  const freeFor = (el) => { const from = el.getAttribute('data-from'); return from && dataExceptions.has(from) ? dataExceptions.get(from) : null; };
  // The values a part of a component takes in one variant and state.
  const expected = (id, variant, state, part) => { const c = model.components[id]; const v = c && c.resolved[variant]; const s = v && (v[state] || v.default); return (s && s[part]) || {}; };
  const stateOf = (el, def) => {
    const own = (el.getAttribute('data-state') || '').split(/\s+/).find((s) => def.states.includes(s) && s !== 'default');
    if (own) return own;
    if (def.states.includes('disabled') && el.matches(':disabled,[aria-disabled="true"]')) return 'disabled';
    return 'default';
  };
  const compare = (el, want2, where, covered) => {
    const free = freeFor(el);
    for (const [prop, raw] of Object.entries(want2)) {
      for (const l of LONG[prop] || [prop]) covered.add(l);
      covered.add(prop);
      if (prop === free) continue;
      const should = norm(prop, raw, el);
      const is = style(el).getPropertyValue(prop);
      if (should === null) say('values', `${where}: the design system gives ${prop} the value "${raw}", which a browser does not accept for it.`);
      else if (is !== should) say('values', `${where}: its ${prop} is ${is || '(none)'}, and the design system gives it ${should} (${raw}).`);
    }
  };

  const ACTS = 'a[href],button,input:not([type="hidden"]),select,textarea,summary,[role="button"],[role="link"],[role="checkbox"],[role="radio"],[role="switch"],[role="tab"],[role="menuitem"],[role="option"],[onclick],[contenteditable=""],[contenteditable="true"],[tabindex]:not([tabindex^="-"])';
  const REPLACED = 'img,svg,video,audio,canvas,object,embed,input,select,textarea,button,progress,meter';
  const images = [];
  const pseudo = [];
  let n = 0;
  const all = [document.body, ...document.body.querySelectorAll('*')].filter((el) => !el.closest('script,style,template,noscript,[data-atelier-probe]') && visible(el));
  for (const el of all) {
    const tag = el.tagName.toLowerCase();
    if (el.closest('svg') && tag !== 'svg') continue; // the inside of a sign is the sign's
    const comp = el.closest('[data-ds]');
    const covered = new Set();
    // Content that is embedded from someone else is a closed frame.
    if (tag === 'iframe') {
      const service = el.getAttribute('data-embed');
      if (!service) say('exception', `${name(el)} is a frame that names no outside service (data-embed="<service>"). Only content embedded from a service the architecture names may come from outside the design system.`);
      else if (!model.exceptions.embedded.includes(service)) say('exception', `${name(el)} embeds "${service}", which is not among the exceptions of this product or not an outside service the architecture names.`);
      continue;
    }
    if (el.hasAttribute('data-embed')) say('exception', `${name(el)} carries data-embed and is not a frame. Embedded content is a closed frame, so that nothing of it mixes with the product's own look.`);
    const from = el.getAttribute('data-from');
    if (from && !dataExceptions.has(from)) say('exception', `${name(el)} says a value of it comes from "${from}" (data-from), and no exception of this product names that attribute of the spec.`);
    if (el.hasAttribute('data-ds')) {
      const id = el.getAttribute('data-ds');
      const def = model.components[id];
      if (!def) { say('element', `${name(el)} says it is the component "${id}", which the design system does not hold.`); continue; }
      const variant = el.getAttribute('data-variant') || '';
      if (!def.variants.includes(variant)) { say('element', `${name(el)} is "${id}" in the variant "${variant}", which that component does not have (${def.variants.join(', ')}).`); continue; }
      const state = stateOf(el, def);
      compare(el, expected(id, variant, state, 'root'), `${name(el)} (${id}, ${variant}${state !== 'default' ? `, ${state}` : ''})`, covered);
      if (def.acts && model.limits.target) { const r = el.getBoundingClientRect(); if (r.width < model.limits.target - 0.5 || r.height < model.limits.target - 0.5) say('values', `${name(el)} (${id}) is ${Math.round(r.width)} by ${Math.round(r.height)} px. The design direction sets ${model.limits.target} px as the smallest thing a person who uses this product can hit.`); }
      const forced = ['hover', 'focus', 'active'].filter((s) => def.states.includes(s));
      if (forced.length) { el.setAttribute('data-atelier-n', String(++n)); pseudo.push({ n, id, variant, states: forced }); }
    } else if (el.hasAttribute('data-part')) {
      const part = el.getAttribute('data-part');
      const def = comp && model.components[comp.getAttribute('data-ds')];
      if (!def) say('element', `${name(el)} says it is the part "${part}" and stands in no component.`);
      else if (!def.parts.includes(part)) say('element', `${name(el)} says it is the part "${part}" of "${comp.getAttribute('data-ds')}", which has no such part (${def.parts.join(', ')}).`);
      else if (def.variants.includes(comp.getAttribute('data-variant') || '')) compare(el, expected(comp.getAttribute('data-ds'), comp.getAttribute('data-variant'), stateOf(comp, def), part), `${name(el)} (${comp.getAttribute('data-ds')}, part ${part})`, covered);
    }
    const ownText = [...el.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim());
    if (!comp && ownText) say('element', `${name(el)} shows text and is no component of the design system, and stands in none. Everything a person reads or acts on is a system component; only containers that arrange them are plain elements.`);
    if (!comp && el.matches(REPLACED)) say('element', `${name(el)} is no component of the design system, and stands in none.`);
    if (el.matches(ACTS) && !el.closest('[data-mark]')) say('choice', `${name(el)} can be acted on and carries no mark (data-mark="<mark id>"). Nothing a person can act on exists without a mark of the wireframes.`);
    if (tag === 'img') images.push({ src: el.currentSrc || el.src || '', from: Boolean(freeFor(el)), name: name(el) });
    // Every look value in use is a value of a token, whoever set it.
    const free = freeFor(el);
    for (const prop of [...(ownText ? TEXT_PROPS : []), ...BOX_PROPS]) {
      if (covered.has(prop) || prop === free) continue;
      const is = style(el).getPropertyValue(prop);
      if (!is || (NEUTRAL[prop] || []).includes(is) || is === '0px') continue;
      if (/color$/.test(prop)) {
        if (clear(is)) continue;
        const side = /^border-(top|right|bottom|left)-color$/.exec(prop);
        if (side && style(el).getPropertyValue(`border-${side[1]}-width`) === '0px') continue;
        if (prop === 'outline-color' && (style(el).outlineStyle === 'none' || style(el).outlineWidth === '0px')) continue;
      }
      if (!model.tokens.some((raw) => norm(prop, raw, el) === is)) say('values', `${name(el)}: its ${prop} is ${is}, which is the value of no token of the design system.`);
    }
    if (style(el).backgroundImage !== 'none' && !covered.has('background-image') && !covered.has('background')) say('values', `${name(el)}: it has a background picture (${style(el).backgroundImage.slice(0, 80)}), which no token of the design system gives it.`);
  }
  // At this size nobody has to move the page sideways, and nothing stands
  // outside the window or is cut off.
  const wide = document.documentElement.clientWidth;
  if (want.touch && wide > want.width + 1) say('size', `the page is laid out ${wide} px wide and then shrunk, so everything on it is tiny. It says how wide it is to be laid out: <meta name="viewport" content="width=device-width, initial-scale=1">.`);
  else {
    const scrolls = (el, how) => /(auto|scroll)/.test(style(el)[how]);
    const inScroller = (el) => { for (let p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) if (scrolls(p, 'overflowX') && p.scrollWidth > p.clientWidth) return true; return false; };
    const over = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - wide;
    const outside = all.filter((el) => el !== document.body && !(el.closest('svg') && el.tagName.toLowerCase() !== 'svg') && !inScroller(el)).filter((el) => { const r = el.getBoundingClientRect(); const x = window.scrollX; return r.right + x > wide + 1 || r.left + x < -1; });
    // The innermost ones say where it comes from.
    const inner = outside.filter((el) => !outside.some((o) => o !== el && el.contains(o)));
    if (over > 1) say('size', `the page is ${over} px wider than the window, so a person has to move it sideways to read it.${inner.length ? ` What sticks out: ${inner.slice(0, 3).map(name).join(', ')}.` : ''}`);
    else for (const el of inner.slice(0, 5)) if (el.closest('[data-ds],[data-mark]')) say('size', `${name(el)} stands partly or wholly outside the window, and the page does not move to it.`);
    for (const el of all) {
      if (el === document.body || !el.closest('[data-ds]') || el.matches(REPLACED.replace('button,', ''))) continue;
      const cs = style(el);
      if (!(el.textContent || '').trim() || el.clientWidth < 1 || cs.position === 'absolute' && el.clientWidth <= 1) continue;
      const cutX = /(hidden|clip)/.test(cs.overflowX) && el.scrollWidth > el.clientWidth + 1 && cs.textOverflow !== 'ellipsis';
      const cutY = /(hidden|clip)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 1 && (!cs.webkitLineClamp || cs.webkitLineClamp === 'none');
      if (cutX || cutY) say('size', `${name(el)} is cut off: what it holds is ${cutX ? `${el.scrollWidth} px wide and it shows ${el.clientWidth}` : `${el.scrollHeight} px high and it shows ${el.clientHeight}`}.`);
    }
  }
  // Each mark of this place and state shows as the component the choosing rules computed.
  const here = model.choices.filter((c) => c.place === want.place && c.states.includes(want.state));
  for (const c of here) {
    const el = document.querySelector(`[data-mark="${c.mark}"]`);
    if (!el || !visible(el)) { say('choice', `Mark ${c.mark} (${c.kind} "${c.meaning}") does not show. The wireframes put it in this place in this state.`); continue; }
    if (el.getAttribute('data-ds') !== c.component || el.getAttribute('data-variant') !== c.variant) say('choice', `Mark ${c.mark} (${c.kind} "${c.meaning}") shows as ${el.getAttribute('data-ds') || 'no component'}${el.getAttribute('data-variant') ? `, ${el.getAttribute('data-variant')}` : ''}. The choosing rules give it ${c.component}, ${c.variant} (question ${c.question}: ${c.ask}).`);
    if (c.message && !(el.getAttribute('data-message') === c.message || el.querySelector(`[data-message="${c.message}"]`))) say('message', `Mark ${c.mark} does not show message ${c.message} (data-message="${c.message}" on it or inside it).`);
  }
  for (const el of document.querySelectorAll('[data-mark]')) {
    const id = el.getAttribute('data-mark');
    if (visible(el) && !here.some((c) => c.mark === id)) say('choice', `${name(el)} carries mark ${id}, which the wireframes do not put in this place in this state.`);
  }
  // A message reads exactly as the catalogue words it.
  for (const el of document.querySelectorAll('[data-message]')) {
    if (!visible(el)) continue;
    const id = el.getAttribute('data-message');
    const words = model.messages[id];
    const shown = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (!words) { say('message', `${name(el)} shows message ${id}, which the catalogue does not hold.`); continue; }
    const fits = Object.values(words).some((w) => new RegExp(`^${String(w).replace(/\s+/g, ' ').trim().replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\\?\{[^{}]*\\?\}/g, '.+')}$`).test(shown));
    if (!fits) say('message', `Message ${id} reads "${shown.slice(0, 120)}", and the catalogue words it "${String(Object.values(words)[0]).slice(0, 120)}".`);
  }
  return { findings, images, pseudo };
}

// A component in a state the pointer or the keyboard puts it in.
function inspectForced(model, n, id, variant, state) {
  const el = document.querySelector(`[data-atelier-n="${n}"]`);
  if (!el) return [];
  const out = [];
  const c = model.components[id];
  const want = (c.resolved[variant] || {})[state] || {};
  const probe = document.createElement('span');
  for (const [part, props] of Object.entries(want)) {
    const at = part === 'root' ? el : el.querySelector(`[data-part="${part}"]`);
    if (!at) continue;
    for (const [prop, raw] of Object.entries(props)) {
      (at.parentElement || document.body).appendChild(probe);
      probe.style.cssText = '';
      probe.style.setProperty('font-size', getComputedStyle(at).fontSize);
      probe.style.setProperty('border-style', 'solid');
      probe.style.setProperty('outline-style', 'solid');
      probe.style.setProperty(prop, String(raw));
      const should = getComputedStyle(probe).getPropertyValue(prop);
      probe.remove();
      const is = getComputedStyle(at).getPropertyValue(prop);
      if (is !== should) out.push({ rule: 'values', text: `<${at.tagName.toLowerCase()}> (${id}, ${variant}, ${state}${part === 'root' ? '' : `, part ${part}`}): its ${prop} is ${is || '(none)'}, and the design system gives it ${should} (${raw}).` });
    }
  }
  return out;
}

// ---------- the browser ----------
function launch(chrome) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'atelier-browser-'));
  const child = spawn(chrome, ['--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', '--disable-extensions', '--disable-background-networking', '--disable-component-update', '--disable-sync', '--disable-default-apps', '--no-default-browser-check', '--hide-scrollbars', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const ready = new Promise((resolve, reject) => {
    let err = '';
    const timer = setTimeout(() => reject(new Error(`The browser did not start in 30 seconds.${err ? ` It said: ${err.slice(-300)}` : ''}`)), 30000);
    child.stderr.on('data', (d) => { err += d; const m = /DevTools listening on (ws:\/\/\S+)/.exec(err); if (m) { clearTimeout(timer); resolve(m[1]); } });
    child.on('error', (e) => { clearTimeout(timer); reject(new Error(`The browser could not be started (${e.message}).`)); });
    child.on('exit', (code) => { clearTimeout(timer); reject(new Error(`The browser stopped at once (exit code ${code}).${err ? ` It said: ${err.slice(-300)}` : ''}`)); });
  });
  const close = () => { try { child.kill('SIGKILL'); } catch { /* gone */ } try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* left for the system */ } };
  return { ready, close };
}

function connect(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    let id = 0;
    const waiting = new Map();
    const listeners = new Set();
    ws.addEventListener('message', (e) => {
      const msg = JSON.parse(e.data);
      if (msg.id && waiting.has(msg.id)) { const w = waiting.get(msg.id); waiting.delete(msg.id); if (msg.error) w.reject(new Error(msg.error.message)); else w.resolve(msg.result); } else for (const l of listeners) l(msg);
    });
    ws.addEventListener('error', () => reject(new Error('The browser\'s debugging channel could not be reached.')));
    ws.addEventListener('open', () => resolve({
      send: (method, params = {}, sessionId) => new Promise((res, rej) => { const n = ++id; waiting.set(n, { resolve: res, reject: rej }); ws.send(JSON.stringify({ id: n, method, params, ...(sessionId ? { sessionId } : {}) })); }),
      once: (method, sessionId, ms) => new Promise((res, rej) => {
        const timer = setTimeout(() => { listeners.delete(l); rej(new Error(`nothing came in ${Math.round(ms / 1000)} seconds`)); }, ms);
        const l = (msg) => { if (msg.method === method && (!sessionId || msg.sessionId === sessionId)) { clearTimeout(timer); listeners.delete(l); res(msg.params); } };
        listeners.add(l);
      }),
      close: () => ws.close(),
    }));
  });
}

// The product itself, when it must be started to be opened.
function startProduct() {
  if (!input.start) return { stop: () => {} };
  const child = spawn(input.start, { cwd: input.cwd, shell: true, detached: true, stdio: 'ignore', env: { ...process.env, CI: '1' } });
  let ended = null;
  child.on('exit', (code) => { ended = code; });
  return { child, ended: () => ended, stop: () => { try { process.kill(-child.pid, 'SIGKILL'); } catch { /* gone */ } } };
}
async function waitForBase(product) {
  if (!input.base) return;
  const until = Date.now() + (Number(input.wait) > 0 ? Number(input.wait) : 60) * 1000;
  while (Date.now() < until) {
    if (product.ended && product.ended() !== null) throw new Error(`The product stopped right after "${input.start}" (exit code ${product.ended()}), so no place of it can be opened.`);
    try { await fetch(input.base, { signal: AbortSignal.timeout(3000) }); return; } catch { await sleep(400); }
  }
  throw new Error(`Nothing answered at ${input.base}${input.start ? ` after "${input.start}"` : ''}.`);
}
function address(url) {
  if (/^https?:\/\//i.test(url)) return url;
  if (input.base) return new URL(url, input.base).href;
  const m = /^([^?#]*)(.*)$/.exec(url);
  return pathToFileURL(path.resolve(input.cwd, m[1])).href + m[2];
}

async function openOne(cdp, opener, assets, size, first) {
  const out = { place: opener.place, state: opener.state, size: `${size.width}x${size.height}`, opened: false, findings: [] };
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  try {
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
    const send = (method, params) => cdp.send(method, params, sessionId);
    const evaluate = async (expression) => {
      const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text);
      return r.result.value;
    };
    await send('Page.enable');
    await send('Runtime.enable');
    await send('DOM.enable');
    await send('CSS.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: size.width, height: size.height, screenWidth: size.width, screenHeight: size.height, deviceScaleFactor: 1, mobile: size.touch });
    if (size.touch) await send('Emulation.setTouchEmulationEnabled', { enabled: true });
    const loaded = cdp.once('Page.loadEventFired', sessionId, LOAD_MS);
    const nav = await send('Page.navigate', { url: address(opener.url) });
    if (nav.errorText) throw new Error(`${address(opener.url)} does not open (${nav.errorText}).`);
    await loaded.catch(() => { throw new Error(`${address(opener.url)} did not finish loading in ${LOAD_MS / 1000} seconds.`); });
    await sleep(150);
    // A place may be reached another way on a small screen: "on" holds the steps for that kind of device.
    const own = opener.on && Array.isArray(opener.on[size.kind]) ? opener.on[size.kind] : null;
    for (const step of own || (Array.isArray(opener.steps) ? opener.steps : [])) {
      const sel = JSON.stringify(String(step.click || step.fill || step.for || ''));
      if (step.click) { if (!await evaluate(`(() => { const el = document.querySelector(${sel}); if (!el) return false; el.click(); return true; })()`)) throw new Error(`The step "click ${step.click}" finds nothing to click.`); } else if (step.fill) { if (!await evaluate(`(() => { const el = document.querySelector(${sel}); if (!el) return false; el.focus(); el.value = ${JSON.stringify(String(step.value ?? ''))}; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`)) throw new Error(`The step "fill ${step.fill}" finds nothing to fill.`); } else if (step.for) {
        const until = Date.now() + 10000;
        while (!await evaluate(`Boolean(document.querySelector(${sel}))`)) { if (Date.now() > until) throw new Error(`The step "wait for ${step.for}" waited 10 seconds and it never showed.`); await sleep(100); }
      } else if (Number(step.wait) > 0) await sleep(Math.min(Number(step.wait), 10000));
      else throw new Error(`A step of the opener is none of: { "click": "<selector>" }, { "fill": "<selector>", "value": "..." }, { "for": "<selector>" }, { "wait": <milliseconds> }.`);
      await sleep(60);
    }
    const model = JSON.stringify(input.model);
    const read = await evaluate(`(${inspect.toString()})(${model}, ${JSON.stringify({ place: opener.place, state: opener.state, width: size.width, touch: size.touch })})`);
    out.findings.push(...read.findings);
    out.opened = !read.findings.some((f) => f.rule === 'opens');
    if (!out.opened) { out.error = read.findings.find((f) => f.rule === 'opens').text; return out; }
    // A logo or a picture is a file of the design system, known by its fingerprint.
    if (read.images.length) {
      const { frameTree } = await send('Page.getFrameTree');
      for (const img of read.images) {
        if (img.from) continue;
        let digest = null;
        try {
          if (img.src.startsWith('data:')) { const m = /^data:[^,]*?(;base64)?,(.*)$/s.exec(img.src); digest = crypto.createHash('sha256').update(m[1] ? Buffer.from(m[2], 'base64') : Buffer.from(decodeURIComponent(m[2]))).digest('hex'); } else {
            const body = await send('Page.getResourceContent', { frameId: frameTree.frame.id, url: img.src });
            digest = crypto.createHash('sha256').update(body.base64Encoded ? Buffer.from(body.content, 'base64') : Buffer.from(body.content)).digest('hex');
          }
        } catch { /* told below */ }
        if (!digest || !assets.has(digest)) out.findings.push({ rule: 'values', text: `${img.name}: the picture it shows is no file of the design system (${input.model.assets_dir}/). A logo or a picture comes from there, or is data the person supplied, named as an exception.` });
      }
    }
    // The states the pointer and the keyboard bring about: the same at every size, so read once.
    if (first && read.pseudo.length) {
      const { root } = await send('DOM.getDocument', { depth: 0 });
      for (const p of read.pseudo.slice(0, 40)) {
        const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector: `[data-atelier-n="${p.n}"]` });
        if (!nodeId) continue;
        for (const state of p.states) {
          await send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: [state === 'focus' ? 'focus-visible' : state, ...(state === 'focus' ? ['focus'] : [])] });
          out.findings.push(...(await evaluate(`(${inspectForced.toString()})(${model}, ${p.n}, ${JSON.stringify(p.id)}, ${JSON.stringify(p.variant)}, ${JSON.stringify(state)})`)).map((f) => ({ ...f, once: true })));
          await send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: [] });
        }
      }
    }
    return out;
  } catch (e) {
    out.opened = false;
    out.error = e.message;
    return out;
  } finally {
    await cdp.send('Target.closeTarget', { targetId }).catch(() => {});
  }
}

async function main() {
  if (typeof WebSocket === 'undefined') throw new Error('Reading a product in a browser needs Node 22 or later.');
  const assets = new Set(input.model.assets || []);
  const product = startProduct();
  const browser = launch(input.chrome);
  try {
    await waitForBase(product);
    const cdp = await connect(await browser.ready);
    const places = [];
    for (const opener of input.openers) for (const size of input.sizes) places.push(await openOne(cdp, opener, assets, size, size === input.sizes[0]));
    cdp.close();
    return { ok: true, places };
  } finally {
    browser.close();
    product.stop();
  }
}

let result;
try { result = await main(); } catch (e) { result = { ok: false, error: e.message, places: [] }; }
fs.writeFileSync(outputFile, JSON.stringify(result));
process.exit(0);
