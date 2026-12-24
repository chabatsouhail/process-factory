---
name: process-spec
description: "The method for turning what a person says about their idea, and the process it serves, into a complete, machine-checkable process spec. It covers the product goal, the eight-part process model (entity, workflow, events, actors, rules, records, outcome, exceptions), how to ask about vague or missing domain knowledge instead of guessing, and the spec.json format with its gap checker. Use it when writing, reviewing or revising a process spec, or when modelling the process behind any software before designing it."
---

# Process spec: from what people say to a model software can be built from

A solution succeeds or fails on two things that no agent can supply: **the product goal** and **the domain knowledge**. Good orchestration and good code built on a guessed process solve the wrong problem. So the spec has one iron rule.

**Never guess domain knowledge and never ignore it.** Every fact in the spec is either stated by the user, or written down as an assumption the user then confirms in their own words, or raised as an open question. Everything the user said is either used in the spec, placed out of scope, or raised as a question. Nothing is invented and nothing is dropped silently.

## What a process is

> A PROCESS is one or more ACTORS executing a WORKFLOW that acts on and uses ENTITY instances, in response to and producing EVENTS, governed by RULES, toward an intended OUTCOME, with possible EXCEPTIONS, while leaving persistent evidence through RECORDS.

Every piece of software serves a process, and the model fits any size of it. In a to-do list the entity is the task, which is open, done or dropped; the actor is the person who keeps the list; the workflow is noting a task, picking the next one and ticking it off; time brings the due date; the outcome is that nothing is forgotten. A company's leave requests fill the same eight parts with more roles, more rules and more evidence. Both are worked out in full beside this page, and they are meant to be read together: [reference/example-todo.json](reference/example-todo.json), one person and one entity, and [reference/example-spec.json](reference/example-spec.json), several roles, approvals and settings. So:

- **Model the process that is there, at its own size.** One actor, one entity and a handful of rules is a complete model when that is the process. Never add a role, an approval, a permission or a report to make it look like a company.
- **A record is whatever must still be there later**, whether an auditor asks for it or the person only wants their note back tomorrow.
- **The actor may be the user themselves**, or anyone who picks up the product. "Where they work" then means where and when they use it: on the sofa, on the train, between two calls.
- Speak of a company, staff, clients or a site only when the user did.

Entities persist through states and have lifecycles. Events happen. Workflows coordinate the actions and decisions that cause or respond to those events and to entity state transitions. Records preserve the evidence.

Think entity first. Find the thing the work is about, follow it through its states, and the rest of the model hangs on it.

| Part | The question it answers | What to capture |
| --- | --- | --- |
| Entity | What is involved? | Things that exist, persist and take part. Attributes, relationships, states, transitions. |
| Workflow | How is the work coordinated? | The repeatable pattern of actions and decisions, step by step. |
| Events | What happens? | What occurs before, during or because of the process, including time passing. |
| Actors | Who makes things happen? | People, systems and scheduled jobs that act and decide. For people: goals, constraints, where and on what device they work. |
| Rules | How is it governed? | Conditions, constraints, permissions, requirements, calculations, decision criteria. |
| Records | What persistent evidence remains? | What must be provable later, and for how long. |
| Outcome | Why does the process exist? | The condition it is meant to produce, and how that is measured. |
| Exceptions | What happens when normality breaks? | What goes wrong, who handles it, and where the entity ends up. |

Above the eight parts sits the **product goal**: the problem being solved, what the product must achieve, and how anyone will know it did. And the transformation: how people manage today, how it will be done with the product, with the right mix of human and system actions, and what is expected to change.

**How people manage today is always asked.** There is always an answer, also when no process was ever written down: a paper list, a spreadsheet, another app, a colleague who remembers, or nothing at all, and things get forgotten. That answer is where the problem shows, what the product is measured against, and where the data the product starts with comes from. Write it in `solution.current_process` in the user's words.

## Working from rambling

The user does not fill in a form. They talk about what they want in whatever order it comes. Your job is to do the structuring.

1. Keep their words. The raw notes are saved verbatim and stay the source for every fact.
2. Sort what they said into the goal and the eight parts. Use their vocabulary for names. Add a glossary entry when a term could be misread.
3. For each entity, draw the lifecycle: the initial state, every state after it, what causes each transition, and where it ends.
4. Walk each workflow step and ask of it: who does it, to what, under which rules, leaving which record, and what can go wrong here.
5. Decide where the product runs from the user research: where each actor is when they use it, on what, under what pressure. Take the stack and hosting from what the user said or from the workshop profile. Leave them open if neither says.
6. Decide whether the product has an interface, and what it is (the next section).
7. Sort each rule by who gets it. **Core**: everyone who gets the product gets it. **Setting** (`config`): everyone gets the same behaviour, with a value that may differ from one to the next. **Extension**: an optional part that some get and others do without. Standardize the invariant, configure the variation. An extension is named after what it does, never after who asked for it, is listed under `extensions`, and everything that belongs to it says so. The core never depends on it. When a core feature must be left out for some, it moves into an extension of its own; `check` lists what in the core would break, and that list goes to the user. A product made for one person has a core and nothing else until the user says otherwise. The format reference has the rules.
8. List what you could not ground.

## Does the product have an interface?

An interface is any point where someone, or something, exchanges with the product. It does not have to be a screen. Phase 1 decides it, in plain words, by asking:

- Does anyone or anything interact with this product?
- Who or what?
- How do they give it something, and how do they get something back?

The answer goes in `technology.interface`, in the user's words where they gave them, and it is grounded like every other fact: stated by the user, or an assumption they confirm. It is not picked from a list of kinds of interface, because any list would leave something out. The three phases that design the interface (Wireframing, Visual Design, UI Design and Prototyping) follow this answer: the Head of Design reads it and decides the form their work takes for this product.

## What to do with a gap

When knowledge is missing, vague or contradictory, do not fill it with what is usual elsewhere, what the law probably says or what similar software does. Choose one of two honest forms.

- **Assumption**: you can state a specific, likely answer. Write it as an assumption linked to the ids it affects, with `confirmed: false`. The user sees it as "I assumed X. Right?".
- **Open question**: you cannot state a likely answer, or the candidates differ in a way that changes the design. Write the question, linked to the ids it affects. Mark it `blocking: false` only when the build would be the same whatever the answer.

Vague wording is a gap too. "Quickly", "usually", "if necessary", "etc." each hide a number, a condition or a list. Ask for it.

Probe where processes usually break, because users describe the normal path and forget the rest:

- What if the person who must act is absent, late or refuses?
- What if the data is wrong and someone notices afterwards? Who may correct it, and what trace remains?
- Can it be cancelled or reversed, until when, and by whom?
- What happens at the limits: zero, maximum, duplicate, partial, overlapping, out of order?
- What does time do: deadlines, reminders, expiry, period closing?
- Who is allowed to see and do what, and who must never?
- What must be kept or provable later, for the person themselves or for anyone else?

And where a person keeps something of their own in the product, with nobody else to turn to:

- What do they find the first time they open it, with nothing in it yet? Do they bring something in from how they managed before?
- What can be undone, and for how long? What happens to what was removed?
- What if the device is lost, broken or replaced?
- Is the same thing used in two places, and what if it was changed in both?
- How do they get what they put in out again, to keep it or to take it elsewhere?

Ask each where it fits the product, and leave it out where it plainly does not. An answer is a rule, an exception or a record like any other.

## What is commonly known about the field

Every product has a field, also a small one: a to-do list has due dates, recurring tasks and priorities, which anyone who has kept one knows. The user may not think to mention them. The Domain Expert brings what is commonly known about the field **as questions, never as facts**: "Lists like this often let a task repeat. Do you want that?" The user's answer is the fact. "No" and "later" are answers too, and they are recorded like any other so the point is not raised again. Nothing that is commonly done enters the spec because it is commonly done.

## Asking well

Questions go to the user through the Product Manager (the lead conversation), never from a sub-agent directly. Write them so they are easy to answer:

- plain words and the user's own terms, no model jargon and no ids
- one point per question, the most consequential first
- offer the likely answer when you have one, so a "yes" is enough
- say in a few words why it matters when that is not obvious
- at most five at a time

The asking never stops at the spec. Any agent at any later stage that meets unclear or missing domain knowledge reports it instead of deciding it, and an answer that changes the domain model reopens the spec.

## Format and tools

The spec is `spec.json` in the solution folder. Read [reference/spec-format.md](reference/spec-format.md) for every field, and the two complete examples: [reference/example-todo.json](reference/example-todo.json) and [reference/example-spec.json](reference/example-spec.json). They are two illustrations of the method, not two kinds of product to choose between. `spec.md` is generated from it for reading and is never edited.

The gap checker is deterministic and decides whether a spec may go to audit:

```
node "${CLAUDE_PLUGIN_ROOT}/scripts/workshop.mjs" check <slug>
```

- `GAP` lines are holes in the model: an entity with no lifecycle, a state nothing leads out of, a rule nothing enforces, an exception with no handling, a workflow nothing starts.
- `ASK USER` lines are points only the user can settle: the unconfirmed goal, unconfirmed assumptions, unanswered blocking questions.
- `WARNING` lines are for judgement: vague wording, a workflow with no exception, an outcome with no measure.

A clean check is necessary and not sufficient. The checker cannot tell whether the model is true to the process as the user knows it. That is what the user's confirmation, the Lead Business Analyst and the Domain Expert are for.
