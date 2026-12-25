# spec.json format

One JSON object. Ids are stable handles used by every later stage for traceability, so never renumber an id once the spec has been confirmed. Retire an id by removing it and never reuse its number.

The sections and their id prefixes [complete]. They are fixed, because scripts read them. The names of the fields below are fixed for the same reason; what you write in them is the product's own. Where a field takes one of a few fixed words, the words are given and marked.

| Section | Id prefix | Example |
| --- | --- | --- |
| outcomes | O | O-01 |
| actors | A | A-01 |
| entities | E | E-01 |
| transitions (inside an entity) | T | T-01 |
| events | EV | EV-01 |
| workflows | W | W-01 |
| steps (inside a workflow) | S | S-01 |
| rules | R | R-01 |
| records | RC | RC-01 |
| exceptions | EX | EX-01 |
| config | C | C-01 |
| assumptions | AS | AS-01 |
| open_questions | Q | Q-01 |

Step and transition ids are unique across the whole spec, not per workflow or entity.

## Top level

```json
{
  "workshop_spec": 5,
  "version": 1,
  "understood": "",
  "solution": {},
  "goal": {},
  "technology": {},
  "outcomes": [], "actors": [], "entities": [], "events": [], "workflows": [],
  "rules": [], "records": [], "exceptions": [],
  "wider": {},
  "config": [], "assumptions": [], "open_questions": [], "glossary": []
}
```

`version` is raised by the orchestrator when a confirmed spec is reopened. Do not change it by hand. `workshop_spec` is the number of this format, 5, and no other is read. `understood` is what the team understood of what the user wants, told back to them in their own terms in a few sentences (at least 80 characters): it opens the one message that asks them (`ask`).

Every statement below is a **point** and says where it comes from: see "Where a statement comes from" at the end, which applies to every section.

## solution [complete]

| Field | Meaning |
| --- | --- |
| name, slug | Display name and folder name |
| summary | One or two sentences on what the solution is for |
| current_process | How people manage today, as the user described it. Always asked: "in my head" and "nothing, it gets forgotten" are answers. |
| target_process | How it will be done with the product: which actions stay human, which the system takes over |
| out_of_scope | What the user mentioned or might expect and this solution does not do, one point each: `{ "id": "OUT-01", "statement", "from" }` |

## goal [complete]

| Field | Meaning |
| --- | --- |
| problem | The problem as it is today |
| statement | What the product must achieve |
| success_measures | How anyone will know it is achieved, one point each: `{ "id": "M-01", "statement", "from" }` |
| from | Where the goal comes from. A phase 1 is confirmed only with a goal the user said, or one they agreed to on the review page. |
| takeover | Only when the Product Manager chose the goal for the user during a takeover (see "Decided in a takeover" below). |

## technology [complete]

| Field | Meaning |
| --- | --- |
| platform | Where the product runs, in plain words. Required. Follows from where and on what each actor uses it. Not picked from a list. |
| platform_reason | Why, in terms of the actors' work context |
| interface | Required. In plain words: does anyone or anything interact with the product, who or what, and how do they give it something and get something back. An interface is any point where someone, or something, exchanges with the product; it does not have to be a screen. The design phases follow this answer. |
| devices | What the actors really have to use it with, one entry per device: `{ "name": "<whose, and what it is>", "kind": "phone", "size": "390x844" }`. `kind` is `phone`, `tablet`, `computer`, `other`, or `none` for a thing no page is shown on. `size` (width x height, as a page sees it) is given when it is known, and always for `other`; without it the usual small and large sizes of that kind stand in. Every screen is opened and checked at these sizes. |
| stack | What it is built with, when the user or the profile fixed it, or "open" for the Solution Architect to propose |
| hosting | Where it runs, when fixed, or "open" |
| ui_language | Language or languages of the interface |
| constraints | Anything fixed up front, in the user's words |
| from | Where each of these comes from, by field: `{ "platform": { "note", "words" }, "devices": { "proposed": "<why>" }, ... }`. Every field that is set is marked: platform, interface, devices, hosting, stack, ui_language, constraints. A field left "open" is not a statement and needs no mark. |

A device is always written as an object, never as a word alone.

## outcomes

`{ "id", "statement", "measures": [] }`. The condition the process exists to produce.

## actors

`{ "id", "name", "kind", "goals": [], "constraints": [], "work_context" }`

`kind` is one of four fixed words [complete]: `human`, `system`, `scheduled` (a job that runs on time) or `external` (another organization or system). For humans, `goals`, `constraints` and `work_context` are the user research: what they are trying to get done, what limits them, where and with what they use the product. The third wider question is answered here.

## entities

```json
{
  "id": "E-01", "name": "", "kind": "lifecycle", "description": "",
  "attributes": [{ "name": "", "type": "", "required": true, "notes": "" }],
  "relationships": [{ "to": "E-02", "kind": "belongs to", "notes": "" }],
  "states": [{ "name": "", "initial": true, "final": false, "meaning": "" }],
  "transitions": [{ "id": "T-01", "from": "", "to": "", "by": "S-03", "rules": ["R-03"] }]
}
```

`kind` is `lifecycle` (default) or `reference` for master data that does not move through states. A lifecycle entity has at least two states, exactly one initial state, and every non-final state has a way out. `by` names the step or event that causes the transition.

## events

`{ "id", "name", "kind", "description" }`. `kind` says in a word what brings the event about. Most are `user`, `time`, `external` or `state-change`; write the product's own word when none of them says it. An event matters when it starts a workflow, causes a transition, or is emitted by a step.

## workflows

```json
{
  "id": "W-01", "name": "", "outcome": "O-01", "trigger": "EV-01",
  "steps": [{
    "id": "S-01", "name": "", "actor": "A-01", "action": "",
    "entity": "E-01", "transition": "T-01",
    "rules": ["R-01"], "records": ["RC-01"], "emits": ["EV-02"],
    "decision": "", "next": ["S-02"]
  }]
}
```

The first step in the list is the entry step. `next` lists the steps that can follow, and an empty list ends the workflow. A step with several next steps states its `decision`. `transition` is one transition id, or a list when the step causes one of several.

## rules

`{ "id", "statement", "kind", "refuses", "care", "applies_to": [], "enforced_by", "variability", "from" }`

The fields [complete]:

- `kind`: the product's own word for what sort of rule this is. Nothing in the workshop depends on the word.
- `enforced_by`: one of three fixed words, `system`, `human` or `both`. A rule the system enforces is enforced in the product at a place no path goes around, and gets a test.
- `refuses`: `true` or `false`, required for a rule the system enforces. Can this rule refuse an action: is there anything a person, or another system, can try that this rule stops? A rule that can refuse gets a message the person reads when it does, and a test in both directions. A rule that only works something out, or only records, cannot.
- `variability`: `core`, `config` or `extension`. A config rule has a config item carrying its setting. An extension rule names the extension it belongs to: `"extension": "X-01"`.
- `applies_to`: the steps, transitions or entities it governs. A rule attached to nothing is a gap.
- `care`: `true` for care any sound build takes without being told: nothing is lost when the page is closed, a double click does not do the thing twice, nobody reads what is not theirs. Such a rule is always the team's proposal (`from.proposed`). The user sees these folded together on the review page and agrees to them in one go, and no walk has to show them. A rule about how the user's own work goes is never care.

## wider

The answers to the three questions beyond the steps (the `process-spec` skill has their parts). The three keys are fixed:

```json
"wider": {
  "stops":     { "found": ["EX-01", "EX-02"] },
  "always":    { "found": ["R-04"] },
  "situation": { "found": ["A-01", "R-05"] }
}
```

What each key holds [complete]:

- `stops`: what could stop each step from going as described, and what happens then. `found` names the exceptions that answer it.
- `always`: what must stay true the whole time. `found` names the rules that answer it.
- `situation`: what in the situation of the people who use it limits how they can use it. `found` names the actors whose work context holds the answer, and any rule that follows from it.

In place of `found`, a question that was asked and found nothing says so: `{ "nothing": "<what was asked, of what, and why nothing was found>" }`. A question with neither is a gap.

## records

`{ "id", "name", "evidence_of", "created_at_step", "entity", "fields": [], "retention" }`

## exceptions

`{ "id", "name", "condition", "arises_at": [], "handled_by", "handling", "result" }`

`arises_at` lists steps or workflows. `handled_by` is an actor. `handling` says what is done, and `result` says where the entity ends up.

## config

`{ "id", "name", "description", "default", "used_by": [] }`. The configurable variation: everyone who gets the product gets the same behaviour, with a value that may differ from one to the next. `default` is the standard value; an edition's own value is kept in that edition's record, not here. A setting that only an extension uses names it (`"extension": "X-01"`).

## extensions

`{ "id": "X-01", "name", "description", "requires": [], "excludes": [] }`. An extension is an optional part of the product: some of those who get the product get it, and the others do without. Name it after what it does, never after who asked for it: one may use it, several, or nobody yet. `description` says in plain words what it adds. `requires` lists the extensions this one needs in order to work (it is then never used without them, and it may build on them); `excludes` lists the ones it cannot be used together with. Leave both out when there is nothing to say. `requires` may not go in a circle, and an extension may not exclude one it needs.

Everything that belongs to an extension says so with `"extension": "X-01"`: an actor, an entity, an event, a workflow, a rule, a record, an exception, a setting, and also a single step of a core workflow or a single transition of a core entity. The steps of an extension's workflow and the transitions of an extension's entity belong to it without saying so.

Two rules, which the gap checker enforces [complete]:

- **The core never depends on an extension.** No core item may name an extension's item. The extension attaches itself to the core: its rule names the core step in `applies_to`, its step names the core entity. A core step cannot list an extension's step in `next`: give the extension a workflow of its own, started by an event the core step emits.
- **An extension depends on another only when it says so** (`requires`). Without that, a product can have one without the other.

The checker also takes the extensions out and checks what is left: the spec must be whole with no extension, and with each extension alone.

**Moving a core feature out**, because someone who gets the product must not have it: add the extension, mark the feature's items with it, and run `check`. Every core item that still depends on it is listed. That list is what would break: it goes to the user before anything else changes.

## assumptions

`{ "id", "statement", "about": [], "from": { "proposed": "<why the team takes this to be so>" } }`

A fact the team takes to be so without the user having said it. It is a point like any other: the user agrees to it or asks for a change on the review page. If they correct it, change the model to what they said and remove the assumption. Never write as an assumption what is a choice between ways the product could go: that is a fork (below) or a proposed point.

## Decided in a takeover

While the user is away and has asked the Product Manager to stand in for them, the Product Manager may settle a proposed point or an open question for them. It never writes words the user did not write. It adds a mark instead, on the point or the question:

`"takeover": { "n": 1, "kind": "choice", "why": "", "touches": ["money"] }`

`n` is the number of the takeover. `kind` is `choice` (a preference the user never stated) or `assumption` (a fact they never stated, taken with the most cautious answer, and built as a setting wherever it can be). `why` says why the user would agree, from their goal and their own words. `touches` names what it bears on, when it bears on any of these four [complete]: `money`, `law`, `safety` or `personal-data`. The orchestrator accepts a mark only while that takeover runs or for the takeover that made it, and shows every one to the user first when they are back. Only the Product Manager writes it; no agent does.

## open_questions

What is asked of the user in the chat, and nothing else is [complete]:

- A **fact** only they know, asked open, with no answer offered: `{ "id": "Q-01", "kind": "fact", "question": "On what will you use it?", "about": ["A-01"] }`
- A **fork**: a real choice between two or three ways the product could go, each told as a short story with the people of the walks: `{ "id": "Q-02", "kind": "fork", "question": "<the situation>?", "about": [], "options": [{ "label": "<a few words>", "story": "<what then happens, at least 40 characters>" }] }`. At most three forks are open at a time. What else the team would decide is written into the spec as proposed, and the user answers it on the review page.
- For a product that is being imported, behaviour that may be a mistake: `"kind": "intended-or-bug"` with `"evidence": [{ "file", "line" }]`.

The spec is handed in only with every question answered. The questions reach the user in one message that the orchestrator composes (`ask <slug>`), and each answer is recorded by the orchestrator from the reply the user wrote after it (`answer <slug> Q-01 --by <name> --message <n>`): it copies their words into `notes/answers.md` and writes `"answer": { "note": "notes/answers.md", "words": "<their words>" }` into the question, with `"passed": true` when they left the choice to the team. An answer nobody recorded that way is refused at the hand-in. A question reworded after it was put is a new question. Once answered, work the answer into the model: the points that follow from it are marked with that note and those words.

## glossary

`{ "term", "definition", "from" }`. The user's vocabulary, so every later agent names things the way the user does.

## Where a statement comes from

Every point says whether the user said it or the team proposes it [complete]:

- `"from": { "note": "notes/<file>", "words": "<their own words, as a quotation in that note has them>" }`: the user said it. At least three of their words, found in a quotation of that note.
- `"from": { "proposed": "<why the team proposes it, at least 20 characters>" }`: they did not say it.

The points [complete]: the goal; each measure of success; each thing left out; each set field of `technology` (marked together under `technology.from`); each numbered item (outcome, actor, entity, event, rule, record, exception, setting, assumption, extension); each step of a workflow; each transition of an entity; each attribute of an entity; each term of the glossary. A transition already uses `from` for the state it leaves, so it carries its mark under `"origin": { "note", "words" }` or `"origin": { "proposed" }`.

**A point marked as theirs says what the quotation says and nothing more.** A number, a limit, a condition or a consequence the quotation does not hold is the team's: it stands under `adds` on the same point, and counts as proposed on its own:

`"adds": [{ "says": "<what the team adds>", "why": "<why>" }]`

The auditors are given every quotation beside the statement written from it, the widest gap first, and every number a statement holds that its quotation does not.

Where a point stands is worked out by the orchestrator and never written in the spec [complete]: **said** (their words), **agreed** (proposed, and they agreed to exactly this text on the review page), **change asked** (they asked for a change to exactly this text), **proposed** (not answered as it reads now), **decided in a takeover**, **read from the code** (imports). A point reworded after the user answered it is open again.

**Answering a failed audit.** A hand-in that answers a failed audit may add only points the user said, or points that name the finding they answer: `"answers": "<auditor> F-<n>"`, a finding of a report that failed the round before. Anything else new waits for the user.

The walks that are written with the spec (`walks.json`) are in the workshop rules: `skills/workshop-rules/reference/guidebook.md`. The two examples here carry everything above: `example-spec.json` with `example-walks.json` and `example-tasks.json`, `example-todo.json` with `example-todo-walks.json`.

## Imported products

When a product that already exists is recorded as found, an item read from its code says so: `"origin": "code"` with `"evidence": [{ "file": "<a file of the product>", "line": 41 }]`, a real file and line. What the user stated instead is marked with `from` like any point. An item read from the code stands without the user's word until a change touches it. Then it is a statement about what the product will do: mark it with `from` (their words, or proposed), and it is answered like any other point.
