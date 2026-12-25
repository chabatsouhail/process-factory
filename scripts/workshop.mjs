#!/usr/bin/env node
// atelier orchestrator. It owns the stage order, the audit gates, the
// user confirmations and the locks. Agents do the work; this script decides
// what may happen next. No dependencies beyond Node itself.
// This file reads the command and runs it. What each command does is in
// scripts/orchestrator/, one file per subject.
import path from 'node:path';
import { acquireLock, Damaged, IMPORT_STEPS, markerOf, rootsFor, STAGE_IDS } from './lib.mjs';
import { Refusal, live } from './orchestrator/base.mjs';
import { commandsPhases } from './orchestrator/commands-phases.mjs';
import { commandsProduct } from './orchestrator/commands-product.mjs';
import { commandsRecord } from './orchestrator/commands-record.mjs';
import { commandsViews } from './orchestrator/commands-views.mjs';
import { parseArgs, refuse } from './orchestrator/core.mjs';
import { damagedMessage } from './orchestrator/next.mjs';
import { MOVES_WORK, SETTLES, settleUntouched } from './orchestrator/record.mjs';
import { runPendingSave } from './orchestrator/saving.mjs';

const commands = { ...commandsPhases, ...commandsViews, ...commandsProduct, ...commandsRecord };

const HELP = `atelier orchestrator

  init <slug> --name "Name"          create a solution workspace
  next <slug> [--json]               the one action allowed now
  begin <slug> <stage>               start or rework the current stage
  sprint <slug> [--json]             the sprints of the build: one per slice of the build plan
  step <slug> [--json]               the six steps of the design system (phases 2 and 5) and where each stands
  step <slug> submit                 the current step is built: the orchestrator checks it, then the Design QA Analyst does
  step <slug> check --agent design-auditor --report reports/<stage>/steps/step-<n>-r<round>.md
  step <slug> confirm --why "..."    the Product Manager confirms the checked step, with the reason  (back --why "...": sends it back)
  step <slug> reopen <n> --why "..." open a confirmed step again; only the steps that build on it run again
  sprint <slug> submit               the current slice is built: the orchestrator writes the generated files and reads the
                                     interface code against the design system, then hands it to the QA Engineer and the Senior Software Engineer
  sprint <slug> check --agent A --report reports/build/sprints/<slice>/F
                                     record one checker's verdict on the current slice
  submit <slug> <stage>              hand the stage to its auditors (the build: after its last sprint)
  audit <slug> <stage> --agent A --report reports/F
        (verdict, target and counts are read from the report)
  confirm <slug> <stage> --by NAME --words "their reply, quoted word for word"
        (everywhere --words is asked for, --message N takes the user's message of that number instead: see "messages")
  messages [--last N] [--json]       what the user wrote, by number, as it was recorded
  strike <n> --by NAME --words "their reply"
                                     the user takes one of their recorded messages back: its text is removed from the record
  unchecked [on|off]                 only where the hooks cannot run: the user's words are recorded without being checked, and every confirmation says so
  accept-state <slug> --by NAME --words "their reply"
                                     a state file changed outside the orchestrator is taken as it stands, on the user's word
  reopen <slug> <stage> --reason "..." [--kind "<a short label>"] [--by NAME --words "their words"] [--full]
                                     change a confirmed stage; a later stage runs again only if the change touches it (--full: all of them)
  costs <slug> [--json]              the agent runs per phase so far, and which checks found something (for a later decision: nothing is skipped because of it)
  changes <slug> [--json]            every change: what changed by id, which phases ran again and why, which kept their confirmation and on what evidence
  run <slug> [--edition NAME] [--json]
                                     the edition to try (Base is the core alone); kept until changed. --on X-01 / --off X-02 for one trial only
  run <slug> --copy [--to FOLDER]    make a copy of exactly that, test it, and say how to start it; a named folder is remembered and kept up to date; --replace overwrites files changed there by hand
  export <slug> --edition NAME       show exactly what the edition holds, before the user is asked
  export <slug> --edition NAME --to FOLDER-OR-ADDRESS --by NAME --words "their reply"
                                     the source code of the edition as recorded, in a repository or a folder of its own; one that holds an older release of it is updated
  edition <slug> <name> --by NAME --words "their reply"
                                     the user agrees to what an edition holds, as it is written now; asked again when it changes
  prove <slug>                       the orchestrator runs the tests itself, in a clean copy that holds only what an export would hold:
                                     the whole product, the core alone, each extension with what it needs, every edition. At any time
                                     once the build is handed in; after "MORE TO RUN" it is run again and goes on where it stopped.
                                     It reads the result of every test: an id is proven only by a passing test named with it.
                                     It opens every place of the whole product and reads what it shows against the design system.
                                     The hand-in of the build runs it by itself
  import <slug> --name "Name"         record an existing product as found, in five steps that change no file of it
  import <slug> undo --by NAME --words "their reply"
                                     take an import away again, with everything it added
  verify <slug> [--stage S]          are the stages before S confirmed and unchanged?
  check <slug> [--json]              spec gap checker
  render <slug>                      write spec.md from spec.json
  trace <slug> [--json]              where each spec id shows up in design, code and tests
  status [slug] [--json]             where each solution stands
  system [--json]                    the design system: published versions, and which version each solution is on
  system show [slug] [--json]        write the page of the design system: of a solution, or the published one all solutions share
  system link [slug] <url>           keep the link that page was published at, so that the next time updates the same one
  take-version <slug> --by NAME --words "their reply"
                                     the user takes the latest design system version for a solution
  keep-pin <slug> --by NAME --words "their reply"
                                     the user keeps the older version for a solution
  generate <slug>                    write the generated files now (every hand-in writes them too)
  restore <slug> state               take the progress record last saved on the server, when the one on a new machine is not it
  restore <slug> <stage>             put a confirmed stage's files back as the user confirmed them
  restore <slug> <stage>|reports     put back files that changed where no work is open: a phase after the open one, or recorded reports
  accept-files <slug> --by NAME --words "their reply"
                                     the user says those changed files are right as they stand
  ask <slug>                         the one message that puts to the user everything they are asked in the chat, written from the files
  questions <slug> [--json]          the domain questions raised in reports, open and closed
  answer <slug> Q-01 --by NAME --message N [--passed]   their answer to a question of the spec, written into spec.json and notes/answers.md as they typed it
  answer <slug> <id> --by NAME --words "their reply"   (copied into notes/answers.md as they typed it)
  answer <slug> <id> --settled "why it needs nothing from the user"   (stays open until the Domain Expert agrees)
  answer <slug> <id> --checked   reads the Domain Expert's report on that proposal: closes the question, or puts it to the user
  quote <slug> --message N --to <notes/FILE.md | brand.FACT> [--only "the part that says it"]   copies the user's own words, as they typed them
  takeover start --by NAME --choice restricted|custom|full [--instructions "..."] [--allow-export "their words"] [--allow-accounts-money "their words"]
        [--allow-online "their words"] [--leave "subject | subject"] [--note-on "part | part"]
                                     the user asked the Product Manager to stand in for them while they are away; it ends with their next message
  takeover [status] [--json]         whether a takeover runs, and its limits
  takeover decide <slug> --kind choice|assumption --text "..." --why "..." [--touches money,law,safety,personal-data]
  takeover note <slug> --text "..."  |  takeover waiting <slug> --what data|accounts-money|history|export|online --text "..."
                                     what was decided for the user, what they asked to have noted, what waits for them
  takeover report [--json]           what was decided while the user was away, riskiest first, and the page for them
  confirm <slug> <stage> --for-user --why "why the user would say yes"
                                     only in a takeover, after every audit passed (also: answer --decided, edition, take-version, keep-pin with --for-user --why)
  endorse <slug> <stage>|--all --by NAME --words "their reply"
                                     the user keeps a phase that was confirmed for them in a takeover; nothing is exported until every one is kept
  review <slug> [stage]              write the review page of a phase (or of every phase that has started)
  guidebook <slug> [--json]          write the guidebook: every workflow as walks the user can follow, as far as the work has come
  guidebook <slug> record            record the results the user pasted from the guidebook (works / something's wrong, per walk)
  guidebook <slug> withdraw <walk> --by <name> --words "..."   take a mark back, in the user's own words
  save <slug> [--note "what"]        commit and push the solution now
  sync                               bring this copy up to the product's branch (first thing in a new session)
  branch [name]                      the branch every session saves to; with a name, set it
  stages                             the nine phases and the five import steps, who makes and who audits each

Stages in order: ${STAGE_IDS.join(' > ')}
Import steps in order: ${IMPORT_STEPS.map((x) => x.id).join(' > ')}
`;
const [cmd, ...rest] = process.argv.slice(2);
try {
  if (!cmd || cmd === 'help' || cmd === '--help' || !commands[cmd]) {
    console.log(HELP);
    if (cmd && cmd !== 'help' && cmd !== '--help') process.exitCode = 1;
  } else {
    const args = parseArgs(rest);
    // One command at a time changes a workspace, so that two commands run at
    // the same moment (four audits recorded together) cannot lose each other's work.
    const lockRoot = args.opt.root ? path.resolve(args.opt.root) : (rootsFor(process.cwd()).length === 1 ? rootsFor(process.cwd())[0] : null);
    if (lockRoot && markerOf(lockRoot)) {
      const release = acquireLock(lockRoot);
      if (!release) refuse(`Another orchestrator command has been running in this workspace for a while (${path.basename(lockRoot)}/.lock). Run this command again in a moment.`);
      process.on('exit', release);
    }
    live.currentCommand = cmd;
    commands[cmd](args);
    if (live.lastCtx && (MOVES_WORK.has(cmd) || SETTLES.has(cmd) || !live.lastCtx.state.untouched)) settleUntouched(live.lastCtx);
    runPendingSave();
    if (live.takeoverNotice && !args.opt.json) console.log(live.takeoverNotice);
    if (live.recordNotice && !args.opt.json) console.log(live.recordNotice);
  }
} catch (e) {
  if (e instanceof Refusal) {
    console.error(`REFUSED: ${e.message}`);
    process.exitCode = 1;
  } else if (e instanceof Damaged) {
    console.error(`REFUSED: ${damagedMessage(null, null, e)}`);
    process.exitCode = 1;
  } else {
    throw e;
  }
}
