---
name: design-system
description: "The method and file formats of the process-factory design system: the shared, versioned design system beside profile.md (brand facts, tokens, components, interaction patterns, content guide, preview) and the per-solution design direction (interaction principles, visual direction, content guide, message catalog, system pin). Use when making or auditing a design direction, when checking screens, code or operator guides against the system, or when promoting a proven component into the system."
---

# Design system

Every solution in a workspace inherits one shared design system, so that the second solution looks, reads and behaves like the first. The design lead owns it. It is built in the first design direction of a workspace and grows only through later design directions, each audited and confirmed by the user.

The exact file formats are in [reference/formats.md](reference/formats.md).

## Two levels

| Level | Where | Holds | Changes |
| --- | --- | --- | --- |
| Shared system | `factory/design-system/` | Brand facts, tokens, components, interaction patterns, content guide, a rendered preview | Only during a design direction in progress. Each change raises the version. |
| Solution direction | `factory/<slug>/design/direction/` | Interaction principles per actor and device, the visual direction and solution-only additions, this solution's content guide, the message catalog, the pin | In the design direction stage of that solution |

## Who decides what

- **Brand facts are the user's**, like business facts: the name as shown, the logo, the colours, the typefaces, the tone. They come from the Brand section of `factory/profile.md` or from the user's notes. The design lead never invents one. With none given, it proposes a neutral starting point as an assumption that the user confirms in their own words, recorded in `system.json`. The orchestrator refuses a design direction while an assumption is unconfirmed, and the domain guardian treats an invented brand fact as blocking.
- **Tokens, components, patterns and the content guide are the design lead's craft**, built from those facts and from what the actors' work demands.

## Method for a design direction

1. **Start from the people.** For each human actor in the spec: device and screen size, one or two hands free, minutes per task, interruptions, light and noise, connectivity, the language they read and how well, how often they do each kind of work. These set the interaction principles: touch target size, density, how much fits on one screen, what is confirmed and what is not, what a supervisor sees first, how offline work behaves.
2. **Reuse before you add.** Map what the solution needs onto the system's existing patterns and components. Add to the shared system only what another solution would plausibly reuse. Keep the rest as a solution-only addition in `design/direction/`.
3. **Write the content before the screens.** The content guide fixes voice, capitalisation, numbers, dates and the message formula (what happened, then what to do). Then write the message catalog: one message for every system rule that can refuse an action (validation, permission, constraint, policy) and for every exception, in every interface language, in the glossary's words. Screen and area names are content too: the tasks stage takes them from the glossary and this guide.
4. **Make it visible.** Render every token and component in `factory/design-system/preview/index.html`: colours with their contrast, type scale, spacing, each component in each of its states, light and dark if both exist.
5. **Version and pin.** If anything in the shared system changed, raise `version` in `system.json` and add a changelog line naming this solution and what changed. Then, as the very last step, run `node "${CLAUDE_PLUGIN_ROOT}/scripts/factory.mjs" system` and write its version and digest into `design/direction/system-lock.json`.

The orchestrator refuses to submit a design direction unless: the system has all its files and a version of 1 or more; every brand fact has a value and a source; no assumption is unconfirmed; the pin matches the system as it stands; the version was raised if the contents changed under a version another solution confirmed; and every refusing rule and exception has its message.

## How the system carries across solutions

- Each solution pins the version and digest it was designed against.
- When the shared system changes later, every solution pinned to the older digest stops at its design direction, and the user decides: **adopt** it (the lead conversation reopens that solution's design direction, and every later stage runs again) or **keep the pin** (`keep-pin`, recorded with the user's words). A further change asks again.
- The hooks refuse edits to `factory/design-system/` unless some solution's design direction is in progress. A change made another way still shows, because the pins no longer match.

## Rules every later stage follows

- **Tasks** name areas and screens with the glossary and the content guide, and shape flows by the interaction principles.
- **Wireframes** use the system's patterns and place each message from the catalog where it arises, marked `data-message="MSG-01"`.
- **The prototype** uses only the pinned tokens and components, or the solution-only additions declared in the direction.
- **The build** keeps the tokens in one file named in the build plan (`tokens_path`) and takes every colour, type size and spacing from it. Every message id of the catalog appears in the code, worded as the catalog says.
- **The operator guides** at rollout name screens, buttons and messages exactly as the build shows them, and follow the content guide.

## Promoting what a solution proved

`/process-factory:learn` can promote a component or pattern that proved itself in use into the shared system. That is a change to the system, so it goes through a design direction: reopen the design direction of the solution where it was proven, with the promotion as the reason. The design lead moves it from the solution's additions into the shared system, raises the version and adds the changelog line. Every other solution is then asked to adopt it or keep its pin.
