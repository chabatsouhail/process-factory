// Facts of the workshop that exist in code, as text. The instructions that
// show one of them hold it word for word as it is written here, and a test
// fails when a document keeps a copy of its own. Printed with: facts [topic]
import { STAGES, IMPORT_STEPS, makersOf, roleTitle } from './lib.mjs';

// The list of a phase, lists/<stage>.json.
export const LIST_TEMPLATE = `{
  "phase": "<stage id>",
  "needs": [
    { "need": "<what this product needs, in a plain sentence>", "answers": "<question id>", "in": ["<the file or folder of this phase that holds it>"] }
  ],
  "leaves_out": [
    { "answers": "<question id>", "why": "<the reason, resting on an item of the spec or the user's words>" }
  ],
  "own_questions": [
    { "id": "<short id>", "question": "<a question this product raises that the phase does not ask>?" }
  ],
  "gaps": [
    { "id": "<an id of the spec this phase must cover and leaves out>", "why": "<the reason; the user sees it when they confirm>" }
  ]
}`;

// The build plan, architecture/build-plan.json.
export const PLAN_TEMPLATE = `{
  "stack": "<what it is built with>",
  "code_paths": ["<a folder of code>"],
  "test_paths": ["<a folder of tests>"],
  "project_files": ["<a single file outside those folders that the product needs>"],
  "test_command": "<how the tests are run>",
  "test_report": { "format": "<tap | junit>", "path": "<with junit: the file the test command writes>" },
  "run_command": "<how the product is started; for a product used by commands, the command a person types>",
  "setup_command": "<how a clean copy becomes something that runs>",
  "deploy_guide": "<code folder>/<the release guide>",
  "interface": {
    "paths": ["<a folder that holds interface code>"],
    "components": "<the one folder where each component of the design system is built once>",
    "components_css": "<for a product read in a browser: the style sheet the orchestrator writes>",
    "open": { "kind": "<read_as of design/direction/interface.json>", "openers": "<test folder>/<the file that opens every place>", "start": "<when it must be started first: the command>", "base": "<the address it then answers at>", "wait": "<what shows that it is up>" }
  },
  "guidebook": "<left out by most products: where the route of the walks through the product is, when not beside the QA Engineer's tests>",
  "risks": [
    { "id": "RK-01", "harm": "<who or what is harmed, and how it would happen in this product>", "prevented_by": "<where in the product it is prevented, and how>" }
  ],
  "release": {
    "what": "In one sentence: what is released, and to whom",
    "answers": {
      "reaches_users": "", "first_use": "", "data_safety": "", "update_and_rollback": "", "when_it_fails": ""
    }
  },
  "tokens_path": "<code folder>/<the tokens file, .css or .json>",
  "messages_path": "<code folder>/<the messages file, .json>",
  "settings_path": "<code folder>/<the settings file, .json>",
  "rules_in": ["<code folder>/<a settings or data file that holds rules>"],
  "ignore_paths": [],
  "not_secrets": [
    { "path": "<a file that looks like a secret and is none>", "reason": "<why it holds no secret>" }
  ],
  "outside_services": [
    { "name": "<a service whose content the product embeds>", "what": "<what is embedded>" }
  ],
  "extensions": [
    { "id": "X-01", "code": "<code folder>/<the extension's own folder>", "tests": "<test folder>/<the extension's own folder>", "stores_no_data": "<only when it keeps nothing: why switching it off can lose nothing>" }
  ],
  "slices": [
    { "id": "SL-01", "name": "<what it delivers, in the user's words>", "covers": ["<ids of steps, rules, transitions, records, exceptions and risks>"], "places": ["<the places of the wireframes this slice builds>"], "depends_on": [], "done_when": "<what a person can do once it is in>" }
  ],
  "not_in_code": [
    { "id": "<an id>", "reason": "<why this id is deliberately not realized in code>" }
  ]
}`;

// Auditors that audit every round of a phase, also after they passed it: what
// they check can change with any change to the work.
export const ALWAYS_REAUDIT = ['domain-guardian', 'tester', 'code-reviewer'];
const titles = (ids) => ids.map((id) => roleTitle(id));
const sentenceList = (list) => (list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}` : list[0] || '');
export const REAUDIT_LINE = `After a failed round, an auditor that passed is not dispatched again, except the ${sentenceList(titles(ALWAYS_REAUDIT))}: they audit every round.`;

export const FACT_TOPICS = {
  audits: 'who makes and who audits each phase, and who audits every round',
  plan: 'the build plan, architecture/build-plan.json',
  list: 'the list of a phase, lists/<stage>.json',
  release: 'the questions "release" answers in the build plan',
};

export function factsText(topic, { releaseQuestions = {} } = {}) {
  if (topic === 'plan') return `architecture/build-plan.json. The names of the keys are fixed, because scripts read them. Every value shown is a placeholder.\n\n${PLAN_TEMPLATE}`;
  if (topic === 'list') return `lists/<stage>.json, written before anything of the phase is made.\n\n${LIST_TEMPLATE}`;
  if (topic === 'release') return Object.entries(releaseQuestions).map(([key, q]) => `${key}: ${q}`).join('\n');
  if (topic === 'audits') {
    const row = (x, i) => `${i + 1}. ${x.title} (stage "${x.id}"). Made by: ${titles(makersOf(x)).join(', ')}. Audited by: ${x.auditors.length ? titles(x.auditors).join(', ') : 'the orchestrator itself'}.`;
    return [...STAGES.map(row), '', REAUDIT_LINE, '', 'Import steps:', ...IMPORT_STEPS.map(row)].join('\n');
  }
  return null;
}

// Which sections of an agent's instructions are for a situation, and when
// that situation is the one it is dispatched in. A heading no rule names
// always applies.
export const SITUATIONS = [
  { heading: /^When the product is being imported$/, when: (x) => x.importing, why: 'no product is being imported' },
  { heading: /^In a product that was imported$/, when: (x) => x.imported, why: 'this product was not imported' },
  { heading: /^(When (your stage|the build) runs again in a change|Changes to a spec the user confirmed)$/, when: (x) => x.rerun, why: 'this phase was not confirmed before' },
  { heading: /^(A sprint|One slice|Your sprint report|How each rule is broken on purpose|The last slice: ready to release)$/, when: (x) => x.sprint, why: 'you are not dispatched for a sprint' },
  { heading: /^(The whole product|After the last sprint)$/, when: (x) => x.stage === 'build' && !x.sprint, why: 'you are not dispatched for the whole product' },
  { heading: /^At the .*\(`([a-z-]+)`\)$/, when: (x, m) => x.stage === m[1], why: 'it is for another phase' },
  { heading: /^Extensions( and editions)?$/, when: (x) => x.extensions, why: 'this product has no extension' },
  { heading: /^One step at a time$/, when: (x) => x.step, why: 'you are not dispatched for a step of the design system' },
  { heading: /^The rest of the design direction$/, when: (x) => x.stage === 'design-direction' && !x.step, why: 'it is for the design direction outside its steps' },
  { heading: /^The rest of the visual design system$/, when: (x) => x.stage === 'visual-system' && !x.step, why: 'it is for the visual design system outside its steps' },
  { heading: /^A question the Product Manager wants to close$/, when: (x) => x.kind === 'question check', why: 'no question is put to you' },
  { heading: /^In phase 1: what is commonly known about the field$/, when: (x) => x.stage === 'spec', why: 'it is for phase 1' },
];
