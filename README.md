# Atelier

A workshop that takes a software solution from idea to finished project, built on the Process Approach Model. Every piece of software serves a process that someone goes through: keeping a to-do list is one, and running a company's leave requests is another. You talk freely about what you want. Specialist agents structure it into a process spec, design it, build it and prepare its rollout, through nine phases that always run in order. Auditor agents check every phase, weak work goes back until it passes, and you confirm each phase last, on a review page where you can explore and try what was made. A run carries on until the finished product is ready to release, and while you are away the Product Manager can stand in for you so that it does not wait.

A product that exists keeps changing, and the workshop is built for that too: every change comes in through the same door, reruns only the phases it touches, and a product that was built elsewhere can be imported without changing a file of it.

It is a Claude Code plugin: eleven skills, fifteen agents, four hooks and one orchestrator script, packaged together. This is version 0.22.0.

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
- **You confirm last, and only you.** A phase is shown to you only after its audits pass. The orchestrator keeps what you write (the last 500 messages, in `workshop/.messages.json` on your machine, each one signed with a key kept outside the project) and accepts a confirmation only when it quotes, word for word, a message you wrote after the audits passed. The same holds when you take a new design system version or keep the older one, for the words the spec records as your confirmation of the goal and of each assumption, and for brand facts taken as assumptions.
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

A product without screens has a guidebook too: for one used by commands the steps are the commands and what they print. A product started before version 0.20 can be caught up without opening any phase again (see Updating).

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
- Every fact in the spec is something you stated, or an assumption you confirmed in your own words, or an open question. An unconfirmed assumption or an unanswered blocking question stops the spec from going to audit.
- The spec opens with the goal: the problem, what the solution must achieve and how success is measured. It needs your confirmation in your own words.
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

## Install

Requires Claude Code and Node.js 18 or later. Nothing else is installed.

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
| `/atelier:build` | Start a new solution, carry on with one, or change one that exists: what its first users taught, someone new to give it to, a new or removed feature, a defect. This is the Product Manager. |
| `/atelier:takeover` | Let the Product Manager stand in for you while you are away, with or without instructions after the command. It ends with your next message. |
| `/atelier:run` | Try the product as one of its editions. Remembers the edition, makes and tests a copy, also in a folder on your computer that it keeps up to date. |
| `/atelier:export` | Put the source code of one edition into a repository or folder of its own, or update the one that holds an older release of it. |
| `/atelier:guidebook` | Bring up the guidebook: every workflow as walks you can follow, as far as the work has come. Also records the results you paste, and catches up a product started before it existed. |
| `/atelier:design-system` | See the design system of your product on one page, behind a link where the session can publish one: colours, type and sizes, every component in every state, how the product behaves and speaks, the published versions, and what is not made yet. |
| `/atelier:status` | Where things stand, which sprint the build is in, what waits on you, what came back and why. |
| `/atelier:import` | Bring a product that was built without the workshop under its care: five steps record it as found, no file of it is changed, and it can be taken away again. |

The first time the Product Manager runs the orchestrator, Claude Code may ask permission to run `node .../scripts/workshop.mjs`. Allow it for the project.

What you will be asked for: answers to questions about your solution and your brand, and a yes at the end of each phase. What you get at each confirmation: the review page of the phase, a short plain summary of what was made and what to try, how it was checked and how many rounds it took. During the build you also get a short note after each sprint, which asks for nothing.

## What each part does

```
.claude-plugin/plugin.json     the manifest
skills/
  build/                       the Product Manager: intake, dispatching, sprints, questions, review pages, your confirmations, every change, and the editions
  run/                         trying an edition, also in a folder on your computer
  export/                      delivering an edition's source code to a repository or folder of its own
  takeover/                    standing in for you while you are away, and what you are shown when you are back
  status/                      plain status report
  guidebook/                   the guidebook at any time, your results, and catching up an older product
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
  workshop.mjs                  the orchestrator: order, audit gates, sprints, confirmations, changes, import, traceability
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

## Updating the plugin

- **Version 0.15 widens the workshop and lets the work go on without you.** What you will notice:
  - The main conversation is now called the **Product Manager**, phase 1 is **Discovery and Requirements**, and the maker of phase 9 is the **Launch Manager**.
  - `/atelier:takeover`: the Product Manager stands in for you while you are away (see "While you are away").
  - Phase 1 always asks how you manage today, decides in plain words whether the product has an interface, and asks what a product someone keeps their own things in raises: the first use with nothing in it, undoing, a lost or replaced device, the same thing in two places, getting it out again. The Domain Expert brings what is commonly known about your product's field as a few questions, never as facts; "no" and "later" are answers.
  - Phases 4 to 6 design any interface, in a form chosen for the product and shown to you with its reason. A new product needs `design/direction/interface.json`; a product already past phase 2 carries on as screens.
  - "Ready to release" is decided per product in phase 7 (the `release` part of the build plan, required for products built here), and phase 9 follows who your users are.
  - Core, setting, extension and edition are defined by who gets what. A second worked example, a to-do list, stands beside the leave requests.
  - A spec written before this version is still read; a new one says what its interface is (`technology.interface`).
- **Version 0.14 calls itself a workshop, for any software solution.** What was "the factory" is now "the workshop" everywhere, and nothing assumes a company any more: the same nine phases and the same process model carry a notepad or a to-do list as they carry a system for many people, each at its own size. A new product keeps its files in `workshop/`. A product that was started earlier carries on in its `factory/` folder, which keeps its name, and places that hold an earlier export are recognized and updated as before.
- **Version 0.22 marks whose words the statements of an older product are.** When a product started before version 0.20 has been caught up, `/atelier:guidebook` offers one more step: each statement of phase 1 is marked as your own words or as the team's proposal, from your notes. No statement changes, and the orchestrator refuses any other difference from the spec you confirmed. What you said and is in no note shows as proposed; say so and it is put right. The step takes one run of the Business Analyst and one of the Domain Expert.
- **Version 0.21 adds `/atelier:design-system`**, which brings up the design system of your product as a page, in whatever phase it is in. The first time it is published its link is kept, and every later call updates the page behind the same link. The guide the agents read, which had that name, is now called `design-method`. The preview made in phase 5 now shows every component in each of its states, which it used to leave out. Nothing you confirmed runs again.
- **Version 0.20 adds the guidebook.** What you will notice:
  - **Every review page opens with it**, and `/atelier:guidebook` writes it at any time (`workshop/<slug>/guidebook/index.html`).
  - **A new product** gets walks in phase 1 and every statement of that phase marked as yours or proposed; the tasks become data (`design/tasks.json`, from which `tasks.md` is written); phases 4, 6 and 8 each add a file the orchestrator checks. No agent was added and no agent runs more often. The prototype and each sprint take a little longer, because every walk is followed in a browser.
  - **A product you already started keeps working as it is**: nothing new is asked of it. To give it a guidebook, say so (`/atelier:guidebook`). Each phase you confirmed then gains its layer without being opened again: about one agent run per confirmed phase, plus two auditors for the walks. Where each statement of phase 1 comes from can be marked afterwards (version 0.22). A phase is reopened only when a walk shows a real fault in it, and you decide.
  - **After a sprint, "how to try it" is no longer written by the Software Engineer.** You get the walks the orchestrator followed on the product.
- **Version 0.19 closes the gaps that were left in the checks.** What you will notice:
  - **Tests are tested.** The Software Engineer writes `breaks.json` with each sprint, and the orchestrator breaks each rule in a copy and requires its test to fail. The tests run once more for every rule, so a sprint check takes longer; it runs in parts and goes on where it stopped. A build confirmed before this version stands and gains this at its next change.
  - **Every screen is opened at the sizes of your users' devices**, phones included. The spec lists each device with its kind and, when known, its size. A spec that names devices in plain words is still read; where the words do not say what it is, a phone and a computer are used.
  - **Chrome or Chromium is looked for at the start.** Without it you are told at once, and the prototype and the build do not begin.
  - **A crashed guard blocks**, and you can lift it with `unblock atelier`.
  - **A question is not closed without you** unless the Domain Expert agrees.
  - **Your words are copied by code**: `quote` for the notes and the spec, `answer` for your replies.
  - **On a new machine the progress record is compared** with the one last saved on GitHub before anything goes on from it.
  - **A takeover warns first** when it finds keys that can pay or publish within reach.
  - **What the work costs is counted**: `costs` shows the agent runs per phase and which checks found something. No check is skipped because of it.
- **Version 0.18 rebuilds the design system for agents and has code decide what code can decide.** What you will notice:
  - **Phases 2 and 5 run in steps**, six in all. Each is checked by the orchestrator, by the Design QA Analyst and confirmed by the Product Manager, whose reasons you read on the review page.
  - **The Head of Design no longer audits.** The Design QA Analyst audits tasks, wireframes, prototype, build and rollout in its place.
  - **The orchestrator runs the tests at every sprint**, and at the hand-in of the build, and reads each test's result. The build plan says how the test tool reports (`test_report`), and the QA Engineer's tests stand in a `spec-tests` folder, each named with the id it proves.
  - **The build plan describes the interface** (`interface`): where its code is, where the components are built, and how the product is opened. The running check needs Chrome or Chromium on the machine.
  - **A phase with a missing spec id is refused**, unless the gap is listed with its reason. Since the tasks must name every step and exception, a change to a rule now usually runs the tasks phase again.
  - **Work that keeps coming back** is dispatched with more effort after two rounds and a stronger model after three, by the orchestrator's instruction.
  - **A product confirmed before this version** keeps its confirmed phases. The new checks apply from the next phase that runs.
- **Version 0.17 gives the takeover three choices and has the hooks keep them.** What you will notice:
  - `/atelier:takeover` asks you to pick **Custom Instructions** (only when you wrote some), **Full Permissions** or **Restricted Permissions**. "Default Permissions" is gone.
  - Opening accounts or spending money needs your own words naming it, whatever you pick. Git history is never erased in a takeover.
  - While a takeover runs, the hooks refuse what waits for you, and the page **While you were away** lists the data and files git holds no copy of that were changed or deleted.
  - "Data" is defined wherever a takeover speaks of it: what the product stores when people use it, never its source files.
  - A takeover that was running when you updated counts as Restricted Permissions.
- **Version 0.16 frees the workshop from its examples.** What you will notice:
  - **Every phase from 2 to 9 starts with a list** of what your product needs from it (`lists/<phase>.json`), shown first on the review page. Only the files a script reads keep a fixed name; the rest are the names your product's list gives them. A product that was confirmed before this version keeps its confirmations; a phase that runs again writes its list first.
  - **Every report needs the section "What else this product needs"**, and a hand-in or an audit without it is refused.
  - **The build plan names risks** (`risks`, ids `RK-01` onward) for every product built here. Each must be covered by a slice, named in the code and proven by a test. A product recorded by an import names them at its first change to the architecture.
  - **The spec format is 3.** Every rule the system enforces says whether it can refuse an action (`refuses`), which decides whether it needs a message; the word for a rule's kind is free. The spec records the answers to three wider questions (`wider`). A spec in format 1 or 2 is still read, and gets warnings where a newer spec gets errors.
  - **A change is placed by the earliest phase it affects.** `reopen --kind` takes any short label, or none.
  - **A rule kept in a settings or data file counts as built** when the build plan lists that file under `rules_in`.
  - **A folder is read by what the build plan says it is.** Code in a folder called `build` or `dist` is read when the plan names that folder; only a tool's own folder (such as `node_modules`) cannot be a code path.
  - **The look names its own brand facts**, one or more. `logo`, `colours` and `typefaces` remain what the empty template carries.
- **Version 0.13 renames the command `adopt`** to `import`: `/atelier:import` brings in a product that was built without the workshop. The steps are the same. The record of an import is in `workshop/<slug>/import/`. A product brought in with `adopt` (versions 0.9 to 0.12) is not carried over: take it away with the version that made it, then import it again.
- **Version 0.12 renames the plugin** to `atelier`. The name went from `process-factory` to `startup` in version 0.10, and now to `atelier`. The commands are now `/atelier:build`, `/atelier:run`, `/atelier:export`, `/atelier:import` (called `adopt` in version 0.12) and `/atelier:status`. Remove the old plugin and install this one: two plugins with the same hooks would each count your messages. A product that was started under an old name carries on as it is: its `factory/` folder and every file in it keep their names. The settings in the environment are now called `ATELIER_PUSH`, `ATELIER_COMMIT`, `ATELIER_RUN`, `ATELIER_RUN_TIMEOUT`, `ATELIER_PROVE_BUDGET` and `ATELIER_HOME`, and the key that signs your messages moves to `~/.claude/atelier/`: after the update, your next message is signed with a new key, and a confirmation must quote a message written after it.
- **Version 0.11 closes the 21 findings of the audit of version 0.10.** What you will notice:
  - **The tests of every build are run by the orchestrator, in a clean copy.** Before the QA Engineer's pass counts, `prove` installs and tests the product in a folder that holds only what the build plan names. A product with extensions is run several times (whole, core alone, each extension, each edition). This takes as long as the tests take; on a large product it runs in parts and goes on where it stopped.
  - **The build plan names the whole product.** Files at the top of the project that the product needs (`package.json`, a lock file) are listed under `project_files`. They are locked, saved and exported with the build. A product built before this version gets them at its next change, which reopens the architecture.
  - **No secret leaves.** A file that looks like a secret is never saved to git by the workshop, never copied for a trial and never exported, and the build is refused while one lies in the code.
  - **A change follows the spec down to the code.** A change to an entity, an actor, an outcome or a workflow now reruns every phase that holds something depending on it, not only the phases whose files spell the same id. More phases run again after such a change than before.
  - **An edition is yours to agree to.** A new or changed edition is shown to you and recorded with your words (`edition`), then tested (`prove`), at any time, also on a finished product. Until both are done, the status says so and the edition cannot be exported.
  - **Your words are checked, or the record says they were not.** If the hooks do not run in a session, a confirmation is refused instead of being taken on trust. You can switch the check off (`unchecked on`); every confirmation made that way is marked. A long reply can be quoted by its number (`--message`), and a message you want gone from the record is removed with `strike` (earlier saves in the repository's history still hold it).
  - **Quotations in the notes are checked.** A line that starts with `>` in `notes/` must be something you wrote; anything else is written as plain text with its source.
  - **The state file is signed.** A state file changed by anything but the orchestrator closes its solution until you say what to do, and the hooks refuse shell commands that write to the workshop's records. The auditors that only read no longer have a shell: they read a brief the orchestrator writes at every hand-in.
  - **Every extension that keeps data** needs a test that proves the data is still there after the extension was switched off and on again.
  - A local folder used for trying is brought up to date after every sprint, marked as not confirmed yet.
- **From version 0.8 to 0.9** the command `start` became `build`, and the command `learn` is gone: say the same things to `/atelier:build`. What you confirmed stands. A product whose spec has settings gets a settings file named in its build plan at its first change after the update, so that change reopens the architecture. The "Reusable catalog" heading in `profile.md` is no longer used and can be deleted. The orchestrator's command for taking a newer design system version is now `take-version`.

**If a solution is nearly finished, finish it before you update.** An update that adds a stage makes every later stage of a running solution run again, and its code stays locked until the rerun reaches the build.

A running session keeps the version it loaded; the update applies in the next session or after `/reload-plugins`. The orchestrator then brings the workspace up to date the first time it reads it:

- A solution started on an older pipeline gains the new stages. Everything confirmed before a new stage stays confirmed, the new stage runs next, and every later stage runs again with its audits and your confirmation. A stage that was being worked on, in audit or waiting for you goes back to "must run again"; its files stay and are updated, not redone from nothing.
- A solution that already had screens you confirmed gets a design direction derived from those screens, so that what you approved stands wherever the rules allow.
- An older `profile.md` gains the Brand section, and you are asked for your brand facts once.
- A design system kept as one live folder (version 0.2.0) becomes a published version, and each solution designed against it gets its own copy.
- **From version 0.7 to 0.8** nothing that you confirmed is redone. The phases and roles get the titles above; the ids inside the files are the same. A phase that was waiting for your confirmation and has a new auditor (the UX Researcher, at the tasks and at the build) is audited by it first. A build that was under way runs in sprints from where its code stands: each slice is handed in and checked in turn. The prototype's maker is now the UI Designer, and the QA Engineer runs on the stronger model. Saving after every step and the review pages start with the next command; run `review <slug>` to get the pages of phases you already confirmed.
- A solution from version 0.3, whose design direction held the whole design system, keeps its confirmed design direction, tasks and wireframes. The look it already had (tokens, components, logo, colours, typefaces, visual direction) moves into the new visual design system stage, which runs next and starts from that look, so nothing you approved is redone from nothing. The prototype and the stages after it run again. Published versions are split into rules and look in the same way.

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

## What stays with you

- The domain knowledge. The workshop asks; it does not know how the process works for you.
- The brand facts: the name, the tone, and whatever makes the product recognisable.
- The confirmations. One per phase, on its review page.
- The usability test with real users. Phase 6 produces the script and the UX Researcher checks it, but its walk-through does not replace real people. When you confirm phase 6 you are asked whether you ran the test, and the answer is recorded. Results you bring back are read at every later phase.
- Releasing the product and the rollout itself. The workshop leaves the product ready to release and prepares the release checklist, the first limited release, the close watch and the release to everyone. You carry them out, and bring back what they teach through `/atelier:build`.
- What a takeover decided for you. Each phase it confirmed is yours to keep or reopen, in your own words.

## Good to know

- The hooks stop Claude Code's file tools from editing locked or not-yet-open stages, and refuse shell commands that write to the workshop's own records (the state files, the record of your messages, the locks, the proofs). A shell command could still change a file of a phase; the orchestrator notices that through its file digests, names the files, and refuses to go on until you choose: `restore <slug> <stage>` puts them back as you confirmed them, reopening the stage keeps the change.
- You can open Claude Code in the project folder or up to three folders above it. Your messages are counted either way, and the orchestrator's commands find the project from there.
- **In a claude.ai project** (a cloud session on a GitHub repository) each thread works on a machine of its own, which is given back after a while, and usually on a branch of its own. That is what saving after every step to one branch per product is for: a new thread brings that branch in with `sync` and carries on, unconfirmed work included, and a thread that ends mid-phase loses at most the agent run that was under way. If the thread is not allowed to push to the product's branch, the work goes to the thread's own branch and you are told: bring that branch into the product's branch before another thread goes on. The signed record of your messages and its key stay on the machine and are never pushed, so on a new machine the workshop asks for your confirmation again where it was waiting for one. Your message reaches a thread inside an envelope with words of other sessions: only your own part is kept as yours. All of this has been tested with the scripts and with real git repositories, not yet in a live project thread.
- The copies of confirmed phases live in `workshop/<slug>/locks/`. They are not a history: each confirmation replaces the copy of that phase. The history is in git: every step is one commit, named after the solution and what happened, and every confirmation is a commit named after the solution, the phase and who confirmed it. The commits use your own git name. Saving never holds the work back: if the project is not a git repository, or git refuses, or the push fails, the orchestrator says so plainly and carries on, and the next save pushes what was left behind.
- The review pages are made for reading in a browser. Comments you note on a page are kept in that browser until you copy them into the chat; they reach the workshop only when you paste them.
- What you write is kept twice. `workshop/user-words/` holds it word for word, for people to read, and is saved to git. `workshop/.messages.json` holds the last 500 messages, signed, so that confirmations can be checked; `workshop/.gitignore` keeps that file, the counter and the lock out of git. Solutions created before version 0.5 do not have that file: add it, or keep those files out of your commits yourself.
- The key that signs your messages is in `~/.claude/atelier/` (or the folder named in `ATELIER_HOME`). It stops a file written into the project from passing as your message. It does not stop a program that deliberately reads the key from your home folder: the workshop guards against shortcuts, not against an attacker on your machine. On another machine the key differs, so a confirmation there needs a message written there.
- Claude Code can start a turn on its own, for example when a background task ends. The workshop leaves out the ones it can recognize, and never accepts a confirmation in the turn in which the audits passed. This has been tested with the scripts, not yet in a live run.
- If one solution's state file is damaged, that solution is closed and the others carry on. The state from before the last change is kept beside it as `state.json.bak`.
- Several commands can run at the same moment: the orchestrator makes them take turns, so no audit is lost.
- After release, the solution's own settings file (`.env`), its logs and a local database file are outside the build lock, so installing and using the product does not count as a change. Source files stay locked.
- When a confirmed build is reopened, the release you confirmed is kept, and the QA Engineer must prove that data made with it survives the upgrade.
- The orchestrator proves that the words of a confirmation are yours and recent. It cannot judge what they mean. Reading your reply as a yes stays with the Product Manager, and the quoted words stay in the record for anyone to read.
- An audit report is a file. The orchestrator checks its form, its author line and its numbers, but it cannot prove who wrote the file. A Product Manager that rewrote an auditor's report would not be caught by the script.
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
- **What `costs` does not count.** An agent that handed nothing in, a report that had to be written again, and the tokens used.
- **What the design system checks cannot see.** The running product is read in a browser, a terminal or as speech, and nothing else; a browser is opened at the sizes of the devices the spec names, and where a size is not known the usual small and large ones of that kind stand in, so a device nobody named is not looked at. The reading of the source is as good as code can make it: a value assembled while the product runs is caught only by the running check. A handler attached to a parent and not to the control itself is not recognised as that control's handler. Whether a meaning was marked rightly is judged by the Design QA Analyst, not by code.
- **What the orchestrator's test run cannot see.** A test proves an id by its name. It then breaks each rule and requires that test to fail, which finds a test that checks nothing. It shows that the test notices one way of breaking the rule, not every way, and what no change to the code can break safely is judged by the Senior Software Engineer. In an imported product, what was found is proven by the safety net as before.
- The orchestrator tells the Product Manager which effort and model to dispatch with after work came back. It cannot see whether that was done.
- The manifest has no author. Add your name under `author` in `.claude-plugin/plugin.json`, and the owner name in `.claude-plugin/marketplace.json`, before you publish it.
