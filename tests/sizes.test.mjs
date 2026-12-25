// Every screen is opened at the sizes the users' devices have, and a missing
// browser is told on the first day.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { screenSizes, readDevice } from '../scripts/screens.mjs';
import { F, put, workspace, confirmSpec, confirmDirection, confirmTasks, confirmWireframes, confirmVisual, nextOf, writePrototype } from './helpers.mjs';

const at = (...devices) => screenSizes({ technology: { devices } }).map((s) => `${s.width}x${s.height}${s.touch ? ' touch' : ''}`);

test('the devices of the spec say the sizes, and what cannot be read is never left out', () => {
  assert.deepEqual(at({ name: 'phone', kind: 'phone' }), ['360x740 touch', '430x932 touch']);
  assert.deepEqual(at({ name: 'my phone', kind: 'phone', size: '393x852' }), ['393x852 touch']);
  assert.deepEqual(at({ name: 'hall display', kind: 'other', size: '1080x1920' }, { name: 'label printer', kind: 'none' }), ['1080x1920']);
  // Written before a device had a kind.
  assert.deepEqual(at("operator's own phone", 'shared office PC'), ['360x740 touch', '430x932 touch', '1280x720', '1920x1080']);
  assert.deepEqual(at('whatever is there'), ['360x740 touch', '430x932 touch', '1280x720', '1920x1080']);
  assert.deepEqual(at(), ['360x740 touch', '430x932 touch', '1280x720', '1920x1080']);
  assert.match(readDevice({ name: 'kiosk', kind: 'other' }).problem, /its size is asked for/);
  assert.match(readDevice({ name: 'kiosk', kind: 'telly' }).problem, /has the kind "telly"/);
  assert.match(readDevice({ name: 'kiosk', kind: 'phone', size: 'big' }).problem, /width and height in CSS pixels/);
});

const onLoad = (body) => `<script>addEventListener('DOMContentLoaded', () => { ${body} });</script>`;
test('what fits one window and not another is refused, with the device it fails on', () => {
  const ws = workspace();
  ws.env.ATELIER_BROWSER = '/nowhere/chrome';
  // Nobody finds out at the end: it is said when the solution is created and with every step.
  assert.match(ws.must('init', 'demo', '--name', 'Demo'), /NOT READY TO CHECK SCREENS: ATELIER_BROWSER names "\/nowhere\/chrome", and nothing is there/);
  assert.equal(nextOf(ws, 'demo').browser_missing, true);
  delete ws.env.ATELIER_BROWSER;
  assert.equal(nextOf(ws, 'demo').browser_missing, undefined);
  confirmSpec(ws, 'demo');
  confirmDirection(ws, 'demo', 1);
  confirmTasks(ws, 'demo');
  confirmWireframes(ws, 'demo');
  confirmVisual(ws, 'demo', 2);
  // The phase that needs it does not begin without it, and nothing is lost.
  ws.env.ATELIER_BROWSER = '/nowhere/chrome';
  assert.match(ws.run('begin', 'demo', 'prototype').out, /REFUSED: [^\n]*cannot begin on this machine[^\n]*Nothing was started or lost/);
  delete ws.env.ATELIER_BROWSER;
  ws.must('begin', 'demo', 'prototype');
  ws.write('demo/design/usability-test.md', '# Test\n');
  ws.plain = true;
  const refused = (fault, says) => {
    const files = F.prototypeFiles(fault);
    put(ws, 'demo', fault.files ? fault.files(files) : files);
    const r = ws.run('submit', 'demo', 'prototype');
    assert.ok(!r.ok);
    assert.match(r.out, says);
    return r.out;
  };
  // Too wide for a phone, and fine on the office PC.
  const wide = refused({ head: onLoad("document.querySelector('main').style.width = '700px';") }, /the page is 3\d\d px wider than the window, so a person has to move it sideways to read it\.[^\n]*\(In a window of 360 by 740, operator's own phone\.\)\n[^\n]*\(In a window of 430 by 932, operator's own phone\.\)/);
  assert.doesNotMatch(wide, /1280 by 720/);
  // Words cut off, at every size: said once, without a size.
  const cut = refused({ head: onLoad("const s = document.querySelector('[data-ds=status]'); s.style.width = '30px'; s.style.overflow = 'hidden'; s.style.whiteSpace = 'nowrap';") }, /<p> "Submitted" is cut off: what it holds is \d+ px wide and it shows 30\.\n/);
  assert.doesNotMatch(cut, /cut off[^\n]*In a window/);
  // Laid out for a computer and shrunk on a phone.
  refused({ files: (all) => Object.fromEntries(Object.entries(all).map(([k, v]) => [k, v.replace(/<meta name="viewport"[^>]*>/, '')])) }, /the page is laid out 980 px wide and then shrunk[^\n]*In a window of 360 by 740/);
  // Drawn beside the window, where nobody can go.
  refused({ head: onLoad("const s = document.querySelector('[data-mark=MK-02]'); s.style.position = 'fixed'; s.style.left = '500px';") }, /<button> "Approve" stands partly or wholly outside the window[^\n]*360 by 740/);
  writePrototype(ws, 'demo');
  ws.must('submit', 'demo', 'prototype');
  const checks = ws.read('demo/reports/prototype/checks-r1.json');
  assert.deepEqual(checks.running.sizes.map((s) => s.width), [360, 430, 1280, 1920]);
  assert.equal(checks.running.opened, checks.running.of);
  assert.equal(new Set(checks.running.places.map((p) => p.size)).size, 4);
});
