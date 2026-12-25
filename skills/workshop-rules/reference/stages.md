# What each stage produces

A stage is a phase of the work. The user sees its title (Discovery and Requirements, Wireframing); files and commands use its id (`spec`, `wireframes`). Each section below starts with the id.

All paths are inside the solution folder `workshop/<slug>/` unless stated.

**How this page is built.** Each phase from 2 to 7, and phase 9, has a table of its questions, marked `[complete]`: every product answers every one of them, or leaves one out with the reason. The maker writes the product's own answer to them first, as the list of the phase (`lists/<stage>.json`, see "The list of a phase" in the workshop rules). A question marked *always* is answered in a file a script reads, so it cannot be left out and its file name is fixed. For every other question the table names the file where most products keep the answer: use it when it fits this product, and name another file of the phase in the list when it does not. Under each question, what its answer holds is given as narrower questions with their evidence. A stage is complete when its list holds, every file the list names says what its question asks, and everything traces to the spec.

## spec: Discovery and Requirements (steps 1 and 2: process research, user research)

Maker: the Business Analyst (`spec-writer`). Auditors: the Lead Business Analyst (`spec-auditor`), the Domain Expert (`domain-guardian`). Method: the `process-spec` skill.

What the phase holds [complete]:

- `spec.json`: the product goal, how people manage today and how it will be done with the product, the eight-part process model, the technology decisions, the questions for the user, the glossary. Every statement in it is a point of its own and says where it comes from: the user's words, or the team's proposal.
- **Whether the product has an interface is decided here**, in plain words, in `technology.interface`: does anyone or anything interact with this product, who or what, and how do they give it something and get something back? An interface is any point where someone, or something, exchanges with the product; it does not have to be a screen. Phases 4, 5 and 6 follow this answer.
- **Three questions are asked beyond the steps**, and their answers go into the model: what could stop each step from going as described, and what happens then; what must stay true the whole time; what in the situation of the people who use it limits how they can use it. The spec records where each answer is (`wider`), or "nothing" with the reason. The parts of each question are in the `process-spec` skill.
- Every rule the system enforces says whether it can refuse an action (`refuses`). The word for the rule's kind is the product's own.
- **The user is asked once.** Before anything is put to them, a fresh Domain Expert reads the draft for what only the user can know and the draft does not ask (what is commonly known about the product's field comes in here, as questions and never as facts). The orchestrator then writes one message (`ask`): what was understood, the facts only they know, and at most three forks told as stories. It records each answer from their reply (`answer`).
- **Everything else the team decides is a proposal**, written into the spec with its reason. The user answers each on the review page, Agree or Change, and the phase is not confirmed while a change they asked for stands, nor with a goal that is neither theirs nor agreed.
- **A rework is held to its findings.** A hand-in that answers a failed audit adds only what the user said, or what names the finding it answers.
- `spec.md`: generated with `render`, for reading.
- The gap checker reports no `GAP` and no `ASK USER` line before the stage can be submitted. `ASK USER` points are the questions the user has not answered yet. The Business Analyst runs every check of the hand-in beforehand with `submit <slug> spec --dry`, which records nothing.

**The guidebook starts here.** Two things of this phase are what the user checks every later phase with (formats and rules in [guidebook.md](guidebook.md)) [complete]:
- Every statement of the spec says where it comes from: the user's own words, quoted from a note, or the team's proposal with its reason (the spec format, "Where a statement comes from"). The orchestrator looks every quotation up in the notes and refuses the hand-in for a statement that is marked as theirs and is not. The auditors get every quotation beside the statement written from it.
- `walks.json`: every workflow as concrete examples told with named people and sample values. One walk in which nothing goes wrong per workflow, one per branch, one per rule that can refuse, one per exception. The orchestrator refuses the hand-in while a step, a branch, a refusing rule or an exception has no walk, a rule the system enforces is shown at work nowhere, or a walk could not happen: it does not follow the workflow, or it changes a thing that is not in the state the spec requires by then.

## design-direction: UX and Content Guidelines (the interaction and content rules for steps 3 to 8)

Maker: the Head of Design (`design-lead`). Auditors: the Design QA Analyst (`design-auditor`), the UX Researcher (`usability-auditor`), the Domain Expert (`domain-guardian`). Method and file formats: the `design-method` skill.

The rules for interaction and content are set once, here, before any screen is drawn, because tasks and wireframes depend on them. The look is not set here. It is made in the visual design system stage, after the wireframes, when it is known which components the screens use.

The phase builds the first two of the six steps of the design system, one at a time: **1 Principles**, then **2 Interaction and content**. For each step the Head of Design builds it, the orchestrator's code checks it, the Design QA Analyst checks it, and the Product Manager confirms it with a reason or sends it back. The phase can be handed in only when both stand. The `design-method` skill has a guide for each step.

Where each kind of design is set, applied and checked [complete]:

| Kind of design | Rules set in | Applied in | Checked by |
| --- | --- | --- | --- |
| Interaction | design-direction: the patterns, what the product does in each situation a person meets more than once | tasks (flows, navigation), wireframes (controls, states, the pattern of each place), prototype (behaviour), build (the running product) | design-auditor, usability-auditor |
| Content | design-direction: content guide, glossary terms, the catalog of messages | tasks (area and screen names), wireframes (labels, the wording of every message, sample data) | design-auditor, domain-guardian; the wording that shows, letter for letter, by the orchestrator |
| Visual | visual-system: foundations, tokens, components and the rules that choose them | wireframes (what each thing means), prototype and build (the component the rules give for it) | the orchestrator's code, at every hand-in; usability-auditor for whether a person can use it |
| All three, in code | The same | build | the orchestrator's code, design-auditor, code-reviewer |

The questions of this phase [complete]:

| Id | The question | Where the answer is kept |
| --- | --- | --- |
| `conduct` | Which situations does a person meet more than once in this product, and what does the product do in each, the same way every time? | Always: `patterns.json` of the system and `design/direction/meanings.json`. Most products also: `design/direction/interaction.md` |
| `words` | What does the product call each thing in the spec, in which languages, and in what voice? | Most products: `design/direction/content-guide.md`, and `content-guide.md` of the system |
| `messages` | What must a person be told when a rule refuses them or an exception happens? | Always: `design/direction/messages.json` |
| `form` | Who or what exchanges with the product, and which form does the answer of phases 4, 5 and 6 take? | Always: `design/direction/interface.json` |

`design/direction/system/` (this solution's own copy of the rules of the shared design system) [complete]:
- `begin` puts it there: the rules of the latest published version, or an empty template when the workspace has none yet. The first design direction of a workspace builds version 1 in it. Later directions reuse it and extend it only with what other solutions would reuse.
- `system.json` (version, the name as shown and the tone with their sources, interface languages, changelog), `principles.md`, `patterns.json`, `content-guide.md`.
- The name as shown to users and the tone of voice are the user's, from the Brand section of `workshop/profile.md` or the notes. What makes the product recognisable to the eye or the ear is not asked for at this stage.
- A copy that differs from every published version is a new version. The orchestrator numbers it and writes its changelog line itself at the hand-in, from what its comparison finds, and publishes it to `workshop/design-system/versions/` when the user confirms this stage, and not before. Nobody edits the published versions.

**The answer to `conduct`.** Which situations does a person meet more than once in this product? Find them by going through the spec, not by taking a list: every place where a rule can refuse, every exception, every step that waits on something or someone, every step that cannot be undone, every point where a person picks from many items or from none, every point where the work can be interrupted (from the work context of each actor). For each situation found, the answer says what the product does, in one way, and names the steps, rules or exceptions of the spec where it arises. The patterns of the shared system are `[starting points]` for the same question: take the ones whose situation exists in this product, and write the ones it lacks.

**The answer to `words`.** For each entity, state, actor and action of the spec: the one word the product uses for it, from the glossary, in each interface language. The voice, with one message written in it. How numbers, dates and names are written, where the product shows any.

`design/direction/`, the files a script reads [complete]:
- `interface.json`: what the interface of this product is, and the form the three phases that design it take. See "The interface and the three phases that design it" in the workshop rules, and the format in the `design-method` skill. The Head of Design decides it here, from `technology.interface` of the spec, and writes why. The user reads it when they confirm this phase.
- `meanings.json`: what a thing a person meets can mean in this product (an action that completes a task, one that cannot be taken back, a refusal, a state of the entity, and so on), each from an item of the spec. The UX Designer marks every thing in the wireframes with one of them, and the look later gives each one component and one variant.
- `messages.json`: the catalog. The interface languages of this solution as short codes, from the interface language in the spec, and one entry per system rule that can refuse an action (`"refuses": true` in the spec) and per exception, ids `MSG-01` onward. Each entry says in one plain sentence what the message must tell the person. The wording itself is written at the wireframes stage.
- `system-lock.json`: the pin, the version and digest of the rules this solution is designed against. The orchestrator writes it at submit. Do not write it.

The orchestrator refuses to submit the stage unless its list holds, `interface.json` says what the interface is and gives, for each of the three phases, a form with its reason or the reason its question does not apply, the rules copy is complete with a version of 1 or more, both steps of the design system are confirmed, the name and the tone have a source and no assumption about them is unconfirmed, the catalog names its languages, and every refusing rule and exception has its catalog entry.

When a later published version changes or removes something this solution was designed against, the solution stops and the user decides: adopt it or keep this version. A version that only adds interrupts nothing. The `design-method` skill has the detail.

On a solution that already has confirmed screens from before the design direction existed, derive the direction from those screens: describe the principles and wording they already follow, so that what the user approved stands wherever the rules allow. Report where a screen cannot stand.

## tasks: Task Analysis and Information Architecture (steps 3 and 4)

Maker: the UX Designer (`solution-designer`). Auditors: the Design QA Analyst (`design-auditor`), the UX Researcher (`usability-auditor`), the Domain Expert (`domain-guardian`).

The questions of this phase [complete]:

| Id | The question | Where the answer is kept |
| --- | --- | --- |
| `tasks` | What does each actor come to the product to get done, step by step, and what happens in each task when a step fails? | Always: `design/tasks.json`, from which the orchestrator writes `design/tasks.md` |
| `places` | Where does each task start, and how does a person get from one task to the next? | Most products: `design/information-architecture.md`. Anything else of this phase goes in `design/tasks/` |

`design/tasks.json` [complete]:
- The tasks are data (format in [guidebook.md](guidebook.md)), and the orchestrator writes `design/tasks.md` from them at every hand-in, each task under its own heading (`## TK-01 Request leave`), which the review page turns into a card the user flips through. Nobody edits `tasks.md`. A product whose tasks were confirmed before this keeps the `tasks.md` it has.
- One task per thing a human actor must accomplish, with id `TK-01` onward: the actor, the goal in the actor's words, what starts it, the steps and decision points, the information needed at each decision, what done looks like, how often it happens, and the workflow steps (`S-`) and exceptions (`EX-`) it covers.
- Every step performed by a human actor belongs to a task. Every exception belongs to the task where it surfaces, with the path the actor takes.
- Tasks ranked by frequency and consequence per actor, as a number (`priority`) with the two reasons beside it (`often`, `costs`). The ranking drives everything after, and the guidebook shows the walks through the most important tasks first.
- The steps of each task carry ids (`TK-01.1`), because the walks of the guidebook are laid over them: every walk of phase 1 can be followed through the task steps, with a path for each refusal and exception on its way. The orchestrator refuses the hand-in otherwise.

**The answer to `places`** holds, for every product [complete]:
- Where each actor starts when they come to the product, from their work context in the spec.
- For every task: the place where it is done, under the glossary's name, and the counted number of actions from the actor's starting point to it. The most frequent task of each actor has the lowest count.
- How a person gets from one task to the next one they are likely to do, by name.
- What each actor can reach and what they cannot, from the rules of the spec that limit who may do what.

What "a place" is follows the form of the product. Is it a screen in an area of an application, a command with its sub-commands, a section of a spoken menu, a folder a file is dropped in? Those four are where the answer often starts `[starting points]`:
- For screens: areas, screens and the navigation between them, and what the size of the screen, the way of input and the connection mean for the layout.
- For commands: the commands and their options, what each prints, and what a person types to find out what exists.
- For speech or messages: what the person can say at each point, and how they find out.
- For files or other programs: what is handed over, where, and what comes back.

## wireframes: Wireframing (step 5)

Maker: the UX Designer (`solution-designer`). Auditors: the Design QA Analyst (`design-auditor`), the UX Researcher (`usability-auditor`), the Domain Expert (`domain-guardian`).

The questions of this phase [complete]:

| Id | The question | Where the answer is kept |
| --- | --- | --- |
| `meets` | What does the user meet at each step, what can they do there, and how does the product respond? | Always: the file `interface.json` names under `open`, and what it leads to |
| `wording` | What exactly does each message say, in each language? | Always: `design/wireframes/messages.json` |
| `states` | Which states can each thing a person meets be in, and what do they meet in each? | In the same files as `meets`, or a file of its own in `design/wireframes/` |

**The answer to `states`.** For each place a person meets, the states are found by five questions, not taken from a list: which states of its entity can it show (each state of the spec, by name); which rules can refuse here, and what does the person meet when one does; which exceptions arise here; can there be nothing to show, one thing, or more than fits; does it wait on something, and what does the person meet meanwhile. Each state found has its showing. A place where one of the five has no object says nothing about it. Empty, loading, filled and error are where the answer often starts for a screen `[starting points]`; they are not the answer.

**The question this phase answers: what does the user meet at each step, what can they do there, and how does the product respond?** The answer takes the form `design/direction/interface.json` names for this product, and the file it names under `open` is the one a person opens first. Whatever the form: every task and every exception path has its place in it; each place says what the user meets, what they can do and what comes back, in every state; every message of the catalog appears where it arises, in its exact wording; and every task and message is named by its id, written out (`TK-01`, `MSG-01`), so the trace finds it. The auditors check that answer, not the format. When `interface.json` says the question does not apply, the phase holds `design/wireframes/does-not-apply.md` with the reason in full, and `messages.json` all the same, because a product with no one to draw for still says something when it refuses.

What follows describes the form for a product people use through screens. It holds in full for such a product, and it is an illustration of the demands above for every other form, not a list of what a phase may be.

`design/wireframes/`: low-fidelity HTML, one file per screen, plain grey boxes and real labels, no visual polish. `index.html` lists every screen grouped by actor and links to it. Every screen has a `<title>` that names it, and plain links lead from one screen of a task to the next: the user clicks through the wireframes on the review page. For a product with screens [complete]:
- Every task has its screens, each marked with `data-task="TK-01"` on the main element and a visible caption naming the task.
- Each screen shows placement, controls and every state found for it under `states`, using the interaction patterns of the design system.
- `design/wireframes/marks.json`: for every place, its pattern, its states, and one mark per thing a person meets there, which says what the thing means (a meaning of `design/direction/meanings.json`) and, for an action, its weight. The same ids stand on the things in the wireframes (`data-mark`). A mark names no component and no look. The orchestrator refuses the stage for a meaning the direction lacks, two main actions in one place and state, or a thing with no mark.
- `design/wireframes/messages.json`: the wording of every message of the catalog, one text per message and per interface language, following the content guides and saying what the catalog entry says it must. This file is the one source of every message's words for the prototype, the code and the operator guides. The orchestrator refuses the stage while a message lacks its wording in any language.
- Every exception path has a screen or a visible state on a screen. Every system rule that can refuse an action shows its message, worded exactly as in `messages.json`, marked `data-message="MSG-01"` where it appears.
- A pattern or a meaning the direction lacks is not added here: see "What the system lacks" in the workshop rules.
- Layout fits the platform and devices in the spec. Labels use the interface language in the spec.
- Every sample value is one that could appear in the user's notes: a name, an amount, a date or a text of the kind the notes speak of. No filler text.

**The guidebook's layer of this phase** is `design/wireframes/guide.json` (format in [guidebook.md](guidebook.md)): for every step of every task, the place and state the person is in, the marks they act on, and what shows afterwards, with its message. It is what the prototype and the product are later held to, step by step, so it is written as a promise. The orchestrator refuses the hand-in when a task step has no entry, an entry names something the marks do not hold, a refusal or an exception does not end in its message, or, for pages, a walk cannot be clicked through from place to place.

## visual-system: Visual Design (the look for steps 6 to 8)

Maker: the Head of Design (`design-lead`). Auditors: the Design QA Analyst (`design-auditor`), the UX Researcher (`usability-auditor`), the Domain Expert (`domain-guardian`). Method and file formats: the `design-method` skill.

The look is made here, after the wireframes and before the prototype, so that it styles the components the tasks and wireframes really use and nothing else. The brand facts of the look are asked for here, not earlier.

The phase builds the last four of the six steps of the design system, one at a time: **3 Component list**, **4 Foundations**, **5 Tokens**, **6 Components and choosing rules**. Each is built by the Head of Design, checked by the orchestrator's code and by the Design QA Analyst, and confirmed or sent back by the Product Manager. At step 6 the orchestrator computes what every mark of the wireframes becomes (`design/visual/choices.json`) and writes the preview. The `design-method` skill has a guide for each step.

The questions of this phase [complete]:

| Id | The question | Where the answer is kept |
| --- | --- | --- |
| `presents` | How does the product present itself, so that it is clear and consistent? | Always: `design/visual/system/look.json` and the file `interface.json` names under `open` |
| `recognisable` | What makes this product recognisable as this user's, and where does each of those things show? | The brand facts of `look.json`, and most products: `design/visual/visual.md` |
| `used` | Which styled things does the interface use, and where is each one used? | Most products: `design/visual/visual.md` |

**The answer to `recognisable`** is found by three questions. What does the user already show the world under this name, in their own words or files (the Brand section of the profile, the notes)? For each such thing: where in this product's interface does a person meet it? Is there a place where a person could not tell whose product this is, and does that matter for what they do there? Each thing found is a brand fact of `look.json`, under a name of the product's own, with its value and where the user said it. A logo, colours and typefaces are where the answer most often starts `[starting points]`, and they are the names the empty template carries: a product heard and not seen has a voice or a sound, one that prints has a layout of the page, one typed into a terminal has the way it writes its prompt and its errors. A fact the user has not given is proposed as an assumption and confirmed in their words, never guessed.

**The question this phase answers: how does the product present itself, so that it is clear and consistent?** The answer takes the form `interface.json` names. Whatever the form: every element the confirmed phase 4 uses has one settled way of presenting itself, in every state; the same thing looks or reads the same everywhere; and what matters most stands out. When `interface.json` names a form that is not a page in a browser, `look.json` and the file named under `open` are required, the preview page is not, and the look names only the brand facts that have a place in that form. When the question does not apply, the phase holds `design/visual/does-not-apply.md` with the reason in full.

What follows describes the form for a product with screens.

`design/visual/visual.md`, for a product with screens [complete]:
- Where each brand fact shows, and how the look is applied in this solution (density, hierarchy, light and dark).
- `design/visual/exceptions.json`, only when the product shows a value the person supplies or content embedded from someone else: the two things that may show outside the system. A token file of the solution's own is refused: a value that is lacking is added to the system.

`design/visual/system/` (this solution's own copy of the look of the shared design system) [complete]:
- `begin` puts it there: the look of the latest published version, or an empty template when the workspace has no look yet. The first visual design system stage of a workspace builds the look, from the brand facts the user gave in the Brand section of `workshop/profile.md` or in the notes. Later ones reuse it and add only the components their wireframes use and the system lacks.
- `look.json` (version, the brand facts of the look with their sources, changelog), `foundations.json` (the decisions behind colour, type, space, size, layout, shape, elevation, icons, motion and timing), `tokens.json` (primitive, semantic and component tokens), `components.json`, `choosing.json` (which component and variant each meaning gets), and `assets/` for a logo. `preview/index.html` is written by the orchestrator.
- A copy that differs from every published version is a new version, numbered by the orchestrator and published as at the design direction. The rules of the system are carried into that version unchanged.
- `design/visual/system-lock.json` is the pin for the look, written by the orchestrator at submit. Do not write it.

The orchestrator refuses to submit the stage unless its list holds, the look copy is complete with a version of 1 or more, the look names one brand fact or more, every brand fact of the look has a source and no brand assumption is unconfirmed, and the four steps of the design system are confirmed.

A thing in a wireframe whose mark has no rule that fits it is not styled around: it is upstream to `wireframes` (a wrong mark) or to `design-direction` (a meaning or a pattern that is lacking).

On a solution whose look was made in its design direction, before this stage existed, start from that look: check it against the components the wireframes use, and keep what the user approved wherever it serves.

## prototype: UI Design and Prototyping (steps 6, 7 and 8: user interface, prototype, usability test)

Maker: the UI Designer (`ui-designer`). Auditors: the Design QA Analyst (`design-auditor`), the UX Researcher (`usability-auditor`), the Domain Expert (`domain-guardian`).

The questions of this phase [complete]:

| Id | The question | Where the answer is kept |
| --- | --- | --- |
| `try` | Can someone try it before it is built? | Always: the file `interface.json` names under `open`, and what it leads to |
| `trial` | How will it be tried with the people who will use it, and which result counts as a pass? | Most products: `design/usability-test.md` |

**The question this phase answers: can someone try it before it is built?** The answer takes the form `interface.json` names: something a person, or whoever will exchange with the product, can go through from start to done for every task, exception paths included, with sample values of the kind the user's notes speak of, before any of it is built. When the form is not pages in a browser, `tokens.css` is not generated. When the question does not apply, the phase holds `design/prototype/does-not-apply.md` with the reason in full.

What follows describes the form for a product with screens.

`design/prototype/`: a clickable prototype in plain HTML, CSS and a little JavaScript, no build step, opened by double click. `index.html` is the entry, with a way to choose the actor. For a product with screens [complete]:
- `design/prototype/tokens.css` and `design/prototype/components.css` are written by `workshop.mjs generate <slug>` from the look of the solution's design system, and again by the orchestrator at the hand-in. Every screen links both. Nobody edits them.
- The real visual layer. Each mark of the wireframes is built as the component and variant `design/visual/choices.json` gives, with the anatomy of `components.json`, and marked `data-ds`, `data-variant`, `data-mark` and `data-part`. A stylesheet of the prototype's own only arranges, with semantic tokens.
- `design/prototype/openers.json`: for every place and state the marks list, the file to open and the steps that bring it to that state. The orchestrator opens each at every size of the devices in the spec.
- **The orchestrator checks it itself at the hand-in**, and writes what it found to `reports/prototype/checks-r<round>.json`: no look value that is not a token, in any file; every place opened in every state, each mark showing as its component, each value in use equal to the token the component names, each message worded as written.
- Messages are worded exactly as in `design/wireframes/messages.json`.
- Each task can be walked from start to done with sample data, including its exception paths. State changes are simulated in the page. One file per screen with a `<title>` that names it, nothing fetched from the network: the user clicks through the prototype on the review page and comments on it.
- Screens keep their `data-task` and `data-message` marks.

**The answer to `trial`** holds, for every product [complete]:
- A test script for real operators: who to test with (one or more people per human actor, and not those who designed the process), and for each actor the tasks to attempt as goals in the actor's own words (no hint about where to click), the starting situation, what success looks like, what to observe, and how to run the session: stay silent, do not help, note where the person hesitates.
- Where the results go: the user brings them back and they are saved, as the user gave them, in `notes/usability-results-<date>.md`. From then on every stage reads them, and each stall a real operator hit is sent upstream to the stage it concerns.

The UX Researcher walks every task as each actor and reports where an operator would stall, and checks the test script. That walk-through is an expert review. It does not replace the test with real operators, which the user runs when they choose, before or during the first limited release. When the user confirms this stage, the Product Manager (the lead conversation) asks whether the test was run, and records the answer in `notes/`.

**The guidebook's layer of this phase** is `design/prototype/guide.json` (format in [guidebook.md](guidebook.md)): for every walk, what is clicked and typed at each task step, with the sample values of the walk. The orchestrator follows every route itself at every window size of the spec, and after each step looks for the place, the state and the message the wireframes named. It refuses the hand-in for a walk it cannot follow. The instructions and pictures the user then reads are written by the orchestrator from what it found. The usability test script (`trial`) gives real people the goals of these same walks, in the order of the ranking, and never the steps.

## architecture: Solution Architecture (step 9)

Maker: the Solution Architect (`architect`). Auditors: the Principal Architect (`architecture-auditor`), the Domain Expert (`domain-guardian`).

The questions of this phase [complete]:

| Id | The question | Where the answer is kept |
| --- | --- | --- |
| `plan` | In which slices is it built, what does each slice cover, and what is deliberately not in code? | Always: `architecture/build-plan.json` |
| `risks` | What could harm the user or their data in this product, and where is each risk prevented? | Always: `risks` in `architecture/build-plan.json` |
| `enforced` | What is the product made of, and where is each rule, transition and exception enforced? | Most products: `architecture/architecture.md` |
| `kept` | What does the product keep, in what shape, and what happens to it over time? | Most products: `architecture/data-model.md` |

**The answer to `enforced`** holds, for every product [complete]:
- What it is built with and where it runs, taken from the spec or the workshop profile when given, otherwise proposed with reasons and alternatives. What the platform or framework already provides and will be configured, and what will be written.
- Its parts and how they exchange. How it exchanges with each existing system the spec names.
- For each workflow step: what in the product carries it out, who may start it, which rules it enforces, which record it writes.
- For each entity with a lifecycle: exactly the transitions of the spec, and the one place every change of state passes through.
- For each rule the system enforces: the place where it is enforced, and why no path into the product goes around that place.
- How each exception is realized, and what follows each event.
- What each actor may do, from the actors and from the rules that limit who may do what.
- Where core, config and extensions live in the code. For every extension: its own code folder and tests folder, the points at which the core lets any extension plug in, and how the product behaves when the extension is not there. The core never names an extension.
- How long each record is kept, from the records of the spec.

**The answer to `kept`** holds, for every product [complete]:
- For every entity and record of the spec, by its id: where it is kept and in what shape (its fields, their types, what must be unique, what refers to what), and where the settings are kept.
- What happens to it over time: how it changes shape when the product changes, and when it is removed.

**The answer to `risks`.** A risk is something that could harm a person who uses this product, or what they keep in it. The risks are this product's own. They are found by going through the spec with these five questions [complete], not by taking a list of dangers:

1. For each entity and record: who would be harmed if it were lost, changed without trace, or seen by someone it is not meant for? Name the actor, or say that nobody would.
2. For each actor: what could they do that the spec does not give them, and who would that harm?
3. For each point where something comes into the product from outside it (a person typing, a file, another program): what could arrive that the product must not act on?
4. For each step that cannot be undone: what if it is done twice, or by mistake?
5. For each thing the product depends on that it does not control: what if it is absent, slow or wrong?

Every harm found becomes an entry of `risks` in the build plan, id `RK-01` onward: the harm, and where in the product it is prevented and how. Each is covered by a slice, named in the code where it is prevented, and proven by a test, like a rule. A question that finds nothing is answered in the architecture document in one line, with the item of the spec it was held against. The practices of the stack in use (for a product reached over a network: who is asked to prove who they are, what a request may carry, what a page may show) are `[starting points]` for the same five questions, and apply in full to a product that has their object.

`architecture/build-plan.json` [complete]: the names of the keys are fixed, because scripts read them. Every value shown is a placeholder: write this product's own.

```json
{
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
}
```

What each key means [complete]:

- `code_paths` and `test_paths` are folders in the project, outside `workshop/`. A folder the plan names is read whatever it is called. Only a folder that belongs to a tool (such as `node_modules` or `.git`) cannot be one, because what is in it is the tool's.
- `risks`: see "The answer to `risks`" above. Required for every product built here.
- `test_report` says how the test command reports each single test: `{ "format": "tap" }` when it prints TAP lines, or `{ "format": "junit", "path": "<the file it writes>" }`. The orchestrator reads the name and the result of every test from it.
- `interface` says where the interface code is and how the orchestrator opens the product: `paths`, `components`, `components_css` for a product read in a browser, and `open` with `kind`, `openers` and, when the product must be started first, `start`, `base` and `wait`. A product used by commands is followed with its `run_command`: every action of a walk begins with it.
- `places` in a slice names every place of the wireframes that the slice builds. Each place is in exactly one slice, and the orchestrator opens it from that sprint on.
- `outside_services` lists every service whose content the product embeds, when the design system allows embedded content.
- `stores_no_data` on an extension says why switching it off can lose nothing. Without it the extension has a test that proves its data survives being switched off and on.
- `guidebook` is left out by most products. It names the route of the walks through the product when that file is not beside the QA Engineer's tests.
- The same text is printed by the orchestrator: `node "${CLAUDE_PLUGIN_ROOT}/scripts/workshop.mjs" facts plan`.
- `rules_in` is left out by most products. It lists the settings or data files, inside a code path, that hold rules of the product (a table of rates, a list of who may do what). An id that stands in one of them then counts as being in the code. Without it an id counts only in a file that does something.
- `project_files` lists every single file outside the code and test folders that the product needs to be installed, tested and started: the package manifest and its lock file, a build or container file at the top of the project. They are locked, saved and exported with the build like the code. **The product is what the plan names and nothing else**: the orchestrator runs the tests, tries an edition and exports from a clean copy that holds only the code folders, the test folders and these files, so a file the product needs and the plan does not name makes the tests fail there. Never list a file that holds a secret, a local settings file, or a folder.
- `not_secrets` is almost always left out. The orchestrator refuses to save, copy or export a file in the product that looks like a secret (a private key, a key store, a credentials file, a token in the text). A file that looks like one and is none, such as a key made only for the tests, is listed here with the reason, and the user is shown the list before every export.
- `extensions` has one entry per extension of the spec: a code folder inside a code path and a tests folder inside a test path, below their top, used by nothing else. Leave the list out when the spec has no extension. An extension that keeps no data of its own says so in its entry, with the reason: `"stores_no_data": "It only prints labels from the core's records"`. Every other extension needs the data-survival test described under "What is built". A slice covers the core or one extension, never a mix, so that each is built and checked on its own. The release guide and the generated files belong to the shared code.
- A slice marked `"as_found": true` exists only in a product that was imported: it records what the code already does, and nothing is built for it. A change moves the ids it touches out of that slice into a slice of their own.
- `setup_command` takes a clean copy of the code to a product that runs: whatever this product needs for that. `deploy_guide` is the path of the release guide, inside a code path. Both are required, because the run ends with a product that is ready to release.
- **`release` says what "ready to release" means for this product.** It depends on the kind of product, so it is decided here and not assumed. `what` says in one sentence what is released and to whom. `answers` answers these five questions for this product, each in plain sentences, or as `{ "applies": false, "why": "..." }` when it truly does not apply. The five keys are fixed. What this product needs to be ready beyond them goes into the release guide and is named under "What else this product needs":
  - `reaches_users`: where do the people who use it get it or reach it, and how does a release get there?
  - `first_use`: what must exist before the first person can use it, and who puts it there?
  - `data_safety`: where does what people put into it live, and how does it survive an update, a mistake, and the loss of the device or the host it is on?
  - `update_and_rollback`: how does a new release replace the one in use, and how is a bad one taken back?
  - `when_it_fails`: how does someone find out that it failed, and where do they look?
  The user reads these on the review page when they confirm the architecture. The build is finished when each answer is true of the product. Required for every product built here; a product that was imported gets it with its first change to the architecture.
- `tokens_path` names the one file in the code that holds the design tokens, inside a code path, ending in `.css` (CSS custom properties, `--color-brand-light`) or `.json`. `messages_path` names the JSON file that holds the wording of every message, by id and language. The orchestrator generates both with `generate`; nobody writes them by hand. `settings_path` names the JSON file that holds the value of every setting of the spec, by its `C-` id; it is required when the spec has settings and the product was not imported. `generate` writes it with the standard values, and the orchestrator writes an edition's own values into a copy made for that edition, so the code reads every setting from this file and from nowhere else. `architecture.md` says how screens read the tokens, how the code looks a message up by its id, and how it reads a setting.
- `ignore_paths` lists folders inside the code or test paths that running the tests or the solution writes to (reports, uploads, a local database file). They are left out of the build lock. Keep the list short. Left out without listing: local settings files (`.env` and its variants, not the documented example), logs, local database files, the cache folders of tools, and a folder named `build`, `dist`, `vendor` or `coverage` directly under a code or test path, where tools put their output. A product whose own code lives in a folder of one of those names lists that folder as a code path, and it is read.
- No code or test path may lie inside, or hold, a path of another solution in the same workspace. The orchestrator refuses such a plan.
- One slice, normally the last, owns being ready to release. `architecture.md` says in full what the five answers of `release` say in short, and how settings and secrets are supplied.
- Slices are thin and vertical: each delivers something an actor can do, end to end. The first slice carries the main entity through its normal lifecycle.
- **Each slice is one sprint of the build**, run in the order they are listed: built, checked by the QA Engineer and the Senior Software Engineer, and shown to the user before the next begins. So list them in the order they can be built (a slice comes after everything in its `depends_on`), give each a `name` the user will understand, and write `done_when` as what a person can do with the product once the slice is in. Slice ids are `SL-01` onward. A handful of slices of similar size serves better than one large one or twenty tiny ones.
- Every step, rule, transition, record, exception and risk is covered by a slice, or listed in `not_in_code` with a reason the user will see at confirmation. Rules enforced only by people are the usual case.

## build: Development and Testing (step 10)

Maker: the Software Engineer (`builder`). Sprint checkers: the QA Engineer (`tester`), the Senior Software Engineer (`code-reviewer`). Auditors of the whole product: the QA Engineer, the Senior Software Engineer, the UX Researcher (`usability-auditor`), the Design QA Analyst (`design-auditor`), the Domain Expert (`domain-guardian`).

### In sprints

The build runs in sprints, one per slice of the confirmed build plan, in the plan's order. The confirmed build plan is the list of this phase: it names what is built, in which folders, and what is left out of the code and why. One sprint [complete]:

1. The Software Engineer builds the slice: everything in its `covers` list and nothing else, with its own tests, and saves its sprint report as `reports/build/sprints/<slice>/builder-r<round>.md`. The "For the user" section of that report says what works now. How to try it is not written by anyone: it is the guidebook's walks, followed on the product by the orchestrator.
2. The Product Manager (the lead conversation) hands the slice in with `sprint <slug> submit`. The orchestrator writes the generated files, reads the interface code of the product for any look value that is not a token of the design system and any component built twice, and refuses without code, without the sprint report and its section "What else this product needs", or with one such value.
3. The QA Engineer checks the slice first and saves its report as `reports/build/sprints/<slice>/tester-r<round>.md`. When its pass is recorded with `sprint <slug> check`, the orchestrator runs the tests itself in a clean copy, reads the result of every single test, and opens every place built so far in every state (`run-r<round>.json` beside the reports holds what it found). The pass is refused when a test fails, when an id the slices cover has no passing test of the QA Engineer named with it, or when something shows that the design system does not give. Then the Senior Software Engineer checks the slice and the QA Engineer's tests, and its report holds the section `## The QA Engineer's tests`. The first heading of each report names the slice: `# Build sprint SL-01 audit by tester, round 1`.
4. A fail is fixed by the Software Engineer before any other slice is touched, and both check the fix in a new round. Nothing is carried from a failed round. An upstream verdict reopens the earlier stage, as in any audit.
5. When both pass, the orchestrator writes the review page of the build again and the user gets a short note: what works now, and which walks of the guidebook can now be followed on the product. The note asks for nothing, and the next sprint starts by itself.

**The guidebook's layer of this phase** is the QA Engineer's route through the product, `<first test path>/spec-tests/guidebook.json` (format in [guidebook.md](guidebook.md)), with one command that puts the sample data of the walks in place. At each sprint it holds a route for every walk whose steps are built by then, and the orchestrator follows them in the clean copy, after the tests. Before the whole build goes to its auditors every walk has its route, and `prove` follows them all.

A sprint passes only when what its slice covers is in the code and in tests, and the orchestrator's own run holds a passing test of the QA Engineer for every system rule, transition, exception and risk the slices built so far cover. Every test runs at every sprint, those of earlier slices included: a slice that breaks an earlier one fails.

After the last sprint the build is handed to all five auditors with `submit <slug> build`. At that hand-in the orchestrator runs everything itself once more, on the whole product and on every setup of its extensions and editions, and opens every place of the product. Then each auditor checks the whole product once, and the user confirms. The orchestrator refuses to hand the build in while a sprint has not passed.

A build that is reworked or reopened for a defect keeps the sprints it passed: the Software Engineer makes the change and the whole product is audited again. A new run of the build after an earlier stage changed runs again the sprints that cover something the change touches; the others stand (`begin` says how many).

### What is built [complete]

- Code in `code_paths`, tests in `test_paths`, from the confirmed architecture. Nothing the spec does not ask for.
- Every system rule, transition, exception and risk is named by id in the code where it is enforced or prevented and in a test that proves it. The orchestrator refuses a sprint pass and a build pass otherwise.
- The interface follows the confirmed prototype and the solution's design system. `workshop.mjs generate <slug>` writes the tokens to `tokens_path`, the styles of the components to `interface.components_css` and the message wording to `messages_path`. Each component of the design system is built once, in `interface.components`, and each mark of the wireframes is the component `design/visual/choices.json` gives. No look value stands in the code that is not a token, and no message is typed into the code: the code reads it from the messages file by its `MSG-` id.
- Every message id is used in the code where its rule or exception is enforced. The orchestrator refuses a build pass while a message id appears nowhere in the code outside the generated file, unless everything the message covers is listed under `not_in_code`. The Design QA Analyst checks the product against the prototype.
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

The QA Engineer writes and runs tests derived from the spec, not from the Software Engineer's code: every system rule in both directions (allowed and refused), every transition and every forbidden transition, every exception path, everything an actor may and may not do, and every risk of the build plan, by making the harm it names happen and showing that the product prevents it. The QA Engineer's tests live in a folder named `spec-tests/` inside a test path. That folder is the QA Engineer's alone and stays in the project as the regression suite. It is open to the QA Engineer while a sprint is checked and while the build is audited, and locked with the build at confirmation.

Nobody reports a run. The orchestrator runs the setup and the tests itself, in a clean copy that holds only what the build plan names, and reads the result of every single test from the runner (`test_report` in the build plan says how). A system rule, transition, exception or risk is proven when a test named with its id ran and passed, and a file in a `spec-tests/` folder holds that id: a test of the Software Engineer proves nothing. `reports/build/run-proof.json` holds the list, and the user reads it on the review page. The Senior Software Engineer reads the QA Engineer's tests, because a test can pass and prove nothing.

Until this stage every edge case was checked on paper, by auditors reading and walking. From here on each one is proven by a test that runs.

The UX Researcher starts the finished product and walks every task of every actor through its real interface, as an operator would, and holds it against the confirmed prototype and against the results of any test with real users. Screenshots of the main screens, when it could take them, go in `reports/build/screens/` and are shown on the review page.

When a confirmed build is reopened, the confirmed release stays in `locks/build/files/`. The new build takes over what the old release kept, by the way the plan's `update_and_rollback` says, and the QA Engineer proves the upgrade on data the old release made.



## rollout: Rollout and Adoption (steps 11, 12 and 13: first limited release, close watch, release to everyone)

Maker: the Launch Manager (`rollout-planner`). Auditors: the Release Manager (`release-auditor`), the Design QA Analyst (`design-auditor`), the Domain Expert (`domain-guardian`). The workshop prepares the rollout. The user carries it out.

The phase has three steps for every product: a **first limited release**, a **close watch** while it settles, and the **release to everyone**. What goes into each follows from who the users are, which the spec says: how many they are, whether they are known by name, whether they can be reached and asked, whether they chose the product or were given it, and what it costs them when it fails. The Launch Manager says at the top of its list who the users are, in those terms, each from an item of the spec or the user's words, and every need of the list follows from that.

The questions of this phase [complete]:

| Id | The question | Where most products keep the answer |
| --- | --- | --- |
| `first` | Who gets it first, and what must be true before they do? | `rollout/rollout-plan.md` |
| `watch` | What is watched in the first period of use, by whom, and what triggers a correction? | `rollout/hypercare.md` |
| `everyone` | What must be true before everyone gets it, and who decides? | `rollout/full-deployment.md` |
| `help` | What does each person who uses it need in front of them to do their tasks without asking anyone? | `rollout/guides/`, one file per human actor |

No file name of this phase is fixed. A product whose help lives inside it, or in the file its users already open first, names that place in its list.

**The answer to `first`** holds, for every product [complete]:
- The release checklist, first: every step from the confirmed build to the product in its users' hands, in order, taken from the release guide. Each step is marked ready, or the user's own to do: whatever opens an account, spends money, puts the product where people reach it, and the decision itself. The workshop does none of those.
- The first limited release: who gets the product first and why that group proves the most with the least risk (for a product with one user, that person for a first period of real use), what must be true before it starts, what they start with (data, accounts, an installed copy: whatever this product needs), how they learn to use it, and how work goes on, and what happens to what they entered, if it must be stopped.
- How each success measure of the goal and each outcome measure will be read during the first limited release, with its starting value to collect before it begins.

**The answer to `help`** holds, for every product [complete]:
- For every human actor: what that actor needs in order to use the product without asking anyone, written from that actor's ranked tasks, in a file that names the actor id. The most frequent tasks first, each task (by `TK-` id) with its exceptions, and what each refusal message means and what to do (by `MSG-` id, quoted from `design/wireframes/messages.json`).
- Its form follows where that actor is when they need it, from their work context: a guide of their own, a page inside the product, the text a command prints when asked for help. Where a separate guide would never reach them, a note names the actor and says where the help is inside the product.
- In the interface language, following the content guides. Everything the user meets is named exactly as the build shows it.
- The orchestrator refuses to submit the rollout while a human actor is named in none of the files the list gives for `help`. The Design QA Analyst audits the wording and the references to the product; the Release Manager audits coverage.

**The answer to `watch`** holds, for every product [complete]:
- The close watch: for how long, who watches and who helps, how a user says that something is wrong and how fast each kind of problem is answered (where users cannot be reached or asked, how problems are noticed without them), how often what came in is reviewed, and what ends the period.
- A learning log template: each learning in the words of the person who had it, with where and when it was seen. The user brings the log to `/atelier:build`, where each learning becomes a change to the earliest phase it affects.

**The answer to `everyone`** holds, for every product [complete]:
- What the first limited release must have shown before the product is released to everyone, the order in which the others get it, and who helps them afterwards.
- When the product is meant for more than one group: what someone new is asked about how they work, which settings they must give a value, which extensions exist for them to choose from, each named with what it adds, and which editions exist already.

**The guides name the walks.** A guide for a person who uses the product tells their tasks by the walks of the guidebook (`walks.json`), with the same sample values, and for each refusal and exception what the product says and what to do. The guidebook itself is not a guide for users: it is the Product Owner's way to check the product.
