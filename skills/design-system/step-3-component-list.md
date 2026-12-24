# Step 3: Component list

Phase 5, visual design system. Built by the Head of Design, from the confirmed wireframes. File: `design/visual/system/components.json` (the list only: id, purpose, what it serves).

The UX Designer marked every thing a person meets with what it means (`design/wireframes/marks.json`). This step lists the components that will show those meanings. Nothing is styled yet.

## How to build it [complete]

1. Read the marks: every meaning that is marked, in which places and states.
2. For each marked meaning, name the component that will show it. One component can serve several meanings (a button serves every kind of action). Reuse a component the published design system already holds before adding one.
3. Each component has a short id, its purpose in one sentence, the meanings it serves (`serves`), and `"acts": true` if a person can act on it.
4. A component that only arranges others (a heading, a group, a page frame) serves no meaning. It says what it arranges instead: `"arranges": "<what it arranges>"`.
5. List nothing that no mark needs and that arranges nothing. What the published system holds from earlier products stays.

## What the orchestrator checks [complete]

- Every meaning the wireframes mark is served by a component.
- Every component serves a marked meaning, or says what it arranges, or was already in the published system.
- Ids are short names and none is listed twice.

## What the Design QA Analyst checks [complete]

- One component per kind of thing: no two components that a person could not tell apart by purpose.
- A component that could be stated without this product's subject is not named after it.

## What the Product Manager decides

Whether this is the smallest set that shows everything the wireframes mark.

When done: `step <slug> submit`.
