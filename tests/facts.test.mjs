// Facts that exist in code are written once, in code. A document that shows
// one of them holds it word for word, so that no text can describe an older
// version of the workshop than the one that runs.
// Run from the plugin root: node --test tests/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { PLUGIN, WORKSHOP, workspace, writeSpec, passAudits } from './helpers.mjs';
import { spawnSync } from 'node:child_process';
import { PLAN_TEMPLATE, LIST_TEMPLATE, ALWAYS_REAUDIT, REAUDIT_LINE, FACT_TOPICS, SITUATIONS } from '../scripts/facts.mjs';
import { STAGES, roleTitle } from '../scripts/lib.mjs';

const text = (rel) => fs.readFileSync(path.join(PLUGIN, rel), 'utf8');
const docs = () => [
  ...fs.readdirSync(path.join(PLUGIN, 'agents')).map((f) => `agents/${f}`),
  ...fs.readdirSync(path.join(PLUGIN, 'skills')).flatMap((d) => [`skills/${d}/SKILL.md`, ...(fs.existsSync(path.join(PLUGIN, 'skills', d, 'reference')) ? fs.readdirSync(path.join(PLUGIN, 'skills', d, 'reference')).filter((f) => f.endsWith('.md')).map((f) => `skills/${d}/reference/${f}`) : [])]),
  'README.md',
].filter((rel) => fs.existsSync(path.join(PLUGIN, rel)));
const facts = (...args) => spawnSync(process.execPath, [WORKSHOP, 'facts', ...args], { encoding: 'utf8' });

test('the build plan and the list of a phase stand in the instructions as the code has them', () => {
  assert.ok(text('skills/workshop-rules/reference/stages.md').includes(`\`\`\`json\n${PLAN_TEMPLATE}\n\`\`\``), 'stages.md shows the build plan as scripts/facts.mjs has it');
  assert.ok(text('skills/workshop-rules/SKILL.md').includes(`\`\`\`json\n${LIST_TEMPLATE}\n\`\`\``), 'the workshop rules show the list of a phase as scripts/facts.mjs has it');
  // No other document keeps a build plan or a list of its own.
  for (const rel of docs()) {
    const t = text(rel);
    if (rel !== 'skills/workshop-rules/reference/stages.md') assert.ok(!/"code_paths"[^`]*"slices"[^`]*"not_in_code"/.test(t), `${rel} keeps a build plan of its own`);
    if (rel !== 'skills/workshop-rules/SKILL.md') assert.ok(!/"needs": \[\s*\n?\s*\{ "need"/.test(t) || rel === 'skills/workshop-rules/SKILL.md', `${rel} keeps a list of a phase of its own`);
  }
  // Every key a template names is one its text explains or its placeholder says enough about; both parse as JSON.
  for (const template of [PLAN_TEMPLATE, LIST_TEMPLATE]) assert.doesNotThrow(() => JSON.parse(template));
  for (const key of ['test_report', 'interface', 'outside_services', 'guidebook', 'risks', 'release', 'slices']) assert.ok(key in JSON.parse(PLAN_TEMPLATE), key);
  assert.ok('places' in JSON.parse(PLAN_TEMPLATE).slices[0] && 'stores_no_data' in JSON.parse(PLAN_TEMPLATE).extensions[0]);
  assert.ok('gaps' in JSON.parse(LIST_TEMPLATE));
});

test('the orchestrator prints its facts, and what the texts say about who audits agrees with them', () => {
  const all = facts();
  assert.equal(all.status, 0);
  for (const topic of Object.keys(FACT_TOPICS)) { assert.match(all.stdout, new RegExp(`^  ${topic}: `, 'm')); assert.equal(facts(topic).status, 0, topic); }
  assert.match(facts('nonsense').stdout + facts('nonsense').stderr, /REFUSED: "nonsense" is no topic of facts/);
  assert.ok(facts('plan').stdout.includes(PLAN_TEMPLATE));
  assert.ok(facts('list').stdout.includes(LIST_TEMPLATE));
  const audits = facts('audits').stdout;
  for (const stage of STAGES) for (const a of stage.auditors) assert.ok(audits.split('\n').find((l) => l.includes(`(stage "${stage.id}")`)).includes(roleTitle(a)), `${stage.id}: ${a}`);
  assert.ok(audits.includes(REAUDIT_LINE));
  // A sentence that says who audits every round names all of them.
  const titles = ALWAYS_REAUDIT.map((id) => roleTitle(id));
  for (const rel of docs()) for (const line of text(rel).split('\n')) {
    if (!/\baudits? every round\b/.test(line) || /^- You audit every round/.test(line) || /`next` names them/.test(line)) continue;
    for (const t of titles) assert.ok(line.includes(t), `${rel} says who audits every round and leaves out the ${t}: ${line.slice(0, 160)}`);
  }
  // Each of them is told so in its own instructions.
  for (const id of ALWAYS_REAUDIT) assert.match(text(`agents/${id}.md`), /You audit every round/, id);
  // A new workspace is not needed to read a fact.
  assert.ok(workspace);
});

test('the task message of every agent is written by the orchestrator', () => {
  const ws = workspace();
  ws.say('Build a leave tracker for my team.');
  ws.must('init', 'leave', '--name', 'Leave');
  const next = () => JSON.parse(ws.must('next', 'leave', '--json'));
  let n = next();
  if (n.action === 'begin') { ws.run('begin', 'leave', 'spec'); n = next(); }
  assert.equal(n.action, 'work');
  assert.equal(n.tasks.length, 1);
  const [task] = n.tasks;
  assert.equal(task.agent, 'spec-writer');
  assert.equal(task.file, 'reports/spec/task-spec-writer-r1.md');
  const file = path.join(ws.root, 'leave', task.file);
  const text = fs.readFileSync(file, 'utf8');
  for (const must of ['- Product: leave', 'stage "spec"', '- Round: 1', '- Plugin root: ', `- Workspace: ${path.join(ws.root, 'leave')}`, '- Your part: work']) assert.ok(text.includes(must), must);
  assert.ok(task.message.includes(file) && n.instruction.includes(task.message), 'the one line to hand over names the file');
  // Nobody but the orchestrator writes it.
  assert.match(ws.guard('edit', { tool_input: { file_path: file } }), /deny/);
  assert.match(ws.guard('bash', { tool_input: { command: `echo x > ${task.file}` } }), /deny/);
});

test('what the user is told at a confirmation is written by the orchestrator', () => {
  const ws = workspace();
  ws.must('init', 'leave', '--name', 'Leave');
  ws.must('begin', 'leave', 'spec');
  writeSpec(ws, 'leave');
  ws.must('submit', 'leave', 'spec');
  passAudits(ws, 'leave', 'spec');
  const n = JSON.parse(ws.must('next', 'leave', '--json'));
  assert.equal(n.action, 'confirm');
  for (const must of [
    /^Leave: Phase 1 of 9, .* is ready for you to confirm\./,
    /Checked in round 1 by: .*Lead Business Analyst.*Each passed it with no blocking and no major finding\./,
    /Open this page to look at it, try it and comment on it: workshop\/leave\/review\/spec\/index\.html/,
    /What to check: the first tab of that page is the guidebook, with \d+ walk\(s\)/,
    /How it was checked: on paper\./,
    /After your yes: Phase 2 of 9, .* begins\./,
    /Reply with a clear yes to confirm it, or say what you want changed\.$/,
  ]) assert.match(n.message, must);
  assert.ok(n.instruction.includes(n.message) && /Post the message below to the user as it is/.test(n.instruction));
  assert.ok(!n.tasks, 'nobody is dispatched at a confirmation');
});

test('a task names the parts of the instructions that are for another situation', () => {
  // Every rule still names a heading that an agent has: a renamed heading
  // would otherwise be handed out in every situation again, silently.
  const headings = fs.readdirSync(path.join(PLUGIN, 'agents')).flatMap((f) => text(`agents/${f}`).split('\n').filter((l) => /^## /.test(l)).map((l) => l.replace(/^## /, '').replace(/\s*\[(complete|starting points)\]\s*$/, '').trim()));
  for (const rule of SITUATIONS) assert.ok(headings.some((h) => rule.heading.test(h)), `no agent has a section ${rule.heading}`);
  const ws = workspace();
  ws.must('init', 'leave', '--name', 'Leave');
  ws.must('begin', 'leave', 'spec');
  const n = JSON.parse(ws.must('next', 'leave', '--json'));
  const task = fs.readFileSync(path.join(ws.root, 'leave', n.tasks[0].file), 'utf8');
  assert.match(task, /Read the section for stage "spec" in skills\/workshop-rules\/reference\/stages\.md, not the sections of other stages\. skills\/workshop-rules\/reference\/import\.md is not for you now\./);
  assert.match(task, /- "When the product is being imported" \(no product is being imported\)/);
  assert.match(task, /- "Changes to a spec the user confirmed" \(this phase was not confirmed before\)/);
  assert.ok(!/- "Your work"/.test(task) && !/- "Limits"/.test(task), 'what always applies is not skipped');
  // The auditors of phase 1: the Domain Expert reads what is commonly known about the field, and no sprint.
  writeSpec(ws, 'leave');
  ws.must('submit', 'leave', 'spec');
  const audit = JSON.parse(ws.must('next', 'leave', '--json'));
  assert.equal(audit.action, 'audit');
  const guardian = fs.readFileSync(path.join(ws.root, 'leave', audit.tasks.find((t) => t.agent === 'domain-guardian').file), 'utf8');
  assert.ok(!/- "In phase 1: what is commonly known about the field"/.test(guardian));
  assert.match(guardian, /- "A question the Product Manager wants to close" \(no question is put to you\)/);
  assert.match(guardian, /- Save your report as: reports\/spec\/domain-guardian-r1\.md/);
  assert.match(guardian, /- The orchestrator's brief: reports\/spec\/brief-r1\.md/);
});

test('what an agent run used is read from its own transcript', async () => {
  const { usageOf, sumCosts } = await import('../scripts/costs.mjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atelier-usage-'));
  const transcript = path.join(dir, 'session.jsonl');
  fs.mkdirSync(path.join(dir, 'session', 'subagents'), { recursive: true });
  const line = (id, at, usage) => JSON.stringify({ type: 'assistant', timestamp: at, message: { id, usage } });
  fs.writeFileSync(path.join(dir, 'session', 'subagents', 'agent-a1.jsonl'), [
    JSON.stringify({ type: 'user', timestamp: '2026-01-01T10:00:00.000Z', message: { role: 'user', content: 'go' } }),
    line('m1', '2026-01-01T10:00:30.000Z', { input_tokens: 10, output_tokens: 100, cache_read_input_tokens: 0, cache_creation_input_tokens: 5000 }),
    // The same answer is written more than once while it streams: it counts once.
    line('m1', '2026-01-01T10:00:31.000Z', { input_tokens: 10, output_tokens: 100, cache_read_input_tokens: 0, cache_creation_input_tokens: 5000 }),
    line('m2', '2026-01-01T10:03:00.000Z', { input_tokens: 5, output_tokens: 300, cache_read_input_tokens: 5000, cache_creation_input_tokens: 200 }),
    'not json',
  ].join('\n'));
  const used = usageOf({ transcript, agent_id: 'a1' });
  assert.deepEqual(used, { tokens: { input: 15, output: 400, cache_read: 5000, cache_write: 5200 }, minutes: 3 });
  assert.deepEqual(usageOf({ transcript, agent_id: 'gone' }), {}, 'a run whose transcript is not here is counted without them');
  assert.deepEqual(usageOf(null), {});
  const sum = sumCosts({ lines: [{ at: 'x', phase: 'spec', agent: 'spec-writer', as: 'maker', ...used }, { at: 'y', phase: 'spec', agent: 'spec-auditor', as: 'checker', major: 1 }], unread: 0 });
  assert.equal(sum.agent_runs, 2);
  assert.equal(sum.measured_runs, 1);
  assert.deepEqual(sum.tokens, used.tokens);
  assert.equal(sum.minutes, 3);
});

test('the languages of the catalog are the ones the spec names, under whatever name the user gave them', async () => {
  const { languageProblems } = await import('../scripts/orchestrator/rerun.mjs');
  assert.deepEqual(languageProblems('everything has to be in French', ['fr']), []);
  assert.deepEqual(languageProblems('Français et arabe', ['fr', 'ar']), []);
  assert.deepEqual(languageProblems('Deutsch', ['de-CH']), []);
  assert.match(languageProblems('French', ['en'])[0], /written for "en" \(English\), and the interface language of the spec, “French”, does not name it/);
  assert.equal(languageProblems('French and Arabic', ['fr', 'ar', 'en']).length, 1);
  // A spec that names none is asked about elsewhere.
  assert.deepEqual(languageProblems('', ['en']), []);
});
