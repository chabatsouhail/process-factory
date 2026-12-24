// The page of the design system: written at any phase from the files as they
// stand, for one solution or for the version all solutions share, and opened
// here in a real browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { workspace, confirmSpec, confirmDirection, confirmTasks, confirmWireframes, confirmVisual } from './helpers.mjs';
import { specimen, componentsCss, previewHtml } from '../scripts/design.mjs';
import * as F from './design-fixture.mjs';

const denied = (out) => /"deny"/.test(out);

test('the design system can be looked at in any phase, and keeps one link', () => {
  const ws = workspace();
  assert.match(ws.run('system', 'show').out, /REFUSED/);
  ws.must('init', 'demo', '--name', 'Demo');
  const page = () => fs.readFileSync(path.join(ws.root, 'demo/design-system/index.html'), 'utf8');

  // Before anything is made, the page says so and draws nothing.
  assert.match(ws.must('system', 'show'), /Wrote workshop\/demo\/design-system\/index\.html[^]*How it behaves and speaks: not started \(phase 2\)[^]*The look: not started \(phase 5\)[^]*It has no link yet/);
  assert.match(page(), /Not made yet/);
  assert.doesNotMatch(page(), /Empty until|<section id="components"/);

  confirmSpec(ws, 'demo');
  confirmDirection(ws, 'demo', 1);
  // The rules are there, the look is named as still to come.
  assert.match(ws.must('system', 'show', 'demo'), /How it behaves and speaks: confirmed \(phase 2\), version 1\./);
  assert.match(page(), /The answer before the reason/);
  assert.match(page(), /<section id="behaviour">/);
  assert.match(page(), /<td>Components<\/td><td>phase 5, /);

  // The link is kept, handed back, and only an https address is one.
  assert.match(ws.run('system', 'link', 'demo', 'javascript:alert(1)').out, /REFUSED/);
  ws.must('system', 'link', 'demo', 'https://claude.ai/artifact/abc');
  confirmTasks(ws, 'demo');
  confirmWireframes(ws, 'demo');
  // A template that begin put there is not a look.
  ws.must('begin', 'demo', 'visual-system');
  assert.match(ws.must('system', 'show', 'demo'), /The look: being worked on, nothing here is final yet/);
  assert.doesNotMatch(page(), /<section id="components"/);
  confirmVisual(ws, 'demo', 2);
  assert.match(ws.must('system', 'show', 'demo'), /The look: confirmed \(phase 5\), version 2\.[^]*published before at https:\/\/claude\.ai\/artifact\/abc/);
  const html = page();
  for (const id of ['recognisable', 'principles', 'f-colour', 'f-typography', 'components', 'behaviour', 'words', 'choosing', 'versions']) assert.ok(html.includes(`<section id="${id}">`), id);
  assert.doesNotMatch(html, /Not made yet/);
  assert.match(html, /#1d4ed8/);
  assert.match(html, /<strong>Where it shows:<\/strong> Leave request/);

  // Looking changes no phase, and nobody edits the page.
  assert.equal(JSON.parse(ws.must('next', 'demo', '--json')).stage, 'prototype');
  assert.ok(denied(ws.guard('edit', { tool_input: { file_path: path.join(ws.root, 'demo/design-system/index.html') } })));

  // With a second solution and none named, the page is the shared version's.
  ws.must('init', 'two', '--name', 'Two');
  assert.match(ws.must('system', 'show'), /Wrote workshop\/design-system\/index\.html: the design system of all solutions[^]*Version 2, the latest published one/);
  assert.match(fs.readFileSync(path.join(ws.root, 'design-system/index.html'), 'utf8'), /<section id="components">/);
  ws.must('system', 'link', 'https://claude.ai/artifact/shared');
  assert.equal(JSON.parse(ws.must('system', 'show', '--json')).link, 'https://claude.ai/artifact/shared');
  assert.equal(JSON.parse(ws.must('system', 'show', 'demo', '--json')).link, 'https://claude.ai/artifact/abc');
  assert.match(ws.must('system'), /latest published version is 2/, 'the versions are read as before');
});

test('a component is shown held in each of its states, and the product\'s own styles do not change', () => {
  const button = { id: 'button', purpose: 'x', serves: [], element: 'button', target: null, parts: [{ id: 'root', element: '' }], variants: [{ id: 'primary', means: 'm' }], states: ['default', 'hover', 'busy'], values: [{ part: 'root', variant: '*', state: 'hover', property: 'color', token: 'semantic.color.text' }] };
  assert.match(specimen(button, button.variants[0], 'hover'), /^<button [^>]*data-held="hover"/);
  assert.match(specimen(button, button.variants[0], 'busy'), /data-state="busy"/);
  assert.doesNotMatch(specimen(button, button.variants[0]), /data-held|data-state/);
  assert.match(specimen({ ...button, element: 'td' }, button.variants[0]), /^<div /);
  assert.match(componentsCss([button], 'n'), /\[data-ds="button"\]:hover \{/);
  assert.match(componentsCss([button], 'n', { held: true }), /:is\(:hover,\[data-held="hover"\]\) \{/);
  const page = previewHtml({ name: 'N', components: [button], tokens: F.TOKENS, note: 'n' });
  for (const s of button.states) assert.ok(page.includes(`primary, ${s}: m`), s);
});
