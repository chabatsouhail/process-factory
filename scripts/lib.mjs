// Shared helpers for the atelier scripts. No dependencies beyond Node itself.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import { compareDesign, READ_AS } from './design.mjs';

// The folder of a workspace and the marker file in it. A workspace made before
// version 0.14 has the names of that time and keeps them, with all it holds.
export const ROOT_DIRNAME = 'workshop';
export const ROOT_MARKER = '.workshop-root';
export const ROOT_NAMES = [{ dir: ROOT_DIRNAME, marker: ROOT_MARKER }];
// The rules a product is made under. The number is written into its signed
// record when it is created, and no other is carried on: a product of another
// version of Atelier is imported like any other code.
export const RULES = 5;
// What the first versions called the workspace. Nothing in it is read.
export const OLDER_ROOTS = [{ dir: 'factory', marker: '.factory-root' }];
// A solution folder of another version, set aside by an import.
export const SET_ASIDE = '.older-atelier';
export const markerOf = (rootDir) => ROOT_NAMES.map((n) => n.marker).find((m) => exists(path.join(rootDir, m))) || null;
export const isWorkspace = (rootDir) => ROOT_NAMES.some((n) => n.dir === path.basename(rootDir) && exists(path.join(rootDir, n.marker)));
export const TURN_FILE = '.turn';
// What the user wrote, message by message, kept by the prompt hook. A
// confirmation must quote one of these.
export const MESSAGES_FILE = '.messages.json';
export const MESSAGES_KEPT = 500;
// A message is kept whole up to this length, so that a note that quotes it can be checked against it.
export const MESSAGE_MAX_CHARS = 40000;
// One orchestrator command at a time changes a workspace.
export const LOCK_FILE = '.lock';
// What the user confirmed, kept per stage: a list of its files with their
// digests and a copy of them, so a change can be named and put back.
export const LOCKS_DIRNAME = 'locks';
// The review page of every phase, written by the orchestrator from the files
// the user is about to confirm.
export const REVIEW_DIRNAME = 'review';
// Everything the user writes, word for word, kept by the prompt hook the
// moment it arrives and saved to git with it. For people to read: what counts
// as the user's for a confirmation is the signed record (MESSAGES_FILE).
export const WORDS_DIRNAME = 'user-words';
export const WORDS_MAX_CHARS = 40000;
// What a workspace is told once and keeps: the branch every session saves to.
export const WORKSPACE_FILE = 'workspace.json';
// The shared design system lives beside profile.md and serves every solution.
export const DESIGN_SYSTEM_DIRNAME = 'design-system';
export const DIRECTION_STAGE = 'design-direction';
export const VISUAL_STAGE = 'visual-system';
export const VERSIONS_DIRNAME = 'versions';
export const SYSTEM_INDEX = 'index.json';
// The design system has two parts, each owned by one stage. The rules
// (principles, interaction patterns, content guide, the name, the tone, the
// languages) are set in the design direction, before any screen is drawn. The
// look (logo, colours, typefaces, foundations, tokens in three groups,
// components and the rules that choose between them) is made in the visual
// design system stage, after the wireframes, when it is known which
// components the screens use. A published version holds both parts, in
// versions/v<N>/rules and versions/v<N>/look. Each solution carries its own
// copy of each part, changes it there as a draft, and the orchestrator
// publishes a changed part as a new, immutable version when the user confirms
// the stage that owns it.
export const SYSTEM_PARTS = {
  rules: {
    stage: DIRECTION_STAGE,
    dir: 'design/direction/system',
    lock: 'design/direction/system-lock.json',
    manifest: 'system.json',
    files: ['system.json', 'principles.md', 'patterns.json', 'content-guide.md'],
    brand: ['name', 'tone'],
    holds: 'rules (principles, interaction patterns, content guide, name, tone, languages)',
  },
  look: {
    stage: VISUAL_STAGE,
    dir: 'design/visual/system',
    lock: 'design/visual/system-lock.json',
    manifest: 'look.json',
    // The components, the choosing rules and the preview page come with the
    // marks of the wireframes: a product whose earlier phases were confirmed
    // before marks existed has none of the three.
    files: ['look.json', 'foundations.json', 'tokens.json'],
    // What makes a product recognisable is the product's own answer: its look
    // names its own brand facts. These three are where the answer most often
    // starts, and the names the empty template carries. They are not a limit.
    brand: ['logo', 'colours', 'typefaces'],
    ownBrand: true,
    holds: 'look (what makes the product recognisable, foundations, tokens, components, choosing rules)',
  },
};
export const PART_NAMES = Object.keys(SYSTEM_PARTS);
export const partOfStage = (stageId) => PART_NAMES.find((p) => SYSTEM_PARTS[p].stage === stageId) || null;
// The brand facts of one part, as that part's own manifest holds them. The
// rules always carry a name and a tone. The look carries whatever makes this
// product recognisable: every fact its manifest names that is not the rules'.
export function brandKeys(part, manifest) {
  const P = SYSTEM_PARTS[part];
  if (!P.ownBrand) return P.brand;
  const brand = manifest && manifest.brand && typeof manifest.brand === 'object' && !Array.isArray(manifest.brand) ? manifest.brand : {};
  return Object.keys(brand).filter((k) => !SYSTEM_PARTS.rules.brand.includes(k));
}
// The message wording of a solution, written at the wireframes stage.
export const MESSAGE_TEXTS = 'design/wireframes/messages.json';
export const PROTOTYPE_TOKENS = 'design/prototype/tokens.css';

// The pipeline. Order is fixed and enforced. The ids are the vocabulary of the
// commands and of the files; `title` is the name people read. `steps` maps
// each phase to the numbered steps of the Process Approach Model.
export const STAGES = [
  {
    id: 'spec',
    title: 'Discovery and Requirements',
    steps: '1 Process research, 2 User research',
    maker: 'spec-writer',
    auditors: ['spec-auditor', 'domain-guardian'],
    artifacts: ['spec.json', 'walks.json'],
    required: ['spec.json'],
  },
  {
    id: 'design-direction',
    title: 'UX and Content Guidelines',
    steps: 'the interaction and content rules for steps 3 to 8',
    maker: 'design-lead',
    auditors: ['design-auditor', 'usability-auditor', 'domain-guardian'],
    artifacts: ['design/direction'],
    required: ['design/direction/messages.json', 'design/direction/system/system.json'],
    questions: [
      { id: 'conduct', question: 'Which situations does a person meet more than once in this product, and what does the product do in each, the same way every time?' },
      { id: 'words', question: 'What does the product call each thing in the spec, in which languages, and in what voice?' },
      { id: 'messages', fixed: true, question: 'What must a person be told when a rule refuses them or an exception happens?' },
      { id: 'form', fixed: true, question: 'Who or what exchanges with the product, and which form does the answer of phases 4, 5 and 6 take?' },
    ],
  },
  {
    id: 'tasks',
    title: 'Task Analysis and Information Architecture',
    steps: '3 Task analysis, 4 Information architecture',
    maker: 'solution-designer',
    auditors: ['design-auditor', 'usability-auditor', 'domain-guardian'],
    artifacts: ['design/tasks.md', 'design/tasks.json', 'design/information-architecture.md', 'design/tasks'],
    required: ['design/tasks.md'],
    questions: [
      { id: 'tasks', fixed: true, question: 'What does each actor come to the product to get done, step by step, and what happens in each task when a step fails?' },
      { id: 'places', question: 'Where does each task start, and how does a person get from one task to the next?' },
    ],
  },
  {
    id: 'wireframes',
    title: 'Wireframing',
    steps: '5 Wireframes: what the user meets at each step, what they can do there, how the product responds',
    maker: 'solution-designer',
    auditors: ['design-auditor', 'usability-auditor', 'domain-guardian'],
    artifacts: ['design/wireframes'],
    // What it must hold follows the form the Head of Design chose for this
    // product (requiredFiles). These are the files of a product drawn as screens.
    required: ['design/wireframes/index.html', 'design/wireframes/messages.json'],
    questions: [
      { id: 'meets', fixed: true, question: 'What does the user meet at each step, what can they do there, and how does the product respond?' },
      { id: 'wording', fixed: true, question: 'What exactly does each message say, in each language?' },
      { id: 'states', question: 'Which states can each thing a person meets be in, and what do they meet in each?' },
    ],
  },
  {
    id: 'visual-system',
    title: 'Visual Design',
    steps: 'how the product presents itself, clearly and consistently, for steps 6 to 8',
    maker: 'design-lead',
    auditors: ['design-auditor', 'usability-auditor', 'domain-guardian'],
    artifacts: ['design/visual'],
    required: ['design/visual/system/look.json'],
    questions: [
      { id: 'presents', fixed: true, question: 'How does the product present itself, so that it is clear and consistent?' },
      { id: 'recognisable', question: 'What makes this product recognisable as this user\'s, and where does each of those things show?' },
      { id: 'used', question: 'Which styled things does the interface use, and where is each one used?' },
    ],
  },
  {
    id: 'prototype',
    title: 'UI Design and Prototyping',
    steps: '6 User interface, 7 Prototype, 8 Usability test: something a person can try before it is built',
    maker: 'ui-designer',
    auditors: ['design-auditor', 'usability-auditor', 'domain-guardian'],
    artifacts: ['design/prototype', 'design/usability-test.md'],
    required: ['design/prototype/index.html', 'design/prototype/tokens.css'],
    questions: [
      { id: 'try', fixed: true, question: 'Can someone try it before it is built?' },
      { id: 'trial', question: 'How will it be tried with the people who will use it, and which result counts as a pass?' },
    ],
  },
  {
    id: 'architecture',
    title: 'Solution Architecture',
    steps: '9 Technical architecture',
    maker: 'architect',
    auditors: ['architecture-auditor', 'domain-guardian'],
    artifacts: ['architecture'],
    required: ['architecture/build-plan.json'],
    questions: [
      { id: 'plan', fixed: true, question: 'In which slices is it built, what does each slice cover, and what is deliberately not in code?' },
      { id: 'risks', fixed: true, question: 'What could harm the user or their data in this product, and where is each risk prevented?' },
      { id: 'enforced', question: 'What is the product made of, and where is each rule, transition and exception enforced?' },
      { id: 'kept', question: 'What does the product keep, in what shape, and what happens to it over time?' },
    ],
  },
  {
    id: 'build',
    title: 'Development and Testing',
    steps: '10 Building',
    maker: 'builder',
    // The whole product, once, after the last sprint.
    auditors: ['tester', 'code-reviewer', 'usability-auditor', 'design-auditor', 'domain-guardian'],
    // Its list is the build plan the user confirmed in phase 7: the folders
    // of the code and the tests, the slices, and what is not in code and why.
    artifacts: [], // taken from architecture/build-plan.json (code_paths, test_paths)
    required: [],
  },
  {
    id: 'rollout',
    title: 'Rollout and Adoption',
    steps: '11 First limited release, 12 Close watch, 13 Release to everyone',
    maker: 'rollout-planner',
    auditors: ['release-auditor', 'design-auditor', 'domain-guardian'],
    artifacts: ['rollout'],
    required: [],
    questions: [
      { id: 'first', question: 'Who gets it first, and what must be true before they do?' },
      { id: 'watch', question: 'What is watched in the first period of use, by whom, and what triggers a correction?' },
      { id: 'everyone', question: 'What must be true before everyone gets it, and who decides?' },
      { id: 'help', question: 'What does each person who uses it need in front of them to do their tasks without asking anyone?' },
    ],
  },
];
// A phase that has questions keeps its list (see "the list of a phase"
// below) with its files, so that it is locked and audited with them.
for (const s of STAGES) if (s.questions) s.artifacts = [...s.artifacts, `lists/${s.id}.json`];

// Development and Testing runs in sprints, one per slice of the build plan.
// These two check every sprint; all the auditors of the phase check the whole
// product once, after the last one.
export const SPRINT_CHECKERS = ['tester', 'code-reviewer'];

// The team. Nobody manages anybody: the orchestrator keeps the order, and
// every role answers to the Product Owner through the Product Manager, which
// is the lead conversation itself. During a takeover the Product Manager also
// stands in for the Product Owner (see "takeover" below).
export const ROLES = {
  'spec-writer': 'Business Analyst',
  'design-lead': 'Head of Design',
  'solution-designer': 'UX Designer',
  'ui-designer': 'UI Designer',
  architect: 'Solution Architect',
  builder: 'Software Engineer',
  'rollout-planner': 'Launch Manager',
  'domain-guardian': 'Domain Expert',
  'spec-auditor': 'Lead Business Analyst',
  'design-auditor': 'Design QA Analyst',
  'usability-auditor': 'UX Researcher',
  'architecture-auditor': 'Principal Architect',
  'code-reviewer': 'Senior Software Engineer',
  tester: 'QA Engineer',
  'release-auditor': 'Release Manager',
};
// ---------- who wrote a report ----------
// A report counts when the agent it names wrote it, in a run of its own.
// Claude Code tells every hook which agent makes a call (agent_type, from
// version 2.1.358 on); the main conversation has none. The guard refuses any
// other writer, and after each write it keeps a receipt beside the keys,
// outside the project: who wrote, on which model and effort, and the
// fingerprint of the file as written. The orchestrator takes a report only
// with the receipt that fits it.
export const AGENT_IDS = Object.keys(ROLES);
export const MIN_CLAUDE_CODE = '2.1.358';
const AGENT_REPORT = new RegExp(`^reports/(?:[^/]+/)*(${AGENT_IDS.join('|')})-(?:r\\d+|draft)\\.md$`);
// The agent whose report this file of a solution is ("reports/..."), or null.
export function reportAuthor(rel) {
  const m = AGENT_REPORT.exec(rel);
  if (m) return m[1];
  if (/^reports\/[^/]+\/steps\/step-\d+-r\d+\.md$/.test(rel)) return 'design-auditor';
  if (/^reports\/questions\/[^/]+\.md$/.test(rel)) return 'domain-guardian';
  return null;
}
export const writerOf = (input) => String((input && input.agent_type) || '').replace(/^[^:]*:/, '');
const receiptFile = (file) => path.join(keyDir(), 'reports', `${sha256(path.resolve(file)).slice(0, 32)}.json`);
export function keepReceipt(file, input) {
  try {
    fs.mkdirSync(path.dirname(receiptFile(file)), { recursive: true, mode: 0o700 });
    fs.writeFileSync(receiptFile(file), JSON.stringify({ agent: writerOf(input), sha: sha256(fs.readFileSync(file)), at: new Date().toISOString(), model: typeof input.model === 'string' ? input.model : null, effort: (input.effort && input.effort.level) || null, session: input.session_id || null, agent_id: input.agent_id || null, transcript: typeof input.transcript_path === 'string' ? input.transcript_path : null }));
  } catch { /* no receipt: the orchestrator asks for the report again */ }
}
export function readReceipt(file) {
  try { const r = JSON.parse(fs.readFileSync(receiptFile(file), 'utf8')); return r && typeof r === 'object' ? r : null; } catch { return null; }
}

export const USER_ROLE = 'Product Owner';
export const LEAD_ROLE = 'Product Manager';
export const roleTitle = (id) => ROLES[id] || id;
// A role as the Product Manager needs it: the name people read, and the agent to dispatch.
export const who = (id) => (ROLES[id] ? `${ROLES[id]} (agent "${id}")` : `"${id}"`);
export const whoAll = (ids) => ids.map(who).join(', ');

// Importing a product that was not built here. Five steps record it "as
// found": what it is, how it works, how it looks, how it is built and how it
// is run today. Nothing of the product is changed. When the last step is
// confirmed, the nine phases above stand confirmed as found, and the product
// goes on like one the workshop built.
export const IMPORT_STEPS = [
  {
    id: 'survey',
    title: 'Survey',
    steps: 'what the product is, what it is made of, whether it starts and its tests run',
    maker: 'architect',
    auditors: [], // the orchestrator checks it itself: it runs the product's own tests
    artifacts: ['import/survey.json', 'import/survey.md'],
    required: ['import/survey.json', 'import/survey.md'],
  },
  {
    id: 'process-found',
    title: 'Process as found',
    steps: '1 Process research, 2 User research, read from the code and from what the user says',
    maker: 'spec-writer',
    auditors: ['spec-auditor', 'domain-guardian', 'code-reviewer'],
    artifacts: ['spec.json'],
    required: ['spec.json'],
  },
  {
    id: 'design-found',
    title: 'Design as found',
    steps: '3 to 8, recorded from the screens that exist: nothing is redrawn',
    maker: 'design-lead',
    makers: ['design-lead', 'solution-designer'],
    auditors: ['design-auditor', 'usability-auditor', 'domain-guardian'],
    artifacts: ['design'],
    required: [
      'design/direction/as-found.md', 'design/tasks.md', 'design/information-architecture.md',
      'design/wireframes/as-found.md', 'design/visual/as-found.md', 'design/prototype/as-found.md',
    ],
  },
  {
    id: 'architecture-found',
    title: 'Architecture as found and safety net',
    steps: '9 Technical architecture as it stands, and tests that hold today\'s behaviour',
    maker: 'architect',
    makers: ['architect', 'tester'],
    auditors: ['architecture-auditor', 'code-reviewer', 'domain-guardian'],
    artifacts: ['architecture'], // and the safety net, in the product, at the survey's net_path
    required: ['architecture/architecture.md', 'architecture/data-model.md', 'architecture/build-plan.json', 'architecture/standards.md'],
  },
  {
    id: 'rollout-found',
    title: 'Rollout as found',
    steps: '11 to 13 as they stand: where it runs, who uses it, what guides exist',
    maker: 'rollout-planner',
    auditors: ['release-auditor'],
    artifacts: ['rollout'],
    required: ['rollout/as-found.md'],
  },
];
// Where an import keeps its own records, inside the solution folder.
export const IMPORT_DIRNAME = 'import';
export const NET_STEP = 'architecture-found';

export const STAGE_IDS = STAGES.map((s) => s.id);
export const IMPORT_IDS = IMPORT_STEPS.map((s) => s.id);
// A solution is on one pipeline at a time: the import steps while it is
// being imported, the nine phases otherwise. No id is used by both.
export const pipelineOf = (state) => (state && state.pipeline === 'import' ? IMPORT_STEPS : STAGES);
export const idsOf = (state) => pipelineOf(state).map((s) => s.id);
export const importing = (state) => Boolean(state && state.pipeline === 'import');
const pipelineHolding = (id) => (IMPORT_IDS.includes(id) ? IMPORT_STEPS : STAGES);
// The place of a stage in its own pipeline, and its definition.
export const stageIndex = (id) => pipelineHolding(id).findIndex((s) => s.id === id);
export const stageDef = (id) => pipelineHolding(id).find((s) => s.id === id) || null;
export const makersOf = (stage) => (Array.isArray(stage.makers) && stage.makers.length ? stage.makers : [stage.maker]);
// "Phase 3 of 9, Task Analysis and Information Architecture"
export const phaseName = (id) => `${IMPORT_IDS.includes(id) ? 'Import step' : 'Phase'} ${stageIndex(id) + 1} of ${pipelineHolding(id).length}, ${stageDef(id).title}`;
export const phaseWord = (id) => (IMPORT_IDS.includes(id) ? 'import step' : 'phase');

// ---------- any interface, not only screens ----------
// An interface is any point where someone, or something, exchanges with the
// product. Phases 4, 5 and 6 each answer one question about it. The form the
// answer takes is not fixed: the Head of Design chooses it for the product in
// the design direction and writes down why, in INTERFACE_FILE. A phase whose
// question truly does not apply says so there, with the reason, and holds
// one short file that repeats it. A product that has no such file (it was
// designed before this existed) is drawn as screens, as every product was.
export const INTERFACE_FILE = 'design/direction/interface.json';
export const DESIGN_PHASES = {
  wireframes: {
    dir: 'design/wireframes',
    open: 'design/wireframes/index.html',
    question: 'What does the user meet at each step, what can they do there, and how does the product respond?',
  },
  'visual-system': {
    dir: 'design/visual',
    open: 'design/visual/system/preview/index.html',
    question: 'How does the product present itself, so that it is clear and consistent?',
  },
  prototype: {
    dir: 'design/prototype',
    open: 'design/prototype/index.html',
    question: 'Can someone try it before it is built?',
  },
};
export const DESIGN_PHASE_IDS = Object.keys(DESIGN_PHASES);
export const notApplicableFile = (stageId) => `${DESIGN_PHASES[stageId].dir}/does-not-apply.md`;
const MIN_REASON_CHARS = 20;
const isHtml = (rel) => /\.html?$/i.test(String(rel || ''));

// The answers of one solution, read from its interface file. `declared` is
// false when the file does not exist. Every phase comes back whole:
// { applies, form, why, open, html }. `html` says that the answer opens in a
// browser, which is when the checks made for screens apply to it.
export function interfaceAnswers(solutionDir) {
  const screens = (id) => ({ applies: true, form: 'screens, as HTML pages', why: '', open: DESIGN_PHASES[id].open, html: true });
  const out = { declared: false, interface: '', read_as: 'browser', phases: Object.fromEntries(DESIGN_PHASE_IDS.map((id) => [id, screens(id)])), problems: [] };
  const file = path.join(solutionDir, INTERFACE_FILE);
  if (!exists(file)) return out;
  out.declared = true;
  let data;
  try { data = readJson(file); } catch (e) { out.problems.push(`${INTERFACE_FILE} is not valid JSON: ${e.message}`); return out; }
  if (!data || typeof data !== 'object' || Array.isArray(data)) { out.problems.push(`${INTERFACE_FILE} must be a JSON object.`); return out; }
  out.interface = typeof data.interface === 'string' ? data.interface.trim() : '';
  if (out.interface.length < MIN_REASON_CHARS) out.problems.push(`${INTERFACE_FILE} needs "interface": in plain words, who or what exchanges with the product, where, and how they give and receive information. It is taken from the spec, not picked from a list of kinds.`);
  const given = data.answers && typeof data.answers === 'object' && !Array.isArray(data.answers) ? data.answers : {};
  for (const id of DESIGN_PHASE_IDS) {
    const a = given[id];
    const q = DESIGN_PHASES[id].question;
    if (!a || typeof a !== 'object' || Array.isArray(a)) { out.problems.push(`${INTERFACE_FILE} has no answer for "${id}". Its question: ${q} Say which form the answer takes for this product and why, or that the question does not apply and why.`); continue; }
    const why = typeof a.why === 'string' ? a.why.trim() : '';
    if (a.applies === false) {
      if (why.length < MIN_REASON_CHARS) out.problems.push(`${INTERFACE_FILE} says the question of "${id}" does not apply, without a reason. The user reads the reason when they confirm: write "why".`);
      out.phases[id] = { applies: false, form: '', why, open: notApplicableFile(id), html: false };
      continue;
    }
    const form = typeof a.form === 'string' ? a.form.trim() : '';
    if (!form) out.problems.push(`${INTERFACE_FILE}: "${id}" names no "form". In a few words, the form its answer takes for this product.`);
    if (why.length < MIN_REASON_CHARS) out.problems.push(`${INTERFACE_FILE}: "${id}" does not say why this form fits this product ("why"). The user reads it when they confirm.`);
    const open = typeof a.open === 'string' && a.open.trim() ? a.open.trim().replace(/\\/g, '/') : DESIGN_PHASES[id].open;
    const abs = path.resolve(solutionDir, open);
    const dir = path.resolve(solutionDir, DESIGN_PHASES[id].dir);
    if (abs === dir || !isInside(dir, abs)) out.problems.push(`${INTERFACE_FILE}: "${id}" opens "${open}", which is not a file inside ${DESIGN_PHASES[id].dir}/. "open" names the file a person opens first to see the answer.`);
    out.phases[id] = { applies: true, form, why, open, html: isHtml(open) };
  }
  // How the product is read when it runs, so that code can open every place
  // of it and compare what shows with the design system: as pages in a
  // browser, as text in a terminal, or as speech. A product drawn as pages is
  // read in a browser. Another one says which of the three it is.
  const applies = DESIGN_PHASE_IDS.some((id) => out.phases[id].applies);
  const readAs = typeof data.read_as === 'string' ? data.read_as.trim() : '';
  if (!applies) out.read_as = null;
  else if (readAs) { if (READ_AS.includes(readAs)) out.read_as = readAs; else out.problems.push(`${INTERFACE_FILE}: "read_as" is "${readAs}". It is one of: ${READ_AS.join(', ')}.`); }
  else if (!out.phases.prototype.html && !out.phases.wireframes.html) { out.read_as = null; out.problems.push(`${INTERFACE_FILE} does not say how the product is read when it runs ("read_as": ${READ_AS.map((r) => `"${r}"`).join(' | ')}). The orchestrator opens every place of the product that way and compares what shows with the design system. A product that is met in another form says which of the three it can be read as: the text it prints, or the speech it sends to a voice.`); }
  return out;
}

// The files a stage must hold before it is handed in, whatever the product:
// the files a script reads, and the phase's own list. Everything else a phase
// produces is named by that list, product by product.
export function requiredFiles(solutionDir, stage) {
  const list = hasList(solutionDir, stage.id) ? [phaseListFile(stage.id)] : [];
  if (stage.id === DIRECTION_STAGE) return [...list, ...stage.required, INTERFACE_FILE];
  if (!DESIGN_PHASES[stage.id]) return [...list, ...stage.required];
  const a = interfaceAnswers(solutionDir).phases[stage.id];
  if (stage.id === 'wireframes') return [...list, a.applies ? a.open : notApplicableFile(stage.id), MESSAGE_TEXTS];
  if (!a.applies) return [notApplicableFile(stage.id)];
  if (stage.id === VISUAL_STAGE) return [...list, `${SYSTEM_PARTS.look.dir}/${SYSTEM_PARTS.look.manifest}`, a.open];
  return [...list, a.open, ...(a.html ? [PROTOTYPE_TOKENS] : [])];
}

// ---------- the list of a phase ----------
// What a phase must answer is the same for every product: its questions, in
// STAGES. What it must produce is not. Before it makes anything, the maker of
// a phase writes down what this product needs from the phase: each need, the
// question it answers, and the files that will hold it. A question that has
// no object in this product is left out, with the reason. The maker may add
// questions of the product's own. The list is a file of the phase,
// lists/<phase>.json, so it is locked, audited and shown to the user with the
// rest, and the orchestrator holds the phase to it:
//   { "phase": "<id>",
//     "needs": [{ "need": "<what this product needs>", "answers": "<question id>", "in": ["<file or folder>"] }],
//     "leaves_out": [{ "answers": "<question id>", "why": "<the reason the user reads>" }],
//     "own_questions": [{ "id": "<short id>", "question": "<a question this product raises>?" }] }
// Phase 1 has no list (its answer is the eight-part model), and phase 8 has
// the build plan the user confirmed in phase 7.
export const phaseListFile = (stageId) => `lists/${stageId}.json`;
export const phaseQuestions = (stageId) => { const s = STAGES.find((x) => x.id === stageId); return (s && s.questions) || []; };
// Whether a phase keeps a list for this solution: it has questions, and its
// question applies to this product (a design phase can say that it does not).
export function hasList(solutionDir, stageId) {
  if (!phaseQuestions(stageId).length) return false;
  return !DESIGN_PHASES[stageId] || interfaceAnswers(solutionDir).phases[stageId].applies;
}
const MIN_NEED_CHARS = 12;
// The list of one phase, read whole: { rel, declared, needs, leaves_out,
// own_questions, problems }. `filesFor(questionId)` gives the files named
// under one question, as paths inside the solution.
export function readPhaseList(solutionDir, stageId) {
  const rel = phaseListFile(stageId);
  const out = { rel, declared: false, needs: [], leaves_out: [], own_questions: [], problems: [], filesFor: (q) => [...new Set(out.needs.filter((n) => n.answers === q).flatMap((n) => n.in))] };
  const file = path.join(solutionDir, rel);
  if (!exists(file)) return out;
  out.declared = true;
  let data;
  try { data = readJson(file); } catch (e) { out.problems.push(`${rel} is not valid JSON: ${e.message}`); return out; }
  if (!data || typeof data !== 'object' || Array.isArray(data)) { out.problems.push(`${rel} must be a JSON object.`); return out; }
  const stage = STAGES.find((x) => x.id === stageId);
  const fixed = phaseQuestions(stageId);
  const arr = (v) => (Array.isArray(v) ? v : []);
  const text = (v) => (typeof v === 'string' ? v.trim() : '');
  if (data.phase !== undefined && data.phase !== stageId) out.problems.push(`${rel} says it is the list of "${data.phase}". It is the list of "${stageId}".`);
  for (const q of arr(data.own_questions)) {
    const id = text(q && q.id);
    const question = text(q && q.question);
    if (!/^[a-z][a-z0-9-]*$/.test(id) || fixed.some((f) => f.id === id) || out.own_questions.some((o) => o.id === id)) { out.problems.push(`${rel}: an own question needs a short id of its own, in small letters ("${id}").`); continue; }
    if (question.length < MIN_REASON_CHARS || !question.endsWith('?')) { out.problems.push(`${rel}: own question "${id}" is not written as a question. Write the question this product raises, ending with a question mark.`); continue; }
    out.own_questions.push({ id, question });
  }
  const known = new Map([...fixed, ...out.own_questions].map((q) => [q.id, q]));
  const homes = stage.artifacts.filter((a) => a !== rel).map((a) => path.resolve(solutionDir, a));
  for (const n of arr(data.needs)) {
    const need = text(n && n.need);
    const answers = text(n && n.answers);
    if (need.length < MIN_NEED_CHARS) { out.problems.push(`${rel}: a need does not say what this product needs ("need": a plain sentence).`); continue; }
    if (!known.has(answers)) { out.problems.push(`${rel}: the need "${need.slice(0, 60)}" answers "${answers}", which is not a question of this phase. Its questions: ${[...known.keys()].join(', ')}. A need that answers none of them comes with a question of its own under "own_questions".`); continue; }
    const files = arr(n.in).map((f) => text(f).replace(/\\/g, '/').replace(/\/+$/, '')).filter(Boolean);
    if (!files.length) out.problems.push(`${rel}: the need "${need.slice(0, 60)}" names no file ("in": the files or folders of this phase that will hold it).`);
    const good = [];
    for (const f of files) {
      const abs = path.resolve(solutionDir, f);
      if (!homes.some((h) => abs === h || isInside(h, abs))) { out.problems.push(`${rel}: "${f}" is not a file of this phase. A phase keeps its work in: ${stage.artifacts.filter((a) => a !== rel).join(', ')}.`); continue; }
      const empty = !exists(abs) || (fs.statSync(abs).isDirectory() ? !listFiles(abs).length : !fs.readFileSync(abs, 'utf8').trim());
      if (empty) { out.problems.push(`${rel}: "${f}", named for the need "${need.slice(0, 60)}", is missing or empty.`); continue; }
      good.push(f);
    }
    out.needs.push({ need, answers, in: good });
  }
  for (const l of arr(data.leaves_out)) {
    const answers = text(l && l.answers);
    const why = text(l && l.why);
    const q = known.get(answers);
    if (!q) { out.problems.push(`${rel}: "leaves_out" names "${answers}", which is not a question of this phase.`); continue; }
    if (q.fixed) { out.problems.push(`${rel}: the question "${answers}" cannot be left out: the orchestrator reads its answer from a file of the phase.`); continue; }
    if (why.length < MIN_REASON_CHARS) { out.problems.push(`${rel}: "${answers}" is left out without a reason. The user reads the reason when they confirm: write "why".`); continue; }
    if (out.needs.some((n) => n.answers === answers)) { out.problems.push(`${rel}: "${answers}" is both answered by a need and left out.`); continue; }
    out.leaves_out.push({ answers, why });
  }
  for (const q of known.values()) {
    if (out.needs.some((n) => n.answers === q.id && n.in.length) || out.leaves_out.some((l) => l.answers === q.id)) continue;
    out.problems.push(`${rel}: nothing answers "${q.id}" for this product. The question: ${q.question} Name what this product needs for it and the file that holds it${q.fixed ? '' : ', or leave it out with the reason ("leaves_out")'}.`);
  }
  return out;
}

// ---------- what else this product needs ----------
// The instructions of the workshop cannot name what every product needs. So
// every report, of a maker and of an auditor, ends its own work with one
// required section: what this product needs here that none of the
// instructions mention. An entry points to its evidence (an id of the spec,
// a file, or the user's words in quotes). "Nothing" is an answer only with
// the reason, which says what was looked at.
export const WHAT_ELSE = 'What else this product needs';
const WHAT_ELSE_MIN = 40;
export function whatElseOf(text) {
  const lines = String(text || '').split(/\r?\n/);
  const start = lines.findIndex((l) => new RegExp(`^##\\s+${WHAT_ELSE}\\s*$`, 'i').test(l));
  if (start < 0) return null;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => /^#{1,2}\s/.test(l));
  return (end < 0 ? rest : rest.slice(0, end)).join('\n').trim();
}
// What is wrong with that section of a report, or null.
export function whatElseProblem(text) {
  const body = whatElseOf(text);
  const ask = `Every report has the section "## ${WHAT_ELSE}": what this product needs in this phase that none of the instructions mention, each point with its evidence (an id of the spec, a file, or the user's words in quotes). If there is nothing, it says "Nothing" and why: what was looked at.`;
  if (body === null) return `it has no section "## ${WHAT_ELSE}". ${ask}`;
  const nothing = /^[\s\-*>_]*(nothing|none)\b/i.test(body);
  if (nothing) return body.replace(/^[\s\-*>_]*(nothing|none)\b[\s.:,;-]*/i, '').trim().length >= WHAT_ELSE_MIN ? null : `its section "## ${WHAT_ELSE}" says nothing without a reason. ${ask}`;
  if (body.length < WHAT_ELSE_MIN) return `its section "## ${WHAT_ELSE}" is empty. ${ask}`;
  const evidence = /\b(?:MSG|EX|EV|RC|AS|TK|SL|RK|[EAWSRTOCQX])-\d{2,}\b/.test(body) || /[\w-]+\/[\w.-]+|\b[\w-]+\.(?:md|json|html?|css|js|ts|py|txt|ya?ml|toml|sh)\b/.test(body) || /["“][^"”]{8,}["”]/.test(body);
  return evidence ? null : `its section "## ${WHAT_ELSE}" names no evidence. ${ask}`;
}

// ---------- takeover ----------
// While the user is away, the Product Manager can stand in for them: it
// decides what they would decide and confirms phases for them, so that the
// work does not stop. A takeover starts on the user's own message and ends
// with their next one. Its record is one file of the workspace; whether it
// still runs is read from the signed record of the user's messages, never
// from the file alone.
export const TAKEOVER_FILE = 'takeover.json';
export const AWAY_PAGE = 'while-you-were-away.html';
// What can wait for the user in a takeover. The orchestrator refuses an
// export that waits; the hooks refuse the others while a takeover runs.
export const TAKEOVER_WAITS = {
  export: 'exporting the product',
  online: 'putting the product online, where others can reach it',
  data: 'changing or deleting data, or files, from before the takeover that git holds no copy of',
  'accounts-money': 'opening accounts or spending money',
  history: 'erasing git history (a forced push, deleting a branch or the repository, rewriting commits, removing the .git folder)',
};
// The choice the user makes when a takeover starts, and what each lifts.
//   full        everything is decided and done for them. Data and files git
//               holds no copy of may be changed or deleted, and which ones
//               were is shown to them when they are back.
//   restricted  three things wait for them: an export, putting the product
//               online, and any change to such data and files
//   custom      full, with what they wrote: their words win where they
//               differ, so they can hold back any of the three (`hold`)
// Opening accounts or spending money is lifted by no choice: only by the
// user's own words naming it, in the message(s) that started the takeover.
// Erasing git history is lifted by nothing at all while a takeover runs.
export const TAKEOVER_CHOICES = { custom: 'Custom Instructions', full: 'Full Permissions', restricted: 'Restricted Permissions' };
export const NEVER_IN_TAKEOVER = ['history'];
export const CHOICE_LIFTS = { restricted: [], custom: ['export', 'online', 'data'], full: ['export', 'online', 'data'] };
// A choice that lifts something counts only as the user's own pick, kept in a message of theirs.
export const liftsOf = (tk) => (tk && tk.choice_checked ? (CHOICE_LIFTS[tk.choice] || []).filter((k) => !(Array.isArray(tk.hold) ? tk.hold : []).includes(k)) : []);
export const choiceName = (choice) => TAKEOVER_CHOICES[choice] || (choice === 'default' ? TAKEOVER_CHOICES.restricted : String(choice));
// What the word means wherever a takeover speaks of data, to the user too.
export const DATA_MEANS = 'Data means the information the product stores when people use it, in its database or wherever that product keeps it. Source files, specs and designs are never data: changing or deleting them needs no permission and no copy, because git keeps every version of them.';
// What an assumption made for the user may touch, shown first on their return.
export const TAKEOVER_TOUCHES = ['money', 'law', 'safety', 'personal-data'];

export function readTakeover(rootDir) {
  let data = null;
  try { data = readJson(path.join(rootDir, TAKEOVER_FILE)); } catch { /* none yet */ }
  if (!data || typeof data !== 'object' || Array.isArray(data)) data = {};
  return { n: Number.isInteger(data.n) ? data.n : 0, active: data.active && typeof data.active === 'object' ? data.active : null, log: Array.isArray(data.log) ? data.log : [] };
}

// Where a takeover stands. It runs while the user has written nothing since
// the message it started on. `ended_by` is the number of the message that
// ended it, when one did. The numbers start again on another machine, so a
// message written after the takeover started ends it whatever its number.
export function takeoverStanding(rootDir) {
  const record = readTakeover(rootDir);
  const active = record.active;
  if (!active) return { record, active: null, ended_by: null };
  const turn = readTurn(rootDir);
  const trusted = trustedMessages(rootDir);
  const later = trusted && !trusted.problem ? trusted.messages.filter((m) => m.turn > active.turn || Date.parse(m.at) > Date.parse(active.started_at)).map((m) => m.turn) : [];
  const endedBy = later.length ? Math.min(...later) : turn !== null && turn > active.turn ? turn : null;
  // A record of messages that cannot be checked here vouches for nothing:
  // the Product Manager then has no more authority than on any other day.
  const unverifiable = trusted === null || Boolean(trusted.problem) || turn === null;
  return { record, active: endedBy === null && !unverifiable ? active : null, ended_by: endedBy, unverifiable: endedBy === null && unverifiable };
}

// Did the user allow this by name, in the message(s) that started the
// takeover? Their words are looked up again each time, in the signed record.
export function allowedIn(rootDir, tk, what) {
  if (NEVER_IN_TAKEOVER.includes(what)) return null;
  if (liftsOf(tk).includes(what)) return { what, words: choiceName(tk.choice), by_choice: true };
  const entry = (Array.isArray(tk.allow) ? tk.allow : []).find((a) => a && a.what === what);
  if (!entry) return null;
  const trusted = trustedMessages(rootDir);
  if (!trusted || trusted.problem) return null;
  const start = trusted.messages.filter((m) => m.turn >= tk.asked_turn && m.turn <= tk.turn);
  return findQuoted(start, entry.words, null) ? entry : null;
}

// The phases of a solution that were confirmed for the user in a takeover
// and that the user has not endorsed since.
export function unendorsedStages(state) {
  return idsOf(state).filter((id) => awaitsWord(state.stages[id] && state.stages[id].confirmed));
}

// Folders the workshop does not read. The first list is never read, wherever
// it sits. The second holds names that are also ordinary words (a module for
// insurance coverage, a build of a product): inside the code and test paths
// of a build they are skipped only at the top of a path, where tools put
// their output, and read everywhere below.
const ALWAYS_SKIP = new Set(['node_modules', '.git', '.next', '.nuxt', '__pycache__', '.venv', 'venv', '.cache', '.wrangler', '.pytest_cache', '.phpunit.cache', '.nyc_output', '.turbo', '.parcel-cache', '.mypy_cache', '.ruff_cache', '.gradle']);
const TOP_ONLY_SKIP = new Set(['vendor', 'dist', 'build', 'coverage']);
export const SKIP_DIRS = new Set([...ALWAYS_SKIP, ...TOP_ONLY_SKIP]);
// Folders that belong to a tool and are never a product's own code.
export const TOOL_DIRS = ALWAYS_SKIP;
const SKIP_FILES = new Set(['.DS_Store', 'Thumbs.db', '.phpunit.result.cache']);
// The QA Engineer writes its own tests, derived from the spec, into a folder with
// this name inside the test paths while the build is in audit. They are left
// out of the build's lock digest so that writing them does not look like the
// builder changing the submission.
export const AUDIT_TESTS_DIRNAME = 'spec-tests';
// The guidebook: the file each phase adds to the walks, and the folder the
// orchestrator keeps what it found when it followed them.
export const GUIDE_LAYERS = { spec: 'walks.json', tasks: 'design/tasks.json', wireframes: 'design/wireframes/guide.json', prototype: 'design/prototype/guide.json' };
export const GUIDE_ROUTE_NAME = 'guidebook.json';
export const GUIDE_DIRNAME = 'guidebook';
// Files of the build that are not part of its lock: the QA Engineer's own tests
// (a spec-tests folder inside a test path) and whatever the confirmed build
// plan lists under ignore_paths (files that running the tests leaves behind).
export function inIgnored(art, file) {
  return (art.ignoreRels || []).some((rel) => isInside(path.resolve(art.base, rel), file));
}
export function inSpecTests(art, file) {
  return (art.testRels || []).some((rel) => isInside(path.resolve(art.base, rel), file) && path.relative(path.resolve(art.base, rel), file).split(path.sep).includes(AUDIT_TESTS_DIRNAME));
}
// Files that using the product creates, never part of what was built: the
// local settings file (but not its documented example), logs, a local
// database file. They are left out of the build lock by themselves.
export function isRuntimeFile(file) {
  const name = path.basename(file);
  if (/^\.env(\..+)?$/i.test(name)) return !/\.(example|sample|dist|template)$/i.test(name);
  return /\.(log|pid|db|sqlite3?)$/i.test(name) || /\.(db|sqlite3?)-(journal|wal|shm)$/i.test(name);
}
// ---------- secrets ----------
// A file that looks like a key, a token or a password store never belongs in
// a product's code: it would be committed, copied and exported with it. A
// file is judged by its name, then by what it holds. Returns the reason, or
// null. The build plan may list a file that only looks like one (a public
// test fixture) under "not_secrets", with the reason, which the user sees.
const SECRET_NAMES = [
  [/^id_(rsa|dsa|ecdsa|ed25519)$/i, 'a private SSH key by its name'],
  [/\.(key|p12|pfx|jks|keystore|ppk)$/i, 'a key store by its name'],
  [/^\.(netrc|pgpass|htpasswd)$/i, 'a password file by its name'],
  [/^(credentials|secrets?|service[-_]?account[\w.-]*)\.(json|ya?ml|toml|ini|txt)$/i, 'a credentials file by its name'],
];
const SECRET_CONTENT = [
  [/-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----/, 'a private key'],
  [/_authToken\s*=\s*[^\s$]/, 'a registry token'],
  [/^\s*(?:_auth|_password)\s*=\s*\S/m, 'a registry password'],
  [/\bAKIA[0-9A-Z]{16}\b/, 'an AWS access key'],
  [/\bgh[pousr]_[A-Za-z0-9]{36,}\b|\bgithub_pat_[A-Za-z0-9_]{40,}\b/, 'a GitHub token'],
  [/\bxox[abprs]-[A-Za-z0-9-]{20,}\b/, 'a Slack token'],
  [/\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{32,}\b/, 'an API key'],
  [/\bAIza[0-9A-Za-z_-]{35}\b/, 'a Google API key'],
  [/"private_key"\s*:\s*"[^"]{40,}/, 'a service account key'],
];
const SECRET_SCAN_BYTES = 512 * 1024;
export function secretReason(file) {
  const name = path.basename(file);
  for (const [pattern, why] of SECRET_NAMES) if (pattern.test(name)) return why;
  let head;
  try {
    const fd = fs.openSync(file, 'r');
    const buf = Buffer.alloc(SECRET_SCAN_BYTES);
    const n = fs.readSync(fd, buf, 0, SECRET_SCAN_BYTES, 0);
    fs.closeSync(fd);
    head = buf.subarray(0, n).toString('latin1');
  } catch { return null; }
  for (const [pattern, why] of SECRET_CONTENT) if (pattern.test(head)) return `it holds ${why}`;
  return null;
}
// The files of a build plan's "not_secrets", as absolute paths with their reasons.
export function declaredNotSecret(projectDir, plan) {
  const out = new Map();
  for (const x of Array.isArray(plan && plan.not_secrets) ? plan.not_secrets : []) if (x && typeof x.path === 'string' && x.path.trim()) out.set(path.resolve(projectDir, x.path.trim()), String(x.reason || '').trim());
  return out;
}

export function outsideBuildLock(art, file) {
  return inIgnored(art, file) || inSpecTests(art, file) || isRuntimeFile(file);
}

export function sha256(input) {
  return crypto.createHash('sha256').update(input).digest('hex');
}

export function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

// Written whole or not at all: to a file beside it, then moved into place.
export function writeFileAtomic(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, content);
  fs.renameSync(tmp, file);
}

export function writeJson(file, data) {
  writeFileAtomic(file, JSON.stringify(data, null, 2) + '\n');
}

// Only one orchestrator command at a time changes a workspace. Returns the
// function that gives the lock back, or null when it stayed taken too long.
const LOCK_MAX_AGE_MS = 4 * 60 * 60 * 1000;
function lockHolderAlive(file) {
  let pid;
  try { pid = parseInt(fs.readFileSync(file, 'utf8'), 10); } catch { return false; }
  if (!Number.isInteger(pid) || pid <= 0) return Date.now() - fs.statSync(file).mtimeMs < 5000; // being written this moment
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

export function acquireLock(rootDir, waitMs = 240000) {
  const file = path.join(rootDir, LOCK_FILE);
  const until = Date.now() + waitMs;
  const pause = new Int32Array(new SharedArrayBuffer(4));
  for (;;) {
    try {
      const fd = fs.openSync(file, 'wx');
      fs.writeSync(fd, String(process.pid));
      fs.closeSync(fd);
      return () => { try { fs.rmSync(file, { force: true }); } catch { /* already gone */ } };
    } catch (e) {
      if (e.code !== 'EEXIST') return () => {}; // a folder that cannot be written: nothing to protect
      // A command that died left its lock behind. A command that runs a
      // product's tests can hold it for a long time, so the lock is taken over
      // only when the command that wrote it is no longer running, or when
      // the lock is older than any command can run.
      try { if (!lockHolderAlive(file) || Date.now() - fs.statSync(file).mtimeMs > LOCK_MAX_AGE_MS) fs.rmSync(file, { force: true }); } catch { /* gone meanwhile */ }
      if (Date.now() > until) return null;
      Atomics.wait(pause, 0, 0, 40);
    }
  }
}

export function exists(p) {
  try { fs.accessSync(p); return true; } catch { return false; }
}

// Find the workspace: walk up from `start` looking for its folder with its marker.
export function findRoot(start) {
  let dir = path.resolve(start || process.cwd());
  for (;;) {
    const candidate = ROOT_NAMES.map((n) => path.join(dir, n.dir)).find(isWorkspace);
    if (candidate) return candidate;
    if (isWorkspace(dir)) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

// The workspaces a session in this folder works on: the one at or above it, or
// else those up to three folders below it (a session opened above the project,
// as a cloud session is).
export function rootsFor(cwd) {
  const up = findRoot(cwd);
  if (up) return [up];
  const out = [];
  let seen = 0;
  const walk = (dir, depth) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const d of entries) {
      if (!d.isDirectory() || d.name.startsWith('.') || d.name === 'node_modules') continue;
      if (++seen > 3000) return;
      const p = path.join(dir, d.name);
      if (isWorkspace(p)) { out.push(p); continue; }
      if (depth < 3) walk(p, depth + 1);
    }
  };
  walk(path.resolve(cwd), 1);
  return out;
}

export function listFiles(target, { topOnly = false } = {}) {
  // Returns sorted absolute paths of all files under target (file or directory).
  // With topOnly (the code and test paths of a build), a folder named vendor,
  // dist, build or coverage is skipped only directly under the path, where
  // tools put their output. The path itself is read whatever its name.
  const out = [];
  const walk = (p, depth) => {
    let st;
    try { st = fs.statSync(p); } catch { return; }
    if (st.isDirectory()) {
      const name = path.basename(p);
      // A folder that was named itself (depth 0) is read whatever it is called.
      if (ALWAYS_SKIP.has(name) || (depth > 0 && TOP_ONLY_SKIP.has(name) && (!topOnly || depth === 1))) return;
      for (const child of fs.readdirSync(p).sort()) walk(path.join(p, child), depth + 1);
    } else if (st.isFile() && !SKIP_FILES.has(path.basename(p)) && !/\.\d+\.tmp$/.test(p)) {
      out.push(p);
    }
  };
  walk(target, 0);
  return out;
}

export function digestPaths(baseDir, relPaths, skip = null, opts = {}) {
  // One digest over file names and contents. Null when nothing exists yet.
  const h = crypto.createHash('sha256');
  let count = 0;
  for (const rel of [...relPaths].sort()) {
    for (const file of listFiles(path.resolve(baseDir, rel), opts)) {
      if (skip && skip(file)) continue;
      h.update(path.relative(baseDir, file).split(path.sep).join('/'));
      h.update('\0');
      h.update(fs.readFileSync(file));
      h.update('\0');
      count++;
    }
  }
  return count ? h.digest('hex') : null;
}

export function loadBuildPlan(solutionDir) {
  const file = path.join(solutionDir, 'architecture', 'build-plan.json');
  if (!exists(file)) return null;
  try { return readJson(file); } catch { return null; }
}

// Where a stage keeps its artifacts: { base, rels }. Build artifacts live in
// the project itself, at the paths the build plan names.
export function stageArtifacts(rootDir, solutionDir, stageId) {
  const stage = stageDef(stageId);
  const projectDir = path.dirname(rootDir);
  if (stageId === NET_STEP) {
    // The architecture as found, and the safety net the QA Engineer adds to the product.
    const net = netPath(solutionDir);
    const own = stage.artifacts.map((rel) => path.relative(projectDir, path.join(solutionDir, rel)).split(path.sep).join('/'));
    return { base: projectDir, rels: net ? [...own, net] : own };
  }
  if (stageId !== 'build') return { base: solutionDir, rels: stage.artifacts };
  const plan = loadBuildPlan(solutionDir);
  const list = (v) => (Array.isArray(v) ? v.filter((p) => typeof p === 'string' && p.trim()) : []);
  // The folders of the code and the tests, and the single files outside
  // them that the product cannot be set up, tested or deployed without.
  const fileRels = plan ? list(plan.project_files) : [];
  const rels = plan ? [...list(plan.code_paths), ...list(plan.test_paths), ...fileRels] : [];
  return { base: projectDir, rels, fileRels, testRels: plan ? list(plan.test_paths) : [], ignoreRels: plan ? list(plan.ignore_paths) : [] };
}

// The survey of an import, or null.
export function readSurvey(solutionDir) {
  try { const data = readJson(path.join(solutionDir, IMPORT_DIRNAME, 'survey.json')); return data && typeof data === 'object' && !Array.isArray(data) ? data : null; } catch { return null; }
}
// The one folder of the product an import may add to: the safety net.
export function netPath(solutionDir) {
  const survey = readSurvey(solutionDir);
  const net = survey && typeof survey.net_path === 'string' ? survey.net_path.trim().replace(/\\/g, '/').replace(/\/+$/, '') : '';
  return net && !net.startsWith('/') && !net.split('/').includes('..') && path.basename(net) === AUDIT_TESTS_DIRNAME ? net : null;
}

export function currentDigest(rootDir, solutionDir, stageId) {
  const art = stageArtifacts(rootDir, solutionDir, stageId);
  if (!art.rels.length) return null;
  return stageId === 'build' ? digestPaths(art.base, art.rels, (file) => outsideBuildLock(art, file), { topOnly: true }) : digestPaths(art.base, art.rels);
}

// The QA Engineer's own tests are free while the build is being audited, so that
// writing them is not the Software Engineer changing the submission. Once the user
// confirms the build they are locked with it: this is their digest.
export function specTestsDigest(rootDir, solutionDir) {
  const art = stageArtifacts(rootDir, solutionDir, 'build');
  if (!art.testRels || !art.testRels.length) return null;
  return digestPaths(art.base, art.testRels, (file) => !inSpecTests(art, file) || inIgnored(art, file) || isRuntimeFile(file), { topOnly: true });
}

// A state file that cannot be read. One damaged solution must not take the
// others down with it, nor switch the guard off.
export class Damaged extends Error {}
// A state file that reads well but was not written by the orchestrator.
export class Tampered extends Damaged {}
// A state file of a product made with another version of Atelier.
export class OtherVersion extends Damaged {}

// The orchestrator signs every state file it writes, with a key of its own
// that lives outside the project, beside the key of the message record. On a
// machine that has signed a solution's state before, a state file whose
// signature does not hold was changed by something else, and is refused. A
// machine that sees a solution for the first time (a new session in the
// cloud, a fresh clone) takes the state that git holds and signs from then on.
const STATE_KEY = 'state-key';
function stateKey(create) {
  const file = path.join(keyDir(), STATE_KEY);
  const read = () => { try { return fs.readFileSync(file, 'utf8').trim() || null; } catch { return null; } };
  const existing = read();
  if (existing || !create) return existing;
  try {
    fs.mkdirSync(keyDir(), { recursive: true, mode: 0o700 });
    fs.writeFileSync(file, crypto.randomBytes(32).toString('hex') + '\n', { mode: 0o600, flag: 'wx' });
  } catch { /* another command made it first, or the folder cannot be written */ }
  return read();
}
export const stateMarker = (solutionDir) => path.join(keyDir(), 'states', sha256(path.resolve(solutionDir)).slice(0, 24));
const signState = (key, state) => crypto.createHmac('sha256', key).update(JSON.stringify(state)).digest('hex');
// After this copy took newer work from the product's branch, the state files
// are another machine's: they are taken as they are and signed here again.
export function forgetStateSignature(solutionDir) {
  try { fs.rmSync(stateMarker(solutionDir), { force: true }); } catch { /* nothing to forget */ }
}

export function loadState(solutionDir, { verify = true } = {}) {
  const file = path.join(solutionDir, 'state.json');
  if (!exists(file)) return null;
  let state;
  try { state = readJson(file); } catch (e) { throw new Damaged(`${file} cannot be read (${e.message})`); }
  if (!state || typeof state !== 'object' || !state.stages || typeof state.stages !== 'object') throw new Damaged(`${file} is not a workshop state file`);
  const sig = state._sig;
  delete state._sig;
  if (verify && exists(stateMarker(solutionDir))) {
    const key = stateKey(false);
    if (key && sig !== signState(key, state)) throw new Tampered(`${file} was changed by something other than the orchestrator`);
  }
  if (state.rules !== RULES) throw new OtherVersion(`${file} was written by another version of Atelier`);
  for (const id of idsOf(state)) if (!state.stages[id]) throw new Damaged(`${file} is not a workshop state file: it has no phase "${id}"`);
  return state;
}

// A record as text, when this machine's own signature on it holds; null otherwise.
export function signedState(text) {
  try {
    const state = JSON.parse(text);
    const sig = state._sig;
    delete state._sig;
    const key = stateKey(false);
    return key && state && typeof state === 'object' && state.stages && sig === signState(key, state) ? state : null;
  } catch { return null; }
}
// What a confirmation rests on when nobody stood in for the user and no record
// was taken back by hand: nothing. Otherwise it waits for the user's own word.
export const awaitsWord = (c) => Boolean(c && ((c.takeover && !c.takeover.endorsed) || (c.unvouched && !c.unvouched.endorsed)));

export function emptyStage() {
  return { status: 'pending', round: 0, digest: null, base: null, audits: [], ready_turn: null, confirmed: null, reopened: null };
}

export function saveState(solutionDir, state) {
  const file = path.join(solutionDir, 'state.json');
  // The state as it was before this command, to go back to if the file is ever damaged.
  try { if (exists(file)) { JSON.parse(fs.readFileSync(file, 'utf8')); fs.copyFileSync(file, `${file}.bak`); } } catch { /* keep the older good copy */ }
  delete state._sig;
  const key = stateKey(true);
  writeJson(file, key ? { ...state, _sig: signState(key, state) } : state);
  if (key) { try { const mark = stateMarker(solutionDir); fs.mkdirSync(path.dirname(mark), { recursive: true }); fs.writeFileSync(mark, `${path.resolve(solutionDir)}\n`); } catch { /* a home folder that cannot be written: nothing is checked here */ } }
}

// Chain value of a confirmed stage: binds its artifacts to everything upstream.
export function chainOf(state, idx) {
  if (idx < 0) return 'root';
  const st = state.stages[idsOf(state)[idx]];
  if (!st.confirmed) return null;
  return sha256(`${st.confirmed.base}:${st.confirmed.digest}`);
}

// ---------- the shared design system ----------

export function designSystemDir(rootDir) {
  return path.join(rootDir, DESIGN_SYSTEM_DIRNAME);
}

// A published version, or one part of it (versions/v<N>/rules, .../look).
export function versionDir(rootDir, n, part = '') {
  return path.join(designSystemDir(rootDir), VERSIONS_DIRNAME, `v${n}`, part);
}

// A solution's own copy of one part of the design system.
export function partDir(solutionDir, part) {
  return path.join(solutionDir, SYSTEM_PARTS[part].dir);
}

// One digest over every file of a folder, by the files' paths inside it, so a
// solution's copy of a part and the same part of a published version compare
// equal when their contents are equal. Null when the folder is empty or missing.
export function partDigest(dir) {
  return digestPaths(dir, ['.']);
}

// The published version numbers, in order.
export function publishedVersions(rootDir) {
  const dir = path.join(designSystemDir(rootDir), VERSIONS_DIRNAME);
  let names = [];
  try { names = fs.readdirSync(dir); } catch { return []; }
  return names.map((n) => /^v(\d+)$/.exec(n)).filter(Boolean).map((m) => parseInt(m[1], 10)).filter((n) => exists(path.join(dir, `v${n}`, 'rules', SYSTEM_PARTS.rules.manifest))).sort((a, b) => a - b);
}

export function latestVersion(rootDir) {
  const all = publishedVersions(rootDir);
  return all.length ? all[all.length - 1] : 0;
}

export function readSystemIndex(rootDir) {
  try {
    const data = readJson(path.join(designSystemDir(rootDir), SYSTEM_INDEX));
    return { versions: Array.isArray(data.versions) ? data.versions : [] };
  } catch { return { versions: [] }; }
}

// The manifest of one part, in a solution's copy or in a published version:
// system.json for the rules, look.json for the look.
export function readManifest(dir, part) {
  try { return readJson(path.join(dir, SYSTEM_PARTS[part].manifest)); } catch { return null; }
}

// The pin of one part: the version and digest this solution is designed against.
export function readPartLock(solutionDir, part) {
  try { return readJson(path.join(solutionDir, SYSTEM_PARTS[part].lock)); } catch { return null; }
}

// What changed in one part of the design system from one folder to another,
// and what it means for a solution designed against the older one.
//   kind   same | additive | breaking. Additive: everything the older part
//          holds is still there, unchanged, and something was added.
// A breaking change to the look touches a solution from its prototype on. A
// breaking change to the rules touches it from its design direction on.
export function comparePart(part, oldDir, newDir) {
  const changes = [];
  const add = (what, breaking) => changes.push({ what, breaking, part });
  const json = (dir, f) => { try { return readJson(path.join(dir, f)); } catch { return null; } };
  const oldSys = json(oldDir, SYSTEM_PARTS[part].manifest) || {};
  const newSys = json(newDir, SYSTEM_PARTS[part].manifest) || {};
  for (const key of new Set([...brandKeys(part, oldSys), ...brandKeys(part, newSys)])) {
    const a = JSON.stringify((oldSys.brand || {})[key]?.value ?? null);
    const b = JSON.stringify((newSys.brand || {})[key]?.value ?? null);
    if (a !== b) add(`brand ${key} changed`, a !== 'null');
  }
  if (part === 'rules') {
    const oldLangs = Array.isArray(oldSys.interface_languages) ? oldSys.interface_languages : [];
    const newLangs = Array.isArray(newSys.interface_languages) ? newSys.interface_languages : [];
    for (const l of oldLangs) if (!newLangs.includes(l)) add(`interface language ${l} removed`, true);
    for (const l of newLangs) if (!oldLangs.includes(l)) add(`interface language ${l} added`, false);
  } else {
    const assets = (dir) => new Map(listFiles(path.join(dir, 'assets')).map((f) => [path.relative(dir, f).split(path.sep).join('/'), sha256(fs.readFileSync(f))]));
    const oldAssets = assets(oldDir);
    const newAssets = assets(newDir);
    for (const [f, d] of oldAssets) {
      if (!newAssets.has(f)) add(`${f} removed`, true);
      else if (newAssets.get(f) !== d) add(`${f} changed`, true);
    }
    for (const f of newAssets.keys()) if (!oldAssets.has(f)) add(`${f} added`, false);
  }
  // The principles, patterns, foundations, tokens, components and choosing
  // rules are compared by what they hold, whichever format a version is in.
  for (const c of compareDesign(part, oldDir, newDir)) add(c.what, c.breaking);
  const kind = !changes.length ? 'same' : changes.some((c) => c.breaking) ? 'breaking' : 'additive';
  return { kind, changes };
}

// One published version against another, both parts.
//   scope  for a breaking change: "visual" when only the look changed, "full"
//          when the rules changed.
export function compareSystems(oldVersionDir, newVersionDir) {
  const changes = PART_NAMES.flatMap((part) => comparePart(part, path.join(oldVersionDir, part), path.join(newVersionDir, part)).changes);
  const breaking = changes.filter((c) => c.breaking);
  const kind = !changes.length ? 'same' : breaking.length ? 'breaking' : 'additive';
  const scope = breaking.some((c) => c.part === 'rules') ? 'full' : 'visual';
  return { kind, scope, changes };
}

// Is one part of a solution's design system still good against what is
// published? It is when no newer version exists, when the newer version
// leaves this part alone or only adds to it, or when the user chose to keep
// the older version against exactly the latest one.
export function partPinHolds(rootDir, solutionDir, state, part) {
  const lock = readPartLock(solutionDir, part);
  if (!lock) return true;
  const latest = latestVersion(rootDir);
  if (!Number.isInteger(lock.version) || latest <= lock.version) return true;
  if (comparePart(part, partDir(solutionDir, part), versionDir(rootDir, latest, part)).kind !== 'breaking') return true;
  const kept = state.design_system_kept;
  return Boolean(kept && kept.version === latest);
}

// A stage is valid when the user confirmed it, nothing in it changed since,
// and it was built on the upstream that stands today. The design direction
// and the visual design system are also invalid when a newer published
// design system changes or removes something in their part that this
// solution was designed against, and the user has not yet chosen between
// adopting it and keeping the older version.
export function stageValidity(rootDir, solutionDir, state, idx) {
  const id = idsOf(state)[idx];
  const st = state.stages[id];
  if (st.status !== 'confirmed' || !st.confirmed) return { valid: false, reason: st.status };
  const upstream = chainOf(state, idx - 1);
  if (upstream === null || st.confirmed.base !== upstream) return { valid: false, reason: 'upstream-changed' };
  const now = currentDigest(rootDir, solutionDir, id);
  if (now !== st.confirmed.digest) return { valid: false, reason: 'drift' };
  if (id === 'build' && st.confirmed.spec_tests !== undefined && specTestsDigest(rootDir, solutionDir) !== st.confirmed.spec_tests) return { valid: false, reason: 'drift' };
  const part = partOfStage(id);
  if (part && !partPinHolds(rootDir, solutionDir, state, part)) return { valid: false, reason: 'system-changed' };
  return { valid: true };
}

// The first stage that is not valid is the only stage that may be worked on.
export function firstOpenStage(rootDir, solutionDir, state) {
  const ids = idsOf(state);
  for (let i = 0; i < ids.length; i++) {
    const v = stageValidity(rootDir, solutionDir, state, i);
    if (!v.valid) return { index: i, id: ids[i], reason: v.reason };
  }
  return null;
}

export function readTurn(rootDir) {
  try {
    const n = parseInt(fs.readFileSync(path.join(rootDir, TURN_FILE), 'utf8').trim(), 10);
    return Number.isFinite(n) ? n : null;
  } catch { return null; }
}

export function readMessages(rootDir) {
  try {
    const list = JSON.parse(fs.readFileSync(path.join(rootDir, MESSAGES_FILE), 'utf8'));
    return Array.isArray(list) ? list.filter((m) => m && Number.isFinite(m.turn) && typeof m.text === 'string') : null;
  } catch { return null; }
}

// The prompt hook signs every message it keeps, with a key that lives outside
// the project (in the user's home folder). A line added to the record by
// anything else carries no valid signature and is not counted as the user's.
export function keyDir() {
  return process.env.ATELIER_HOME || path.join(os.homedir(), '.claude', 'atelier');
}
export function readKey() {
  try { return fs.readFileSync(path.join(keyDir(), 'key'), 'utf8').trim() || null; } catch { return null; }
}
// The key is made the first time something of the user's is kept on this machine.
export function ensureKey() {
  const existing = readKey();
  if (existing) return existing;
  try {
    fs.mkdirSync(keyDir(), { recursive: true, mode: 0o700 });
    fs.writeFileSync(path.join(keyDir(), 'key'), crypto.randomBytes(32).toString('hex') + '\n', { mode: 0o600, flag: 'wx' });
  } catch { /* another session made it first, or the folder cannot be written */ }
  return readKey();
}
export function signMessage(key, m) {
  return crypto.createHmac('sha256', key).update(`${m.turn}\n${m.at}\n${m.text}`).digest('hex');
}
// Marks a workspace whose record the hook has signed on this machine.
export function signedMarker(rootDir) {
  return path.join(keyDir(), 'workspaces', sha256(path.resolve(rootDir)).slice(0, 24));
}

// The messages that count as the user's. Null when no record exists (the
// hooks never ran here). `problem` is set when the record is signed but the
// key to check it is gone: then nothing in it can be trusted until the user
// writes again, which makes a new key.
export function trustedMessages(rootDir) {
  const list = readMessages(rootDir);
  if (list === null) return null;
  const key = readKey();
  const signed = list.some((m) => typeof m.sig === 'string');
  if (!key) return signed ? { messages: [], problem: 'key-missing' } : { messages: list };
  if (!signed && !exists(signedMarker(rootDir))) return { messages: list }; // a record from before signing existed
  return { messages: list.filter((m) => typeof m.sig === 'string' && m.sig === signMessage(key, m)) };
}

// Words are compared without case, punctuation or spacing, so that a quote
// holds whether or not the quotation marks and line breaks were kept.
export function plainWords(text) {
  return String(text).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

// The user's message that contains the quoted words, among those written
// after the given turn. Null when no message holds them.
export function messagesAfter(messages, afterTurn, afterAt) {
  // Time decides when it is known: a counter can be lost and start again.
  // Within the same millisecond the counter decides.
  const later = (m) => afterTurn !== null && afterTurn !== undefined && m.turn > afterTurn;
  if (typeof afterAt === 'string' && afterAt) return messages.filter((m) => typeof m.at === 'string' && (m.at > afterAt || (m.at === afterAt && later(m))));
  return messages.filter((m) => afterTurn === null || afterTurn === undefined || m.turn > afterTurn);
}

export function findQuoted(messages, words, afterTurn, afterAt) {
  const wanted = plainWords(words);
  if (!wanted) return null;
  const recent = messagesAfter(messages, afterTurn, afterAt);
  for (let i = recent.length - 1; i >= 0; i--) {
    if (` ${plainWords(recent[i].text)} `.includes(` ${wanted} `)) return recent[i];
  }
  return null;
}

// A decision is quoted whole: the words are one or more whole sentences or
// lines of the message, never a piece cut out of one ("ok" out of "not ok
// yet", "yes" out of "yes, but only if").
export function quotesWhole(text, words) {
  const wanted = plainWords(words);
  if (!wanted) return false;
  const parts = String(text).split(/(?<=[.!?;:…]["'”’»)\]]*)\s+|\r?\n+/).map((x) => plainWords(x)).filter(Boolean);
  for (let i = 0; i < parts.length; i++) {
    let run = '';
    for (let j = i; j < parts.length; j++) {
      run = run ? `${run} ${parts[j]}` : parts[j];
      if (run === wanted) return true;
      if (run.length > wanted.length) break;
    }
  }
  return false;
}
export function findWhole(messages, words, afterTurn, afterAt) {
  const recent = messagesAfter(messages, afterTurn, afterAt);
  for (let i = recent.length - 1; i >= 0; i--) if (quotesWhole(recent[i].text, words)) return recent[i];
  return null;
}

// The part of a message that some quoted words stand for, exactly as the user
// typed it: capitals, accents, punctuation and line breaks. Whoever quoted
// them may have changed any of that, and what is kept is never the copy.
export function asTyped(text, words) {
  const body = String(text);
  const wanted = plainWords(words).split(' ').filter(Boolean);
  if (!wanted.length) return null;
  const found = [];
  for (const m of body.matchAll(/[\p{L}\p{N}\p{M}]+/gu)) for (const w of plainWords(m[0]).split(' ').filter(Boolean)) found.push({ w, from: m.index, to: m.index + m[0].length });
  for (let i = found.length - wanted.length; i >= 0; i--) {
    if (!wanted.every((w, k) => found[i + k].w === w)) continue;
    const from = found[i].from;
    let to = found[i + wanted.length - 1].to;
    // The mark that ends the sentence belongs to it.
    const tail = /^[.!?…)"'”’]+/.exec(body.slice(to));
    if (tail) to += tail[0].length;
    return body.slice(from, to);
  }
  return null;
}

// Reads what an auditor wrote. The verdict and the counts of an audit come
// from here, never from the command that records it.
export function readAuditReport(text) {
  const problems = [];
  const heading = text.split(/\r?\n/).find((line) => /^#\s/.test(line)) || '';
  const by = heading.match(/\bby\s+(?:atelier:)?([a-z][a-z-]*)/i);
  const verdicts = [...text.matchAll(/^[ \t]*(?:\*\*)?Verdict:(?:\*\*)?[ \t]*(pass|fail|upstream)\b([^\n]*)$/gmi)];
  const findings = [...text.matchAll(/^[ \t]*(?:\*\*)?Findings:(?:\*\*)?[ \t]*(\d+)[ \t]*blocking,[ \t]*(\d+)[ \t]*major,[ \t]*(\d+)[ \t]*minor/gmi)];
  if (!by) problems.push('its first heading does not name the auditor ("# <Stage> audit by <auditor>, round <n>")');
  if (verdicts.length !== 1) problems.push(verdicts.length ? 'it has more than one "Verdict:" line' : 'it has no line "Verdict: pass | fail | upstream (target: <stage>)"');
  if (findings.length !== 1) problems.push(findings.length ? 'it has more than one "Findings:" line' : 'it has no line "Findings: <b> blocking, <m> major, <n> minor"');
  const listed = { blocking: 0, major: 0, minor: 0 };
  const titles = [];
  // Each finding with what stands under it. "late" is a point seen only in a
  // later round, in a part the rework did not touch: it counts as minor.
  const findingList = [];
  const heads = [...text.matchAll(/^#{2,4}[ \t]*(F-\d+)[ \t]*\((blocking|major|minor|late)\)[ \t]*(.*)$/gmi)];
  heads.forEach((m, i) => {
    const severity = m[2].toLowerCase();
    listed[severity === 'late' ? 'minor' : severity] += 1;
    if (m[3].trim() && severity !== 'late') titles.push(m[3].trim());
    const rest = text.slice(m.index + m[0].length, i + 1 < heads.length ? heads[i + 1].index : text.length);
    const body = rest.split(/^#{1,4}[ \t]/m)[0];
    const kind = body.match(/^[ \t]*(?:[-*][ \t]*)?(?:\*\*)?Kind:(?:\*\*)?[ \t]*(not fixed|from the rework)[ \t]*:?[ \t]*(.*)$/mi);
    findingList.push({ id: m[1].toUpperCase(), severity, title: m[3].trim(), kind: kind ? kind[1].toLowerCase() : null, about: kind ? kind[2].trim() : '' });
  });
  const target = verdicts[0] ? (verdicts[0][2].match(/target:\s*([a-z-]+)/i) || [])[1] || null : null;
  // The round a report is of, from its first heading. A report of an earlier
  // round is never taken for this one, wherever the file comes from.
  const round = heading.match(/\bround\s+(\d+)\b/i);
  if (!round) problems.push('its first heading does not say the round ("# <Stage> audit by <auditor>, round <n>")');
  return {
    problems,
    round: round ? Number(round[1]) : null,
    agent: by ? by[1].toLowerCase() : null,
    verdict: verdicts[0] ? verdicts[0][1].toLowerCase() : null,
    target: target ? target.toLowerCase() : null,
    counts: findings[0] ? { blocking: Number(findings[0][1]), major: Number(findings[0][2]), minor: Number(findings[0][3]) } : null,
    listed,
    titles,
    findings: findingList,
    late: findingList.filter((f) => f.severity === 'late').map((f) => f.title || f.id),
  };
}

export function isInside(parent, child) {
  const rel = path.relative(parent, child);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

export function readWorkspace(rootDir) {
  try { const data = readJson(path.join(rootDir, WORKSPACE_FILE)); return data && typeof data === 'object' && !Array.isArray(data) ? data : {}; } catch { return {}; }
}
