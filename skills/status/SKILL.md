---
name: status
description: "Show where an atelier solution stands, in plain words - which phase it is in (or which step of an import), which sprint of the build, what a running change touches, who is working or checking, what passed, what failed and why, what waits on the user, and which domain questions are open. Use when the user asks where things are, what is next, what is waiting on them, or what an auditor found."
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/workshop.mjs" *)
---

# Atelier: status

Report where things stand. Change nothing: this skill runs only the read-only commands.

```
node "${CLAUDE_PLUGIN_ROOT}/scripts/workshop.mjs" status [slug]
node "${CLAUDE_PLUGIN_ROOT}/scripts/workshop.mjs" next <slug>
node "${CLAUDE_PLUGIN_ROOT}/scripts/workshop.mjs" sprint <slug>
node "${CLAUDE_PLUGIN_ROOT}/scripts/workshop.mjs" check <slug>
node "${CLAUDE_PLUGIN_ROOT}/scripts/workshop.mjs" trace <slug>
node "${CLAUDE_PLUGIN_ROOT}/scripts/workshop.mjs" guidebook <slug> --json
node "${CLAUDE_PLUGIN_ROOT}/scripts/workshop.mjs" costs <slug>
node "${CLAUDE_PLUGIN_ROOT}/scripts/workshop.mjs" changes <slug>
node "${CLAUDE_PLUGIN_ROOT}/scripts/workshop.mjs" system
node "${CLAUDE_PLUGIN_ROOT}/scripts/workshop.mjs" branch
```

If the path still shows a `${...}` placeholder, find `scripts/workshop.mjs` inside the installed `atelier` plugin folder.

Speak in the titles the user knows: the phase by its number and title (phase 3, Task Analysis and Information Architecture), each role by its title (UX Designer, QA Engineer). `status` and `next` print both the titles and the ids.

Then tell the user, in this order and in plain words [complete]:

0. **A takeover**, when `status` shows one: that it is running, since when and with which limits; or that one ended and phases it confirmed for them are still theirs to keep or reopen. Name those phases, say that `workshop/while-you-were-away.html` lists everything that was decided, riskiest first, and that nothing is exported until they have kept each one.
1. **What waits on them**, if anything: a phase to confirm, with its review page (`next` names it as `review_page`; say where it is or attach it if the session can), questions to answer. Lead with this.
2. **Where the solution is**: the current phase, its round, and whether a maker is working or auditors are checking. In phase 8, the sprints from `sprint <slug>`: how many of how many are done, which one is being built or checked, and what the last one that passed delivers.
3. **What is confirmed**, one line per phase, with the date. For a product that was imported, say which phases still stand "as found". While a product is being imported, the five steps take the place of the nine phases.
4. **A change that is running**, from `changes <slug>`: what changed, which phases ran or will run again and why, and which kept their confirmation and on what evidence. Quote the orchestrator's reasons; do not judge for yourself what a change touches.
5. **The editions**, when there are any besides Base: each with the extensions it includes, how many settings differ from the standard, the release it was last exported at, and whether that export misses what changed since, as `status` lists them. Say it plainly when an edition is written and the user has not agreed to it, or changed since they agreed, or has not been tested since it or the product changed: such an edition cannot be exported, and `/atelier:build` settles it.
   A confirmation marked "not checked against their messages" was recorded while the check of the user's words was switched off: say so.
6. **What came back**, if a phase or a sprint failed or an upstream phase was reopened: the reason in one or two sentences, taken from the audit reports under `reports/<stage>/` or `reports/build/sprints/<slice>/`.
7. **Open questions and proposals not yet answered**, from `questions <slug>` (the register of what agents asked, with what is still open) and from `check` (the questions of the spec, and how many statements of phase 1 are the user's words, agreed, or still proposed), brand questions from the Head of Design included.
8. **The design system**, when it matters: which version this solution is designed against for its rules and for its look, from `system`, whether a newer version only adds to it (nothing to do) or changes it (the user decides to take it or keep theirs), and whether this solution's own design direction or visual design system stage will publish a new version when confirmed.
9. **Where the work is saved**, when they ask or when something is off: the branch from `branch`. Work is saved after every step, confirmed or not.

When they ask what the work costs, or which checks are worth it, `costs <slug>` gives the agent runs per phase and which checks found something. Give the numbers and say what they do not hold (the command prints it). Never propose to skip a check on them yourself: that is the user's decision, after more than one product.

Say honestly how things were checked: before phase 8 on paper, from phase 8 on by tests that run.

Keep it short. Use the user's words for things, not ids. Offer the review pages and the report files by name if they want detail, and say that `/atelier:build` carries the work on, and takes any change they want, in their own words; `/atelier:run` lets them try an edition, and `/atelier:export` delivers one.
