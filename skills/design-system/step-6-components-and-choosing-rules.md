# Step 6: Components and choosing rules

Phase 5, visual design system. Built by the Head of Design, on the confirmed component list and tokens. Files [complete]:

- `design/visual/system/components.json`: each component in full
- `design/visual/system/choosing.json`: the questions that turn a mark into one component and one variant

After this step nobody chooses a component. The UX Designer's marks and these rules give the answer, and the orchestrator computes it into `design/visual/choices.json`.

## How to build it [complete]

1. **Complete each component** of the list:
   - `element`: what it is built from, where the product is read in a browser (`button`, `p`, `h1`)
   - `variants`: each with an id and what it means. `"one_per_place": true` where a place may hold only one (a primary action).
   - `states`: `default` first, then each state the wireframes show it in (`hover`, `focus`, `disabled`, ...)
   - `parts`: `root` first, then each part that takes values of its own
   - `values`: one entry per property a part takes: `{ "property": "background-color", "token": "{semantic.color.action}", "variant": "primary", "state": "hover", "part": "root" }`. `variant`, `state` and `part` are left out where the value holds for all. Every value is a token, never a raw value.
   - `target`: for a component a person acts on, the token that sets the smallest size of what is hit
2. **Properties.** In a browser they are CSS properties. In a terminal: `fg`, `bg`, `bold`, `dim`, `italic`, `underline`, `inverse`. In speech: `voice`, `rate`, `pitch`, `volume`, `emphasis`, `pause`.
3. **Choosing rules.** One family per kind of meaning (`action`, `state`, `feedback`). Each family is a list of questions, asked in order; the first that holds decides, and the last has no `if`. A question tests what code knows about a mark: its `meaning`, its `weight` (`main`, `support`, `quiet`), whether it can be undone (`undo`, read from the spec), the `pattern` of its place. The answer is `{ "component": "<id>", "variant": "<id>" }`.
4. Every marked meaning must come out as a component that serves it. Two marks that mean the same and weigh the same come out the same, everywhere.

## What the orchestrator checks [complete]

- Every value is a token that resolves; every variant, state and part that is named exists.
- Each component a person acts on reaches the target the people need.
- Every family ends with a question that always holds, and answers with a component and variant that exist.
- Every mark of the wireframes resolves to exactly one component and variant, that component serves the mark's meaning, and no place gets two of a variant that allows one.
- It then writes `design/visual/choices.json` and, for a product read in a browser, the preview page with every component in every variant and state. Nobody edits either.

## What the Design QA Analyst checks [complete]

- Each variant is told apart by more than colour alone where a person needs it.
- The choosing questions are in the right order: for each, a mark that reaches it and should.
- The preview shows what the foundations say.

## What the Product Manager decides

Whether what each mark turns into is what the user would expect to meet there. Read `design/visual/choices.json` and the preview.

When done: `step <slug> submit`.
