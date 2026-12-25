// The commands of the design system versions, import, editions and export.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BASE, BASE_NAME, deliver, editionFile, listEditions, productFiles, readEdition, secretLines, setProblems, targetProblem } from '../editions.mjs';
import { commitAndPush, openRepo, switchedOff } from '../git.mjs';
import { fingerprints } from '../import.mjs';
import {
  allowedIn, choiceName, comparePart, currentDigest, DESIGN_SYSTEM_DIRNAME, DIRECTION_STAGE, exists, firstOpenStage, IMPORT_DIRNAME, IMPORT_STEPS,
  importing, latestVersion, LEAD_ROLE, listFiles, loadBuildPlan, markerOf, netPath, PART_NAMES, partDigest, partDir, partPinHolds, phaseName, readJson,
  readPartLock, readTurn, ROOT_DIRNAME, saveState, STAGE_IDS, stageIndex, stageValidity, SYSTEM_PARTS, takeoverStanding, unendorsedStages, USER_ROLE,
  versionDir, VERSIONS_DIRNAME, VISUAL_STAGE, writeJson,
} from '../lib.mjs';
import { COPY_HINT, COPY_HOLDS } from './base.mjs';
import { context, now, refuse, tryState, workspaceRoot } from './core.mjs';
import { browserNote } from './handin.mjs';
import { linkSystem, showSystem } from './pages.mjs';
import {
  BASE_LINE, EXPORTS_FILE, EXPORT_LIST_MAX, baselineFile, copySetup, createSolution, lastExports, makeRunCopy, readSetup, requireBuilt, runLine,
  runProduct, runsOff, saveRunFile, setupLines,
} from './product.mjs';
import { editionAgreed, editionDigest, editionStanding, prove, systemReport } from './proof.mjs';
import { loadSpec, log, projectFolder, solutions, systemChanges } from './record.mjs';
import { reopenFrom } from './rerun.mjs';
import { SECRET_HELP, checkpoint } from './saving.mjs';
import { forUser, takeoverEntry } from './takeover.mjs';
import { copySystem, requireHooks, requireUserWords, requireUserWrote, reseal } from './versions.mjs';
import { quoted } from './words.mjs';

export const commandsProduct = {
  system({ pos, opt }) {
    if (pos[0] === 'show') return showSystem(pos[1], opt);
    if (pos[0] === 'link') return linkSystem(pos.length > 2 ? pos[1] : null, pos[pos.length - 1], opt);
    if (pos.length) refuse('Usage: system [--json] | system show [slug] | system link [slug] <url>');
    const ctx = context(opt, null);
    const { result, lines } = systemReport(ctx.rootDir);
    if (opt.json) { console.log(JSON.stringify(result, null, 2)); return; }
    lines.forEach((l) => console.log(l));
  },

  'keep-pin'({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    const stand = forUser(ctx, opt, 'keep the older design system version for the user');
    if (stand) { opt.by = stand.by; opt.words = `(decided for ${stand.tk.by} during takeover ${stand.tk.n}: ${stand.why})`; }
    if (typeof opt.by !== 'string' || typeof opt.words !== 'string' || !opt.words.trim()) refuse('Keeping the older version is the user\'s decision: --by <name> --words "<their reply>".');
    const locks = PART_NAMES.map((part) => readPartLock(ctx.solutionDir, part)).filter(Boolean);
    if (!locks.length) refuse(`${ctx.slug} has no design direction yet, so there is no version to keep.`);
    const latest = latestVersion(ctx.rootDir);
    const changed = systemChanges(ctx).parts;
    if (PART_NAMES.every((part) => partPinHolds(ctx.rootDir, ctx.solutionDir, ctx.state, part))) refuse(`${ctx.slug} has nothing to decide: no published version changes what it was designed against.`);
    requireHooks(ctx);
    if (stand) takeoverEntry(ctx.rootDir, { kind: 'choice', slug: ctx.slug, stage: DIRECTION_STAGE, text: `Kept the older design system version against version ${latest}`, why: stand.why });
    else requireUserWrote(ctx, latest, 'keep the older version', opt);
    const on = Math.min(...(changed.length ? changed.map((p) => p.lock.version) : locks.map((l) => l.version)));
    ctx.state.design_system_kept = { version: latest, lock_version: on, by: opt.by, words: opt.words.trim(), at: now() };
    log(ctx.state, 'kept-pin', SYSTEM_PARTS[changed.length ? changed[0].part : 'rules'].stage, `${opt.by}: "${opt.words.trim()}" (stays on version ${on}, latest is ${latest})`);
    saveState(ctx.solutionDir, ctx.state);
    checkpoint(ctx, `keeps design system version ${on}`);
    console.log(`${ctx.slug} stays on design system version ${on}, which it keeps in its own copy. If a later version changes it again, the user is asked again.`);
  },

  'take-version'({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    if (importing(ctx.state)) refuse(`${ctx.slug} is being imported: it has no design system of its own yet.`);
    const stand = forUser(ctx, opt, 'take the newer design system version for the user');
    if (stand) { opt.by = stand.by; opt.words = `(decided for ${stand.tk.by} during takeover ${stand.tk.n}: ${stand.why})`; }
    if (typeof opt.by !== 'string' || typeof opt.words !== 'string' || !opt.words.trim()) refuse('Taking a design system version is the user\'s decision: --by <name> --words "<their reply>".');
    const { rootDir, solutionDir, state } = ctx;
    const latest = latestVersion(rootDir);
    // The parts this solution holds that the latest version does differently.
    const behind = [];
    let any = false;
    for (const part of PART_NAMES) {
      const lock = readPartLock(solutionDir, part);
      const copy = partDir(solutionDir, part);
      if (!lock || !exists(path.join(copy, SYSTEM_PARTS[part].manifest))) continue;
      any = true;
      if (lock.version >= latest) continue;
      const cmp = comparePart(part, copy, versionDir(rootDir, latest, part));
      if (cmp.kind !== 'same') behind.push({ part, lock, copy, cmp, st: state.stages[SYSTEM_PARTS[part].stage] });
    }
    if (!any) refuse(`${ctx.slug} has no design direction yet. It starts from the latest published version by itself.`);
    if (!behind.length) refuse(`${ctx.slug} is already on the latest design system (version ${latest}).`);
    for (const b of behind) {
      if (partDigest(b.copy) !== b.lock.digest) refuse(`The design system copy of ${ctx.slug} in ${SYSTEM_PARTS[b.part].dir}/ has changes of its own that are not published. The Head of Design brings them onto ${DESIGN_SYSTEM_DIRNAME}/${VERSIONS_DIRNAME}/v${latest}/${b.part}/ by hand, in the stage that owns them.`);
      if (b.st.status === 'submitted' || b.st.status === 'ready') refuse(`Stage "${SYSTEM_PARTS[b.part].stage}" of ${ctx.slug} is in audit or waiting for the user. Run begin first, then take-version.`);
    }
    requireHooks(ctx);
    if (stand) takeoverEntry(ctx.rootDir, { kind: 'choice', slug: ctx.slug, stage: DIRECTION_STAGE, text: `Took design system version ${latest}`, why: stand.why });
    else requireUserWrote(ctx, latest, 'take it', opt);
    const from = Math.min(...behind.map((b) => b.lock.version));
    const words = `${opt.by}: "${opt.words.trim()}"`;
    const reason = `take design system version ${latest}: ${behind.flatMap((b) => b.cmp.changes.filter((c) => c.breaking).map((c) => c.what)).join('; ')}`;
    for (const b of behind) {
      copySystem(versionDir(rootDir, latest, b.part), b.copy);
      if (b.st.confirmed) writeJson(path.join(solutionDir, SYSTEM_PARTS[b.part].lock), { version: latest, digest: partDigest(b.copy) });
    }
    delete state.design_system_kept;
    const rules = behind.find((b) => b.part === 'rules');
    const look = behind.find((b) => b.part === 'look');
    if (rules && rules.st.confirmed && rules.cmp.kind === 'breaking') {
      // Patterns, content rules, the name, the tone or the languages changed:
      // the direction itself must be redone against the new rules.
      rules.st.digest = currentDigest(rootDir, solutionDir, DIRECTION_STAGE);
      const rerun = reopenFrom(ctx, DIRECTION_STAGE, reason, opt.by, { full: true });
      log(state, 'took-version', DIRECTION_STAGE, `${words} (version ${from} to ${latest})`);
      saveState(solutionDir, state);
      checkpoint(ctx, `takes design system version ${latest}`);
      console.log(`${ctx.slug} takes design system version ${latest}. Its patterns, content rules or brand voice changed, so these stages run again, in order: ${rerun.join(' > ')}.`);
      return;
    }
    if (!behind.some((b) => b.st.confirmed)) {
      log(state, 'took-version', SYSTEM_PARTS[behind[0].part].stage, `${words} (version ${from} to ${latest})`);
      saveState(solutionDir, state);
      checkpoint(ctx, `takes design system version ${latest}`);
      console.log(`${ctx.slug} now works on design system version ${latest}. The stage that holds what changed is not confirmed yet, so the Head of Design carries on against it.`);
      return;
    }
    // The rules only gained something: every confirmed stage stands. A
    // change to the look leaves the design direction, tasks, wireframes and
    // the visual design system stage standing, and reruns the solution from
    // the prototype. An addition reruns nothing.
    const last = STAGE_IDS.length - 1;
    if (rules && rules.st.confirmed) reseal(rootDir, solutionDir, state, DIRECTION_STAGE, last);
    const visual = Boolean(look && look.st.confirmed && look.cmp.kind === 'breaking');
    if (look && look.st.confirmed) reseal(rootDir, solutionDir, state, VISUAL_STAGE, visual ? stageIndex(VISUAL_STAGE) : last);
    const proto = state.stages.prototype;
    if (visual && proto.status !== 'pending') proto.reopened = { at: now(), reason, by: opt.by };
    log(state, 'took-version', visual ? VISUAL_STAGE : SYSTEM_PARTS[behind[0].part].stage, `${words} (version ${from} to ${latest}, ${visual ? 'reruns from the prototype' : 'nothing reruns'})`);
    saveState(solutionDir, state);
    checkpoint(ctx, `takes design system version ${latest}`);
    console.log(visual
      ? `${ctx.slug} takes design system version ${latest}. Only the look changed: its design direction, tasks, wireframes and visual design system stage stand, and every stage from the prototype on runs again, in order.`
      : `${ctx.slug} takes design system version ${latest}, which only adds to the version it had. Nothing runs again.`);
  },

  // An existing product, built without the workshop, is recorded as found.
  import({ pos, opt }) {
    const slug = pos[0];
    if (pos[1] === 'undo') {
      const ctx = context(opt, slug);
      const { state, solutionDir, rootDir } = ctx;
      if (!importing(state) && !state.imported) refuse(`${slug} was built by the workshop, not imported. There is no import to take away.`);
      if (state.imported && (state.change || (state.changes || []).length || STAGE_IDS.some((id) => !state.stages[id].confirmed || !state.stages[id].confirmed.as_found))) refuse(`${slug} has been changed since it was imported, so its import can no longer be taken away as a whole: the changes build on it.`);
      if (typeof opt.by !== 'string' || typeof opt.words !== 'string' || !opt.words.trim()) refuse('Taking an import away is the user\'s decision: --by <name> --words "<their reply>".');
      requireHooks(ctx);
      requireUserWords(ctx, opt, null, 'take the import away');
      const projectDir = path.dirname(rootDir);
      let baseline = { files: {} };
      try { baseline = readJson(baselineFile(solutionDir)); } catch { /* nothing recorded: only the solution's folder goes */ }
      const net = netPath(solutionDir);
      const added = net ? listFiles(path.resolve(projectDir, net)).filter((f) => !(path.relative(projectDir, f).split(path.sep).join('/') in (baseline.files || {}))) : [];
      for (const f of added) fs.rmSync(f, { force: true });
      if (net) { try { fs.rmdirSync(path.resolve(projectDir, net)); } catch { /* not empty or not there */ } }
      fs.rmSync(solutionDir, { recursive: true, force: true });
      console.log(`The import of ${slug} is taken away: its folder ${path.basename(rootDir)}/${slug}/ and the ${added.length} safety-net file(s) it added${net ? ` in ${net}/` : ''} are removed. Every other file of the product is as it was${baseline.commit ? ` at commit ${String(baseline.commit).slice(0, 12)}, where the import started` : ''}.`);
      const repo = openRepo(rootDir);
      if (repo && !switchedOff('ATELIER_COMMIT')) {
        const paths = [repo.rel(solutionDir), ...(net ? [net] : [])];
        const known = paths.filter((x) => String(repo.git(['ls-files', '--', x]).stdout || '').trim());
        if (known.length) {
          repo.git(['add', '-A', '--', ...known]);
          const saved = commitAndPush(rootDir, repo, known, `${state.name || slug}: import taken away by ${opt.by}`, `Removed by Atelier at the ${USER_ROLE}'s word: "${opt.words.trim()}".`);
          if (saved.line) console.log(saved.line);
        }
      }
      return;
    }
    if (!slug || !/^[a-z0-9][a-z0-9-]*$/.test(slug) || pos.length > 1) refuse('Usage: import <slug> --name "Product name"   (or: import <slug> undo --by <name> --words "<their reply>"). The slug uses lowercase letters, digits and hyphens.');
    const projectDir = projectFolder(process.cwd());
    const rootDir = workspaceRoot(opt) || path.join(projectDir, ROOT_DIRNAME);
    const files = fingerprints(path.dirname(rootDir), rootDir);
    if (!Object.keys(files).length) refuse('This project holds no product to import. A new product starts with: init <slug> --name "Name"');
    // One product per import, and one import at a time in a project.
    if (markerOf(rootDir)) for (const other of solutions(rootDir)) {
      const st = tryState(path.join(rootDir, other));
      if (st && importing(st)) refuse(`"${other}" is being imported in this project already. One product is imported at a time: finish it, or take it away with: import ${other} undo --by <name> --words "<their reply>"`);
    }
    // The product as it is now must be on record, so that the import can be shown to change nothing.
    let commit = null;
    const inGit = spawnSync('git', ['rev-parse', '--is-inside-work-tree'], { cwd: path.dirname(rootDir), encoding: 'utf8' }).status === 0;
    if (inGit) {
      const git = (args) => spawnSync('git', args, { cwd: path.dirname(rootDir), encoding: 'utf8' });
      const dirty = String(git(['status', '--porcelain', '--', '.', `:(exclude)${path.basename(rootDir)}`]).stdout || '').trim();
      if (dirty) refuse(`The product has work that is not committed (${dirty.split('\n').slice(0, 5).map((l) => l.trim()).join('; ')}${dirty.split('\n').length > 5 ? '; …' : ''}). Commit it first: the import records the commit it starts from, so that everything it adds can be taken away again.`);
      commit = String(git(['rev-parse', '--verify', '-q', 'HEAD']).stdout || '').trim() || null;
    }
    const made = createSolution(opt, slug, 'import');
    fs.mkdirSync(path.join(made.ctx.solutionDir, IMPORT_DIRNAME), { recursive: true });
    writeJson(baselineFile(made.ctx.solutionDir), { commit, at: now(), files });
    checkpoint(made.ctx, 'import started');
    console.log(`Import of "${made.ctx.state.name}" started in ${path.relative(process.cwd(), made.ctx.solutionDir) || made.ctx.solutionDir}.`);
    console.log(`${Object.keys(files).length} file(s) of the product are on record with their fingerprints${commit ? `, at commit ${commit.slice(0, 12)}` : ' (this project is not a git repository: the record is the only proof)'}. From now on no file of the product may change: every step is compared against this record, and the edit guard refuses edits to the product.`);
    made.lines.forEach((l) => console.log(l));
    const eyes = browserNote();
    if (eyes) console.log(`${eyes} Tell the user now.`);
    console.log(`Five steps: ${IMPORT_STEPS.map((x) => x.id).join(' > ')}. To take the import away at any point before the first change: import ${slug} undo --by <name> --words "<their reply>"`);
    console.log(`Next: begin ${slug} survey`);
  },

  // The orchestrator runs the tests itself: the whole product, and with
  // extensions also the core alone and the core with each extension alone.
  prove({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    if (!ctx.state || importing(ctx.state)) refuse('Usage: prove <slug>, while its build is being worked on or audited, or at any time after the user confirmed it.');
    prove(ctx);
  },

  // The setup for a trial run: show it, change it, or make the copy to try.
  run({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    if (!ctx.state) refuse(`Usage: run <slug> [--edition <name|${BASE}>] [--on X-01,X-02] [--off X-03] [--copy] [--json]`);
    const list = (v) => (typeof v === 'string' ? v.split(',').map((x) => x.trim()).filter(Boolean) : []);
    const changing = typeof opt.edition === 'string' || typeof opt.on === 'string' || typeof opt.off === 'string';
    if (changing) {
      const spec = loadSpec(ctx.solutionDir);
      const known = new Set((spec.extensions || []).map((x) => x.id));
      const before = readSetup(ctx);
      let edition = before.edition;
      let extensions = before.extensions;
      if (typeof opt.edition === 'string') {
        edition = opt.edition.trim();
        edition = opt.edition.trim().toLowerCase();
        if (edition !== BASE) {
          const r = readEdition(ctx.solutionDir, edition, spec);
          if (r.problems.length) refuse(`Edition "${edition}" cannot be chosen:\n- ${r.problems.join('\n- ')}\nThe editions: ${[BASE, ...listEditions(ctx.solutionDir)].join(', ')}.`);
          extensions = r.edition.extensions;
        } else extensions = [];
      }
      for (const x of [...list(opt.on), ...list(opt.off)]) if (!known.has(x)) refuse(`"${x}" is not an extension of ${ctx.slug}. Its extensions: ${[...known].join(', ') || 'none'}.`);
      extensions = [...new Set([...extensions, ...list(opt.on)])].filter((x) => !list(opt.off).includes(x)).sort();
      const clash = setProblems(spec, extensions);
      if (clash.length) refuse(`These extensions cannot be tried together like this:\n- ${clash.join('\n- ')}\nNothing was changed.`);
      saveRunFile(ctx, { ...(before.folder ? { folder: before.folder } : {}), edition, extensions, set_at: now() });
      checkpoint(ctx, 'edition to try chosen');
    }
    const setup = readSetup(ctx);
    if (opt.copy) {
      requireBuilt(ctx, 'be tried');
      if (setup.problems.length) refuse(`The setup cannot be tried as it stands:\n- ${setup.problems.join('\n- ')}`);
      const projectDir = path.dirname(ctx.rootDir);
      const named = typeof opt.to === 'string' && opt.to.trim() ? path.resolve(process.cwd(), opt.to.trim()) : setup.folder;
      // The project's own folder already is this setup: nothing to copy.
      if (!named && setup.whole) {
        const plan = loadBuildPlan(ctx.solutionDir) || {};
        const here = { ...setup, choices: undefined, folder: path.relative(process.cwd(), projectDir) || '.', in_place: true, setup_command: plan.setup_command || '', run_command: plan.run_command || '' };
        if (opt.json) { console.log(JSON.stringify(here, null, 2)); return; }
        setupLines(ctx, setup).forEach((l) => console.log(l));
        console.log(`This setup is the whole product with its standard settings, which is what the project's own folder holds (${here.folder}). No copy is needed: it runs directly from there.`);
        console.log(`To try it, in that folder: ${here.setup_command || '(no setup command in the build plan)'} , then ${here.run_command || '(the build plan names no run_command: see the deployment guide)'}`);
        console.log(`Tell the user what they are trying, in these words: ${setup.label}. If they want it in a folder on their computer instead ("run locally") and the project is not there: run ${ctx.slug} --copy --to <that folder>`);
        return;
      }
      const made = makeRunCopy(ctx, setup, named, Boolean(opt.replace));
      if (made.problem) refuse(made.problem);
      const { dest, copy } = made;
      if (named && named !== setup.folder) { saveRunFile(ctx, { folder: named, edition: setup.edition, extensions: setup.extensions, set_at: setup.set_at || now() }); checkpoint(ctx, 'folder for trying chosen'); }
      const result = { ...setup, choices: undefined, folder: named ? dest : (path.relative(process.cwd(), dest) || dest), remembered_folder: Boolean(named), files: copy.files, left_out: copy.leftOut, setup_command: copy.plan.setup_command || '', run_command: copy.plan.run_command || '', tests: null };
      if (!opt['no-tests'] && !runsOff() && String(copy.plan.test_command || '').trim()) {
        const r = runProduct(dest, copy.plan.setup_command, copy.plan.test_command);
        result.tests = { ok: r.ok, line: r.ok ? 'passed' : runLine(r) };
      }
      if (opt.json) { console.log(JSON.stringify(result, null, 2)); return; }
      setupLines(ctx, setup).forEach((l) => console.log(l));
      console.log(`A copy of exactly this setup is in ${result.folder}/ (${copy.files} files${copy.leftOut.length ? `, without ${copy.leftOut.join(', ')}` : ''}). It is for trying only: nobody edits it, and it is made again each time${named ? '. This folder is remembered: it is brought up to date after every confirmed change to the product, and at every run' : ', and it is not saved to git'}.`);
      console.log(result.tests ? (result.tests.ok ? 'Its tests pass in the copy.' : `Its tests FAIL in the copy: ${result.tests.line}\n${COPY_HINT}`) : 'Its tests were not run.');
      console.log(`To try it, in that folder: ${result.tests ? '' : `${result.setup_command || '(no setup command in the build plan)'} , then `}${result.run_command || '(the build plan names no run_command: see the deployment guide)'}`);
      console.log(`Tell the user what they are trying, in these words: ${setup.label}.`);
      return;
    }
    if (opt.json) { console.log(JSON.stringify(setup, null, 2)); return; }
    if (!setup.chosen) console.log(`No edition has been chosen for trying yet, so it is ${BASE_NAME}. Ask the user which edition they want to try.`);
    else console.log('Chosen for trying, and kept until it is changed:');
    setupLines(ctx, setup).forEach((l) => console.log(l));
    console.log('The editions:');
    for (const e of setup.choices.editions) console.log(`  ${e.id}: ${e.id === BASE ? BASE_LINE : `${e.name}${e.for && e.for.length ? `, for ${e.for.join(', ')}` : ''}; ${e.extensions.length ? `extensions ${e.extensions.join(', ')}` : 'no extension'}`}${e.problems && e.problems.length ? ' (needs correcting)' : ''}`);
    if (setup.choices.extensions.length) console.log('The extensions, which an edition includes or not:');
    for (const x of setup.choices.extensions) console.log(`  ${x.id}: ${x.name}. ${x.description}${x.excludes.length ? ` Cannot be used with ${x.excludes.join(', ')}.` : ''}`);
    console.log(`To choose: run ${ctx.slug} --edition <name>. Only if the user asks to try an edition with one extension more or less: add --on X-01 or --off X-02; that is for the trial only and changes no edition. To make the copy to try: run ${ctx.slug} --copy`);
  },

  // The source code of one edition, in a repository or a folder of its own.
  export({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    const usage = `Usage: export <slug> --edition <name|${BASE}>   (shows what would be exported), then the same with --to <the repository or folder the user named>, and --by NAME --words "their reply"`;
    if (!ctx.state) refuse(usage);
    requireBuilt(ctx, 'be exported');
    if (typeof opt.edition !== 'string' || !opt.edition.trim()) refuse(`An export is of one edition, exactly as it is recorded. Ask the user which: ${[BASE, ...listEditions(ctx.solutionDir)].join(', ')}. ${usage}`);
    const setup = readSetup(ctx, opt.edition.trim().toLowerCase());
    const how = typeof opt.to === 'string' && opt.to.trim() ? 'to' : null;
    const standing = setup.edition === BASE || setup.problems.length ? null : editionStanding(ctx, setup.edition);
    const open = firstOpenStage(ctx.rootDir, ctx.solutionDir, ctx.state);
    const projectDir = path.dirname(ctx.rootDir);
    const repo = openRepo(ctx.rootDir);
    const commit = repo ? String(repo.git(['rev-parse', '--short', 'HEAD']).stdout || '').trim() : '';
    // What the Product Manager confirmed for the user leaves the project only
    // once the user has kept it in their own words. In a takeover an export
    // waits for them, unless the message that started it allowed it by name.
    const tk = takeoverStanding(ctx.rootDir).active;
    const allowed = tk ? allowedIn(ctx.rootDir, tk, 'export') : null;
    const pendingKeep = unendorsedStages(ctx.state);
    const held = tk
      ? (allowed ? null : `A takeover is running, and exporting waits for ${tk.by}: neither their choice (${choiceName(tk.choice)}) nor their own words in the message that started it allow an export. Note it for their return: takeover waiting ${ctx.slug} --what export --text "<what is ready to export>"`)
      : pendingKeep.length ? `${pendingKeep.map((id) => phaseName(id)).join('; ')} ${pendingKeep.length > 1 ? 'were' : 'was'} confirmed for the user during a takeover, or taken from a record the orchestrator did not sign, and ${pendingKeep.length > 1 ? 'are' : 'is'} not endorsed yet. Show them what was decided while they were away (takeover report), and record their word on each phase: endorse ${ctx.slug} <stage> --by <name> --words "<their reply>" to keep it, or reopen it.` : null;
    if (!how) {
      // Shown first, every time, so that the user sees exactly what leaves.
      setupLines(ctx, setup).forEach((l) => console.log(l));
      const plan = loadBuildPlan(ctx.solutionDir) || {};
      const holds = setup.problems.length ? null : productFiles(projectDir, ctx.rootDir, plan, setup.off);
      if (holds && holds.secrets.length) console.log(`  NOT EXPORTABLE: ${holds.secrets.length > 1 ? 'these files look' : 'this file looks'} like a secret, and an export would carry ${holds.secrets.length > 1 ? 'them' : 'it'} out of the project:\n${secretLines(holds.secrets).map((l) => `    ${l}`).join('\n')}\n  ${SECRET_HELP}`);
      if (holds) {
        const list = [...new Set([...holds.files, ...['settings_path', 'messages_path'].map((k) => (typeof plan[k] === 'string' ? plan[k].trim() : '')).filter(Boolean)])].sort();
        console.log(`  ${COPY_HOLDS} Nothing else in the project leaves it: not the workshop's own folder (${path.basename(ctx.rootDir)}/), not another product, not a tool's settings.`);
        console.log(`  Files: ${list.length}${holds.leftOut.length ? `, without the folders ${holds.leftOut.join(', ')}` : ''}. Every one of them:`);
        for (const rel of list.slice(0, EXPORT_LIST_MAX)) console.log(`    ${rel}`);
        if (list.length > EXPORT_LIST_MAX) { const by = new Map(); for (const rel of list.slice(EXPORT_LIST_MAX)) { const top = rel.split('/').slice(0, 2).join('/'); by.set(top, (by.get(top) || 0) + 1); } console.log(`    and ${list.length - EXPORT_LIST_MAX} more: ${[...by].map(([dir, n]) => `${n} under ${dir}`).join(', ')}`); }
        for (const d of holds.declared) console.log(`  Looks like a secret and is exported all the same, by the build plan: ${d.rel} (${d.why}). The reason given: ${d.reason}`);
      }
      const last = lastExports(ctx).get(setup.edition);
      console.log(`  Release ${ctx.state.releases || 0} of the product${last ? `; this edition was last exported at release ${last.release} on ${String(last.at).slice(0, 10)} (to the ${last.how} ${last.target})` : '; this edition has not been exported before'}.`);
      console.log('  What an export never holds: the workshop\'s folder (notes, reports, the other editions, their names), local settings files such as .env, logs, databases, the folders of extensions this edition does not include, and the history of this repository.');
      if (standing) console.log(`  NOT EXPORTABLE YET: this edition is ${standing}. Show them what it holds (above), and record their decision: edition ${ctx.slug} ${setup.edition} --by <name> --words "<their reply>"`);
      if (held) console.log(`  NOT EXPORTABLE YET: ${held}`);
      console.log(`  From: ${commit ? `commit ${commit}` : 'the files as they are (no git repository)'}${open ? `. NOT EXPORTABLE YET: ${phaseName(open.id)} is not confirmed, and only a product whose phases are all confirmed is exported` : ', every phase confirmed'}.`);
      ctx.state.export_shown = { digest: setup.digest, turn: readTurn(ctx.rootDir), at: now() };
      saveState(ctx.solutionDir, ctx.state);
      console.log(`Show the user exactly this, in plain words, with the list of files (whole when it is short, by folder with the count when it is long, and whole whenever they ask), ask whether to export it and where to: a repository or a folder they added to the project and name. End your turn. Then: export ${ctx.slug} --edition ${setup.edition} --to <that folder, or the repository's address> --by <name> --words "<their reply>"`);
      return;
    }
    if (setup.problems.length) refuse(`This edition cannot be exported as it stands:\n- ${setup.problems.join('\n- ')}`);
    if (open) refuse(`${phaseName(open.id)} (stage "${open.id}") is not confirmed. Only a product whose phases are all confirmed is exported: what leaves the project is what the user confirmed.`);
    if (standing) refuse(`Edition "${setup.edition}" is ${standing}. What a client gets is the user's decision: show them what the edition holds and record it with: edition ${ctx.slug} ${setup.edition} --by <name> --words "<their reply>"`);
    if (held) refuse(held);
    const shown = ctx.state.export_shown;
    if (!shown || shown.digest !== setup.digest) refuse(`The user has not been shown this edition yet${shown ? ' (another one was shown, or it changed since)' : ''}. Run: export ${ctx.slug} --edition ${setup.edition} , show them what it prints, and ask.`);
    if (allowed) { opt.by = `${LEAD_ROLE} for ${tk.by}`; opt.words = allowed.words; }
    if (typeof opt.by !== 'string' || typeof opt.words !== 'string' || !opt.words.trim()) refuse('Exporting is the user\'s decision: --by <name> --words "<their reply>".');
    requireHooks(ctx);
    if (!allowed) requireUserWords(ctx, opt, shown.turn, 'export it', shown.at);
    if (runsOff()) refuse('An export is tested before it leaves, and runs are switched off here (ATELIER_RUN).');
    const marker = { product: ctx.slug, name: ctx.state.name || ctx.slug, edition: setup.edition, edition_name: setup.edition_name, extensions: setup.extensions, settings: setup.settings, release: ctx.state.releases || 0, source_commit: commit || null, exported_at: now() };
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-export-'));
    try {
      // Refused before anything is written, when the repository cannot take it.
      { const t = targetProblem({ target: opt.to.trim(), projectDir, product: ctx.slug, edition: setup.edition, release: marker.release }); if (t.problem) refuse(t.problem); }
      const tested = path.join(tmp, 'tested');
      const copy = copySetup(ctx, setup, tested, null);
      const r = runProduct(tested, copy.plan.setup_command, copy.plan.test_command);
      if (!r.ok) refuse(`The tests fail in a copy of exactly this edition, so it is not exported: ${runLine(r)}\n${COPY_HINT}`);
      // What leaves is a fresh copy: nothing a test run left behind goes with it.
      const clean = path.join(tmp, 'clean');
      copySetup(ctx, setup, clean, marker);
      const record = { at: marker.exported_at, by: opt.by, words: opt.words.trim(), edition: setup.edition, extensions: setup.extensions, release: marker.release, source_commit: commit || null, files: copy.files, how };
      const d = deliver({ target: opt.to.trim(), projectDir, source: clean, product: ctx.slug, edition: setup.edition, release: marker.release, title: `${marker.name}, ${setup.label}, release ${marker.release}${commit ? ` (from ${commit})` : ''}` });
      if (!d.ok) refuse(d.line);
      console.log(`${setup.label}, release ${marker.release}, tests passed in a copy. ${d.line}`);
      if (d.same) return;
      Object.assign(record, { how: d.kind, target: opt.to.trim(), sha: d.sha || null, pushed: Boolean(d.pushed) });
      const file = path.join(ctx.solutionDir, EXPORTS_FILE);
      let all = [];
      try { all = readJson(file); } catch { /* the first export */ }
      writeJson(file, [...(Array.isArray(all) ? all : []), record]);
      delete ctx.state.export_shown;
      log(ctx.state, 'exported', 'build', `${opt.by}: ${setup.label}, to the ${d.kind} ${opt.to.trim()}`);
      if (allowed) takeoverEntry(ctx.rootDir, { kind: 'done', slug: ctx.slug, stage: 'build', text: `Exported ${setup.label}, release ${marker.release}, to the ${d.kind} ${opt.to.trim()}`, why: `Allowed by ${allowed.by_choice ? `their choice of ${allowed.words}` : 'name'} in the message that started the takeover: "${allowed.words}"` });
      saveState(ctx.solutionDir, ctx.state);
      checkpoint(ctx, 'export recorded');
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  },

  // An edition as its file stands now, on the user's word.
  edition({ pos, opt }) {
    const ctx = context(opt, pos[0]);
    const id = String(pos[1] || '').toLowerCase();
    if (!ctx.state || !id) refuse('Usage: edition <slug> <name> --by NAME --words "their reply"   (records the edition as its file stands, on the user\'s word)');
    if (id === BASE) refuse(`"${BASE_NAME}" is the core alone, in every product. It has no file and nothing to decide.`);
    const r = readEdition(ctx.solutionDir, id, loadSpec(ctx.solutionDir));
    if (r.problems.length) refuse(`Edition "${id}" cannot be recorded as it stands:\n- ${r.problems.join('\n- ')}`);
    if (editionAgreed(ctx, id)) { console.log(`Edition "${r.edition.name}" is already recorded as it stands, on ${ctx.state.editions[id].by}'s word.`); return; }
    const stand = forUser(ctx, opt, `decide what edition "${id}" holds for the user`);
    if (stand) { opt.by = stand.by; opt.words = `(decided for ${stand.tk.by} during takeover ${stand.tk.n}: ${stand.why})`; takeoverEntry(ctx.rootDir, { kind: 'choice', slug: ctx.slug, stage: 'build', text: `Edition "${r.edition.name}" holds: ${r.edition.extensions.join(', ') || 'no extension'}; ${Object.keys(r.edition.settings).length} setting(s) of its own`, why: stand.why }); }
    if (typeof opt.by !== 'string' || typeof opt.words !== 'string' || !opt.words.trim()) refuse('What an edition holds is the user\'s decision: --by <name> --words "<their reply>" (or --message <number>).');
    requireHooks(ctx);
    const quoted = stand ? { turn: stand.tk.turn } : requireUserWords(ctx, opt, null, 'decide what this edition holds', (() => { try { return fs.statSync(editionFile(ctx.solutionDir, id)).mtime.toISOString(); } catch { return null; } })());
    ctx.state.editions = { ...(ctx.state.editions || {}), [id]: { digest: editionDigest(ctx.solutionDir, id), by: opt.by, words: opt.words.trim(), at: now(), ...(quoted ? { message_turn: quoted.turn } : { unchecked: true }) } };
    log(ctx.state, 'edition', 'build', `${opt.by}: "${opt.words.trim().slice(0, 300)}" (${id}: ${r.edition.extensions.join(', ') || 'no extension'}; ${Object.keys(r.edition.settings).length} setting(s) of its own)`);
    saveState(ctx.solutionDir, ctx.state);
    checkpoint(ctx, `edition ${id} recorded on the user's word`);
    const build = ctx.state.stages.build;
    const built = build && build.status === 'confirmed' && stageValidity(ctx.rootDir, ctx.solutionDir, ctx.state, stageIndex('build')).valid;
    console.log(`Edition "${r.edition.name}" is recorded as it stands: ${r.edition.extensions.length ? `extensions ${r.edition.extensions.join(', ')}` : 'no extension'}, ${Object.keys(r.edition.settings).length} setting(s) of its own. ${built ? `It has not been tested yet. Run now: prove ${ctx.slug}` : 'It is tested with the build: the orchestrator runs every edition in a copy of its own before the build can be confirmed.'}`);
  },
};
