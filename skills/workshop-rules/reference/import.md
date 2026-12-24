# Importing an existing product

A product that was built without the workshop is brought in by recording it **as found**: what it does today, written down with the same care as a product designed here, plus a set of tests that hold today's behaviour. Nothing of the product is changed. After the last step the product stands exactly like one the workshop built: nine confirmed phases, each marked "recorded as found", and every later change goes through `/atelier:build`.

## What holds in every step [complete]

- **No file of the product changes.** When the import starts, the orchestrator lists every file of the product with its fingerprint and the commit it stands on (`import/baseline.json`). It compares the product against that list when a step is started, handed in, audited and confirmed, and refuses the step when anything differs. The edit guard refuses edits to the product from the first minute. The one place that is added to is the safety net, in step 4.
- **You record, you do not improve.** What looks wrong, odd or unfinished is written down as it is. Behaviour that may be a mistake goes to the user as a question of the kind `intended-or-bug`, with the file and line where it was seen. It is listed, never fixed here. Fixing it is a change, after the import, if the user wants it.
- **Every fact says where it comes from.** A fact read from the code carries `"origin": "code"` and `"evidence": [{ "file": "src/orders.js", "line": 41 }]`: a real file of the product and a real line. A fact the user stated carries `"origin": "user"` and the note that holds their words (`"source": "notes/01-....md"`) or their `confirmed_words`. The orchestrator checks every file and line. The review pages show the two kinds apart, as "from the code" and "from your words".
- **A secret is named, never copied.** Keys, passwords and tokens are listed by name and place. No file of the import may hold their value: the orchestrator compares what you wrote against the values in the product's local settings files.
- **One product per import.** A repository that holds several products is imported one product at a time.
- **A product that cannot be started can only be read.** Without tests that run there is no safety net, so the survey ends in the verdict `blocked`, with the reason, and nothing goes on.

## Step 1. Survey (`survey`)

Maker: the Solution Architect. Checked by the orchestrator itself, which runs the product's own commands. No auditor.

`import/survey.json`: the names of the keys are fixed, because the orchestrator reads them. Every value shown is a placeholder: write what this product is.

```json
{
  "product": "<its name>",
  "summary": "<what the product does, in two or three plain sentences>",
  "stack": "<what it is built with, as found>",
  "data": "<where its data lives, and whether people work with it today>",
  "code_paths": ["<a folder of its code>"],
  "test_paths": ["<a folder of its tests>"],
  "net_path": "<a folder of its tests>/spec-tests",
  "can_start": true,
  "can_run_tests": true,
  "cannot_reason": "",
  "setup_command": "<how a clean copy is set up>",
  "start_command": "<how it is started>",
  "start_check": "",
  "tests_pass": true,
  "test_command": "<how its tests are run>",
  "ignore_paths": ["<a folder a run leaves behind>"],
  "processes": ["<a process it carries out, in the user's words>"],
  "screens": ["<a place a person meets in it: a screen, a command, whatever its interface has>"],
  "secrets": [{ "name": "<the name of a secret it needs>", "where": "<the file it is read from>", "used_for": "<what it is for>" }],
  "verdict": "import",
  "blockers": [],
  "estimate": { "agent_runs": 17, "note": "<what drives the cost for this product>" }
}
```

What the keys mean [complete]:

- `net_path` is one new folder, named `spec-tests`, inside the product's tests: the only place the import adds to. It must not exist yet.
- `tests_pass` is `true`, `false`, or `null` when the product has no tests of its own. Say what is true: the orchestrator runs `setup_command` and `test_command` and refuses a survey whose claim differs from what it saw. Tests that fail today are listed for the user, not fixed.
- `start_check` is optional: one command that starts the product, checks that it answers, and stops it again. When given, the orchestrator runs it and it must succeed.
- `ignore_paths` lists what a run leaves behind (coverage, caches). A folder that held files before the import can never be listed.
- `verdict` is `import` or `blocked`. `blocked` needs `blockers` in plain words.
- `estimate.agent_runs`: about 17 for a clean run of the remaining steps, 20 to 25 with rework; more for a large product. Say what drives it.

`import/survey.md`: the same for the user to read, in plain words: what the product is, what it is made of, the processes and screens found, whether it starts and its tests pass, what is missing against the workshop's standards at first sight, and the cost of going on. **The user can stop after this step**: the survey is theirs to keep.

## Step 2. Process as found (`process-found`)

Maker: the Business Analyst. Auditors: the Lead Business Analyst, the Domain Expert, the Senior Software Engineer.

`spec.json`, in the normal format (the `process-spec` skill), describing what the product does today, with `origin` and `evidence` or `source` on every numbered item, steps and transitions included.

How it is recorded [complete]:

- Read the code for what it enforces: the states and how they change, what it refuses, who may do what, what is stored, what is sent, and whatever else it holds people or data to. Read the user's notes for why, for who does what, and for what happens outside the software.
- The goal, the actors' work context and the outcomes are domain facts: they come from the user, never from the code. Ask.
- What the code does and nobody can explain is still recorded, `origin: code`, and put to the user as an open question of kind `intended-or-bug` with its evidence: `{ "id": "Q-03", "kind": "intended-or-bug", "question": "...", "evidence": [{ "file": "...", "line": 12 }], "blocking": false, "answer": "" }`.
- No extensions: the product is recorded as one standard product. An extension is carved out later, by a change.
- An item may stay "from the code" without the user's confirmation. It is put to the user the first time a change touches it.
- `technology.interface` says what the product's interface is today: who or what exchanges with it, and how they give it something and get something back, read from the code and confirmed by the user.
- The Domain Expert also brings what is commonly known about the product's field as a few ranked questions for the user, never as facts, as in phase 1. Here they ask whether something the product does not do today is wanted. They change nothing in the record of what was found, and they never fail the step by themselves; a "yes" becomes a change after the import.

The Senior Software Engineer audits one thing above all: that every item marked "from the code" says what the code at that file and line really does, and that nothing the code enforces is missing from the spec.

## Step 3. Design as found (`design-found`)

Makers: the Head of Design, then the UX Designer. Auditors: the Design QA Analyst, the UX Researcher, the Domain Expert.

Nothing is redrawn. The files describe the interface that exists, whatever its form. The file names are fixed [complete], because the orchestrator asks for them. What each holds is written here for screens, the form most imported products have; for another form, describe that form the same way:

| File | By | Holds |
| --- | --- | --- |
| `design/direction/as-found.md` | Head of Design | How the product speaks and behaves today: its interaction habits, its wording, its messages, where it is inconsistent. |
| `design/visual/as-found.md` | Head of Design | Its look today: colours, type, spacing and components as they are, where they are defined in the code (file and line), and what a design system would have to settle. |
| `design/tasks.md`, `design/information-architecture.md` | UX Designer | The tasks each actor does today (`TK-` ids, tied to the steps of the spec) and where each lives in the product. Written by hand here: an imported product has no guidebook until the first change to its spec. |
| `design/wireframes/as-found.md` | UX Designer | Every screen: what is on it, what can be done, which states and messages it shows, with the file that renders it. |
| `design/prototype/as-found.md` | UX Designer | How to start the product and walk each task through the real screens: the running product is the prototype. |

Old screens keep their wording and their colours until a change touches them. The product gets a design direction and a look of its own the first time a change touches a screen.

The UX Researcher walks the tasks in the running product where it can be started, and lists where an operator would stall. Those are findings for the user to read, not faults of this step: this step fails only when the record does not match the product.

## Step 4. Architecture as found and safety net (`architecture-found`)

Makers: the Solution Architect, then the QA Engineer. Auditors: the Principal Architect, the Senior Software Engineer, the Domain Expert.

The Solution Architect writes [complete]:

- `architecture/architecture.md` and `architecture/data-model.md`: the product as it is built, naming the spec ids, with file and line for what was read.
- `architecture/build-plan.json`: the product's real `code_paths`, `test_paths` (which hold `net_path`), `project_files` (every single file outside those folders that installing, testing or starting the product needs), `test_command`, `setup_command`, `run_command`, and slices that cover every id, **each marked `"as_found": true`**. Existing code counts as finished: nothing is built. `deploy_guide`, `tokens_path` and `messages_path` are named only if the product already has them.
- `architecture/standards.md`: where the product stands against what the workshop asks of a product built here (design tokens from one file, messages from one file by id, a release guide, every rule enforced at a place no path goes around, records that cannot be altered, a test per rule, its own risks named and prevented), each as "has it", "partly" or "lacks it", with where. Old code is brought to these standards only where a change touches it.

The QA Engineer writes the **safety net**: tests in `net_path`, and nowhere else, that hold what the product does today. One test for every rule the system enforces, every transition and every exception of the spec as found, with the id in the test's title, written against the product's real interfaces. A test describes what the product does, also where that looks wrong: such a test carries a comment that points to the `intended-or-bug` question. The orchestrator runs the product's test command with the safety net on the untouched product and refuses the step unless everything passes. It then runs the same tests once more in a clean copy that holds only what the build plan names (the code folders, the test folders and `project_files`), because every later run, trial copy and export is made of exactly that: a product that needs a file the plan does not name is found here, and the Solution Architect adds the file to `project_files`. A file among the code that looks like a secret stops the step too: the Solution Architect lists it under `not_secrets` with the reason if it holds none, or under `ignore_paths` if it does, with the gap named in `architecture/standards.md`. From then on the same tests must pass after every change.

## Step 5. Rollout as found (`rollout-found`)

Maker: the Launch Manager. Auditor: the Release Manager.

`rollout/as-found.md`: how the product is run today. Where it is hosted and how a release gets there, who uses it and how they were trained, who supports it and how problems are reported, what is backed up, and what is missing for the next change to go live safely. From the user's words and from what the repository shows (deployment scripts, CI files), each fact with its origin.

## After the last step

The user's confirmation of step 5 completes the import. The orchestrator seals the nine phases as confirmed, "recorded as found", and the product counts as one finished release. From here [complete]:

- A change starts with `/atelier:build`, reopens the earliest phase it affects, and reruns only what it touches. A phase that runs again writes its list first, like any phase, and the first change to the architecture names the product's risks.
- What a change touches leaves the "as found" slice and gets a slice of its own: it is designed, built, checked and held to the workshop's standards like new work. What it does not touch stays as found.
- An item still "from the code" that a change touches is put to the user first, and their words are recorded.
- The orchestrator runs the tests itself, the safety net among them, in a clean copy, before the QA Engineer's pass is recorded (`prove <slug>`).
- `import <slug> undo --by --words` takes the import away again, with everything it added, as long as no change has been made since. Only the Product Manager runs it, with the user's words.
