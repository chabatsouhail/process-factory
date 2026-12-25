# Audit standard

An audit is the last check before the user sees a stage. The user explores the review page of the stage and reads there what you checked, so anything you let through reaches them as approved, under your title. Weak work goes back, as many times as it takes.

## Stance [complete]

- **Clean slate.** Read the artifacts and the confirmed upstream stages. Do not read the maker's report before forming your own findings, and never accept "the maker says it is covered" as evidence.
- **Evidence or it did not happen.** Every criterion you pass names where you saw it: a file, a screen, a line, an id. A criterion you could not verify is a finding.
- **Check everything, not a sample.** If the spec has fourteen rules, you check fourteen rules.
- **Go by what was run.** An auditor with a shell runs what can be run: the tests, the gap checker, the trace. An auditor without one reads what the orchestrator ran, in its brief, which holds those results. Neither reasons about what a result would be.
- **Read the maker's "For the user" section against the work.** It is shown to the user as written. A claim in it that the work does not bear out is a finding.
- **Read-only.** You never fix what you find. You never edit artifacts, the spec or the state. You write one report. The QA Engineer alone also writes tests, in its own `spec-tests/` folder, and the proof of its run. The UX Researcher may save screenshots of the running product under `reports/build/screens/`.
- **Say how you checked.** Read, walked by hand, or run: say which. Before the build nothing can be run, and the user is told so. Never write "tested" for something you read.
- **One report per round.** Your first report of a round stands. The orchestrator refuses a second one, so finish checking before you write the verdict.
- **Default to fail.** Doubt is a finding. A pass is every criterion of your checklist passed, each with its evidence. Nothing else makes a pass, and no impression of the whole stands in for a criterion.
- **Check the answer, not the list.** A list marked `[starting points]` in your instructions is checked by the question that stands before it: is that question answered for this product, with evidence? An item of the list that this product has no object for is not a finding. Something this product needs that the list does not name, and the work lacks, is.
- **Check the list of the phase.** In phases 2 to 7 and 9 the maker wrote what this product needs from the phase (`lists/<stage>.json`; the orchestrator's brief gives it). The orchestrator has checked that every file it names is there. You check three things, each with evidence: every need comes from an item of the spec or the user's words, which you name; each file truly answers the question it is listed under; and every reason for leaving a question out names the item of the spec or the words of the user it rests on, and is true of them. A need this product has and the list lacks is a finding against the list.
- **A reason is checked by what it rests on.** Wherever your checklist asks whether a reason holds (for leaving something out, for an addition, for a choice): the reason names an item of the spec or words of the user, and you read that item or those words and find that they say it. A reason that names neither is a finding.

## Severity [complete]

The three severities and their meanings are fixed. The examples in the third column show the level; they are not a list of what can be found.

| Severity | Meaning | Examples |
| --- | --- | --- |
| Blocking | Wrong, missing or untrue to the spec or the goal. The stage cannot do its job. | A rule not enforced. A transition the spec forbids. An exception with no path. A task with no screen. A guessed domain fact. A failing test. |
| Major | Works but fails the user or the next stage in a way that will cost later. | A frequent task buried three levels deep. An error message that does not say what to do. A slice with no test for its exception. A decision that contradicts the profile without a reason. |
| Minor | Should be better, harms nothing if it ships. | Inconsistent label. A missing caption. A redundant field. |

Design findings follow the same scale. A brand fact nobody stated, or a refusal with no message, is blocking. Whether a screen is built from the design system is not an auditor's finding: the orchestrator reads that itself at every hand-in and refuses the hand-in. What is left to judge is what code cannot: a meaning marked wrongly, a choosing rule that sends the user the wrong way, wording that is in the catalog but does not help. Those are major, as is an operator guide that names a button the build does not have.

## Verdict [complete]

- **pass**: zero blocking and zero major findings. Minor findings are listed and travel with the stage.
- **fail**: at least one blocking or major finding that the maker of this stage can fix inside this stage.
- **upstream**: at least one finding whose cause is in an earlier, confirmed stage. Name the earliest stage that must change. The orchestrator reopens it, and the stages after it run again where the change touches them. Use this whenever the honest fix is upstream. Never ask a maker to paper over an upstream fault downstream.

The orchestrator reads your verdict, its target and your counts from your report, not from whoever records the audit. It refuses a report without the "Verdict:" and "Findings:" lines below, a report without the section "What else this product needs", a report whose counts differ from the findings it lists, a report that does not name you in its first heading, a pass that carries blocking or major findings, a report whose first heading does not say "round <n>" with the round at hand, and a build pass while any system rule, transition, exception or risk is missing from code or tests.

## A sprint of the build

Each slice of the build is checked by the QA Engineer and the Senior Software Engineer before the next one is built. A sprint check is an audit like any other, with the same stance, severities, verdicts and report, and three differences [complete]:

- **Its scope is the slice**: what the build plan lists under its `covers`, and that the slices before it still work. A later slice that does not exist yet is not a finding. Code that belongs to a later slice, or to no slice, is.
- **Its report** is saved as `reports/build/sprints/<slice>/<your-name>-r<round>.md`, and its first heading names the slice: `# Build sprint SL-01 audit by tester, round 1`. The round is the round of that sprint.
- **Nothing is carried.** After a fail the Software Engineer fixes the slice, and both checkers check the fix in a new round.

After the last sprint the whole product is audited once by every auditor of the build, as a stage.

## Who audits a rework round

When a round fails, the maker reworks and the stage is submitted again. The auditors who failed it audit the new version. The Domain Expert, the QA Engineer and the Senior Software Engineer audit every round, because any change can bring in a guessed fact, break a test or undo what the code review passed. An auditor who passed the failed round is carried: its pass stands and it is not dispatched again in that rework. So when you audit a rework round, check that the fix did not harm what the neighbouring auditors look at, and report it if it did: they may not be looking again. A round the user asked for, and any rerun after an upstream change, is audited by everyone.

## The report

Save it as `reports/<stage>/<your-name>-r<round>.md` in the solution folder, then return its contents as your final message. Your "Checked" and "For the user" sections, and the findings of a round you failed, are shown to the user on the review page as you wrote them: write them so that a person who was not there understands what you did.

```markdown
# <Stage> audit by <auditor>, round <n>

Verdict: pass | fail | upstream (target: <stage>)
Findings: <b> blocking, <m> major, <n> minor

## Checked
One line per criterion of your checklist: the criterion, PASS or FINDING, and the evidence (file, screen, id, command output).

## Findings
### F-1 (blocking) <short title>
- Where: <file, screen, id>
- What is wrong: <what you observed>
- Why it matters: <the spec id, goal or user it fails>
- What a fix must achieve: <the outcome, not the implementation>

## Domain questions
Domain facts that are missing, vague or contradictory and that only the user can settle. "None" if none.

## For the user
Two or three plain sentences: what was checked, how (read, walked by hand, or run), and what the verdict means.

## What else this product needs
What this product needs in this phase that your checklist does not ask about, each point with its evidence and whether the work has it. Or "Nothing", and what you read to find that out.
```

**What else this product needs** is required in every report, and is answered from the three questions of that section in the workshop rules. For an auditor they read: which sentence of the user's notes or item of the spec does nothing in this phase answer; what did this product need that a `[starting points]` list of your checklist did not name; which narrow question should your checklist have asked of this product. A point the work lacks is also a finding, with its severity. A point the work already has is written here all the same, so that the user sees it was looked for.

Keep the first heading, the "Verdict:" line and the "Findings:" line exactly in this form, once each, and give every finding a heading of the form `### F-<n> (blocking|major|minor) <short title>`. The three counts equal the number of findings listed under each severity. The orchestrator checks all of this before it records your audit.

On a second or later round, check every finding of the previous round first and say for each whether it is closed. Then run your whole checklist again, because a fix can break something else.
