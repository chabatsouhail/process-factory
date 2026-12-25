---
name: guidebook
description: "Bring up the guidebook of an Atelier solution at any time: every workflow of the product as walks the user can follow step by step, as far as the work has come, from the story in phase 1 to click-by-click instructions with pictures on the prototype and the product. Use when the user asks for the guidebook or the walkthrough, asks what they should test or check, or pastes results that start with \"My guidebook results\"."
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/workshop.mjs" *)
---

# Atelier: the guidebook

The guidebook is how the Product Owner checks the product. It holds every workflow as **walks**: concrete examples with named people and sample values, one for the plain case, one for each branch, each refusal and each exception. It grows with the phases: the story (phase 1), the steps of each task (3), where each step happens (4), then what to click and type in the prototype (6) and in the product (8), with a picture of each action. The orchestrator makes it from the files as they stand and writes every instruction itself, from what it found when it followed the walk. You never write, shorten or retell a walk in its place.

```
node "${CLAUDE_PLUGIN_ROOT}/scripts/workshop.mjs" guidebook <slug>
node "${CLAUDE_PLUGIN_ROOT}/scripts/workshop.mjs" guidebook <slug> record
node "${CLAUDE_PLUGIN_ROOT}/scripts/workshop.mjs" guidebook <slug> withdraw <walk> --by "<name>" --words "<their reply>"
```

If the path still shows a `${...}` placeholder, find `scripts/workshop.mjs` inside the installed `atelier` plugin folder. With one solution in the workspace, use its slug; with several, ask which (`status` lists them).

## When the user asks for the guidebook

Run `guidebook <slug>`. It writes one page, `workshop/<slug>/guidebook/index.html`, and changes nothing else. Then [complete]:

1. Get the page in front of them the way this session allows: attach or publish the file if you can, give its path in a terminal session, or say where it is in the repository. Never paste its contents and never rebuild it.
2. Say in two or three plain sentences how far it goes for this product now, from the lines the command printed: how many walks, which phase each is at, and which they have already marked.
3. Tell them the ten-minute route the command names, and how to use the page: each walk opens with its goal, so they can try it before they open the steps; they mark each walk "Works" or "Something's wrong", press "Copy my results" and paste what it copies into the chat.
4. If a walk is marked as changed since they checked, say which.

## When the user pastes their results

A message that starts with "My guidebook results" holds their marks on the walks and, in phase 1, their answers to the team's proposals. Run `guidebook <slug> record`: it reads both from their own message, and you pass it nothing. Then [complete]:

- For each proposal they asked to change, the command prints their comment. Save their words in `notes/` (`quote`), and hand them to the Business Analyst as a comment on phase 1 (the `build` skill). Phase 1 is not confirmed while a change they asked for is unanswered: the statement is reworded or removed, and they see it again.
- Tell them what was recorded, in one line.
- For each walk marked as wrong, the command prints their comment. Decide which phase the fault belongs to by what they wrote, and say so to them: the story is phase 1, the order of the steps phase 3, where things are phase 4, how it looks or responds phases 5 and 6, what the product really does phase 8. If that phase is in progress, hand their words to its maker (the `build` skill, section 5, as for a comment). If it is confirmed, it is reopened with their words as the reason (`build` skill, section 6). Save their words in `notes/` first, word for word.
- A wrong mark blocks every confirmation until they mark the walk as working on a fresh guidebook, or say the mark no longer stands. Only then: `guidebook <slug> withdraw <walk> --by "<their name>" --words "<their reply, word for word>"`.
- For marks the command could not record because the guidebook changed since their page was made, give them the fresh page and ask them to look at those walks again.

Never record a mark or an answer the user did not paste, never mark a walk or agree to a proposal for them, and never treat your own check as theirs. In a takeover no walk is marked and no proposal is agreed.
