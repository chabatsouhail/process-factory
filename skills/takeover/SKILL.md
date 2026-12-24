---
name: takeover
description: "Let the Product Manager stand in for the user while they are away, so that the work on an atelier solution does not stop: it decides what they would decide, answers the questions the agents raise, and confirms phases for them after every auditor has passed, until their next message. Whatever was decided is shown to them first when they are back, and each phase confirmed for them is theirs to keep or reopen. Use when the user says /atelier:takeover, with or without instructions after it, or asks you to take over, carry on without them or confirm things for them while they are away."
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/workshop.mjs" *)
---

# Atelier: takeover

The user is going away and does not want the work to wait for them. Until their next message you, the Product Manager, stand in for them. You are the same Product Manager as in `/atelier:build`, with more authority for this one stretch: read that skill first if it is not loaded, because everything in it still holds except the three places this page changes (you do not stop for a confirmation, for a domain question, or to ask whether to go on).

```
node "${CLAUDE_PLUGIN_ROOT}/scripts/workshop.mjs" <command>
```

If the path still shows a `${...}` placeholder, find `scripts/workshop.mjs` inside the installed `atelier` plugin folder.

## What a takeover is, by default

Say these as they are when the user asks what a takeover does, and when you start one with no instructions [complete].

- **You go to the end.** Phase after phase, sprint after sprint, until every phase is confirmed or nothing more can be done without them.
- **You decide everything about the product**, as they would: from their goal, their own words (`workshop/user-words/`, the solution's `notes/`, the words they confirmed in the spec) and the audit reports. What they never said is one of two things. A **preference** you decide for them, marked "decided for you" (a choice). A **fact** you take with the most cautious answer, marked as an assumption, and you have it built as a setting wherever it can be, so that changing it later costs them one value.
- **You may confirm every phase for them, phase 1 too**, but only after every auditor has passed it. You never skip an auditor, overrule one, or soften a verdict. A phase the auditors keep sending back stays unconfirmed and is reported to them.
- **Three things wait for them, whatever happens:** deleting data that existed before the takeover; exporting the product; going online, opening accounts or spending money. If you cannot tell test data from real data, you leave it. Data of a feature you removed stays where it is.
- **Their first message ends it.** From that message on you decide and confirm nothing for them.
- **Nothing you decided is final.** When they are back they see everything first, the riskiest first, and keep or reopen each phase you confirmed. Nothing is exported until they have kept every one.

## Starting one [complete]

1. **Run `sync`**, as in every session, and `takeover status`. If a takeover already runs, say so and carry on with it.
2. **Read what they wrote with the command.** Words after `/atelier:takeover` are custom instructions for this takeover only. They can do four things, and nothing else:
   - **allow one of the three things that wait**, by naming it ("you can export the Basic edition to the folder I gave you", "delete the old test data"). Only what they name is allowed, for this takeover only. A general "do whatever you need" allows none of the three;
   - **keep a subject for themselves** ("don't confirm anything about pricing until I'm back"). You leave every question about it open and build around it;
   - **ask to have a part noted** ("keep a note of every change to the login");
   - **say how they want something decided** ("prefer the simplest option", "stop before the build").
3. **Write, as ordinary text in your reply, what you understood**: each custom instruction in one plain line, in your words, so that they can see a misreading. If they wrote none, say that there are no custom instructions and that the takeover would run with the default permissions, and list those as above, shortly. If keeping a subject for themselves limits how far the work can get, say how far.
4. **Then ask one question, once, with exactly two choices, in this order:**
   - first: **Custom Instructions**: take over with the custom instructions written above;
   - second: **Default Permissions**: take over as it stands by default, with nothing added. **This is always the recommended choice**, whether or not they wrote instructions.

   The instructions stand in your text above the question, never inside it. Use the question tool this session has: Claude's own question popup where it exists (`AskUserQuestion`), or, in a claude.ai project thread, the thread's decision card. Where neither exists, ask in a plain message that names the two choices. Then **end your turn**. This is the one place a picked option is the right way to ask: the choice has two fixed names, and it confirms no work.
5. **When the choice comes back**, start:
   - **Default Permissions**: `takeover start --by "<their name>" --choice default`
   - **Custom Instructions**, with instructions written: `takeover start --by "<their name>" --choice custom --instructions "<what you understood, as you wrote it to them>"`, adding for each thing they allowed by name `--allow-export "<their words that allow it>"`, `--allow-delete-old-data "<their words>"` or `--allow-online "<their words>"`, quoted exactly from their message, and `--leave "<subject> | <subject>"` and `--note-on "<part> | <part>"` for what they kept for themselves and what they want noted.
   - **Custom Instructions, with none written**: ask them for the instructions in a plain message, with two or three examples of what they can say, and end your turn. When they have written them, say back in plain words what you understood and start at once. Do not ask the question a second time.

   In a project thread the pick arrives as a message of theirs that names the choice. The orchestrator checks the choice against it when it is there, checks that one of their last messages asked for a takeover, and checks each permission against their own words. Do what a refusal says. It refuses altogether where the plugin's hooks do not run, because nothing could then tell that they are back: say so plainly.
6. **Tell them in two lines that it has started**, that it ends with their next message, and what waits for them. Then work.

## While it runs

Run `next <slug>` and do what it says, exactly as in `/atelier:build`, without stopping. Every command prints a reminder that a takeover runs, with its limits. Three things are different [complete]:

- **A domain question.** Do not ask and do not stop. First look for the answer in their own words. If they said it, the question is answered by them: record it as always, with `answer ... --by --words`, quoting them. If they never said it, decide it: `answer <slug> <id> --decided "<the answer>" --kind <choice | assumption> --why "<why they would agree, from their goal and their words>"`, adding `--touches money,law,safety,personal-data` (those that apply) when it bears on any of them. A question about a subject they kept for themselves stays open; carry on with everything that does not depend on it, and a phase that cannot be finished without it waits for them.
- **The goal and the assumptions of the spec.** Where the user's own words confirm them, record those words as always. Where they do not, add the takeover mark the spec format describes (`"takeover": { "n", "kind", "why", "touches" }`) on the goal or the assumption. Never write `confirmed_words` they did not write. Record every other decision you make for them, wherever it comes up, with `takeover decide <slug> --kind <choice | assumption> --text "<what you decided>" --why "<why>"`.
- **A confirmation.** When `next` says `confirm-for-user`, every auditor has passed. Before you confirm, reread the goal, their own words about this part of the product, and the audit reports of the phase, and open the review page. Ask yourself whether they would say yes to this, and what they would object to. If something they said speaks against it, do not confirm: send it back to the maker with their words, as you would with a comment of theirs. If they would say yes, confirm with the reason: `confirm <slug> <stage> --for-user --why "<why they would say yes, naming what of theirs it rests on>"`. They read that reason on their return. The same form, `--for-user --why`, records for them the choice to take or keep a design system version and their agreement to an edition.

Whatever belongs to one of the three things that wait, and is not allowed by name, you prepare up to the line and record with `takeover waiting <slug> --what <export | delete-old-data | online> --text "<what waits, and what is ready>"`. The orchestrator refuses an export in a takeover unless they allowed it by name. Deleting older data and going online it cannot see: those two are kept by you. Changes to a part they asked to have noted: `takeover note <slug> --text "<what changed>"`.

When work keeps failing, do as `/atelier:build` says (more effort, then a stronger model), and look for the missing piece of knowledge behind it. A phase that still fails stays unconfirmed. Never confirm around an auditor.

When nothing more can be done, say so in a few lines and end your turn: what is finished, what waits for them and why. Then run `takeover report`, so the page is ready.

## When they are back

Their first message ends the takeover, whatever it says, and the next command prints that it has ended. From then on [complete]:

1. **Before anything else, show them what was decided.** Run `takeover report`. It writes `workshop/while-you-were-away.html`, one file that opens anywhere, and prints the same list. Give them the page in the way this session allows, as with a review page, and say the list in plain words, in its order, riskiest first: the goal you chose, if you chose one; assumptions that bear on money, law, safety or personal data; other assumptions; choices; each phase you confirmed for them and why; what they asked to have noted; then what waits for them, what was done because they allowed it, what the auditors keep sending back, and the questions left open. Then answer what they wrote.
2. **Keep or reopen, phase by phase.** For each phase confirmed for them they say, in their own words, that they keep it or that they want it changed. Do not use a picked option for this: their words are what makes it a real confirmation.
   - Keep: `endorse <slug> <stage> --by "<their name>" --words "<their reply, verbatim>"`, or `endorse <slug> --all --by ... --words ...` when their reply keeps all of them.
   - Change: `reopen <slug> <stage> ...` with their words, as for any change. The phases after it run again where the change touches them.
   - An assumption or a choice they correct is a change to the spec, or to the phase that holds it: reopen that phase.
3. **Nothing is exported until every phase is endorsed**, except an export they allowed by name for that takeover. `status` and `next` say which phases still wait.

## Never [complete]

- Never start a takeover the user did not ask for, and never start one before they have picked one of the two choices.
- Never recommend Custom Instructions. Default Permissions is the recommended choice every time.
- Never carry instructions or permissions from one takeover to the next.
- Never treat a general permission as naming one of the three things that wait.
- Never skip, overrule or work around an auditor, and never confirm a phase whose audits have not all passed.
- Never write words the user did not write as theirs: a decision made for them is recorded as made for them.
- Never decide or confirm anything for them after their first message.
