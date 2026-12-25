# Reference

What each file of the plugin does, the models the agents run on, and what is good to know when something surprises you.

## What each part does

```
.claude-plugin/plugin.json     the manifest
skills/
  build/                       the Product Manager: intake, dispatching, sprints, questions, review pages, your confirmations, every change, and the editions
  run/                         trying an edition, also in a folder on your computer
  export/                      delivering an edition's source code to a repository or folder of its own
  takeover/                    standing in for you while you are away, and what you are shown when you are back
  status/                      plain status report
  guidebook/                   the guidebook at any time, and your results
  import/                      importing a product that was built without the workshop
  process-spec/                how to write the process spec: method, format, two worked examples (a to-do list for one person, leave requests in a company)
  design-system/               the design system page at any time, always behind the same link
  design-method/               for the agents: how the design system is made, its six layers, a guide for each of the six steps, the marks, and the file formats
  workshop-rules/               rules every agent follows: phases, deliverables, sprints, audit standard
agents/                        the file name is the agent's id; its title is what you see
  spec-writer                  Business Analyst: turns your notes into the spec; never invents a fact
  design-lead                  Head of Design: builds the design system, one step at a time; audits nothing
  solution-designer            UX Designer: tasks and information architecture, wireframes, the wording of every message, and what each thing in them means
  ui-designer                  UI Designer: builds the prototype from the components code chose for each meaning; the usability test script
  architect                    Solution Architect: stack, data model, state machines, operations, the build plan cut into sprints
  builder                      Software Engineer: builds one slice per sprint, with spec ids at every point of enforcement, and leaves it ready to release
  rollout-planner              Launch Manager: release checklist, first limited release, help for the people who use it, close watch, release to everyone
  domain-guardian              Domain Expert: audits every phase: goal served, nothing guessed, nothing ignored
  spec-auditor                 Lead Business Analyst: challenges the model: lifecycles, rules, exceptions, records
  design-auditor               Design QA Analyst: checks every step of the design system; the design covers the whole spec, nothing beyond it, and each meaning is marked rightly
  usability-auditor            UX Researcher: walks every task as each role in their real work context, from your notes and from tests with real users; checks the test script; uses the built product
  architecture-auditor         Principal Architect: the architecture realizes the whole spec and can be built sprint by sprint
  tester                       QA Engineer: writes tests from the spec, independently of the Software Engineer, each named with what it proves; the orchestrator runs them
  code-reviewer                Senior Software Engineer: reviews every sprint and the whole product, the QA Engineer's tests included: fidelity, each rule enforced where no path goes around it, the risks of this product, error handling
  release-auditor              Release Manager: the last check of the whole chain: ready to release, ready for the people who use it
scripts/
  workshop.mjs                 the orchestrator's entry: reads the command and runs it
  orchestrator/                what each command does, one file per subject:
    base.mjs                     what is fixed for every command, and what one command keeps while it runs
    core.mjs                     the record of a product: reading and writing the state, the context of a command
    record.mjs                   a record the orchestrator did not sign, confirmed files, files no open work may touch
    saving.mjs                   saving the work to git after every step
    words.mjs                    the user's words in the notes, the domain questions, the one message that asks
    sprints.mjs                  the build in sprints
    pages.mjs                    the guidebook, the review pages, the page of the design system
    rerun.mjs                    a change reruns only what it touches; the trace from the spec to the work
    system.mjs                   the design system inside a product: generated files, the six steps
    versions.mjs                 the design system across products, and the build plan
    handin.mjs                   who is dispatched, and what code checks at a hand-in
    proof.mjs                    the tests in a clean copy, each rule broken on purpose, the release run
    product.mjs                  extensions, import, editions and export
    brief.mjs                    the brief for the auditors of a hand-in
    takeover.mjs                 standing in for the user while they are away
    next.mjs                     what comes next, the task of every agent, what the user is told at a confirmation
    commands-*.mjs               the commands, in four groups: phases, views, product, record
  points.mjs                   every statement of phase 1 as a point: its words, its fingerprint, where it comes from
  facts.mjs                    the facts the instructions repeat, written once: templates, who audits every round, situations
  design.mjs                   the design system: reads its six layers, checks each step, resolves each mark to a component, writes the generated files
  checks.mjs                   what code decides at a hand-in: the result of every test, the source against the design system, the running product
  read-browser.mjs             opens a place in a browser, at each size, and reads what it really shows
  screens.mjs                  the sizes your users have, from the devices the spec names
  breaks.mjs                   breaks each rule on purpose in a copy and sees whether its test notices
  change.mjs                   compares two versions of a phase's files and names what changed, id by id
  import.mjs                   the orchestrator's own checks during an import: untouched files, the survey, origins
  editions.mjs                 the editions, the product copied as one edition, and exporting it
  review.mjs                   makes the review page of each phase from its files
  guidebook.mjs                the guidebook: its layers and their checks, the user's marks, the page
  system-page.mjs              the page of the design system, made from its files
  walk-browser.mjs             follows the walks in a headless browser and takes the pictures
  browser.mjs                  the headless browser both browser programs speak to
  git.mjs                      saves the work: commits, the product's branch, pushing, bringing a new session up to date
  spec.mjs                     the spec gap checker and the spec.md generator
  guard.mjs                    what the hooks call: runs the rules below, and refuses when they give no answer
  guard-rules.mjs              what the hooks decide: locks and phase order for file edits, shell commands that would write to the workshop's records, counts your messages and saves your words, and what waits for you while a takeover runs
  said.mjs                     tells a message you typed from one that did not come from you
  origin.mjs                   on a new machine, compares the progress record with the one last saved on the server
  reach.mjs                    names the keys within reach that can pay or publish, when a takeover starts
  costs.mjs                    counts the agent runs, and which checks found something
  unsaved.mjs                  lists the files git holds no copy of when a takeover starts, and which were changed or deleted since
  lib.mjs                      shared code: the phases, the roles and their titles
hooks/hooks.json               wires guard.mjs into Claude Code
tests/                         tests of the orchestrator and the guard: node --test tests/*.test.mjs
```

In your project, the workshop keeps its work in one folder:

```
workshop/
  profile.md                   your standing technology defaults and your brand facts
  workspace.json               the branch every session saves to (owned by the orchestrator)
  user-words/                  everything you wrote, word for word, one file per day
  design-system/versions/      the published versions of the shared design system; written only by the orchestrator.
                               index.html beside them is their page, once you ask for it
  <solution>/
    notes/                     your words about the solution, verbatim, and the results of tests with real users
    spec.json, spec.md         the process spec and its readable version
    editions/                  one small record per edition: the extensions it includes, the settings that differ
    run.json, exports.json     the edition chosen for trying, and the record of every export
    import/                    only for an imported product: the survey and the record of its files as they were
    design/direction/          interaction principles, content guide, message catalog, and this solution's own
                               copy of the rules of the design system (system/) with its pin
    design/visual/             visual direction, the choices code made for each mark, and this solution's own copy
                               of the look of the design system (system/) with its pin
    design/                    tasks, information architecture, wireframes, prototype, usability test script
    architecture/              architecture, data model, build plan
    rollout/                   rollout plan, guides for the people who use it, close watch, release to everyone
    reports/                   every maker and audit report, by phase and round, and by step of the design system;
                               for the build also by sprint, with the orchestrator's own run of the tests
    review/                    the review page of each phase, and index.html listing them (written by the orchestrator)
    guidebook/                 the guidebook page, what was found when each walk was followed, and the pictures (written by the orchestrator)
    design-system/             the page of this solution's design system and the link it was published at
                               (written by the orchestrator)
    versions/                  earlier confirmed versions of the spec
    locks/                     a copy of every confirmed phase, and of every file no open work may touch, to compare
                               with and restore from (owned by the orchestrator)
    state.json                 where every phase and every sprint stands (owned by the orchestrator)
```

The code itself is written in your project, outside `workshop/`, in the folders the build plan names.

## Models and cost

Each agent declares its own model tier and effort, chosen by what the work needs. They use the unversioned aliases, so they follow the latest release of each tier.

| Role (agent) | Model | Effort | Why |
| --- | --- | --- | --- |
| Business Analyst (spec-writer), Lead Business Analyst (spec-auditor), Domain Expert (domain-guardian), Head of Design (design-lead) | opus | high | Ambiguous, long-context judgement where an error is costly |
| Solution Architect (architect) | fable | medium | Hard design work with many interacting constraints |
| Principal Architect (architecture-auditor), Senior Software Engineer (code-reviewer), QA Engineer (tester) | opus | high | Review and proof where a miss becomes a silent fault in the product. The one who proves the code is not weaker than the one who writes it |
| UX Designer (solution-designer), UI Designer (ui-designer), Software Engineer (builder), UX Researcher (usability-auditor), Release Manager (release-auditor) | opus | medium | Substantial multi-step work |
| Design QA Analyst (design-auditor) | sonnet | high | Systematic coverage checks |
| Launch Manager (rollout-planner) | sonnet | medium | Structured planning from confirmed inputs |

The Product Manager runs on whatever model your session uses. It coordinates many steps over a long run, so the strongest tier you have suits it (`/model fable` or `/model opus`). Depending on your plan, the fable tier can bill to usage credits instead of your plan's included limits. If you prefer not to use it, change `model: fable` to `model: opus` and `effort: medium` to `effort: high` in `agents/architect.md`.

When a phase or a sprint keeps failing, the Product Manager raises the maker's effort one level on the second failed round and moves it one model tier up on the third (or raises effort once more when the maker is already on the top tier). To change any agent for good, edit the `model` and `effort` lines at the top of its file.

A clean run dispatches a maker and two or three auditors for each of the eight phases outside the build, and for each of the six design system steps the Head of Design and the Design QA Analyst: 40 agent runs. The build takes three per sprint (the Software Engineer and its two checkers) plus the five auditors of the whole product. With a build plan of six slices that is 63 agent runs, more when work is sent back. A rework round dispatches the maker and only the auditors who must look again. A change costs what it touches: the reopened phase, each later phase the orchestrator cannot show untouched, and in the build only the sprints whose slices hold something that changed, plus the audit of the whole product. That thoroughness is the point of the workshop, and it uses a correspondingly large amount of your plan's limits.

## Good to know

- The hooks stop Claude Code's file tools from editing locked or not-yet-open stages, and refuse shell commands that write to the workshop's own records (the state files, the record of your messages, the locks, the proofs). A shell command could still change a file of a phase; the orchestrator notices that through its file digests, names the files, and refuses to go on until you choose: `restore <slug> <stage>` puts them back as you confirmed them, reopening the stage keeps the change.
- You can open Claude Code in the project folder or up to three folders above it. Your messages are counted either way, and the orchestrator's commands find the project from there.
- **In a claude.ai project** (a cloud session on a GitHub repository) each thread works on a machine of its own, which is given back after a while, and usually on a branch of its own. That is what saving after every step to one branch per product is for: a new thread brings that branch in with `sync` and carries on, unconfirmed work included, and a thread that ends mid-phase loses at most the agent run that was under way. If the thread is not allowed to push to the product's branch, the work goes to the thread's own branch and you are told: bring that branch into the product's branch before another thread goes on. The signed record of your messages and its key stay on the machine and are never pushed, so on a new machine the workshop asks for your confirmation again where it was waiting for one. Your message reaches a thread inside an envelope with words of other sessions: only your own part is kept as yours. All of this has been tested with the scripts and with real git repositories, not yet in a live project thread.
- The copies of confirmed phases live in `workshop/<slug>/locks/`. They are not a history: each confirmation replaces the copy of that phase. The history is in git: every step is one commit, named after the solution and what happened, and every confirmation is a commit named after the solution, the phase and who confirmed it. The commits use your own git name. Saving never holds the work back: if the project is not a git repository, or git refuses, or the push fails, the orchestrator says so plainly and carries on, and the next save pushes what was left behind.
- The review pages are made for reading in a browser. Comments you note on a page are kept in that browser until you copy them into the chat; they reach the workshop only when you paste them.
- What you write is kept twice. `workshop/user-words/` holds it word for word, for people to read, and is saved to git. `workshop/.messages.json` holds the last 500 messages, signed, so that confirmations can be checked; `workshop/.gitignore` keeps that file, the counter and the lock out of git.
- The key that signs your messages is in `~/.claude/atelier/` (or the folder named in `ATELIER_HOME`). It stops a file written into the project from passing as your message. It does not stop a program that deliberately reads the key from your home folder: the workshop guards against shortcuts, not against an attacker on your machine. On another machine the key differs, so a confirmation there needs a message written there.
- Claude Code can start a turn on its own, for example when a background task ends. The workshop leaves out the ones it can recognize, and never accepts a confirmation in the turn in which the audits passed. This has been tested with the scripts, not yet in a live run.
- If one solution's state file is damaged, that solution is closed and the others carry on. The state from before the last change is kept beside it as `state.json.bak`.
- Several commands can run at the same moment: the orchestrator makes them take turns, so no audit is lost.
- After release, the solution's own settings file (`.env`), its logs and a local database file are outside the build lock, so installing and using the product does not count as a change. Source files stay locked.
- When a confirmed build is reopened, the release you confirmed is kept, and the QA Engineer must prove that data made with it survives the upgrade.
- The orchestrator proves that the words of a confirmation are yours and recent. It cannot judge what they mean. Reading your reply as a yes stays with the Product Manager, and the quoted words stay in the record for anyone to read.
- An audit report counts only when the agent it names wrote it. The hooks let nobody else write a report, keep a receipt of the write outside the project, and the orchestrator refuses a report without one. A report from another session has no receipt and is written again.
- If the hooks are not running, the orchestrator still enforces order, audits and locks through its digests, and refuses a confirmation, because it cannot verify that you wrote it. Enable the hooks, or tell the Product Manager to go on without the check (`unchecked on`): every confirmation is then marked "not checked against their messages".
- The state file is signed with a key that stays on the machine, outside the project. On a new machine (a new cloud thread) there is no signature yet, so the record is first compared with the one last saved on GitHub, and refused when it differs. That does not find a false record that was already saved there: the repository's history shows who saved it and when. When GitHub cannot be reached, it is compared with what the machine fetched last, and you are told. The signature stops an agent from editing the state in passing; it does not stop someone who sets out to forge it with access to your home folder.
- The QA Engineer keeps its own tests in a `spec-tests/` folder inside the test folder. They stay in the project as the regression suite, and are locked with the build once you confirm it.
- Files that running the tests leaves inside the code or test folders would count as a change to the audited build. Common cache folders are ignored already, and a folder named `build`, `dist`, `vendor` or `coverage` at the top of a code or test folder; anything else is listed under `ignore_paths` in the build plan.
- Two solutions in one project never share a code or test folder. The orchestrator refuses an architecture whose folders overlap another solution's.
- The orchestrator can be run by hand: `node scripts/workshop.mjs` prints its commands, and `node scripts/workshop.mjs status` shows every solution in the current project.
- `node scripts/workshop.mjs system` lists the published design system versions and which version each solution is on, for its rules and for its look.
- **A takeover rests on your messages.** It starts only when one of your last messages asks for it, and your next message ends it; both are read from the signed record of what you wrote. Where the hooks do not run it cannot start. In a claude.ai project thread your pick arrives as a message and is checked. In Claude's own question popup your pick is not a message: Restricted Permissions is then recorded as the Product Manager gives it and marked as not checked, and Full Permissions or Custom Instructions start only once you have typed the name of the choice. If a cloud thread's machine is replaced during a takeover, the takeover gives no authority on the new machine until you write again. The hooks refuse the commands, edits and connector tools they can recognise: the usual ways to force a push or rewrite commits, to publish or deploy, to create or buy something on a hosting service, to change a database on a server, and to change a file that git held no copy of when the takeover started. They cannot see inside a script that a command runs, a deployment that a plain push sets off, or a publishing command they were never given; there the Product Manager's instructions are what holds. The list of files git holds no copy of is kept in your home folder, so on a cloud machine that is replaced it is gone, and the page then says that it cannot tell which were changed.
- **What a guard cannot see.** The hooks recognise the commands and tools they were given; no list of them is complete. For a day after `unblock atelier`, an action whose check fails goes through unchecked. And the plugin can be switched off like any other.
- **Keys in a takeover.** The list of keys that can pay or publish holds the names and files the workshop knows. The sure protection is to keep such keys out of the project and out of the session you leave alone.
- **What `costs` counts.** Every agent run that was handed in, with the model and effort it ran at, and its tokens and minutes where Claude Code keeps the transcript of that agent on this machine. It does not count an agent that handed nothing in, a report that had to be written again, or what the Product Manager itself used.
- **What the design system checks cannot see.** The running product is read in a browser, a terminal or as speech, and nothing else; a browser is opened at the sizes of the devices the spec names, and where a size is not known the usual small and large ones of that kind stand in, so a device nobody named is not looked at. The reading of the source is as good as code can make it: a value assembled while the product runs is caught only by the running check. A handler attached to a parent and not to the control itself is not recognised as that control's handler. Whether a meaning was marked rightly is judged by the Design QA Analyst, not by code.
- **What the orchestrator's test run cannot see.** A test proves an id by its name. It then breaks each rule and requires that test to fail, which finds a test that checks nothing. It shows that the test notices one way of breaking the rule, not every way, and what no change to the code can break safely is judged by the Senior Software Engineer. In an imported product, what was found is proven by the safety net as before.
- The orchestrator tells the Product Manager which effort and model to dispatch with after work came back. It cannot see whether that was done.
- The manifest has no author. Add your name under `author` in `.claude-plugin/plugin.json`, and the owner name in `.claude-plugin/marketplace.json`, before you publish it.
