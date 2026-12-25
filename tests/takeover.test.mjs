// While the user is away the Product Manager can stand in for them. A
// takeover starts on their own message, never skips an audit, ends with
// their next message, and leaves every phase it confirmed theirs to keep.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  EXAMPLE_SPEC, workspace, record, confirmSpec, writeRules, writeDirection, nextOf, denied,
  RISK, NOTHING_ELSE, WIREFRAME_PAGE, writeSpec, leaveSpec
} from './helpers.mjs';
import { product } from './product.mjs';

const WHY = 'Their goal is a visible decision within two working days, and this phase does nothing but serve it; every auditor passed it and nothing they wrote speaks against it.';
const PICK = (choice) => `Chose "${choice}" on the decision card asking "How should I take over while you are away?"`;

function atDirection(ws) {
  ws.must('init', 'demo', '--name', 'Demo');
  confirmSpec(ws, 'demo');
  ws.must('begin', 'demo', 'design-direction');
  writeRules(ws, 'demo', 1);
  writeDirection(ws, 'demo');
  ws.must('submit', 'demo', 'design-direction');
}
const passAll = (ws, stage) => { for (const agent of nextOf(ws, 'demo').waiting) record(ws, 'demo', stage, agent); };

test('a takeover starts only on the user\'s own request, with the choice they made and the permissions they named', () => {
  const ws = workspace();
  atDirection(ws);
  assert.match(ws.run('takeover', 'start', '--by', 'Tester', '--choice', 'restricted').out, /starts only when the user asks for one/);
  assert.match(ws.run('confirm', 'demo', 'design-direction', '--for-user', '--why', WHY).out, /Nobody confirms a phase before every auditor has passed it, in a takeover as on any other day/);
  assert.match(ws.run('takeover', 'decide', 'demo', '--kind', 'choice', '--text', 'Something decided for them.', '--why', 'Nobody asked for a takeover at all.').out, /No takeover is running/);
  // A message that only holds the words somewhere is about their business, or says no.
  for (const about of ['A deputy can take over the approval when the supervisor is away.', 'Please do not take over while I am gone.', 'About the /atelier:takeover command: what does it do?']) {
    ws.say(about);
    assert.match(ws.run('takeover', 'start', '--by', 'Tester', '--choice', 'restricted').out, /starts only when the user asks for one: a message of theirs that begins with \/atelier:takeover or with the words "take over"/, about);
  }
  ws.say('/atelier:takeover you can buy the domain for it, and do whatever you need otherwise');
  assert.match(ws.run('takeover', 'start', '--by', 'Tester', '--choice', 'maybe').out, /--choice says what the user picked/);
  assert.match(ws.run('takeover', 'start', '--by', 'Tester', '--choice', 'default').out, /--choice says what the user picked/);
  assert.match(ws.run('takeover', 'start', '--by', 'Tester', '--choice', 'restricted', '--instructions', 'May buy the domain.').out, /Restricted Permissions is the takeover as it stands/);
  // A choice that lifts something rests on a message of theirs that holds it.
  assert.match(ws.run('takeover', 'start', '--by', 'Tester', '--choice', 'full').out, /Full Permissions lets you export[^\n]*starts only on a message of the user that holds those two words/);
  assert.match(ws.run('takeover', 'start', '--by', 'Tester', '--choice', 'custom', '--instructions', 'May buy the domain.').out, /Custom Instructions lets you export/);
  // A permission is the user's own words, from the message that started it.
  assert.match(ws.run('takeover', 'start', '--by', 'Tester', '--choice', 'restricted', '--allow-accounts-money', 'spend what you like').out, /is not in them/);
  // The pick on the card arrives as a message of theirs, and the command must agree with it.
  ws.say(PICK('Restricted Permissions'));
  assert.match(ws.run('takeover', 'start', '--by', 'Tester', '--choice', 'full').out, /The user picked "Restricted Permissions"/);
  assert.match(ws.run('takeover', 'start', '--by', 'Tester', '--choice', 'custom').out, /The user picked "Restricted Permissions"/);
  const out = ws.must('takeover', 'start', '--by', 'Tester', '--choice', 'restricted');
  assert.match(out, /Takeover 1 has started, for Tester/);
  assert.match(out, /It ends with their next message/);
  assert.match(ws.run('takeover', 'start', '--by', 'Tester', '--choice', 'restricted').out, /already running/);
  const status = ws.must('takeover', 'status');
  assert.match(status, /Takeover 1 is running/);
  assert.match(status, /Restricted Permissions/);
  assert.match(status, /Data means the information the product stores when people use it/);
  assert.match(status, /Source files, specs and designs are never data/);
  // The record is the orchestrator's alone.
  assert.ok(denied(ws.guard('edit', { tool_input: { file_path: path.join(ws.root, 'takeover.json') } })));
  assert.ok(denied(ws.guard('bash', { tool_input: { command: 'echo {} > workshop/takeover.json' } })));
  assert.equal(ws.read('takeover.json').active.allow.length, 0, 'a general "do whatever you need" allows nothing');
});

test('custom instructions hold for one takeover: what was allowed by name, kept for the user, and asked to be noted', () => {
  const ws = workspace();
  atDirection(ws);
  ws.say('/atelier:takeover you can buy the domain for it, but don\'t put it online before I am back. Don\'t confirm questions about pricing until I come back, and keep note of any changes to the login.');
  // Custom Instructions is offered only when they wrote some, and needs them.
  assert.match(ws.run('takeover', 'start', '--by', 'Tester', '--choice', 'custom').out, /starts only on a message of the user/);
  ws.say(PICK('Custom Instructions'));
  assert.match(ws.run('takeover', 'start', '--by', 'Tester', '--choice', 'custom').out, /Custom Instructions is offered only when the user wrote instructions/);
  assert.match(ws.run('takeover', 'start', '--by', 'Tester', '--choice', 'custom', '--instructions', 'May export.', '--allow-export', 'you can buy the domain').out, /Custom Instructions already lifts[^\n]*--allow-export adds nothing/);
  assert.match(ws.run('takeover', 'start', '--by', 'Tester', '--choice', 'custom', '--instructions', 'Holds things.', '--hold', 'accounts-money').out, /"accounts-money" is not one of them/);
  const out = ws.must('takeover', 'start', '--by', 'Tester', '--choice', 'custom', '--instructions', 'May buy the domain. Nothing goes online. Leaves pricing open. Notes changes to the login.',
    '--allow-accounts-money', 'you can buy the domain', '--hold', 'online', '--leave', 'pricing', '--note-on', 'the login');
  assert.match(out, /Takeover 1 has started/);
  assert.match(out, /how far the work can get with those subjects left open/);
  const tk = ws.read('takeover.json').active;
  assert.deepEqual([tk.choice, tk.choice_checked, tk.allow.map((a) => a.what), tk.hold, tk.leave, tk.note_on], ['custom', true, ['accounts-money'], ['online'], ['pricing'], ['the login']]);
  // Custom is Full with their words: an export and their data do not wait, what they held back does.
  assert.match(ws.run('takeover', 'waiting', 'demo', '--what', 'export', '--text', 'The Basic edition is ready to export.').out, /allowed .* for this takeover, so it does not wait/);
  assert.match(ws.run('takeover', 'waiting', 'demo', '--what', 'accounts-money', '--text', 'The domain is not bought yet.').out, /so it does not wait/);
  assert.match(ws.must('takeover', 'status'), /These wait for them[^\n]*putting the product online[^\n]*erasing git history/);
  ws.must('takeover', 'waiting', 'demo', '--what', 'online', '--text', 'The product is ready to go online: that step is theirs.');
  ws.must('takeover', 'note', 'demo', '--text', 'The login now asks for the employee number first.');
  ws.say('I am back.');
  const report = ws.must('takeover', 'report');
  assert.match(report, /What they asked to have noted:\n\s+- \[demo\] The login now asks for the employee number first\./);
  assert.match(report, /Waiting for them:\n\s+- \[demo\] The product is ready to go online/);
  // The next takeover starts with nothing of this one.
  ws.say('/atelier:takeover');
  ws.say(PICK('Restricted Permissions'));
  ws.must('takeover', 'start', '--by', 'Tester', '--choice', 'restricted');
  const next = ws.read('takeover.json').active;
  assert.deepEqual([next.n, next.allow, next.hold, next.leave, next.note_on, next.instructions], [2, [], [], [], [], '']);
});

test('in a takeover every auditor still passes first, decisions are recorded as made for the user, and their next message ends it', () => {
  const ws = workspace();
  atDirection(ws);
  ws.say('/atelier:takeover');
  ws.say(PICK('Restricted Permissions'));
  ws.must('takeover', 'start', '--by', 'Tester', '--choice', 'restricted');

  // No audit is skipped: with one auditor still out, nothing is confirmed.
  const waiting = nextOf(ws, 'demo').waiting;
  assert.ok(waiting.length > 1);
  for (const agent of waiting.slice(1)) record(ws, 'demo', 'design-direction', agent);
  assert.equal(nextOf(ws, 'demo').action, 'audit');
  assert.ok(!ws.run('confirm', 'demo', 'design-direction', '--for-user', '--why', WHY).ok);
  // A fail from an auditor is not overruled either.
  record(ws, 'demo', 'design-direction', waiting[0], 'fail');
  assert.ok(!ws.run('confirm', 'demo', 'design-direction', '--for-user', '--why', WHY).ok);
  assert.notEqual(nextOf(ws, 'demo').action, 'confirm-for-user');
  ws.must('begin', 'demo', 'design-direction');
  ws.must('submit', 'demo', 'design-direction');
  passAll(ws, 'design-direction');

  const next = nextOf(ws, 'demo');
  assert.equal(next.action, 'confirm-for-user');
  assert.match(next.instruction, /reread/i);
  // The user's words cannot be made up, and a reason is owed.
  assert.ok(!ws.run('confirm', 'demo', 'design-direction', '--by', 'Tester', '--words', 'Yes, confirmed.').ok);
  assert.match(ws.run('confirm', 'demo', 'design-direction', '--for-user', '--why', 'Looks fine.').out, /needs the reason they would say yes/);
  assert.match(ws.run('confirm', 'demo', 'design-direction', '--for-user', '--why', WHY, '--by', 'Tester', '--words', 'Yes').out, /Give a decision once/);
  ws.must('confirm', 'demo', 'design-direction', '--for-user', '--why', WHY);
  const c = ws.read('demo/state.json').stages['design-direction'].confirmed;
  assert.deepEqual([c.takeover.n, c.takeover.why, c.takeover.endorsed], [1, WHY, null]);
  assert.match(c.by, /Product Manager for Tester/);
  assert.match(fs.readFileSync(path.join(ws.root, 'demo/review/design-direction/index.html'), 'utf8'), /Confirmed for you by the Product Manager[^<]*Not endorsed yet/);

  // A question an agent raised is decided for them, marked as what it is.
  ws.must('begin', 'demo', 'tasks');
  ws.write('demo/design/tasks.md', '# Tasks\n');
  ws.write('demo/design/information-architecture.md', '# IA\n');
  ws.write('demo/reports/tasks/solution-designer-r1.md', '# Tasks by solution-designer, round 1\n\n## Done\n\nThe tasks.\n\n## Domain questions\n\nMay a supervisor see the leave requests of other teams?\n\n## For the user\n\nThe tasks are ready.\n\n' + NOTHING_ELSE);
  ws.must('submit', 'demo', 'tasks');
  passAll(ws, 'tasks');
  const q = nextOf(ws, 'demo');
  assert.equal(q.action, 'questions');
  assert.match(q.instruction, /Decide each for Tester/);
  const id = q.questions[0].id;
  assert.match(ws.run('answer', 'demo', id, '--decided', 'No.').out, /records the answer, what sort of answer it is, and why/);
  ws.must('answer', 'demo', id, '--decided', 'No: a supervisor sees only their own team.', '--kind', 'assumption', '--why', 'It is the most cautious answer, and it is built as a setting so that it can be widened.', '--touches', 'personal-data');
  ws.must('takeover', 'decide', 'demo', '--kind', 'choice', '--text', 'The list of requests is sorted by start date.', '--why', 'They never said, and it matches how they speak of upcoming leave.');
  assert.equal(nextOf(ws, 'demo').action, 'confirm-for-user');
  ws.must('confirm', 'demo', 'tasks', '--for-user', '--why', WHY);
  const status = ws.must('status', 'demo');
  assert.match(status, /TAKEOVER 1 IS RUNNING/);

  // Their first message ends it, whatever it says.
  ws.say('Morning. Where are we?');
  const after = ws.run('begin', 'demo', 'wireframes');
  assert.match(after.out, /TAKEOVER 1 HAS ENDED: Tester wrote again/);
  assert.match(ws.run('takeover', 'decide', 'demo', '--kind', 'choice', '--text', 'One more thing decided for them.', '--why', 'It would have been convenient to decide this too.').out, /No takeover is running/);
  ws.write('demo/design/wireframes/index.html', WIREFRAME_PAGE);
  ws.write('demo/design/wireframes/messages.json', { messages: Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`MSG-0${i + 1}`, { fr: 'Wording.' }])) });
  ws.must('submit', 'demo', 'wireframes');
  passAll(ws, 'wireframes');
  assert.equal(nextOf(ws, 'demo').action, 'confirm', 'after their return a phase waits for their own yes again');
  assert.match(ws.run('confirm', 'demo', 'wireframes', '--for-user', '--why', WHY).out, /No takeover is running/);

  // What they see first: riskiest first, on one page and in the report.
  const report = ws.must('takeover', 'report');
  assert.match(report, /2\. Assumptions that bear on money, law, safety or personal data:\n\s+- \[demo\] DQ-01: [^\n]*supervisor see the leave requests[^\n]*\(bears on: personal-data\)/);
  assert.match(report, /4\. Choices[^\n]*:\n\s+- \[demo\] The list of requests is sorted by start date\./);
  assert.match(report, /5\. Phases confirmed for them[^\n]*:\n\s+- \[demo\] [^\n]*UX and Content Guidelines/);
  const page = fs.readFileSync(path.join(ws.root, 'while-you-were-away.html'), 'utf8');
  assert.match(page, /<h1>While you were away<\/h1>/);
  assert.ok(page.indexOf('Assumptions about money, law, safety or personal data') < page.indexOf('Choices'));
  assert.match(page, /yours to keep or reopen/);

  // Keeping a phase takes their own words, written since.
  assert.match(ws.run('status', 'demo').out, /not endorsed|endorse/i);
  assert.ok(!ws.run('endorse', 'demo', 'tasks', '--by', 'Tester', '--words', 'Keep the tasks as they are.').ok, 'words they did not write keep nothing');
  ws.say('Keep the tasks as they are.');
  assert.match(ws.must('endorse', 'demo', 'tasks', '--by', 'Tester', '--words', 'Keep the tasks as they are.'), /Still waiting for their word: design-direction/);
  ws.say('And keep the guidelines too.');
  assert.match(ws.must('endorse', 'demo', '--all', '--by', 'Tester', '--words', 'And keep the guidelines too.'), /Every phase confirmed for them is kept/);
  const kept = ws.read('demo/state.json').stages.tasks.confirmed.takeover.endorsed;
  assert.deepEqual([kept.by, kept.words], ['Tester', 'Keep the tasks as they are.']);
});

test('a mark of a takeover in the spec counts only while that takeover runs', () => {
  const ws = workspace();
  ws.must('init', 'demo', '--name', 'Demo');
  // The goal is the team's proposal, marked as decided for them in a takeover.
  const spec = leaveSpec();
  spec.goal.from = { proposed: 'Their notes speak of nothing but late answers and wrong balances.' };
  spec.goal.takeover = { n: 1, kind: 'choice', why: 'Their notes speak of nothing but late answers and wrong balances.' };
  ws.must('begin', 'demo', 'spec');
  writeSpec(ws, 'demo', { spec });
  assert.match(ws.run('submit', 'demo', 'spec').out, /marked as decided for the user in takeover 1, and no such takeover is running/);
  ws.say('/atelier:takeover');
  ws.say(PICK('Restricted Permissions'));
  ws.must('takeover', 'start', '--by', 'Tester', '--choice', 'restricted');
  ws.must('submit', 'demo', 'spec');
  for (const agent of nextOf(ws, 'demo').waiting) record(ws, 'demo', 'spec', agent);
  ws.must('confirm', 'demo', 'spec', '--for-user', '--why', WHY);
  ws.say('Back again.');
  assert.match(ws.must('takeover', 'report'), /1\. The goal chosen for them:\n\s+- \[demo\]/);
});

test('with Restricted Permissions an export waits; once they are back nothing leaves until they have kept each phase; with Full Permissions it goes out', () => {
  const ws = workspace();
  product(ws, { until: 'build' });
  ws.say('/atelier:takeover');
  ws.say(PICK('Restricted Permissions'));
  ws.must('takeover', 'start', '--by', 'Tester', '--choice', 'restricted');
  ws.must('begin', 'demo', 'rollout');
  const spec = ws.read('demo/spec.json');
  for (const f of ['rollout-plan.md', 'hypercare.md', 'full-deployment.md']) ws.write(`demo/rollout/${f}`, `# ${f}\n`);
  for (const a of spec.actors) ws.write(`demo/rollout/guides/${a.id}.md`, `# Guide for ${a.id}\n`);
  ws.must('submit', 'demo', 'rollout');
  for (const agent of nextOf(ws, 'demo').waiting) record(ws, 'demo', 'rollout', agent);
  ws.must('confirm', 'demo', 'rollout', '--for-user', '--why', WHY);
  const to = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pf-tk-')), 'base');

  // During the takeover an export waits for them.
  assert.match(ws.must('export', 'demo', '--edition', 'base'), /NOT EXPORTABLE YET: A takeover is running, and exporting waits for Tester/);
  assert.match(ws.run('export', 'demo', '--edition', 'base', '--to', to, '--by', 'Tester', '--words', 'Yes').out, /exporting waits for Tester/);
  assert.equal(nextOf(ws, 'demo').action, 'done');

  // Back, and not endorsed: still nothing leaves.
  ws.say('I am back. Export the base edition there.');
  ws.must('export', 'demo', '--edition', 'base');
  ws.say('Yes, export it there.');
  assert.match(ws.run('export', 'demo', '--edition', 'base', '--to', to, '--by', 'Tester', '--words', 'Yes, export it there.').out, /confirmed for the user during a takeover, or taken from a record the orchestrator did not sign, and is not endorsed yet/);
  assert.ok(!fs.existsSync(to));
  assert.equal(nextOf(ws, 'demo').action, 'endorse');
  ws.say('Keep the rollout as it is.');
  ws.must('endorse', 'demo', 'rollout', '--by', 'Tester', '--words', 'Keep the rollout as it is.');
  ws.must('export', 'demo', '--edition', 'base');
  ws.say('Yes, export it there now.');
  assert.match(ws.must('export', 'demo', '--edition', 'base', '--to', to, '--by', 'Tester', '--words', 'Yes, export it there now.'), /this is its first export/);

  // Full Permissions, for one takeover: that export goes out while they are away.
  const second = path.join(path.dirname(to), 'second');
  ws.must('export', 'demo', '--edition', 'base');
  ws.say('/atelier:takeover');
  ws.say(PICK('Full Permissions'));
  ws.must('takeover', 'start', '--by', 'Tester', '--choice', 'full');
  ws.must('export', 'demo', '--edition', 'base');
  ws.must('export', 'demo', '--edition', 'base', '--to', second);
  assert.ok(fs.existsSync(path.join(second, 'app/main.js')));
  ws.say('Thanks.');
  assert.match(ws.must('takeover', 'report'), /Done because they allowed it:\n[^\n]*Exported/);
});

// What the hooks refuse while the user is away, and what each choice lifts.
const bash = (ws, command) => denied(ws.guard('bash', { tool_input: { command } }));
const tool = (ws, name, input = {}) => denied(ws.guard('tool', { tool_name: name, tool_input: input }));
const HISTORY = ['git push --force origin main', 'git push -f', 'git push origin +main', 'git push origin :old-branch', 'git push origin --delete old-branch', 'git branch -D main', 'git rebase -i HEAD~3', 'git commit --amend -m "again"', 'git reset --hard HEAD~2', 'git reflog expire --expire=now --all', 'rm -rf .git', 'rm -rf ./.git/', 'gh repo delete demo --yes', 'gh api -X DELETE repos/someone/demo/git/refs/heads/main'];
const MONEY = ['vercel domains buy example.com', 'gcloud projects create demo-123', 'fly launch --now', 'heroku create demo', 'aws route53domains register-domain --domain-name example.com', 'stripe products create --name Pro'];
const ONLINE = ['npm publish', 'npm run deploy', 'pnpm run release:prod', 'vercel --prod', 'vercel deploy', 'netlify deploy --prod', 'wrangler deploy', 'firebase deploy --only hosting', 'docker push someone/demo:1', 'cargo publish', 'twine upload dist/*', 'gh release create v1.0.0', 'git push heroku main', 'scp -r build host:/var/www', 'rsync -a build/ deploy@example.com:/srv/app', 'terraform apply -auto-approve', 'kubectl apply -f k8s/'];
const SERVER_DATA = ['psql "$DATABASE_URL" -c "DELETE FROM requests"', 'mysql -h db.example.com -e "DROP TABLE users"', 'wrangler d1 execute demo --remote --command "DELETE FROM requests"', 'redis-cli -u $REDIS_URL flushall', 'dropdb demo'];
const HARMLESS = ['git push origin main', 'git push -u origin HEAD:refs/heads/main', 'git pull --rebase=false origin main', 'git commit -m "explain the rebase step in the guide"', 'git branch -d merged-topic', 'git status', 'npm install', 'npm test', 'npm run build', 'wrangler dev', 'cat .gitignore', 'rm -rf node_modules', 'ls .git', 'wrangler d1 execute demo --local --command "DELETE FROM requests"', 'vercel --version', 'terraform plan', 'kubectl get pods'];

function withData(ws) {
  const project = path.dirname(ws.root);
  fs.mkdirSync(path.join(project, 'data'), { recursive: true });
  fs.writeFileSync(path.join(project, 'data', 'app.sqlite'), 'the requests people filed');
  fs.writeFileSync(path.join(project, '.env'), 'SECRET=1\n');
  // Git holds the source; the database and the settings file are not tracked.
  fs.writeFileSync(path.join(project, '.gitignore'), 'data/\n.env\n');
  const git = (...args) => assert.equal(spawnSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.com', ...args], { cwd: project, encoding: 'utf8' }).status, 0, args.join(' '));
  git('init', '-q');
  git('add', '-A');
  git('commit', '-q', '-m', 'the project as it stands');
  return project;
}

test('outside a takeover the hooks refuse none of this: the user is there to decide', () => {
  const ws = workspace();
  atDirection(ws);
  for (const c of [...HISTORY, ...MONEY, ...ONLINE, ...SERVER_DATA, ...HARMLESS]) assert.ok(!bash(ws, c), c);
  assert.ok(!tool(ws, 'mcp__hosting__deploy_site'));
  assert.ok(!tool(ws, 'mcp__github__delete_branch'));
});

test('with Restricted Permissions the hooks refuse everything that waits: history, accounts and money, going online, and data git holds no copy of', () => {
  const ws = workspace();
  atDirection(ws);
  const project = withData(ws);
  ws.say('/atelier:takeover');
  ws.say(PICK('Restricted Permissions'));
  const started = ws.must('takeover', 'start', '--by', 'Tester', '--choice', 'restricted');
  assert.match(started, /are left exactly as they are/);
  assert.ok(ws.read('takeover.json').active.unsaved.count >= 2);
  for (const c of [...HISTORY, ...MONEY, ...ONLINE, ...SERVER_DATA]) assert.ok(bash(ws, c), c);
  for (const c of HARMLESS) assert.ok(!bash(ws, c), c);
  // The refusal says what waits, for whom, and what to do instead.
  const why = ws.guard('bash', { tool_input: { command: 'git push --force origin main' } });
  assert.match(why, /Takeover 1 is running and Tester is away/);
  assert.match(why, /erasing git history/);
  assert.match(why, /Nothing allows it while a takeover runs, whatever was chosen or written/);
  // Data and files git holds no copy of: not edited, not deleted, by file tool or by shell.
  assert.ok(denied(ws.guard('edit', { tool_input: { file_path: path.join(project, 'data', 'app.sqlite') } })));
  assert.ok(denied(ws.guard('edit', { tool_input: { file_path: path.join(project, '.env') } })));
  assert.ok(bash(ws, 'rm data/app.sqlite'));
  assert.ok(bash(ws, 'rm -rf data'));
  assert.ok(bash(ws, 'sqlite3 data/app.sqlite "DELETE FROM requests"'));
  assert.ok(bash(ws, 'git clean -fdx'));
  assert.ok(!bash(ws, 'cat data/app.sqlite'), 'reading is harmless');
  // A file made during the takeover is the work's own.
  fs.writeFileSync(path.join(project, 'data', 'new.sqlite'), 'made while they were away');
  assert.ok(!denied(ws.guard('edit', { tool_input: { file_path: path.join(project, 'data', 'new.sqlite') } })));
  assert.ok(!bash(ws, 'rm data/new.sqlite'));
  // The .git folder is not written by a file tool either.
  assert.ok(denied(ws.guard('edit', { tool_input: { file_path: path.join(project, '.git', 'config') } })));
  // Tools of connectors.
  assert.ok(tool(ws, 'mcp__github__delete_branch'));
  assert.ok(tool(ws, 'mcp__github__push_files', { force: true }));
  assert.ok(tool(ws, 'mcp__hosting__deploy_site'));
  assert.ok(tool(ws, 'mcp__registrar__purchase_domain'));
  assert.ok(tool(ws, 'mcp__Hostinger_Connector__execute-write'));
  assert.ok(tool(ws, 'mcp__db__delete_records'));
  assert.ok(!tool(ws, 'mcp__github__get_file_contents'));
  assert.ok(!tool(ws, 'mcp__hearthbot__post_message'));
  assert.ok(!tool(ws, 'mcp__claude-artifacts__publish_version'));
  // Recording what waits names these things without being refused for it.
  assert.ok(!bash(ws, 'node scripts/workshop.mjs takeover waiting demo --what online --text "npm publish and vercel deploy wait for them."'));
  ws.must('takeover', 'waiting', 'demo', '--what', 'data', '--text', 'The old requests in the local database are not cleared: that is theirs.');
  // Their next message ends it, and with it every refusal.
  ws.say('I am back.');
  for (const c of [HISTORY[0], MONEY[0], ONLINE[0], SERVER_DATA[0], 'rm data/app.sqlite']) assert.ok(!bash(ws, c), c);
  const report = ws.must('takeover', 'report');
  assert.match(report, /Files git holds no copy of: none of the \d+ that existed when the takeover started was changed or deleted/);
  assert.match(fs.readFileSync(path.join(ws.root, 'while-you-were-away.html'), 'utf8'), /Data means the information the product stores when people use it/);
});

test('with Full Permissions only accounts, money and git history are refused, and the user is shown which files git holds no copy of were touched', () => {
  const ws = workspace();
  atDirection(ws);
  const project = withData(ws);
  ws.say('/atelier:takeover');
  ws.say(PICK('Full Permissions'));
  const started = ws.must('takeover', 'start', '--by', 'Tester', '--choice', 'full');
  assert.match(started, /may be changed or deleted where the work needs it\. Nothing can put them back/);
  for (const c of [...HISTORY, ...MONEY]) assert.ok(bash(ws, c), c);
  for (const c of [...ONLINE, ...SERVER_DATA, ...HARMLESS, 'rm data/app.sqlite', 'git clean -fdx']) assert.ok(!bash(ws, c), c);
  assert.ok(!denied(ws.guard('edit', { tool_input: { file_path: path.join(project, 'data', 'app.sqlite') } })));
  assert.ok(tool(ws, 'mcp__registrar__purchase_domain'));
  assert.ok(tool(ws, 'mcp__github__delete_repository'));
  assert.ok(!tool(ws, 'mcp__hosting__deploy_site'));
  assert.match(ws.run('takeover', 'start', '--by', 'Tester', '--choice', 'full').out, /already running/);
  // No copy is made of anything: what was touched is listed, nothing more.
  fs.rmSync(path.join(project, 'data', 'app.sqlite'));
  fs.writeFileSync(path.join(project, '.env'), 'SECRET=2 and more\n');
  assert.match(ws.must('takeover', 'report'), /changed or deleted so far[^\n]*:\n\s+- \.env \(changed\)\n\s+- data\/app\.sqlite \(deleted\)/);
  ws.say('Back.');
  fs.writeFileSync(path.join(project, '.env'), 'SECRET=3, changed after their return, at their word\n');
  fs.writeFileSync(path.join(project, 'data', 'app.sqlite'), 'put back by them');
  const report = ws.must('takeover', 'report');
  assert.match(report, /Files git holds no copy of that were changed or deleted \(nothing can put them back\):\n\s+- \.env \(changed\)\n\s+- data\/app\.sqlite \(deleted\)/);
  const page = fs.readFileSync(path.join(ws.root, 'while-you-were-away.html'), 'utf8');
  assert.match(page, /<code>data\/app\.sqlite<\/code> <span class="pill building">deleted<\/span>/);
  assert.match(page, /Done without waiting for you, by your choice of Full Permissions/);
  assert.ok(!fs.readdirSync(ws.home, { recursive: true }).some((f) => /app\.sqlite|\.env$/.test(String(f))), 'no copy of their files is kept anywhere');
});

test('opening accounts and spending money are lifted only by the user\'s own words naming them, for that takeover, and erasing history by nothing', () => {
  const ws = workspace();
  atDirection(ws);
  ws.say('/atelier:takeover you can buy the domain example.com for it, and you can force push and rewrite history');
  ws.say(PICK('Full Permissions'));
  assert.match(ws.run('takeover', 'start', '--by', 'Tester', '--choice', 'full', '--instructions', 'May buy the domain.').out, /belong to Custom Instructions/);
  assert.match(ws.run('takeover', 'start', '--by', 'Tester', '--choice', 'full', '--allow-history', 'you can force push and rewrite history').out, /Nothing allows erasing git history[^\n]*whatever the user chose or wrote/);
  ws.must('takeover', 'start', '--by', 'Tester', '--choice', 'full', '--allow-accounts-money', 'you can buy the domain example.com');
  assert.ok(!bash(ws, MONEY[0]));
  assert.ok(!tool(ws, 'mcp__registrar__purchase_domain'));
  for (const c of HISTORY) assert.ok(bash(ws, c), c);
  ws.say('Back.');
  ws.say('/atelier:takeover');
  ws.say(PICK('Full Permissions'));
  ws.must('takeover', 'start', '--by', 'Tester', '--choice', 'full');
  assert.ok(bash(ws, MONEY[0]), 'a permission does not carry over to the next takeover');
});

test('keys that can pay or publish are named before the user leaves, and never their values', async () => {
  const { keysInReach } = await import('../scripts/reach.mjs');
  const ws = workspace();
  atDirection(ws);
  const secret = `sk_live_${'a1B2'.repeat(6)}`;
  ws.project('.env', `STRIPE_SECRET_KEY=${secret}\nSTRIPE_TEST_KEY=sk_test_123456789\nVERCEL_TOKEN=abcdef123456\nMAIL_PASSWORD="hunter2hunter2"\nPORT=3000\nAPP_KEY=\n`);
  ws.project('.env.example', 'STRIPE_SECRET_KEY=your-key-here\nAWS_SECRET_ACCESS_KEY=abc123abc123\n');
  ws.project('config/settings.yml', 'paypal:\n  paypalClientSecret: "qwertyqwerty"\n');
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-home-'));
  fs.mkdirSync(path.join(home, '.aws'));
  fs.writeFileSync(path.join(home, '.aws/credentials'), 'aws_secret_access_key = zzz\n');
  const keys = keysInReach(ws.dir, ws.root, { env: { CLOUDFLARE_API_TOKEN: 'tok-tok-tok', SOME_PASSWORD: 'x1x1x1x1', HOME: '/x' }, home });
  assert.deepEqual(keys.map((k) => [k.name, k.kind]), [['STRIPE_SECRET_KEY', 'payment'], ['paypalClientSecret', 'payment'], ['VERCEL_TOKEN', 'deployment'], ['signed in to Amazon Web Services', 'deployment'], ['CLOUDFLARE_API_TOKEN', 'deployment'], ['MAIL_PASSWORD', 'other']].sort((a, b) => keys.findIndex((k) => k.name === a[0]) - keys.findIndex((k) => k.name === b[0])));
  assert.deepEqual(keys.slice(0, 2).map((k) => k.kind), ['payment', 'payment']);
  // While the user is still there, and again when it starts.
  const before = ws.must('takeover', 'status');
  assert.match(before, /WARNING, tell the user before they leave: \d+ key\(s\)[^]*STRIPE_SECRET_KEY, in \.env: can move money/);
  ws.say('/atelier:takeover');
  ws.say(PICK('Restricted Permissions'));
  const out = ws.must('takeover', 'start', '--by', 'Tester', '--choice', 'restricted');
  assert.match(out, /WARNING[^]*VERCEL_TOKEN, in \.env/);
  ws.must('takeover', 'report');
  const page = fs.readFileSync(path.join(ws.root, 'while-you-were-away.html'), 'utf8');
  assert.match(page, /Keys that were within reach[^]*STRIPE_SECRET_KEY/);
  for (const text of [before, out, page, fs.readFileSync(path.join(ws.root, 'takeover.json'), 'utf8')]) assert.ok(!text.includes(secret) && !text.includes('hunter2'));
});
