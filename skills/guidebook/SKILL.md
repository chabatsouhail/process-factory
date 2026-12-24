---
name: guidebook
description: "Bring up the guidebook of an Atelier solution at any time: every workflow of the product as walks the user can follow step by step, as far as the work has come, from the story in phase 1 to click-by-click instructions with pictures on the prototype and the product. Use when the user asks for the guidebook or the walkthrough, asks what they should test or check, pastes results that start with \"My guidebook results\", or wants a product that was started before the guidebook to get one."
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/workshop.mjs" *)
---

# Atelier: the guidebook

The guidebook is how the Product Owner checks the product. It holds every workflow as **walks**: concrete examples with named people and sample values, one for the plain case, one for each branch, each refusal and each exception. It grows with the phases: the story (phase 1), the steps of each task (3), where each step happens (4), then what to click and type in the prototype (6) and in the product (8), with a picture of each action. The orchestrator makes it from the files as they stand and writes every instruction itself, from what it found when it followed the walk. You never write, shorten or retell a walk in its place.

```
node "${CLAUDE_PLUGIN_ROOT}/scripts/workshop.mjs" guidebook <slug>
node "${CLAUDE_PLUGIN_ROOT}/scripts/workshop.mjs" guidebook <slug> record
node "${CLAUDE_PLUGIN_ROOT}/scripts/workshop.mjs" guidebook <slug> withdraw <walk> --by "<name>" --words "<their reply>"
node "${CLAUDE_PLUGIN_ROOT}/scripts/workshop.mjs" guidebook <slug> open <phase>
node "${CLAUDE_PLUGIN_ROOT}/scripts/workshop.mjs" guidebook <slug> add <phase>
```

If the path still shows a `${...}` placeholder, find `scripts/workshop.mjs` inside the installed `atelier` plugin folder. With one solution in the workspace, use its slug; with several, ask which (`status` lists them).

## When the user asks for the guidebook

Run `guidebook <slug>`. It writes one page, `workshop/<slug>/guidebook/index.html`, and changes nothing else. Then [complete]:

1. Get the page in front of them the way this session allows: attach or publish the file if you can, give its path in a terminal session, or say where it is in the repository. Never paste its contents and never rebuild it.
2. Say in two or three plain sentences how far it goes for this product now, from the lines the command printed: how many walks, which phase each is at, and which they have already marked.
3. Tell them the ten-minute route the command names, and how to use the page: each walk opens with its goal, so they can try it before they open the steps; they mark each walk "Works" or "Something's wrong", press "Copy my results" and paste what it copies into the chat.
4. If a walk is marked as changed since they checked, say which.

## When the user pastes their results

A message that starts with "My guidebook results" holds their marks. Run `guidebook <slug> record`: it reads the marks from their own message, and you pass it nothing. Then [complete]:

- Tell them what was recorded, in one line.
- For each walk marked as wrong, the command prints their comment. Decide which phase the fault belongs to by what they wrote, and say so to them: the story is phase 1, the order of the steps phase 3, where things are phase 4, how it looks or responds phases 5 and 6, what the product really does phase 8. If that phase is in progress, hand their words to its maker (the `build` skill, section 5, as for a comment). If it is confirmed, it is reopened with their words as the reason (`build` skill, section 6). Save their words in `notes/` first, word for word.
- A wrong mark blocks every confirmation until they mark the walk as working on a fresh guidebook, or say the mark no longer stands. Only then: `guidebook <slug> withdraw <walk> --by "<their name>" --words "<their reply, word for word>"`.
- For marks the command could not record because the guidebook changed since their page was made, give them the fresh page and ask them to look at those walks again.

Never record a mark the user did not paste, never mark a walk for them, and never treat your own check of a walk as theirs. In a takeover no walk is marked.

## A product that was begun before the guidebook

`guidebook <slug>` says so. Such a product can be caught up without opening any phase again: each confirmed phase gains its layer, one at a time, and stays confirmed. Tell the user what it takes before you start: one run of the Business Analyst and one each of the Lead Business Analyst and the Domain Expert for the walks, then one run of a maker for each further confirmed phase, and a browser run for the prototype and the product. Then, in this order [complete]:

1. `guidebook <slug> open spec`. Dispatch the Business Analyst (`atelier:spec-writer`) with the task "catch the guidebook up: write walks.json" and what the command printed. Then dispatch a fresh Lead Business Analyst (`atelier:spec-auditor`) and a fresh Domain Expert (`atelier:domain-guardian`) in parallel, each told the guidebook is being caught up and to save `reports/guidebook/<agent>.md`. On a fail, the Business Analyst corrects the walks and fresh auditors read them again. Then `guidebook <slug> add spec`.
2. Give the user the guidebook now. The walks are the part only they can judge: is this how it goes? Do not wait for their marks to carry on.
3. For each further phase the command names as next (`tasks`, `wireframes`, `prototype`, `build`): `guidebook <slug> open <phase>`, dispatch the role it names (UX Designer `atelier:solution-designer`, UI Designer `atelier:ui-designer`, QA Engineer `atelier:tester`) with what it printed, then `guidebook <slug> add <phase>`. The orchestrator checks each layer itself and follows the routes in a browser.
4. When the last layer is added, the command offers one more thing: marking which statements of phase 1 are the user's own words and which the team proposed. `guidebook <slug> open origins`, dispatch the Business Analyst (`atelier:spec-writer`) with the task "mark where each statement of the confirmed spec comes from" and what the command printed, then a fresh Domain Expert (`atelier:domain-guardian`) told the same and to save `reports/guidebook/origins-domain-guardian.md`, then `guidebook <slug> add origins`. Tell the user the two numbers it prints, and that the statements marked as proposed are the ones to read first.
5. When `add` refuses because a walk cannot be followed through what was confirmed, that is a real fault of that phase, found late. Tell the user plainly which walk and where it stops, and ask whether to reopen the phase. Do not ask the maker to bend the layer around it.

A phase that is not confirmed yet needs no catching up: it adds its layer when it is handed in.
