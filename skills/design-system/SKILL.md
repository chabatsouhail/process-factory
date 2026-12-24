---
name: design-system
description: "The method and file formats of the atelier design system: the shared design system kept as published versions in two parts, the rules (interaction patterns, content guide, name, tone) and the look (what makes the product recognisable, tokens, components, preview); each solution's own copy of both; the per-solution design direction (what the product does in each situation people meet more than once, its words, the message catalog) and visual design system stage (the inventory of what is used, and its look). Use when making or auditing a design direction or a visual design system, when checking an interface, code or help against the system, or when promoting a proven component into the system."
---

# Design system

Every solution in a workspace inherits one shared design system, so that the second solution looks, reads and behaves like the first. The Head of Design owns it. It has two parts, each made at the point in a run where enough is known to make it well [complete]:

| Part | Holds | Made in | Why then |
| --- | --- | --- | --- |
| **Rules** | Interaction patterns, the content guide, the name as shown, the tone, the interface languages | The **design direction**, right after the spec | Tasks and wireframes depend on them: what the product does when it refuses, what it calls each thing |
| **Look** | The brand facts of the look (what makes the product recognisable), tokens, styled components, a preview | The **visual design system** stage, after the wireframes and before the prototype | Only then is it known what the interface really uses. Nothing before the prototype needs a look |

The exact file formats are in [reference/formats.md](reference/formats.md).

## Three places [complete]

| Place | Where | Holds | Who writes it |
| --- | --- | --- | --- |
| Published versions | `workshop/design-system/versions/v1`, `v2`, ..., each with `rules/` and `look/` | Each version of the shared system, whole and unchangeable | The orchestrator only, when the user confirms a stage that changed its part |
| The solution's copy | `workshop/<slug>/design/direction/system/` (rules) and `workshop/<slug>/design/visual/system/` (look) | The system this solution is designed against | The Head of Design, each part during the stage that owns it |
| The solution's own design | `workshop/<slug>/design/direction/` and `workshop/<slug>/design/visual/` | What this solution does in each situation, its own words, the message catalog; the inventory, the look and solution-only additions; the two pins | The Head of Design; the pins by the orchestrator |

A solution always reads its own copy. Each part is audited and locked with its stage, and stays exactly as confirmed whatever is published later. A draft change in one solution is invisible to every other solution until the user confirms it.

One line of version numbers covers both parts. A stage that changes its part publishes the next version, and the other part is carried into it unchanged. In a new workspace the first design direction publishes version 1 (rules, no look yet) and the first visual design system stage publishes version 2 (the same rules, plus the look).

## Who decides what [complete]

- **Brand facts are the user's**, like domain facts. The name as shown and the tone belong to the rules and are settled at the design direction. What makes the product recognisable to the eye or the ear belongs to the look and is settled at the visual design system stage, not earlier: the look names those facts itself, one or more, under names of the product's own. Most products with screens name a logo, colours and typefaces, and the empty template carries those three names; they are where the answer often starts, not what it must be. They come from the Brand section of `workshop/profile.md` or from the user's notes. The Head of Design never invents one. With none given, it proposes a neutral starting point as an assumption that the user confirms in their own words, recorded in the part's manifest (`system.json` or `look.json`). The orchestrator refuses the stage while an assumption is unconfirmed, and the Domain Expert treats an invented brand fact as blocking.
- **Patterns, the content guide, tokens and components are the Head of Design's craft**, built from those facts and from what the actors' work demands.

## Method for a design direction

`begin` puts the rules into `design/direction/system/`: those of the latest published version, or an empty template when nothing is published yet. In this order [complete]:

1. **Start from the people.** For each human actor, take the lines of their work context in the spec: where they are and what else they are doing, what they use the product with and what that lacks, how long they have each time and how often they come to it, what interrupts them, the language they read. For each line ask one question: what must the product do, or never ask of this person, because of it? Each answer is a rule of the direction for that actor, with a value where one can be set (the number of actions the most frequent task may take, what is asked before a step and what is not), and it names the line it follows from. What answers have often been about `[starting points]`:

   - How large what they touch must be, and how much fits in what they see at once.
   - What is confirmed before it happens and what is not.
   - What each actor meets first when they come to the product.
   - What the product does while there is no connection.

2. **Find the situations.** Which situations does a person meet more than once in this product? Go through the spec: every place where a rule can refuse, every exception, every step that waits on something or someone, every step that cannot be undone, every point where a person picks from many items or from none, every point where the work can be interrupted. Each situation found gets one answer, used everywhere it arises, with the ids of the items where it arises.
3. **Reuse before you add.** For each situation, take the pattern of the system that is for that situation. Where the system has none, write one. It goes into the system when it can be stated without this product's own subject (its entities, its actors, its words); when it names them, it stays in this solution's `interaction.md` and `content-guide.md`.
4. **Add, do not change.** A version that only adds to the one before it interrupts no other solution. A version that changes or removes a pattern, a content rule, the name, the tone or a language stops every solution designed against it until its user decides. So add beside the old where you can, and change or remove only what is wrong, with the reason in the changelog.
5. **Write the content rules, then the catalog.** The content guide fixes the voice, the one word for each thing of the spec, how whatever the product shows is written (numbers, dates, names, where it shows any), and the message formula (what happened, then what to do). Then write the message catalog: the interface languages of the solution, and one entry for every system rule that can refuse an action (`"refuses": true` in the spec) and for every exception, each saying in one plain sentence what the message must tell the person. You do not write the final wording: the UX Designer writes it with the wireframes, where it is seen in place, and you audit it there. The names of places are content too: the tasks stage takes them from the glossary and this guide.
6. **Describe patterns by behaviour.** A pattern says what happens and names the kinds of control it needs in plain words. It sets no colour, size or spacing. Those come with the look.
7. **Number the version.** If the copy now differs from the published version it started from, set `version` in its `system.json` to the latest published number plus one and add a changelog line naming this solution and what changed. If you changed nothing, leave the version alone. You do not write the pin: the orchestrator does at submit.

The orchestrator refuses to submit a design direction unless: the list of the phase holds; the rules copy has all its files and a version of 1 or more; the name and the tone have a value and a source; no assumption is unconfirmed; a copy that differs from every published version carries the next version number and a changelog line for it; the catalog names its languages; and every refusing rule and exception has its catalog entry.

## Method for a visual design system

`begin` puts the look into `design/visual/system/`: that of the latest published version, or an empty template when the workspace has no look yet. The wireframes are confirmed by now. In this order [complete]:

1. **Take the inventory.** Go through every confirmed wireframe and list each thing the interface uses that needs a look, with the places that use it and the states they show it in. It is the scope of your work.
2. **Reuse before you add.** Mark each row: already in the look, to add to the look, or solution-only (with tokens in `design/visual/tokens.json`). The test is the same as for a pattern: what can be stated without this product's own subject goes into the look; what names it stays solution-only. Style nothing that nothing uses. What the system already holds from earlier solutions stays.
3. **Find what makes it recognisable**, by three questions: what does the user already show the world under this name (from the profile's Brand section and the notes, each with where they said it); where in this interface does a person meet each of those things; is there a place where a person could not tell whose product this is, and does that matter for what they do there? Each thing found is a brand fact of `look.json`, under a name of the product's own, with its source. This is the first stage that needs them.
4. **Add, do not change.** As for the rules: a changed or removed token, component or brand fact stops every solution designed against it, and taking it reruns that solution from its prototype. Add beside the old where you can.
5. **Make it visible**, in the form `interface.json` names for this phase: every token and every row of the inventory in each of its states, in each theme the look has. For pages in a browser that is `design/visual/system/preview/index.html`. Each value the direction's rules ask for an actor is met, and shown with its number.
6. **Number the version**, in `look.json`, as for the rules.

The orchestrator refuses to submit the stage unless: the list of the phase holds; the look copy has all its files and a version of 1 or more; the look names one brand fact or more, each with a value and a source; no assumption is unconfirmed; and a changed copy carries the next version number and its changelog line.

If another solution publishes a version while yours is in audit, at either stage, the orchestrator sends yours back: start from the new version in `workshop/design-system/versions/`, bring your changes onto it, and number yours one higher.

## How the system carries across solutions

`workshop.mjs system` lists the published versions, what kind each is, and which version each solution is on for its rules and for its look.

When the user confirms a stage whose part changed, the orchestrator publishes it and compares it with the version before. One of three things follows [complete]:

| The new version | What it means for another solution |
| --- | --- |
| **Only adds**: new tokens, components, patterns, guide sections, assets | Nothing. It is not interrupted and keeps its copy. Its next design direction or visual design system stage starts from the new version by itself. |
| **Changes the look**: a token, a component, a brand fact or an asset changed or removed | A solution that has confirmed its visual design system stage stops, and its user decides. Taking it reruns it from the **prototype** on. Its design direction, tasks, wireframes and visual design system stage stand. A solution that has not reached that stage is not interrupted. |
| **Changes the rules**: an interaction pattern, a content guide section, the name, the tone, a language changed or removed | It stops, and its user decides. Taking it reruns it from the **design direction** on. |

The user's two choices are `take-version <slug>` and `keep-pin <slug>`, both recorded by the Product Manager (the lead conversation) with the user's own words, and both refused until the user has written since the version was published. Keeping is real: the solution goes on with its own copy of the older version. If a later version changes it again, the user is asked again.

The hooks refuse every edit under `workshop/design-system/`. A change made there another way does not reach any solution, because each solution reads its own copy.

## Rules every later stage follows [complete]

- **Tasks** name every place with the glossary and the content guide, and keep each actor's most frequent task within the count of actions the direction set.
- **Wireframes** use the system's patterns, name their controls plainly and consistently so the look can be made for them, write the wording of every message of the catalog in `design/wireframes/messages.json`, and place each message where it arises, marked `data-message="MSG-01"`.
- **The visual design system** styles what the wireframes use, and only that.
- **The prototype** takes its tokens from the generated `design/prototype/tokens.css` and uses only the components of the system, the solution-only additions of the visual design system stage, and what its additions list declares.
- **The build** takes the tokens from the generated file at `tokens_path` and every message from the generated file at `messages_path`, by id.
- **The help for the people who use the product**, at rollout, names everything the user meets exactly as the build shows it, and follows the content guide.
- A stage that needs something the system lacks declares it in its own additions list: an interaction pattern at the wireframes (`design/wireframes/additions.md`), a component, pattern or token at the prototype (`design/prototype/additions.md`, with tokens in `design/prototype/tokens.json`). The Head of Design approves or fails each one when it audits that stage. The workshop rules give the format.

## Promoting what a solution proved

A component or pattern that proved itself in use can be promoted into the shared system. The user asks for it through `/atelier:build`. It is a change to the system, so it goes through the stage that owns the part: reopen the visual design system stage of the solution where a component or token was proven, or its design direction for an interaction pattern, with the promotion as the reason. The Head of Design moves it from the solution's additions into the system copy, raises the version and adds the changelog line. A promotion only adds, so no other solution is interrupted, and each gets it the next time it runs that stage.
