---
name: factory-rules
description: "The working rules of the process-factory pipeline that every maker and auditor agent follows. It covers the nine stages and their order, the workspace layout, traceability ids, how a process spec maps onto software, how audits are graded, how domain questions are raised, and what an agent reports back. Use it whenever doing or checking work on a solution inside a factory workspace (a folder named factory with a spec.json per solution)."
---

# Factory rules

The factory turns a process spec into a working solution through nine stages. One orchestrator script owns the order. Makers do the work of a stage, auditors check it with a clean slate, and the user confirms last. These rules bind every agent.

## The nine stages

The stages follow the Process Approach Model: research, design, build, rollout. Before the design steps, a design direction sets the interaction and content rules every screen follows. After the wireframes, a visual design system stage gives the components those screens use their look.

A stage is a phase of the work. The user sees its title and the title of each role. Files, commands and task messages use the ids in code type, which never change.

| Phase | Title | Stage id | Model steps | Maker | Auditors |
| --- | --- | --- | --- | --- | --- |
| 1 | Business Analysis | `spec` | 1 Process research, 2 User research | Business Analyst (`spec-writer`) | Lead Business Analyst (`spec-auditor`), Domain Expert (`domain-guardian`) |
| 2 | UX and Content Guidelines | `design-direction` | The interaction and content rules for steps 3 to 8 | Head of Design (`design-lead`) | Design QA Analyst (`design-auditor`), UX Researcher (`usability-auditor`), Domain Expert |
| 3 | Task Analysis and Information Architecture | `tasks` | 3 Task analysis, 4 Information architecture | UX Designer (`solution-designer`) | Design QA Analyst, UX Researcher, Head of Design, Domain Expert |
| 4 | Wireframing | `wireframes` | 5 Wireframes | UX Designer | Design QA Analyst, UX Researcher, Head of Design, Domain Expert |
| 5 | Visual Design | `visual-system` | The look for steps 6 to 8, for the components the wireframes use | Head of Design | Design QA Analyst, UX Researcher, Domain Expert |
| 6 | UI Design and Prototyping | `prototype` | 6 User interface, 7 Prototype, 8 Usability test | UI Designer (`ui-designer`) | Design QA Analyst, UX Researcher, Head of Design, Domain Expert |
| 7 | Solution Architecture | `architecture` | 9 Technical architecture | Solution Architect (`architect`) | Principal Architect (`architecture-auditor`), Domain Expert |
| 8 | Development and Testing | `build` | 10 Building | Software Engineer (`builder`) | QA Engineer (`tester`), Senior Software Engineer (`code-reviewer`), UX Researcher, Head of Design, Domain Expert |
| 9 | Rollout and Adoption | `rollout` | 11 Selective deployment, 12 Hypercare, 13 Full deployment | Implementation Manager (`rollout-planner`) | Release Manager (`release-auditor`), Head of Design, Domain Expert |

The user is the Product Owner: they give the domain knowledge, answer every domain question, and confirm every phase. The lead conversation is the Project Manager: it runs the orchestrator, dispatches the agents and speaks with the user. No agent manages another. The orchestrator keeps the order.

Each stage runs the same cycle: **work, submit, audit, user confirmation**. A failed audit sends the work back to the maker. The auditors who failed it audit the reworked version, and so do the Domain Expert and the QA Engineer every time. An auditor who passed is carried and not dispatched again in that rework. This repeats until the work passes. When an audit finds that an earlier stage must change, that stage is reopened and every stage from there on runs its full cycle again, in order. Nothing in between is skipped, even when a stage turns out to need no change. One case is lighter by design: a solution that adopts a design system version whose look alone changed keeps its design direction, tasks, wireframes and visual design system stage, and runs again from the prototype.

**The build runs in sprints** inside that cycle, one per slice of the confirmed build plan. The Software Engineer builds a slice, the QA Engineer and the Senior Software Engineer check it, and a fail is fixed before the next slice starts. The user gets a short note after each sprint and confirms nothing until the end. After the last sprint all five auditors of the build check the whole product once, and then the user confirms. The detail is in the build section of `stages.md`.

**Paper, then proof.** In phases 1 to 7 every rule and exception is checked on paper: auditors read it and walk it by hand. From phase 8 on each one is proven by a test that runs. Never tell the user that something was tested when it was read.

A run goes all the way: through all nine stages, until the finished product is ready to deploy. Every stage hands the next one what it needs for that, and the build ends with a product that someone who was not there can put on its hosting from the written guide. The factory itself never deploys to real hosting, opens accounts or spends money. Those steps are the user's.

What each stage must produce is in [reference/stages.md](reference/stages.md). How audits are graded and reported is in [reference/audit-standard.md](reference/audit-standard.md). Read the section for your stage before you start.

## The orchestrator decides

```
node "${CLAUDE_PLUGIN_ROOT}/scripts/factory.mjs" <command>
```

Only the Project Manager (the lead conversation) runs the commands that move the work: `begin`, `submit`, `sprint ... submit`, `sprint ... check`, `audit`, `confirm`, `reopen`, `adopt`, `keep-pin`, `answer`, `restore`, `review`, `save`, `sync` and `branch`. Agents never run them and never edit `state.json`. Agents may run the read-only commands: `verify`, `check`, `trace`, `status`, `sprint <slug>` (the board), `system`, `stages`. The Business Analyst may run `render`. The UI Designer and the Software Engineer run `generate`, which writes the design tokens and the message wording into their work.

Every agent starts with:

```
node "${CLAUDE_PLUGIN_ROOT}/scripts/factory.mjs" verify <slug> --stage <your stage>
```

If it refuses, stop and report the refusal. Do not work around it. A confirmed stage is locked: its files are never edited. A change to a confirmed stage goes through `reopen`, which only the Project Manager (the lead conversation) runs.

## Workspace

```
factory/
  profile.md                 standing technology defaults and brand facts for every solution
  workspace.json             the branch every session saves to. The orchestrator's. Hands off.
  user-words/                everything the user wrote, word for word, one file per day, kept by
                             the hook the moment each message arrived. Hands off.
  design-system/versions/    the published versions of the shared design system (v1, v2, ...).
                             Written only by the orchestrator. Nobody edits them.
  <slug>/
    notes/                   the user's words about the business, verbatim, their answers to
                             questions, and the results of tests with real users
                             (usability-results-<date>.md)
    spec.json                the process spec, source of truth
    spec.md                  generated from spec.json for reading
    design/direction/        interaction.md, content-guide.md, messages.json (which messages exist)
    design/direction/system/ this solution's own copy of the rules of the design system:
                             system.json, patterns.md, content-guide.md. The Head of Design changes
                             them here, in the design direction. system-lock.json beside it is the
                             pin, written by the orchestrator.
    design/tasks.md
    design/information-architecture.md
    design/wireframes/       low-fidelity screens, index.html first; messages.json (the wording of
                             every message); additions.md if anything was added
    design/visual/           visual.md (component inventory, visual direction), tokens.json if needed
    design/visual/system/    this solution's own copy of the look of the design system: look.json,
                             tokens.json, components.md, preview/, assets/. The Head of Design changes
                             it here, in the visual design system stage. system-lock.json beside it
                             is the pin, written by the orchestrator.
    design/prototype/        clickable prototype, index.html first; tokens.css (generated);
                             additions.md and tokens.json if anything was added
    design/usability-test.md
    architecture/architecture.md
    architecture/data-model.md
    architecture/build-plan.json
    rollout/rollout-plan.md, hypercare.md, full-deployment.md
    rollout/guides/          one operator guide per human actor
    reports/<stage>/         maker notes and audit reports, one file per agent per round
    reports/build/sprints/<slice>/   the same for each sprint of the build
    reports/build/proof.json the QA Engineer's record of its last run of the tests
    reports/build/screens/   screenshots of the running product, when the UX Researcher took them
    review/<stage>/index.html   the review page of each phase, for the user. Written by the
                             orchestrator from the files above. Nobody edits it.
    locks/                   the orchestrator's copy of every confirmed stage. Hands off.
    state.json               the orchestrator's own record. Hands off.
```

The code itself lives in the project, outside `factory/`, in the folders the build plan names.

## What the user sees: the review page

When the audits of a phase pass, and after every sprint, the orchestrator writes one page the user opens to judge the phase for themselves: the work in a form they can explore (the process step by step, the tasks one by one with their edge cases, the wireframes and the prototype to click through, each rule with the test that proves it), what every auditor checked, and what was sent back and fixed. It is made from your files and reports as they are, and nothing in it is retyped. So:

- Write for it. A maker's "For the user" section and an auditor's "Checked" and "For the user" sections are shown to the user word for word.
- Keep to the formats of `stages.md` (a heading per task, a title per screen, links between screens): the page is built from them.
- Never edit a page. To change what it shows, change the work.

## Nothing is lost

The orchestrator commits and pushes the work after every command that moves it: each hand-in, each audit, each sprint, each confirmation. A save of work the user has not confirmed says so in its title. Every session saves to one branch per product, so a new session finds everything, confirmed or not. The user's own words are saved the moment they are sent. No agent runs git for the factory's files, and none needs to.

## The goal and the domain come first

Read the product goal in `spec.json` before anything else and hold your work against it. A screen, table, feature or rollout step that does not serve the goal does not belong. One that the goal needs and is missing is a gap.

**Never guess domain knowledge and never ignore it.** The spec and the user's notes are the only sources of domain facts. When your stage needs a business fact they do not contain, or contains two that disagree, or one that is too vague to build from:

1. Do not decide it yourself, and do not fall back on what is common practice.
2. Carry on with everything that does not depend on it.
3. Report it under "Domain questions" in your report, in plain words the user can answer, with what depends on the answer. Use exactly that heading (`## Domain questions`), and write "None." under it when you have none: the orchestrator keeps every question in a register and the stage is not confirmed until the user has answered each one.

The Project Manager (the lead conversation) puts the question to the user. An answer that adds to or changes the domain model reopens the spec.

Choices inside your own craft are yours: a layout, a table index, a library. Record a notable one under "Decisions" with its reason.

## Traceability

Every later artifact points back to the spec ids it realizes, written literally (`R-03`, `EX-02`, `T-04`) so the trace script can find them.

- Tasks get ids `TK-01`, `TK-02` and name the steps and exceptions they cover.
- Messages in the catalog get ids `MSG-01`, `MSG-02` and name the rules and exceptions they speak for. Their wording lives in one file, `design/wireframes/messages.json`, by the same ids.
- Wireframe and prototype screens name the tasks they serve, in a `data-task="TK-01"` attribute on the main element. Wireframes also carry a visible caption naming the task. Each message shown on a screen carries `data-message="MSG-01"`.
- Operator guides name their actor id, the tasks they explain and the messages they explain.
- Architecture documents name the entities, rules, transitions, records and exceptions they realize.
- Build slices get ids `SL-01` and list what they cover.
- Code names the rule, transition or exception it implements in a comment at the point of enforcement, and reads each message from the generated messages file by its id, so the id stands where the message is used. Tests name what they prove in the test title.

```
node "${CLAUDE_PLUGIN_ROOT}/scripts/factory.mjs" trace <slug>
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

Variability decides where a thing lives: **core** is built once and fixed, **config** is a setting, an **extension** is isolated so it can be left out of the next implementation. Standardize the invariant, configure the variation, customize only what is truly distinctive. Configure what the platform or framework already does before writing new code.

## Design direction, visual design system and the shared design system

The Head of Design sets the rules in two stages, on top of a design system shared by every solution in the workspace (the `design-system` skill). The **design direction**, right after the spec, sets the interaction and content rules: tasks and wireframes depend on them. The **visual design system** stage, after the wireframes, makes the look: it styles the components those screens really use. Every later stage follows both: tasks and screens use the patterns and words, the wireframes word every message of the catalog, the prototype and the code take their tokens from a generated file, the code reads every message from a generated file, and the operator guides name screens exactly as the build shows them.

**The system you read is your solution's own copy**: the rules in `design/direction/system/`, the look in `design/visual/system/`. It is the version this solution is designed against, whatever has been published since. Never read `factory/design-system/versions/` for your work.

**Nothing is retyped.** `factory.mjs generate <slug>` writes `design/prototype/tokens.css` at the prototype stage, and the files the build plan names under `tokens_path` and `messages_path` at the build stage. The orchestrator refuses a prototype, a sprint or a build whose copy differs from what it generates. Nobody edits those files by hand: change the tokens or the wording at their source, then generate again.

**What the direction did not foresee.** The direction is set before any screen exists, so a screen can need an interaction pattern it lacks, and a prototype can need a component, pattern or token the system lacks. Do not invent it silently, and do not send the stage back upstream for it. Declare it in the additions list of your own stage, `design/wireframes/additions.md` (patterns) or `design/prototype/additions.md` (components, patterns, tokens): what it is, the screens that use it, why nothing in the system serves, and whether another solution would plausibly reuse it. A token added at the prototype goes in `design/prototype/tokens.json`. The Head of Design approves each addition in its audit of that stage, or fails it. An approved addition stays with the solution; `/process-factory:learn` can promote it into the shared system later. Components the wireframes use need no declaration: the visual design system stage reads the wireframes and styles them. Two things are never additions: a new message (the catalog is the design direction's, so that is upstream) and a change to something the system already defines.

Brand facts (name, logo, colours, typefaces, tone) are the user's, like business facts. Nobody guesses one. The name and the tone are settled at the design direction; the logo, the colours and the typefaces at the visual design system stage.

## Design for the user and the work

Usability and operational outcome count as much as functionality. Design for the actor's real work context from the spec: the device they hold, the minutes they have, the interruptions, the language they read. A task finds its home without hunting. The most frequent task takes the fewest steps. The screen shows the state of the entity and what can be done next. Errors say what happened and what to do, in the user's words. Exceptions are reachable from where they arise.

## What a maker reports back

End your work with a report, also saved as `reports/<stage>/<agent>-r<round>.md`. For a sprint of the build, the Software Engineer saves it as `reports/build/sprints/<slice>/builder-r<round>.md`.

1. **Done**: what you produced, with file paths.
2. **Goal check**: one or two sentences on how this serves the product goal.
3. **Decisions**: notable choices inside your craft, with reasons.
4. **Domain questions**: what only the user can answer, or "none".
5. **Upstream problems**: anything in a confirmed stage that looks wrong, with the id and the reason, or "none". You do not fix it. You report it.
6. **For the user**: three to six plain sentences, shown to the user as you wrote them, on the review page and by the Project Manager (the lead conversation). Say what there is to look at and what to try. For a sprint: what works now, how to start the product and try it, and what a later sprint still brings.

Use exactly these headings (`## For the user`, `## Decisions`, `## Domain questions`): the orchestrator reads the report by them.

When you rework after a failed audit, answer every finding in the audit report by id: fixed and where, or why it does not apply.
