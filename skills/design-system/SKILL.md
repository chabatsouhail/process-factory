---
name: design-system
description: "The method and file formats of the atelier design system: the shared design system kept as published versions in two parts, the rules (interaction patterns, content guide, name, tone) and the look (logo, colours, typefaces, tokens, components, preview); each solution's own copy of both; the per-solution design direction (interaction principles, content guide, message catalog) and visual design system stage (component inventory, visual direction). Use when making or auditing a design direction or a visual design system, when checking screens, code or operator guides against the system, or when promoting a proven component into the system."
---

# Design system

Every solution in a workspace inherits one shared design system, so that the second solution looks, reads and behaves like the first. The Head of Design owns it. It has two parts, each made at the point in a run where enough is known to make it well:

| Part | Holds | Made in | Why then |
| --- | --- | --- | --- |
| **Rules** | Interaction patterns, the content guide, the name as shown, the tone, the interface languages | The **design direction**, right after the spec | Tasks and wireframes depend on them: how a form behaves, how a refusal is worded |
| **Look** | Logo, colours, typefaces, tokens, styled components, a rendered preview | The **visual design system** stage, after the wireframes and before the prototype | Only then is it known which components the screens really use. Nothing before the prototype needs a colour |

The exact file formats are in [reference/formats.md](reference/formats.md).

## Three places

| Place | Where | Holds | Who writes it |
| --- | --- | --- | --- |
| Published versions | `workshop/design-system/versions/v1`, `v2`, ..., each with `rules/` and `look/` | Each version of the shared system, whole and unchangeable | The orchestrator only, when the user confirms a stage that changed its part |
| The solution's copy | `workshop/<slug>/design/direction/system/` (rules) and `workshop/<slug>/design/visual/system/` (look) | The system this solution is designed against | The Head of Design, each part during the stage that owns it |
| The solution's own design | `workshop/<slug>/design/direction/` and `workshop/<slug>/design/visual/` | Interaction principles, this solution's content guide, the message catalog; the component inventory, the visual direction and solution-only additions; the two pins | The Head of Design; the pins by the orchestrator |

A solution always reads its own copy. Each part is audited and locked with its stage, and stays exactly as confirmed whatever is published later. A draft change in one solution is invisible to every other solution until the user confirms it.

One line of version numbers covers both parts. A stage that changes its part publishes the next version, and the other part is carried into it unchanged. In a new workspace the first design direction publishes version 1 (rules, no look yet) and the first visual design system stage publishes version 2 (the same rules, plus the look).

## Who decides what

- **Brand facts are the user's**, like domain facts. The name as shown and the tone belong to the rules and are settled at the design direction. The logo, the colours and the typefaces belong to the look and are settled at the visual design system stage, not earlier. They come from the Brand section of `workshop/profile.md` or from the user's notes. The Head of Design never invents one. With none given, it proposes a neutral starting point as an assumption that the user confirms in their own words, recorded in the part's manifest (`system.json` or `look.json`). The orchestrator refuses the stage while an assumption is unconfirmed, and the Domain Expert treats an invented brand fact as blocking.
- **Patterns, the content guide, tokens and components are the Head of Design's craft**, built from those facts and from what the actors' work demands.

## Method for a design direction

`begin` puts the rules into `design/direction/system/`: those of the latest published version, or an empty template when nothing is published yet.

1. **Start from the people.** For each human actor in the spec: device and screen size, one or two hands free, minutes per task, interruptions, light and noise, connectivity, the language they read and how well, how often they do each kind of work. These set the interaction principles: touch target size, density, how much fits on one screen, what is confirmed and what is not, what a supervisor sees first, how offline work behaves.
2. **Reuse before you add.** Map what the solution needs onto the system's existing patterns. Add to the rules copy only what another solution would plausibly reuse. Keep the rest in this solution's `interaction.md` and `content-guide.md`.
3. **Add, do not change.** A version that only adds to the one before it interrupts no other solution. A version that changes or removes a pattern, a content rule, the name, the tone or a language stops every solution designed against it until its user decides. So add beside the old where you can, and change or remove only what is wrong, with the reason in the changelog.
4. **Write the content rules, then the catalog.** The content guide fixes voice, capitalisation, numbers, dates and the message formula (what happened, then what to do). Then write the message catalog: the interface languages of the solution, and one entry for every system rule that can refuse an action (validation, permission, constraint, policy) and for every exception, each saying in one plain sentence what the message must tell the person. You do not write the final wording: the UX Designer writes it with the wireframes, where it is seen in place, and you audit it there. Screen and area names are content too: the tasks stage takes them from the glossary and this guide.
5. **Describe patterns by behaviour.** A pattern says what happens and names the kinds of control it needs in plain words (a list, a confirmation, a status badge). It sets no colour, size or spacing. Those come with the look.
6. **Number the version.** If the copy now differs from the published version it started from, set `version` in its `system.json` to the latest published number plus one and add a changelog line naming this solution and what changed. If you changed nothing, leave the version alone. You do not write the pin: the orchestrator does at submit.

The orchestrator refuses to submit a design direction unless: the rules copy has all its files and a version of 1 or more; the name and the tone have a value and a source; no assumption is unconfirmed; a copy that differs from every published version carries the next version number and a changelog line for it; the catalog names its languages; and every refusing rule and exception has its catalog entry.

## Method for a visual design system

`begin` puts the look into `design/visual/system/`: that of the latest published version, or an empty template when the workspace has no look yet. The wireframes are confirmed by now.

1. **Take the inventory.** Read every confirmed wireframe and list each component the screens use, with the screens that use it and the states they show: `design/visual/visual.md` starts with this table. It is the scope of your work.
2. **Reuse before you add.** Mark each row: already in the look, to add to the look (another solution would plausibly reuse it), or solution-only (`visual.md`, with tokens in `design/visual/tokens.json`). Style nothing that no screen uses. What the system already holds from earlier solutions stays.
3. **Get the brand facts of the look.** Logo, colours, typefaces: from the user's profile or notes, each with its source in `look.json`. This is the first stage that needs them.
4. **Add, do not change.** As for the rules: a changed or removed token, component, colour, typeface or logo stops every solution designed against it, and taking it reruns that solution from its prototype. Add beside the old where you can.
5. **Make it visible.** Render every token and component in `design/visual/system/preview/index.html`: colours with their contrast, type scale, spacing, each component in each of its states, light and dark if both exist. Contrast and touch sizes meet what each actor's device and work context demand.
6. **Number the version**, in `look.json`, as for the rules.

The orchestrator refuses to submit the stage unless: the look copy has all its files and a version of 1 or more; the logo, the colours and the typefaces have a value and a source; no assumption is unconfirmed; and a changed copy carries the next version number and its changelog line.

If another solution publishes a version while yours is in audit, at either stage, the orchestrator sends yours back: start from the new version in `workshop/design-system/versions/`, bring your changes onto it, and number yours one higher.

## How the system carries across solutions

`workshop.mjs system` lists the published versions, what kind each is, and which version each solution is on for its rules and for its look.

When the user confirms a stage whose part changed, the orchestrator publishes it and compares it with the version before:

| The new version | What it means for another solution |
| --- | --- |
| **Only adds**: new tokens, components, patterns, guide sections, assets | Nothing. It is not interrupted and keeps its copy. Its next design direction or visual design system stage starts from the new version by itself. |
| **Changes the look**: a token, a component, the logo, the colours, the typefaces, an asset changed or removed | A solution that has confirmed its visual design system stage stops, and its user decides. Taking it reruns it from the **prototype** on. Its design direction, tasks, wireframes and visual design system stage stand. A solution that has not reached that stage is not interrupted. |
| **Changes the rules**: an interaction pattern, a content guide section, the name, the tone, a language changed or removed | It stops, and its user decides. Taking it reruns it from the **design direction** on. |

The user's two choices are `take-version <slug>` and `keep-pin <slug>`, both recorded by the Product Manager (the lead conversation) with the user's own words, and both refused until the user has written since the version was published. Keeping is real: the solution goes on with its own copy of the older version. If a later version changes it again, the user is asked again.

The hooks refuse every edit under `workshop/design-system/`. A change made there another way does not reach any solution, because each solution reads its own copy.

## Rules every later stage follows

- **Tasks** name areas and screens with the glossary and the content guide, and shape flows by the interaction principles.
- **Wireframes** use the system's patterns, name their controls plainly and consistently so the look can be made for them, write the wording of every message of the catalog in `design/wireframes/messages.json`, and place each message where it arises, marked `data-message="MSG-01"`.
- **The visual design system** styles the components the wireframes use, and only those.
- **The prototype** takes its tokens from the generated `design/prototype/tokens.css` and uses only the components of the system, the solution-only additions of the visual design system stage, and what its additions list declares.
- **The build** takes the tokens from the generated file at `tokens_path` and every message from the generated file at `messages_path`, by id.
- **The guides for the people who use the product**, at rollout, name everything the user meets exactly as the build shows it, and follow the content guide.
- A stage that needs something the system lacks declares it in its own additions list: an interaction pattern at the wireframes (`design/wireframes/additions.md`), a component, pattern or token at the prototype (`design/prototype/additions.md`, with tokens in `design/prototype/tokens.json`). The Head of Design approves or fails each one when it audits that stage. The workshop rules give the format.

## Promoting what a solution proved

A component or pattern that proved itself in use can be promoted into the shared system. The user asks for it through `/atelier:build`. It is a change to the system, so it goes through the stage that owns the part: reopen the visual design system stage of the solution where a component or token was proven, or its design direction for an interaction pattern, with the promotion as the reason. The Head of Design moves it from the solution's additions into the system copy, raises the version and adds the changelog line. A promotion only adds, so no other solution is interrupted, and each gets it the next time it runs that stage.
