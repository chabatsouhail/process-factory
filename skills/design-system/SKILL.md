---
name: design-system
description: "The method and file formats of the process-factory design system: the shared design system kept as published versions (brand facts, tokens, components, interaction patterns, content guide, preview), each solution's own copy of it, and the per-solution design direction (interaction principles, visual direction, content guide, message catalog). Use when making or auditing a design direction, when checking screens, code or operator guides against the system, or when promoting a proven component into the system."
---

# Design system

Every solution in a workspace inherits one shared design system, so that the second solution looks, reads and behaves like the first. The design lead owns it. It is built in the first design direction of a workspace and grows only through later design directions, each audited and confirmed by the user.

The exact file formats are in [reference/formats.md](reference/formats.md).

## Three places

| Place | Where | Holds | Who writes it |
| --- | --- | --- | --- |
| Published versions | `factory/design-system/versions/v1`, `v2`, ... | Each version of the shared system, whole and unchangeable | The orchestrator only, when the user confirms a design direction that changed the system |
| The solution's copy | `factory/<slug>/design/direction/system/` | The system this solution is designed against: brand facts, tokens, components, interaction patterns, content guide, a rendered preview | The design lead, during the design direction of that solution |
| The solution's direction | `factory/<slug>/design/direction/` | Interaction principles per actor and device, the visual direction and solution-only additions, this solution's content guide, the message catalog, the pin | The design lead; the pin by the orchestrator |

A solution always reads its own copy. The copy is part of the design direction: it is audited with it, locked with it, and stays exactly as confirmed whatever is published later. A draft change in one solution is invisible to every other solution until the user confirms it.

## Who decides what

- **Brand facts are the user's**, like business facts: the name as shown, the logo, the colours, the typefaces, the tone. They come from the Brand section of `factory/profile.md` or from the user's notes. The design lead never invents one. With none given, it proposes a neutral starting point as an assumption that the user confirms in their own words, recorded in `system.json`. The orchestrator refuses a design direction while an assumption is unconfirmed, and the domain guardian treats an invented brand fact as blocking.
- **Tokens, components, patterns and the content guide are the design lead's craft**, built from those facts and from what the actors' work demands.

## Method for a design direction

`begin` puts the system into `design/direction/system/`: the latest published version, or an empty template when nothing is published yet.

1. **Start from the people.** For each human actor in the spec: device and screen size, one or two hands free, minutes per task, interruptions, light and noise, connectivity, the language they read and how well, how often they do each kind of work. These set the interaction principles: touch target size, density, how much fits on one screen, what is confirmed and what is not, what a supervisor sees first, how offline work behaves.
2. **Reuse before you add.** Map what the solution needs onto the system's existing patterns and components. Add to the system copy only what another solution would plausibly reuse. Keep the rest as a solution-only addition in `design/direction/` (`visual.md`, `tokens.json`).
3. **Add, do not change.** A version that only adds to the one before it interrupts no other solution. A version that changes or removes a token, a component, a pattern, a content rule or a brand fact stops every solution designed against it until its user decides. So add a new token or component beside the old one where you can, and change or remove an existing one only when it is wrong, with the reason in the changelog.
4. **Write the content rules, then the catalog.** The content guide fixes voice, capitalisation, numbers, dates and the message formula (what happened, then what to do). Then write the message catalog: the interface languages of the solution, and one entry for every system rule that can refuse an action (validation, permission, constraint, policy) and for every exception, each saying in one plain sentence what the message must tell the person. You do not write the final wording: the solution designer writes it with the wireframes, where it is seen in place, and you audit it there. Screen and area names are content too: the tasks stage takes them from the glossary and this guide.
5. **Make it visible.** Render every token and component in `design/direction/system/preview/index.html`: colours with their contrast, type scale, spacing, each component in each of its states, light and dark if both exist.
6. **Number the version.** If the copy now differs from the published version it started from, set `version` in its `system.json` to the latest published number plus one and add a changelog line naming this solution and what changed. If you changed nothing, leave the version alone. You do not write the pin: the orchestrator does at submit.

The orchestrator refuses to submit a design direction unless: the system copy has all its files and a version of 1 or more; every brand fact has a value and a source; no assumption is unconfirmed; a copy that differs from every published version carries the next version number and a changelog line for it; the catalog names its languages; and every refusing rule and exception has its catalog entry.

If another solution publishes a version while yours is in audit, the orchestrator sends yours back: start from the new version in `factory/design-system/versions/`, bring your changes onto it, and number yours one higher.

## How the system carries across solutions

`factory.mjs system` lists the published versions, what kind each is, and which solution is on which.

When the user confirms a design direction whose copy changed, the orchestrator publishes it and compares it with the version before:

| The new version | What it means for another solution |
| --- | --- |
| **Only adds**: new tokens, components, patterns, guide sections, assets | Nothing. It is not interrupted and keeps its copy. Its next design direction starts from the new version by itself. |
| **Changes the look**: a token, a component, the logo, the colours, the typefaces, an asset changed or removed | It stops, and its user decides. Adopting reruns it from the **prototype** on. Its design direction, tasks and wireframes stand. |
| **Changes the rules**: an interaction pattern, a content guide section, the name, the tone, a language changed or removed | It stops, and its user decides. Adopting reruns it from the **design direction** on. |

The user's two choices are `adopt <slug>` and `keep-pin <slug>`, both recorded by the lead conversation with the user's own words, and both refused until the user has written since the version was published. Keeping is real: the solution goes on with its own copy of the older version. If a later version changes it again, the user is asked again.

The hooks refuse every edit under `factory/design-system/`. A change made there another way does not reach any solution, because each solution reads its own copy.

## Rules every later stage follows

- **Tasks** name areas and screens with the glossary and the content guide, and shape flows by the interaction principles.
- **Wireframes** use the system's patterns, write the wording of every message of the catalog in `design/wireframes/messages.json`, and place each message where it arises, marked `data-message="MSG-01"`.
- **The prototype** takes its tokens from the generated `design/prototype/tokens.css` and uses only the components of the system, the solution-only additions of the direction, and what its additions list declares.
- **The build** takes the tokens from the generated file at `tokens_path` and every message from the generated file at `messages_path`, by id.
- **The operator guides** at rollout name screens, buttons and messages exactly as the build shows them, and follow the content guide.
- A stage that needs a component, pattern or token the direction lacks declares it in its own additions list (`design/wireframes/additions.md`, `design/prototype/additions.md`, with tokens in `design/prototype/tokens.json`). The design lead approves or fails each one when it audits that stage. The factory rules give the format.

## Promoting what a solution proved

`/process-factory:learn` can promote a component or pattern that proved itself in use into the shared system. That is a change to the system, so it goes through a design direction: reopen the design direction of the solution where it was proven, with the promotion as the reason. The design lead moves it from the solution's additions into the system copy, raises the version and adds the changelog line. A promotion only adds, so no other solution is interrupted, and each gets it at its next design direction.
