# What each stage produces

All paths are inside the solution folder `factory/<slug>/` unless stated. A stage is complete when its files exist, say what this page asks, and trace to the spec.

## spec (steps 1 and 2: process research, user research)

Maker: spec-writer. Method: the `process-spec` skill.

- `spec.json`: the product goal, the eight-part process model, the technology decisions, assumptions, open questions, glossary.
- `spec.md`: generated with `render`, for reading.
- The gap checker reports no `GAP` and no `ASK USER` line before the stage can be submitted. `ASK USER` points are closed by the user, through the lead conversation.

## design-direction (the rules for steps 3 to 8)

Maker: design-lead. Auditors: usability-auditor, domain-guardian. Method and file formats: the `design-system` skill.

The rules for all three kinds of design are set once, here, before any screen is drawn. The later design stages apply them layer by layer, and the design lead audits each layer.

| Kind of design | Rules set here | Applied in | Checked by |
| --- | --- | --- | --- |
| Interaction | Principles per actor and device, plus the system's patterns | tasks (flows, navigation), wireframes (controls, states), prototype (behaviour) | design-lead, usability-auditor |
| Content | Content guide, glossary terms, message catalog | tasks (area and screen names), wireframes (labels, messages, sample data) | design-lead, domain-guardian |
| Visual | Pinned tokens and components, plus solution-only additions | prototype (visual layer) | design-lead, usability-auditor |
| All three, in code | The same | build | design-lead, code-reviewer |

`factory/design-system/` (shared by every solution, outside the solution folder)
- Version 1 is built in the first design direction of a workspace, from the brand facts the user gave in the Brand section of `factory/profile.md` or in the notes. Later directions reuse it and extend it only with what other solutions would reuse, raising the version and adding a changelog line.
- `system.json` (version, brand facts with their sources, interface languages, changelog), `tokens.json`, `components.md`, `patterns.md`, `content-guide.md`, `preview/index.html`.

`design/direction/`
- `interaction.md`: interaction principles per human actor and device, from the work context in the spec.
- `visual.md`: how the system is applied here, and any solution-only additions with the reason they stay out of the shared system. Solution-only tokens in `tokens.json`, if any.
- `content-guide.md`: this solution's content, on top of the shared guide.
- `messages.json`: one message per system rule that can refuse an action (validation, permission, constraint, policy) and per exception, in every interface language, ids `MSG-01` onward.
- `system-lock.json`: the version and digest of the shared system this solution is designed against, from `factory.mjs system`.

The orchestrator refuses to submit the stage unless the shared system is complete with a version of 1 or more, every brand fact has a source and no brand assumption is unconfirmed, the pin matches the system as it stands, the version was raised if the contents changed, and every refusing rule and exception has a message.

When the shared system changes later, every solution pinned to the older version stops at this stage until the user decides to adopt the new version (reopen this stage) or keep the pin.

## tasks (steps 3 and 4: task analysis, information architecture)

Maker: solution-designer. Auditors: design-auditor, design-lead, domain-guardian.

`design/tasks.md`
- One task per thing a human actor must accomplish, with id `TK-01` onward: the actor, the goal in the actor's words, what starts it, the steps and decision points, the information needed at each decision, what done looks like, how often it happens, and the workflow steps (`S-`) and exceptions (`EX-`) it covers.
- Every step performed by a human actor belongs to a task. Every exception belongs to the task where it surfaces, with the path the actor takes.
- Tasks ranked by frequency and consequence per actor. The ranking drives everything after.

`design/information-architecture.md`
- The platform restated from the spec with what it means for layout: screen size, input, connectivity.
- The structure of the application: areas, screens, and the navigation between them, named in the business's vocabulary from the glossary and following the content guide. Flows follow the interaction principles of the direction.
- A table mapping every task to its home screen and the number of steps to reach it from the actor's starting point. The most frequent task of each actor is reachable in the fewest steps.
- What each role sees and does not see, from the rules of kind permission.

## wireframes (step 5)

Maker: solution-designer. Auditors: design-auditor, usability-auditor, design-lead, domain-guardian.

`design/wireframes/`: low-fidelity HTML, one file per screen, plain grey boxes and real labels, no visual polish. `index.html` lists every screen grouped by actor and links to it.
- Every task has its screens, each marked with `data-task="TK-01"` on the main element and a visible caption naming the task.
- Each screen shows placement, controls and states: empty, loading, filled, error, and the entity state it displays, using the interaction patterns of the design system.
- Every exception path has a screen or a visible state on a screen. Every system rule that can refuse an action shows its message from `design/direction/messages.json`, word for word, marked `data-message="MSG-01"` where it appears.
- Layout fits the platform and devices in the spec. Labels use the interface language in the spec.
- Sample data is realistic for the business. No lorem ipsum.

## prototype (steps 6, 7 and 8: user interface, prototype, usability test)

Maker: solution-designer. Auditors: design-auditor, usability-auditor, design-lead, domain-guardian.

`design/prototype/`: a clickable prototype in plain HTML, CSS and a little JavaScript, no build step, opened by double click. `index.html` is the entry, with a way to choose the actor.
- The real visual layer: hierarchy, type, colour, components, taken only from the pinned design system and the solution-only additions of the direction. Contrast and touch targets meet what the system sets for each device.
- Each task can be walked from start to done with sample data, including its exception paths. State changes are simulated in the page.
- Screens keep their `data-task` and `data-message` marks.

`design/usability-test.md`
- A test script for real operators: for each actor, the tasks to attempt in the actor's words (no hints about where to click), the starting situation, what success looks like, what to observe, and a results table to fill in.
- A section "Findings from real operators", empty until the user brings results back. When they do, findings are recorded here and sent upstream to the stage they concern.

The usability-auditor walks every task as each actor and reports where an operator would stall. That walk-through is an expert review. It does not replace the test with real operators, which the user runs when they choose, before or during selective deployment.

## architecture (step 9)

Maker: architect.

`architecture/architecture.md`
- The stack and hosting, taken from the spec or the factory profile when given, otherwise proposed with reasons and alternatives. What the platform or framework already provides and will be configured, and what will be written.
- Components and how they talk. Integration with existing systems named in the spec.
- For each workflow step: the operation that realizes it, who may call it, which rules it enforces, which record it writes.
- State machines for each lifecycle entity, exactly the transitions of the spec.
- How each exception is realized. How each event is realized: state change, notification or scheduled job.
- Roles and permissions from the actors and the permission rules.
- Where core, config and extension live in the code so that an extension can be left out.
- Security, backups and data retention from the records.

`architecture/data-model.md`
- Tables or collections for every entity and record, with columns, types, keys, constraints and indexes, each traced to the entity or record id. Config storage.

`architecture/build-plan.json`

```json
{
  "stack": "",
  "code_paths": ["app"],
  "test_paths": ["tests"],
  "test_command": "",
  "run_command": "",
  "setup_command": "",
  "deploy_guide": "app/DEPLOY.md",
  "tokens_path": "app/styles/tokens.css",
  "ignore_paths": [],
  "slices": [
    { "id": "SL-01", "name": "", "covers": ["S-01", "R-01", "T-01", "RC-01", "EX-03"], "depends_on": [], "done_when": "" }
  ],
  "not_in_code": [
    { "id": "R-06", "reason": "Why this id is deliberately not realized in code" }
  ]
}
```

- `code_paths` and `test_paths` are folders in the project, outside `factory/`. Folder names used for generated files (`build`, `dist`, `vendor`, `coverage`, `node_modules` and the like) are not read by the factory and are refused as code or test paths.
- `setup_command` takes a clean copy of the code to a running instance: install, configure, create the database, load reference data. `deploy_guide` is the path of the deployment guide, inside a code path. Both are required, because the run ends with a product that is ready to deploy.
- `tokens_path` names the one file in the code that holds the design tokens of the pinned design system, inside a code path. Screens take every colour, type size and spacing from it. `architecture.md` says where the message catalog lives in the code.
- `ignore_paths` lists folders inside the code or test paths that running the tests or the solution writes to (reports, uploads, a local database file). They are left out of the build lock. Keep the list short.
- One slice, normally the last, owns deployment readiness. `architecture.md` says where the solution runs, how a release gets there, how settings and secrets are supplied, how the database is migrated and how backups are taken and restored.
- Slices are thin and vertical: each delivers something an actor can do, end to end. The first slice carries the main entity through its normal lifecycle.
- Every step, rule, transition, record and exception is covered by a slice, or listed in `not_in_code` with a reason the user will see at confirmation. Rules enforced only by people are the usual case.

## build (step 10)

Maker: builder. Auditors: tester, code-reviewer, design-lead, domain-guardian.

- Code in `code_paths`, tests in `test_paths`, built slice by slice in dependency order from the confirmed architecture. Nothing the spec does not ask for.
- Every system rule, transition and exception is named by id in the code where it is enforced and in a test that proves it. The orchestrator refuses a build pass otherwise.
- The screens follow the confirmed prototype and the pinned design system. The tokens live in the file at `tokens_path`, and no screen hard-codes a colour, type size or spacing.
- Every message of `design/direction/messages.json` is in the code, worded as the catalog says, with its `MSG-` id beside it. The orchestrator refuses a build pass while a message id is missing from the code, unless everything the message covers is listed under `not_in_code`. The design lead checks the screens against the prototype and the system.
- The tests run with `test_command` and pass. A short `README` in the code says how to run the solution.
- **Ready to deploy.** The build is not finished when the code works on the builder's machine. It is finished when someone who was not there can put it on its real hosting. That takes:
  - the deployment guide at `deploy_guide`: requirements of the server, every step from a clean copy to a running system on the hosting chosen in the architecture, how to update to a new release, how to roll one back;
  - every setting documented with a safe example (an `.env.example` or the stack's equivalent), and no real secret in the code;
  - the database created by migrations that run in order on an empty database, plus a documented command for reference data and for the first administrator;
  - `setup_command` working from a clean copy;
  - production mode: no debug output, errors logged where the system's operator finds them;
  - backup and restore of the data, described and tried.
  The orchestrator refuses to submit a build without its deployment guide. The tester proves the setup from a clean copy.

The tester writes and runs tests derived from the spec, not from the builder's code: every system rule in both directions (allowed and refused), every transition and every forbidden transition, every exception path, every permission. The tester's tests live in a folder named `spec-tests/` inside a test path. That folder is the tester's alone, stays in the project as the regression suite, and is left out of the build lock.

## rollout (steps 11, 12 and 13: selective deployment, hypercare, full deployment)

Maker: rollout-planner. Auditors: release-auditor, design-lead, domain-guardian. The factory prepares the rollout. The user carries it out.

`rollout/rollout-plan.md`
- The go-live checklist, first: every step from the confirmed build to a running system on the real hosting, in order, taken from the deployment guide. Each step is marked ready, or the user's own to do (an account to open, a domain, a credential, a payment, a decision). The factory deploys nothing to real hosting itself.
- Selective deployment: the limited scope proposed for going live with real operators doing real work (which site, team, shift or product line, and why), entry conditions, data to load, the accounts and roles to create, training per actor from the tasks, the fallback if it must be stopped.
- How each success measure of the goal and each outcome measure will be read during the pilot, with its starting value to collect before go-live.

`rollout/guides/<actor-name>.md`
- One operator guide per human actor, with the actor id in its title, written from that actor's ranked tasks: a one-page quick reference for the most frequent tasks, a step-by-step for each task (by `TK-` id) and its exceptions, and what each refusal message means and what to do (by `MSG-` id).
- In the interface language, following the content guides. Screens, buttons and messages are named exactly as the build shows them.
- Training per actor uses these guides. The orchestrator refuses to submit the rollout while a human actor has no guide. The design lead audits the wording and screen references; the release auditor audits coverage.

`rollout/hypercare.md`
- The intensive support period: who is on the floor and when, how operators report a problem, how fast each kind of problem is answered, the daily review, and exit criteria.
- A learning log template: each learning with its product class where it changes the product (core, config or extension), or marked as a usability problem or a defect, and the stage it touches.

`rollout/full-deployment.md`
- The conditions that the selective deployment must have proven before committing everywhere, the order of the wider rollout, and the support model after it.
- The productization loop: what from this solution is reusable in the next implementation, to be copied into the catalog in `factory/profile.md` once proven.
