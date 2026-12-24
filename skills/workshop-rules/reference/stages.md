# What each stage produces

A stage is a phase of the work. The user sees its title (Discovery and Requirements, Wireframing); files and commands use its id (`spec`, `wireframes`). Each section below starts with the id.

All paths are inside the solution folder `workshop/<slug>/` unless stated. A stage is complete when its files exist, say what this page asks, and trace to the spec.

## spec: Discovery and Requirements (steps 1 and 2: process research, user research)

Maker: the Business Analyst (`spec-writer`). Auditors: the Lead Business Analyst (`spec-auditor`), the Domain Expert (`domain-guardian`). Method: the `process-spec` skill.

- `spec.json`: the product goal, how people manage today and how it will be done with the product, the eight-part process model, the technology decisions, assumptions, open questions, glossary.
- **Whether the product has an interface is decided here**, in plain words, in `technology.interface`: does anyone or anything interact with this product, who or what, and how do they give it something and get something back? An interface is any point where someone, or something, exchanges with the product; it does not have to be a screen. Phases 4, 5 and 6 follow this answer.
- The Domain Expert also brings what is commonly known about the product's field, as a few ranked questions for the user and never as facts. They never fail the phase by themselves; each is answered by the user, "no" and "later" included, before the phase is confirmed.
- `spec.md`: generated with `render`, for reading.
- The gap checker reports no `GAP` and no `ASK USER` line before the stage can be submitted. `ASK USER` points are closed by the user, through the Product Manager (the lead conversation).

## design-direction: UX and Content Guidelines (the interaction and content rules for steps 3 to 8)

Maker: the Head of Design (`design-lead`). Auditors: the Design QA Analyst (`design-auditor`), the UX Researcher (`usability-auditor`), the Domain Expert (`domain-guardian`). Method and file formats: the `design-system` skill.

The rules for interaction and content are set once, here, before any screen is drawn, because tasks and wireframes depend on them. The look is not set here. It is made in the visual design system stage, after the wireframes, when it is known which components the screens use.

| Kind of design | Rules set in | Applied in | Checked by |
| --- | --- | --- | --- |
| Interaction | design-direction: principles per actor and device, plus the system's patterns | tasks (flows, navigation), wireframes (controls, states), prototype (behaviour), build (the running product) | design-lead, usability-auditor |
| Content | design-direction: content guide, glossary terms, the catalog of messages | tasks (area and screen names), wireframes (labels, the wording of every message, sample data) | design-lead, domain-guardian |
| Visual | visual-system: the tokens and components of the system, plus solution-only additions | prototype (visual layer) | design-lead, usability-auditor |
| All three, in code | The same | build | design-lead, code-reviewer |

`design/direction/system/` (this solution's own copy of the rules of the shared design system)
- `begin` puts it there: the rules of the latest published version, or an empty template when the workspace has none yet. The first design direction of a workspace builds version 1 in it. Later directions reuse it and extend it only with what other solutions would reuse.
- `system.json` (version, the name as shown and the tone with their sources, interface languages, changelog), `patterns.md`, `content-guide.md`.
- The name as shown to users and the tone of voice are the user's, from the Brand section of `workshop/profile.md` or the notes. The logo, the colours and the typefaces are not asked for at this stage.
- A copy that differs from every published version is a new version: set `version` to the latest published number plus one and add a changelog line. The orchestrator publishes it to `workshop/design-system/versions/` when the user confirms this stage, and not before. Nobody edits the published versions.

`design/direction/`
- `interaction.md`: interaction principles per human actor and device, from the work context in the spec.
- `content-guide.md`: this solution's content, on top of the shared guide.
- `interface.json`: what the interface of this product is, and the form the three phases that design it take. See "The interface and the three phases that design it" in the workshop rules, and the format in the `design-system` skill. The Head of Design decides it here, from `technology.interface` of the spec, and writes why. The user reads it when they confirm this phase.
- `messages.json`: the catalog. The interface languages of this solution as short codes, from the interface language in the spec, and one entry per system rule that can refuse an action (validation, permission, constraint, policy) and per exception, ids `MSG-01` onward. Each entry says in one plain sentence what the message must tell the person. The wording itself is written at the wireframes stage.
- `system-lock.json`: the pin, the version and digest of the rules this solution is designed against. The orchestrator writes it at submit. Do not write it.

The orchestrator refuses to submit the stage unless `interface.json` says what the interface is and gives, for each of the three phases, a form with its reason or the reason its question does not apply, the rules copy is complete with a version of 1 or more, the name and the tone have a source and no assumption about them is unconfirmed, a changed copy carries the next version number and its changelog line, the catalog names its languages, and every refusing rule and exception has its catalog entry.

When a later published version changes or removes something this solution was designed against, the solution stops and the user decides: adopt it or keep this version. A version that only adds interrupts nothing. The `design-system` skill has the detail.

On a solution that already has confirmed screens from before the design direction existed, derive the direction from those screens: describe the principles and wording they already follow, so that what the user approved stands wherever the rules allow. Report where a screen cannot stand.

## tasks: Task Analysis and Information Architecture (steps 3 and 4)

Maker: the UX Designer (`solution-designer`). Auditors: the Design QA Analyst (`design-auditor`), the UX Researcher (`usability-auditor`), the Head of Design (`design-lead`), the Domain Expert (`domain-guardian`).

`design/tasks.md`
- One task per thing a human actor must accomplish, with id `TK-01` onward, each under its own heading that starts with the id (`## TK-01 Request leave`), because the review page turns every such heading into a card the user flips through: the actor, the goal in the actor's words, what starts it, the steps and decision points, the information needed at each decision, what done looks like, how often it happens, and the workflow steps (`S-`) and exceptions (`EX-`) it covers.
- Every step performed by a human actor belongs to a task. Every exception belongs to the task where it surfaces, with the path the actor takes.
- Tasks ranked by frequency and consequence per actor. The ranking drives everything after.

`design/information-architecture.md`
- The platform restated from the spec with what it means for layout: screen size, input, connectivity.
- The structure of the application: areas, screens, and the navigation between them, named in the user's vocabulary from the glossary and following the content guide. Flows follow the interaction principles of the direction.
- A table mapping every task to its home screen and the number of steps to reach it from the actor's starting point. The most frequent task of each actor is reachable in the fewest steps.
- What each role sees and does not see, from the rules of kind permission.

## wireframes: Wireframing (step 5)

Maker: the UX Designer (`solution-designer`). Auditors: the Design QA Analyst (`design-auditor`), the UX Researcher (`usability-auditor`), the Head of Design (`design-lead`), the Domain Expert (`domain-guardian`).

**The question this phase answers: what does the user meet at each step, what can they do there, and how does the product respond?** The answer takes the form `design/direction/interface.json` names for this product, and the file it names under `open` is the one a person opens first. Whatever the form: every task and every exception path has its place in it; each place says what the user meets, what they can do and what comes back, in every state; every message of the catalog appears where it arises, in its exact wording; and every task and message is named by its id, written out (`TK-01`, `MSG-01`), so the trace finds it. The auditors check that answer, not the format. When `interface.json` says the question does not apply, the phase holds `design/wireframes/does-not-apply.md` with the reason in full, and `messages.json` all the same, because a product with no one to draw for still says something when it refuses.

What follows describes the form for a product people use through screens. It holds in full for such a product, and it is an illustration of the demands above for every other form, not a list of what a phase may be.

`design/wireframes/`: low-fidelity HTML, one file per screen, plain grey boxes and real labels, no visual polish. `index.html` lists every screen grouped by actor and links to it. Every screen has a `<title>` that names it, and plain links lead from one screen of a task to the next: the user clicks through the wireframes on the review page.
- Every task has its screens, each marked with `data-task="TK-01"` on the main element and a visible caption naming the task.
- Each screen shows placement, controls and states: empty, loading, filled, error, and the entity state it displays, using the interaction patterns of the design system. Controls are named plainly and consistently (table, form field, status badge, primary button), because the visual design system stage styles exactly the components these screens use.
- `design/wireframes/messages.json`: the wording of every message of the catalog, one text per message and per interface language, following the content guides and saying what the catalog entry says it must. This file is the one source of every message's words for the prototype, the code and the operator guides. The orchestrator refuses the stage while a message lacks its wording in any language.
- Every exception path has a screen or a visible state on a screen. Every system rule that can refuse an action shows its message, worded exactly as in `messages.json`, marked `data-message="MSG-01"` where it appears.
- `design/wireframes/additions.md`, only if a screen needs an interaction pattern the direction lacks: see "What the direction did not foresee" in the workshop rules. Components need no declaration here: they get their look in the next stage.
- Layout fits the platform and devices in the spec. Labels use the interface language in the spec.
- Sample data is realistic for what the product is for. No lorem ipsum.

## visual-system: Visual Design (the look for steps 6 to 8)

Maker: the Head of Design (`design-lead`). Auditors: the Design QA Analyst (`design-auditor`), the UX Researcher (`usability-auditor`), the Domain Expert (`domain-guardian`). Method and file formats: the `design-system` skill.

The look is made here, after the wireframes and before the prototype, so that it styles the components the tasks and wireframes really use and nothing else. Brand facts about the look (logo, colours, typefaces) are asked for here, not earlier.

**The question this phase answers: how does the product present itself, so that it is clear and consistent?** The answer takes the form `interface.json` names. Whatever the form: every element the confirmed phase 4 uses has one settled way of presenting itself, in every state; the same thing looks or reads the same everywhere; and what matters most stands out. When `interface.json` names a form that is not a page in a browser, `look.json`, `visual.md` and the file named under `open` are required, the preview page is not, and a brand fact that has no place in that form is recorded as `{ "not_used": "<why>" }` in place of a value. When the question does not apply, the phase holds `design/visual/does-not-apply.md` with the reason in full.

What follows describes the form for a product with screens.

`design/visual/visual.md`
- The component inventory, first: a table of every component the confirmed wireframes use, the screens that use it, and where its styling comes from (already in the system, added to the system by this stage, or solution-only). Every control and state on a wireframe maps to a row. Nothing is styled that no screen uses, except what the system already held from earlier solutions.
- The visual direction: how the look is applied in this solution (density, hierarchy, light and dark), and any solution-only additions with the reason they stay out of the shared system. Solution-only tokens in `design/visual/tokens.json`, if any.

`design/visual/system/` (this solution's own copy of the look of the shared design system)
- `begin` puts it there: the look of the latest published version, or an empty template when the workspace has no look yet. The first visual design system stage of a workspace builds the look, from the brand facts the user gave in the Brand section of `workshop/profile.md` or in the notes. Later ones reuse it and add only the components their wireframes use and the system lacks.
- `look.json` (version, the logo, the colours and the typefaces with their sources, changelog), `tokens.json`, `components.md`, `preview/index.html`, and `assets/` for a logo.
- A copy that differs from every published version is a new version, numbered and published as at the design direction. The rules of the system are carried into that version unchanged.
- `design/visual/system-lock.json` is the pin for the look, written by the orchestrator at submit. Do not write it.

The orchestrator refuses to submit the stage unless the look copy is complete with a version of 1 or more, every brand fact of the look has a source and no brand assumption is unconfirmed, and a changed copy carries the next version number and its changelog line.

A component a wireframe uses that follows no interaction pattern of the direction is not styled around: it is upstream to `wireframes` (an undeclared addition) or to `design-direction` (a pattern that is wrong).

On a solution whose look was made in its design direction, before this stage existed, start from that look: check it against the components the wireframes use, and keep what the user approved wherever it serves.

## prototype: UI Design and Prototyping (steps 6, 7 and 8: user interface, prototype, usability test)

Maker: the UI Designer (`ui-designer`). Auditors: the Design QA Analyst (`design-auditor`), the UX Researcher (`usability-auditor`), the Head of Design (`design-lead`), the Domain Expert (`domain-guardian`).

**The question this phase answers: can someone try it before it is built?** The answer takes the form `interface.json` names: something a person, or whoever will exchange with the product, can go through from start to done for every task, exception paths included, with realistic data, before any of it is built. `design/usability-test.md` is required in every form: it says how to try it with the people it is for. When the form is not pages in a browser, `tokens.css` is not generated. When the question does not apply, the phase holds `design/prototype/does-not-apply.md` with the reason in full.

What follows describes the form for a product with screens.

`design/prototype/`: a clickable prototype in plain HTML, CSS and a little JavaScript, no build step, opened by double click. `index.html` is the entry, with a way to choose the actor.
- `design/prototype/tokens.css` is written by `workshop.mjs generate <slug>` from the look of the solution's design system, the solution-only tokens of the visual design system stage and `design/prototype/tokens.json` if the prototype added any. Every screen links it and takes every colour, type size and spacing from it. Nobody edits it, and the orchestrator refuses a prototype whose copy differs.
- The real visual layer: hierarchy, type, colour, components, taken only from the look of the solution's design system (`design/visual/system/`), the solution-only additions of `design/visual/visual.md`, and what `design/prototype/additions.md` declares. Contrast and touch targets meet what the system sets for each device.
- Messages are worded exactly as in `design/wireframes/messages.json`.
- Each task can be walked from start to done with sample data, including its exception paths. State changes are simulated in the page. One file per screen with a `<title>` that names it, nothing fetched from the network: the user clicks through the prototype on the review page and comments on it.
- Screens keep their `data-task` and `data-message` marks.

`design/usability-test.md`
- A test script for real operators: who to test with (one or more people per human actor, and not those who designed the process), and for each actor the tasks to attempt as goals in the actor's own words (no hint about where to click), the starting situation, what success looks like, what to observe, and how to run the session: stay silent, do not help, note where the person hesitates.
- Where the results go: the user brings them back and they are saved, as the user gave them, in `notes/usability-results-<date>.md`. From then on every stage reads them, and each stall a real operator hit is sent upstream to the stage it concerns.

The UX Researcher walks every task as each actor and reports where an operator would stall, and checks the test script. That walk-through is an expert review. It does not replace the test with real operators, which the user runs when they choose, before or during the first limited release. When the user confirms this stage, the Product Manager (the lead conversation) asks whether the test was run, and records the answer in `notes/`.

## architecture: Solution Architecture (step 9)

Maker: the Solution Architect (`architect`). Auditors: the Principal Architect (`architecture-auditor`), the Domain Expert (`domain-guardian`).

`architecture/architecture.md`
- The stack and hosting, taken from the spec or the workshop profile when given, otherwise proposed with reasons and alternatives. What the platform or framework already provides and will be configured, and what will be written.
- Components and how they talk. Integration with existing systems named in the spec.
- For each workflow step: the operation that realizes it, who may call it, which rules it enforces, which record it writes.
- State machines for each lifecycle entity, exactly the transitions of the spec.
- How each exception is realized. How each event is realized: state change, notification or scheduled job.
- Roles and permissions from the actors and the permission rules.
- Where core, config and extensions live in the code. For every extension: its own code folder and tests folder, the points at which the core lets any extension plug in (a registry, hooks, a route table, a folder that is scanned), and how the product behaves when the extension is not there. The core never names an extension.
- Security, backups and data retention from the records.

`architecture/data-model.md`
- Tables or collections for every entity and record, with columns, types, keys, constraints and indexes, each traced to the entity or record id. Config storage.

`architecture/build-plan.json`

```json
{
  "stack": "",
  "code_paths": ["app"],
  "test_paths": ["tests"],
  "project_files": ["package.json", "package-lock.json"],
  "test_command": "",
  "run_command": "",
  "setup_command": "",
  "deploy_guide": "app/DEPLOY.md",
  "release": {
    "what": "In one sentence: what is released, and to whom",
    "answers": {
      "reaches_users": "", "first_use": "", "data_safety": "", "update_and_rollback": "", "when_it_fails": ""
    }
  },
  "tokens_path": "app/styles/tokens.css",
  "messages_path": "app/messages.json",
  "settings_path": "app/settings.json",
  "ignore_paths": [],
  "not_secrets": [
    { "path": "tests/fixtures/test-only.key", "reason": "A key made for the tests, used nowhere else" }
  ],
  "extensions": [
    { "id": "X-01", "code": "app/extensions/carrier-labels", "tests": "tests/extensions/carrier-labels" }
  ],
  "slices": [
    { "id": "SL-01", "name": "", "covers": ["S-01", "R-01", "T-01", "RC-01", "EX-03"], "depends_on": [], "done_when": "" }
  ],
  "not_in_code": [
    { "id": "R-06", "reason": "Why this id is deliberately not realized in code" }
  ]
}
```

- `code_paths` and `test_paths` are folders in the project, outside `workshop/`. Folder names used for generated files (`build`, `dist`, `vendor`, `coverage`, `node_modules` and the like) are not read by the workshop and are refused as code or test paths.
- `project_files` lists every single file outside the code and test folders that the product needs to be installed, tested and started: the package manifest and its lock file, a build or container file at the top of the project. They are locked, saved and exported with the build like the code. **The product is what the plan names and nothing else**: the orchestrator runs the tests, tries an edition and exports from a clean copy that holds only the code folders, the test folders and these files, so a file the product needs and the plan does not name makes the tests fail there. Never list a file that holds a secret, a local settings file, or a folder.
- `not_secrets` is almost always left out. The orchestrator refuses to save, copy or export a file in the product that looks like a secret (a private key, a key store, a credentials file, a token in the text). A file that looks like one and is none, such as a key made only for the tests, is listed here with the reason, and the user is shown the list before every export.
- `extensions` has one entry per extension of the spec: a code folder inside a code path and a tests folder inside a test path, below their top, used by nothing else. Leave the list out when the spec has no extension. An extension that keeps no data of its own says so in its entry, with the reason: `"stores_no_data": "It only prints labels from the core's records"`. Every other extension needs the data-survival test described under "What is built". A slice covers the core or one extension, never a mix, so that each is built and checked on its own. The release guide and the generated files belong to the shared code.
- A slice marked `"as_found": true` exists only in a product that was imported: it records what the code already does, and nothing is built for it. A change moves the ids it touches out of that slice into a slice of their own.
- `setup_command` takes a clean copy of the code to a product that runs: whatever this product needs for that. `deploy_guide` is the path of the release guide, inside a code path. Both are required, because the run ends with a product that is ready to release.
- **`release` says what "ready to release" means for this product.** It depends on the kind of product, so it is decided here and not assumed. `what` says in one sentence what is released and to whom. `answers` answers five questions for this product, each in plain sentences, or as `{ "applies": false, "why": "..." }` when it truly does not apply:
  - `reaches_users`: where do the people who use it get it or reach it, and how does a release get there?
  - `first_use`: what must exist before the first person can use it, and who puts it there?
  - `data_safety`: where does what people put into it live, and how does it survive an update, a mistake, and the loss of the device or the host it is on?
  - `update_and_rollback`: how does a new release replace the one in use, and how is a bad one taken back?
  - `when_it_fails`: how does someone find out that it failed, and where do they look?
  The user reads these on the review page when they confirm the architecture. The build is finished when each answer is true of the product. Required for every product built here; a product that was imported gets it with its first change to the architecture.
- `tokens_path` names the one file in the code that holds the design tokens, inside a code path, ending in `.css` (CSS custom properties, `--color-brand-light`) or `.json`. `messages_path` names the JSON file that holds the wording of every message, by id and language. The orchestrator generates both with `generate`; nobody writes them by hand. `settings_path` names the JSON file that holds the value of every setting of the spec, by its `C-` id; it is required when the spec has settings and the product was not imported. `generate` writes it with the standard values, and the orchestrator writes an edition's own values into a copy made for that edition, so the code reads every setting from this file and from nowhere else. `architecture.md` says how screens read the tokens, how the code looks a message up by its id, and how it reads a setting.
- `ignore_paths` lists folders inside the code or test paths that running the tests or the solution writes to (reports, uploads, a local database file). They are left out of the build lock. Keep the list short. Left out without listing: local settings files (`.env` and its variants, not the documented example), logs, local database files, the usual cache folders, and a folder named `build`, `dist`, `vendor` or `coverage` at the top of a code or test path.
- No code or test path may lie inside, or hold, a path of another solution in the same workspace. The orchestrator refuses such a plan.
- One slice, normally the last, owns being ready to release. `architecture.md` says in full what the five answers of `release` say in short, and how settings and secrets are supplied.
- Slices are thin and vertical: each delivers something an actor can do, end to end. The first slice carries the main entity through its normal lifecycle.
- **Each slice is one sprint of the build**, run in the order they are listed: built, checked by the QA Engineer and the Senior Software Engineer, and shown to the user before the next begins. So list them in the order they can be built (a slice comes after everything in its `depends_on`), give each a `name` the user will understand, and write `done_when` as what a person can do with the product once the slice is in. Slice ids are `SL-01` onward. A handful of slices of similar size serves better than one large one or twenty tiny ones.
- Every step, rule, transition, record and exception is covered by a slice, or listed in `not_in_code` with a reason the user will see at confirmation. Rules enforced only by people are the usual case.

## build: Development and Testing (step 10)

Maker: the Software Engineer (`builder`). Sprint checkers: the QA Engineer (`tester`), the Senior Software Engineer (`code-reviewer`). Auditors of the whole product: the QA Engineer, the Senior Software Engineer, the UX Researcher (`usability-auditor`), the Head of Design (`design-lead`), the Domain Expert (`domain-guardian`).

### In sprints

The build runs in sprints, one per slice of the confirmed build plan, in the plan's order. One sprint:

1. The Software Engineer builds the slice: everything in its `covers` list and nothing else, with its own tests, and saves its sprint report as `reports/build/sprints/<slice>/builder-r<round>.md`. The "For the user" section of that report says what works now and how to try it.
2. The Product Manager (the lead conversation) hands the slice in with `sprint <slug> submit`. The orchestrator refuses without code, without the sprint report, or with generated files that differ from what `generate` writes.
3. The QA Engineer and the Senior Software Engineer each check the slice, independently and in parallel, and save their reports as `reports/build/sprints/<slice>/<agent>-r<round>.md`. The first heading names the slice: `# Build sprint SL-01 audit by tester, round 1`. Each is recorded with `sprint <slug> check`.
4. A fail is fixed by the Software Engineer before any other slice is touched, and both check the fix in a new round. Nothing is carried from a failed round. An upstream verdict reopens the earlier stage, as in any audit.
5. When both pass, the orchestrator writes the review page of the build again and the user gets a short note: what works now and how to try it. The note asks for nothing, and the next sprint starts by itself.

A sprint passes only when what its slice covers is in the code and in tests, and the QA Engineer's proof holds a passing test for every system rule, transition and exception the slice covers. The QA Engineer runs every test at every sprint, those of earlier slices included: a slice that breaks an earlier one fails.

After the last sprint the build is handed to all five auditors with `submit <slug> build`, and each checks the whole product once. Then the user confirms. The orchestrator refuses to hand the build in while a sprint has not passed.

A build that is reworked or reopened for a defect keeps the sprints it passed: the Software Engineer makes the change and the whole product is audited again. A new run of the build after an earlier stage changed runs every sprint again.

### What is built

- Code in `code_paths`, tests in `test_paths`, from the confirmed architecture. Nothing the spec does not ask for.
- Every system rule, transition and exception is named by id in the code where it is enforced and in a test that proves it. The orchestrator refuses a sprint pass and a build pass otherwise.
- The screens follow the confirmed prototype and the solution's design system. `workshop.mjs generate <slug>` writes the tokens to `tokens_path` and the message wording to `messages_path`. No screen hard-codes a colour, type size or spacing, and no message is typed into the code: the code reads it from the messages file by its `MSG-` id. The orchestrator refuses a sprint or a build whose two files differ from what it generates.
- Every message id is used in the code where its rule or exception is enforced. The orchestrator refuses a build pass while a message id appears nowhere in the code outside the generated file, unless everything the message covers is listed under `not_in_code`. The Head of Design checks the screens against the prototype and the system.
- **An extension keeps its data.** Switching an extension off hides it and never deletes what it stored. For every extension that keeps data, a test in that extension's tests folder proves it, with exactly this title: `<X-id> keeps its data when it is switched off and on again` (for example `X-01 keeps its data when it is switched off and on again`). It stores something through the extension, runs the product without the extension, runs it with the extension again, and finds what it stored. The orchestrator refuses the build without it, unless the plan says the extension stores no data.
- **No secret in the product.** A password, key or token is read from the local settings, which are never saved, copied or exported, and the release guide names it. The orchestrator refuses a sprint, a build, a trial copy and an export that hold a file which looks like a secret.
- The tests run with `test_command` and pass, in the project and in a clean copy that holds only what the plan names. A short `README` in the code says how to run the solution, and is true after every sprint.
- **Ready to release.** The build is not finished when the code works on the Software Engineer's machine. It is finished when someone who was not there can release it from what is written, and each of the five answers of the plan's `release` is true of the product. That takes:
  - the release guide at `deploy_guide`: every step from a clean copy to the product in the hands of the people the plan's `release.what` names, by the way `reaches_users` says; what must exist before first use and how it gets there; how a new release replaces the one in use and how a bad one is taken back;
  - every setting documented with a safe example, and no real secret in the code;
  - what people put into the product kept as `data_safety` says, through an update and through the loss it names, described and tried;
  - `setup_command` working from a clean copy;
  - no output meant for the people who build it left on, and a failure noticed where `when_it_fails` says;
  - for an answer the plan marks as not applying, nothing, and the guide says so in a line.
  What this comes to differs from one product to the next, and the plan's answers decide it: a product that runs on a host needs that host described, one that people install needs the thing they install, one that keeps data in one place needs that place created and backed up. None of these is asked of a product whose answers do not call for it.
  The orchestrator refuses to hand in a build without its release guide. The QA Engineer proves the setup from a clean copy, and each answer of `release` against the product.

### How it is proven

The QA Engineer writes and runs tests derived from the spec, not from the Software Engineer's code: every system rule in both directions (allowed and refused), every transition and every forbidden transition, every exception path, every permission. The QA Engineer's tests live in a folder named `spec-tests/` inside a test path. That folder is the QA Engineer's alone and stays in the project as the regression suite. It is open to the QA Engineer while a sprint is checked and while the build is audited, and locked with the build at confirmation.

The QA Engineer also writes `reports/build/proof.json`, the record of its run, after every sprint round and every round of the whole product: the command, the counts, and for every system rule, transition and exception proven so far the test file and test title that prove it. The orchestrator refuses the QA Engineer's pass without it, with a file that does not name the hand-in it proves (`"hand_in"`, the fingerprint the orchestrator gives at every hand-in), with a failure counted in it, or with an id whose named test file does not hold it. For every product the orchestrator also runs the setup and the tests itself (`prove`), in a clean copy that holds only what the build plan names, and the QA Engineer's pass on the whole product is recorded only with that run. The user reads it on the review page, rule by rule.

Until this stage every edge case was checked on paper, by auditors reading and walking. From here on each one is proven by a test that runs.

The UX Researcher starts the finished product and walks every task of every actor through its real interface, as an operator would, and holds it against the confirmed prototype and against the results of any test with real users. Screenshots of the main screens, when it could take them, go in `reports/build/screens/` and are shown on the review page.

When a confirmed build is reopened, the confirmed release stays in `locks/build/files/`. The new build reaches it by migrations, and the QA Engineer proves the upgrade on a database the old release made.

## rollout: Rollout and Adoption (steps 11, 12 and 13: first limited release, close watch, release to everyone)

Maker: the Launch Manager (`rollout-planner`). Auditors: the Release Manager (`release-auditor`), the Head of Design (`design-lead`), the Domain Expert (`domain-guardian`). The workshop prepares the rollout. The user carries it out.

The phase has three steps for every product: a **first limited release**, a **close watch** while it settles, and the **release to everyone**. What goes into each follows from who the users are, which the spec says: how many they are, whether they are known by name, whether they can be reached and asked, whether they chose the product or were given it, and what it costs them when it fails. The Launch Manager says at the top of the plan who the users are, in those terms, and sizes every part to that. Nothing below is skipped, and nothing is invented to fill a page.

`rollout/rollout-plan.md`
- The release checklist, first: every step from the confirmed build to the product in its users' hands, in order, taken from the release guide. Each step is marked ready, or the user's own to do: whatever opens an account, spends money, puts the product where people reach it, and the decision itself. The workshop does none of those.
- The first limited release: who gets the product first and why that group proves the most with the least risk (for a product with one user, that person for a first period of real use), what must be true before it starts, what they start with (data, accounts, an installed copy: whatever this product needs), how they learn to use it, and how work goes on, and what happens to what they entered, if it must be stopped.
- How each success measure of the goal and each outcome measure will be read during the first limited release, with its starting value to collect before it begins.

`rollout/guides/<actor-name>.md`
- Help for the people who use the product: one guide per human actor, with the actor id in its title, written from that actor's ranked tasks. It holds what that actor needs in order to use the product without asking anyone: the most frequent tasks first, each task (by `TK-` id) with its exceptions, and what each refusal message means and what to do (by `MSG-` id, quoted from `design/wireframes/messages.json`). Its length and form follow the users: a page for someone who uses a small product alone, more where many people are trained.
- In the interface language, following the content guides. Everything the user meets is named exactly as the build shows it.
- The orchestrator refuses to submit the rollout while a human actor has no guide. The Head of Design audits the wording and the references to the product; the Release Manager audits coverage.

`rollout/hypercare.md`
- The close watch: for how long, who watches and who helps, how a user says that something is wrong and how fast each kind of problem is answered (where users cannot be reached or asked, how problems are noticed without them), how often what came in is reviewed, and what ends the period.
- A learning log template: each learning in the words of the person who had it, with where and when it was seen. The user brings the log to `/atelier:build`, where each learning is sorted (core, setting, extension, usability problem or defect) and becomes a change.

`rollout/full-deployment.md`
- What the first limited release must have shown before the product is released to everyone, the order in which the others get it, and who helps them afterwards.
- When the product is meant for more than one group: what someone new is asked about how they work, which settings they must give a value, which extensions exist for them to choose from, each named with what it adds, and which editions exist already.
