// Every list and every table in the instructions of the plugin says what it
// is: [complete] (all there is: it protects the user, or a script reads it)
// or [starting points] (where the answer most often starts, under a question
// that binds). An agent treats an unmarked list as complete, which limits
// every product to the examples somebody happened to write down. So an
// unmarked list fails here, and so does a list of starting points with no
// question before it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PLUGIN } from './helpers.mjs';

const MARKS = ['[complete]', '[starting points]'];
const markIn = (text) => MARKS.find((m) => String(text).includes(m)) || null;
const isItem = (line) => /^\s*(?:[-*]|\d+\.)\s+\S/.test(line);
const isRow = (line) => /^\s*\|/.test(line);

function markdownFiles() {
  const out = [];
  const walk = (dir) => {
    for (const name of fs.readdirSync(dir).sort()) {
      const p = path.join(dir, name);
      if (fs.statSync(p).isDirectory()) walk(p);
      else if (name.endsWith('.md')) out.push(p);
    }
  };
  walk(path.join(PLUGIN, 'agents'));
  walk(path.join(PLUGIN, 'skills'));
  return out;
}

// The lists and tables of one file: [{ line, kind, mark, question }].
function blocksOf(text) {
  const lines = text.split(/\r?\n/);
  const blocks = [];
  let fence = false;
  let front = lines[0] === '---';
  let heading = { text: '', line: 0 };
  let open = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (front) { if (i > 0 && line === '---') front = false; continue; }
    // A fence indented under an item belongs to that item's list.
    if (/^\s*(```|~~~)/.test(line)) { fence = !fence; if (!/^\s+/.test(line)) open = false; continue; }
    if (fence) continue;
    if (/^#{1,6}\s/.test(line)) { heading = { text: line, line: i }; open = false; continue; }
    const starts = isItem(line) || isRow(line);
    if (open) {
      // A list goes on through its own items, their indented lines, and a
      // blank line that an item or an indented line follows.
      if (starts || /^\s+\S/.test(line)) continue;
      if (!line.trim()) { const next = lines.slice(i + 1).find((l) => l.trim()); if (next !== undefined && (isItem(next) || /^\s+\S/.test(next))) continue; }
      open = false;
    }
    if (!starts) continue;
    open = true;
    // The sentence that introduces it: the paragraph right above.
    let j = i - 1;
    while (j >= 0 && !lines[j].trim()) j -= 1;
    const lead = [];
    while (j > heading.line && lines[j].trim() && !/^\s*(```|~~~)/.test(lines[j])) { lead.unshift(lines[j]); j -= 1; }
    const leadText = lead.join('\n');
    const between = lines.slice(heading.line, i).join('\n');
    const mark = markIn(leadText) || markIn(heading.text);
    blocks.push({ line: i + 1, kind: isRow(line) ? 'table' : 'list', mark, question: markIn(leadText) ? leadText.includes('?') : between.includes('?'), first: line.trim().slice(0, 70) });
  }
  return blocks;
}

test('every list and table in the instructions is marked complete or starting points, and starting points follow a question', () => {
  const unmarked = [];
  const unasked = [];
  let seen = 0;
  for (const file of markdownFiles()) {
    const rel = path.relative(PLUGIN, file);
    for (const b of blocksOf(fs.readFileSync(file, 'utf8'))) {
      seen += 1;
      if (!b.mark) unmarked.push(`${rel}:${b.line} ${b.kind}: ${b.first}`);
      else if (b.mark === '[starting points]' && !b.question) unasked.push(`${rel}:${b.line} ${b.kind}: ${b.first}`);
    }
  }
  assert.ok(seen > 100, 'the instructions were read');
  assert.deepEqual(unmarked, [], 'a list or table without a mark, in its heading or in the sentence that introduces it');
  assert.deepEqual(unasked, [], 'starting points with no question before them');
});

test('the check itself tells a marked list from an unmarked one', () => {
  const marks = (text) => blocksOf(text).map((b) => [b.mark, b.question]);
  assert.deepEqual(marks('# T\n\nSome text:\n\n- one\n- two\n'), [[null, false]]);
  assert.deepEqual(marks('# T\n\nDo all of these [complete]:\n\n- one\n- two\n'), [['[complete]', false]]);
  assert.deepEqual(marks('## Checks [complete]\n\nText.\n\n1. one\n2. two\n\nMore.\n\n| a | b |\n| --- | --- |\n| 1 | 2 |\n'), [['[complete]', false], ['[complete]', false]]);
  assert.deepEqual(marks('# T\n\nWhere it often starts [starting points]:\n\n- one\n'), [['[starting points]', false]], 'no question, so it is still a bare list');
  assert.deepEqual(marks('# T\n\nWhat does this product need here? Where the answer often starts [starting points]:\n\n- one\n\n  more of one\n\n- two\n'), [['[starting points]', true]]);
  assert.deepEqual(marks('# T\n\n```\n- not a list\n```\n'), []);
  // A mark does not reach from one section into the next.
  assert.deepEqual(marks('## A [complete]\n\n- one\n\n## B\n\n- two\n'), [['[complete]', false], [null, false]]);
});

test('the marks, the narrow questions, the list of a phase and the last section of a report are explained to every agent', () => {
  const rules = fs.readFileSync(path.join(PLUGIN, 'skills/workshop-rules/SKILL.md'), 'utf8');
  for (const heading of ['## How to read a list', '## A question narrow enough to check', '## The list of a phase', '## What else this product needs']) assert.ok(rules.includes(heading), heading);
  // Every agent ends its report with the section, and is told where it is explained.
  for (const name of fs.readdirSync(path.join(PLUGIN, 'agents'))) {
    const text = fs.readFileSync(path.join(PLUGIN, 'agents', name), 'utf8');
    assert.match(text, /What else this product needs/, `${name} is told of the last section of its report`);
    assert.match(text, /\[starting points\]|\[complete\]/, `${name} marks its lists`);
  }
});
