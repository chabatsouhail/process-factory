# Atelier

A workshop that takes a software solution from idea to finished project. You talk freely about what you want. Specialist agents turn it into a process spec, design it, build it and prepare its rollout, through nine phases that always run in order. Auditor agents check every phase, weak work goes back until it passes, and you confirm each phase last, on a page where you can explore and try what was made.

Every piece of software serves a process that someone goes through: keeping a to-do list is one, and running a company's leave requests is another. Atelier is built on the Process Approach Model, which starts from that process and not from screens or code. The product can be anything from a notepad for one person to a system for a whole company, with screens or without.

It is a Claude Code plugin: skills, fifteen agents, hooks and an orchestrator script, packaged together. This is version 0.23.0.

Two other files hold what this one leaves out: [how it works, in detail](docs/how-it-works.md) and the [reference](docs/reference.md) of files, commands, models and limits.

## Install

Requires Claude Code 2.1.358 or later and Node.js 18 or later. Nothing else is installed.

**Try it for one session**

```
claude --plugin-dir /path/to/atelier
```

The path can be the unzipped folder or `atelier.zip`.

**Add it to your account**

On claude.ai, open Customize > Plugins, choose Add > Upload plugin and select `atelier.zip`. It then reaches Claude Code as a synced plugin the next time you start a session signed in to the same account (`/reload-plugins` loads it into a running session).

**Install it from a Git repository**

Put this folder in a repository. It already holds a marketplace file, so in Claude Code:

```
/plugin marketplace add <owner>/<repo>
/plugin install atelier@atelier-marketplace
```

## Use

Open Claude Code in the folder of the project you want to build in, then:

```
/atelier:build
```

and say what you want, in any order. Add more whenever it comes to mind. You never have to follow the phases yourself.

| Command | What it does |
| --- | --- |
| `/atelier:build` | Start a new product, carry on with one, or change one that exists: what its first users taught, someone new to give it to, a new or removed feature, a defect. This is the Product Manager. |
| `/atelier:guidebook` | Bring up the guidebook: every workflow as walks you can follow, as far as the work has come. Also records the results you paste. |
| `/atelier:status` | Where things stand, which sprint the build is in, what waits on you, what came back and why. |
| `/atelier:design-system` | See the design system of your product on one page: colours, type and sizes, every component in every state, how the product behaves and speaks. |
| `/atelier:takeover` | Let the Product Manager stand in for you while you are away, with or without instructions after the command. It ends with your next message. |
| `/atelier:run` | Try the product as one of its editions, also in a folder on your computer that is kept up to date. |
| `/atelier:export` | Put the source code of one edition into a repository or folder of its own. |
| `/atelier:import` | Bring a product that was built without the workshop under its care: five steps record it as found, and no file of it is changed. |

The first time the Product Manager runs the orchestrator, Claude Code may ask permission to run `node .../scripts/workshop.mjs`. Allow it for the project.

## The nine phases

Every phase runs the same cycle: **work, hand-in, audit, your review and confirmation**. The team is flat: no agent manages another. A script keeps the order.

| # | Phase | Who does the work | Who checks it before you |
| --- | --- | --- | --- |
| 1 | Discovery and Requirements | Business Analyst | Lead Business Analyst, Domain Expert |
| 2 | UX and Content Guidelines | Head of Design | Design QA Analyst, UX Researcher, Domain Expert |
| 3 | Task Analysis and Information Architecture | UX Designer | Design QA Analyst, UX Researcher, Domain Expert |
| 4 | Wireframing | UX Designer | Design QA Analyst, UX Researcher, Domain Expert |
| 5 | Visual Design | Head of Design | Design QA Analyst, UX Researcher, Domain Expert |
| 6 | UI Design and Prototyping | UI Designer | Design QA Analyst, UX Researcher, Domain Expert |
| 7 | Solution Architecture | Solution Architect | Principal Architect, Domain Expert |
| 8 | Development and Testing, in sprints | Software Engineer | Each sprint: QA Engineer, then Senior Software Engineer. The whole product: those two, UX Researcher, Design QA Analyst, Domain Expert |
| 9 | Rollout and Adoption | Launch Manager | Release Manager, Design QA Analyst, Domain Expert |

You are the Product Owner, and the conversation you talk to is the Product Manager.

## What you are asked for

**In phase 1, one message per round.** The Business Analyst writes a first draft from what you said, and a fresh Domain Expert reads it for what only you can know and the draft does not ask. Then you get one message, composed by the orchestrator: what was understood, the facts only you know, and at most three choices, each with its options told as a short story. You answer in your own words. An answer counts only when you wrote it after the question was put.

**Your words are kept apart from the team's proposals.** Every statement of the spec says where it comes from. One that is yours carries the note and the words, and code checks that you wrote them. One the team proposes carries its reason. You are never asked to say yes to a batch of statements: on the review page of phase 1 you answer each proposal with **Agree** or **Change**, and a proposal you asked to change blocks the confirmation until it is put right.

**A yes at the end of each phase.** When every auditor has passed a phase, you get a message the orchestrator wrote from the record: who checked it, the review page, what to check, how it was checked, what was left out on purpose, and what happens after your yes. The Product Manager passes it on as it is. Your confirmation is accepted only when it quotes a message you wrote after the audits passed.

**What to check comes from the guidebook.** Every review page opens with it. The guidebook is every workflow of your product as walks: concrete examples with named people and sample values, one for the plain case of each workflow, one for each branch, one for each rule that can refuse and one for each exception. It grows with the phases. In phase 1 a walk is a story. By phase 6 it tells you what to click and type in the prototype, and in phase 8 the same on the product, after every sprint. Nobody writes those instructions: the orchestrator follows every walk itself and writes down what it did. You mark each walk **Works** or **Something's wrong** and paste your results into the chat. A walk you marked as wrong blocks every confirmation until it is put right. A mark holds for the files you tried: when the prototype or the product changes, the walk asks for a new look.

**During the build**, a short note after each sprint, which asks for nothing.

## What is enforced by code

These are kept by a script and hooks, not left to a model's good will. The detail of each is in [how it works](docs/how-it-works.md).

- **Phase order.** Only the first phase that is not yet confirmed can be worked on. Files of later phases cannot be written, and files of confirmed phases are locked.
- **Audit gates.** A phase passes only when every required auditor passes it with no blocking and no major finding, on a written report of this round, on files that have not changed since. The orchestrator reads the verdict and the counts from the report itself.
- **A report counts only from the agent it names.** The hooks let nobody else write it and keep a receipt of the write. The orchestrator refuses a report without one.
- **Rework stays inside the findings.** When auditors send phase 1 back, the Business Analyst may add only what answers a finding or what you said. After a second failed round the maker gets more effort, after a third a stronger model.
- **A maker does not judge its own work.** The Software Engineer does not say whether its tests pass, and the QA Engineer does not say whether its own tests ran: the orchestrator runs them in a clean copy and reads the result of every test. The Senior Software Engineer reviews the tests after the QA Engineer wrote them, and both verdicts fall when the tests change afterwards.
- **Tests are tested.** The orchestrator breaks each rule on purpose, one at a time, and requires the test of that rule to fail.
- **What code can decide, code decides.** The orchestrator reads the interface against the design system, opens every place at the screen sizes your users have, counts the actions of each walk, and writes the generated files itself.
- **The agents are told by code.** The orchestrator writes each agent's task into a file and names which parts of its instructions apply to its situation. The Product Manager hands over one line and adds no opinion.
- **A change reruns what it touches.** When a confirmed phase is reopened it runs again in full, and each later phase keeps its confirmation only when the orchestrator can show it untouched.
- **An import changes nothing of the product.** Every file is fingerprinted before the first step and compared after every step.
- **No question gets lost.** Every domain question an agent raises is kept in a register. A phase cannot be confirmed while one is open, and only your own reply closes it, unless the Domain Expert agrees it needs nothing from you.
- **Files that no open work may touch are watched.** A change stops everything until the files are put back (`restore`) or you say they are right as they stand, after you were shown what changed (`accept-files`).
- **The record cannot be quietly replaced.** The state file is signed. A record the orchestrator did not sign is taken only after you saw the difference and said so, and what it confirmed waits for your own word.
- **The release is run before it is handed over.** At rollout the orchestrator sets up a clean copy, runs the tests and the release steps the plan names, and keeps the result.
- **Nothing is lost.** In a git repository the work is committed and pushed after every step, also work you have not confirmed, which says so in its title. Nothing is ever forced.
- **A guard that breaks blocks.** When a hook crashes, the action it was checking is refused and you are told why. Only you can lift that, by writing `unblock atelier` on a line of its own.

## Other things it does

- **Any interface.** Phase 2 decides in plain words what the interface of the product is: screens, commands, a spoken menu, files. Phases 4 to 6 design it in a form chosen for the product. A product without an interface skips what cannot apply, with the reason shown to you.
- **A design system.** The Head of Design builds it in steps, each checked before the next. It is published in versions, and several products in one project can share it.
- **Extensions and editions.** An optional part of the product lives in folders of its own and cannot break the core. An edition is a named set of extensions and settings, for a client or a package. `Base` is the core alone.
- **A takeover.** While you are away the Product Manager can decide what you would decide and confirm phases for you, inside limits the hooks keep. Each phase confirmed that way waits for your own word when you return.
- **An existing product.** `/atelier:import` records any codebase as found in five steps. A project that was made with an older Atelier is imported the same way: its old workshop records are set aside unread, and its code is treated like any other.
- **A review page for every phase**, made by the orchestrator from the phase's own files and the auditors' reports. No agent writes it.

## What stays with you

- The domain knowledge. The workshop asks; it does not know how the process works for you.
- The brand facts: the name, the tone, and whatever makes the product recognisable.
- The confirmations, one per phase.
- The usability test with real users. Phase 6 produces the script, but a walk-through by an agent does not replace real people.
- Releasing the product and the rollout itself. The workshop leaves the product ready to release and prepares the first limited release, the close watch and the release to everyone. You carry them out, and bring back what they teach through `/atelier:build`.
- What a takeover decided for you.

## Cost

Each agent declares its own model and effort; the table is in the [reference](docs/reference.md). A run with nothing sent back dispatches about 40 agents outside the build and three per sprint inside it, plus the five auditors of the whole product. Work that is sent back costs more. `node scripts/workshop.mjs costs <slug>` shows the agent runs of a product, which model and effort each ran at, and which checks found something.

The Product Manager runs on whatever model your session uses. It coordinates many steps over a long run, so the strongest tier you have suits it.

## Good to know

- **Products of older versions.** This version works on products it started itself. A product started with an older Atelier is refused by name, and `/atelier:import` takes it in as an existing codebase.
- **In a claude.ai project** each thread works on a machine of its own. The work is saved after every step to one branch per product, and a new thread brings it in with `sync`.
- **The first message.** What you write before a product exists is kept for a day and adopted when the product is created, so you are not asked to paste it again.
- **Where the hooks do not run**, the orchestrator still keeps order, audits and locks, and refuses confirmations, because it cannot check that you wrote them. `unchecked on` lets the work go on, with every confirmation marked as not checked.
- The orchestrator proves that the words of a confirmation are yours and recent. It cannot judge what they mean: reading your reply as a yes stays with the Product Manager, and the quoted words stay in the record.
- The key that signs your messages and the record is in `~/.claude/atelier/`. It guards against shortcuts, not against a program on your machine that deliberately reads the key.
- The facts the instructions repeat are printed by the code: `node scripts/workshop.mjs facts`. A test fails when a document says something else.

More of these, and every file of the plugin, are in the [reference](docs/reference.md).
