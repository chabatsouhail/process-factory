// The design system across products: drafts, versions and pins. And the build
// plan, read and checked.
import fs from 'node:fs';
import path from 'node:path';
import * as D from '../design.mjs';
import { extensionFolders } from '../editions.mjs';
import {
  asTyped, brandKeys, chainOf, comparePart, compareSystems, currentDigest, DESIGN_SYSTEM_DIRNAME, designSystemDir, digestPaths, DIRECTION_STAGE, exists,
  findQuoted, findWhole, importing, INTERFACE_FILE, interfaceAnswers, isInside, isRuntimeFile, latestVersion, loadBuildPlan, messagesAfter, netPath,
  PART_NAMES, partDigest, partDir, partOfStage, partPinHolds, plainWords, publishedVersions, readJson, readManifest, readMessages, readPartLock,
  readSystemIndex, readTurn, readWorkspace, STAGE_IDS, stageIndex, SYSTEM_INDEX, SYSTEM_PARTS, TOOL_DIRS, trustedMessages, versionDir, VERSIONS_DIRNAME,
  VISUAL_STAGE, writeJson,
} from '../lib.mjs';
import { extensionOwners, specIds } from '../spec.mjs';
import { MIN_REASON_CHARS, SOLUTION_TOKENS, now, refuse, tryState } from './core.mjs';
import { placesOf, planInterface } from './handin.mjs';
import { DESIGN_SYSTEM_TEMPLATE } from './next.mjs';
import { loadSpec, solutions, wordsAreTheirs } from './record.mjs';
import { countGaps, formatGaps, languageProblems, loadMessages, short, traceReport } from './rerun.mjs';
import { sealFiles } from './saving.mjs';
import { conforms, readAsOf, solutionModel, stepsProblems, writeDesignGenerated } from './system.mjs';

// ---------- the design system: drafts, versions, pins ----------

export function copySystem(from, to) {
  fs.rmSync(to, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.cpSync(from, to, { recursive: true });
}
export function writeTemplate(dir, part) {
  fs.rmSync(dir, { recursive: true, force: true });
  for (const [rel, content] of Object.entries(DESIGN_SYSTEM_TEMPLATE[part])) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), content);
  }
}
// Every solution works on its own copy of each part of the design system.
// The stage that owns a part starts from the latest published version of it,
// or from an empty template when nothing is published yet. A copy that is
// still exactly the version the solution pinned moves up by itself to a newer
// version that only adds to it.
export function seedPart(ctx, part) {
  const { rootDir, solutionDir } = ctx;
  const P = SYSTEM_PARTS[part];
  const copy = partDir(solutionDir, part);
  const latest = latestVersion(rootDir);
  if (!exists(path.join(copy, P.manifest))) {
    const from = latest ? versionDir(rootDir, latest, part) : null;
    if (from && exists(path.join(from, P.manifest))) copySystem(from, copy);
    else writeTemplate(copy, part);
    ctx.state.system_base = { ...(ctx.state.system_base || {}), [part]: from ? latest : 0 };
    const made = readManifest(copy, part);
    if (made && Number.isInteger(made.version) && made.version >= 1) return `${ctx.slug} starts from published version ${latest} of the design system's ${P.holds}, copied to ${P.dir}/.`;
    return part === 'rules'
      ? `No design system is published in this workspace yet. Its empty rules are in ${P.dir}/: this design direction builds version 1.`
      : `The design system of this workspace has no look yet. An empty one is in ${P.dir}/: this stage builds it, for the components the wireframes use, as version ${latest + 1}.`;
  }
  const lock = readPartLock(solutionDir, part);
  if (lock && latest > lock.version && partDigest(copy) === lock.digest) {
    const cmp = comparePart(part, copy, versionDir(rootDir, latest, part));
    if (cmp.kind === 'additive') {
      copySystem(versionDir(rootDir, latest, part), copy);
      ctx.state.system_base = { ...(ctx.state.system_base || {}), [part]: latest };
      return `${ctx.slug} moved from version ${lock.version} to version ${latest} of the design system's ${P.holds}, which only adds to it.`;
    }
    const kept = ctx.state.design_system_kept;
    if (cmp.kind === 'breaking' && !(kept && kept.version === latest)) return `Note: design system version ${latest} is published and changes things ${ctx.slug} was designed against. The user decides between "take-version" and "keep-pin" before this stage can be submitted.`;
  }
  return '';
}
// Does a file the user wrote hold a brand value? One word of the value that
// carries meaning (three characters or more) must stand in it.
export function sourceHolds(file, value) {
  // The value itself, as written, must stand in the user's file: one word of
  // it found somewhere proves nothing.
  const wanted = plainWords(String(value ?? ''));
  if (!wanted) return true;
  let hay = '';
  try { hay = ` ${plainWords(fs.readFileSync(file, 'utf8'))} `; } catch { return false; }
  return hay.includes(` ${wanted} `);
}
// The gates every part of the design system passes before its stage is
// submitted: all its files, brand facts that come from the user, and a
// version number that is honest about what changed. Adds to `problems` and
// returns the pin and whether the part will be published.
export function validatePart(ctx, part, problems) {
  const { rootDir, solutionDir } = ctx;
  const P = SYSTEM_PARTS[part];
  const copy = partDir(solutionDir, part);
  // The preview page of the look is asked of a product whose look opens in
  // a browser. Another form names its own file to open (requiredFiles).
  const visual = part === 'look' ? interfaceAnswers(solutionDir).phases[VISUAL_STAGE] : null;
  const asked = P.files.filter((f) => !(visual && !visual.html && f === 'preview/index.html'));
  for (const f of asked) if (!exists(path.join(copy, f))) problems.push(`${P.dir}/${f} is missing.`);
  for (const f of P.files.filter((x) => x.endsWith('.json'))) {
    if (exists(path.join(copy, f))) { try { readJson(path.join(copy, f)); } catch (e) { problems.push(`${P.dir}/${f} is not valid JSON: ${e.message}`); } }
  }
  // A part that differs from every published version becomes the next one.
  // The orchestrator numbers it and writes its changelog line from what the
  // comparison finds: nobody has to get a number right.
  const latest = latestVersion(rootDir);
  const matches = () => publishedVersions(rootDir).filter((n) => partDigest(versionDir(rootDir, n, part)) === partDigest(copy)).pop();
  let sys = readManifest(copy, part);
  if (sys && matches() === undefined) {
    const next = latest + 1;
    const base = (ctx.state.system_base || {})[part] ?? Math.min(Number.isInteger(sys.version) ? sys.version : 0, latest);
    const cmp = latest ? comparePart(part, versionDir(rootDir, latest, part), copy) : { kind: 'first', changes: [] };
    const index = readSystemIndex(rootDir).versions.find((v) => v.version === latest);
    if (latest > base && cmp.kind === 'breaking') problems.push(`Design system version ${latest} was published${index && index.solution ? ` by "${index.solution}"` : ''} after this draft was started on version ${base}, and the draft changes or removes things of it: ${short(cmp.changes.filter((c) => c.breaking).map((c) => c.what), 6)}. The Head of Design brings its changes onto ${DESIGN_SYSTEM_DIRNAME}/${VERSIONS_DIRNAME}/v${latest}/${part}/ first.`);
    const before = latest ? readManifest(versionDir(rootDir, latest, part), part) : null;
    const summary = latest ? (short(cmp.changes.map((c) => c.what), 6) || 'nothing the comparison reads') : 'the first version';
    const changelog = [...(before && Array.isArray(before.changelog) ? before.changelog : []).filter((c) => c && c.version <= latest), { version: next, solution: ctx.slug, summary }];
    if (sys.version !== next || JSON.stringify(sys.changelog) !== JSON.stringify(changelog)) { sys = { ...sys, version: next, changelog }; writeJson(path.join(copy, P.manifest), sys); }
  }
  if (sys) {
    const brand = sys.brand && typeof sys.brand === 'object' ? sys.brand : {};
    // The rules carry a name and a tone. The look carries what makes this
    // product recognisable, named by the product itself: at least one fact.
    const keys = brandKeys(part, sys);
    if (P.ownBrand && !keys.length) problems.push(`${P.manifest} names nothing that makes this product recognisable. Under "brand", name each thing a person would recognise it by (${P.brand.join(', ')} are where most products start; a sound, a way of writing a prompt or a layout of a report are others), each with its value and where the user said it.`);
    for (const key of keys) {
      const fact = brand[key];
      // A brand fact this product's interface has no place for says so, with
      // the reason. Only a product that is not drawn as screens may: screens
      // show all of them.
      if (visual && !visual.html && fact && typeof fact === 'object' && !String(fact.value ?? '').trim() && String(fact.not_used || '').trim().length >= MIN_REASON_CHARS) continue;
      if (!fact || typeof fact !== 'object' || !String(fact.value ?? '').trim()) { problems.push(`Brand fact "${key}" has no value in ${P.manifest}. Brand facts come from the user; if they have none, propose one as an assumption and get their yes.`); continue; }
      const source = String(fact.source || '').trim();
      const abs = path.resolve(rootDir, source || '.');
      const usersFile = Boolean(source) && isInside(rootDir, abs) && exists(abs) && fs.statSync(abs).isFile()
        && (abs === path.join(rootDir, 'profile.md') || path.relative(rootDir, abs).split(path.sep).includes('notes'));
      if (source === 'assumption') {
        if (!String(fact.confirmed_words || '').trim()) problems.push(`ASK USER brand ${key}: "${fact.value}" is an assumption the user has not confirmed in their own words.`);
        else if (!wordsAreTheirs(ctx, fact.confirmed_words)) problems.push(`ASK USER brand ${key}: the words recorded as the user's confirmation ("${String(fact.confirmed_words).trim().slice(0, 120)}") are not in anything they wrote. Record their reply word for word, or ask them.`);
      } else if (!usersFile) {
        problems.push(`Brand fact "${key}" names no source the user wrote ("${source}"). Use "profile.md", a notes file such as "<slug>/notes/01-....md", or "assumption" with confirmed_words.`);
      } else if (!sourceHolds(abs, fact.value)) {
        problems.push(`Brand fact "${key}" ("${String(fact.value).slice(0, 80)}") is not in ${source} as written. A brand fact is the user's: their words go in the profile or the notes first, and the value is taken from there word for word. If they gave none, propose the value as an "assumption" and get their yes.`);
      }
    }
  }
  const digest = partDigest(copy);
  const match = matches();
  let pin = null;
  let publish = false;
  if (match !== undefined) {
    pin = { version: match, digest };
    if (match < latest) {
      const cmp = comparePart(part, copy, versionDir(rootDir, latest, part));
      const kept = ctx.state.design_system_kept;
      if (cmp.kind === 'breaking' && !(kept && kept.version === latest)) problems.push(`ASK USER design system: ${ctx.slug} is on version ${match}, and version ${latest} changes things it was designed against. The user decides: "take-version ${ctx.slug}" or "keep-pin ${ctx.slug}", each with --by and --words.`);
    }
  } else if (sys) {
    pin = { version: latest + 1, digest };
    publish = true;
  }
  return { pin, publish, latest };
}
// The gates of the design direction: the rules of the design system, and a
// catalog entry for every rule that can refuse and every exception.
export function validateDirection(ctx) {
  const { solutionDir } = ctx;
  const problems = stepsProblems(ctx, DIRECTION_STAGE);
  const result = validatePart(ctx, 'rules', problems);
  const catalog = loadMessages(solutionDir);
  problems.push(...catalog.problems);
  problems.push(...interfaceAnswers(solutionDir).problems);
  const spec = loadSpec(solutionDir);
  if (!String((spec.technology || {}).ui_language || '').trim()) problems.push('ASK USER interface language: the spec names no interface language, so the languages of the message catalog have no source.');
  for (const p of languageProblems((spec.technology || {}).ui_language, catalog.languages)) problems.push(`${p} The languages of design/direction/messages.json are the ones the user named: no more and no other. If the user wants another, that is a change to the spec.`);
  const known = new Set(Object.values(specIds(spec)).flat());
  for (const m of catalog.messages) for (const id of m.covers) if (!known.has(id)) problems.push(`Message ${m.id} covers unknown id "${id}".`);
  const group = traceReport(ctx).gaps[DIRECTION_STAGE];
  if (countGaps(group)) problems.push(`Every system rule that can refuse an action, and every exception, needs its message in messages.json:\n${formatGaps(group)}`);
  if (problems.length) refuse(`The design direction is not ready:\n- ${problems.join('\n- ')}`);
  return result;
}
// The gates of the visual design system: the look of the design system, with
// brand facts that come from the user, and the solution's own tokens if any.
export function validateVisual(ctx) {
  const { solutionDir } = ctx;
  const problems = [];
  // A product whose presentation question does not apply has no look of its
  // own: nothing is pinned and nothing is published for it.
  if (!interfaceAnswers(solutionDir).phases[VISUAL_STAGE].applies) return null;
  problems.push(...stepsProblems(ctx, VISUAL_STAGE));
  if (exists(path.join(solutionDir, SOLUTION_TOKENS))) problems.push(`${SOLUTION_TOKENS} holds tokens of this solution's own. A token this product needs is a token of the design system: the Head of Design adds it to ${D.TOKENS_FILE} and takes this file away.`);
  problems.push(...D.readExceptions(solutionDir, loadSpec(solutionDir)).problems);
  // What code makes from the model is written before the look is fingerprinted.
  if (!problems.length) writeDesignGenerated(ctx);
  const result = validatePart(ctx, 'look', problems);
  if (problems.length) refuse(`The visual design system is not ready:\n- ${problems.join('\n- ')}`);
  return result;
}
// A stage that will publish a new version was drafted on top of the version
// that was the latest when it was submitted. If another solution published
// in between, the draft must be brought onto that version first.
export function requireSystemBase(ctx, stageId) {
  const part = partOfStage(stageId);
  if (!part) return;
  const pending = ctx.state.stages[stageId].system;
  if (!pending || !pending.publish) return;
  const latest = latestVersion(ctx.rootDir);
  if (latest !== pending.base) refuse(`Design system version ${latest} was published while stage "${stageId}" of ${ctx.slug} was in audit. Run begin, have the Head of Design bring its changes onto ${DESIGN_SYSTEM_DIRNAME}/${VERSIONS_DIRNAME}/v${latest}/${part}/ as version ${latest + 1}, and submit again so every auditor sees it.`);
}
export const versionDigest = (rootDir, n) => digestPaths(versionDir(rootDir, n), ['.']);
// Publishes a solution's changed part of the design system as the next
// version. The other part is carried over from the version before. Only the
// orchestrator writes to the published versions, and only here: when the
// user confirms the stage that changed the part.
export function publishSystem(ctx, part, by) {
  const { rootDir, solutionDir } = ctx;
  const latest = latestVersion(rootDir);
  const version = latest + 1;
  const dest = versionDir(rootDir, version);
  fs.rmSync(dest, { recursive: true, force: true });
  for (const p of PART_NAMES) {
    const to = path.join(dest, p);
    if (p === part) copySystem(partDir(solutionDir, p), to);
    else if (latest && exists(path.join(versionDir(rootDir, latest, p), SYSTEM_PARTS[p].manifest))) copySystem(versionDir(rootDir, latest, p), to);
    else writeTemplate(to, p);
  }
  const cmp = latest ? compareSystems(versionDir(rootDir, latest), dest) : { kind: 'first', scope: null, changes: [] };
  if (cmp.kind === 'same') cmp.kind = 'additive';
  const sys = readManifest(path.join(dest, part), part) || {};
  const line = (Array.isArray(sys.changelog) ? sys.changelog : []).find((c) => c && c.version === version);
  const index = readSystemIndex(rootDir);
  index.versions.push({ version, part, digest: versionDigest(rootDir, version), solution: ctx.slug, confirmed_by: by, at: now(), turn: readTurn(rootDir), kind: cmp.kind, scope: cmp.kind === 'breaking' ? cmp.scope : null, summary: line ? String(line.summary || '') : '', changes: cmp.changes.map((c) => c.what) });
  writeJson(path.join(designSystemDir(rootDir), SYSTEM_INDEX), index);
  const asked = solutions(rootDir).filter((slug) => {
    if (slug === ctx.slug) return false;
    const dir = path.join(rootDir, slug);
    const st = tryState(dir);
    return st && PART_NAMES.some((p) => st.stages[SYSTEM_PARTS[p].stage].confirmed && !partPinHolds(rootDir, dir, st, p));
  });
  return { version, kind: cmp.kind, asked };
}
// The files of a confirmed stage were changed by the orchestrator itself (a
// newer design system copied in, or a layout brought up to date). Bind the
// stage to its files again, and carry the confirmed stages after it, up to
// `lastIdx`, onto the new chain: their own files did not change and do not
// depend on what did.
export function reseal(rootDir, solutionDir, state, stageId, lastIdx) {
  const dirIdx = stageIndex(stageId);
  const d = state.stages[stageId];
  if (!d.confirmed) return;
  let oldChain = chainOf(state, dirIdx);
  const digest = currentDigest(rootDir, solutionDir, stageId);
  d.digest = digest;
  d.confirmed.digest = digest;
  sealFiles(rootDir, solutionDir, stageId);
  for (let i = dirIdx + 1; i < STAGE_IDS.length; i++) {
    const st = state.stages[STAGE_IDS[i]];
    const carried = i <= lastIdx && st.status === 'confirmed' && st.confirmed && st.confirmed.base === oldChain;
    if (carried) {
      const next = chainOf(state, i);
      st.confirmed.base = chainOf(state, i - 1);
      st.base = st.confirmed.base;
      oldChain = next;
      continue;
    }
    // The first stage that is not carried: work in audit or waiting for the
    // user stays valid if it sits right after a carried stage.
    if (i <= lastIdx && (st.status === 'submitted' || st.status === 'ready') && st.base === oldChain) { st.base = chainOf(state, i - 1); lastIdx = i; }
    for (let k = Math.max(i, lastIdx + 1); k < STAGE_IDS.length; k++) {
      const later = state.stages[STAGE_IDS[k]];
      if (['in_progress', 'submitted', 'ready'].includes(later.status)) { later.status = 'stale'; later.audits = []; later.carry = null; later.ready_turn = null; }
    }
    break;
  }
}
// Adopting or keeping a design system version is the user's decision. They
// must have written since that version was published.
// The words recorded for a decision must be words the user wrote, in a
// message of theirs that came after the thing they decide on. This proves
// the words are theirs and recent. It cannot prove what they mean: that
// stays with the lead, and the words are kept so anyone can read them.
// The message counter, or null when the hooks never ran in this workspace.
// A workspace where they did run cannot go without it: a counter or a record
// that disappeared is refused, and comes back with the user's next message.
// Where no hook runs at all, nothing the user wrote is on record, and
// nothing is recorded in their name: the workshop does not take anyone's word
// for what they said. Only the user can switch that check off for a project
// ("unchecked on"), and every confirmation recorded without it says so.
export const unchecked = (ctx) => Boolean(readWorkspace(ctx.rootDir).unchecked);
export function requireHooks(ctx) {
  const turn = readTurn(ctx.rootDir);
  if (turn !== null) { if (ctx.state) ctx.state.hooks_seen = true; return turn; }
  if ((ctx.state && ctx.state.hooks_seen) || readMessages(ctx.rootDir) !== null) refuse(`The count of the user's messages (${path.basename(ctx.rootDir)}/.turn) is missing, though the hooks ran in this workspace before. Nothing can be recorded in the user's name without it. Tell the user and end your turn: their next message brings it back.`);
  if (unchecked(ctx)) return null;
  refuse(`Nothing can be recorded in the user's name here: no message of theirs is on record, because the plugin's hooks have not run in this workspace. Their words cannot be checked, so the workshop does not record them. Tell the user where things stand and end your turn: when the hooks run, their next message is on record and this command goes through. If it is refused again after they have written, the hooks do not run in this place (the plugin is not installed or enabled for this session). Tell them that plainly. Only if they then decide, in their own words, to go on without the check: unchecked on. Every confirmation recorded that way is marked "not checked".`);
}
// `opt` holds the words as the command gave them. Once found, they are replaced
// by the user's own, copied out of their message: what is recorded in their
// name is never what someone typed again.
export function requireUserWords(ctx, opt, afterTurn, verb, afterAt) {
  const words = opt.words;
  const turn = readTurn(ctx.rootDir);
  if (turn === null) return null; // the user switched the check off for this project (requireHooks let it through)
  const trusted = trustedMessages(ctx.rootDir);
  if (trusted === null) refuse(`No message of the user is on record in this workspace, so nothing can be recorded in their name. Tell them where things stand and end your turn: their next message is kept.`);
  if (trusted.problem) refuse(`The record of the user's messages is signed, and the key that checks it is not on this machine, so none of it can be trusted. Tell the user where things stand and end your turn: their next message is signed with a new key.`);
  const messages = trusted.messages;
  const found = findWhole(messages, words, afterTurn, afterAt);
  if (found) { opt.words = (asTyped(found.text, words) || words).trim().replace(/\s+/g, ' '); return found; }
  const part = findQuoted(messages, words, afterTurn, afterAt);
  if (part) refuse(`"${String(words).trim().slice(0, 120)}" is a piece cut out of what the user wrote (message ${part.turn}: "${part.text.trim().replace(/\s+/g, ' ').slice(0, 300)}"). A decision is quoted whole: one or more whole sentences or lines of their message, or the whole message with --message ${part.turn}. If the whole sentence does not give the decision, ask them and end your turn.`);
  const recent = messagesAfter(messages, afterTurn, afterAt);
  const last = recent[recent.length - 1];
  const shown = last && last.text.trim() ? ` Their latest message reads: "${last.text.trim().replace(/\s+/g, ' ').slice(0, 300)}".` : ' No message of theirs with words is on record since then.';
  refuse(`--words must quote the user's own message, word for word, and "${String(words).trim().slice(0, 120)}" is not in anything they wrote since they could ${verb}.${shown} Quote the part of their reply that gives the decision. If their reply does not give it, ask them and end your turn.`);
}
export function requireUserWrote(ctx, latest, verb, opt) {
  const entry = readSystemIndex(ctx.rootDir).versions.find((v) => v.version === latest);
  const turn = readTurn(ctx.rootDir);
  if (entry && Number.isFinite(entry.turn) && turn !== null && turn <= entry.turn) refuse(`The user has not written since design system version ${latest} was published. Tell them in plain words what changed, end your turn, and ${verb} only with their own reply. Never decide it on their behalf.`);
  if (opt.words !== undefined) requireUserWords(ctx, opt, entry && Number.isFinite(entry.turn) ? entry.turn : null, verb, entry && Number.isFinite(entry.turn) ? entry.at : null);
}
// The ids an imported product already realizes, recorded as found: what the
// slices marked as_found cover.
export function asFoundIds(solutionDir) {
  const plan = loadBuildPlan(solutionDir) || {};
  return [...new Set((Array.isArray(plan.slices) ? plan.slices : []).filter((x) => x && x.as_found).flatMap((x) => (Array.isArray(x.covers) ? x.covers : [])))];
}
// Which of the workshop's standards a build plan must name. A product built
// here names them all. A product that was imported is brought to them where a
// change touches it: a standard counts once the plan names it, or once the
// design it is generated from exists.
export function planStandards(ctx, plan) {
  const found = Boolean(ctx.state.imported) || importing(ctx.state);
  const named = (k) => typeof plan[k] === 'string' && Boolean(plan[k].trim());
  const has = (rel) => exists(path.join(ctx.solutionDir, rel));
  let settings = 0;
  try { settings = (loadSpec(ctx.solutionDir).config || []).length; } catch { /* no spec yet */ }
  return {
    settings: named('settings_path') || (!found && settings > 0),
    guide: !found || named('deploy_guide'),
    // The code takes its look from a generated tokens file when the product
    // is drawn as pages that open in a browser. Another form may name one.
    tokens: named('tokens_path') || (interfaceAnswers(ctx.solutionDir).phases.prototype.html && (found ? has(`${SYSTEM_PARTS.look.dir}/look.json`) : true)),
    release: !found,
    messages: found ? named('messages_path') || has('design/direction/messages.json') : true,
  };
}
export function requireStandards(ctx) {
  const plan = loadBuildPlan(ctx.solutionDir) || {};
  const needs = planStandards(ctx, plan);
  const lacking = [['tokens', 'tokens_path'], ['messages', 'messages_path'], ['settings', 'settings_path']].filter(([k, key]) => needs[k] && !(typeof plan[key] === 'string' && plan[key].trim())).map(([, key]) => key);
  if (lacking.length) refuse(`The confirmed build plan names no ${lacking.join(' and no ')}. The orchestrator generates the design tokens, the message wording and the settings into the code from those paths. Reopen the architecture to add ${lacking.length > 1 ? 'them' : 'it'}: reopen ${ctx.slug} architecture --reason "name ${lacking.join(', ')} in the build plan"`);
}
// What is wrong with the build plan, as a list. Empty when it is ready.
export function buildPlanProblems(ctx) {
  const { rootDir, solutionDir } = ctx;
  const file = path.join(solutionDir, 'architecture', 'build-plan.json');
  let plan;
  try { plan = readJson(file); } catch (e) { refuse(`architecture/build-plan.json is not valid JSON: ${e.message}`); }
  if (!plan || typeof plan !== 'object' || Array.isArray(plan)) refuse('architecture/build-plan.json must be a JSON object.');
  const problems = [];
  if (plan.slices !== undefined && !Array.isArray(plan.slices)) { problems.push('"slices" must be a list.'); plan.slices = []; }
  if (plan.not_in_code !== undefined && !Array.isArray(plan.not_in_code)) { problems.push('"not_in_code" must be a list.'); plan.not_in_code = []; }
  if (plan.ignore_paths !== undefined && (!Array.isArray(plan.ignore_paths) || plan.ignore_paths.some((x) => typeof x !== 'string'))) { problems.push('"ignore_paths" must be a list of paths.'); plan.ignore_paths = []; }
  const projectDir = path.dirname(rootDir);
  const checkPaths = (key, needed) => {
    const list = plan[key];
    if (!Array.isArray(list) || (needed && !list.length)) { problems.push(`"${key}" must be a list of folders${needed ? ' with at least one entry' : ''}.`); return; }
    for (const p of list) {
      const abs = path.resolve(projectDir, String(p));
      if (typeof p !== 'string' || !p.trim() || abs === projectDir || !isInside(projectDir, abs)) problems.push(`"${key}" entry "${p}" must be a folder inside the project, not the project root.`);
      else if (isInside(rootDir, abs)) problems.push(`"${key}" entry "${p}" is inside the workshop workspace. Code lives in the project, outside ${path.basename(rootDir)}/.`);
      else if (path.relative(projectDir, abs).split(path.sep).some((seg) => TOOL_DIRS.has(seg))) problems.push(`"${key}" entry "${p}" lies in a folder that belongs to a tool (${path.relative(projectDir, abs).split(path.sep).find((seg) => TOOL_DIRS.has(seg))}), which holds what the tool put there, never the product's own code.`);
    }
  };
  checkPaths('code_paths', true);
  checkPaths('test_paths', true);
  // Single files outside the code and test folders that the product needs to
  // be set up, tested or deployed: a package file at the top of the project,
  // a container file, a pipeline file. They are locked, audited, saved and
  // copied with the build. Nothing else outside the folders ever is.
  const pathDirs = ['code_paths', 'test_paths'].flatMap((k) => (Array.isArray(plan[k]) ? plan[k] : [])).filter((p) => typeof p === 'string' && p.trim()).map((p) => path.resolve(projectDir, p));
  if (plan.project_files !== undefined && !Array.isArray(plan.project_files)) { problems.push('"project_files" must be a list of single files, for example ["package.json", "Dockerfile"].'); plan.project_files = []; }
  for (const p of plan.project_files || []) {
    const abs = path.resolve(projectDir, String(p));
    const rel = path.relative(projectDir, abs).split(path.sep);
    if (typeof p !== 'string' || !p.trim() || abs === projectDir || !isInside(projectDir, abs)) problems.push(`"project_files" entry "${p}" must be a file inside the project.`);
    else if (isInside(rootDir, abs)) problems.push(`"project_files" entry "${p}" is inside the workshop workspace. The workshop's own folder is never part of a product.`);
    else if (rel.includes('.git') || rel.includes('node_modules')) problems.push(`"project_files" entry "${p}" lies in a folder that is never part of a product.`);
    else if (pathDirs.some((dir) => isInside(dir, abs))) problems.push(`"project_files" entry "${p}" already lies inside the code or test folders. List only files outside them.`);
    else if (exists(abs) && fs.statSync(abs).isDirectory()) problems.push(`"project_files" entry "${p}" is a folder. A folder of code or tests goes under code_paths or test_paths; "project_files" names single files, so that nothing rides along unseen.`);
    else if (isRuntimeFile(abs)) problems.push(`"project_files" entry "${p}" is a local settings file, a log or a database. Those are never part of what is built: name its documented example instead (for example ".env.example").`);
  }
  if (plan.not_secrets !== undefined && !Array.isArray(plan.not_secrets)) { problems.push('"not_secrets" must be a list: { "path": "<a file of the product>", "reason": "<why it holds no secret>" }.'); plan.not_secrets = []; }
  for (const x of plan.not_secrets || []) {
    if (!x || typeof x !== 'object' || typeof x.path !== 'string' || !x.path.trim()) { problems.push('Every not_secrets entry is an object with a path and a reason.'); continue; }
    if (String(x.reason || '').trim().length < 12) problems.push(`not_secrets entry "${x.path}" has no reason. It says why a file that looks like a key or a password holds none (a public test fixture, for example): the user reads it before every export.`);
  }
  // Two solutions never share a folder or a file: each build locks its own.
  const mine = [...pathDirs, ...(plan.project_files || []).filter((p) => typeof p === 'string' && p.trim()).map((p) => path.resolve(projectDir, p))];
  for (const other of solutions(rootDir)) {
    if (other === ctx.slug) continue;
    const theirs = loadBuildPlan(path.join(rootDir, other)) || {};
    for (const p of ['code_paths', 'test_paths', 'project_files'].flatMap((k) => (Array.isArray(theirs[k]) ? theirs[k] : [])).filter((x) => typeof x === 'string' && x.trim())) {
      const abs = path.resolve(projectDir, p);
      const clash = mine.find((m) => isInside(m, abs) || isInside(abs, m));
      if (clash) problems.push(`"${path.relative(projectDir, clash)}" overlaps "${p}", which belongs to the solution "${other}". Each solution keeps its code, its tests and its project files to itself.`);
    }
  }
  if (!String(plan.stack || '').trim() || /^open$/i.test(String(plan.stack).trim())) problems.push('"stack" must name the chosen stack.');
  if (!String(plan.test_command || '').trim()) problems.push('"test_command" must say how the tests are run.');
  if (!String(plan.setup_command || '').trim()) problems.push('"setup_command" must say how a clean copy of the code becomes something that runs and can be tested. The run ends with a product that is ready to release.');
  const needs = planStandards(ctx, plan);
  if (needs.release || plan.release !== undefined) problems.push(...releaseProblems(plan));
  const codeDirs = Array.isArray(plan.code_paths) ? plan.code_paths.filter((x) => typeof x === 'string' && x.trim()).map((x) => path.resolve(projectDir, x)) : [];
  const testDirs = Array.isArray(plan.test_paths) ? plan.test_paths.filter((x) => typeof x === 'string' && x.trim()).map((x) => path.resolve(projectDir, x)) : [];
  const insideCode = (rel) => codeDirs.some((dir) => isInside(dir, path.resolve(projectDir, rel)) && path.resolve(projectDir, rel) !== dir);
  const guide = typeof plan.deploy_guide === 'string' ? plan.deploy_guide.trim() : '';
  if (!guide) { if (needs.guide) problems.push('"deploy_guide" must name the release guide the build will write, for example "app/RELEASE.md": every step from a clean copy to the product in the hands of the people who use it.'); }
  else if (!insideCode(guide)) problems.push(`"deploy_guide" ("${guide}") must be a file inside one of the code_paths, so that it is locked and audited with the build.`);
  const tokensPath = typeof plan.tokens_path === 'string' ? plan.tokens_path.trim() : '';
  if (!tokensPath) { if (needs.tokens) problems.push('"tokens_path" must name the file in the code that holds the design tokens of the pinned design system, for example "app/styles/tokens.css". The interface takes colours, type and spacing from it, never as literals.'); }
  else if (!insideCode(tokensPath)) problems.push(`"tokens_path" ("${tokensPath}") must be a file inside one of the code_paths.`);
  else if (!/\.(css|json)$/.test(tokensPath)) problems.push(`"tokens_path" ("${tokensPath}") must end in .css or .json: the orchestrator generates this file from the design system, as CSS custom properties or as JSON.`);
  const messagesPath = typeof plan.messages_path === 'string' ? plan.messages_path.trim() : '';
  if (!messagesPath) { if (needs.messages) problems.push('"messages_path" must name the JSON file in the code that holds the wording of every message, for example "app/messages.json". The orchestrator generates it, and the code reads every message from it by id.'); }
  else if (!insideCode(messagesPath)) problems.push(`"messages_path" ("${messagesPath}") must be a file inside one of the code_paths.`);
  else if (!/\.json$/.test(messagesPath)) problems.push(`"messages_path" ("${messagesPath}") must end in .json.`);
  const settingsPath = typeof plan.settings_path === 'string' ? plan.settings_path.trim() : '';
  if (!settingsPath) { if (needs.settings) problems.push('"settings_path" must name the JSON file in the code that holds the value of every setting of the spec, for example "app/settings.json". The orchestrator generates it with the standard values, and writes an edition\'s own values into a copy made for that edition. The code reads every setting from it by id, never as a literal.'); }
  else if (!insideCode(settingsPath)) problems.push(`"settings_path" ("${settingsPath}") must be a file inside one of the code_paths.`);
  else if (!/\.json$/.test(settingsPath)) problems.push(`"settings_path" ("${settingsPath}") must end in .json.`);
  // How the tests report: the orchestrator reads the result of every test.
  if (!importing(ctx.state) || plan.test_report !== undefined) {
    const t = plan.test_report;
    if (!t || typeof t !== 'object' || !['tap', 'junit'].includes(t.format)) problems.push('"test_report" says how the test command reports each single test: { "format": "tap" } when it prints TAP lines ("ok 1 - R-01 refuses a second request"), or { "format": "junit", "path": "<the JUnit XML file the command writes>" }.');
    else if (t.format === 'junit' && !(typeof t.path === 'string' && t.path.trim())) problems.push('"test_report" with the format "junit" names the file the test command writes ("path").');
  }
  // Where the interface lives and how each place of it is opened, for a
  // product whose marks were resolved to components: the orchestrator reads
  // that code and opens those places itself.
  if (conforms(ctx)) {
    const i = planInterface(plan);
    const readAs = readAsOf(ctx);
    const ask = `"interface" says where the interface code lives and how the orchestrator opens the product: { "paths": ["<the folders that hold interface code>"], "components": "<the one folder where each component of the design system is built>", ${readAs === 'browser' ? '"components_css": "<a style sheet the orchestrator writes from the component definitions>", ' : ''}"open": { "kind": "${readAs}", ${readAs === 'browser' ? '"start": "<the command that starts it, if it must run>", "base": "<the address it then answers at>", ' : ''}"openers": "<the file, inside a test folder, in which the QA Engineer says how each place is brought into each state>" } }.`;
    if (!i.given) problems.push(`The build plan has no "interface". ${ask}`);
    else {
      if (!i.paths.length) problems.push(`"interface.paths" lists no folder. ${ask}`);
      for (const rel of i.paths) if (!codeDirs.some((dir) => isInside(dir, path.resolve(projectDir, rel)))) problems.push(`"interface.paths" entry "${rel}" must lie inside one of the code_paths.`);
      if (!i.components || !i.paths.some((rel) => isInside(path.resolve(projectDir, rel), path.resolve(projectDir, i.components)))) problems.push(`"interface.components" ("${i.components}") must be a folder inside one of the interface paths: each component of the design system is built once, there.`);
      if (i.open.kind !== readAs) problems.push(`"interface.open.kind" is "${i.open.kind}", and the design direction says the product is read as "${readAs}" (${INTERFACE_FILE}).`);
      if (!i.open.openers || !testDirs.some((dir) => isInside(dir, path.resolve(projectDir, i.open.openers)))) problems.push(`"interface.open.openers" ("${i.open.openers}") must be a file inside one of the test_paths: the QA Engineer writes it.`);
      if (i.open.start && !i.open.base) problems.push('"interface.open" names a command that starts the product ("start") and no address it then answers at ("base").');
      if (i.components_css && (readAs !== 'browser' || !insideCode(i.components_css) || !/\.css$/.test(i.components_css))) problems.push(`"interface.components_css" ("${i.components_css}") must be a .css file inside one of the code_paths, for a product read in a browser.`);
    }
    // Every place of the wireframes is built in one slice.
    const places = solutionModel(ctx).marks.places.map((pl) => pl.id);
    const built = (Array.isArray(plan.slices) ? plan.slices : []).flatMap((sl) => placesOf(sl).map((pl) => [pl, sl && sl.id]));
    for (const [pl, sl] of built) if (!places.includes(pl)) problems.push(`Slice ${sl} builds place "${pl}", which the wireframes do not mark.`);
    for (const pl of places) {
      const inSlices = built.filter(([x]) => x === pl).map(([, sl]) => sl);
      if (!inSlices.length) problems.push(`No slice builds place ${pl}. Each place the wireframes mark is named in the "places" of the one slice that builds it, so that the orchestrator opens it from that sprint on.`);
      else if (inSlices.length > 1) problems.push(`Place ${pl} is built in ${inSlices.length} slices (${inSlices.join(', ')}). One slice builds a place.`);
    }
    const outside = new Set((Array.isArray(plan.outside_services) ? plan.outside_services : []).map((x) => String((x && x.name) || '').trim()));
    for (const e of D.readExceptions(solutionDir, loadSpec(solutionDir)).embedded) if (!outside.has(e.service)) problems.push(`The design system lets content from "${e.service}" be embedded (${D.EXCEPTIONS_FILE}), and the build plan lists no such outside service: "outside_services": [{ "name": "${e.service}", "what": "<what it is used for>" }].`);
  }
  const spec = loadSpec(solutionDir);
  const ids = specIds(spec);
  const found = importing(ctx.state);
  // The risks of this product: what could harm the person who uses it or
  // what they keep in it, and where each is prevented. They are the
  // product's own, named by the Solution Architect from the spec, never
  // picked from a list. Each is built in a slice, traced in the code and
  // proven by a test, like a rule.
  const riskAsk = '"risks" names what could harm the person who uses this product, or what they keep in it: [{ "id": "RK-01", "harm": "<who or what is harmed, and how it would happen in this product>", "prevented_by": "<where in the product it is prevented, and how>" }].';
  if (plan.risks !== undefined && !Array.isArray(plan.risks)) { problems.push(`"risks" must be a list. ${riskAsk}`); plan.risks = []; }
  if (!found && !ctx.state.imported && !(plan.risks || []).length) problems.push(`The build plan names no risk. ${riskAsk} A product that keeps anything a person gave it has at least the risk of losing it.`);
  const riskIds = [];
  for (const r of plan.risks || []) {
    const id = String((r && r.id) || '');
    if (!r || typeof r !== 'object' || !/^RK-\d{2,}$/.test(id)) { problems.push(`Risk id "${id}" should look like RK-01.`); continue; }
    if (riskIds.includes(id)) problems.push(`Risk id "${id}" is used twice.`);
    riskIds.push(id);
    if (String(r.harm || '').trim().length < MIN_REASON_CHARS) problems.push(`Risk ${id} does not say the harm: who or what is harmed, and how it would happen in this product.`);
    if (String(r.prevented_by || '').trim().length < MIN_REASON_CHARS) problems.push(`Risk ${id} does not say where it is prevented ("prevented_by": the place in the product, and how).`);
  }
  // Files that are not code but hold rules of the product (a settings file,
  // a table of rates): an id that stands in one counts as being in the code.
  if (plan.rules_in !== undefined && (!Array.isArray(plan.rules_in) || plan.rules_in.some((x) => typeof x !== 'string' || !x.trim()))) { problems.push('"rules_in" must be a list of files: the settings or data files of the product that hold rules, so that an id in one of them counts as being in the code.'); plan.rules_in = []; }
  for (const p of plan.rules_in || []) {
    if (!insideCode(p)) problems.push(`"rules_in" entry "${p}" must be a file inside one of the code_paths.`);
    else if ([tokensPath, messagesPath, settingsPath].includes(p.trim())) problems.push(`"rules_in" entry "${p}" is a file the orchestrator generates. It holds every id by construction, so it proves nothing.`);
  }
  const known = new Set([...Object.values(ids).flat(), ...riskIds]);
  const owner = extensionOwners(spec);
  const covered = new Set();
  if (!Array.isArray(plan.slices) || !plan.slices.length) problems.push('"slices" must list at least one build slice.');
  for (const s of plan.slices || []) {
    if (!s || typeof s !== 'object') { problems.push('Every slice is an object with an id and a covers list.'); continue; }
    if (!/^SL-\d{2,}$/.test(String(s.id || ''))) problems.push(`Slice id "${s.id}" should look like SL-01.`);
    for (const id of Array.isArray(s.covers) ? s.covers : []) { if (!known.has(id)) problems.push(`Slice ${s.id} covers unknown id "${id}".`); covered.add(id); }
    if (found && !s.as_found) problems.push(`Slice ${s.id} is not marked "as_found": true. While a product is imported nothing is built: its slices record what the code already does.`);
    if (!found && s.as_found && !ctx.state.imported) problems.push(`Slice ${s.id} is marked as found, but this product was built here, not imported.`);
    // One sprint builds the standard product or one extension, never a mix.
    const owners = new Set((Array.isArray(s.covers) ? s.covers : []).map((id) => owner.get(id) || 'the standard product'));
    if (owners.size > 1) problems.push(`Slice ${s.id} mixes ${[...owners].join(' and ')}. A slice builds the standard product or one extension, so that each can be built, checked and left out on its own.`);
  }
  for (const w of plan.not_in_code || []) {
    if (!w || typeof w !== 'object') { problems.push('Every not_in_code entry is an object with an id and a reason.'); continue; }
    if (!known.has(w.id)) problems.push(`not_in_code names unknown id "${w.id}".`);
    if (!String(w.reason || '').trim()) problems.push(`not_in_code entry ${w.id} has no reason.`);
    covered.add(w.id);
  }
  const mustCover = [...ids.S, ...ids.R, ...ids.T, ...ids.EX, ...ids.RC, ...riskIds];
  const uncovered = mustCover.filter((id) => !covered.has(id));
  if (uncovered.length) problems.push(`No slice covers: ${uncovered.join(', ')}. Every step, rule, transition, record, exception and risk belongs to a slice or to not_in_code with a reason.`);
  // A change to something recorded as found gives it a slice of its own:
  // from then on it is built, checked and held to the standards like new work.
  if (ctx.state.imported && ctx.state.change) {
    const moved = asFoundIds(solutionDir).filter((id) => ctx.state.change.ids.includes(id));
    if (moved.length) problems.push(`This change touches ${moved.join(', ')}, which a slice marked as found still covers. Move ${moved.length > 1 ? 'them' : 'it'} to a slice of ${moved.length > 1 ? 'their' : 'its'} own, so that the Software Engineer builds the change and the QA Engineer and the Senior Software Engineer check it.`);
  }
  // Every extension of the spec has a code folder and a tests folder of its own.
  const extensions = (Array.isArray(spec.extensions) ? spec.extensions : []).map((x) => x && x.id).filter(Boolean);
  if (plan.extensions !== undefined && !Array.isArray(plan.extensions)) problems.push('"extensions" must be a list: one entry per extension of the spec, { "id": "X-01", "code": "<its own code folder>", "tests": "<its own tests folder>" }.');
  const folders = extensionFolders(plan);
  for (const x of extensions) {
    const f = folders.get(x);
    if (!f || !f.code || !f.tests) { problems.push(`Extension ${x} has no folders in the build plan. Add { "id": "${x}", "code": "<a folder inside the code paths>", "tests": "<a folder inside the test paths>" } to "extensions": everything of the extension lives there and nowhere else, so that the product can be run without it.`); continue; }
    const code = path.resolve(projectDir, f.code);
    const tests = path.resolve(projectDir, f.tests);
    if (!codeDirs.some((dir) => isInside(dir, code) && dir !== code)) problems.push(`The code folder of extension ${x} ("${f.code}") must be a folder inside one of the code_paths, below its top.`);
    if (!testDirs.some((dir) => isInside(dir, tests) && dir !== tests)) problems.push(`The tests folder of extension ${x} ("${f.tests}") must be a folder inside one of the test_paths, below its top.`);
    for (const key of ['deploy_guide', 'tokens_path', 'messages_path', 'settings_path']) if (typeof plan[key] === 'string' && plan[key].trim() && (isInside(code, path.resolve(projectDir, plan[key])) || isInside(tests, path.resolve(projectDir, plan[key])))) problems.push(`"${key}" ("${plan[key]}") lies inside the folder of extension ${x}. It belongs to the shared code: every client's copy needs it.`);
    for (const [y, g] of folders) {
      if (y === x || !g.code || !g.tests) continue;
      const theirs = [path.resolve(projectDir, g.code), path.resolve(projectDir, g.tests)];
      if ([code, tests].some((m) => theirs.some((t) => isInside(m, t) || isInside(t, m))) && x < y) problems.push(`The folders of extensions ${x} and ${y} overlap. Each extension has folders of its own.`);
    }
  }
  for (const x of folders.keys()) if (!extensions.includes(x)) problems.push(`The build plan gives folders to "${x}", which is not an extension of the spec.`);
  if (found) {
    if (extensions.length) problems.push('A product that is imported is recorded as one standard product. An extension is carved out later, by a change, in a folder of its own.');
    const net = netPath(solutionDir);
    if (net && !testDirs.some((dir) => isInside(dir, path.resolve(projectDir, net)))) problems.push(`"test_paths" must hold the safety net: "${net}" (from the survey) is inside none of them.`);
  }
  return { plan, problems };
}
// "Ready to release" is not one list for every product. It is the same
// questions for every product, answered by the Solution Architect for this
// one, in the build plan. An answer is a few plain sentences, or
// { "applies": false, "why": "..." } when the question has no object here.
// The build is finished when every answer is true of the product and the
// release guide says how.
export const RELEASE_QUESTIONS = {
  reaches_users: 'Where do the people who use it get it or reach it, and how does a release get there?',
  first_use: 'What must exist before the first person can use it, and who puts it there?',
  data_safety: 'Where does what people put into it live, and how does it survive an update, a mistake, and the loss of the device or the host it is on?',
  update_and_rollback: 'How does a new release replace the one in use, and how is a bad one taken back?',
  when_it_fails: 'How does someone find out that it failed, and where do they look?',
};
export function releaseProblems(plan) {
  const rel = plan.release;
  const ask = `"release" says what ready to release means for this product: { "what": "<in one sentence, what is released and to whom>", "answers": { ${Object.keys(RELEASE_QUESTIONS).map((k) => `"${k}": "..."`).join(', ')} } }. Each answer is plain sentences, or { "applies": false, "why": "..." }.`;
  if (!rel || typeof rel !== 'object' || Array.isArray(rel)) return [`The build plan has no "release". ${ask} The questions:\n${Object.entries(RELEASE_QUESTIONS).map(([k, q]) => `    ${k}: ${q}`).join('\n')}`];
  const problems = [];
  if (String(rel.what || '').trim().length < MIN_REASON_CHARS) problems.push('"release.what" must say, in one plain sentence, what is released and to whom. Everything else about being ready follows from it.');
  const answers = rel.answers && typeof rel.answers === 'object' && !Array.isArray(rel.answers) ? rel.answers : {};
  for (const [key, question] of Object.entries(RELEASE_QUESTIONS)) {
    const a = answers[key];
    const none = a && typeof a === 'object' && a.applies === false;
    if (none ? String(a.why || '').trim().length < MIN_REASON_CHARS : String(typeof a === 'string' ? a : '').trim().length < MIN_REASON_CHARS) problems.push(`"release.answers.${key}" is not answered for this product. The question: ${question} Answer in plain sentences, or { "applies": false, "why": "..." } with the reason the user will read.`);
  }
  return problems;
}
export function validateBuildPlan(ctx) {
  const { plan, problems } = buildPlanProblems(ctx);
  if (problems.length) refuse(`The build plan is not ready:\n- ${problems.join('\n- ')}`);
  return plan;
}
