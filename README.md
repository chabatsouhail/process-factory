# Process factory

A software factory for domain software, built on the Process Approach Model. You talk freely about what a business needs. Specialist agents structure it into a process spec, design it, build it and prepare its rollout, through nine stages that always run in order. Auditor agents check every stage, weak work goes back until it passes, and you confirm each stage last. A run carries on until the finished product is ready to deploy.

It is a Claude Code plugin: six skills, fourteen agents, two hooks and one orchestrator script, packaged together.

## How it works

```mermaid
flowchart LR
  U([You]) -- talk freely --> L[Lead conversation]
  L -- dispatches --> M[Maker agent]
  M -- work --> O{{Orchestrator}}
  O -- submit --> A[Auditor agents<br/>incl. domain guardian]
  A -- fail: back to maker --> M
  A -- upstream: reopen earlier stage --> O
  A -- all pass --> L
  L -- plain summary --> U
  U -- your yes --> O
  O -- next stage --> L
  M -. domain questions .-> L
  A -. domain questions .-> L
  L -. asks you .-> U
```

Every stage runs the same cycle: **work, submit, audit, your confirmation**.

| # | Stage | Steps of the model | Who does the work | Who checks it before you |
| --- | --- | --- | --- | --- |
| 1 | spec | 1 Process research, 2 User research | spec-writer | spec-auditor, domain-guardian |
| 2 | design direction | The interaction and content rules for steps 3 to 8 | design-lead | design-auditor, usability-auditor, domain-guardian |
| 3 | tasks | 3 Task analysis, 4 Information architecture | solution-designer | design-auditor, design-lead, domain-guardian |
| 4 | wireframes | 5 Wireframes | solution-designer | design-auditor, usability-auditor, design-lead, domain-guardian |
| 5 | visual design system | The look for steps 6 to 8, for the components the wireframes use | design-lead | design-auditor, usability-auditor, domain-guardian |
| 6 | prototype | 6 User interface, 7 Prototype, 8 Usability test | solution-designer | design-auditor, usability-auditor, design-lead, domain-guardian |
| 7 | architecture | 9 Technical architecture | architect | architecture-auditor, domain-guardian |
| 8 | build | 10 Building | builder | tester, code-reviewer, design-lead, domain-guardian |
| 9 | rollout | 11 Selective deployment, 12 Hypercare, 13 Full deployment | rollout-planner | release-auditor, design-lead, domain-guardian |

Eight things are enforced by a script and hooks, not left to the model's good will:

- **Stage order.** Only the first stage that is not yet confirmed can be worked on. Files of later stages cannot be written, and files of confirmed stages are locked.
- **Strong audit gates.** A stage passes only when every required auditor passes it with zero blocking and zero major findings, on a written report made after the submission, on files that have not changed since. The orchestrator reads the verdict and the number of findings from the auditor's own report, and refuses a report whose numbers differ from the findings it lists. What the lead says about an audit counts for nothing. Every auditor of a round reports before anything moves, so the maker gets all findings at once. An auditor's first report of a round stands: it cannot be replaced by a kinder one. At the build, the tester's pass also needs the proof of its run: a file that names, for every rule, transition and exception, the test that proves it. A failed audit sends the work back. Afterwards the auditors who failed it audit again, and so do the domain guardian and the tester every time; an auditor who passed is not dispatched again in that rework.
- **Upstream changes rerun everything after them.** When an auditor finds that an earlier stage must change, that stage is reopened and every stage from there runs again, in order, with its audits and your confirmation. Nothing in between is skipped. The one exception is a new look of the design system, described below.
- **Nothing is retyped.** The design tokens and the wording of every message are data. The orchestrator writes them into the prototype and the code, and refuses a stage whose copy differs.
- **You confirm last, and only you.** A stage is shown to you only after its audits pass. The orchestrator keeps what you write (the last 500 messages, in `factory/.messages.json` on your machine, each one signed with a key kept outside the project) and accepts a confirmation only when it quotes, word for word, a message you wrote after the audits passed. The same holds when you adopt a new design system version or keep the older one, for the words the spec records as your confirmation of the goal and of each assumption, and for brand facts taken as assumptions.
- **No question about your business gets lost.** Every domain question an agent raises in a report is kept in a register. A stage cannot be confirmed while one is open, and only your own reply closes it. A point the lead closes without asking you is shown to you with its reason when you confirm.
- **What you confirmed is committed.** When the project is a git repository, the orchestrator commits each stage at the moment you confirm it: the solution's folder, the shared design system, and at the build the files the build covers. Only those paths, never a local settings file, never what else you have staged. When the repository has a remote, the branch is then pushed to it, never forced.
- **What you confirmed can be put back.** The orchestrator keeps a copy of every confirmed stage. When a confirmed file changes outside the factory it names the files and, if you say so, restores them exactly.

### A run goes all the way

The lead conversation does not stop between stages. It pauses only for your confirmation of a stage, for a question about your business, or for a step that is yours alone. A failed audit or an upstream change is not a stop: the work is redone and the run continues. Where every stage stands is kept in the project, not in the conversation, so a new session picks up exactly where the last one ended.

The run ends when all nine stages are confirmed and the product is **ready to deploy**:

- The build is not accepted without a deployment guide, documented settings with no secret in the code, a database created from migrations, a command for reference data and the first administrator, and a setup that works from a clean copy. The tester proves that setup in a clean copy, and the release auditor follows the guide once more at the end.
- The rollout plan opens with a go-live checklist: every step from the confirmed build to a running system, each marked ready or yours to do.
- Every person who works with the solution gets an operator guide in their language, naming screens, buttons and messages exactly as the build shows them.
- The factory never deploys to real hosting, opens accounts or spends money. Going live is your step.

### The goal and the domain come first

The product goal and the domain knowledge make or break a solution, so the factory treats them differently from everything else:

- Everything you say about the business is saved word for word in `notes/`. That is the only source of domain facts for every agent.
- Every fact in the spec is something you stated, or an assumption you confirmed in your own words, or an open question. An unconfirmed assumption or an unanswered blocking question stops the spec from going to audit.
- The spec opens with the goal: the problem, what the solution must achieve and how success is measured. It needs your confirmation in your own words.
- The **domain guardian** audits every stage for three things: the work serves the goal, no domain fact was guessed, and nothing you said was ignored.
- No agent may decide a business fact. At any stage, makers and auditors report domain questions and the lead conversation puts them to you in plain words, a few at a time. An answer that changes how the business works reopens the spec.

### Design system and design lead

Every solution in a workspace shares one design system, in two parts. The **rules** are the interaction patterns, the content guide, the name and the tone. The **look** is the logo, colours, typefaces, design tokens, styled components, and a preview page that renders them. The **design lead** owns both, separately from the solution designer who draws the screens. The system is kept as published versions in `factory/design-system/versions/`, which nobody edits, and every solution carries its own copy of the version it is designed against.

- In the **design direction** stage, right after the spec, the design lead sets the rules every screen will follow: interaction principles for each role and device, the content guide, and which messages the solution needs: one for every rule that can refuse an action and every exception. The wording of those messages is written with the wireframes, where it is seen in place. No colour or component is decided here. In the first solution of a workspace this stage publishes version 1 of the design system: its rules.
- In the **visual design system** stage, after the wireframes and before the prototype, the design lead makes the look. By then it is known which components the screens really use (tables, forms, status badges), so it styles those and nothing else. In the first solution of a workspace this stage publishes version 2: the same rules, plus the look.
- The solution designer draws tasks, wireframes and prototype inside those rules, and the design lead audits each of them, then the code, then the operator guides. An interaction pattern the direction did not foresee, or a component the prototype needs beyond the look, is declared in an additions list at the stage that needs it, and the design lead approves it there.
- A design lead changes the system only in its own solution's copy. That draft touches no other solution. When you confirm the stage that changed it, the orchestrator publishes the changed copy as the next version.
- **Brand facts are yours**, like business facts: the name, logo, colours, typefaces and tone. You are asked when the work needs them: the name and the tone before the design direction, the logo, colours and typefaces before the visual design system stage. If you have none, the design lead proposes a neutral start and you confirm it in your own words.
- A new version that only **adds** (a new component, a new token) interrupts no other solution. One that **changes or removes** something asks you, for each solution designed against it: adopt it or keep the older version, which the solution still holds in full. Adopting a new **look** (tokens, components, logo, colours, typefaces) reruns that solution from the prototype on, and its design direction, tasks and wireframes stand. A solution that has not reached its visual design system stage is not interrupted by a new look. Adopting changed **patterns, content rules, name or tone** reruns it from the design direction on. Neither choice can be recorded without a message from you.

### Technology

The platform (web, mobile, desktop) is part of the spec and follows from where and on what device people do the work. The stack and hosting are fixed at the latest in the architecture stage. What you always use (for example your usual stack, your host, the interface languages) is written once in `factory/profile.md`, which every agent reads and every solution inherits. A constraint you state for one solution goes in its spec.

## Install

Requires Claude Code and Node.js 18 or later. Nothing else is installed.

**Try it for one session**

```
claude --plugin-dir /path/to/process-factory
```

The path can be the unzipped folder or `process-factory.zip`.

**Add it to your account**

On claude.ai, open Customize > Plugins, choose Add > Upload plugin and select `process-factory.zip`. It then reaches Claude Code as a synced plugin the next time you start a session signed in to the same account (`/reload-plugins` loads it into a running session).

**Install it from a Git repository**

Put this folder in a repository. It already holds a marketplace file, so in Claude Code:

```
/plugin marketplace add <owner>/<repo>
/plugin install process-factory@process-factory-marketplace
```

## Use

Open Claude Code in the folder of the project you want to build in, then:

```
/process-factory:start
```

and say what you want, in any order. Add more whenever it comes to mind. You never have to follow the stages yourself.

| Command | What it does |
| --- | --- |
| `/process-factory:start` | Start a new solution or carry on with one. This is the lead conversation. |
| `/process-factory:status` | Where things stand, what waits on you, what came back and why. |
| `/process-factory:learn` | Feed back what a pilot or a new client taught: sort it (core, config or extension for a change to the product, or a usability problem, or a defect), reopen the earliest stage it touches, update the reusable catalog, promote proven components into the design system. |

The first time the lead conversation runs the orchestrator, Claude Code may ask permission to run `node .../scripts/factory.mjs`. Allow it for the project.

What you will be asked for: answers to questions about your business and your brand, and a yes at the end of each stage. What you get at each confirmation: a short plain summary, the file to open if you want to look (`spec.md`, the design system preview, the wireframes, the clickable prototype, the operator guides), what the auditors checked and how many rounds it took.

## What each part does

```
.claude-plugin/plugin.json     the manifest
skills/
  start/                       the lead conversation: intake, dispatching, questions, your confirmations
  status/                      plain status report
  learn/                       the productization loop after rollout
  process-spec/                how to write the process spec: method, format, a worked example
  design-system/               the shared design system and the design direction: method and file formats
  factory-rules/               rules every agent follows: stages, deliverables, audit standard
agents/
  spec-writer                  turns your notes into the spec; never invents a fact
  design-lead                  owns the design system; sets the design direction and makes the visual design system; audits screens, code and guides
  solution-designer            tasks and information architecture, wireframes, interface and prototype
  architect                    stack, data model, state machines, operations, sliced build plan
  builder                      implements slice by slice, with spec ids at every point of enforcement, and leaves it ready to deploy
  rollout-planner              go-live checklist, pilot plan, operator guides, hypercare, conditions for full deployment
  domain-guardian              audits every stage: goal served, nothing guessed, nothing ignored
  spec-auditor                 challenges the model: lifecycles, rules, exceptions, records
  design-auditor               the design covers the whole spec and nothing beyond it
  usability-auditor            judges the design direction and the look, and walks every task as each actor in their real work context
  architecture-auditor         the architecture realizes the whole spec and can be built
  tester                       writes tests from the spec, independently of the builder, runs them, proves the setup from a clean copy
  code-reviewer                fidelity, server-side enforcement, security, error handling (the screens are the design lead's)
  release-auditor              the last check of the whole chain: ready to deploy, ready for operators
scripts/
  factory.mjs                  the orchestrator: order, audit gates, confirmations, reruns, traceability
  spec.mjs                     the spec gap checker and the spec.md generator
  guard.mjs                    the hook script: locks and stage order for file edits, counts your messages
  lib.mjs                      shared code
hooks/hooks.json               wires guard.mjs into Claude Code
tests/                         tests of the orchestrator and the guard: node --test tests/orchestrator.test.mjs tests/hardening.test.mjs
```

In your project, the factory keeps its work in one folder:

```
factory/
  profile.md                   your standing technology defaults, your brand facts and the reusable catalog
  design-system/versions/      the published versions of the shared design system; written only by the orchestrator
  <solution>/
    notes/                     your words, verbatim
    spec.json, spec.md         the process spec and its readable version
    design/direction/          interaction principles, content guide, message catalog, and this solution's own
                               copy of the rules of the design system (system/) with its pin
    design/visual/             component inventory, visual direction, and this solution's own copy of the look
                               of the design system (system/) with its pin
    design/                    tasks, information architecture, wireframes, prototype, usability test script
    architecture/              architecture, data model, build plan
    rollout/                   rollout plan, operator guides, hypercare, full deployment
    reports/                   every maker and audit report, by stage and round
    versions/                  earlier confirmed versions of the spec
    locks/                     a copy of every confirmed stage, to compare with and restore from (owned by the orchestrator)
    state.json                 where every stage stands (owned by the orchestrator)
```

The code itself is written in your project, outside `factory/`, in the folders the build plan names.

## Updating the plugin

**If a solution is nearly finished, finish it before you update.** An update that adds a stage makes every later stage of a running solution run again, and its code stays locked until the rerun reaches the build.

A running session keeps the version it loaded; the update applies in the next session or after `/reload-plugins`. The orchestrator then brings the workspace up to date the first time it reads it:

- A solution started on an older pipeline gains the new stages. Everything confirmed before a new stage stays confirmed, the new stage runs next, and every later stage runs again with its audits and your confirmation. A stage that was being worked on, in audit or waiting for you goes back to "must run again"; its files stay and are updated, not redone from nothing.
- A solution that already had screens you confirmed gets a design direction derived from those screens, so that what you approved stands wherever the rules allow.
- An older `profile.md` gains the Brand section, and you are asked for your brand facts once.
- A design system kept as one live folder (version 0.2.0) becomes a published version, and each solution designed against it gets its own copy.
- A solution from version 0.3, whose design direction held the whole design system, keeps its confirmed design direction, tasks and wireframes. The look it already had (tokens, components, logo, colours, typefaces, visual direction) moves into the new visual design system stage, which runs next and starts from that look, so nothing you approved is redone from nothing. The prototype and the stages after it run again. Published versions are split into rules and look in the same way.

## Models and cost

Each agent declares its own model tier and effort, chosen by what the work needs. They use the unversioned aliases, so they follow the latest release of each tier.

| Agent | Model | Effort | Why |
| --- | --- | --- | --- |
| spec-writer, spec-auditor, domain-guardian, design-lead | opus | high | Ambiguous, long-context judgement where an error is costly |
| architect | fable | medium | Hard design work with many interacting constraints |
| architecture-auditor, code-reviewer | opus | high | Review where a miss becomes a silent decision in code |
| solution-designer, builder, usability-auditor, release-auditor | opus | medium | Substantial multi-step work |
| design-auditor, tester | sonnet | high | Systematic coverage checks and test writing |
| rollout-planner | sonnet | medium | Structured planning from confirmed inputs |

The lead conversation runs on whatever model your session uses. It coordinates many steps over a long run, so the strongest tier you have suits it (`/model fable` or `/model opus`). Depending on your plan, the fable tier can bill to usage credits instead of your plan's included limits. If you prefer not to use it, change `model: fable` to `model: opus` and `effort: medium` to `effort: high` in `agents/architect.md`.

When a stage keeps failing, the lead conversation raises the maker's effort one level on the second failed round and moves it one model tier up on the third (or raises effort once more when the maker is already on the top tier). To change any agent for good, edit the `model` and `effort` lines at the top of its file.

A full run dispatches a maker and two to four auditors per stage, about 37 dispatches for a clean run, more when work is sent back. A rework round dispatches the maker and only the auditors who must look again. That thoroughness is the point of the factory, and it uses a correspondingly large amount of your plan's limits.

## What stays with you

- The domain knowledge. The factory asks; it does not know your business.
- The brand facts: name, logo, colours, typefaces, tone.
- The confirmations. One per stage.
- The usability test with real operators. The prototype stage produces the script; the usability auditor's walk-through does not replace real people.
- Going live and the rollout itself. The factory leaves the product ready to deploy and prepares the go-live checklist, the pilot, hypercare and full deployment plans. You deploy and carry them out, and `/process-factory:learn` brings back what they teach.

## Good to know

- The hooks stop Claude Code's file tools from editing locked or not-yet-open stages. A shell command could still change a file; the orchestrator notices that through its file digests, names the files, and refuses to go on until you choose: `restore <slug> <stage>` puts them back as you confirmed them, reopening the stage keeps the change.
- You can open Claude Code in the project folder or up to three folders above it. Your messages are counted either way, and the orchestrator's commands find the project from there.
- **In a claude.ai project** (a cloud session on a GitHub repository) each thread works on a machine of its own, which is given back after a while, and usually on a branch of its own. What reaches GitHub is what was confirmed: the factory pushes at every confirmation. Work on a stage that is not yet confirmed lives on that machine only, so a stage interrupted for long starts again from the last confirmed one. A new thread sees the earlier stages only if it starts from the branch they were pushed to: carry one solution through in one thread, or merge that thread's branch before another thread goes on. The record of your messages and its key stay on the machine and are never pushed, so on a new machine the factory asks for your confirmation again where it was waiting for one. Your message reaches a thread inside an envelope with words of other sessions: only your own part is kept as yours. This has been tested with the scripts, not yet in a live project thread.
- The copies of confirmed stages live in `factory/<slug>/locks/`. They are not a history: each confirmation replaces the copy of that stage. The history is in git: every confirmed stage is one commit, named after the solution, the stage and who confirmed it. The commit uses your own git name and is pushed to the branch's remote when there is one. Neither holds back a confirmation: if the project is not a git repository, or git refuses, or the push fails, the orchestrator says so plainly and carries on, and the next confirmation pushes what was left behind. Set `PROCESS_FACTORY_PUSH=off` to keep the commits local, or `PROCESS_FACTORY_COMMIT=off` to switch both off.
- What you write is kept in `factory/.messages.json` so that confirmations can be checked. `factory/.gitignore` keeps that file, the counter and the lock out of git. Solutions created before version 0.5 do not have that file: add it, or keep those files out of your commits yourself.
- The key that signs your messages is in `~/.claude/process-factory/` (or the folder named in `PROCESS_FACTORY_HOME`). It stops a file written into the project from passing as your message. It does not stop a program that deliberately reads the key from your home folder: the factory guards against shortcuts, not against an attacker on your machine. On another machine the key differs, so a confirmation there needs a message written there.
- Claude Code can start a turn on its own, for example when a background task ends. The factory leaves out the ones it can recognize, and never accepts a confirmation in the turn in which the audits passed. This has been tested with the scripts, not yet in a live run.
- If one solution's state file is damaged, that solution is closed and the others carry on. The state from before the last change is kept beside it as `state.json.bak`.
- Several commands can run at the same moment: the orchestrator makes them take turns, so no audit is lost.
- After go-live, the solution's own settings file (`.env`), its logs and a local database file are outside the build lock, so installing and using the product does not count as a change. Source files stay locked.
- When a confirmed build is reopened, the release you confirmed is kept, and the tester must prove that data made with it survives the upgrade.
- The orchestrator proves that the words of a confirmation are yours and recent. It cannot judge what they mean. Reading your reply as a yes stays with the lead conversation, and the quoted words stay in the record for anyone to read.
- An audit report is a file. The orchestrator checks its form, its author line and its numbers, but it cannot prove who wrote the file. A lead that rewrote an auditor's report would not be caught by the script.
- If the hooks are not running, the orchestrator still enforces order, audits and locks through its digests, and says so when it cannot verify that you wrote the confirmation yourself.
- The tester keeps its own tests in a `spec-tests/` folder inside the test folder. They stay in the project as the regression suite, and are locked with the build once you confirm it.
- Files that running the tests leaves inside the code or test folders would count as a change to the audited build. Common cache folders are ignored already, and a folder named `build`, `dist`, `vendor` or `coverage` at the top of a code or test folder; anything else is listed under `ignore_paths` in the build plan.
- Two solutions in one project never share a code or test folder. The orchestrator refuses an architecture whose folders overlap another solution's.
- The orchestrator can be run by hand: `node scripts/factory.mjs` prints its commands, and `node scripts/factory.mjs status` shows every solution in the current project.
- `node scripts/factory.mjs system` lists the published design system versions and which version each solution is on, for its rules and for its look.
- The manifest has no author. Add your name under `author` in `.claude-plugin/plugin.json`, and the owner name in `.claude-plugin/marketplace.json`, before you publish it.
