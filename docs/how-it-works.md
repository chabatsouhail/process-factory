# How Atelier works, in detail

The README says what Atelier is and how to use it. This file holds the detail behind each part of it.

## How it works

```mermaid
flowchart LR
  U([You, the Product Owner]) -- talk freely --> L[Product Manager<br/>the lead conversation]
  L -- dispatches --> M[Maker agent]
  M -- work --> O{{Orchestrator}}
  O -- submit --> A[Auditor agents<br/>incl. the Domain Expert]
  A -- fail: back to maker --> M
  A -- upstream: reopen earlier phase --> O
  A -- all pass --> R[Review page]
  R -- explore, try, comment --> U
  U -- your yes --> O
  U -- your comments --> M
  O -- next phase --> L
  M -. domain questions .-> L
  A -. domain questions .-> L
  L -. asks you .-> U
```

Every phase runs the same cycle: **work, submit, audit, your review and confirmation**. The team is flat: no agent manages another. A script keeps the order.

| # | Phase | Steps of the model | Who does the work | Who checks it before you |
| --- | --- | --- | --- | --- |
| 1 | Discovery and Requirements | 1 Process research, 2 User research | Business Analyst | Lead Business Analyst, Domain Expert |
| 2 | UX and Content Guidelines | The interaction and content rules for steps 3 to 8 | Head of Design | Design QA Analyst, UX Researcher, Domain Expert |
| 3 | Task Analysis and Information Architecture | 3 Task analysis, 4 Information architecture | UX Designer | Design QA Analyst, UX Researcher, Domain Expert |
| 4 | Wireframing | 5 Wireframes | UX Designer | Design QA Analyst, UX Researcher, Domain Expert |
| 5 | Visual Design | The look for steps 6 to 8, for the components the wireframes use | Head of Design | Design QA Analyst, UX Researcher, Domain Expert |
| 6 | UI Design and Prototyping | 6 User interface, 7 Prototype, 8 Usability test | UI Designer | Design QA Analyst, UX Researcher, Domain Expert |
| 7 | Solution Architecture | 9 Technical architecture | Solution Architect | Principal Architect, Domain Expert |
| 8 | Development and Testing, in sprints | 10 Building | Software Engineer | Each sprint: QA Engineer, Senior Software Engineer. The whole product: those two, UX Researcher, Design QA Analyst, Domain Expert |
| 9 | Rollout and Adoption | 11 First limited release, 12 Close watch, 13 Release to everyone | Launch Manager | Release Manager, Design QA Analyst, Domain Expert |

You are the Product Owner, and the conversation you talk to is the Product Manager. Inside the plugin each phase and each role keeps a short id that files and commands use (`spec`, `design-direction`, `tasks`, `wireframes`, `visual-system`, `prototype`, `architecture`, `build`, `rollout`; the agents are listed further down). You never need them.

These things are enforced by a script and hooks, not left to the model's good will:

- **Phase order.** Only the first phase that is not yet confirmed can be worked on. Files of later phases cannot be written, and files of confirmed phases are locked.
- **Strong audit gates.** A phase passes only when every required auditor passes it with zero blocking and zero major findings, on a written report made after the submission, on files that have not changed since. The orchestrator reads the verdict and the number of findings from the auditor's own report, and refuses a report whose numbers differ from the findings it lists. What the Product Manager says about an audit counts for nothing. Every auditor of a round reports before anything moves, so the maker gets all findings at once. An auditor's first report of a round stands: it cannot be replaced by a kinder one. A failed audit sends the work back. Afterwards the auditors who failed it audit again, and so do the Domain Expert and the QA Engineer every time; an auditor who passed is not dispatched again in that rework.
- **The build runs in sprints.** The build cannot be handed to its auditors until every slice of the build plan has been built and passed by both of its checkers, in order. A sprint passes only on the orchestrator's own run of the tests: when the QA Engineer's pass is recorded, the orchestrator runs them in a clean copy and reads the result of every single test. A rule, state change or exception counts as proven only by a passing test that is named with its id and stands in the QA Engineer's own test folder. Nobody reports a run. Then the orchestrator breaks each rule on purpose, one at a time, in that copy: the test of that rule must fail, and a test that still passes is refused because it checks nothing. The Senior Software Engineer checks after the QA Engineer, and reviews the tests as well as the code, above all those of the rules that code cannot break safely.
- **What code can decide, code decides.** At every hand-in from the wireframes on, the orchestrator reads the work against the design system itself: the source, the choice made for each marked meaning, and from the prototype on what the running product really shows, at every screen size your users have. It writes the generated files and numbers the design system's versions itself. A phase is refused while a spec id it must cover is missing, unless the gap is listed with its reason, which you are shown.
- **A maker does not judge its own work.** The Head of Design makes the design system and audits nothing. The Software Engineer does not say whether its code follows the design system, and the QA Engineer does not say whether its tests passed: the orchestrator finds out.
- **Files that no open work may touch are watched.** The files of later phases and every recorded report are compared before each command that moves the work on. A change stops everything until the files are put back (`restore`) or you say they are right as they stand (`accept-files`).
- **A change reruns what it touches, and a skipped phase is shown to be untouched.** When a confirmed phase is reopened, by you or by an auditor, it runs again in full. After you confirm it, the orchestrator compares it with the copy of what you confirmed before, item by item, and looks at each later phase in order. A phase keeps its confirmation only when its files are byte for byte what you confirmed, none of them names anything that changed, nothing that was added is missing from it, and the orchestrator's own checks on it still pass. It prints that evidence, and you are told. The first phase that fails one of these runs again in full, and what it changes is carried on. A change that cannot be tied to numbered items reaches every later phase. You can have any kept phase run all the same.
- **An extension cannot break the core.** Every extension lives in folders of its own. The spec check refuses a core that depends on an extension; the orchestrator refuses a build in which shared code names one; and before the QA Engineer's pass counts, the orchestrator runs the tests itself on the whole product, on a copy without any extension, and on a copy with each extension alone.
- **An import changes nothing of the product.** The orchestrator lists every file with its fingerprint before the first step and compares before and after every step. The hooks refuse edits to the product from the first minute.
- **Nothing is retyped.** Your words are copied by the orchestrator from the message you typed, into the notes, the answers and the confirmations. The design tokens and the wording of every message are data. The orchestrator writes them into the prototype and the code, and refuses a phase whose copy differs.
- **The review page is the work itself.** The orchestrator makes the page of each phase from that phase's files and from the auditors' reports. No agent writes it, and the hooks let nobody edit it.
- **You confirm last, and only you.** A phase is shown to you only after its audits pass. The orchestrator keeps what you write (the last 500 messages, in `workshop/.messages.json` on your machine, each one signed with a key kept outside the project) and accepts a confirmation only when it quotes, word for word, a message you wrote after the audits passed. The same holds when you take a new design system version or keep the older one, for every statement the spec gives as your own words, and for brand facts taken as assumptions.
- **No question about your solution gets lost.** Every domain question an agent raises in a report is kept in a register. A phase cannot be confirmed while one is open, and only your own reply closes it. When the Product Manager thinks a question needs nothing from you, the Domain Expert has to agree before it is closed; if it does not, you are asked. What was closed that way is shown to you with its reason when you confirm.
- **Nothing is lost.** When the project is a git repository, the orchestrator commits and pushes the work after every step: each hand-in, each audit, each sprint, each confirmation. Work you have not confirmed is saved too and says so in its title. What you write is saved the moment you send it. Only the workshop's own paths are committed, never a local settings file, never what else you have staged, and nothing is ever forced.
- **A guard that breaks blocks.** When a hook crashes or takes too long, the action it was checking is refused and you are told why. Only you can lift that, by writing `unblock atelier` on a line of its own; it holds for a day, and only for actions whose check fails.
- **What you confirmed can be put back.** The orchestrator keeps a copy of every confirmed phase. When a confirmed file changes outside the workshop it names the files and, if you say so, restores them exactly.

### A guidebook that grows with the phases

Being asked to confirm a phase is only worth something if you know what to check. So every review page opens with the guidebook, and `/atelier:guidebook` brings it up at any other time.

The guidebook is every workflow of your product as **walks**: concrete examples with named people and sample values. There is one walk for the plain case of each workflow, one for each branch, one for each rule that can refuse and one for each exception. They are written once, in phase 1, and each later phase adds a layer to the same walks:

| Phase | What each walk gains | What you check with it |
| --- | --- | --- |
| 1 Discovery and Requirements | The story, step by step. Every statement of the phase is marked as your own words (with the words) or as the team's proposal (with the reason) | Is this how it goes? Which proposals are wrong? |
| 2 UX and Content Guidelines | Under each refusal and exception, what the product must tell the person | Is that what they need to hear? |
| 3 Task Analysis | The steps of the person's task, and which tasks matter most | Is this the order you would do it in? |
| 4 Wireframing | Where each step happens and what shows afterwards, with a button that shows the screen | Is everything you need there? |
| 6 UI Design and Prototyping | What to click and type in the prototype, with a picture of each action | Try it with only the goal first. Then: did you see what the guide says? |
| 8 Development and Testing | The same on the product, after every sprint for the walks built so far | The same, on the real thing |

Three things make it trustworthy. What must happen after a step always comes from an earlier phase you confirmed, never from whoever built the thing being checked. Nobody writes the instructions: the orchestrator follows every walk itself in a browser, at the sizes of your users' devices, checks after each step that the place, the state and the message are the ones the wireframes promised, and writes "Click **Send request**" from the name the button really carries. And a walk it cannot follow stops the hand-in, so you are never given instructions that do not work.

You mark each walk **Works** or **Something's wrong**, and paste your results into the chat like comments. A walk you marked as wrong blocks every confirmation until it is put right and you mark it again, or you take the mark back. You may still confirm without following every walk; the record then says how many you had checked. When anything a walk rests on changes later, the guidebook says "changed since you checked". With little time, a ten-minute route takes you through the most important task of each person.

A product without screens has a guidebook too: for one used by commands the steps are the commands and what they print.

### A review page for every phase

You are not only told what was made. When the audits of a phase pass, the workshop writes one page for it, a single file that opens in any browser, and you judge the phase there:

| Phase | What you can do on its page |
| --- | --- |
| 1 Discovery and Requirements | Read the goal, walk the process one step at a time with the rules and exceptions that apply at each step, see each record's lifecycle drawn, and see first what still waits for your yes |
| 2 UX and Content Guidelines | Read the rules per role, every message the product can show and what it must say, how the product speaks, and what its interface is with the form chosen for phases 4 to 6 and why |
| 3 Task Analysis and Information Architecture | Flip through the tasks one by one, filter them by role, and read under each task the edge cases that surface in it; walk the app map |
| 4 Wireframing | See what the user meets at each step, in the form chosen for the product. For a product with screens: click through the wireframes as you would use them, at phone, tablet or full width. Read the wording of every message |
| 5 Visual Design | See how the product presents itself. For a product with screens: every colour, type size and component in every state, and where each is used |
| 6 UI Design and Prototyping | Try it before it is built, from start to done for every task, and read the script for the test with real users |
| 7 Solution Architecture | Read the technology in plain words, what "ready to release" means for this product, the state diagrams, and the sprint plan |
| 8 Development and Testing | Follow the sprints, read what works now and how to try it, and see each rule beside the test that proves it |
| 9 Rollout and Adoption | The release checklist with the steps that are yours, the first limited release, the help for the people who use it, the close watch, the release to everyone |

Every page also has a tab **How it was checked**: what each auditor checked, in its own words, what was sent back and that it was fixed, and the questions the team raised. It says honestly how edge cases were checked. In phases 1 to 7 they are checked on paper, by auditors who read every rule and walk every path by hand, because there is no product to run yet. From phase 8 on, each one is proven by a test that runs.

To **comment**, press Comment beside anything on the page, then "Copy my comments" and paste them into the chat. They are kept as your words and go back to the maker of the phase; the auditors check the result again and the page is written again. Writing in the chat directly works just as well. The pages stay in the project, in `workshop/<solution>/review/`.

### Phase 8 runs in sprints

Phases 1 to 7 and 9 are each one piece of work. The build is different: a fault in the first part of the code is built upon by everything after it, so it is checked as it grows.

- The build plan of phase 7 cuts the product into slices, each something a person can do from start to end. Each slice is one sprint.
- In a sprint the Software Engineer builds one slice. The QA Engineer writes tests for it from the spec, not from the code, each named with the rule, state change or exception it proves. The orchestrator then runs them itself, with the tests of every earlier sprint, in a clean copy. After that the Senior Software Engineer reviews the code and those tests. A fail is fixed before the next slice is started, and both check the fix.
- After each sprint you get a short note: what works now and how to try it. It asks nothing of you, and the next sprint starts by itself. If you do answer with a comment, it is taken up.
- After the last sprint, all five auditors of the phase check the whole product once: the QA Engineer proves the setup from a clean copy, the UX Researcher starts the product and uses it as each role would, the Design QA Analyst holds the screens against the prototype. Then you confirm, once.

### Nothing is lost: how the work is saved

- **After every step.** Each hand-in, audit, sprint and confirmation is committed and pushed by the orchestrator. A save of work you have not confirmed says "(not confirmed)" in its title; a confirmation is titled with the phase and who confirmed it.
- **Your words, at once.** Every message you send is appended, word for word, to `workshop/user-words/<date>.md` and saved before any agent has run.
- **One branch per product.** Every session saves to the same branch, whatever branch its own copy has checked out: the repository's default branch, or the one you name with `node scripts/workshop.mjs branch <name>`. A new session or a new thread starts by bringing that branch in, and carries on from where the work stands, confirmed or not. A save pushes the commits of the copy it is made in, so keep a session's copy to the product: other work committed there goes to the product's branch with it.
- **When a session may not push to that branch**, the work is pushed to the session's own branch instead and you are told, so that it is on the server either way. Two sessions that both changed the product are never merged by the workshop: you are told, and nothing goes on until it is settled.
- Set `ATELIER_PUSH=off` to keep the commits local, or `ATELIER_COMMIT=off` to switch both off.

### A run goes all the way

The Product Manager does not stop between phases or between sprints. It pauses only for your confirmation of a phase, for a question about your solution, or for a step that is yours alone. A failed audit or an upstream change is not a stop: the work is redone and the run continues. Where every phase stands is kept in the project, not in the conversation, so a new session picks up exactly where the last one ended.

The run ends when all nine phases are confirmed and the product is **ready to release**. What that means depends on the kind of product, so it is decided for yours in phase 7 and you read it there before you confirm: what is released and to whom, how it reaches the people who use it, what must exist before first use, where what they put in lives and how it survives, how a release is replaced and taken back, and how a failure is noticed.

- The build is not accepted without a release guide, documented settings with no secret in the code, and a setup that works from a clean copy. The QA Engineer proves that setup in a clean copy and checks each of those answers against the product, and the Release Manager follows the guide once more at the end.
- The rollout has three steps for every product: a first limited release, a close watch, the release to everyone. What goes into each follows from who your users are: a few people who can be trained in a room, one person using their own product, or people nobody can reach.
- Every person who uses the product gets a guide in their language, naming everything exactly as the build shows it.
- The workshop never puts the product where its users reach it, opens accounts or spends money. Releasing is your step.

### Any interface, not only screens

An interface is any point where someone, or something, exchanges with the product. A program used in a terminal has one, and so does a service another program calls. Phase 1 decides, in plain words, whether your product has one: does anyone or anything interact with it, who or what, and how do they give it something and get something back? The three phases that design the interface then each answer a question, in a form chosen for your product:

| Phase | The question |
| --- | --- |
| 4 Wireframing | What does the user meet at each step, what can they do there, and how does the product respond? |
| 5 Visual Design | How does the product present itself, so that it is clear and consistent? |
| 6 UI Design and Prototyping | Can someone try it before it is built? |

The Head of Design chooses the form of each answer in phase 2 and writes why; you read that when you confirm phase 2. The auditors check the answer, not the format. If a question truly does not apply to your product, the reason is written down, checked and shown to you, and the work moves on. A product with screens is designed exactly as before.

### Fixed questions, your product's own answers

The workshop is not limited to the examples its instructions mention. Three things see to that.

- **Every list in the instructions says what it is.** A list marked *complete* is all there is: the nine phases, your confirmation, what waits for you in a takeover, the formats the scripts read. A list marked *starting points* stands under a question, and the question is what binds: the list only shows where answers have often been found. A test of the plugin fails when a list carries no mark.
- **Every check is narrow enough to prove.** An auditor is not asked whether something is clean, plain or in proportion. It is asked questions that point to evidence, that two people would answer the same way, and where a wrong answer can be recognised: which rule of the direction does this follow, how many actions does the most frequent task take against the minutes this person has, which sentence of your notes does this come from.
- **Each phase is held to what your product needs from it.** At the start of every phase from 2 to 9, the maker writes down what this product needs from the phase, which question each need answers, in which file, and what it leaves out and why. The orchestrator holds the work to that list as strictly as it used to hold it to fixed file names, the auditors check the list itself, and you see it first on the review page. A product with no data model, no screens or no guides says so with a reason instead of filling in an empty page.

What follows from it:

- **Phase 1 asks three questions beyond the steps**: what could stop each step from going as described, and what happens then; what must stay true the whole time (how fast, how private, how much); what in the situation of the people who use it limits how they can use it. Each is asked through narrow parts, of every step, every thing the product keeps and every person. The answers are on the review page.
- **The architecture names the risks of your product**: what could harm the people who use it or what they keep in it, and where each risk is prevented. Each is built and proven by a test like a rule, and the auditors look for the ones that were missed. The usual checks of the technology in use still apply where they have an object.
- **The design fits the product**: what makes it recognisable is found from what you already show under its name, not assumed to be a logo, colours and typefaces; the situations people meet more than once and the states something can be in are found from your process, not taken from a list.
- **Every report ends with "What else this product needs"**: what the agent found your product needs that none of its instructions asks about, with evidence, or "nothing" with what it checked. The orchestrator refuses a report without it, and you see every point on the review page.

### While you are away: the takeover

Work normally pauses whenever it needs you. With `/atelier:takeover` the Product Manager stands in for you until your next message, so that it does not.

- **Starting it.** Write `/atelier:takeover`, with instructions after it if you have any. The Product Manager writes back what it understood, or that there are none and what the defaults are, and asks one question: **Custom Instructions** (shown only when you wrote some), **Full Permissions** or **Restricted Permissions** (always the recommended one). It starts after your choice.
- **It goes to the end and decides everything about the product**, from your goal and your own words. What you never said is either a preference, which it decides and marks "decided for you", or a fact, which it takes with the most cautious answer, marks as an assumption, and has built as a setting where that is possible. It may confirm every phase for you, phase 1 too, but only after every auditor has passed it. It never skips or overrules an auditor: a phase they keep sending back stays unconfirmed and is reported to you.
- **Full Permissions:** nothing else waits for you. It exports, puts the product online, and changes or deletes data and files that git holds no copy of where the work needs it. No copy is made: what is deleted there cannot be brought back. You are shown which of those files were changed or deleted.
- **Restricted Permissions:** three things wait for you: exporting, putting the product online, and any change to data or files from before the takeover that git holds no copy of.
- **Custom Instructions:** Full Permissions with what you wrote, and your words win where they differ.
- **Never on a choice alone:** opening accounts or spending money. Only your own words in the takeover command, naming it, allow it. A general "do whatever you need" does not.
- **Never at all in a takeover:** erasing git history (a forced push, deleting a branch or the repository, rewriting commits, removing the `.git` folder). Nothing you pick or write lifts it, because git history is what lets everything else be undone.
- **"Data" means** the information the product stores when people use it, in its database or wherever that product keeps it. Source files, specs and designs are never data: git keeps every version of them, so they are edited and deleted wherever the work needs it, in every choice.
- **The hooks refuse what waits.** While a takeover runs, a shell command, a file edit or a connector's tool that does one of these things is refused, and noted for your return.
- **Your instructions** hold for that takeover only: "don't confirm anything about pricing until I'm back", "keep a note of every change to the login".
- **Your first message ends it.** Before anything else you get the page **While you were away**, riskiest first: the goal it chose if it chose one, assumptions that bear on money, law, safety or personal data, other assumptions, choices, each phase it confirmed for you and why it judged you would say yes, and what you asked to have noted. For each phase you say, in your own words, keep or reopen. Once the takeover has ended, nothing is exported until you have kept every one.

### The goal and the domain come first

The product goal and the domain knowledge make or break a solution, so the workshop treats them differently from everything else:

- Everything you say about the solution and the process it serves is saved word for word in `notes/`. That is the only source of domain facts for every agent.
- Every statement of the spec says where it comes from: your own words, with the note and the words, copied by code, or a proposal of the team, with its reason. Code refuses a statement that claims words you did not write. You answer each proposal on the review page with Agree or Change; a proposal you asked to change blocks the confirmation.
- Phase 1 asks you once per round, in one message the orchestrator composes: what it understood, the facts only you know, and at most three choices, each with its options told as a short story. A fresh Domain Expert reads the first draft for what it should have asked before you are asked anything.
- An answer counts only when you wrote it after the question was put. When auditors send phase 1 back, the Business Analyst may add only what answers a finding or what you said: the product does not grow with every round.
- The **Domain Expert** audits every phase for three things: the work serves the goal, no domain fact was guessed, and nothing you said was ignored.
- The **UX Researcher** speaks for the people who will use the product, at every phase where their work takes shape: it reads what you said about them in `notes/` and the results of any test you ran with real users, and holds the design and the built product against both.
- No agent may decide a domain fact. At any phase, makers and auditors report domain questions and the Product Manager puts them to you in plain words, a few at a time. An answer that changes how the process works reopens the spec.

### Design system and Head of Design

Every solution in a workspace shares one design system, in two parts. The **rules** are the interaction patterns, the content guide, the name and the tone. The **look** is what makes the product recognisable (for most products with screens a logo, colours and typefaces), the design tokens, the styled components, and a preview that shows them. The **Head of Design** owns both, separately from the UX Designer who draws the screens and the UI Designer who builds the prototype. The system is kept as published versions in `workshop/design-system/versions/`, which nobody edits, and every solution carries its own copy of the version it is designed against.

The system is written for agents. No agent is handed a list of tokens or components to pick from: it says what a thing means, and code gives it the one component and variant that the system's choosing rules hold for that meaning.

- The system has **six layers, built in six steps**: principles, then interaction and content (in the **design direction** stage, right after the spec), then the component list, foundations, tokens in three tiers, and components with their choosing rules (in the **visual design system** stage, after the wireframes, when it is known what the interface really uses). In the first solution of a workspace the first stage publishes version 1, the rules, and the second publishes version 2, the rules plus the look.
- **Each step is checked three times before the next begins**: by the orchestrator's own checks, by the Design QA Analyst, and by the Product Manager, who confirms it with a written reason or sends it back. You read those reasons when you confirm the phase. You are not asked at each step.
- The UX Designer **marks what each thing in the wireframes means** (`marks.json`). Code resolves every mark to a component and a variant (`choices.json`), and writes the token and component style files. The UI Designer and the Software Engineer build from those choices.
- **Three checks run at every hand-in**, all by code: the source holds no value, component or variant outside the system; every choice is the one the rules give; and what the running product shows, opened in a browser, a terminal or as speech, is what was chosen.
- There are no additions on the side. What the system lacks is added through the step that owns it. Two kinds of exception exist, each written down with its reason and shown to you.
- The Head of Design changes the system only in its own solution's copy. That draft touches no other solution. When you confirm the stage that changed it, the orchestrator publishes the changed copy as the next version.
- **Brand facts are yours**, like domain facts: the name, the tone, and whatever you already show the world under that name. You are asked when the work needs them: the name and the tone before the design direction, what makes it recognisable before the visual design system stage. If you have none, the Head of Design proposes a neutral start and you confirm it in your own words.
- A new version that only **adds** (a new component, a new token) interrupts no other solution. One that **changes or removes** something asks you, for each solution designed against it: take it or keep the older version, which the solution still holds in full. Taking a new **look** (tokens, components, brand facts) reruns that solution from the prototype on, and its design direction, tasks and wireframes stand. A solution that has not reached its visual design system stage is not interrupted by a new look. Adopting changed **patterns, content rules, name or tone** reruns it from the design direction on. Neither choice can be recorded without a message from you.

### Changes, extensions and editions

A product is never finished. Whatever comes after the first release, you say it to `/atelier:build` in your own words. A change is not put in a kind. The Product Manager asks one question: **which is the earliest phase this change affects?** That phase is reopened, whatever the change is: a new rule, a new language, a new look, something that must be faster, a move to another host, a defect.

When the change is to what the product does, a second question decides where it goes: **who gets it?**

| Who gets it | What it is | Where it goes |
| --- | --- | --- |
| Core | Everyone who gets the product gets it. | The shared product. |
| Setting | The same behaviour with a value that differs from one to the next. | A setting with a standard value; an edition's own value in that edition's record. |
| Extension | An optional part: some use it, the product works without it. | Folders of its own, apart from the shared code. |

- **An extension is named after what it does, not after a client.** One client may use it, several, or none yet. It lives in folders of its own. An extension can say that it needs another one, or that it cannot be used with another one. Turning one off hides what it stored and never deletes it.
- **A removal is placed the same way.** Removed for everyone, it leaves the product. When only some clients must not have a core feature, it moves out of the core into an extension: the others keep it. If the rest of the core depends on it, you are told what would break before anything changes. An extension that an edition still includes cannot be deleted.
- **A bug fix or a core feature is made once**, in the shared code, for every edition.
- **A change reruns only the phases it touches.** The orchestrator compares what you confirmed before and after, id by id, and for every later phase it either runs it again and says why, or keeps its confirmation and prints the evidence. You can have any kept phase run all the same.

**Editions.** An edition is a named list of extensions and setting values: for one client, for several, or a package such as "Basic" or "Pro". Every product, new or imported, has the edition **Base** from the start: the core alone with the standard settings. Base cannot be renamed, deleted or given extensions, and no other edition can take its name. Before you confirm a build, the orchestrator itself runs the tests of the whole product, of the core without any extension, of each extension with only what it needs, and of every edition as recorded.

**Run.** `/atelier:run` asks which edition you want to try and remembers it until you change it. It makes a copy of exactly that edition, tests it, and tells you what you are running and how to start it. Say "run locally" to have the edition in a folder on your computer: the folder is remembered and brought up to date after every confirmed change made through the build. If the project already lives on your computer, it runs from there. Only if you ask, an extension can be turned on or off for one trial, which changes no edition. Files you changed by hand in a trial folder are listed before they are overwritten.

**Export.** `/atelier:export` asks which edition, shows you exactly what it holds, and after your yes puts its source code into a repository or a folder of its own that you added to the project and named. Before you are asked, you see every file the export will hold. Only a product whose phases are all confirmed is exported, only an edition you agreed to in your own words, and only after its tests pass in a copy of that edition. The export holds the product and nothing else from the project: the code folders, the test folders and the single files the build plan names. A file that looks like a secret (a private key, a credentials file, a token in a text) stops the export. It holds none of the workshop's notes and reports, no other edition or its name, no unused extension, no local settings file and no history of the main repository.

| The destination holds | What export does |
| --- | --- |
| Nothing | The first export. |
| The same edition, an older release | Updates it. |
| The same edition, the same content | Says it is up to date and touches nothing. |
| The same edition, a newer release | Stops and tells you. |
| Another product or edition, or other files | Refuses. |
| Files changed there by hand | Stops and lists them. |

`/atelier:status` shows, for each edition, the release it was last exported at and whether that export misses a later change.

After each change `changes <slug>` shows what changed, which phases ran again and why, and which kept their confirmation and on what evidence.

### A product that was built elsewhere

`/atelier:import` records an existing product as found, in five steps, each checked and confirmed by you: a survey (which the orchestrator checks itself by running the product's own tests, and after which you can stop), the process as found, the design as found, the architecture as found with a safety net of tests, and the rollout as found. Every fact read from the code names its file and line, and the review pages show it apart from what you said. Behaviour that looks wrong is listed as "intended or bug?" and never fixed. Secrets are named, never copied. No file of the product changes: the import adds the `workshop/` folder and one folder of tests, records the commit it started from, and one command takes it away again until the first change. Afterwards the product stands like one the workshop built: existing code counts as finished, the safety-net tests must pass after every change, and old code is brought to the workshop's standards only where a change touches it. A clean import is about 17 agent runs, 20 to 25 with rework.

### Technology

The platform (web, mobile, desktop) is part of the spec and follows from where and on what device people do the work. The stack and hosting are fixed at the latest in the architecture stage. What you always use (for example your usual stack, your host, the interface languages) is written once in `workshop/profile.md`, which every agent reads and every solution inherits. A constraint you state for one solution goes in its spec.
