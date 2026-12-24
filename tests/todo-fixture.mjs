// The to-do list of the examples as a product of its own: what its makers
// answer for a program typed into a terminal, and what they write for its
// guidebook (the task steps, the places, and the routes for a terminal and
// for a page). The spec and the walks are the examples themselves.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PLUGIN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REF = path.join(PLUGIN, 'skills', 'process-spec', 'reference');
export const todoSpec = () => JSON.parse(fs.readFileSync(path.join(REF, 'example-todo.json'), 'utf8'));
export const todoWalks = () => JSON.parse(fs.readFileSync(path.join(REF, 'example-todo-walks.json'), 'utf8'));
export const leaveSpec = () => JSON.parse(fs.readFileSync(path.join(REF, 'example-spec.json'), 'utf8'));
export const leaveWalks = () => JSON.parse(fs.readFileSync(path.join(REF, 'example-walks.json'), 'utf8'));
export const leaveTasks = () => JSON.parse(fs.readFileSync(path.join(REF, 'example-tasks.json'), 'utf8'));

// ---------- what the to-do list answers, as a program in a terminal ----------
export const INTERFACE = {
  interface: 'One person uses it in a terminal on their own computer: they type a command with its arguments and read the lines it prints back.',
  read_as: 'terminal',
  answers: {
    wireframes: { form: 'an annotated transcript of every command, what is typed and what comes back, in every state', why: 'What this person meets is text in a terminal, so the text itself is what they can judge.', open: 'design/wireframes/session.md' },
    'visual-system': { form: 'the rules for the printed text: order, alignment, the marks that set a late task apart', why: 'It presents itself through how its lines are laid out and marked, not through colours on a page.', open: 'design/visual/output.md' },
    prototype: { applies: false, why: 'Nothing is exchanged before the first command runs, so there is nothing to try that the transcript of phase 4 does not already show in full.' },
  },
};

export const RELEASE = {
  what: 'One program the person installs on their own computer and runs from a terminal.',
  answers: {
    reaches_users: 'They copy the folder and run the install command from the release guide; nothing is hosted.',
    first_use: 'Nothing: the first command makes the file that holds the tasks.',
    data_safety: 'The tasks are one file in their home folder, written whole on every change, with the last version kept beside it.',
    update_and_rollback: 'A new release replaces the program and reads the same file; the release before stays in a folder beside it.',
    when_it_fails: 'The command prints what went wrong and what to do, and ends with a code a script can read.',
  },
};

export const RISKS = [
  { id: 'RK-01', harm: 'The file of tasks (E-01) is cut off halfway when the computer loses power during a write, and A-01 loses every task.', prevented_by: 'build/store.js writes a new file and renames it over the old one, so one of the two is always whole.' },
  { id: 'RK-02', harm: 'A task text that A-01 pastes holds a line break, and the next read takes it for two tasks.', prevented_by: 'build/store.js refuses a text with a line break before it is written.' },
];

export const list = (phase, needs, extra = {}) => ({ phase, needs: needs.map(([answers, file, need]) => ({ answers, in: [].concat(file), need })), ...extra });


// The user's own words, as the notes quote them: one quotation for each item marked as theirs.
export function quotesOf(spec) {
  const words = new Set();
  const visit = (v) => { if (Array.isArray(v)) v.forEach(visit); else if (v && typeof v === 'object') { if (v.from && v.from.note && v.from.words) words.add(v.from.words); Object.values(v).forEach(visit); } };
  visit(spec);
  return [...words];
}
export const notesOf = (spec) => `# What the user said\n\n${quotesOf(spec).map((w) => `> ${w}\n`).join('\n')}\n`;

const task = (id, name, priority, steps, paths = []) => ({ id, name, actor: 'A-01', goal: `${name}, in a few seconds.`, starts: 'She thinks of it between two other things.', done: 'The list shows it as she left it.', often: 'Several times a day.', costs: 'A task that is lost is a thing she forgets to do.', priority, steps, ...(paths.length ? { paths } : {}) });
export const TODO_TASKS = { tasks: [
  task('TK-01', 'Note a task', 1, [{ id: 'TK-01.1', does: 'Types the task, with a day if it has one, and saves it.', covers: ['S-01'], needs: 'Nothing but the task itself.' }], [
    { when: 'R-01', at: 'TK-01.1', steps: [{ id: 'TK-01.A1', does: 'Reads that a task needs a text, and types one.' }] },
    { when: 'EX-02', at: 'TK-01.1', steps: [{ id: 'TK-01.B1', does: 'Loads the copy of the list she last took out.' }] },
  ]),
  task('TK-02', 'Tick a task off', 2, [{ id: 'TK-02.1', does: 'Finds the task and ticks it off.', covers: ['S-02'] }], [
    { when: 'EX-01', at: 'TK-02.1', steps: [{ id: 'TK-02.A1', does: 'Finds it among the closed tasks and reopens it.' }] },
  ]),
  task('TK-03', 'Drop a task', 3, [{ id: 'TK-03.1', does: 'Finds the task and drops it.', covers: ['S-03'] }]),
  task('TK-04', 'Reopen a task', 4, [{ id: 'TK-04.1', does: 'Finds the closed task and opens it again.', covers: ['S-05'] }]),
] };

// The messages of the to-do list: one for its refusing rule, one for each exception.
export const TODO_COVERS = ['R-01', 'EX-01', 'EX-02'];
export const TODO_WORDING = { 'MSG-01': 'A task needs a text.', 'MSG-02': 'Reopened: {task}', 'MSG-03': 'Your list is back, as it was in your last copy.' };
export const todoCatalog = () => ({ languages: ['en'], messages: TODO_COVERS.map((id, i) => ({ id: `MSG-0${i + 1}`, covers: [id], says: 'What happened and what to do.' })) });
export const todoWording = () => ({ messages: Object.fromEntries(Object.entries(TODO_WORDING).map(([id, en]) => [id, { en }])) });

// One place, the list, in four states. `meanings` are those of the design direction.
export function todoMarks(meanings) {
  const action = meanings.filter((m) => m.kind === 'action');
  const feedback = meanings.find((m) => m.kind === 'feedback');
  const state = meanings.find((m) => m.kind === 'state');
  const marks = [
    { id: 'MK-01', meaning: action[0].id, weight: 'main' },
    ...action.slice(1).map((m, i) => ({ id: `MK-0${i + 2}`, meaning: m.id, weight: 'support' })),
    { id: 'MK-05', meaning: state.id },
    { id: 'MK-06', meaning: feedback.id, in: ['refused'], message: 'MSG-01' },
    { id: 'MK-07', meaning: feedback.id, in: ['reopened'], message: 'MSG-02' },
    { id: 'MK-08', meaning: feedback.id, in: ['restored'], message: 'MSG-03' },
  ];
  return { places: [{ id: 'PL-01', name: 'The list', pattern: 'ask-and-answer', states: ['default', 'refused', 'reopened', 'restored'], marks }] };
}
const at = (state = 'default') => ({ place: 'PL-01', state });
export const TODO_PLACES = { steps: [
  { task_step: 'TK-01.1', at: at(), uses: ['MK-01'], then: at() },
  { task_step: 'TK-01.A1', at: at('refused'), only_reads: 'Why the task was not noted.', then: { ...at('refused'), message: 'MSG-01' } },
  { task_step: 'TK-01.B1', at: at(), uses: ['MK-01'], then: { ...at('restored'), message: 'MSG-03' } },
  { task_step: 'TK-02.1', at: at(), uses: ['MK-01'], then: at() },
  { task_step: 'TK-02.A1', at: at(), uses: ['MK-01'], then: { ...at('reopened'), message: 'MSG-02' } },
  { task_step: 'TK-03.1', at: at(), uses: ['MK-01'], then: at() },
  { task_step: 'TK-04.1', at: at(), uses: ['MK-01'], then: { ...at('reopened'), message: 'MSG-02' } },
] };

// ---------- the to-do list as a program in a terminal ----------
// It prints which place and state it is in, and each message in a marked span.
export const TODO_CLI = `// A to-do list in a terminal, as small as it can be.
const fs = require('fs');
const FILE = process.env.TODO_FILE || 'todo.json';
const [cmd, ...rest] = process.argv.slice(2);
const load = () => { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { return []; } };
const save = (list) => fs.writeFileSync(FILE, JSON.stringify(list));
const line = require('./ui/line.js');
const at = require('./ui/place.js');
const place = (state) => process.stdout.write(at('PL-01', state));
const MARK = { 'MSG-01': 'MK-06', 'MSG-02': 'MK-07', 'MSG-03': 'MK-08' };
const say = (id, text) => process.stdout.write(line({ variant: 'refused', mark: MARK[id], message: id, text }) + '\\n');
const show = (list) => { for (const t of list) console.log((t.state === 'open' ? '[ ] ' : t.state === 'done' ? '[x] ' : '[-] ') + t.text); };
const list = load();
const text = rest.join(' ').trim();
const find = () => list.find((t) => t.text === text);
if (cmd === 'reset') { save([]); place('default'); }
else if (cmd === 'add' && !text) { place('refused'); say('MSG-01', __REFUSAL__); }
else if (cmd === 'add') { list.push({ text, state: 'open' }); save(list); place('default'); show(list); }
else if (cmd === 'done' || cmd === 'drop') { find().state = cmd === 'done' ? 'done' : 'dropped'; save(list); place('default'); show(list); }
else if (cmd === 'reopen') { find().state = 'open'; save(list); place(__AFTER_REOPEN__); if (process.env.TODO_TELL !== '0') say('MSG-02', 'Reopened: ' + text); show(list); }
else if (cmd === 'restore') { save([{ text: 'Call the dentist', state: 'open' }]); place('restored'); say('MSG-03', 'Your list is back, as it was in your last copy.'); }
else { place('default'); show(list); }
`;
// The one component it prints through, and the marker that says which place it is.
const HUES = ['14;116;144', '185;28;28', '161;98;7', '21;128;61', '126;34;206', '190;24;93'];
export function todoUi(meanings = [{ id: 'act', kind: 'action' }, { id: 'refused', kind: 'feedback' }, { id: 'state', kind: 'state' }]) {
  const place = todoMarks(meanings).places[0];
  const sample = (id) => TODO_WORDING[id].replace('{task}', 'Pay the rent');
  const lines = place.marks.map((mk) => ({ mark: mk.id, variant: mk.meaning, in: mk.in || place.states, ...(mk.message ? { message: mk.message, text: sample(mk.message) } : { text: `A line for ${mk.meaning}` }) }));
  return {
    'build/ui/line.js': `// The component "line" of the design system, built once.\nconst HUE = ${JSON.stringify(Object.fromEntries(meanings.map((m, i) => [m.id, HUES[i % HUES.length]])))};\nconst BOLD = ${JSON.stringify([meanings[0].id])};\nmodule.exports = (o) => '\\u001b]5113;ds=line;variant=' + o.variant + (o.mark ? ';mark=' + o.mark : '') + (o.message ? ';message=' + o.message : '') + '\\u0007' + '\\u001b[38;2;' + HUE[o.variant] + (BOLD.includes(o.variant) ? ';1' : '') + 'm' + o.text + '\\u001b[0m' + '\\u001b]5113;end\\u0007';\n`,
    'build/ui/place.js': `// Says which place is printed, and in which state.\nmodule.exports = (id, state) => '\\u001b]5113;place=' + id + ';state=' + state + '\\u0007';\n`,
    'build/show.js': `// Prints the place PL-01 in one of its states, through the components of the design system. ${place.marks.map((m) => m.id).join(' ')}\nconst line = require('./ui/line.js');\nconst place = require('./ui/place.js');\nconst state = process.argv[2] || 'default';\nprocess.stdout.write(place('PL-01', state));\nfor (const o of ${JSON.stringify(lines)}) if (o.in.includes(state)) process.stdout.write(line(o) + '\\n');\n`,
    'checks/spec-tests/openers.json': JSON.stringify({ openers: place.states.map((state) => ({ place: 'PL-01', state, run: `node build/show.js ${state}` })) }, null, 2),
  };
}
export const todoCli = ({ refusal = 'A task needs a text.', plainReopen = false } = {}) => TODO_CLI.replace('__REFUSAL__', JSON.stringify(refusal)).replace('__AFTER_REOPEN__', plainReopen ? "'default'" : "process.env.TODO_TELL === '0' ? 'default' : 'reopened'");
const run = (command, extra = {}) => ({ run: command, ...extra });
// `app` is how the program is called from where the walks are followed.
export const todoTerminalRoute = (app = 'node build/todo.js') => ({ prepare: `${app} reset`, walks: [
  { walk: 'WK-01', steps: [{ task_step: 'TK-01.1', do: [run(`${app} reset`), run(`${app} add Call the dentist`, { expect: 'Call the dentist' })] }, { task_step: 'TK-02.1', do: [run(`${app} done Call the dentist`, { expect: '[x] Call the dentist' })] }] },
  { walk: 'WK-02', steps: [{ task_step: 'TK-01.1', do: [run(`${app} reset`), run(`${app} add Return the library book`)] }, { task_step: 'TK-03.1', do: [run(`${app} drop Return the library book`)] }] },
  { walk: 'WK-03', steps: [{ task_step: 'TK-01.1', do: [run(`${app} reset`)] }, { task_step: 'TK-01.A1', do: [run(`${app} add`)] }] },
  { walk: 'WK-04', steps: [{ task_step: 'TK-01.1', do: [run(`${app} reset`), run(`${app} add Buy milk`), run(`${app} add Pay the rent`)] }, { task_step: 'TK-02.1', do: [run(`${app} done Pay the rent`)] }, { task_step: 'TK-02.A1', do: [run(`${app} reopen Pay the rent`)] }] },
  { walk: 'WK-05', steps: [{ task_step: 'TK-01.1', do: [run(`${app} reset`)] }, { task_step: 'TK-01.B1', do: [run(`${app} restore`)] }] },
  { walk: 'WK-07', steps: [{ task_step: 'TK-04.1', do: [run(`${app} reset`), run(`${app} add Water the plants`), run(`${app} done Water the plants`), run(`${app} reopen Water the plants`, { expect: '[ ] Water the plants' })] }] },
] });

// ---------- the same list as one page ----------
export const todoPage = ({ refusal = 'A task needs a text.', nameless = false, phoneMenu = false } = {}) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>To-do</title>
<style>body{font:16px/1.4 sans-serif;margin:24px} [hidden]{display:none} li{margin:6px 0} button{margin-left:6px}${phoneMenu ? ' @media (max-width:600px){#closed-part{display:none} #closed-part.open{display:block}} @media (min-width:601px){#more{display:none}}' : ''}</style></head>
<body>
<main data-place="PL-01" data-state="default" id="list">
  <h1>My tasks</h1>
  <form id="new"><label for="text">New task</label> <input id="text" name="text"> <button id="save" type="submit">${nameless ? '' : 'Save'}</button></form>
  <p data-message="MSG-01" id="refused" hidden>${refusal}</p>
  <p data-message="MSG-02" id="reopened" hidden></p>
  <p data-message="MSG-03" id="restored" hidden>Your list is back, as it was in your last copy.</p>
  <ul id="open"></ul>
  ${phoneMenu ? '<button id="more" type="button">Closed tasks</button>' : ''}
  <section id="closed-part"><h2>Closed</h2><ul id="closed"></ul></section>
  <button id="restore" type="button">Load my last copy</button>
</main>
<script>
const main = document.getElementById('list');
const tasks = [];
const slug = (t) => t.toLowerCase().replace(/[^a-z]+/g, '-');
const state = (s, id) => { main.setAttribute('data-state', s); for (const m of document.querySelectorAll('[data-message]')) m.hidden = m.id !== id; };
function draw() {
  for (const [ul, open] of [[document.getElementById('open'), true], [document.getElementById('closed'), false]]) {
    ul.textContent = '';
    for (const t of tasks.filter((x) => (x.state === 'open') === open)) {
      const li = document.createElement('li');
      li.append(t.text + (t.state === 'dropped' ? ' (dropped)' : ''));
      const add = (verb, label, to) => { const b = document.createElement('button'); b.type = 'button'; b.id = verb + '-' + slug(t.text); b.textContent = label; b.onclick = () => { t.state = to; draw(); if (verb === 'reopen') { document.getElementById('reopened').textContent = 'Reopened: ' + t.text; state('reopened', 'reopened'); } else state('default'); }; li.append(b); };
      if (open) { add('done', 'Tick off ' + t.text, 'done'); add('drop', 'Drop ' + t.text, 'dropped'); } else add('reopen', 'Reopen ' + t.text, 'open');
      ul.append(li);
    }
  }
}
document.getElementById('new').onsubmit = (e) => { e.preventDefault(); const v = document.getElementById('text').value.trim(); if (!v) { state('refused', 'refused'); return; } tasks.push({ text: v, state: 'open' }); document.getElementById('text').value = ''; state('default'); draw(); };
document.getElementById('restore').onclick = () => { tasks.length = 0; tasks.push({ text: 'Call the dentist', state: 'open' }); draw(); state('restored', 'restored'); };
${phoneMenu ? "document.getElementById('more').onclick = () => document.getElementById('closed-part').classList.add('open');" : ''}
</script></body></html>
`;
const add = (textValue) => [{ fill: '#text', value: textValue }, { click: '#save' }];
const slug = (t) => t.toLowerCase().replace(/[^a-z]+/g, '-');
export const todoPageRoute = ({ phoneMenu = false } = {}) => ({ start: 'design/prototype/index.html', walks: [
  { walk: 'WK-01', steps: [{ task_step: 'TK-01.1', do: add('Call the dentist') }, { task_step: 'TK-02.1', do: [{ click: `#done-${slug('Call the dentist')}` }] }] },
  { walk: 'WK-02', steps: [{ task_step: 'TK-01.1', do: add('Return the library book') }, { task_step: 'TK-03.1', do: [{ click: `#drop-${slug('Return the library book')}` }] }] },
  { walk: 'WK-03', steps: [{ task_step: 'TK-01.1', only_reads: 'The empty field.' }, { task_step: 'TK-01.A1', do: [{ click: '#save' }] }] },
  { walk: 'WK-04', steps: [{ task_step: 'TK-01.1', do: [...add('Buy milk'), ...add('Pay the rent')] }, { task_step: 'TK-02.1', do: [{ click: `#done-${slug('Pay the rent')}` }] }, { task_step: 'TK-02.A1', do: [{ click: `#reopen-${slug('Pay the rent')}` }], ...(phoneMenu ? { on: { phone: [{ click: '#more' }, { click: `#reopen-${slug('Pay the rent')}` }] } } : {}) }] },
  { walk: 'WK-05', steps: [{ task_step: 'TK-01.1', only_reads: 'The empty list.' }, { task_step: 'TK-01.B1', do: [{ click: '#restore' }] }] },
  { walk: 'WK-07', open: [...add('Water the plants'), { click: `#done-${slug('Water the plants')}` }], steps: [{ task_step: 'TK-04.1', do: [{ click: `#reopen-${slug('Water the plants')}` }], ...(phoneMenu ? { on: { phone: [{ click: '#more' }, { click: `#reopen-${slug('Water the plants')}` }] } } : {}) }] },
] });
