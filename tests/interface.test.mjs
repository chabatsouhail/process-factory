// The interface of a product is any point where someone, or something,
// exchanges with it. Phases 4, 5 and 6 answer a question about it, in the
// form chosen for the product: screens are one form, not the only one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  SCREENS, workspace, passAndConfirm, confirmSpec, writeRules, writeLook, writeDirection, confirmTasks, writeTexts, setProfile, LOOK, changelog, WIREFRAME_PAGE
} from './helpers.mjs';

// A program used by typing commands: nothing in it is a page.
const TERMINAL = {
  interface: 'One person uses it in a terminal: they type a command with its arguments and read the lines it prints back.',
  read_as: 'terminal',
  answers: {
    wireframes: { form: 'an annotated transcript of every command, what is typed and what comes back', why: 'What the user meets is text in a terminal, so the text itself is what can be judged.', open: 'design/wireframes/session.md' },
    'visual-system': { form: 'the rules for the printed text: order, alignment, emphasis, the wording of states', why: 'Its presentation is how its lines are laid out and marked, not colours on a page.', open: 'design/visual/output.md' },
    prototype: { applies: false, why: 'Stand-in for a reason: see the test.' },
  },
};

function toDirection(ws, slug = 'demo') {
  ws.must('init', slug, '--name', 'Demo');
  confirmSpec(ws, slug);
  ws.must('begin', slug, 'design-direction');
  writeRules(ws, slug, 1);
}

test('the design direction says what the interface is and the form of each design phase, with its reason', () => {
  const ws = workspace();
  toDirection(ws);
  writeDirection(ws, 'demo', { iface: null });
  // Asked before the first step of the design system: nothing else is looked at until it is there.
  const early = JSON.parse(ws.run('next', 'demo', '--json').out);
  assert.equal(early.action, 'work');
  assert.ok(early.before_steps.includes('design/direction/interface.json'), 'what the interface is comes before the first step');
  assert.match(early.instruction, /design\/direction\/interface\.json/);
  ws.write('demo/design/direction/interface.json', { interface: 'A web app.', answers: {} });
  const out = ws.run('submit', 'demo', 'design-direction').out;
  assert.match(out, /needs "interface": in plain words, who or what exchanges with the product/);
  assert.match(out, /has no answer for "wireframes"\. Its question: What does the user meet at each step, what can they do there, and how does the product respond\?/);
  assert.match(out, /has no answer for "prototype"\. Its question: Can someone try it before it is built\?/);
  // A form without its reason, a file outside the phase's folder, and "does not apply" without a reason are each refused.
  ws.write('demo/design/direction/interface.json', { ...TERMINAL, answers: { wireframes: { form: 'a transcript', why: '', open: 'design/wireframes/session.md' }, 'visual-system': { form: 'text rules', why: TERMINAL.answers['visual-system'].why, open: 'architecture/output.md' }, prototype: { applies: false } } });
  const bad = ws.run('submit', 'demo', 'design-direction').out;
  assert.match(bad, /"wireframes" does not say why this form fits this product/);
  assert.match(bad, /"visual-system" opens "architecture\/output\.md", which is not a file inside design\/visual\//);
  assert.match(bad, /says the question of "prototype" does not apply, without a reason/);
  ws.write('demo/design/direction/interface.json', SCREENS);
  ws.must('submit', 'demo', 'design-direction');
});

test('a product with no screens goes through phases 4 to 6 in its own form, and a question that does not apply is written down and confirmed', () => {
  const ws = workspace();
  toDirection(ws);
  writeDirection(ws, 'demo', { iface: { ...TERMINAL, answers: { ...TERMINAL.answers, prototype: { applies: false, why: 'Nothing is exchanged before the first command runs, so there is nothing to try that the transcript does not already show in full.' } } } });
  ws.must('submit', 'demo', 'design-direction');
  passAndConfirm(ws, 'demo', 'design-direction');
  const direction = fs.readFileSync(path.join(ws.root, 'demo/review/design-direction/index.html'), 'utf8');
  assert.match(direction, /The interface of this product/);
  assert.match(direction, /an annotated transcript of every command/);
  assert.match(direction, /does not apply to this product/);
  confirmTasks(ws, 'demo');

  // Phase 4: no page is asked for, the file named under "open" is.
  ws.must('begin', 'demo', 'wireframes');
  writeTexts(ws, 'demo');
  const missing = ws.run('submit', 'demo', 'wireframes').out;
  assert.match(missing, /design\/wireframes\/session\.md/);
  assert.doesNotMatch(missing, /index\.html/);
  ws.write('demo/design/wireframes/session.md', '# Session\n\n## Add a task\n\n```\n$ todo add "Buy milk"\nAdded: Buy milk\n```\n');
  ws.must('submit', 'demo', 'wireframes');
  passAndConfirm(ws, 'demo', 'wireframes');
  const page = fs.readFileSync(path.join(ws.root, 'demo/review/wireframes/index.html'), 'utf8');
  assert.match(page, /This phase answers: What does the user meet at each step/);
  assert.match(page, /todo add &quot;Buy milk&quot;|todo add "Buy milk"/);

  // Phase 5: the look is settled without a preview page, and a brand fact with no place in this form says so.
  ws.must('begin', 'demo', 'visual-system');
  setProfile(ws);
  ws.write(`${LOOK('demo')}/look.json`, { version: 2, brand: { logo: { not_used: 'A terminal shows no picture.' }, colours: { not_used: 'It prints in the colours of the terminal it runs in.' }, typefaces: { not_used: 'The terminal sets the typeface.' } }, changelog: changelog('demo', 2) });
  ws.write('demo/design/visual/visual.md', '# Visual direction\n');
  assert.match(ws.run('submit', 'demo', 'visual-system').out, /design\/visual\/output\.md/);
  ws.write('demo/design/visual/output.md', '# Printed text\n\nOne fact per line, the state first.\n');
  ws.must('submit', 'demo', 'visual-system');
  passAndConfirm(ws, 'demo', 'visual-system');

  // Phase 6 does not apply: the reason is written in full, audited and confirmed like any phase.
  ws.must('begin', 'demo', 'prototype');
  assert.match(ws.run('submit', 'demo', 'prototype').out, /design\/prototype\/does-not-apply\.md/);
  ws.write('demo/design/prototype/does-not-apply.md', 'Not needed.');
  assert.match(ws.run('submit', 'demo', 'prototype').out, /does-not-apply\.md/);
  ws.write('demo/design/prototype/does-not-apply.md', '# Why this phase does not apply\n\nNothing is exchanged before the first command runs, so there is nothing to try that the transcript of phase 4 does not already show in full.\n');
  ws.must('submit', 'demo', 'prototype');
  assert.match(passAndConfirm(ws, 'demo', 'prototype'), /confirmed/i);
  const proto = fs.readFileSync(path.join(ws.root, 'demo/review/prototype/index.html'), 'utf8');
  assert.match(proto, /It was judged not to apply to this product/);
  assert.equal(JSON.parse(ws.must('next', 'demo', '--json')).stage, 'architecture');
});

test('a product with screens loses none of its checks', () => {
  const ws = workspace();
  toDirection(ws);
  writeDirection(ws, 'demo');
  ws.must('submit', 'demo', 'design-direction');
  passAndConfirm(ws, 'demo', 'design-direction');
  confirmTasks(ws, 'demo');
  ws.must('begin', 'demo', 'wireframes');
  writeTexts(ws, 'demo');
  ws.write('demo/design/wireframes/session.md', '# Not what was chosen\n');
  assert.match(ws.run('submit', 'demo', 'wireframes').out, /design\/wireframes\/index\.html/);
  ws.write('demo/design/wireframes/index.html', WIREFRAME_PAGE);
  ws.must('submit', 'demo', 'wireframes');
  passAndConfirm(ws, 'demo', 'wireframes');
  ws.must('begin', 'demo', 'visual-system');
  writeLook(ws, 'demo', 2);
  ws.write('demo/design/visual/visual.md', '# Visual direction\n');
  // The preview page is the orchestrator's: it writes it from the component definitions.
  ws.must('submit', 'demo', 'visual-system');
  assert.match(fs.readFileSync(path.join(ws.root, LOOK('demo'), 'preview/index.html'), 'utf8'), /data-ds="button"/);
  assert.match(ws.guard('edit', { tool_input: { file_path: path.join(ws.root, LOOK('demo'), 'preview/index.html') } }), /orchestrator's own record/);
});
