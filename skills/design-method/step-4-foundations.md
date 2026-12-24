# Step 4: Foundations

Phase 5, visual design system. Built by the Head of Design. File: `design/visual/system/foundations.json`.

Ten questions, each answered for this product in plain words, before any value is set [complete]:

| Foundation | Question |
| --- | --- |
| `colour` | Which colours does the product use, and what is each one for? |
| `typography` | Which typefaces, sizes and weights carry the text, and what is each for? |
| `spacing` | Which distances separate things, and what does each distance say about how they belong together? |
| `sizing` | How large are the things a person reads, hits or scans? |
| `layout` | How is a place arranged, at each width or length it can have? |
| `shape` | Which outlines and corners do things have? |
| `elevation` | What lies above what, and how does a person see it? |
| `icons` | Which signs stand beside or in place of words, and from which one set? |
| `motion` | What moves, and what does each movement tell the person? |
| `timing` | How long does each kind of wait, movement and message last? |

## How to build it [complete]

1. Answer each question for this product, from the brand facts the user gave, the principles, and what each person needs to read and to hit (`design/direction/meanings.json`).
2. A foundation with no object in this product is not answered. It reads `{ "applies": false, "why": "<the reason>" }`. A terminal program has no elevation; a voice has no colour.
3. A question this product raises that the ten do not ask goes under `own`, with its id, the question and the answer. A voice product asks about pace and pauses.
4. Write decisions, not values. "Blue for what a person can do, red for what cannot be taken back" is a foundation. `#1d4ed8` is a token, and comes in step 5.

## What the orchestrator checks [complete]

- Each of the ten has an answer a reader can act on, or the reason it does not apply.
- Each own question is written as a question and answered.

## What the Design QA Analyst checks [complete]

- Each answer follows from a brand fact, a principle or a person's need, and says which.
- No answer contradicts another, and none was left out that this product has an object for.

## What the Product Manager decides

Whether the product would be recognised as the user's, and read and operated by the people it is for.

When done: `step <slug> submit`.
