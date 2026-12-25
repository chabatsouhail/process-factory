// Proof by the orchestrator's own run: the tests in a clean copy, each rule
// broken on purpose, the release run.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { breakEach, breakKey, BREAKS_FILE, BREAKS_HELP, checkBreaks, readBreaks, snapshot } from '../breaks.mjs';
import { checkerTestTexts, provenBy, testResults } from '../checks.mjs';
import { editionFile, listEditions, readEdition, settingsFor } from '../editions.mjs';
import * as G from '../guidebook.mjs';
import { runCommand, runTimeout } from '../import.mjs';
import {
  comparePart, currentDigest, DESIGN_SYSTEM_DIRNAME, firstOpenStage, latestVersion, loadBuildPlan, PART_NAMES, partDir, publishedVersions, readJson,
  readPartLock, readSystemIndex, roleTitle, sha256, specTestsDigest, stageIndex, stageValidity, SYSTEM_PARTS, versionDir, VERSIONS_DIRNAME, writeJson,
} from '../lib.mjs';
import { extensionOwners, withRequired } from '../spec.mjs';
import { COPY_HINT, COPY_HOLDS } from './base.mjs';
import { now, refuse, tryState } from './core.mjs';
import { conformRunning, listed } from './handin.mjs';
import { followWalks } from './pages.mjs';
import { copySetup, runLine, runProduct, runsOff } from './product.mjs';
import { loadSpec, ranCheck, solutions } from './record.mjs';
import { handInMark, short, traceReport } from './rerun.mjs';
import { checkpoint } from './saving.mjs';
import { sprintDir } from './sprints.mjs';

// ---------- the tests, run by the orchestrator ----------
// What a run must prove for a product built here. What an imported product
// already did is held by its safety net, as found.
export function proofDuty(ctx, trace = traceReport(ctx)) {
  const found = new Set(trace.as_found || []);
  return trace.must_prove.filter((id) => !found.has(id));
}
// Which of the product's ids the orchestrator breaks on purpose: every one a
// slice built here covers. What an import recorded as found has nobody who
// knows how to break it safely; its safety net is reviewed by the Senior
// Software Engineer, until a change gives the id a slice of its own.
export function breakDuty(ctx, trace = traceReport(ctx)) {
  const plan = loadBuildPlan(ctx.solutionDir) || {};
  const built = new Set((Array.isArray(plan.slices) ? plan.slices : []).filter((x) => x && !x.as_found).flatMap((x) => (Array.isArray(x.covers) ? x.covers : [])));
  const found = new Set(trace.as_found || []);
  const ids = trace.must_prove.filter((id) => built.has(id) || !found.has(id));
  return { ids, asFound: trace.must_prove.filter((id) => !ids.includes(id)) };
}
// Reads the result of every single test of a run and says which ids it proves.
export function readRun(plan, cwd, run, ids) {
  const res = testResults(plan, cwd, run.output);
  if (res.problem) return { tests: [], proven: [], unproven: ids.map((id) => ({ id, why: 'no test result could be read' })), problem: res.problem };
  return { tests: res.tests, ...provenBy(res.tests, ids, checkerTestTexts(cwd, plan.test_paths)), problem: null };
}
export const unprovenLine = (list) => `No test that ran and passed proves: ${list.slice(0, 20).map((u) => `${u.id} (${u.why})`).join('; ')}${list.length > 20 ? `; and ${list.length - 20} more` : ''}. An id is proven by a test whose name holds it ("R-01 refuses a second request"), which ran and passed. The ${roleTitle('tester')} names its tests so.`;
// The run behind the QA Engineer's pass of a sprint: the tests in a clean
// copy, read test by test, and every place built so far opened and read.
// Then each rule of the slice is broken on purpose, and its test must fail.
// Returns { problems, more }: `more` when the time for one command is up.
export function sprintRun(ctx, row, rec, mustProve, places) {
  if (runsOff()) return { problems: ['The orchestrator runs the tests itself before the QA Engineer\'s pass counts, and runs are switched off here (ATELIER_RUN).'], more: 0 };
  const started = Date.now();
  let kept = null;
  let more = 0;
  const plan = loadBuildPlan(ctx.solutionDir) || {};
  const spec = loadSpec(ctx.solutionDir);
  const all = (spec.extensions || []).map((x) => x.id);
  const dest = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-sprint-'));
  const problems = [];
  const record = { at: now(), hand_in: handInMark(rec.digest), command: plan.test_command, ok: false, tests: [], proven: [], unproven: [], read: null, broken: null };
  try {
    copySetup(ctx, { off: [], settings: settingsFor(spec, all) }, dest, null);
    const r = runProduct(dest, plan.setup_command, plan.test_command, true, () => { kept = snapshot(dest); });
    record.seconds = (r.run || r.setup).seconds;
    if (!r.ok) ranCheck(ctx, 'build', 'the tests, run in a clean copy', 1, { where: row.id });
    if (!r.ok) problems.push(`The tests do not pass in a clean copy of the product: ${runLine(r)}\n${COPY_HOLDS} If they pass in the project, the product needs a file the plan does not name: the Solution Architect adds it under "project_files".`);
    else {
      const read = readRun(plan, dest, r.run, mustProve);
      Object.assign(record, { tests: read.tests, proven: read.proven, unproven: read.unproven });
      if (read.problem) problems.push(read.problem);
      else if (read.unproven.length) problems.push(unprovenLine(read.unproven));
      ranCheck(ctx, 'build', 'the tests, run in a clean copy', read.problem ? 1 : read.unproven.length, { where: row.id });
      const shown = conformRunning(ctx, 'build', { cwd: dest, places });
      record.read = shown.record;
      if (shown.record) ranCheck(ctx, 'build', 'screens opened and read at the users\' sizes', shown.problems.length, { where: row.id });
      problems.push(...shown.problems);
      // Every walk the QA Engineer wrote a route for so far is followed on the product.
      if (!problems.length) {
        const walked = followWalks(ctx, 'build', { cwd: dest, complete: false, where: row.id });
        if (walked.applies) ranCheck(ctx, 'build', 'guidebook: walks followed on the product', walked.problems.length, { where: row.id });
        if (walked.applies) record.walks = { followed: walked.ids || [], of: walked.of || 0 };
        if (walked.problems.length) problems.push(`The orchestrator followed the walks of the guidebook on the product, and:\n${listed(walked.problems, 20)}`);
      }
      if (!problems.length) {
        const b = breakRules(ctx, plan, dest, mustProve, read.tests, kept, started);
        record.broken = b.record;
        problems.push(...b.problems);
        more = b.more;
        if (b.problems.length || !more) ranCheck(ctx, 'build', 'each rule broken on purpose', b.problems.length, { where: row.id });
      }
    }
    record.ok = !problems.length;
    record.problems = problems;
  } finally { if (kept) kept.drop(); fs.rmSync(dest, { recursive: true, force: true }); }
  if (more) Object.assign(record, { ok: false, unfinished: `${more} rule(s) still to be broken` });
  writeJson(path.join(ctx.solutionDir, sprintDir(row.id), `run-r${rec.round}.json`), record);
  return { problems, more };
}
// ---------- each rule, broken on purpose ----------
// What held is kept, id by id, with the fingerprint of what it rests on, so
// that a command that ran out of time goes on where it stopped and an
// unchanged rule is not broken again.
export const BREAKS_PROOF = 'reports/build/breaks-proof.json';
export function readBroken(ctx) {
  try { const d = readJson(path.join(ctx.solutionDir, BREAKS_PROOF)); return d && d.ids && typeof d.ids === 'object' ? d.ids : {}; } catch { return {}; }
}
// Which of these ids are shown, are left to the Senior Software Engineer, or
// are still to be broken, for the files as they stand at `cwd`.
export function brokenStanding(ctx, plan, cwd, ids) {
  const checked = checkBreaks(cwd, plan, ids);
  const known = readBroken(ctx);
  const texts = checkerTestTexts(cwd, plan.test_paths);
  const todo = [];
  const held = [];
  for (const x of checked.breaks) {
    const key = breakKey(cwd, plan, x, texts);
    if (known[x.id] && known[x.id].key === key) held.push({ id: x.id, ...known[x.id] });
    else todo.push({ ...x, key });
  }
  return { ...checked, held, todo };
}
export function breakRules(ctx, plan, dest, ids, before, kept, started) {
  const s = brokenStanding(ctx, plan, dest, ids);
  if (s.problems.length) return { problems: s.problems.map((p) => `How to break each rule is not written down as it must be: ${p}`).concat([BREAKS_HELP]), more: 0, record: null };
  const limit = runTimeout();
  const out = s.todo.length ? breakEach({ cwd: dest, plan, breaks: s.todo, before, kept, run: () => runCommand(plan.test_command, dest, limit, { keep: true }), setup: () => runCommand(plan.setup_command, dest, limit), until: started + proveBudget() * 1000 }) : { results: [], left: 0, problem: null };
  const held = [...s.held];
  if (!out.problem) {
    const known = readBroken(ctx);
    for (const r of out.results.filter((x) => x.ok)) {
      const { id, ok, ...rest } = r;
      known[id] = { key: s.todo.find((x) => x.id === id).key, at: now(), ...rest };
      held.push({ id, ...known[id] });
    }
    writeJson(path.join(ctx.solutionDir, BREAKS_PROOF), { note: 'Written by the orchestrator: each rule it broke on purpose in a copy, and the tests that then failed.', ids: known });
  }
  const failed = out.results.filter((x) => !x.ok);
  const problems = out.problem ? [out.problem] : failed.map((r) => `${r.id}: ${r.why}${r.passes ? `. The orchestrator broke it in ${r.file} (${String(r.effect).trim()}) and no test noticed. Either the test checks nothing, and the ${roleTitle('tester')} writes it again from the spec, or the break does not break the rule, and the ${roleTitle('builder')} corrects ${BREAKS_FILE}` : ''}`);
  return { problems, more: problems.length ? 0 : out.left, record: { held: held.map(({ id, file, effect, fell, others_fell, others }) => ({ id, file, effect, fell, others_fell, others })), left_to_review: s.left, failed: failed.map(({ id, why }) => ({ id, why })) } };
}
export const brokenLine = (n, left) => `${n ? `The orchestrator broke ${n} rule(s) on purpose, one at a time, and each time a test named with that rule failed.` : 'No rule was broken by the orchestrator.'}${left.length ? ` ${left.length} cannot be broken safely by code and are left to the ${roleTitle('code-reviewer')}, who says of each, by its id, whether its test would fail: ${left.map((x) => `${x.id} (${x.why})`).join('; ')}.` : ''}`;
// ---------- proof by the orchestrator's own run ----------
// The QA Engineer's word is never enough: before any build can be confirmed
// the orchestrator runs the tests itself, in a clean copy that holds only
// what the build plan names. So a file the product needs and the plan does
// not name is found here, not after delivery. With extensions it also runs
// them in a copy without any extension and in a copy with each extension
// alone, and in a copy of every edition as recorded. The proof holds for one
// fingerprint of the build's files and for the editions as they stood. It can
// be made again at any time after the build is confirmed, which is how an
// edition that was added or changed later is tested.

export const RUN_PROOF = 'reports/build/run-proof.json';
// One call stays well inside the ten minutes a command may take: it stops
// starting new runs after this many seconds, keeps what it has, and the next
// call goes on from there.
export const proveBudget = () => { const n = parseInt(process.env.ATELIER_PROVE_BUDGET || '', 10); return Number.isFinite(n) && n >= 0 ? n : 300; };
export const editionDigest = (solutionDir, id) => { try { return sha256(fs.readFileSync(editionFile(solutionDir, id))); } catch { return null; } };
// Every setup someone can end up with: the whole product, the core alone, the
// core with each extension and only what that one needs, and every edition.
export function proofSets(ctx, spec) {
  const all = (spec.extensions || []).map((x) => x.id);
  const sets = [];
  const seen = new Set();
  const want = (what, on, edition = null) => {
    const settings = settingsFor(spec, on, edition ? edition.settings : {});
    const key = sha256(JSON.stringify([on, settings])).slice(0, 16);
    if (seen.has(key)) { if (edition) sets.find((x) => x.key === key).editions.push(edition.id); return; }
    seen.add(key);
    sets.push({ key, what, on, settings, editions: edition ? [edition.id] : [] });
  };
  want(all.length ? `the whole product, with ${all.length === 1 ? 'its extension' : `all ${all.length} extensions`}` : 'the whole product', all);
  if (all.length) {
    want('the core alone, without any extension', []);
    for (const x of all) { const on = withRequired(spec, [x]); want(`the core with extension ${x}${on.length > 1 ? ` and what it needs (${on.filter((y) => y !== x).join(', ')})` : ' alone'}`, on); }
  }
  for (const id of listEditions(ctx.solutionDir)) { const r = readEdition(ctx.solutionDir, id, spec); if (r.edition && !r.problems.length) want(`edition "${r.edition.name}", as recorded`, r.edition.extensions, r.edition); }
  return { all, sets };
}
export function readRunProof(ctx) {
  try { const proof = readJson(path.join(ctx.solutionDir, RUN_PROOF)); return proof && typeof proof === 'object' && Array.isArray(proof.runs) ? proof : null; } catch { return null; }
}
// Does the orchestrator's own run hold for the build as it is now, and for
// every setup of today? Returns what is wrong, as a list.
export function runProofProblems(ctx, digest = currentDigest(ctx.rootDir, ctx.solutionDir, 'build')) {
  const proof = readRunProof(ctx);
  if (!proof) return [`${RUN_PROOF} is missing. Run: prove ${ctx.slug}. The orchestrator runs the tests itself, in a clean copy${ctx.state.imported ? ', the safety net among them' : ''}.`];
  if (proof.digest !== digest || (proof.spec_tests !== undefined && proof.spec_tests !== specTestsDigest(ctx.rootDir, ctx.solutionDir))) return [`${RUN_PROOF} was made on other files than the ones that stand now. Run again: prove ${ctx.slug}`];
  if (proof.runs.some((r) => r.ok && !r.without.length && !r.broken)) return [`${RUN_PROOF} was made before the orchestrator broke each rule on purpose. Run again: prove ${ctx.slug}`];
  const failed = proof.runs.filter((r) => !r.ok);
  if (failed.length) return failed.map((r) => `The orchestrator's own run failed for ${r.what}: ${r.line}`);
  let sets;
  try { sets = proofSets(ctx, loadSpec(ctx.solutionDir)).sets; } catch { return [`${RUN_PROOF} cannot be checked: the spec cannot be read.`]; }
  const done = new Set(proof.runs.map((r) => r.key));
  const left = sets.filter((x) => !done.has(x.key));
  if (left.length) return [`The orchestrator has not run ${left.length} of ${sets.length} setup(s) yet: ${short(left.map((x) => x.what), 6)}. Run: prove ${ctx.slug}`];
  return [];
}
// Is this edition, as its file stands, covered by a run that passed on the build as it stands?
export function editionTested(ctx, id, digest) {
  const proof = readRunProof(ctx);
  if (!proof || proof.digest !== digest) return false;
  return proof.runs.some((r) => r.ok && Array.isArray(r.editions) && r.editions.includes(id) && r.edition_files && r.edition_files[id] === editionDigest(ctx.solutionDir, id));
}
export function prove(ctx) {
  const { rootDir, solutionDir, state } = ctx;
  const st = state.stages.build;
  const open = firstOpenStage(rootDir, solutionDir, state);
  const atWork = Boolean(st && open && open.id === 'build' && ['in_progress', 'submitted', 'ready'].includes(st.status));
  const stands = Boolean(st && st.status === 'confirmed' && stageValidity(rootDir, solutionDir, state, stageIndex('build')).valid);
  if (!atWork && !stands) refuse(`The orchestrator proves a build that is being worked on or audited, or one the user confirmed and nothing has changed since. The build of ${ctx.slug} is ${st ? st.status.replace('_', ' ') : 'not there yet'}${open && open.id !== 'build' ? `, and "${open.id}" comes first` : ''}.`);
  if (runsOff()) refuse('Runs are switched off here (ATELIER_RUN), so nothing can be proven by running it.');
  const plan = loadBuildPlan(solutionDir) || {};
  if (!String(plan.test_command || '').trim()) refuse('The build plan names no test_command.');
  const spec = loadSpec(solutionDir);
  const { all, sets } = proofSets(ctx, spec);
  const digest = currentDigest(rootDir, solutionDir, 'build');
  const duty = proofDuty(ctx);
  const owner = extensionOwners(spec);
  let proven = null;
  // Runs that passed on exactly these files, with these settings and this command, stand.
  const before = readRunProof(ctx);
  const kept = before && before.digest === digest && before.command === plan.test_command && before.spec_tests === specTestsDigest(rootDir, solutionDir)
    ? before.runs.filter((r) => r.ok && (r.broken || r.without.length || r.key !== sets[0].key) && sets.some((x) => x.key === r.key) && (r.editions || []).every((id) => r.edition_files && r.edition_files[id] === editionDigest(solutionDir, id)))
    : [];
  const runs = sets.map((x) => kept.find((r) => r.key === x.key) || null);
  const started = Date.now();
  const write = () => {
    const made = runs.filter(Boolean);
    const complete = made.length === sets.length;
    writeJson(path.join(solutionDir, RUN_PROOF), { at: now(), digest, spec_tests: specTestsDigest(rootDir, solutionDir), command: plan.test_command, proven: proven || (kept.length && before.proven) || [], complete, ok: complete && made.every((r) => r.ok), runs: made });
  };
  let ranNow = 0;
  let stopped = false;
  let toBreak = 0;
  for (let i = 0; i < sets.length; i++) {
    if (runs[i]) continue;
    if (ranNow && (Date.now() - started) / 1000 > proveBudget()) { stopped = true; break; }
    const set = sets[i];
    const missing = all.filter((x) => !set.on.includes(x));
    const dest = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-prove-'));
    let files = null;
    try {
      const copy = copySetup(ctx, { off: missing, settings: set.settings }, dest, null);
      const r = runProduct(dest, plan.setup_command, plan.test_command, true, i === 0 ? () => { files = snapshot(dest); } : null);
      const editions = [...new Set([...set.editions, ...sets.filter((x) => x.key === set.key).flatMap((x) => x.editions)])];
      // A run that ends well proves an id only when a test named with it ran
      // and passed in this very copy: the core's ids without any extension,
      // an extension's ids where it is switched on.
      let line = r.ok ? 'passed' : runLine(r);
      let ok = r.ok;
      let tests = 0;
      let broken;
      let ran = [];
      if (ok) {
        const read = readRun(plan, dest, r.run, duty.filter((id) => !owner.has(id) || set.on.includes(owner.get(id))));
        tests = read.tests.length;
        ran = read.tests;
        if (i === 0) proven = read.proven;
        if (read.problem) { ok = false; line = read.problem; } else if (read.unproven.length) { ok = false; line = unprovenLine(read.unproven); }
      }
      ranCheck(ctx, 'build', 'the tests, run in a clean copy', ok ? 0 : 1, { where: set.what });
      // The whole product is opened, place by place, and read.
      if (ok && i === 0) {
        const shown = conformRunning(ctx, 'build', { cwd: dest });
        if (shown.problems.length) { ok = false; line = `The tests pass, and what the product shows does not follow the design system:\n${listed(shown.problems, 20)}`; }
        if (shown.record) ranCheck(ctx, 'build', 'screens opened and read at the users\' sizes', shown.problems.length, { where: 'the whole product' });
        if (shown.record) writeJson(path.join(solutionDir, 'reports/build/read.json'), { at: now(), digest, ...shown.record });
      }
      // Every walk of the guidebook is followed on the whole product.
      if (ok && i === 0) {
        const walked = followWalks(ctx, 'build', { cwd: dest, complete: true, where: 'the whole product' });
        if (walked.applies) ranCheck(ctx, 'build', 'guidebook: walks followed on the product', walked.problems.length, { where: 'the whole product' });
        if (walked.problems.length) { ok = false; line = `The tests pass, and the walks of the guidebook cannot all be followed on the product:\n${listed(walked.problems, 20)}\nThe route is the ${roleTitle('tester')}'s (${G.productRouteRel(plan) || 'among its tests'}); what must show after a step comes from the wireframes.`; }
      }
      // Each rule is broken on purpose. What the sprints showed stands for
      // every rule whose code, tests and break are still the same. A build
      // confirmed before breaks were written down cannot gain them without
      // being built again, so there it says that none was broken.
      if (ok && i === 0) {
        const { ids: breakable, asFound } = breakDuty(ctx);
        const none = stands && !readBreaks(dest, plan).files;
        const b = none ? { problems: [], more: 0, record: { held: [], left_to_review: [], note: 'this build was confirmed before rules were broken on purpose' } } : breakRules(ctx, plan, dest, breakable, ran, files, started);
        if (b.problems.length) { ok = false; line = `The tests pass, and not every test checks the rule it names:\n${listed(b.problems, 20)}`; }
        if (b.more) { toBreak = b.more; stopped = true; }
        if (!none && (b.problems.length || !b.more)) ranCheck(ctx, 'build', 'each rule broken on purpose', b.problems.length, { where: 'the whole product' });
        if (b.record) broken = { rules: b.record.held.length, left_to_review: b.record.left_to_review, as_found: asFound.length, ...(b.record.note ? { note: b.record.note } : {}) };
      }
      if (toBreak) break; // not recorded as passed: the next call goes on breaking
      runs[i] = { key: set.key, what: set.what, without: missing, editions, edition_files: Object.fromEntries(editions.map((id) => [id, editionDigest(solutionDir, id)])), files: copy.files, ok, tests, seconds: (r.run || r.setup).seconds, line, at: now(), ...(i === 0 && broken ? { broken } : {}) };
    } finally { if (files) files.drop(); fs.rmSync(dest, { recursive: true, force: true }); }
    ranNow++;
    write(); // kept after every run, so that a call that is cut short loses nothing
    if (!runs[i].ok) break; // a failure is corrected first: the other setups would be run again anyway
  }
  write();
  checkpoint(ctx, 'the orchestrator ran the tests itself');
  for (const r of runs.filter(Boolean)) console.log(`${r.ok ? 'PASSED' : 'FAILED'}: ${r.what} (a clean copy of ${r.files} files${r.tests ? `, ${r.tests} tests read one by one` : ''}), ${r.seconds} s${kept.includes(r) ? ', from the run before on the same files' : ''}${r.ok ? '' : `\n  ${r.line.split('\n').join('\n  ')}`}`);
  const failed = runs.filter((r) => r && !r.ok);
  if (failed.length) refuse(`The build is not proven. ${failed.some((r) => r.without.length) ? 'A copy without an extension fails: something in the shared code needs that extension, or a test of the core sits where it does not belong. ' : ''}${COPY_HINT} Once it is corrected: prove ${ctx.slug}`);
  if (toBreak) {
    console.log(`MORE TO RUN: the whole product passes its tests, and ${toBreak} rule(s) are still to be broken on purpose. Each call stops after about ${Math.round(proveBudget() / 60)} minutes so that no command runs too long, and keeps what it has. Run again now: prove ${ctx.slug}`);
    process.exitCode = 1;
    return;
  }
  if (stopped) {
    const left = runs.filter((r) => !r).length;
    console.log(`MORE TO RUN: ${sets.length - left} of ${sets.length} setups are proven, ${left} are left. Each call stops after about ${Math.round(proveBudget() / 60)} minutes so that no command runs too long, and keeps what it has. Run again now: prove ${ctx.slug}`);
    process.exitCode = 1;
    return;
  }
  const b = runs[0].broken;
  if (b && !b.note) console.log(brokenLine(b.rules, b.left_to_review) + (b.as_found ? ` ${b.as_found} rule(s) of the product as it was found were not broken: their safety net is the ${roleTitle('code-reviewer')}'s to judge.` : ''));
  console.log(`Proven by the orchestrator's own run, ${sets.length} setup(s), each in a clean copy. Recorded in ${RUN_PROOF}. It holds for the files and the editions as they are now${atWork && st.status === 'in_progress' ? ': after any change, run it again once the build is submitted' : ''}.`);
}
// The last check before the user: the confirmed build, put in a clean copy
// outside the project the way the build plan says, with its tests run there.
// The Release Manager has no shell, so the orchestrator does this when the
// rollout is handed in and the result goes into the brief.
export const RELEASE_RUN = 'reports/rollout/release-run.json';
export function releaseRun(ctx) {
  const plan = loadBuildPlan(ctx.solutionDir) || {};
  const digest = currentDigest(ctx.rootDir, ctx.solutionDir, 'build');
  const base = { at: now(), build: handInMark(digest), setup_command: plan.setup_command || '', test_command: plan.test_command || '' };
  let rec;
  if (!String(plan.test_command || '').trim()) rec = { ...base, ok: null, line: 'The build plan names no test_command, so nothing was run.' };
  else if (runsOff()) rec = { ...base, ok: null, line: 'Runs are switched off on this machine (ATELIER_RUN), so the build was not put in a clean copy and its tests were not run.' };
  else {
    const spec = loadSpec(ctx.solutionDir);
    const set = proofSets(ctx, spec).sets[0];
    const dest = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-release-'));
    try {
      const copy = copySetup(ctx, { off: [], settings: set.settings }, dest, null);
      const r = runProduct(dest, plan.setup_command, plan.test_command);
      rec = { ...base, ok: r.ok, files: copy.files, seconds: (r.run || r.setup).seconds, line: r.ok ? 'passed' : runLine(r) };
    } catch (e) { rec = { ...base, ok: false, line: `The clean copy could not be made or run: ${(e && e.message) || e}` }; } finally { fs.rmSync(dest, { recursive: true, force: true }); }
    ranCheck(ctx, 'rollout', 'the confirmed build, set up and tested in a clean copy', rec.ok ? 0 : 1);
  }
  writeJson(path.join(ctx.solutionDir, RELEASE_RUN), rec);
  return rec;
}
export function releaseRunLines(ctx) {
  let rec = null;
  try { rec = readJson(path.join(ctx.solutionDir, RELEASE_RUN)); } catch { /* not run */ }
  if (!rec) return [];
  const how = `${rec.setup_command ? `"${rec.setup_command}", then ` : ''}"${rec.test_command}"`;
  return ['## The confirmed build, tried in a clean copy', '',
    rec.ok === true ? `At this hand-in the orchestrator copied the confirmed build (${rec.files} files, fingerprint ${rec.build}) into an empty folder outside the project and ran ${how} there: PASSED in ${rec.seconds} s. That is the check a machine can make of the release guide's first steps. You have no shell: do not say you ran anything, and read the release guide and the checklist against this result.`
      : rec.ok === false ? `At this hand-in the orchestrator copied the confirmed build (fingerprint ${rec.build}) into an empty folder outside the project and ran ${how} there: FAILED. ${rec.line}\nA confirmed build that does not set up and pass its tests in a clean copy is an upstream finding against "build".`
        : `NOT RUN: ${rec.line} Say in your report, under what you did not check, that nobody ran the release in a clean copy at this hand-in.`, ''];
}
// An edition says what a client gets, so it is the user's decision: each
// edition is recorded with their own words, for the file exactly as it
// stands. A file that was written or changed since is not theirs yet: it can
// be tried, it is never exported, and the status says so.
export function editionAgreed(ctx, id) {
  const rec = ctx.state.editions && ctx.state.editions[id];
  return Boolean(rec && rec.digest && rec.digest === editionDigest(ctx.solutionDir, id));
}
export function editionStanding(ctx, id) {
  const rec = ctx.state.editions && ctx.state.editions[id];
  if (!rec) return 'written, and the user has not agreed to it in their own words yet';
  if (rec.digest !== editionDigest(ctx.solutionDir, id)) return `changed since ${rec.by} agreed to it on ${String(rec.at).slice(0, 10)}`;
  return null;
}
// The design system: the published versions, and which one each solution is on.
export function systemReport(rootDir) {
    const latest = latestVersion(rootDir);
    const index = readSystemIndex(rootDir);
    const versions = publishedVersions(rootDir).map((n) => {
      const e = index.versions.find((v) => v.version === n) || {};
      return { version: n, kind: e.kind || '', solution: e.solution || '', summary: e.summary || '', changes: e.changes || [] };
    });
    const pins = solutions(rootDir).map((slug) => {
      const dir = path.join(rootDir, slug);
      const state = tryState(dir);
      const kept = state && state.design_system_kept && state.design_system_kept.version === latest;
      const parts = Object.fromEntries(PART_NAMES.map((part) => {
        const lock = readPartLock(dir, part);
        if (!lock) return [part, { version: null, status: 'not set yet' }];
        if (lock.version > latest) return [part, { version: lock.version, status: `a draft, published when its ${part === 'rules' ? 'design direction' : 'visual design system stage'} is confirmed` }];
        const cmp = comparePart(part, partDir(dir, part), versionDir(rootDir, latest, part));
        return [part, { version: lock.version, status: cmp.kind === 'same' ? 'current' : cmp.kind === 'additive' ? `older; version ${latest} only adds to it` : kept ? 'older, kept by the user' : `older; version ${latest} changes it: the user decides to take it or keep theirs` }];
      }));
      return { slug, ...parts };
    });
    const result = { folder: `${path.basename(rootDir)}/${DESIGN_SYSTEM_DIRNAME}/${VERSIONS_DIRNAME}`, latest, versions, pins };
    const lines = [];
    lines.push(latest ? `Design system: latest published version is ${latest}, in ${result.folder}/v${latest}/ (rules/ and look/).` : 'Design system: nothing published yet. The first design direction builds version 1.');
    for (const v of versions) lines.push(`  version ${v.version}${v.kind ? ` (${v.kind})` : ''}${v.solution ? `, from ${v.solution}` : ''}${v.summary ? `: ${v.summary}` : ''}`);
    const show = (p) => (p.version === null ? p.status : `version ${p.version} (${p.status})`);
    for (const p of pins) lines.push(`  ${p.slug}: rules ${show(p.rules)}; look ${show(p.look)}`);
    lines.push(`Each solution works on its own copy: the rules in <slug>/${SYSTEM_PARTS.rules.dir}/ (design direction), the look in <slug>/${SYSTEM_PARTS.look.dir}/ (visual design system). The orchestrator writes the pins and publishes a changed copy when the user confirms its stage.`);
    return { result, lines };
}
