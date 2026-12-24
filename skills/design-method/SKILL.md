---
name: design-method
description: "The method and file formats of the atelier design system: six layers built in six steps (principles; interaction and content; component list; foundations; tokens in three tiers; components and choosing rules), each checked by code, by the Design QA Analyst and confirmed by the Product Manager; the marks that say what each thing a person meets means, from which code computes the component; the three checks code runs at every hand-in; the shared design system kept as published versions in two parts, the rules and the look; each solution's own copy of both; the per-solution design direction (what the product does in each situation people meet more than once, its words, the message catalog) and visual design system stage (the inventory of what is used, and its look). Use when making or auditing a design direction or a visual design system, when checking an interface, code or help against the system, or when promoting a proven component into the system."
user-invocable: false
---

# How the design system is made

Every solution in a workspace inherits one shared design system, so that the second solution looks, reads and behaves like the first. The Head of Design builds it. It is written for agents: an agent is never handed a list of tokens or components to pick from. It is told what a thing means, and code gives it the one component and the one value.

## Six layers [complete]

| Layer | Holds | File |
| --- | --- | --- |
| 1 Principles | Which of two good things wins when they pull apart | `design/direction/system/principles.md` |
| 2 Interaction and content | Patterns for repeated situations and the questions that pick one; how the product writes; what a thing can **mean**; what each person needs to read and to hit | `design/direction/system/patterns.json`, `content-guide.md`, `design/direction/meanings.json`, `messages.json` |
| 3 Foundations | Ten questions answered in words: colour, typography, spacing, sizing, layout, shape, elevation, icons, motion, timing | `design/visual/system/foundations.json` |
| 4 Tokens | Three tiers: primitive values, semantic tokens that say what a value is for, component tokens | `design/visual/system/tokens.json` |
| 5 Components | Each component with its variants, states, parts, and the token each property takes; the questions that turn a mark into one component and variant | `design/visual/system/components.json`, `choosing.json` |
| 6 Screens | Places, their states, and a mark on every thing a person meets | `design/wireframes/marks.json`, then the prototype and the product |

## How a designer agent knows what to use [complete]

1. In phase 4 the UX Designer marks each thing a person meets with what it **means** (a meaning of layer 2), how much it weighs if it is an action (`main`, `support`, `quiet`), and the pattern of its place. It names no component.
2. In phase 5 the choosing rules are written as questions code can answer about a mark.
3. The orchestrator asks those questions for every mark and writes the answer to `design/visual/choices.json`: one component and one variant per mark. The same marks give the same answer every time.
4. The UI Designer and the Software Engineer build each mark as the component the file names. Nobody picks by eye, and nobody edits that file.

## Six steps, each confirmed before the next [complete]

| Step | Phase | Builds | Guide |
| --- | --- | --- | --- |
| 1 Principles | 2 | Layer 1 | [step-1-principles.md](step-1-principles.md) |
| 2 Interaction and content | 2 | Layer 2 | [step-2-interaction-and-content.md](step-2-interaction-and-content.md) |
| 3 Component list | 5 | Which components the marks need | [step-3-component-list.md](step-3-component-list.md) |
| 4 Foundations | 5 | Layer 3 | [step-4-foundations.md](step-4-foundations.md) |
| 5 Tokens | 5 | Layer 4 | [step-5-tokens.md](step-5-tokens.md) |
| 6 Components and choosing rules | 5 | Layer 5 | [step-6-components-and-choosing-rules.md](step-6-components-and-choosing-rules.md) |

Each step goes through the same four hands, in this order:

1. The **Head of Design** builds the step, and only that step, from its guide. `step <slug> submit`.
2. The **orchestrator** checks it with code. What code can decide the same way every time is decided there, and a step that fails is not handed on.
3. The **Design QA Analyst** checks what code cannot: whether it is right for this product. It writes `reports/<stage>/steps/step-<n>-r<round>.md`. `step <slug> check --agent design-auditor --report <file>`.
4. The **Product Manager** (the lead conversation) reads the step and the report and confirms it with the reason, or sends it back with what must change: `step <slug> confirm --why "..."` or `step <slug> back --why "..."`. The user is not asked at each step. They are shown every reason when they confirm the phase.

The maker of a step never checks it. A step sent back twice is built again with more effort, and one sent back a third time with a stronger model: `next` says so.

Steps build on each other: 2 on 1, 5 on 4, 6 on 3 and 5. An earlier step can be opened again (`step <slug> reopen <n> --why "..."`). When it is confirmed with other content, only the steps that build on it run again. A step whose files are, byte for byte, those of the published design system is confirmed as it stands, so the second product of a workspace only goes through the steps it changes.

Steps 3 and 6 need the marks. A product whose phase 4 does not apply has none, and runs steps 1, 2, 4 and 5.

## What code checks at every hand-in [complete]

Whether a prototype or a product follows the design system is decided by code, at the hand-in of the prototype, of every sprint, and of the whole build. Nobody audits it, and the maker is not asked.

| Check | What it reads | What fails |
| --- | --- | --- |
| **Source** | The files of the prototype, or the interface code the build plan names | A look value that is not a token (a raw colour, size, font or duration); a component built outside the one components folder; a second definition of a component |
| **Choice** | What shows, against `design/visual/choices.json` | A mark that shows as another component or variant than the rules gave; a mark that does not show; something a person can act on that has no mark |
| **Running result** | Every place in every state the marks list, opened for real: a page in a browser, the output of a terminal, the speech sent to a voice | A value in use that is not the token the component definition names, wherever it came from (a style set by script, a library's own look); a message whose text is not the catalogue's wording; a place or a state that cannot be opened |

Things are told apart by markers. In a browser: `data-ds="<component>"`, `data-variant="<variant>"`, `data-part="<part>"` on parts other than the root, `data-mark="MK-01"`, `data-message="MSG-01"`. In a terminal and in speech the same facts travel as marks the reader strips; the formats are in [reference/formats.md](reference/formats.md). How each place is brought into each state is written in an openers file: by the UI Designer for the prototype (`design/prototype/openers.json`), by the QA Engineer for the product (inside a test folder, named in the build plan).

Two exceptions exist, and each is proven by code, never claimed:

- **A value the person supplies** (a label colour they picked). `design/visual/exceptions.json` names the attribute of the spec that holds it; the element carries `data-from="<entity>.<attribute>"`.
- **Content embedded from someone else** (a map, a payment form). The file names the outside service, and the build plan lists it under `outside_services`; the element carries `data-embed="<service>"`.

A logo or a picture is compared by fingerprint with the file under `design/visual/system/assets/`. Anything else that is lacking is added to the design system by the Head of Design, through the step that owns it. It is never worked around.

## Two parts, published together [complete]

| Part | Holds | Made in |
| --- | --- | --- |
| **Rules** | Principles, patterns, the content guide, the name as shown, the tone, the interface languages | The **design direction**, right after the spec |
| **Look** | The brand facts of the look, foundations, tokens, components, choosing rules | The **visual design system** phase, after the wireframes and before the prototype |

The exact file formats are in [reference/formats.md](reference/formats.md).

## Three places [complete]

| Place | Where | Holds | Who writes it |
| --- | --- | --- | --- |
| Published versions | `workshop/design-system/versions/v1`, `v2`, ..., each with `rules/` and `look/` | Each version of the shared system, whole and unchangeable | The orchestrator only, when the user confirms a stage that changed its part |
| The solution's copy | `workshop/<slug>/design/direction/system/` (rules) and `workshop/<slug>/design/visual/system/` (look) | The system this solution is designed against | The Head of Design, each part during the stage that owns it |
| The solution's own design | `workshop/<slug>/design/direction/` and `workshop/<slug>/design/visual/` | What this solution does in each situation, its own words, the message catalog; the marks, the choices code made from them, and the exceptions; the two pins | The Head of Design; the pins by the orchestrator |

A solution always reads its own copy. Each part is audited and locked with its stage, and stays exactly as confirmed whatever is published later. A draft change in one solution is invisible to every other solution until the user confirms it.

One line of version numbers covers both parts. A stage that changes its part publishes the next version, and the other part is carried into it unchanged. In a new workspace the first design direction publishes version 1 (rules, no look yet) and the first visual design system stage publishes version 2 (the same rules, plus the look).

## Who decides what [complete]

- **Brand facts are the user's**, like domain facts. The name as shown and the tone belong to the rules and are settled at the design direction. What makes the product recognisable to the eye or the ear belongs to the look and is settled at the visual design system stage, not earlier: the look names those facts itself, one or more, under names of the product's own. Most products with screens name a logo, colours and typefaces, and the empty template carries those three names; they are where the answer often starts, not what it must be. They come from the Brand section of `workshop/profile.md` or from the user's notes. The Head of Design never invents one. With none given, it proposes a neutral starting point as an assumption that the user confirms in their own words, recorded in the part's manifest (`system.json` or `look.json`). The orchestrator refuses the stage while an assumption is unconfirmed, and the Domain Expert treats an invented brand fact as blocking.
- **Patterns, the content guide, tokens and components are the Head of Design's craft**, built from those facts and from what the actors' work demands.

## Method for a design direction

`begin` puts the rules into `design/direction/system/`: those of the latest published version, or an empty template when nothing is published yet. An older workspace whose patterns were prose is moved to the new files by `begin`, which says what it moved. In this order [complete]:

1. **Start from the people.** For each human actor, take the lines of their work context in the spec: where they are and what else they are doing, what they use the product with and what that lacks, how long they have each time and how often they come to it, what interrupts them, the language they read. For each line ask one question: what must the product do, or never ask of this person, because of it? Each answer is a rule of the direction for that actor in `interaction.md`, with a value where one can be set, and it names the line it follows from.
2. **Say what the interface is**, in `interface.json`: the form of phases 4 to 6, and how the product is read when it runs (`read_as`: `browser`, `terminal` or `speech`).
3. **Step 1, principles**, then **step 2, interaction and content**, each through its four hands.
4. **Reuse before you add, and add rather than change.** A version that only adds interrupts no other solution. One that changes or removes a principle, a pattern, a content rule, the name, the tone or a language stops every solution designed against it until its user decides.
5. Finish `interaction.md` and the solution's own `content-guide.md`, then hand the phase in.

You do not number the version or write the changelog: the orchestrator does both at the hand-in, from what its comparison finds.

The orchestrator refuses to submit a design direction unless: both steps are confirmed and unchanged since; the list of the phase holds; the rules copy has all its files; the name and the tone have a value and a source; no assumption is unconfirmed; the catalog names its languages; and every refusing rule and exception has its catalog entry.

## Method for a visual design system

`begin` puts the look into `design/visual/system/`: that of the latest published version, or an empty template. A look whose tokens were one flat list is moved by `begin`: the names stay, as semantic tokens, and the values move to primitives, so no generated name changes and the comparison reports that the new version only adds. The wireframes and their marks are confirmed by now. In this order [complete]:

1. **Find what makes it recognisable**, by three questions: what does the user already show the world under this name; where in this interface does a person meet each of those things; is there a place where a person could not tell whose product this is, and does that matter for what they do there? Each thing found is a brand fact of `look.json`, with its source.
2. **Steps 3 to 6**, each through its four hands: the component list, the foundations, the tokens, the components and choosing rules.
3. **Reuse before you add, and add rather than change.** A changed or removed token, component or brand fact stops every solution designed against it, and taking it reruns that solution from its prototype.
4. Write `visual.md`: where each brand fact shows, and how the look is applied here.

The orchestrator writes `design/visual/choices.json` and the preview page itself at step 6, and numbers the version at the hand-in. A file `design/visual/tokens.json` of solution-only tokens is refused: a value that is lacking is added to the design system.

The orchestrator refuses to submit the phase unless: every step is confirmed and unchanged since; the list of the phase holds; the look names one brand fact or more, each with a value and a source; and no assumption is unconfirmed.

If another solution publishes a version while yours is in audit, the orchestrator carries on when yours only adds to it. When yours changes or removes something of the newer version, it sends yours back: bring your changes onto the new version.

## How the system carries across solutions

`workshop.mjs system` lists the published versions, what kind each is, and which version each solution is on for its rules and for its look.

When the user confirms a stage whose part changed, the orchestrator publishes it and compares it with the version before. One of three things follows [complete]:

| The new version | What it means for another solution |
| --- | --- |
| **Only adds**: new tokens, components, patterns, guide sections, assets | Nothing. It is not interrupted and keeps its copy. Its next design direction or visual design system stage starts from the new version by itself. |
| **Changes the look**: a token, a component, a brand fact or an asset changed or removed | A solution that has confirmed its visual design system stage stops, and its user decides. Taking it reruns it from the **prototype** on. Its design direction, tasks, wireframes and visual design system stage stand. A solution that has not reached that stage is not interrupted. |
| **Changes the rules**: an interaction pattern, a content guide section, the name, the tone, a language changed or removed | It stops, and its user decides. Taking it reruns it from the **design direction** on. |

The user's two choices are `take-version <slug>` and `keep-pin <slug>`, both recorded by the Product Manager (the lead conversation) with the user's own words, and both refused until the user has written since the version was published. Keeping is real: the solution goes on with its own copy of the older version. If a later version changes it again, the user is asked again.

The hooks refuse every edit under `workshop/design-system/`. A change made there another way does not reach any solution, because each solution reads its own copy. `workshop/<slug>/design-system/index.html` is a page the orchestrator makes from the files for the user to look at (`/atelier:design-system`). No agent works from it.

## Rules every later stage follows [complete]

- **Tasks** name every place with the glossary and the content guide, and keep each actor's most frequent task within the count of actions the direction set.
- **Wireframes** follow the patterns, write the wording of every message of the catalog in `design/wireframes/messages.json`, and mark every thing a person meets in `design/wireframes/marks.json`: its meaning, its weight if it is an action, the states it shows in, its message. Every situation of the spec that needs showing has a mark.
- **The visual design system** lists and defines the components the marks need, and only those.
- **The prototype** takes every value from the generated `design/prototype/tokens.css` and `components.css`, and shows each mark as the component `design/visual/choices.json` names. The orchestrator writes both files at the hand-in and runs the three checks.
- **The build** takes the tokens, the component styles, every message and every setting from the generated files the build plan names, builds each component once in the components folder, and is checked the same way at every sprint and at the end.
- **The help for the people who use the product**, at rollout, names everything the user meets exactly as the build shows it, and follows the content guide.
- A phase that needs something the system lacks does not add it on the side. The Product Manager reopens the phase that owns it, and the Head of Design adds it through its step.

## Promoting what a solution proved

A component or pattern that proved itself in use can be promoted into the shared system. The user asks for it through `/atelier:build`. It is a change to the system, so it goes through the stage that owns the part: reopen the visual design system stage of the solution where a component or token was proven, or its design direction for an interaction pattern, with the promotion as the reason. The Head of Design adds it to the system copy through the step that owns it, and the orchestrator numbers the version. A promotion only adds, so no other solution is interrupted, and each gets it the next time it runs that stage.
