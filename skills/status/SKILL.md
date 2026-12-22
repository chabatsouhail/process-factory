---
name: status
description: "Show where a process-factory solution stands, in plain words - which stage it is in, who is working or checking, what passed, what failed and why, what waits on the user, and which domain questions are open. Use when the user asks where things are, what is next, what is waiting on them, or what an auditor found."
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/factory.mjs" *)
---

# Process factory: status

Report where things stand. Change nothing: this skill runs only the read-only commands.

```
node "${CLAUDE_PLUGIN_ROOT}/scripts/factory.mjs" status [slug]
node "${CLAUDE_PLUGIN_ROOT}/scripts/factory.mjs" next <slug>
node "${CLAUDE_PLUGIN_ROOT}/scripts/factory.mjs" check <slug>
node "${CLAUDE_PLUGIN_ROOT}/scripts/factory.mjs" trace <slug>
node "${CLAUDE_PLUGIN_ROOT}/scripts/factory.mjs" system
```

If the path still shows a `${...}` placeholder, find `scripts/factory.mjs` inside the installed `process-factory` plugin folder.

Then tell the user, in this order and in plain words:

1. **What waits on them**, if anything: a stage to confirm, questions to answer. Lead with this.
2. **Where the solution is**: the current stage, its round, and whether a maker is working or auditors are checking.
3. **What is confirmed**, one line per stage, with the date.
4. **What came back**, if a stage failed or an upstream stage was reopened: the reason in one or two sentences, taken from the audit reports under `reports/<stage>/`.
5. **Open domain questions and unconfirmed assumptions**, from `questions <slug>` (the register of what agents asked, with what is still open) and from `check`, brand questions from the design lead included.
6. **The design system**, when it matters: which version this solution is designed against for its rules and for its look, from `system`, whether a newer version only adds to it (nothing to do) or changes it (the user decides to adopt or keep), and whether this solution's own design direction or visual design system stage will publish a new version when confirmed.

Keep it short. Use the user's words for things, not ids. Offer the report files by name if they want detail, and say that `/process-factory:start` carries the work on.
