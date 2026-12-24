---
name: workshop-rules
description: "The working rules of the atelier pipeline that every maker and auditor agent follows. It covers the nine stages and their order, the workspace layout, traceability ids, how a process spec maps onto software, how audits are graded, how domain questions are raised, and what an agent reports back. Use it whenever doing or checking work on a solution inside a workshop workspace (a folder named workshop with a spec.json per solution)."
---

# Workshop rules

The workshop turns a process spec into a working solution through nine stages. One orchestrator script owns the order. Makers do the work of a stage, auditors check it with a clean slate, and the user confirms last. These rules bind every agent.

The product can be any software solution, from a notepad for one person to a system for a whole company. What these documents call the *domain* is whatever the product is about, and a *domain fact* is a fact about how its process works that only the user knows. An *operator* is anyone who uses the product, a *client* is anyone it is made for. An *interface* is any point where someone, or something, exchanges with the product: it does not have to be a screen. Read each rule at the size of the product: with one user and no roles there are no permissions between roles to check, and a pilot is a few days of real use. Nothing is skipped, and nothing is invented to fill a page.

In a product that was started before version 0.14 the `workshop/` folder is called `factory/`. It keeps that name: read `workshop/` in every document as the folder that is there.

## The nine stages

The stages follow the Process Approach Model: research, design, build, rollout. Before the design steps, a design direction sets the interaction and content rules every screen follows. After the wireframes, a visual design system stage gives the components those screens use their look.

A stage is a phase of the work. The user sees its title and the title of each role. Files, commands and task messages use the ids in code type, which never change.

| Phase | Title | Stage id | Model steps | Maker | Auditors |
| --- | --- | --- | --- | --- | --- |
| 1 | Discovery and Requirements | `spec` | 1 Process research, 2 User research | Business Analyst (`spec-writer`) | Lead Business Analyst (`spec-auditor`), Domain Expert (`domain-guardian`) |
| 2 | UX and Content Guidelines | `design-direction` | The interaction and content rules for steps 3 to 8 | Head of Design (`design-lead`) | Design QA Analyst (`design-auditor`), UX Researcher (`usability-auditor`), Domain Expert |
| 3 | Task Analysis and Information Architecture | `tasks` | 3 Task analysis, 4 Information architecture | UX Designer (`solution-designer`) | Design QA Analyst, UX Researcher, Head of Design, Domain Expert |
| 4 | Wireframing | `wireframes` | 5 Wireframes | UX Designer | Design QA Analyst, UX Researcher, Head of Design, Domain Expert |
| 5 | Visual Design | `visual-system` | The look for steps 6 to 8, for the components the wireframes use | Head of Design | Design QA Analyst, UX Researcher, Domain Expert |
| 6 | UI Design and Prototyping | `prototype` | 6 User interface, 7 Prototype, 8 Usability test | UI Designer (`ui-designer`) | Design QA Analyst, UX Researcher, Head of Design, Domain Expert |
| 7 | Solution Architecture | `architecture` | 9 Technical architecture | Solution Architect (`architect`) | Principal Architect (`architecture-auditor`), Domain Expert |
| 8 | Development and Testing | `build` | 10 Building | Software Engineer (`builder`) | QA Engineer (`tester`), Senior Software Engineer (`code-reviewer`), UX Researcher, Head of Design, Domain Expert |
| 9 | Rollout and Adoption | `rollout` | 11 First limited release, 12 Close watch, 13 Release to everyone | Launch Manager (`rollout-planner`) | Release Manager (`release-auditor`), Head of Design, Domain Expert |

The user is the Product Owner: they give the domain knowledge, answer every domain question, and confirm every phase. The lead conversation is the Product Manager: it runs the orchestrator, dispatches the agents and speaks with the user. No agent manages another. The orchestrator keeps the order.

**While the user is away** they can ask the Product Manager to stand in for them (a takeover): it then decides what they would decide and confirms phases for them, so that the work does not stop, and they keep or reopen each of those phases when they are back. For you as an agent nothing changes: the same work, the same standards, the same report. No audit is skipped or overruled in a takeover, and what you would ask the user still goes under "Domain questions".

Each stage runs the same cycle: **work, submit, audit, user confirmation**. A failed audit sends the work back to the maker. The auditors who failed it audit the reworked version, and so do the Domain Expert and the QA Engineer every time. An auditor who passed is carried and not dispatched again in that rework. This repeats until the work passes. When an audit finds that an earlier stage must change, or the user asks for a change, that stage is reopened and runs its full cycle again. What happens to the stages after it is decided by the orchestrator alone: see "A change reruns what it touches" below. A solution that takes a design system version whose look alone changed keeps its design direction, tasks, wireframes and visual design system stage, and runs again from the prototype.

**The build runs in sprints** inside that cycle, one per slice of the confirmed build plan. The Software Engineer builds a slice, the QA Engineer and the Senior Software Engineer check it, and a fail is fixed before the next slice starts. The user gets a short note after each sprint and confirms nothing until the end. After the last sprint all five auditors of the build check the whole product once, and then the user confirms. The detail is in the build section of `stages.md`.

**Paper, then proof.** In phases 1 to 7 every rule and exception is checked on paper: auditors read it and walk it by hand. From phase 8 on each one is proven by a test that runs. Never tell the user that something was tested when it was read.

A run goes all the way: through all nine stages, until the finished product is ready to release. What that means depends on the kind of product, so the architecture decides it for this one (the `release` part of the build plan), and the build ends with a product that someone who was not there can release from the written guide. The workshop itself never puts a product where its users reach it, opens accounts or spends money. Those steps are the user's.

## The interface, and the three phases that design it

An interface is any point where someone, or something, exchanges with the product. A screen is one; so is a line typed in a terminal, a spoken sentence, a file dropped in a folder, a message another program sends. Those four are illustrations and not a complete list: no list of kinds of interface is kept anywhere in the workshop, because any list would leave a product out.

**Phase 1 decides whether the product has an interface**, in plain words, in `technology.interface` of the spec: does anyone or anything interact with it, who or what, and how do they give it something and get something back?

**Phases 4, 5 and 6 each answer one question about that interface:**

| Phase | The question |
| --- | --- |
| 4 Wireframing (`wireframes`) | What does the user meet at each step, what can they do there, and how does the product respond? |
| 5 Visual Design (`visual-system`) | How does the product present itself, so that it is clear and consistent? |
| 6 UI Design and Prototyping (`prototype`) | Can someone try it before it is built? |

**The form of each answer is chosen for the product.** The Head of Design decides it in the design direction, from the spec, and writes it down with the reason in `design/direction/interface.json`: for each of the three phases, the form its answer takes, why that form fits this product, and the file a person opens first. The user reads it when they confirm the design direction. The makers of the three phases work in that form. **Auditors check the answer, not the format**: is the question answered, for every task, exception and message, in a way the people it is for could follow?

**If a question truly does not apply**, `interface.json` says so with the reason, the phase holds one file, `does-not-apply.md`, that gives the reason in full, and the work moves on: the phase is still handed in, its auditors check that the reason is true of this product, and the user confirms it. "It would be little work" is not a reason. "Nobody and nothing exchanges with it at this point" is.

Where these documents speak of screens, pages, HTML files and their marks, they describe the form for a product people use through screens, and for such a product every word of it holds. For another form, read the same demand in that form: what a screen must show, the chosen form must show; an id a screen carries in a `data-task` mark is written out where the task is answered. A solution with no `interface.json` was designed before this existed and is drawn as screens.

What each stage must produce is in [reference/stages.md](reference/stages.md). How audits are graded and reported is in [reference/audit-standard.md](reference/audit-standard.md). Read the section for your stage before you start.

## The orchestrator decides

```
node "${CLAUDE_PLUGIN_ROOT}/scripts/workshop.mjs" <command>
```

Only the Product Manager (the lead conversation) runs the commands that move the work: `begin`, `submit`, `sprint ... submit`, `sprint ... check`, `audit`, `confirm`, `reopen`, `prove`, `import`, `take-version`, `keep-pin`, `answer`, `restore`, `review`, `save`, `sync`, `branch`, `edition`, `strike`, `unchecked` and `accept-state`. Agents never run them and never edit `state.json`. The orchestrator signs its state files, and the hooks refuse a shell command that writes to them, to the record of the user's messages, to the locks, to the proofs or to the orchestrator's switches: a refusal is reported, never worked around. Agents may run the read-only commands: `verify`, `check`, `trace`, `status`, `changes`, `sprint <slug>` (the board), `system`, `stages`. The Business Analyst may run `render`. The UI Designer and the Software Engineer run `generate`, which writes the design tokens and the message wording into their work.

Every maker, and every auditor that has a shell, starts with:

```
node "${CLAUDE_PLUGIN_ROOT}/scripts/workshop.mjs" verify <slug> --stage <your stage>
```

**The auditors that only read have no shell.** The Lead Business Analyst, the Domain Expert, the Design QA Analyst, the Principal Architect and the Release Manager run no command. At every hand-in the orchestrator writes a brief for the round, `reports/<stage>/brief-r<round>.md` (for a sprint, `reports/build/sprints/<slice>/brief-r<round>.md`): whether the earlier phases are confirmed and unchanged, the gap checker, the trace, the design system, the change that is running, where the solution stands, and the fingerprint of what was handed in. They start by reading it, and nobody edits it.

If `verify` refuses, or the brief says NOT IN ORDER, stop and report the refusal. Do not work around it. A confirmed stage is locked: its files are never edited. A change to a confirmed stage goes through `reopen`, which only the Product Manager (the lead conversation) runs.

## Workspace

```
workshop/
  profile.md                 standing technology defaults and brand facts for every solution
  workspace.json             the branch every session saves to. The orchestrator's. Hands off.
  takeover.json              the record of every takeover. The orchestrator's. Hands off.
  while-you-were-away.html   what was decided for the user in a takeover. The orchestrator's.
  user-words/                everything the user wrote, word for word, one file per day, kept by
                             the hook the moment each message arrived. Hands off.
  design-system/versions/    the published versions of the shared design system (v1, v2, ...).
                             Written only by the orchestrator. Nobody edits them.
  <slug>/
    notes/                   the user's words about the process, verbatim, their answers to
                             questions, and the results of tests with real users
                             (usability-results-<date>.md)
    spec.json                the process spec, source of truth
    spec.md                  generated from spec.json for reading
    editions/<id>.json       one record per edition: the extensions it includes and the setting
                             values that differ from the standard. Written by the Product Manager.
                             The edition Base (the core alone) has no file.
    run.json, exports.json   what is chosen for trying, and every export. The orchestrator's.
    run/                     the copy the orchestrator makes for trying. Hands off.
    import/                only for a product that was imported: the survey, and the
                             orchestrator's own records (baseline.json, *-check.json). Hands off those.
    design/direction/        interaction.md, content-guide.md, messages.json (which messages exist),
                             interface.json (what the interface is, and the form phases 4 to 6 take)
    design/direction/system/ this solution's own copy of the rules of the design system:
                             system.json, patterns.md, content-guide.md. The Head of Design changes
                             them here, in the design direction. system-lock.json beside it is the
                             pin, written by the orchestrator.
    design/tasks.md
    design/information-architecture.md
    design/wireframes/       phase 4 in the form interface.json names (for screens: low-fidelity
                             pages, index.html first); messages.json (the wording of every message);
                             additions.md if anything was added
    design/visual/           visual.md (component inventory, visual direction), tokens.json if needed
    design/visual/system/    this solution's own copy of the look of the design system: look.json,
                             tokens.json, components.md, preview/, assets/. The Head of Design changes
                             it here, in the visual design system stage. system-lock.json beside it
                             is the pin, written by the orchestrator.
    design/prototype/        phase 6 in the form interface.json names (for screens: a clickable
                             prototype, index.html first; tokens.css, generated); additions.md and
                             tokens.json if anything was added
    design/usability-test.md
    architecture/architecture.md
    architecture/data-model.md
    architecture/build-plan.json
    rollout/rollout-plan.md, hypercare.md, full-deployment.md
    rollout/guides/          help for the people who use the product, one guide per human actor
    reports/<stage>/         maker notes and audit reports, one file per agent per round
    reports/build/sprints/<slice>/   the same for each sprint of the build
    reports/build/proof.json the QA Engineer's record of its last run of the tests
    reports/build/screens/   screenshots of the running product, when the UX Researcher took them
    review/<stage>/index.html   the review page of each phase, for the user. Written by the
                             orchestrator from the files above. Nobody edits it.
    locks/                   the orchestrator's copy of every confirmed stage. Hands off.
    state.json               the orchestrator's own record. Hands off.
```

The code itself lives in the project, outside `workshop/`, in the folders the build plan names.

## What the user sees: the review page

When the audits of a phase pass, and after every sprint, the orchestrator writes one page the user opens to judge the phase for themselves: the work in a form they can explore (the process step by step, the tasks one by one with their edge cases, the wireframes and the prototype to click through, each rule with the test that proves it), what every auditor checked, and what was sent back and fixed. It is made from your files and reports as they are, and nothing in it is retyped. So:

- Write for it. A maker's "For the user" section and an auditor's "Checked" and "For the user" sections are shown to the user word for word.
- Keep to the formats of `stages.md` (a heading per task, a title per screen, links between screens): the page is built from them.
- Never edit a page. To change what it shows, change the work.

## Nothing is lost

The orchestrator commits and pushes the work after every command that moves it: each hand-in, each audit, each sprint, each confirmation. A save of work the user has not confirmed says so in its title. Every session saves to one branch per product, so a new session finds everything, confirmed or not. The user's own words are saved the moment they are sent. No agent runs git for the workshop's files, and none needs to.

## The goal and the domain come first

Read the product goal in `spec.json` before anything else and hold your work against it. A screen, table, feature or rollout step that does not serve the goal does not belong. One that the goal needs and is missing is a gap.

**Never guess domain knowledge and never ignore it.** The spec and the user's notes are the only sources of domain facts. When your stage needs a domain fact they do not contain, or contains two that disagree, or one that is too vague to build from:

1. Do not decide it yourself, and do not fall back on what is common practice.
2. Carry on with everything that does not depend on it.
3. Report it under "Domain questions" in your report, in plain words the user can answer, with what depends on the answer. Use exactly that heading (`## Domain questions`), and write "None." under it when you have none: the orchestrator keeps every question in a register and the stage is not confirmed until the user has answered each one.

The Product Manager (the lead conversation) puts the question to the user. An answer that adds to or changes the domain model reopens the spec.

Choices inside your own craft are yours: a layout, a table index, a library. Record a notable one under "Decisions" with its reason.

## Traceability

Every later artifact points back to the spec ids it realizes, written literally (`R-03`, `EX-02`, `T-04`) so the trace script can find them.

- Tasks get ids `TK-01`, `TK-02` and name the steps and exceptions they cover.
- Messages in the catalog get ids `MSG-01`, `MSG-02` and name the rules and exceptions they speak for. Their wording lives in one file, `design/wireframes/messages.json`, by the same ids.
- Wireframe and prototype screens name the tasks they serve, in a `data-task="TK-01"` attribute on the main element. Wireframes also carry a visible caption naming the task. Each message shown on a screen carries `data-message="MSG-01"`.
- The guides for the people who use the product name their actor id, the tasks they explain and the messages they explain.
- Architecture documents name the entities, rules, transitions, records and exceptions they realize.
- Build slices get ids `SL-01` and list what they cover.
- Code names the rule, transition or exception it implements in a comment at the point of enforcement, and reads each message from the generated messages file by its id, so the id stands where the message is used. Tests name what they prove in the test title.

```
node "${CLAUDE_PLUGIN_ROOT}/scripts/workshop.mjs" trace <slug>
```

shows what is not yet traced anywhere. An id in a file that the spec does not define is an error in the file.

## From spec to software

| In the spec | Becomes |
| --- | --- |
| Entities and records | Tables and stored documents |
| Entity states and transitions | A state machine enforced on the server. No transition outside the spec is possible. |
| Workflow steps | Operations (endpoints, actions, tools) and the screens that reach them |
| Rules enforced by the system | Server-side validation and permission checks, each with a test |
| Rules enforced by people | Guidance on the screen at the moment of decision, and a record of the decision |
| Events | State changes, notifications and scheduled jobs |
| Actors | Roles and permissions for people, service accounts and jobs for the rest |
| Records | Append-only evidence written in the same transaction as the action |
| Exceptions | Real alternate paths with their own screens, states and tests |
| Config | Settings with defaults, changeable without code |

Variability is one question: **who gets what?** **Core** is what everyone who gets the product gets, built once. A **setting** (`config`) is the same behaviour for everyone, with a value that may differ from one to the next and a standard value for the rest. An **extension** is an optional part that some get and others do without; it lives apart, so the product works without it. Standardize the invariant, configure the variation, and make an extension only of what some must be able to do without. A product for one person has a core and nothing else until the user says that someone gets something different. Configure what the platform or framework already does before writing new code.

## Extensions and editions

One product can be given to different people in different shapes. What differs between them is held in two ways only: setting values, and extensions. An **edition** names one answer to "who gets what".

- **An extension is an optional part of the product, named after what it does** ("Carrier labels", `X-01`), never after who asked for it. One may use it, several, or nobody yet. A core feature that someone must not have is moved out of the core into an extension: those who had it keep it, the others leave it out.
- **In the spec** every extension is listed under `extensions`, and every item that belongs to one says so (`"extension": "X-01"`). The core never depends on an extension. An extension depends on another only when it says so (`requires`), and it may say that it cannot be used with another (`excludes`). The spec check refuses everything else, and it checks that the spec is whole without any extension and with each one and only what it needs.
- **In the code** every extension has one code folder and one tests folder of its own, named in the build plan. Everything of the extension is there and nowhere else. Shared code never names an extension, its ids or its folder: it offers a place to plug in and takes whatever extensions are present. The orchestrator refuses a sprint or a build that breaks this.
- **In the tests** what belongs to an extension is proven by tests in that extension's tests folder, and the core by tests outside every extension's folder. The orchestrator then runs the tests itself (`prove`), in clean copies that hold only the code folders, the test folders and the plan's `project_files`: on the whole product, on a copy without any extension, on a copy with each extension and only what it needs, and on a copy of every edition as recorded. A copy is the product without the folders of the extensions that are left out, with the settings file holding that copy's values. That run is what shows an extension cannot break the core.
- **Turning an extension off hides what it stored and never deletes it.** An extension keeps its data in its own tables, files or fields. A product that runs without the extension leaves them alone, and shows them again when the extension is back. No migration, start-up step or clean-up removes an absent extension's data. The Solution Architect designs it so, the Software Engineer builds it so, and the Senior Software Engineer checks it.
- **An edition is a named list of extensions and setting values**: what one group of those who get the product gets. The group may be one client, several, a plan such as "Basic", or the user's own second copy with different settings. Each has one record, `editions/<id>.json`. The Product Manager writes it from the user's words. Agents read it and never edit it. The edition **Base** exists in every product and is the core alone with the standard settings; no other edition may take that name.
- **Settings reach the code through one generated file.** The build plan names it (`settings_path`). The orchestrator writes it with the standard value of every setting, and writes an edition's values into a copy made for that edition. The code reads settings from that file and nowhere else, and nobody edits it by hand.

## A change reruns what it touches

When a confirmed stage is reopened, a **change** starts. After the user confirms the reopened stage again, the orchestrator compares its files with the confirmed copy it kept, item by item, and collects the ids that were added, changed or removed. Then it looks at each later stage, in order:

- A stage **keeps its confirmation** only when all of this holds: its files are byte for byte what the user confirmed; none of them names an id that changed; nothing that was added is missing from it (the trace); and the orchestrator's own checks on it still pass (the build plan against the spec, the generated files, the separation of extensions, the design system pin). The orchestrator records the evidence, and the user is told.
- The first stage that fails one of these **runs again in full**: maker, every auditor, the user's confirmation. What it changes is added to the change, and the stages after it are looked at the same way.
- A change that cannot be tied to ids (text outside any numbered item, a picture, a file that is not text) reaches every later stage.
- In the build, the sprints whose slices cover nothing that changed stand. The whole product is still audited once, and the QA Engineer runs everything.

For you as an agent this means: when your stage runs again in a change, your task message says why and which ids changed. **As a maker, rework what the change touches and leave the rest exactly as the user confirmed it**: an edit you make elsewhere widens the change for every stage after you. Say in your report what you changed and why. **As an auditor, check the whole stage** as always: the change may have broken something it does not name. Nobody but the orchestrator decides that a stage is untouched. `changes <slug>` shows the record.

## Importing an existing product

A product built without the workshop is recorded as found, in five steps, before it is changed: `survey`, `process-found`, `design-found`, `architecture-found`, `rollout-found`. When your task message names one of these stages, read [reference/import.md](reference/import.md) before anything else and follow it. In short: you record what is there and change no file of the product; every fact read from the code names its file and line; what looks wrong is listed as "intended or bug?" and never fixed; a secret is named, never copied.

After an import the product's nine stages stand confirmed "as found". What a change touches gets a slice of its own and is held to every standard of this document. What it does not touch stays as found: the trace does not ask old screens for messages, or old code for ids, until a change reaches them. The safety-net tests of the import are part of the product's tests and must pass after every change.

## Design direction, visual design system and the shared design system

The Head of Design sets the rules in two stages, on top of a design system shared by every solution in the workspace (the `design-system` skill). The **design direction**, right after the spec, sets the interaction and content rules: tasks and wireframes depend on them. The **visual design system** stage, after the wireframes, makes the look: it styles the components those screens really use. Every later stage follows both: tasks and screens use the patterns and words, the wireframes word every message of the catalog, the prototype and the code take their tokens from a generated file, the code reads every message from a generated file, and the guides for the people who use the product name everything exactly as the build shows it.

**The system you read is your solution's own copy**: the rules in `design/direction/system/`, the look in `design/visual/system/`. It is the version this solution is designed against, whatever has been published since. Never read `workshop/design-system/versions/` for your work.

**Nothing is retyped.** `workshop.mjs generate <slug>` writes `design/prototype/tokens.css` at the prototype stage, and the files the build plan names under `tokens_path` and `messages_path` at the build stage. The orchestrator refuses a prototype, a sprint or a build whose copy differs from what it generates. Nobody edits those files by hand: change the tokens or the wording at their source, then generate again.

**What the direction did not foresee.** The direction is set before any screen exists, so a screen can need an interaction pattern it lacks, and a prototype can need a component, pattern or token the system lacks. Do not invent it silently, and do not send the stage back upstream for it. Declare it in the additions list of your own stage, `design/wireframes/additions.md` (patterns) or `design/prototype/additions.md` (components, patterns, tokens): what it is, the screens that use it, why nothing in the system serves, and whether another solution would plausibly reuse it. A token added at the prototype goes in `design/prototype/tokens.json`. The Head of Design approves each addition in its audit of that stage, or fails it. An approved addition stays with the solution. It can be promoted into the shared system later, as a change to the stage that owns that part of the system. Components the wireframes use need no declaration: the visual design system stage reads the wireframes and styles them. Two things are never additions: a new message (the catalog is the design direction's, so that is upstream) and a change to something the system already defines.

Brand facts (name, logo, colours, typefaces, tone) are the user's, like domain facts. Nobody guesses one. The name and the tone are settled at the design direction; the logo, the colours and the typefaces at the visual design system stage.

## Design for the user and the work

Usability and operational outcome count as much as functionality. Design for the actor's real work context from the spec: the device they hold, the minutes they have, the interruptions, the language they read. A task finds its home without hunting. The most frequent task takes the fewest steps. The screen shows the state of the entity and what can be done next. Errors say what happened and what to do, in the user's words. Exceptions are reachable from where they arise.

## What a maker reports back

End your work with a report, also saved as `reports/<stage>/<agent>-r<round>.md`. For a sprint of the build, the Software Engineer saves it as `reports/build/sprints/<slice>/builder-r<round>.md`.

1. **Done**: what you produced, with file paths.
2. **Goal check**: one or two sentences on how this serves the product goal.
3. **Decisions**: notable choices inside your craft, with reasons.
4. **Domain questions**: what only the user can answer, or "none".
5. **Upstream problems**: anything in a confirmed stage that looks wrong, with the id and the reason, or "none". You do not fix it. You report it.
6. **For the user**: three to six plain sentences, shown to the user as you wrote them, on the review page and by the Product Manager (the lead conversation). Say what there is to look at and what to try. For a sprint: what works now, how to start the product and try it, and what a later sprint still brings.

Use exactly these headings (`## For the user`, `## Decisions`, `## Domain questions`): the orchestrator reads the report by them.

When you rework after a failed audit, answer every finding in the audit report by id: fixed and where, or why it does not apply.
