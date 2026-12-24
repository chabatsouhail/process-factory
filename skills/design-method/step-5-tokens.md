# Step 5: Tokens

Phase 5, visual design system. Built by the Head of Design, on the confirmed foundations. File: `design/visual/system/tokens.json`.

Three tiers. Each tier refers only to the one before it [complete]:

| Tier | Holds | Refers to | Who uses it |
| --- | --- | --- | --- |
| `primitive` | Raw values, named by what they are: `blue.700`, `size.2` | Nothing | Only semantic tokens |
| `semantic` | What a value is for, in this product: `color.action`, `space.inside` | One primitive | Components, and the arranging of a place |
| `component` | A value one component needs that no other has | One semantic | That component |

## How to build it [complete]

1. **Primitives** are the palette: every raw value the foundations call for, once. A group is an object; a value is a string or a number at the end of a path.
2. **Semantic tokens** carry the meaning. Each one has:
   - `value`: `"{primitive.<name>}"`
   - `foundation`: which foundation it belongs to
   - `means`, `use_when`, `never_when`: full sentences an agent can decide by, without seeing the value
   - `goes_with`: the semantic tokens it is used together with. A text colour names the grounds it may stand on. Code computes the contrast of each pair.
   - `for`: the meanings it shows, where it shows one
3. **Component tokens** only where a component needs a value no other thing has: `"component": { "<component>": { "<name>": { "value": "{semantic.<name>}" } } }`.
4. Name by purpose. `color.action` survives a change of blue; `color.blue` does not.
5. Meet each person's numbers: every text colour and ground that go together reach the contrast the people need, and the size of what is hit reaches their target.
6. An existing look with flat tokens is moved by `begin`: its names stay as semantic tokens and its values move to primitives, so the generated names do not change.

## What the orchestrator checks [complete]

- Every reference resolves, and goes one tier down only. Nothing refers to itself.
- Every semantic token names an answered foundation, and says what it means, when to use it and when never.
- Every primitive is used by a semantic token.
- Every meaning has exactly one semantic token that names it under `for`, so that it looks the same wherever it shows.
- Every pair in `goes_with` reaches the contrast the people need. Sizes that are hit reach their target.

## What the Design QA Analyst checks [complete]

- `means`, `use_when` and `never_when` let an agent pick the right token with no picture: for two tokens of the same foundation, the auditor says when it would pick each.
- No two semantic tokens mean the same.

## What the Product Manager decides

Whether the values are the user's brand, and the meanings the product's own.

When done: `step <slug> submit`.
