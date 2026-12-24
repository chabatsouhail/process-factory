# Step 2: Interaction and content

Phase 2, design direction. Built by the Head of Design, on the confirmed principles. Files [complete]:

- `design/direction/system/patterns.json`: the interaction patterns, and the questions that pick one
- `design/direction/system/content-guide.md`: how the product writes
- `design/direction/meanings.json`: what a thing a person meets can mean in this product, and what each person needs to read and to hit
- `design/direction/messages.json`: the message catalog

## How to build it [complete]

1. **Patterns.** A pattern is the one answer to a situation a person meets more than once. For each, say when it applies and answer five questions: what starts it, what the person sees at once, what happens if it takes long, what happens if it fails, how the person goes back. A pattern sets no colour, size or spacing.
2. **Which pattern a situation takes.** Under `choose`, write questions code can answer, in order. The first that holds decides. A question tests facts code reads from the spec: `"if": { "undo": false }` holds for a step that cannot be taken back. The last question has no `if`, so every situation gets a pattern.
3. **Meanings.** Go through the spec and list what a thing on a screen, in a terminal or in speech can mean in this product: each kind of action a person takes, each kind of state they are shown, each kind of feedback they get. Each meaning has a short id, a kind (`action`, `state` or `feedback`), what it means in the words of the spec, and the spec ids it comes from. A meaning names no component and no colour. Every rule that can refuse an action, every exception and every step that cannot be undone is named in the `from` of a meaning. Whether an action can be undone is read from the spec by code; do not state it.
4. **People.** For each human actor, the lowest contrast they can read and the smallest size they must hit, as numbers, from their work context. Where one has no object for a person, say why under `why_not`. Code holds the look to these numbers in step 5 and step 6.
5. **Content guide and catalog**, as before: voice, one word per thing of the spec, the message formula, then one catalog entry for every refusing rule and every exception.

The formats are in [reference/formats.md](reference/formats.md).

## What the orchestrator checks [complete]

- Every pattern answers all five questions. The `choose` questions end with one that always holds, and each names a pattern that exists.
- Every meaning has a kind, a sentence and a source that the spec holds. No refusing rule, exception or final step is left without a meaning.
- Every human actor has both numbers, or the reason one has no object.
- Every refusing rule and exception has its catalog entry.

## What the Design QA Analyst checks [complete]

- Each pattern follows the principles: for each, which principle decided it.
- The meanings are the product's own, taken from the spec, and no two mean the same thing.
- The numbers for each person follow from their work context.
- What each catalog entry says is true to the rule or exception it covers.

## What the Product Manager decides

Whether the product would behave, in each repeated situation, the way the user wants. The reason is written down.

When done: `step <slug> submit`.
