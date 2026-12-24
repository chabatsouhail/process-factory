# spec.json format

One JSON object. Ids are stable handles used by every later stage for traceability, so never renumber an id once the spec has been confirmed. Retire an id by removing it and never reuse its number.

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
  "factory_spec": 1,
  "version": 1,
  "solution": {},
  "goal": {},
  "technology": {},
  "outcomes": [], "actors": [], "entities": [], "events": [], "workflows": [],
  "rules": [], "records": [], "exceptions": [],
  "config": [], "assumptions": [], "open_questions": [], "glossary": []
}
```

`version` is raised by the orchestrator when a confirmed spec is reopened. Do not change it by hand.

## solution

| Field | Meaning |
| --- | --- |
| name, slug | Display name and folder name |
| summary | One or two sentences on what the solution is for |
| current_process | The as-is process, as the user described it |
| target_process | The to-be process: which actions stay human, which the system takes over |
| out_of_scope | List of things the user mentioned or might expect that this solution does not do |

## goal

| Field | Meaning |
| --- | --- |
| problem | The problem in the business today |
| statement | What the product must achieve |
| success_measures | List: how anyone will know it is achieved |
| confirmed_words | The user's own words confirming the goal. Empty until they confirm. Only the Project Manager (the lead conversation) fills it. |

## technology

| Field | Meaning |
| --- | --- |
| platform | web, desktop, mobile or a stated mix. Required. Follows from where and on what device actors work. |
| platform_reason | Why, in terms of the actors' work context |
| devices | The devices the actors really have |
| stack | Language, framework, database, or "open" for the Solution Architect to propose |
| hosting | Where it runs, or "open" |
| ui_language | Language or languages of the interface |
| constraints | Anything fixed up front: a client's hosting, offline use, an existing system to integrate |
| source | Where these decisions came from: the user, the factory profile, or a recommendation from the research |

A platform or stack the user named is a constraint. A recommended one is an assumption until the user confirms it, so add a matching assumption.

## outcomes

`{ "id", "statement", "measures": [] }`. The condition the process exists to produce.

## actors

`{ "id", "name", "kind", "goals": [], "constraints": [], "work_context" }`

`kind` is `human`, `system`, `scheduled` (a job that runs on time) or `external` (another organization or system). For humans, `goals`, `constraints` and `work_context` are the user research: what they are trying to get done, what limits them, where and on what device they work.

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

`{ "id", "name", "kind", "description" }`. `kind` is `user`, `time`, `external` or `state-change`. An event matters when it starts a workflow, causes a transition, or is emitted by a step.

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

`{ "id", "statement", "kind", "applies_to": [], "enforced_by", "variability", "source" }`

- `kind`: validation, permission, constraint, calculation, decision, policy
- `enforced_by`: `system`, `human` or `both`. A system rule becomes server-side validation and gets a test.
- `variability`: `core`, `config` or `extension`. A config rule has a config item carrying its setting. An extension rule names the extension it belongs to: `"extension": "X-01"`.
- `applies_to`: the steps, transitions or entities it governs. A rule attached to nothing is a gap.
- `source`: who stated it

## records

`{ "id", "name", "evidence_of", "created_at_step", "entity", "fields": [], "retention" }`

## exceptions

`{ "id", "name", "condition", "arises_at": [], "handled_by", "handling", "result" }`

`arises_at` lists steps or workflows. `handled_by` is an actor. `handling` says what is done, and `result` says where the entity ends up.

## config

`{ "id", "name", "description", "default", "used_by": [] }`. The configurable variation: settings that differ between companies without changing the core. `default` is the standard value; an edition's own value is kept in that edition's record, not here. A setting that only an extension uses names it (`"extension": "X-01"`).

## extensions

`{ "id": "X-01", "name", "description", "requires": [], "excludes": [] }`. An extension is an optional part of the product that some clients use and others do without. Name it after what it does ("Carrier labels"), never after a client: one client may use it, several, or none yet. `description` says in plain words what it adds. `requires` lists the extensions this one needs in order to work (it is then never used without them, and it may build on them); `excludes` lists the ones it cannot be used together with. Leave both out when there is nothing to say. `requires` may not go in a circle, and an extension may not exclude one it needs.

Everything that belongs to an extension says so with `"extension": "X-01"`: an actor, an entity, an event, a workflow, a rule, a record, an exception, a setting, and also a single step of a core workflow or a single transition of a core entity. The steps of an extension's workflow and the transitions of an extension's entity belong to it without saying so.

Two rules, which the gap checker enforces:

- **The core never depends on an extension.** No core item may name an extension's item. The extension attaches itself to the core: its rule names the core step in `applies_to`, its step names the core entity. A core step cannot list an extension's step in `next`: give the extension a workflow of its own, started by an event the core step emits.
- **No extension depends on another.** A product can have one without the other.

The checker also takes the extensions out and checks what is left: the spec must be whole with no extension, and with each extension alone.

**Moving a core feature out**, because some client must not have it: add the extension, mark the feature's items with it, and run `check`. Every core item that still depends on it is listed. That list is what would break: it goes to the user before anything else changes.

## assumptions

`{ "id", "statement", "about": [], "confirmed": false, "confirmed_words": "" }`

Only the Project Manager (the lead conversation) sets `confirmed` to true, and only after the user answered, with their answer in `confirmed_words`. If the user corrects an assumption, change the model to what they said and remove the assumption.

## open_questions

`{ "id", "question", "about": [], "blocking": true, "answer": "" }`. For a product that is being imported, behaviour that may be a mistake is asked as `"kind": "intended-or-bug"` with `"evidence": [{ "file", "line" }]`.

When answered, put the user's answer in `answer` and work it into the model.

## glossary

`{ "term", "definition" }`. The user's vocabulary, so every later agent names things the way the business does.

## Where an item comes from (imported products only)

When a product that already exists is recorded as found, every numbered item, steps and transitions included, says where it comes from:

- `"origin": "code"` with `"evidence": [{ "file": "src/orders.js", "line": 41 }]`: read from the product's code, at a real file and line.
- `"origin": "user"` with `"source": "notes/02-2026-03-04-answers.md"` or `confirmed_words`: stated by the user.

An item read from the code stands without the user's confirmation until a change touches it. Then the orchestrator asks for their words: record them in `confirmed_words`, or change the item to `"origin": "user"` with its source.
