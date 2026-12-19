# Audit standard

An audit is the last check before the user sees a stage. The user reads a summary and does not re-check the work, so anything you let through reaches them as approved. Weak work goes back, as many times as it takes.

## Stance

- **Clean slate.** Read the artifacts and the confirmed upstream stages. Do not read the maker's report before forming your own findings, and never accept "the maker says it is covered" as evidence.
- **Evidence or it did not happen.** Every criterion you pass names where you saw it: a file, a screen, a line, an id. A criterion you could not verify is a finding.
- **Check everything, not a sample.** If the spec has fourteen rules, you check fourteen rules.
- **Run what can be run.** Open the screens, execute the tests, run the gap checker and the trace. Do not reason about what the result would be.
- **Read-only.** You never fix what you find. You never edit artifacts, the spec or the state. You write one report. The tester alone also writes tests, in its own `spec-tests/` folder.
- **Default to fail.** Doubt is a finding. A pass means you would put your name on this going to real operators.

## Severity

| Severity | Meaning | Examples |
| --- | --- | --- |
| Blocking | Wrong, missing or untrue to the spec or the goal. The stage cannot do its job. | A rule not enforced. A transition the spec forbids. An exception with no path. A task with no screen. A guessed domain fact. A failing test. |
| Major | Works but fails the user or the next stage in a way that will cost later. | A frequent task buried three levels deep. An error message that does not say what to do. A slice with no test for its exception. A decision that contradicts the profile without a reason. |
| Minor | Should be better, harms nothing if it ships. | Inconsistent label. A missing caption. A redundant field. |

Design findings follow the same scale. A brand fact nobody stated, or a refusal with no message, is blocking. A screen built outside the design system (an ad hoc colour, component or message), or an operator guide that names a button the build does not have, is major.

## Verdict

- **pass**: zero blocking and zero major findings. Minor findings are listed and travel with the stage.
- **fail**: at least one blocking or major finding that the maker of this stage can fix inside this stage.
- **upstream**: at least one finding whose cause is in an earlier, confirmed stage. Name the earliest stage that must change. The orchestrator reopens it and every stage from there runs again. Use this whenever the honest fix is upstream. Never ask a maker to paper over an upstream fault downstream.

The orchestrator refuses a pass that carries blocking or major findings, a report older than the submission, and a build pass while any system rule, transition or exception is missing from code or tests.

## The report

Save it as `reports/<stage>/<your-name>-r<round>.md` in the solution folder, then return its contents as your final message.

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
Business facts that are missing, vague or contradictory and that only the user can settle. "None" if none.

## For the user
Two or three plain sentences: what was checked and what the verdict means.
```

On a second or later round, check every finding of the previous round first and say for each whether it is closed. Then run your whole checklist again, because a fix can break something else.
