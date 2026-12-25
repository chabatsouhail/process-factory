---
name: process-spec
description: "The method for turning what a person says about their idea, and the process it serves, into a complete, machine-checkable process spec. It covers the product goal, the eight-part process model (entity, workflow, events, actors, rules, records, outcome, exceptions), how to ask about vague or missing domain knowledge instead of guessing, and the spec.json format with its gap checker. Use it when writing, reviewing or revising a process spec, or when modelling the process behind any software before designing it."
user-invocable: false
---

# Process spec: from what people say to a model software can be built from

A solution succeeds or fails on two things that no agent can supply: **the product goal** and **the domain knowledge**. Good orchestration and good code built on a guessed process solve the wrong problem. So the spec has one iron rule.

**Never guess domain knowledge and never ignore it.** Every statement in the spec says where it comes from: the user's own words, quoted from a note, or the team's proposal with its reason. Nothing the team proposes passes as theirs, and the user answers every proposal, one by one, on the review page. What only the user can know is asked. Everything the user said is either used in the spec, placed out of scope, or raised as a question. Nothing is invented and nothing is dropped silently.

## What a process is

> A PROCESS is one or more ACTORS executing a WORKFLOW that acts on and uses ENTITY instances, in response to and producing EVENTS, governed by RULES, toward an intended OUTCOME, with possible EXCEPTIONS, while leaving persistent evidence through RECORDS.

Every piece of software serves a process, and the model fits any size of it. In a to-do list the entity is the task, which is open, done or dropped; the actor is the person who keeps the list; the workflow is noting a task, picking the next one and ticking it off; time brings the due date; the outcome is that nothing is forgotten. A company's leave requests fill the same eight parts with more roles, more rules and more evidence. Both are worked out in full beside this page, and they are meant to be read together: [reference/example-todo.json](reference/example-todo.json), one person and one entity, and [reference/example-spec.json](reference/example-spec.json), several roles, approvals and settings. So, for every product [complete]:

- **Model the process that is there, at its own size.** One actor, one entity and a handful of rules is a complete model when that is the process. Never add a role, an approval, a permission or a report to make it look like a company.
- **A record is whatever must still be there later**, whether an auditor asks for it or the person only wants their note back tomorrow.
- **The actor may be the user themselves**, or anyone who picks up the product. "Where they work" then means where and when they use it: on the sofa, on the train, between two calls.
- Speak of a company, staff, clients or a site only when the user did.

Entities persist through states and have lifecycles. Events happen. Workflows coordinate the actions and decisions that cause or respond to those events and to entity state transitions. Records preserve the evidence.

Think entity first. Find the thing the work is about, follow it through its states, and the rest of the model hangs on it.

The eight parts [complete]. The parts and their questions are fixed. The last column says what an answer is made of; where it names kinds of thing, they show what belongs there and are not all that can:

| Part | The question it answers | What to capture |
| --- | --- | --- |
| Entity | What is involved? | Things that exist, persist and take part. Attributes, relationships, states, transitions. |
| Workflow | How is the work coordinated? | The repeatable pattern of actions and decisions, step by step. |
| Events | What happens? | What occurs before, during or because of the process, including time passing. |
| Actors | Who makes things happen? | Whoever and whatever acts and decides: people, other systems, jobs that run on time. For people: what they are trying to get done, what limits them, where and with what they use the product. |
| Rules | How is it governed? | Everything that holds the work to something: what must be true, what is refused, who may do what, how a value is worked out, how a decision is made, what must stay true the whole time. |
| Records | What persistent evidence remains? | What must be provable later, and for how long. |
| Outcome | Why does the process exist? | The condition it is meant to produce, and how that is measured. |
| Exceptions | What happens when normality breaks? | What goes wrong, who handles it, and where the entity ends up. |

Above the eight parts sits the **product goal**: the problem being solved, what the product must achieve, and how anyone will know it did. And the transformation: how people manage today, how it will be done with the product, with the right mix of human and system actions, and what is expected to change.

**How people manage today is always asked.** There is always an answer, also when no process was ever written down: a paper list, a spreadsheet, another app, a colleague who remembers, or nothing at all, and things get forgotten. That answer is where the problem shows, what the product is measured against, and where the data the product starts with comes from. Write it in `solution.current_process` in the user's words.

## Working from rambling

The user does not fill in a form. They talk about what they want in whatever order it comes. Your job is to do the structuring, in these steps [complete]:

1. Keep their words. The raw notes are saved verbatim and stay the source for every fact.
2. Sort what they said into the goal and the eight parts. Use their vocabulary for names. Add a glossary entry when a term could be misread.
3. For each entity, draw the lifecycle: the initial state, every state after it, what causes each transition, and where it ends.
4. Walk each workflow step and ask of it: who does it, to what, under which rules, leaving which record, and what can go wrong here.
5. Ask the three questions beyond the steps (the section of that name), and work each answer into the model.
6. Say of every rule the system enforces whether it can refuse an action: is there anything a person or another system can try that this rule stops? That answer is `refuses`, true or false. Call the kind of the rule by the product's own word.
7. Decide where the product runs from the user research: where each actor is when they use it, with what, and what else they are doing. Take the stack and hosting from what the user said or from the workshop profile. Leave them open if neither says.
8. Decide whether the product has an interface, and what it is (the section of that name).
9. Sort each rule by who gets it. **Core**: everyone who gets the product gets it. **Setting** (`config`): everyone gets the same behaviour, with a value that may differ from one to the next. **Extension**: an optional part that some get and others do without. Standardize the invariant, configure the variation. An extension is named after what it does, never after who asked for it, is listed under `extensions`, and everything that belongs to it says so. The core never depends on it. When a core feature must be left out for some, it moves into an extension of its own; `check` lists what in the core would break, and that list goes to the user. A product made for one person has a core and nothing else until the user says otherwise. The format reference has the rules.
10. Mark every statement with where it comes from (the section of that name), and write what you understood, told back in their terms, in `understood`.
11. Write what only the user can settle as questions ("What to do with a gap").

## Does the product have an interface?

An interface is any point where someone, or something, exchanges with the product. It does not have to be a screen. Phase 1 decides it, in plain words, by asking these three things [complete]:

- Does anyone or anything interact with this product?
- Who or what?
- How do they give it something, and how do they get something back?

The answer goes in `technology.interface`, in the user's words where they gave them, and it is marked like every other statement: theirs, or proposed. It is not picked from a list of kinds of interface, because any list would leave something out. The three phases that design the interface (Wireframing, Visual Design, UI Design and Prototyping) follow this answer: the Head of Design reads it and decides the form their work takes for this product.

## Where a statement comes from

Phase 1 fails in one way more than any other: the team writes ten statements from three sentences of the user, and the user confirms a page they cannot check. So every statement is a point of its own, and says one of two things [complete]:

- **The user said it**: `"from": { "note": "notes/<file>", "words": "<their words>" }`. The point then says what the quotation says and nothing more. A number, a limit, a condition or a consequence that the quotation does not hold is not theirs.
- **The team proposes it**: `"from": { "proposed": "<why>" }`. Also what the team adds to something they said: it stands under `adds` on that point.

Write few points. A proposal the product does not need in order to do what the user asked for is left out, not proposed: each one costs the user a reading and an answer. Care any sound build takes (nothing lost when the page is closed, no double entry on a double click) is one short rule each with `"care": true`; the user agrees to those in one go.

The orchestrator works out where each point stands (said, agreed, change asked, proposed) from what the user answered on the review page, and keeps the answer with the fingerprint of the text they answered. Rewording a point opens it again. The format reference has the fields.

## What to do with a gap

When knowledge is missing, vague or contradictory, do not fill it with what is usual elsewhere, what the law probably says or what similar software does. There are three honest forms, and the first is the usual one [complete].

- **A proposed point**: the team can state a specific, sensible answer, and the user can judge it when they read it. Write it into the spec as proposed. This is where nearly every gap goes: the user answers it on the review page with one click.
- **A fact only the user knows** (`open_questions`, `"kind": "fact"`): nobody can propose it, because it is about them: what they use today, on what device, how many, who else. Asked open, with no answer offered.
- **A fork** (`"kind": "fork"`): the product could go two or three ways, the ways differ in what the user will live with, and no reading of their words settles it. Each way is told as a short story with the people of the walks: what they do, what they then see. At most three are open at a time, so keep them for what shapes the product.

Vague wording is a gap too. "Quickly", "usually", "if necessary", "etc." each hide a number, a condition or a list. Propose the number, or ask for it when only they know.

## Three questions beyond the steps

Users describe the normal path and forget the rest. So three questions are asked of every product, after the steps are written. Each is too broad to answer as it stands, so each is asked through its parts. A part is asked of one named thing in the spec (a step, something the product keeps, an actor), and its answer is something a later reader can check: an exception, a rule a tester can write a passing and a failing case for, or a line in an actor's work context that names where the user said it. Nothing is answered from what is usual and passed as the user's: what the notes do not say is proposed, or asked when only the user knows.

The three questions, and the parts of each, are for every product. The lists marked `[starting points]` under them are where answers have often been found; they are not the questions, and going through them does not answer the question.

### 1. What could stop each step from going as described, and what happens then?

Asked of every step of every workflow, one step at a time [complete]:

- Who or what must act for this step to happen? What happens if they do not, or not in time?
- What must be there before the step can be done (something entered earlier, another thing in the product, something outside it)? What happens if it is missing, or turns out to be wrong after the step is done?
- Can the step be done twice, done in part, or done before the step that is written ahead of it? What happens then?
- Once done, can it be taken back? Until when, by whom, and what remains of it?
- Is there a moment after which the step is too late? What happens at that moment?

Each thing found is an exception, with who handles it and where the entity ends up, or a rule. A step where a part finds nothing needs no line. Has every part been asked of every step? Where answers have often been found `[starting points]`:

- The person who must act is absent, late or refuses.
- A value at its limit: none, the most allowed, the same one twice, only part of it, two that overlap, out of order.
- Wrong data that someone notices afterwards.
- A deadline, a reminder, an expiry, the closing of a period.
- The first time, with nothing in the product yet.
- The same thing changed in two places.

### 2. What must stay true the whole time?

Some things are not a step: they hold across all of them. Each is found from a named thing in the spec and written as a rule that names what it applies to, with a value a test can hold it to [complete]:

- For each entity and record: who may see it, and who must never? What must still be there later, for how long, and for whom?
- For each thing a person puts into the product: how do they get it out again, to keep it or to take it elsewhere? What happens to it when the device, the account or the person is gone?
- For the most frequent task of each actor: how long may it take before the person gives up or the work suffers? Take the number from their words, or ask for it.
- How much will there be at once: how many of each entity, how many people at the same moment? Take the numbers from the notes, or ask.
- Which of the people who use it cannot use it the way most do, and what must it do for them?
- Is the product held to something from outside it (a law, a contract, a standard of its field)? Only the user says so: ask, never assume.

Does each answer name the item of the spec it was found from, and a value? "Fast" and "secure" are not answers: "the list opens in under two seconds with 500 tasks in it" is. Where answers have often been found `[starting points]`:

- How fast, and with how much in it.
- Who may see what.
- Working without a connection.
- Nothing lost when something fails halfway.
- Usable without sight, without a pointer, in another language.
- A trace of who changed what.

### 3. What in the situation of the people who use it limits how they can use it?

Asked of every human actor, and written into that actor's work context and constraints, each line from the user's words [complete]:

- Where are they when they use it, and what else are they doing at that moment?
- What do they have in their hands to use it with, and what does that lack (a keyboard, a connection, a free hand, a quiet room)?
- How long do they have each time, how often do they come to it, and can they be interrupted halfway?
- What were they using before, and what will they expect to work the same way?
- Who else is affected by what they do in it, or uses the same thing?

Would a designer who reads only this actor's work context know what the product must not ask of that person? Where answers have often been found `[starting points]`:

- A phone in one hand, on the move.
- A shared device, or several devices of one person.
- A few seconds between two other things.
- Gloves, noise, bright light, no network.
- Someone who uses it once a year and has forgotten how.

### Where the answers are recorded

`wider` in the spec says, for each of the three questions, which items hold its answer: the exceptions for the first, the rules for the second, the actors and rules for the third. Or `nothing`, with what was asked and why nothing was found. The gap checker refuses a spec that answers none of the three, and the user sees the three answers on the review page. The format reference has the fields.

## What is commonly known about the field

Every product has a field, also a small one: a to-do list has due dates, recurring tasks and priorities, which anyone who has kept one knows. The user may not think to mention them. The Domain Expert brings what is commonly known about the field **as questions, never as facts**: "Lists like this often let a task repeat. Do you want that?" The user's answer is the fact. "No" and "later" are answers too, and they are recorded like any other so the point is not raised again. Nothing that is commonly done enters the spec because it is commonly done.

## Asking well

The user is asked **once**, in one message that the orchestrator composes from the spec (`ask <slug>`), and sent by the Product Manager (the lead conversation), never by a sub-agent. It holds, in this order [complete]: what the team understood, told back in a few sentences (`understood`); the facts only they know; the forks, each with its stories; the open questions of the Domain Expert; and how many proposals wait for them on the review page. Before it is composed the first time, the Domain Expert reads the draft and adds what the field knows and the draft does not ask.

Write a question so it is easy to answer [complete]:

- plain words and the user's own terms, no model jargon and no ids
- one point per question, ending with a question mark
- a fact is asked open; a fork tells each way as a story and offers no opinion
- nothing the user could answer by reading the page: that is a proposal, not a question

The orchestrator records each answer from the reply the user writes after the message (`answer`), in their words. Nobody writes an answer into the spec by hand.

The asking never stops at the spec. Any agent at any later stage that meets unclear or missing domain knowledge reports it instead of deciding it, and an answer that changes the domain model reopens the spec.

## Format and tools

The spec is `spec.json` in the solution folder. Read [reference/spec-format.md](reference/spec-format.md) for every field, and the two complete examples: [reference/example-todo.json](reference/example-todo.json) and [reference/example-spec.json](reference/example-spec.json). They are two illustrations of the method, not two kinds of product to choose between. `spec.md` is generated from it for reading and is never edited.

The gap checker is deterministic and decides whether a spec may go to audit. Its lines are of three kinds:

```
node "${CLAUDE_PLUGIN_ROOT}/scripts/workshop.mjs" check <slug>
```

What each kind of line means [complete]:

- `GAP` lines are holes in the model: an entity with no lifecycle, a state nothing leads out of, a rule nothing enforces, an exception with no handling, a workflow nothing starts.
- `ASK USER` lines are points only the user can settle: the questions not yet answered.
- `WARNING` lines are for judgement: vague wording, a workflow with no exception, an outcome with no measure.

A clean check is necessary and not sufficient. The checker cannot tell whether the model is true to the process as the user knows it. That is what the user's confirmation, the Lead Business Analyst and the Domain Expert are for.
