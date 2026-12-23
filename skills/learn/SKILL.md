---
name: learn
description: "Feed what a pilot, hypercare or a new implementation taught back into a process-factory solution. Sorts each learning (a change to the product as core, config or extension, or a usability problem, or a defect), reopens the earliest stage it touches so the change runs through every stage again, and updates the reusable catalog. Use when the user reports feedback from operators, problems seen in use, a change in the business, or wants to reuse a solution for another site or client."
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/factory.mjs" *)
---

# Process factory: learn and productize

A solution is not finished when it is deployed. Real use teaches things, and each implementation should leave the product stronger for the next one: deploy and learn, classify the learning, update the product, reuse.

```
node "${CLAUDE_PLUGIN_ROOT}/scripts/factory.mjs" <command>
```

If the path still shows a `${...}` placeholder, find `scripts/factory.mjs` inside the installed `process-factory` plugin folder.

## 1. Take the learning in

Save what the user reports, verbatim, in `factory/<slug>/notes/` as a new numbered, dated file. Operators' own words are worth more than a summary. The results of a usability test with real operators go in as `usability-results-<date>.md`, as the user gave them: the UX Researcher reads every such file at each phase it audits. If the report is vague ("they find it slow"), ask what happened, to whom, in which task, how often. Do not guess the cause.

## 2. Classify each learning

For each one, decide with the user, in plain words. The first three are the product classes of the framework: they say where a change to the product belongs. The last two change nothing in the process: the product was right and a screen or the code fell short of it.

| Kind | Meaning | Where it goes |
| --- | --- | --- |
| **Core** | True for every business that runs this process. The model was wrong or incomplete. | The spec, for everyone. |
| **Config** | The process is the same but a value, threshold, option or wording differs between sites or clients. | A setting with a default. |
| **Extension** | Truly distinctive to one site or client. | Isolated, so the next implementation can leave it out. |
| **Usability** | The process is right but people stall or err on a screen. | The design stage that owns the screen. |
| **Defect** | The software does not do what the confirmed spec says. | The build stage. |

Standardize what does not vary, configure what varies, customize only what is truly distinctive. When in doubt between config and extension, ask whether a second client would plausibly want it with a different value (config) or not at all (extension). Which kind a learning is depends on how the business works, so the user decides it. Record their words.

## 3. Reopen the earliest stage it touches

| Learning | Reopen |
| --- | --- |
| A fact about the process: actor, step, rule, record, exception, outcome, goal | `spec` |
| The name or the tone, an interaction principle, a content rule, a message that is missing or says the wrong thing, an interaction pattern of the design system | `design-direction` |
| Who does what in which order on which screen, navigation, naming | `tasks` |
| Layout and controls on a screen, where a message shows, the wording of a message | `wireframes` |
| The logo, a colour, a typeface, a token or a component of the design system | `visual-system` |
| Visual layer of a screen, behaviour of the prototype | `prototype` |
| Data model, stack, performance, integration, hosting | `architecture` |
| A defect against the confirmed spec and architecture | `build` |
| The rollout itself: scope, training, operator guides, support | `rollout` |

Group the learnings, take the earliest stage any of them touches, and run:

```
reopen <slug> <stage> --reason "<the learnings, in the user's words>"
```

The learning log in `rollout/hypercare.md` is filled in by the Implementation Manager when the rollout stage runs again, from your notes. You do not write it yourself.

Every stage from there on runs again, in order, with its audits and the user's confirmation. That is the point: a change to the process must show up in the tasks, the screens, the data model, the code, the tests and the training, and the audits prove it did. Then continue with `/process-factory:start`.

## 4. Keep the catalog

When the rerun is confirmed, update the reusable catalog in `factory/profile.md`: what this solution now offers as core, which settings exist with their defaults, which extensions exist and for whom. The next solution, or the next client for this one, starts from there.

## 5. Promote what the design proved

A component, pattern or token that this solution added for itself and that proved itself in use belongs in the shared design system, so the next solution starts with it. With the user's agreement, reopen the stage that owns it in this solution: the visual design system for a component or a token, the design direction for an interaction pattern.

```
reopen <slug> visual-system --reason "promote <what> into the design system: <what use showed, in the user's words>"
```

The Head of Design moves it from the solution's additions into the solution's copy of the system (`design/visual/system/` for the look, `design/direction/system/` for the rules), raises the version and adds a changelog line. The stages after it run again as usual, and the orchestrator publishes the new version when the user confirms the reopened stage. A promotion only adds to the system, so no other solution is interrupted: each starts from the new version the next time it runs that stage, and its user can ask to adopt it sooner, which reruns nothing.

The candidates are in the additions lists of the solution, `design/wireframes/additions.md` and `design/prototype/additions.md`, each marked with whether another solution would reuse it.

## Reusing a solution for another site or client

Do not copy the folder and edit. Start from the catalog: note what the new site says about how it works, verbatim, then compare it with the spec through the Business Analyst. Each difference is one of the kinds above. Config differences become setting values. Only extensions and core changes need a rerun through the stages.
