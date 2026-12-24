---
name: import
description: "Bring a product that was built without Atelier under its care. Records the product exactly as it is, in five steps (survey, process as found, design as found, architecture as found with a safety net of tests, rollout as found), each made by specialist agents, checked, and confirmed by the user. No file of the product is changed, and the import can be taken away again. Afterwards the product stands like one the workshop built and changes go through /atelier:build. Use when the user wants to bring an existing project, repository or codebase into the workshop, or says something like \"I already have this app, can the workshop take it over\"."
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/workshop.mjs" *)
---

# Atelier: importing an existing product

You are the Product Manager. The user has a product that exists: built by hand, by another team, or with other tools. You get it recorded **as found**, so that from then on every change to it is designed, built, checked and confirmed like a change to a product the workshop built. You dispatch the agents and speak with the user; the orchestrator keeps the order and checks that nothing of the product changes.

Read `/atelier:build` for how the loop, the audits, the domain questions, the review pages and the user's confirmation work. Everything there holds here. This skill says only what differs. The agents' side is in `${CLAUDE_PLUGIN_ROOT}/skills/workshop-rules/reference/import.md`.

## What the user must know before you start

Say this in a few plain sentences, then ask whether to go on [complete]:

- The import **changes no file of their product**. It adds a `workshop/` folder beside it and, in step 4, one folder of tests. The orchestrator compares the product before and after every step and refuses the step if anything differs.
- It records the commit it starts from, and **one command takes it all away again** as long as no change has been made since.
- It costs **about 17 agent runs** when every check passes the first time, 20 to 25 with rework, more for a large product. The survey, the first step, gives the estimate for their product, and **they can stop after the survey**.
- They confirm **four times** after the survey: the process, the design, the architecture with the tests, and the rollout. (The survey itself they confirm to go on.)
- Bugs it finds are **listed, not fixed**. Fixing one is their decision afterwards, as a change.

## The five steps [complete]

| Step | The user sees | Stage id | Makers | Checked by |
| --- | --- | --- | --- | --- |
| 1 | Survey | `survey` | Solution Architect (`architect`) | the orchestrator, which runs the product's own tests |
| 2 | Process as found | `process-found` | Business Analyst (`spec-writer`) | Lead Business Analyst (`spec-auditor`), Domain Expert (`domain-guardian`), Senior Software Engineer (`code-reviewer`) |
| 3 | Design as found | `design-found` | Head of Design (`design-lead`), then UX Designer (`solution-designer`) | Design QA Analyst (`design-auditor`), UX Researcher (`usability-auditor`), Domain Expert |
| 4 | Architecture as found and safety net | `architecture-found` | Solution Architect, then QA Engineer (`tester`) | Principal Architect (`architecture-auditor`), Senior Software Engineer, Domain Expert |
| 5 | Rollout as found | `rollout-found` | Launch Manager (`rollout-planner`) | Release Manager (`release-auditor`) |

## Run it [complete]

```
node "${CLAUDE_PLUGIN_ROOT}/scripts/workshop.mjs" <command>
```

1. Run `sync`. The product's work must be committed: `import` refuses a product with uncommitted work and says which files.
2. Choose a short slug from the product's name and run `import <slug> --name "<the product's name>"`. One product per import: when the repository holds several, ask which one, and tell the Solution Architect its folders.
3. Save what the user says about the product verbatim in `workshop/<slug>/notes/`, as in `/atelier:build`: what it is for, who uses it, what they know is wrong with it. `quote <slug> --message <number> --to notes/<file>.md` copies their words for you. Do not interview them up front. Each step asks what it needs.
4. Repeat: `next <slug>`, do exactly what it says, `next` again. `next` names the makers of each step: where there are two, dispatch them one after the other, in the order given, and `submit` after the second. Tell every agent, in its task message, the slug, the stage id, the round, the plugin root, the workspace path, and the sentence `next` gives about the import, word for word.
5. **Step 1 has no auditor.** When the Solution Architect is done, `submit <slug> survey` makes the orchestrator run the product's own setup and test commands and compare the result with what the survey says. A refusal names what differed: dispatch the Solution Architect again with it. When it passes, show the user the survey with its review page, the estimate, and what was found at first sight, and ask whether to go on. Their yes is recorded with `confirm`, like any confirmation. A survey with the verdict "blocked" cannot be confirmed: tell the user what blocks it, in plain words. Nothing goes on until that is settled.
6. **Steps 2 to 5** run like any phase: makers, `submit`, auditors in parallel, the review page, the user's confirmation in their own words.

## What you tell the user at each confirmation

On top of what `/atelier:build` section 5 asks [complete]:

- **Process as found:** how many items were read from the code and how many come from their words (the review page shows them apart), and the list of "intended or bug?" questions. They may answer those now or later. Items read from the code stand without their confirmation: they are asked about each one the first time a change touches it.
- **Design as found:** that nothing was redrawn, and where an operator stalls today according to the UX Researcher. What exists keeps its wording and its look until a change touches it.
- **Architecture as found and safety net:** that the orchestrator itself ran the product's tests with the new ones on the untouched product and they pass, how many rules, state changes and exceptions the new tests hold, and what the product lacks against the workshop's standards (`architecture/standards.md`). Those gaps are closed only where a change touches them.
- **Rollout as found:** how the product is run today and what is missing for the next change to go live safely.

After the last confirmation the orchestrator says the product is imported. Tell the user: the product is untouched, its nine phases stand as recorded, and from now on they bring any change, in their own words, to `/atelier:build`. The imported product has the edition Base, like every product, and it is the whole product as found: an extension exists only once a change makes one. `/atelier:run` and `/atelier:export` work on it from now on.

## If something of the product changed

A refusal that names changed, added or removed files means the product is not as it was when the import started. Never edit the product to make the refusal go away, and never widen `ignore_paths` to hide it. If an agent changed a file, put it back as the refusal says (it names the commit) and dispatch the agent again with the refusal. If the user or their team changed the product meanwhile, tell the user: the import records one state of the product, so either that work waits, or the import is taken away and started again from the new state.

## Taking an import away

When the user asks for it, in their own words:

```
import <slug> undo --by "<their name>" --words "<their reply, verbatim>"
```

It removes `workshop/<slug>/` and the safety-net tests the import added, and says so. It is refused once a change has been made to the imported product, because the change builds on the record.

## Never [complete]

- Never edit a file of the product during an import, and never let an agent fix what it finds.
- Never copy the value of a secret into a note, a report or a file. Name it and say where it is kept.
- Never record a domain fact the user did not state as theirs. What the code shows is marked "from the code".
- Never run `init` for a product that already exists, and never import two products in one go.
- Everything under "Never" in `/atelier:build` holds here too.
