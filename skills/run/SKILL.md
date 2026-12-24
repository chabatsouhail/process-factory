---
name: run
description: "Try an atelier product: pick the edition to try (Base, or any edition of the product), which is then remembered until it is changed, and get a copy of exactly that edition, tested, with the commands to start it. Also \"run locally\": puts the edition in a folder on the user's computer and keeps it up to date after every change made through the build. For testing only: it changes neither the product nor any edition. Use when the user wants to run, try, start, demo or test the product or one of its editions."
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/workshop.mjs" *)
---

# Atelier: run

Lets the user try the product as one of its editions. It is for trying only. It changes no code, no edition and no confirmation. A change to the product always goes through `/atelier:build`.

```
node "${CLAUDE_PLUGIN_ROOT}/scripts/workshop.mjs" run <slug>
node "${CLAUDE_PLUGIN_ROOT}/scripts/workshop.mjs" run <slug> --edition <name>
node "${CLAUDE_PLUGIN_ROOT}/scripts/workshop.mjs" run <slug> --copy [--to <folder>]
```

If the path still shows a `${...}` placeholder, find `scripts/workshop.mjs` inside the installed `atelier` plugin folder. Run `sync` first in a new session.

## What an edition is

An edition is a named list of extensions and setting values: for one client, for several, or a package such as "Basic" or "Pro". **Base** is the main edition of every product: the core alone, with the standard settings. The extensions are already set in the edition, so the only question to the user is which edition.

## Steps [complete]

1. Run `run <slug>`. It prints the edition chosen for trying, the editions that exist and the extensions.
2. **Ask which edition**, unless the user named one in their message or one is already chosen and they did not ask for another. With nothing chosen it is Base. Record the choice: `run <slug> --edition <name>`. It is remembered, also in later sessions, until the user changes it.
3. Make the copy and test it: `run <slug> --copy`. The orchestrator copies exactly that edition (the folders of the extensions it leaves out are not in the copy, and its settings file holds the edition's values), runs its tests there, and prints the folder and the commands to start it. The copy holds only the product: the code folders, the test folders and the files the build plan names. A file that looks like a secret stops the copy, with its name; that is fixed in the product through `/atelier:build`, never by copying it by hand.
4. **Tell the user what they are trying, every time**, in the words the orchestrator prints: the edition, anything turned on or off for the trial, whether the tests passed in the copy, where it is and how to start it. Start it for them when the session can, and say how to reach it.

## Run locally

When the user says "run locally", or wants the code in a folder on their computer [complete]:

- **The project already lives in a folder on their computer and you work there:** nothing else is needed. `run <slug> --copy` puts the copy inside the project's own workshop folder, which git ignores; when the chosen setup is the whole product with its standard settings, the orchestrator says that it runs directly from the project folder and makes no copy.
- **The project lives on GitHub:** ask for the folder, or use the one they named, and run `run <slug> --copy --to <folder>`. The folder is remembered. From then on the orchestrator brings it up to date by itself after every sprint that passed and every confirmed change made through the build, and at every `run --copy`. It tells you each time whether it did. A copy brought up to date after a sprint holds work the user has not confirmed yet, and the orchestrator says so: pass that on.
- **This session cannot reach their computer** (the orchestrator says the folder cannot be reached): say so plainly, and give the short steps to do by hand on their computer: clone or pull the product's repository, open it in Claude Code with this plugin, and ask to run the edition locally there.

The orchestrator writes only into an empty folder or one an earlier run made. If files in that folder were changed by hand, it stops before overwriting them and lists them: tell the user which files, and only when they say it is fine to overwrite them, run `run <slug> --copy --replace`. It never writes into a folder that holds an export.

## One extension more or less, for a trial

Only when the user asks to try the edition with an extension turned on or off: `run <slug> --on X-01` or `--off X-02`. That holds for trying only and changes no edition. The orchestrator refuses a combination the spec rules out (an extension without one it needs, two that cannot be used together): tell the user why. A trial setup cannot be exported. If the user wants to keep the combination, it is saved as an edition through `/atelier:build` first.

## Never [complete]

- Never edit a copy made for trying, and never fix anything there. What the trial shows goes to `/atelier:build` in the user's words.
- Never turn an extension on or off unless the user asked for it in this conversation.
- Never say what is running from memory: say what the orchestrator printed this time.
