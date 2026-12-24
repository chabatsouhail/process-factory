// The headless browser the orchestrator reads products and follows walks in,
// spoken to through its own debugging channel. Shared by read-browser.mjs and
// walk-browser.mjs. No dependencies beyond Node itself (22 or later, which
// brings WebSocket).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const LOAD_MS = 20000;

export function launch(chrome) {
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

export function connect(url) {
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
export function startProduct(input) {
  if (!input.start) return { stop: () => {} };
  const child = spawn(input.start, { cwd: input.cwd, shell: true, detached: true, stdio: 'ignore', env: { ...process.env, CI: '1' } });
  let ended = null;
  child.on('exit', (code) => { ended = code; });
  return { child, ended: () => ended, stop: () => { try { process.kill(-child.pid, 'SIGKILL'); } catch { /* gone */ } } };
}
export async function waitForBase(product, input) {
  if (!input.base) return;
  const until = Date.now() + (Number(input.wait) > 0 ? Number(input.wait) : 60) * 1000;
  while (Date.now() < until) {
    if (product.ended && product.ended() !== null) throw new Error(`The product stopped right after "${input.start}" (exit code ${product.ended()}), so no place of it can be opened.`);
    try { await fetch(input.base, { signal: AbortSignal.timeout(3000) }); return; } catch { await sleep(400); }
  }
  throw new Error(`Nothing answered at ${input.base}${input.start ? ` after "${input.start}"` : ''}.`);
}
export function address(url, input) {
  if (/^https?:\/\//i.test(url)) return url;
  if (input.base) return new URL(url, input.base).href;
  const m = /^([^?#]*)(.*)$/.exec(url);
  return pathToFileURL(path.resolve(input.cwd, m[1])).href + m[2];
}

// One page of the browser: a tab of its own, in a context of its own when asked.
export async function openPage(cdp, size, { fresh = false } = {}) {
  const context = fresh ? (await cdp.send('Target.createBrowserContext', {})).browserContextId : null;
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank', ...(context ? { browserContextId: context } : {}) });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const send = (method, params) => cdp.send(method, params, sessionId);
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text);
    return r.result.value;
  };
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: size.width, height: size.height, screenWidth: size.width, screenHeight: size.height, deviceScaleFactor: 1, mobile: Boolean(size.touch) });
  if (size.touch) await send('Emulation.setTouchEmulationEnabled', { enabled: true });
  const go = async (url) => {
    const loaded = cdp.once('Page.loadEventFired', sessionId, LOAD_MS);
    const nav = await send('Page.navigate', { url });
    if (nav.errorText) { loaded.catch(() => {}); throw new Error(`${url} does not open (${nav.errorText}).`); }
    await loaded.catch(() => { throw new Error(`${url} did not finish loading in ${LOAD_MS / 1000} seconds.`); });
    await sleep(150);
  };
  const close = async () => {
    await cdp.send('Target.closeTarget', { targetId }).catch(() => {});
    if (context) await cdp.send('Target.disposeBrowserContext', { browserContextId: context }).catch(() => {});
  };
  return { send, evaluate, go, close, sessionId };
}
