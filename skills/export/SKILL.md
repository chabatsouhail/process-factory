---
name: export
description: "Deliver the source code of one edition of an atelier product into a repository or a folder of its own: exactly what the edition holds, tested first, without the workshop's notes, the other editions or unused extensions. An empty destination gets its first export; one that holds an older release of the same edition is updated. Use when the user wants to export, deliver, hand over or ship the source code of the product or of an edition, to a client's repository or to a local folder."
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/workshop.mjs" *)
---

# Atelier: export

Gives the source code of one edition, exactly as the edition is recorded, to a place of its own. It never changes the product.

```
node "${CLAUDE_PLUGIN_ROOT}/scripts/workshop.mjs" export <slug> --edition <name>
node "${CLAUDE_PLUGIN_ROOT}/scripts/workshop.mjs" export <slug> --edition <name> --to <folder or address> --by "<their name>" --words "<their reply, verbatim>"
```

If the path still shows a `${...}` placeholder, find `scripts/workshop.mjs` inside the installed `atelier` plugin folder. Run `sync` first in a new session.

## Steps [complete]

1. **Ask which edition**, unless the user named it. `Base` is the core alone with the standard settings. An export is always of an edition as recorded, never of a trial setup from `/atelier:run`: a new combination is saved as an edition through `/atelier:build` first.
2. **Show it first:** `export <slug> --edition <name>`. The orchestrator prints what the edition holds, the extensions and folders left out, the settings, the release of the product, when and where this edition was last exported, whether every phase is confirmed, and **every file the export will hold**, by name (by folder, with counts, above 400 files). It also prints any file it would refuse as a secret, and any file the build plan declares not to be one, with the reason. A line that starts with NOT EXPORTABLE says what must happen first.
3. **Tell the user exactly that, in plain words, and ask two things:** whether to export it, and where to. Give them the list of files, or the folders with their counts when it is long, and name every file declared not to be a secret: what leaves is their decision. The destination is a repository or a folder that they added to this project and name. End your turn.
4. **With their reply**, run the second command with their words verbatim. `--to` is the folder of that repository or folder as it appears in this session, or a repository's address.
5. **Tell them what the orchestrator answered**, in its words: first export, updated from which release, already up to date, pushed or not pushed, or why it was refused.

## What the orchestrator does [complete]

- It exports only a product whose phases are all confirmed, and only after the tests pass in a copy of exactly that edition.
- It exports only an edition the user agreed to in their own words, as it is written now (`edition <slug> <name> --by --words`, through `/atelier:build`). Base needs no agreement: it is the core alone.
- **Only the product leaves.** An export holds the code folders, the test folders and the single files the build plan names under `project_files`, and nothing else from the project: not another solution, not a document or a script that lies beside the code, not a file nobody named.
- **It refuses a secret.** A file that looks like a private key, a key store, a credentials file or a text with a token in it stops the export, with its name. The fix is in the product, through `/atelier:build`: the secret moves into the local settings. It is never to export anyway.
- A repository and a folder follow the same rules. In a repository the export is one new commit on top, pushed when the repository has a remote; nothing is ever forced.
- What the destination holds decides what happens [complete]:

| The destination | What happens |
| --- | --- |
| Empty | First export. |
| This product, this edition, an older release | It is updated. |
| This product, this edition, the same content | "Already up to date." Nothing is touched. |
| This product, this edition, a newer release than this project has | It stops and says so. |
| Another product or another edition, or files with no record of an export | Refused. Each edition has a place of its own. |
| Files changed there by hand since the last export | It stops and lists them. |
| A copy that `run` made for trying | Refused: a trial copy is not a delivery. |

- An export never holds the workshop's folder (notes, reports, the other editions and their names), local settings files such as `.env`, the folders of extensions the edition does not include, the wording of messages that only those extensions use, or the history of the product's repository. It holds one small record, `.workshop-export.json`: the product, the edition, its extensions and settings, the release and the date.
- Each export is recorded with the release, so `status` shows which editions were exported before a later change and miss it.

## When the destination cannot be reached

The orchestrator says so and writes nothing. Tell the user how to add it: in a Claude project, add the repository or the folder to the project in the project's settings, then ask again; on their own computer, give the path of a folder. Do not look for another place yourself.

## Never [complete]

- Never export without showing first and without the user's own reply to that.
- Never choose the destination for the user, and never create a repository unless they ask you to.
- Never edit an exported copy. A fix is made in the product through `/atelier:build` and exported again; files changed by hand in the destination stop the next export.
- Never retry a refused export with other wording, and never force a push.
