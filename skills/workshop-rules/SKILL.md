---
name: workshop-rules
description: "The working rules of the atelier pipeline that every maker and auditor agent follows. It covers the nine stages and their order, the workspace layout, traceability ids, how a process spec maps onto software, how audits are graded, how domain questions are raised, and what an agent reports back. Use it whenever doing or checking work on a solution inside a workshop workspace (a folder named workshop with a spec.json per solution)."
user-invocable: false
---

# Workshop rules

The workshop turns a process spec into a working solution through nine stages. One orchestrator script owns the order. Makers do the work of a stage, auditors check it with a clean slate, and the user confirms last. These rules bind every agent.

The product can be any software solution, from a notepad for one person to a system for a whole company. What these documents call the *domain* is whatever the product is about, and a *domain fact* is a fact about how its process works that only the user knows. An *operator* is anyone who uses the product, a *client* is anyone it is made for. An *interface* is any point where someone, or something, exchanges with the product: it does not have to be a screen. Every rule in these documents protects someone or something. Before you reduce one for a small product, answer three things in your report: who or what the rule protects, whether that person or thing exists in this product (name the actor, entity or record of the spec, or say that the spec has none), and what you did in its place. A rule whose object does not exist in this product is recorded as not applying, with that reason. A rule whose object exists is kept whole, however small the product.

Your task message is one line that names a file the orchestrator wrote for you, `reports/<stage>/task-<you>-r<round>.md` (`-draft` or `-questions` in place of the round for the draft read and the check of the questions in phase 1). Read that file first. It holds the product, the stage, the round, the plugin root, the workspace, where your report goes, the step as the orchestrator gave it, and which sections of your own instructions are for another situation than yours: skip those. Where your own instructions say "your task message names" something, it is in that file. Anything said to you beside it is no part of your task.

## Words that have more than one use [complete]

These documents always say which one they mean, with the word in the second column.

| Word | Always said as | What it is |
| --- | --- | --- |
| phase, stage | "phase" to the user, "stage" with an id in code type | The same thing. A phase is one of the nine the user sees, by number and title. Its stage is the id that commands and files use (`spec`, `build`). |
| step | "step of the model" | One of the thirteen steps of the Process Approach Model that a phase carries out. |
| step | "step `S-01`" | A step of a workflow in the spec. |
| step | "task step `TK-01.1`" | What the person does at one step of a task, from phase 3 on. |
| step | "step of the design system" | One of the six steps in which the Head of Design builds the design system. |
| step | "import step" | One of the five steps that record an existing product as found. |
| mark | "`[complete]`" or "`[starting points]`" | The mark on a list in these documents. |
| mark | "mark in the wireframes" | A meaning marked on an element (`data-mark`), which the design system resolves to a component. |
| mark | "the user's mark on a walk" | Works or Something's wrong, in the guidebook. |
| fingerprint | "fingerprint of the hand-in" | The short code of the files as they were handed in. Never called a mark. |

## How to read a list [complete]

Every list and every table in these documents carries one of two marks, in its heading or in the sentence that introduces it. A script checks that none is unmarked.

| Mark | What the list is | What you do with it |
| --- | --- | --- |
| `[complete]` | All there is. It protects the user, or it is a format a script reads. | Do everything on it and add nothing to it. A case it does not cover is reported, never decided by you. |
| `[starting points]` | Where the answer most often starts. A question stands before it, and the question is what binds you. | Answer the question for this product. Take from the list what applies, leave what does not, and add what this product needs that the list lacks. |

An auditor checks a `[starting points]` list by its question, with evidence, and never by ticking its items. A product that needs something no list names is the normal case, and "the list did not mention it" is never a reason for leaving it out.

Examples in these documents (a file name, a sample value, a product such as a to-do list or a leave request) show the form of an answer. They are never the answer for your product, and no product is limited to the kinds the examples show.

## A question narrow enough to check [complete]

A broad question checks nothing: "is it clear?" is answered yes by everyone. So every question you are asked here, and every question you write yourself, passes three tests. One that fails is broken into parts until each part passes.

1. **It points to evidence.** The answer names a place, a count, a file, an id or a run, never an impression.
2. **Two people would agree.** Two auditors reading the same work give the same answer.
3. **A wrong answer is recognisable.** Anyone can say what failing it looks like.

No part names a form, such as a screen or a server, unless the product is known to have that form. The broad question stays above its parts: it is what lets you see that a part is missing for this product, and add it.

## The list of a phase [complete]

What a phase must answer is the same for every product: its questions, given in `stages.md` and by the orchestrator. What it must produce is not the same. So the maker of phases 2 to 7 and 9 writes, **before making anything**, what this product needs from the phase, in `lists/<stage>.json`:

```json
{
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
}
```

The rules of the list:

- Every question of the phase is answered by one or more needs, or left out with the reason. A question the orchestrator reads from a file of its own (marked "always answered" in `stages.md`) cannot be left out.
- A need is this product's, in this product's words: name the actor, the task or the item of the spec it comes from. "A content guide" is a file name. "The words a night nurse reads at the bedside, in French and Arabic" is a need.
- What the phase produces is exactly what the needs name. The file names of `stages.md` are where most products keep each answer; use them when they fit, and name another file inside the phase's folder when the product calls for one.
- A need that answers none of the phase's questions comes with a question of the product's own, written narrow enough to check.
- `gaps` is for phases 3, 4, 6 and 7: an id of the spec that the phase must name and leaves out on purpose, with the reason. Most lists have none. The orchestrator refuses a hand-in that leaves an id out without naming it here, and the user sees each gap when they confirm. A reason does not excuse what a walk of the guidebook meets: every step, rule that refuses, exception and message on a walk has its place in phases 2 to 6, or the hand-in is refused whatever the list says. What the product should not have is taken out of the spec in phase 1. In practice gaps are listed in phase 7, for an entity, a record or a rule the architecture has no part for.
- The orchestrator refuses a hand-in whose list leaves a question unanswered, names a file that is missing or empty, or names a file outside the phase. The auditors check that each need is the right one and truly answered. The user reads the list first on the review page.

Phase 1 has no list: its answer is the eight-part model. Phase 8 has the build plan the user confirmed in phase 7, which names its folders, its slices and what is left out of the code and why.

## What else this product needs [complete]

No instruction can name what every product needs. So every report, of a maker and of an auditor, has one required section, `## What else this product needs`, answered from these three questions:

1. Which sentence of the user's notes, or which item of the spec, does nothing in this phase's work answer?
2. For each `[starting points]` list you worked from: what did this product need that the list did not name?
3. Which narrow question should this phase have asked of this product, and did not?

Each point names the need, its evidence (an id of the spec, a file, or the user's words in quotes), and what you did about it: handled in your work and where, raised as a domain question, or reported upstream. When all three questions come up empty, write "Nothing" and what you read to find that out. The orchestrator refuses a report without this section, one that says "Nothing" without the reason, and one whose points name no evidence. It is shown to the user on the review page.

## The nine stages [complete]

The stages follow the Process Approach Model: research, design, build, rollout. Before the design steps, a design direction sets the interaction and content rules every screen follows. After the wireframes, a visual design system stage gives the components those screens use their look.

A stage is a phase of the work. The user sees its title and the title of each role. Files, commands and task messages use the ids in code type, which never change.

| Phase | Title | Stage id | Model steps | Maker | Auditors |
| --- | --- | --- | --- | --- | --- |
| 1 | Discovery and Requirements | `spec` | 1 Process research, 2 User research | Business Analyst (`spec-writer`) | Lead Business Analyst (`spec-auditor`), Domain Expert (`domain-guardian`) |
| 2 | UX and Content Guidelines | `design-direction` | The interaction and content rules for steps 3 to 8 | Head of Design (`design-lead`) | Design QA Analyst (`design-auditor`), UX Researcher (`usability-auditor`), Domain Expert |
| 3 | Task Analysis and Information Architecture | `tasks` | 3 Task analysis, 4 Information architecture | UX Designer (`solution-designer`) | Design QA Analyst, UX Researcher, Domain Expert |
| 4 | Wireframing | `wireframes` | 5 Wireframes | UX Designer | Design QA Analyst, UX Researcher, Domain Expert |
| 5 | Visual Design | `visual-system` | The look for steps 6 to 8, for the components the wireframes use | Head of Design | Design QA Analyst, UX Researcher, Domain Expert |
| 6 | UI Design and Prototyping | `prototype` | 6 User interface, 7 Prototype, 8 Usability test | UI Designer (`ui-designer`) | Design QA Analyst, UX Researcher, Domain Expert |
| 7 | Solution Architecture | `architecture` | 9 Technical architecture | Solution Architect (`architect`) | Principal Architect (`architecture-auditor`), Domain Expert |
| 8 | Development and Testing | `build` | 10 Building | Software Engineer (`builder`) | QA Engineer (`tester`), Senior Software Engineer (`code-reviewer`), UX Researcher, Design QA Analyst, Domain Expert |
| 9 | Rollout and Adoption | `rollout` | 11 First limited release, 12 Close watch, 13 Release to everyone | Launch Manager (`rollout-planner`) | Release Manager (`release-auditor`), Design QA Analyst, Domain Expert |

The user is the Product Owner: they give the domain knowledge, answer every domain question, and confirm every phase. The lead conversation is the Product Manager: it runs the orchestrator, dispatches the agents and speaks with the user. No agent manages another. The orchestrator keeps the order.

**While the user is away** they can ask the Product Manager to stand in for them (a takeover): it then decides what they would decide and confirms phases for them, so that the work does not stop, and they keep or reopen each of those phases when they are back. For you as an agent nothing changes: the same work, the same standards, the same report. No audit is skipped or overruled in a takeover, and what you would ask the user still goes under "Domain questions".

Each stage runs the same cycle: **work, submit, audit, user confirmation**. A failed audit sends the work back to the maker. The auditors who failed it audit the reworked version, and so do the Domain Expert, the QA Engineer and the Senior Software Engineer every time. An auditor who passed is carried and not dispatched again in that rework. This repeats until the work passes. When an audit finds that an earlier stage must change, or the user asks for a change, that stage is reopened and runs its full cycle again. What happens to the stages after it is decided by the orchestrator alone: see "A change reruns what it touches" below. A solution that takes a design system version whose look alone changed keeps its design direction, tasks, wireframes and visual design system stage, and runs again from the prototype.

**The design system is built in six steps** inside that cycle: two in the design direction, four in the visual design system. The Head of Design builds one step, the orchestrator's code checks it, the Design QA Analyst checks it, and the Product Manager confirms it with a reason or sends it back, before the next step starts. The `design-method` skill gives the steps.

**The build runs in sprints** inside that cycle, one per slice of the confirmed build plan. The Software Engineer builds a slice, the QA Engineer checks it and then the Senior Software Engineer, who also reads the QA Engineer's tests, and a fail is fixed before the next slice starts. The user gets a short note after each sprint and confirms nothing until the end. After the last sprint all five auditors of the build check the whole product once, and then the user confirms. The detail is in the build section of `stages.md`.

**Each phase starts with its list.** Before the maker of phases 2 to 7 and 9 makes anything, it writes what this product needs from the phase: see "The list of a phase" above.

**Paper, then proof.** In phases 1 to 7 every rule and exception is checked on paper: auditors read it and walk it by hand. From phase 8 on each one is proven by a test that runs. Never tell the user that something was tested when it was read.

**Two rules decide who checks what** [complete]:

1. **A maker does not judge its own work.** No agent audits what it made, or what was made from its own rules. The Head of Design builds the design system and audits nothing. The QA Engineer's tests are read by the Senior Software Engineer.
2. **What code can decide the same way every time is not left to an agent.** The orchestrator does it itself, at the hand-in, and its refusal is final until the work changes. An agent's report that says otherwise changes nothing.

What the orchestrator does itself [complete]:

| When | What it does, with no agent |
| --- | --- |
| Every hand-in of phases 3, 4, 6 and 7 | Refuses while an id of the spec that the phase must name is missing, unless the list of the phase names it under `gaps` with the reason. The user sees each gap when they confirm. What a walk of the guidebook meets cannot be listed away. |
| Every step of the design system | Checks the step's files against the model (the `design-method` skill lists the checks), computes what each mark becomes, writes the preview, numbers the version and writes its changelog. |
| The hand-in of the wireframes | Checks the marks: every meaning exists, one main action per place and state, every thing has a mark. |
| The hand-in of the prototype, of every sprint and of the whole product | Writes the generated files. Reads the interface code for any look value that is not a token and any component built twice. Opens every place in every state, as a person would meet it, and compares what shows with the design system and the wording, value by value. |
| Before the QA Engineer's pass of a sprint is recorded, and when the build is handed in | Runs the tests itself in a clean copy and reads the result of every single test. An id is proven only by a passing test of the QA Engineer that is named with it. |
| Every command that moves the work | Compares the files of every phase after the open one, and every report it recorded, with what they were. A difference stops the work until the user has it put back or accepts it. |
| Work sent back twice | Tells the Product Manager to dispatch the maker with more effort; sent back three times, on a stronger model. |

A run goes all the way: through all nine stages, until the finished product is ready to release. What that means depends on the kind of product, so the architecture decides it for this one (the `release` part of the build plan), and the build ends with a product that someone who was not there can release from the written guide. The workshop itself never puts a product where its users reach it, opens accounts or spends money. Those steps are the user's.

## The interface, and the three phases that design it [complete]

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

What each stage must produce is in [reference/stages.md](reference/stages.md). The guidebook, which the user checks every phase with and which phases 1, 3, 4, 6 and 8 each add a layer to, is in [reference/guidebook.md](reference/guidebook.md). How audits are graded and reported is in [reference/audit-standard.md](reference/audit-standard.md). Read the section for your stage before you start.

## The orchestrator decides

```
node "${CLAUDE_PLUGIN_ROOT}/scripts/workshop.mjs" <command>
```

Only the Product Manager (the lead conversation) runs the commands that move the work: `begin`, `submit`, `sprint ... submit`, `sprint ... check`, `audit`, `confirm`, `step ... submit`, `step ... check`, `step ... confirm`, `step ... back`, `reopen`, `prove`, `import`, `take-version`, `keep-pin`, `answer`, `restore`, `accept-files`, `review`, `save`, `sync`, `branch`, `edition`, `strike`, `unchecked` and `accept-state`. Agents never run them and never edit `state.json`. The orchestrator signs its state files, and the hooks refuse a shell command that writes to them, to the record of the user's messages, to the locks, to the proofs or to the orchestrator's switches: a refusal is reported, never worked around. Agents may run the read-only commands: `verify`, `check`, `trace`, `status`, `changes`, `sprint <slug>` (the board), `step <slug>` (where the steps stand), `system`, `stages`. The Business Analyst may run `render`. The UI Designer and the Software Engineer run `generate`, which writes the design tokens, the styles of the components and the message wording into their work.

Every maker, and every auditor that has a shell, starts with:

```
node "${CLAUDE_PLUGIN_ROOT}/scripts/workshop.mjs" verify <slug> --stage <your stage>
```

**The auditors that only read have no shell.** The Lead Business Analyst, the Domain Expert, the Design QA Analyst, the Principal Architect and the Release Manager run no command. At every hand-in the orchestrator writes a brief for the round, `reports/<stage>/brief-r<round>.md` (for a sprint, `reports/build/sprints/<slice>/brief-r<round>.md`): whether the earlier phases are confirmed and unchanged, the gap checker, the trace, the design system, the change that is running, where the solution stands, and the fingerprint of what was handed in. They start by reading it, and nobody edits it.

If `verify` refuses, or the brief says NOT IN ORDER, stop and report the refusal. Do not work around it. A confirmed stage is locked: its files are never edited. A change to a confirmed stage goes through `reopen`, which only the Product Manager (the lead conversation) runs.

## Workspace [complete]

The files below marked "usual" are where most products keep that answer. A product keeps it there or in another file of the same phase, as its list says. Every other name is fixed: a script reads it.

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
    lists/<stage>.json       the list of each phase: what this product needs from it
    design/direction/        messages.json (which messages exist), meanings.json (what a thing
                             can mean in this product), interface.json (what the interface is,
                             the form phases 4 to 6 take, and how the product is read when it
                             runs); usual: interaction.md, content-guide.md
    design/direction/system/ this solution's own copy of the rules of the design system:
                             system.json, principles.md, patterns.json, content-guide.md. The
                             Head of Design changes them here, in the design direction.
                             system-lock.json beside it is the pin, written by the orchestrator.
    walks.json               the walks of the guidebook: every workflow as examples with named
                             people (phase 1)
    design/tasks.json        the tasks as data; design/tasks.md is written from it by the
                             orchestrator
    design/information-architecture.md   usual; design/tasks/ for anything else of phase 3
    design/wireframes/       phase 4 in the form interface.json names (for screens: low-fidelity
                             pages, index.html first); messages.json (the wording of every
                             message); marks.json (what each thing a person meets means)
    design/visual/           usual: visual.md; exceptions.json if the product has one of the two
                             kinds; choices.json (what each mark becomes), written by the
                             orchestrator
    design/visual/system/    this solution's own copy of the look of the design system: look.json,
                             foundations.json, tokens.json, components.json, choosing.json,
                             assets/, and preview/, written by the orchestrator. The Head of
                             Design changes it here, in the visual design system stage.
                             system-lock.json beside it is the pin, written by the orchestrator.
    design/prototype/        phase 6 in the form interface.json names (for screens: a clickable
                             prototype, index.html first; tokens.css and components.css,
                             generated; openers.json, how each place is opened)
    design/usability-test.md usual
    guidebook/               written by the orchestrator: the guidebook page, what it found when
                             it followed each walk, and its pictures. The layers of the guidebook
                             are guide.json in design/wireframes/ and design/prototype/, and the
                             QA Engineer's route among its tests.
    design-system/           written by the orchestrator when the user asks to see the design
                             system: the page and its link. No agent works from it.
    architecture/build-plan.json
    architecture/            usual: architecture.md, data-model.md
    rollout/                 usual: rollout-plan.md, hypercare.md, full-deployment.md, and guides/
                             (help for the people who use the product)
    reports/<stage>/         maker notes and audit reports, one file per agent per round
    reports/build/sprints/<slice>/   the same for each sprint of the build
    reports/<stage>/steps/   the Design QA Analyst's check of each step of the design system
    reports/questions/       the Domain Expert's judgement of each question proposed to be closed
                             without the user
    reports/**/checks-r<n>.json, run-r<n>.json, reports/build/read.json, run-proof.json,
    breaks-proof.json        (each rule broken on purpose, and the tests that then failed):
                             what the orchestrator checked and ran itself. Nobody edits them.
    reports/build/screens/   screenshots of the running product, when the UX Researcher took them
    review/<stage>/index.html   the review page of each phase, for the user. Written by the
                             orchestrator from the files above. Nobody edits it.
    locks/                   the orchestrator's copy of every confirmed stage. Hands off.
    costs.jsonl              what the work cost and which checks found something, counted by the
                             orchestrator (`costs <slug>`). Hands off.
    state.json               the orchestrator's own record. Hands off.
```

The code itself lives in the project, outside `workshop/`, in the folders the build plan names. So does `breaks.json`, at the top of a test folder: how each rule is broken on purpose, written by the Software Engineer.

## What the user sees: the review page

When the audits of a phase pass, and after every sprint, the orchestrator writes one page the user opens to judge the phase for themselves: the work in a form they can explore (the process step by step, the tasks one by one with their edge cases, the wireframes and the prototype to click through, each rule with the test that proves it), what every auditor checked, and what was sent back and fixed. It is made from your files and reports as they are, and nothing in it is retyped. Three rules follow [complete]:

- Write for it. A maker's "For the user" section, an auditor's "Checked" and "For the user" sections, the list of the phase and every "What else this product needs" section are shown to the user word for word.
- Keep to the formats of `stages.md` (a heading per task, a title per screen, links between screens): the page is built from them.
- Never edit a page. To change what it shows, change the work.

## Nothing is lost

The orchestrator commits and pushes the work after every command that moves it: each hand-in, each audit, each sprint, each confirmation. A save of work the user has not confirmed says so in its title. Every session saves to one branch per product, so a new session finds everything, confirmed or not. The user's own words are saved the moment they are sent. No agent runs git for the workshop's files, and none needs to.

## The goal and the domain come first

Read the product goal in `spec.json` before anything else and hold your work against it. A screen, table, feature or rollout step that does not serve the goal does not belong. One that the goal needs and is missing is a gap.

**Never guess domain knowledge and never ignore it.** The spec and the user's notes are the only sources of domain facts. When your stage needs a domain fact they do not contain, or contains two that disagree, or one that is too vague to build from, do these three things [complete]:

1. Do not decide it yourself, and do not fall back on what is common practice.
2. Carry on with everything that does not depend on it.
3. Report it under "Domain questions" in your report, in plain words the user can answer, with what depends on the answer. Use exactly that heading (`## Domain questions`), and write "None." under it when you have none: the orchestrator keeps every question in a register and the stage is not confirmed until the user has answered each one.

The Product Manager (the lead conversation) puts the question to the user. An answer that adds to or changes the domain model reopens the spec.

Choices inside your own craft are yours: a layout, a table index, a library. Record a notable one under "Decisions" with its reason.

## Traceability [complete]

Every later artifact points back to the spec ids it realizes, written literally (`R-03`, `EX-02`, `T-04`) so the trace script can find them. The forms of the ids are fixed, because a script reads them. Where an id is written depends on the form of the product: the lines below say what must carry it, and give the mark used when the form is HTML screens.

- Tasks get ids `TK-01`, `TK-02` and name the steps and exceptions they cover.
- Messages in the catalog get ids `MSG-01`, `MSG-02` and name the rules and exceptions they speak for. Their wording lives in one file, `design/wireframes/messages.json`, by the same ids.
- Wireframe and prototype screens name the tasks they serve, in a `data-task="TK-01"` attribute on the main element. Wireframes also carry a visible caption naming the task. Each message shown on a screen carries `data-message="MSG-01"`.
- The help for the people who use the product names their actor id, the tasks it explains and the messages it explains.
- Architecture documents name the entities, rules, transitions, records and exceptions they realize.
- Risks get ids `RK-01`, `RK-02` in the build plan. Build slices get ids `SL-01` and list what they cover, risks included.
- Code names the rule, transition, exception or risk it implements at the point of enforcement, and reads each message from the generated messages file by its id, so the id stands where the message is used. Tests name what they prove in the test title.
- An id counts as being in the code only where it stands in a file that does something. A product that keeps rules in a settings or data file names that file in the build plan (`rules_in`), and an id in it counts.

```
node "${CLAUDE_PLUGIN_ROOT}/scripts/workshop.mjs" trace <slug>
```

shows what is not yet traced anywhere. An id in a file that the spec does not define is an error in the file.

## From spec to software

For each part of the spec, one question decides what is built: **what must be true of the running product, and where can no path around it exist?** The second column is what must be true in every product. The third is the form it most often takes in a product that keeps its data on a server and shows screens: `[starting points]` for the Solution Architect, who chooses the form for this product and says where each rule is enforced.

| In the spec | What must be true of the product | Where the answer often starts |
| --- | --- | --- |
| Entities and records | What they hold is kept, and found again | Tables, stored documents, files |
| Entity states and transitions | No change of state outside the spec is possible, by any path into the product | A state machine at the one place every change passes through |
| Workflow steps | Each step can be carried out by its actor and by nobody else | Operations (endpoints, commands, actions, tools) and the places that reach them |
| Rules enforced by the system | The rule holds whatever the actor does, and a test proves it | A check at the place that cannot be bypassed, not only where the person types |
| Rules enforced by people | The person has the rule in front of them when they decide, and the decision is kept | Guidance at the moment of decision, and a record |
| Events | What the spec says follows the event does follow | State changes, notifications, scheduled jobs |
| Actors | Each actor can do what the spec gives them and nothing more | Roles and permissions for people, accounts and jobs for the rest |
| Records | The evidence cannot be lost or changed apart from the action it proves | Written together with the action, never edited after |
| Exceptions | The alternate path exists, is reachable from where it arises, and is tested | Its own place, state and test |
| Config | The value can be changed without changing code | Settings with standard values |

Variability is one question: **who gets what?** **Core** is what everyone who gets the product gets, built once. A **setting** (`config`) is the same behaviour for everyone, with a value that may differ from one to the next and a standard value for the rest. An **extension** is an optional part that some get and others do without; it lives apart, so the product works without it. Standardize the invariant, configure the variation, and make an extension only of what some must be able to do without. A product for one person has a core and nothing else until the user says that someone gets something different. Configure what the platform or framework already does before writing new code.

## Extensions and editions [complete]

One product can be given to different people in different shapes. What differs between them is held in two ways only: setting values, and extensions. An **edition** names one answer to "who gets what".

- **An extension is an optional part of the product, named after what it does** ("Carrier labels", `X-01`), never after who asked for it. One may use it, several, or nobody yet. A core feature that someone must not have is moved out of the core into an extension: those who had it keep it, the others leave it out.
- **In the spec** every extension is listed under `extensions`, and every item that belongs to one says so (`"extension": "X-01"`). The core never depends on an extension. An extension depends on another only when it says so (`requires`), and it may say that it cannot be used with another (`excludes`). The spec check refuses everything else, and it checks that the spec is whole without any extension and with each one and only what it needs.
- **In the code** every extension has one code folder and one tests folder of its own, named in the build plan. Everything of the extension is there and nowhere else. Shared code never names an extension, its ids or its folder: it offers a place to plug in and takes whatever extensions are present. The orchestrator refuses a sprint or a build that breaks this.
- **In the tests** what belongs to an extension is proven by tests in that extension's tests folder, and the core by tests outside every extension's folder. When the build is handed in the orchestrator runs the tests itself, in clean copies that hold only the code folders, the test folders and the plan's `project_files`: on the whole product, on a copy without any extension, on a copy with each extension and only what it needs, and on a copy of every edition as recorded. A copy is the product without the folders of the extensions that are left out, with the settings file holding that copy's values. That run is what shows an extension cannot break the core.
- **Turning an extension off hides what it stored and never deletes it.** An extension keeps its data in its own tables, files or fields. A product that runs without the extension leaves them alone, and shows them again when the extension is back. No migration, start-up step or clean-up removes an absent extension's data. The Solution Architect designs it so, the Software Engineer builds it so, and the Senior Software Engineer checks it.
- **An edition is a named list of extensions and setting values**: what one group of those who get the product gets. The group may be one client, several, a plan such as "Basic", or the user's own second copy with different settings. Each has one record, `editions/<id>.json`. The Product Manager writes it from the user's words. Agents read it and never edit it. The edition **Base** exists in every product and is the core alone with the standard settings; no other edition may take that name.
- **Settings reach the code through one generated file.** The build plan names it (`settings_path`). The orchestrator writes it with the standard value of every setting, and writes an edition's values into a copy made for that edition. The code reads settings from that file and nowhere else, and nobody edits it by hand.

## A change reruns what it touches [complete]

A change is sorted by one question: **which is the earliest phase it affects?** That phase is reopened, whatever sort of change it is (a new rule, a new language, a new look, a move to another host, a law that changed, a defect). When a confirmed stage is reopened, a **change** starts. After the user confirms the reopened stage again, the orchestrator compares its files with the confirmed copy it kept, item by item, and collects the ids that were added, changed or removed. Then it looks at each later stage, in order:

- A stage **keeps its confirmation** only when all of this holds: its files are byte for byte what the user confirmed; none of them names an id that changed; nothing that was added is missing from it (the trace); and the orchestrator's own checks on it still pass (the build plan against the spec, the generated files, the separation of extensions, the design system pin). The orchestrator records the evidence, and the user is told.
- The first stage that fails one of these **runs again in full**: maker, every auditor, the user's confirmation. What it changes is added to the change, and the stages after it are looked at the same way.
- A change that cannot be tied to ids (text outside any numbered item, a picture, a file that is not text) reaches every later stage.
- In the build, the sprints whose slices cover nothing that changed stand. The whole product is still audited once, and the QA Engineer runs everything.

For you as an agent this means: when your stage runs again in a change, your task message says why and which ids changed. **As a maker, rework what the change touches and leave the rest exactly as the user confirmed it**: an edit you make elsewhere widens the change for every stage after you. Say in your report what you changed and why. **As an auditor, check the whole stage** as always: the change may have broken something it does not name. Nobody but the orchestrator decides that a stage is untouched. `changes <slug>` shows the record.

## Importing an existing product

A product built without the workshop is recorded as found, in five steps, before it is changed: `survey`, `process-found`, `design-found`, `architecture-found`, `rollout-found`. When your task message names one of these stages, read [reference/import.md](reference/import.md) before anything else and follow it. In short: you record what is there and change no file of the product; every fact read from the code names its file and line; what looks wrong is listed as "intended or bug?" and never fixed; a secret is named, never copied.

After an import the product's nine stages stand confirmed "as found". What a change touches gets a slice of its own and is held to every standard of this document. What it does not touch stays as found: the trace does not ask old screens for messages, or old code for ids, until a change reaches them. The safety-net tests of the import are part of the product's tests and must pass after every change.

## Design direction, visual design system and the shared design system

The Head of Design sets the rules in two stages, on top of a design system shared by every solution in the workspace (the `design-method` skill). The **design direction**, right after the spec, sets the principles, the interaction and content rules, and what a thing can mean in this product: tasks and wireframes depend on them. The **visual design system** stage, after the wireframes, makes the look: foundations, tokens, components, and the rules that choose a component and a variant for each meaning. Every later stage follows both: tasks and screens use the patterns and words, the wireframes word every message of the catalog and mark what each thing means, the prototype and the code build each mark as the component the rules give and take every value from generated files, the code reads every message from a generated file, and the guides for the people who use the product name everything exactly as the build shows it.

**The system you read is your solution's own copy**: the rules in `design/direction/system/`, the look in `design/visual/system/`. It is the version this solution is designed against, whatever has been published since. Never read `workshop/design-system/versions/` for your work.

**Nothing is retyped.** `workshop.mjs generate <slug>` writes `design/prototype/tokens.css` and `components.css` at the prototype stage, and the files the build plan names under `tokens_path`, `interface.components_css` and `messages_path` at the build stage. The orchestrator writes them again at every hand-in. Nobody edits those files by hand: change the tokens, the components or the wording at their source.

**Nobody picks from a list.** The UX Designer marks what each thing means. The orchestrator computes, from the choosing rules, the one component and variant for each mark (`design/visual/choices.json`). The UI Designer and the Software Engineer build exactly that. A look value that is not a token of the system, anywhere in a prototype or in the product's interface code, is refused by the orchestrator, which also opens the running result and compares it. Two things only may show outside the system, and only when `design/visual/exceptions.json` lists them: a value the person supplies, and content embedded from someone else.

**What the system lacks.** A screen can need a pattern or a meaning the direction lacks, and a prototype or the product a component, a variant or a token the look lacks. Nobody adds one on the side: there is no list of additions and no token file outside the system. Report it under "Upstream problems" for the phase that owns it. The Product Manager reopens that phase, or the one step of it, the Head of Design adds what is lacking, and it is checked like the rest. The same holds for a new message (the catalog is the design direction's) and for a change to something the system already defines.

Brand facts are the user's, like domain facts. Nobody guesses one. The name and the tone are settled at the design direction. What makes the product recognisable as the user's is settled at the visual design system stage, and is this product's own answer: a logo, colours and typefaces are where it most often starts, and a product without a picture has others.

## Design for the user and the work

Usability and operational outcome count as much as functionality. Design for the actor's real work context from the spec: where they are, what they use the product on, how long they have, what interrupts them, the language they read. Five things are checked in every product, each with its evidence [complete]:

| What is checked | The evidence |
| --- | --- |
| Each task is reached from the actor's starting point in a counted number of actions, under the name the glossary gives it. | The count per task, and the name beside the glossary's |
| The most frequent task of each actor takes the fewest actions to reach. | The ranked tasks beside their counts |
| At every point the person can tell what state the thing in front of them is in, and what they can do next. | Each place, with the state it shows and the actions it offers |
| A refusal says what happened and what to do, in words of the glossary. | The message, word for word |
| An exception is reached from the place where it arises. | The place it arises and the place it is handled, with the action that joins them |

## What a maker reports back [complete]

End your work with a report, also saved as `reports/<stage>/<agent>-r<round>.md`. For a sprint of the build, the Software Engineer saves it as `reports/build/sprints/<slice>/builder-r<round>.md`.

1. **Done**: what you produced, with file paths.
2. **Goal check**: one or two sentences on how this serves the product goal.
3. **Decisions**: notable choices inside your craft, with reasons.
4. **Domain questions**: what only the user can answer, or "none".
5. **Upstream problems**: anything in a confirmed stage that looks wrong, with the id and the reason, or "none". You do not fix it. You report it.
6. **For the user**: three to six plain sentences, shown to the user as you wrote them, on the review page and by the Product Manager (the lead conversation). Say what there is to look at. What to try is never yours to write: it is the walks of the guidebook, which the orchestrator follows and writes out itself. For a sprint: what works now, and what a later sprint still brings.
7. **What else this product needs**: see the section of that name above. Required in every report.

Use exactly these headings (`## For the user`, `## Decisions`, `## Domain questions`, `## What else this product needs`): the orchestrator reads the report by them, and refuses a hand-in without the report or without the last section.

When you rework after a failed audit, answer every finding in the audit report by id: fixed and where, or why it does not apply. A rework is held to its findings: change what a finding asks for and nothing else, with the smallest change that closes it, and leave every other part exactly as it was audited. Before you write a fix, read it against the neighbouring rules of your own work, because the auditors audit what you changed with their whole checklist, and a fix that opens a new fault costs another round. In phase 1 the orchestrator refuses a statement that is new and answers no finding. In every phase it tells the auditors which files you changed, and they audit those and not the rest.
