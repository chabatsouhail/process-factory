# Step 1: Principles

Phase 2, design direction. Built by the Head of Design. File: `design/direction/system/principles.md`.

A principle settles a conflict. It says which of two good things wins when they pull apart in this product, so that every later step decides the same way without asking.

## How to build it [complete]

1. Read the goal of the spec, the work context of each human actor, and what the user said in `notes/` and `workshop/words/`.
2. Find the conflicts this product really has. Where can two things the user wants not both be had: speed and safety, brevity and completeness, one person's ease and another's control? A conflict nobody in the spec could meet is not one of this product's.
3. Write one `## ` section per principle. The heading names it in a few words. The text says which side wins, when, and what that costs the other side. It names the conflict in the words "when ... and ... pull apart" or the like, so that a reader can tell it settles something.
4. Keep what the published design system already holds and still serves. Add beside it. Change or remove only what is wrong for every product of the workspace.

## What the orchestrator checks [complete]

- The file has one section or more.
- Each section says enough to act on, and names what it decides between.

## What the Design QA Analyst checks [complete]

- Each principle follows from the goal or from an actor's work context, and says from which.
- Each one would change a decision: for each, the auditor names a choice in this product that it settles.
- No two principles contradict each other, and none restates a rule of the spec.

## What the Product Manager decides

Whether these are the conflicts this product has, and whether each is settled the way the user would settle it. The reason is written down with the confirmation and shown to the user when they confirm the phase.

When done: `step <slug> submit`.
