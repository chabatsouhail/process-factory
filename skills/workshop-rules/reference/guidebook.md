# The guidebook

The user confirms every phase. To confirm, they have to know what to check. The guidebook tells them: it is every workflow of the product as **walks** they can follow, and it grows with the phases. It is the first tab of every review page, and a page of its own that `/atelier:guidebook` writes at any time.

A **walk** is one concrete example of a workflow from its first step to its end, told with people who have names and with real sample values. There is a walk for the plain case of every workflow, for every branch, for every rule that can refuse, and for every exception. The walks are written once, in phase 1. Each later phase adds one layer to the same walks, in a file of its own, and never rewrites an earlier layer.

The layers [complete]:

| Phase | Who writes it | File | What it adds to each walk |
| --- | --- | --- | --- |
| 1 Discovery and Requirements | Business Analyst | `walks.json` | The story: what happens at each step, with whom and with which values |
| 2 UX and Content Guidelines | nobody: the orchestrator reads the message catalog | | Under each refusal and exception, what the product must tell the person |
| 3 Task Analysis | UX Designer | `design/tasks.json` | The steps of the person's task at each step of the story, and how the tasks rank |
| 4 Wireframing | UX Designer | `design/wireframes/guide.json` | Where each task step happens, what the person acts on there, and what shows afterwards |
| 6 UI Design and Prototyping | UI Designer | `design/prototype/guide.json` | The route through the prototype: what to click and type |
| 8 Development and Testing | QA Engineer | `<first test path>/spec-tests/guidebook.json` | The same route through the product |

Phases 5, 7 and 9 add no layer. Their review page still opens with the guidebook, and says what is being decided there.

Three rules hold for every layer [complete]:

1. **What must happen is always older than the work being checked.** What must show after a step comes from the wireframes the user confirmed, and the route of phase 6 and of phase 8 is held to it. Whoever makes a phase writes how a step is done there, never what must come of it.
2. **Nobody writes an instruction.** The orchestrator follows every route itself, in a browser or a shell. It writes "Click **Send request**" from the name the thing really carries on the page, and takes a picture of each action with the thing outlined. A route it cannot follow is refused at the hand-in.
3. **A layer never changes the layer before it.** If a walk is wrong, the phase that wrote that part of it is reopened. A route is never bent to get past a step.

## Phase 1: where each statement comes from

From format 4 of the spec, every numbered item (outcome, actor, entity, event, rule, record, exception, setting, and every step of a workflow) says whether the user said it or the team proposes it. The user sees the two kinds apart in the guidebook, so that a phase 1 that was partly a brainstorm reads as one.

```json
{ "id": "R-02", "statement": "A request must start at least the configured number of days after today.", "from": { "note": "notes/01-intake.md", "words": "they have to ask at least three days ahead" } }
{ "id": "S-07", "name": "Remind supervisor", "from": { "proposed": "One reminder before HR is alerted spares the HR officer. The team proposes it." } }
```

What holds for `from` [complete]:

- `note` and `words`: the item is the user's. `words` are their own words, at least three, exactly as a quotation in that note has them (a line that starts with `>`). The orchestrator looks them up there, and it checks every quotation in the notes against what the user really wrote.
- `proposed`: the item is the team's. The text says why it is proposed, in a sentence the user can agree or disagree with.
- An item read from the code of an imported product keeps `"origin": "code"` and needs no `from`.
- Nothing is marked as the user's because it is likely, usual or what they probably meant. When in doubt it is proposed.

## Phase 1: the walks, `walks.json`

```json
{
  "cast": [
    { "id": "P-01", "actor": "A-01", "name": "Amina" }
  ],
  "walks": [
    {
      "id": "WK-03", "workflow": "W-01",
      "name": "Amina asks for more days than she has left",
      "goal": "Take two full weeks off.",
      "steps": [
        { "step": "S-01", "who": "P-01", "tells": "Amina has 9 days left and asks for 10 working days. The request is not sent.", "refused_by": "R-01" }
      ]
    }
  ]
}
```

What the orchestrator holds the walks to [complete]:

- The cast gives each human actor at least one person with a name. A step a person does names who (`who`). A step the product or the clock does names nobody.
- A walk starts at the first step of its workflow, and its steps follow each other as `next` in the spec allows. It ends where the workflow ends, or at the step where a rule refuses (`refused_by`) or an exception arises (`exception`), unless the story goes on from there.
- `tells` is one or two plain sentences with the sample values of this walk: the dates, the amounts, the names. `goal` is what the person sets out to do, in words they would use. `name` says what happens in this example.
- Every workflow has a walk in which nothing goes wrong. Every step is in a walk. Every branch (`next` with more than one step) has a walk each way. Every rule that can refuse is shown refusing in a walk, and every exception arising at a step where the spec says it can.
- An earlier walk is not rewritten when a later phase finds it hard to follow. A change to a walk is a change to phase 1.

Sample values are of the kind the notes speak of, and they stay the same through the walk and through every later layer: the prototype and the product are tried with these values.

The complete walks of the two worked examples are beside the spec format: `skills/process-spec/reference/example-walks.json` and `example-todo-walks.json`.

## Phase 3: the tasks, `design/tasks.json`

The tasks are data, and `design/tasks.md` is written from them by the orchestrator at every hand-in. Nobody edits `tasks.md`.

```json
{
  "tasks": [
    {
      "id": "TK-01", "name": "Ask for leave", "actor": "A-01",
      "goal": "Know quickly whether the leave is granted.",
      "starts": "She wants days off.",
      "done": "The request is sent, and she sees that it waits for her supervisor.",
      "often": "A few times a year for each employee; several a day across the plant.",
      "costs": "A request that never arrives means a leave taken without approval.",
      "priority": 1,
      "steps": [
        { "id": "TK-01.1", "does": "Opens the request form and reads the days she has left.", "covers": ["S-01"], "needs": "The days left, and how many working days the chosen dates count." },
        { "id": "TK-01.2", "does": "Chooses the first and the last day and sends the request.", "covers": ["S-01"] }
      ],
      "paths": [
        { "when": "R-01", "at": "TK-01.2", "steps": [{ "id": "TK-01.A1", "does": "Reads that the dates ask for more days than she has left, and shortens the period." }] }
      ]
    }
  ]
}
```

What the orchestrator holds the tasks to [complete]:

- Every step of the spec that a person does is covered by a task step of that person's own task (`covers`).
- `priority` ranks the tasks of one actor, 1 first, and no two tasks of an actor share a rank. `often` and `costs` say why: how often the task is done and what it costs when it goes wrong, as the notes have it. The guidebook shows the most important walks first, and a ten-minute route through the first task of each person.
- A `path` says what the person meets and does when a rule refuses (`when` is the rule) or an exception arises (`when` is the exception), from the task step where it reaches them (`at`).
- Every walk can be laid over the tasks: where a walk has a refusal or an exception at a step, a task that covers that step has a path for it; and where someone else deals with an exception (`handled_by`), a task of theirs has a path for it too.
- `needs` names what the person must have in front of them to decide, at a step where they decide.

The complete tasks of the leave example: `skills/process-spec/reference/example-tasks.json`.

## Phase 4: where each step happens, `design/wireframes/guide.json`

```json
{
  "steps": [
    { "task_step": "TK-01.2", "at": { "place": "PL-01", "state": "default" }, "uses": ["MK-03", "MK-01"], "then": { "place": "PL-02", "state": "default" } },
    { "task_step": "TK-01.A1", "at": { "place": "PL-01", "state": "refused" }, "only_reads": "The message that says why the request was not sent.", "then": { "place": "PL-01", "state": "refused", "message": "MSG-01" } }
  ]
}
```

What the orchestrator holds it to [complete]:

- Every step of every task has an entry, the steps of its paths included.
- `at` and `then` name a place and one of its states from `marks.json`. `uses` names the marks the person acts on there, in order, and each shows in that place in that state. A step in which the person only reads says what they read (`only_reads`) instead.
- `then` is what shows once the step is done. When the product tells the person something, `then.message` names the message, and a mark of that place shows it in that state. On the path of a refusal or an exception, a step shows the message the catalog holds for it.
- For a product drawn as pages: every place named has a page (`data-place` on its main element), and for every walk a link leads from the page of each step to the page of the next, so that the user can click the walk through.

This file is what phases 6 and 8 are held to. It is written with the care of a promise.

## Phases 6 and 8: the route

`design/prototype/guide.json` for the prototype, written by the UI Designer. `<first test path>/spec-tests/guidebook.json` for the product, written by the QA Engineer, never by the Software Engineer (the build plan may name another file under `"guidebook"`).

```json
{
  "start": "design/prototype/index.html",
  "prepare": "node tests/spec-tests/sample-data.js",
  "walks": [
    {
      "walk": "WK-03",
      "open": [{ "click": "[data-mark='MK-09']" }],
      "steps": [
        { "task_step": "TK-01.1", "do": [{ "click": "[data-mark='MK-02']" }] },
        { "task_step": "TK-01.2", "do": [{ "fill": "#first-day", "value": "2027-03-01" }, { "fill": "#last-day", "value": "2027-03-12" }, { "click": "[data-mark='MK-01']" }], "on": { "phone": [{ "click": "#menu" }, { "click": "[data-mark='MK-01']" }] } },
        { "task_step": "TK-01.A1", "only_reads": "The message that says why the request was not sent." }
      ]
    }
  ]
}
```

What holds for a route [complete]:

- `start` is the page every walk opens first: a file for the prototype, a path under the address the product answers at for the product (the build plan's `interface.open` says how it is started). A walk that opens another page first names it (`"start"` on the walk). `open` holds what is done before the first step, such as signing in as the person of the walk.
- `prepare`, for the product only, is one command that puts the sample data of the walks in place. It is run once, in a clean copy of the product, before the walks are followed in the order of the file. A walk leaves the data fit for the walks after it.
- The steps of a walk are its task steps, in the order the walks and the tasks give them: no more, no fewer.
- An action is one of: `click` a thing, `fill` a field with a `value`, `choose` an option of a list by its `value`, wait `for` a thing to show, or `wait` some milliseconds. Each names the thing by a selector. `on` gives the actions for a kind of device where it is reached another way, as openers do.
- The values typed are the sample values of the walk.
- Everything acted on has a name a person can be told: its text, its label or its `aria-label`. The orchestrator refuses a thing with none, because the guide could not say what to click.
- A route says nothing about what must show. After each step the orchestrator looks for the place, the state and the message `design/wireframes/guide.json` names, with the message worded as `messages.json` has it, at every window size of the spec.

For a product used by typing commands, or by voice, an action reads `{ "run": "<the command>", "stdin": "<what is typed into it>", "expect": "<words it must print>" }`. What comes out says which place it is, as the openers of such a product already require, and the guidebook shows the user the command and what it printed.

After each sprint the orchestrator follows every walk the QA Engineer has written a route for so far, in the same clean copy it runs the tests in. Before the whole build goes to its auditors, every walk has its route and is followed.

## The user's marks

On the guidebook the user marks each walk **Works** or **Something's wrong**, with a comment and, if they like, the step. The marks stay in their browser until they press "Copy my results" and paste what it copies into the chat. That message is theirs, and `guidebook <slug> record` reads the marks out of it. Nobody else writes a mark, in a takeover either.

What follows from a mark [complete]:

- A mark is kept with a fingerprint of everything the walk rested on when it was made. When any layer of the walk changes afterwards, the guidebook says "changed since you checked" and the mark no longer counts as checked.
- A walk marked as wrong blocks every confirmation until the user marks it as working again, or takes the mark back in their own words (`guidebook <slug> withdraw <walk> --by <name> --words "..."`).
- The user may confirm a phase without following every walk. The confirmation then records how many they had checked, and the Product Manager says so in one line.

## A product begun before the guidebook

It has no walks and is asked for none, until it is caught up. Catching up opens no phase again: each confirmed phase gains its layer, one at a time, and stays confirmed.

The order [complete]:

1. `guidebook <slug> open spec`: the Business Analyst writes `walks.json` from the confirmed spec and the notes, changing nothing else. A fresh Lead Business Analyst and a fresh Domain Expert each read the walks and write `reports/guidebook/<agent>.md` with one line `Verdict: pass` or `Verdict: fail`. Then `guidebook <slug> add spec`. The user reads the walks.
2. `guidebook <slug> open tasks`, then `add tasks`: the UX Designer writes `design/tasks.json` for the tasks that `design/tasks.md` already holds, with the same ids.
3. The same for `wireframes`, `prototype` and `build`, each by the role that writes that layer. The orchestrator checks each layer as it would at a hand-in, and follows the routes itself.

4. `guidebook <slug> open origins`, then `add origins`: the Business Analyst adds to each numbered item of the confirmed `spec.json` where it comes from (`"from"`), and sets `"workshop_spec": 4`. No statement, id or other word changes: the orchestrator compares the spec with the confirmed one, with the marks taken away, and refuses any other difference. Every quotation must stand in the notes as the user's own words. A fresh Domain Expert reads whether each quotation says what its statement says, and writes `reports/guidebook/origins-domain-guardian.md` with one line `Verdict: pass` or `Verdict: fail`.

A walk that cannot be followed through what was confirmed is a real fault of that phase. It is told to the user, and the phase is reopened only then. What the user said and is in no note cannot be marked as theirs: it shows as proposed, and they can say that it is theirs.

An imported product has no walks until the first change to its spec, which adds them.
