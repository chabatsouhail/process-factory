---
name: factory-rules
description: "The working rules of the process-factory pipeline that every maker and auditor agent follows. It covers the nine stages and their order, the workspace layout, traceability ids, how a process spec maps onto software, how audits are graded, how domain questions are raised, and what an agent reports back. Use it whenever doing or checking work on a solution inside a factory workspace (a folder named factory with a spec.json per solution)."
---

# Factory rules

The factory turns a process spec into a working solution through nine stages. One orchestrator script owns the order. Makers do the work of a stage, auditors check it with a clean slate, and the user confirms last. These rules bind every agent.

## The nine stages

The stages follow the Process Approach Model: research, design, build, rollout. Before the design steps, a design direction sets the interaction and content rules every screen follows. After the wireframes, a visual design system stage gives the components those screens use their look.

| Stage | Model steps | Maker | Auditors |
| --- | --- | --- | --- |
| spec | 1 Process research, 2 User research | spec-writer | spec-auditor, domain-guardian |
| design-direction | The interaction and content rules for steps 3 to 8 | design-lead | design-auditor, usability-auditor, domain-guardian |
| tasks | 3 Task analysis, 4 Information architecture | solution-designer | design-auditor, design-lead, domain-guardian |
| wireframes | 5 Wireframes | solution-designer | design-auditor, usability-auditor, design-lead, domain-guardian |
| visual-system | The look for steps 6 to 8, for the components the wireframes use | design-lead | design-auditor, usability-auditor, domain-guardian |
| prototype | 6 User interface, 7 Prototype, 8 Usability test | solution-designer | design-auditor, usability-auditor, design-lead, domain-guardian |
| architecture | 9 Technical architecture | architect | architecture-auditor, domain-guardian |
| build | 10 Building | builder | tester, code-reviewer, design-lead, domain-guardian |
| rollout | 11 Selective deployment, 12 Hypercare, 13 Full deployment | rollout-planner | release-auditor, design-lead, domain-guardian |

Each stage runs the same cycle: **work, submit, audit, user confirmation**. A failed audit sends the work back to the maker. The auditors who failed it audit the reworked version, and so do the domain guardian and the tester every time. An auditor who passed is carried and not dispatched again in that rework. This repeats until the work passes. When an audit finds that an earlier stage must change, that stage is reopened and every stage from there on runs its full cycle again, in order. Nothing in between is skipped, even when a stage turns out to need no change. One case is lighter by design: a solution that adopts a design system version whose look alone changed keeps its design direction, tasks, wireframes and visual design system stage, and runs again from the prototype.

A run goes all the way: through all nine stages, until the finished product is ready to deploy. Every stage hands the next one what it needs for that, and the build ends with a product that someone who was not there can put on its hosting from the written guide. The factory itself never deploys to real hosting, opens accounts or spends money. Those steps are the user's.

What each stage must produce is in [reference/stages.md](reference/stages.md). How audits are graded and reported is in [reference/audit-standard.md](reference/audit-standard.md). Read the section for your stage before you start.

## The orchestrator decides

```
node "${CLAUDE_PLUGIN_ROOT}/scripts/factory.mjs" <command>
```

Only the lead conversation runs `begin`, `submit`, `audit`, `confirm`, `reopen`, `adopt`, `keep-pin`, `answer` and `restore`. Agents never run them and never edit `state.json`. Agents may run the read-only commands: `verify`, `check`, `trace`, `status`, `system`, `stages`. The spec writer may run `render`. The solution designer (at the prototype) and the builder run `generate`, which writes the design tokens and the message wording into their work.

Every agent starts with:

```
node "${CLAUDE_PLUGIN_ROOT}/scripts/factory.mjs" verify <slug> --stage <your stage>
```

If it refuses, stop and report the refusal. Do not work around it. A confirmed stage is locked: its files are never edited. A change to a confirmed stage goes through `reopen`, which only the lead conversation runs.

## Workspace

```
factory/
  profile.md                 standing technology defaults and brand facts for every solution
  design-system/versions/    the published versions of the shared design system (v1, v2, ...).
                             Written only by the orchestrator. Nobody edits them.
  <slug>/
    notes/                   the user's words, verbatim, and their answers to questions
    spec.json                the process spec, source of truth
    spec.md                  generated from spec.json for reading
    design/direction/        interaction.md, content-guide.md, messages.json (which messages exist)
    design/direction/system/ this solution's own copy of the rules of the design system:
                             system.json, patterns.md, content-guide.md. The design lead changes
                             them here, in the design direction. system-lock.json beside it is the
                             pin, written by the orchestrator.
    design/tasks.md
    design/information-architecture.md
    design/wireframes/       low-fidelity screens, index.html first; messages.json (the wording of
                             every message); additions.md if anything was added
    design/visual/           visual.md (component inventory, visual direction), tokens.json if needed
    design/visual/system/    this solution's own copy of the look of the design system: look.json,
                             tokens.json, components.md, preview/, assets/. The design lead changes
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
    locks/                   the orchestrator's copy of every confirmed stage. Hands off.
    state.json               the orchestrator's own record. Hands off.
```

The code itself lives in the project, outside `factory/`, in the folders the build plan names.

## The goal and the domain come first

Read the product goal in `spec.json` before anything else and hold your work against it. A screen, table, feature or rollout step that does not serve the goal does not belong. One that the goal needs and is missing is a gap.

**Never guess domain knowledge and never ignore it.** The spec and the user's notes are the only sources of domain facts. When your stage needs a business fact they do not contain, or contains two that disagree, or one that is too vague to build from:

1. Do not decide it yourself, and do not fall back on what is common practice.
2. Carry on with everything that does not depend on it.
3. Report it under "Domain questions" in your report, in plain words the user can answer, with what depends on the answer. Use exactly that heading (`## Domain questions`), and write "None." under it when you have none: the orchestrator keeps every question in a register and the stage is not confirmed until the user has answered each one.

The lead conversation puts the question to the user. An answer that adds to or changes the domain model reopens the spec.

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

The design lead sets the rules in two stages, on top of a design system shared by every solution in the workspace (the `design-system` skill). The **design direction**, right after the spec, sets the interaction and content rules: tasks and wireframes depend on them. The **visual design system** stage, after the wireframes, makes the look: it styles the components those screens really use. Every later stage follows both: tasks and screens use the patterns and words, the wireframes word every message of the catalog, the prototype and the code take their tokens from a generated file, the code reads every message from a generated file, and the operator guides name screens exactly as the build shows them.

**The system you read is your solution's own copy**: the rules in `design/direction/system/`, the look in `design/visual/system/`. It is the version this solution is designed against, whatever has been published since. Never read `factory/design-system/versions/` for your work.

**Nothing is retyped.** `factory.mjs generate <slug>` writes `design/prototype/tokens.css` at the prototype stage, and the files the build plan names under `tokens_path` and `messages_path` at the build stage. The orchestrator refuses a prototype or a build whose copy differs from what it generates. Nobody edits those files by hand: change the tokens or the wording at their source, then generate again.

**What the direction did not foresee.** The direction is set before any screen exists, so a screen can need an interaction pattern it lacks, and a prototype can need a component, pattern or token the system lacks. Do not invent it silently, and do not send the stage back upstream for it. Declare it in the additions list of your own stage, `design/wireframes/additions.md` (patterns) or `design/prototype/additions.md` (components, patterns, tokens): what it is, the screens that use it, why nothing in the system serves, and whether another solution would plausibly reuse it. A token added at the prototype goes in `design/prototype/tokens.json`. The design lead approves each addition in its audit of that stage, or fails it. An approved addition stays with the solution; `/process-factory:learn` can promote it into the shared system later. Components the wireframes use need no declaration: the visual design system stage reads the wireframes and styles them. Two things are never additions: a new message (the catalog is the design direction's, so that is upstream) and a change to something the system already defines.

Brand facts (name, logo, colours, typefaces, tone) are the user's, like business facts. Nobody guesses one. The name and the tone are settled at the design direction; the logo, the colours and the typefaces at the visual design system stage.

## Design for the user and the work

Usability and operational outcome count as much as functionality. Design for the actor's real work context from the spec: the device they hold, the minutes they have, the interruptions, the language they read. A task finds its home without hunting. The most frequent task takes the fewest steps. The screen shows the state of the entity and what can be done next. Errors say what happened and what to do, in the user's words. Exceptions are reachable from where they arise.

## What a maker reports back

End your work with a report, also saved as `reports/<stage>/<agent>-r<round>.md`:

1. **Done**: what you produced, with file paths.
2. **Goal check**: one or two sentences on how this serves the product goal.
3. **Decisions**: notable choices inside your craft, with reasons.
4. **Domain questions**: what only the user can answer, or "none".
5. **Upstream problems**: anything in a confirmed stage that looks wrong, with the id and the reason, or "none". You do not fix it. You report it.
6. **For the user**: three to six plain sentences the lead conversation can show them, with the file to open if there is something to look at.

When you rework after a failed audit, answer every finding in the audit report by id: fixed and where, or why it does not apply.
