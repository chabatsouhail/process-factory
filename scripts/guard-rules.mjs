// What the hook guard of atelier decides. Run by guard.mjs, never by itself:
// guard.mjs is what the hooks call, and it refuses an action whenever this
// file cannot give an answer. Two jobs, both silent unless they block:
//   prompt  count the user's messages and keep their words, signed, so a
//           stage can only be confirmed with words the user actually wrote
//           since its audits passed; and save those words to the project the
//           moment they arrive, so that nothing the user said is lost with
//           a machine
//   edit    keep the file tools out of locked stages, out of stages whose
//           turn has not come, and out of the orchestrator's own records
//   bash    keep shell commands away from the orchestrator's own records:
//           the state files, the locks, the record of the user's messages
//           and the keys that sign them
//   tool    (with edit and bash) while a takeover runs and the user is away,
//           refuse what waits for them: erasing git history, opening
//           accounts or spending money, and changing data or files that git
//           holds no copy of, unless their choice or their own words in the
//           message that started the takeover allow it
// Nothing here swallows an error that would let an action through: an error
// is thrown, and guard.mjs refuses the action and says why. Where only one
// solution cannot be judged, that one stays closed and the others stay guarded.
import { COSTS_FILE } from './costs.mjs';
import { notComparedYet } from './origin.mjs';
import fs from 'node:fs';
import path from 'node:path';
import {
  ROOT_NAMES, TURN_FILE, MESSAGES_FILE, MESSAGES_KEPT, MESSAGE_MAX_CHARS, LOCK_FILE, LOCKS_DIRNAME, REVIEW_DIRNAME, WORDS_DIRNAME, WORDS_MAX_CHARS, WORKSPACE_FILE, readMessages, idsOf, importing, netPath, NET_STEP, IMPORT_DIRNAME, findRoot, rootsFor, exists, loadState, stageArtifacts,
  stageValidity, firstOpenStage, isInside, inIgnored, inSpecTests, isRuntimeFile, DESIGN_SYSTEM_DIRNAME, SYSTEM_PARTS, writeFileAtomic,
  ensureKey, signMessage, signedMarker, STAGE_IDS, IMPORT_IDS, TAKEOVER_FILE, AWAY_PAGE, GUIDE_LAYERS, GUIDE_ROUTE_NAME, GUIDE_DIRNAME,
  TAKEOVER_WAITS, NEVER_IN_TAKEOVER, takeoverStanding, readTakeover, allowedIn, keyDir,
  AGENT_IDS, MIN_CLAUDE_CODE, reportAuthor, writerOf, keepReceipt, roleTitle, sha256,
} from './lib.mjs';
import { saveFileNow } from './git.mjs';
import { readList, touchedSince } from './unsaved.mjs';
import { theUsersMessages } from './said.mjs';

// What this run decided: a refusal, or null.
let refusal = null;
function deny(reason) { if (!refusal) refusal = reason; }

// The user's words, word for word, in a file of the project that is saved to
// git at once: one file per day, one entry per message. People read it; the
// signed record beside it is what a confirmation is checked against.
function keepWords(root, n, at, words) {
  const file = path.join(root, WORDS_DIRNAME, `${at.slice(0, 10)}.md`);
  const cut = words.length > WORDS_MAX_CHARS;
  const body = cut ? `${words.slice(0, WORDS_MAX_CHARS)}\n\n(Cut here: the message was ${words.length} characters long.)` : words;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (!exists(file)) fs.writeFileSync(file, `# What the user wrote on ${at.slice(0, 10)}\n\nKept word for word by Atelier, the moment each message arrived. Nobody edits this file.\n`);
  fs.appendFileSync(file, `\n## ${at.slice(11, 19)} UTC, message ${n}\n\n${body.trim()}\n`);
  saveFileNow(root, file, `The user wrote (message ${n})`);
}

// What the user writes before a project has a workshop cannot be kept in it
// yet. The last few such messages wait beside the keys, for a day at most,
// and become the first messages on record when the first product is created:
// nobody is asked to paste again what they wrote to start.
const WAITING_KEPT = 3;
const WAITING_HOURS = 24;
const waitingFile = (dir) => path.join(keyDir(), 'waiting', `${sha256(path.resolve(dir)).slice(0, 24)}.json`);
function readWaiting(dir) {
  try {
    const list = JSON.parse(fs.readFileSync(waitingFile(dir), 'utf8'));
    const since = new Date(Date.now() - WAITING_HOURS * 3600 * 1000).toISOString();
    return Array.isArray(list) ? list.filter((m) => m && typeof m.at === 'string' && typeof m.text === 'string' && m.at >= since) : [];
  } catch { return []; }
}
function keepWaiting(dir, found) {
  const list = readWaiting(dir).concat(found.map((m) => ({ at: m.at, text: m.text.slice(0, WORDS_MAX_CHARS) }))).slice(-WAITING_KEPT);
  fs.mkdirSync(path.dirname(waitingFile(dir)), { recursive: true, mode: 0o700 });
  writeFileAtomic(waitingFile(dir), JSON.stringify(list));
}
// Called by the orchestrator when it creates a workspace: the messages that
// waited for these folders become messages 1 to n of the new record.
export function adoptWaiting(root, dirs) {
  if ((readMessages(root) || []).length) return 0;
  const seen = new Set();
  const list = [];
  for (const dir of [...new Set(dirs.filter(Boolean).map((d) => path.resolve(d)))]) {
    for (const m of readWaiting(dir)) { const k = `${m.at}\n${m.text}`; if (!seen.has(k)) { seen.add(k); list.push(m); } }
    try { fs.rmSync(waitingFile(dir), { force: true }); } catch { /* read again next time, and found on record then */ }
  }
  if (!list.length) return 0;
  list.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  const key = ensureKey();
  const entries = list.map((m, i) => { const entry = { turn: i + 1, at: m.at, text: m.text.slice(0, MESSAGE_MAX_CHARS) }; if (key) entry.sig = signMessage(key, entry); return entry; });
  if (key && !exists(signedMarker(root))) { fs.mkdirSync(path.dirname(signedMarker(root)), { recursive: true }); fs.writeFileSync(signedMarker(root), `${root}\n`); }
  writeFileAtomic(path.join(root, MESSAGES_FILE), JSON.stringify(entries, null, 2));
  fs.writeFileSync(path.join(root, TURN_FILE), String(entries.length));
  entries.forEach((entry, i) => { try { keepWords(root, entry.turn, entry.at, list[i].text); } catch { /* the signed record above is what counts */ } });
  return entries.length;
}

function onPrompt(input) {
  const arrived = new Date().toISOString();
  const found = theUsersMessages(typeof input.prompt === 'string' ? input.prompt : '', arrived);
  if (!found.length) return;
  const failed = [];
  const key = ensureKey();
  const here = input.cwd || process.env.CLAUDE_PROJECT_DIR || process.cwd();
  if (!rootsFor(here).length) { keepWaiting(here, found); return; }
  for (const root of rootsFor(here)) {
    try {
      const kept = readMessages(root) || [];
      // A message of theirs that is passed on again, with the moment they
      // wrote it, is the one already on record: it is not new words, and it
      // does not mean they are back.
      const written = found.filter((m) => m.at === arrived || !kept.some((k) => k.at === m.at && k.text === m.text.slice(0, MESSAGE_MAX_CHARS)));
      if (!written.length) continue;
      const file = path.join(root, TURN_FILE);
      let n = 0;
      try { n = parseInt(fs.readFileSync(file, 'utf8'), 10) || 0; } catch { /* first message */ }
      // The counter never goes back, even if its file was lost.
      n = Math.max(n, ...kept.map((m) => m.turn)) + 1;
      // The record as it stood when signing started here is the user's: sign it once.
      if (key && !exists(signedMarker(root))) {
        for (const m of kept) m.sig = signMessage(key, m);
        fs.mkdirSync(path.dirname(signedMarker(root)), { recursive: true });
        fs.writeFileSync(signedMarker(root), `${root}\n`);
      }
      const entries = written.map((m, i) => {
        const entry = { turn: n + i, at: m.at, text: m.text.slice(0, MESSAGE_MAX_CHARS) };
        // A message that was passed on keeps the moment it reached this session too.
        if (m.at !== arrived) entry.arrived = arrived;
        if (key) entry.sig = signMessage(key, entry);
        return entry;
      });
      writeFileAtomic(path.join(root, MESSAGES_FILE), JSON.stringify(kept.concat(entries).slice(-MESSAGES_KEPT), null, 2));
      fs.writeFileSync(file, String(n + entries.length - 1));
      entries.forEach((entry, i) => { try { keepWords(root, entry.turn, entry.at, written[i].text); } catch { /* the signed record above is what counts */ } });
      // The user is back: a takeover ends here. Which files git holds no
      // copy of were changed or deleted while they were away is settled now.
      try { const tk = readTakeover(root).active; if (tk) touchedSince(root, tk.n, { close: true }); } catch { /* the orchestrator settles it with its next command */ }
    } catch (e) { failed.push(`${path.basename(path.dirname(root))}: ${(e && e.message) || e}`); }
  }
  // The other workspaces have the message; the one that failed is named.
  if (failed.length) throw new Error(failed.join('; '));
}

// ---------- while a takeover runs ----------
// The user is away, so nothing here can be asked of them. What they kept for
// themselves is refused outright, with what to do instead.
// The takeover the guard goes by. A record that is there and cannot be read,
// or that says one runs while nothing here can show that the user is back,
// is not "no takeover": the first is an error, the second still refuses.
function runningTakeover(root) {
  const file = path.join(root, TAKEOVER_FILE);
  if (exists(file)) { try { JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { throw new Error(`the record of the takeover, ${file}, cannot be read (${e.message})`); } }
  const s = takeoverStanding(root);
  return s.active || (s.unverifiable ? s.record.active : null);
}
function waitsInTakeover(root, what, did) {
  const tk = runningTakeover(root);
  if (!tk || allowedIn(root, tk, what)) return false;
  if (NEVER_IN_TAKEOVER.includes(what)) {
    deny(`Takeover ${tk.n} is running and ${tk.by} is away. ${did} That is ${TAKEOVER_WAITS[what]}. Nothing allows it while a takeover runs, whatever was chosen or written: git history is what lets everything else be undone. Do not look for another way to do the same thing. If the work seems to need it, find the way that adds a commit instead, or record it with: node scripts/workshop.mjs takeover waiting <slug> --what ${what} --text "<what waits for them, and why>" , and carry on.`);
    return true;
  }
  deny(`Takeover ${tk.n} is running and ${tk.by} is away. ${did} That is ${TAKEOVER_WAITS[what]}. It waits for them: neither the choice they made when this takeover started nor their own words in that message allow it. Do not look for another way to do the same thing. Prepare everything up to this step, record it with: node scripts/workshop.mjs takeover waiting <slug> --what ${what} --text "<what waits for them, and what is ready>" , and carry on with the rest of the work.`);
  return true;
}

// The files that existed when the takeover started and that git holds no
// copy of: the data the product stores, and whatever else is not tracked.
function unsavedIn(root) {
  const tk = runningTakeover(root);
  const list = tk ? readList(root, tk.n) : null;
  return list ? Object.keys(list.files || {}) : [];
}

const GIT = '\\bgit\\s+(?:-[cC]\\s+\\S+\\s+|--?[\\w-]+(?:=\\S+)?\\s+)*';
const REST = '[^;&|]*';
const GIT_FOLDER = '(?:^|[\\s\\/"\'=])\\.git(?=[\\s\\/"\']|$)';
// Commands after which git no longer holds what it held. [starting points]:
// the Product Manager is told the purpose, and these are the forms a hook can see.
const ERASES_HISTORY = [
  [new RegExp(`${GIT}push\\b${REST}(?:\\s--force|\\s--mirror\\b|\\s--delete\\b|\\s--prune\\b|\\s-[a-zA-Z]*[fd][a-zA-Z]*\\b|\\s\\+\\S|\\s:\\S)`), 'It pushes in a way that overwrites or deletes what the server holds.'],
  [new RegExp(`${GIT}branch\\b${REST}\\s(?:-[a-zA-Z]*[DM][a-zA-Z]*\\b|--delete\\b${REST}--force\\b|--force\\b${REST}--delete\\b)`), 'It deletes or overwrites a branch.'],
  [new RegExp(`${GIT}(?:rebase|filter-branch|filter-repo|replace)\\b`), 'It rewrites commits.'],
  [new RegExp(`${GIT}commit\\b${REST}\\s--amend\\b`), 'It rewrites the last commit.'],
  [new RegExp(`${GIT}reset\\b${REST}\\s--hard\\b`), 'It moves the branch back and drops the work after that point.'],
  [new RegExp(`${GIT}(?:reflog\\s+(?:expire|delete)|gc\\b${REST}--prune|prune\\b|update-ref\\b${REST}\\s-d\\b|(?:checkout|switch)\\b${REST}\\s--orphan\\b|stash\\s+(?:drop|clear))`), 'It removes commits that git still holds.'],
  [new RegExp(`\\b(?:rm|mv|rmdir|shred|unlink|truncate)\\b${REST}${GIT_FOLDER}|\\bfind\\b${REST}${GIT_FOLDER}${REST}(?:-delete|-exec)\\b|>\\s*["']?\\S*\\.git\\/`), 'It removes or overwrites the .git folder, which holds every version of the project.'],
  [/\bgh\s+repo\s+(?:delete|rename|archive)\b|\bgh\s+api\b[^;&|]*(?:(?:-X|--method)[\s=]*DELETE\b|\bforce=true\b)|\bcurl\b[^;&|]*\bDELETE\b[^;&|]*api\.github\.com/, 'It deletes the repository, a branch of it, or forces one back, on the server.'],
];
// Commands that put the product where others reach it, and commands that
// open an account or cost money. [starting points], as above.
const HOSTS = 'vercel|netlify|wrangler|firebase|fly|flyctl|heroku|railway|amplify|serverless|sls|cdk|sam|pulumi|terraform|tofu|kubectl|helm|eas|expo|fastlane|supabase|hostinger|doctl|gcloud|aws|az|dokku|caprover|shopify|butler';
const GOES_ONLINE = [
  [/\b(?:npm|pnpm|yarn|bun|npx|make|just|task|rake|composer)\s+(?:run\s+|run-script\s+)?[\w:.-]*(?:publish|deploy|release)[\w:.-]*/, 'It publishes or deploys.'],
  [/\b(?:cargo|poetry|flit|hatch|uv|twine|gem|pub|pod|mvn|gradle|gradlew|nuget|docker|podman|oras|vsce|ovsx|wasm-pack|deno|jsr)\b[^;&|]*\s(?:publish|push|upload|deploy)\b/, 'It publishes a package or an image.'],
  [new RegExp(`\\b(?:${HOSTS})\\b${REST}\\s(?:deploy|publish|up|apply|release|promote|submit|sync|push|rollout|install|upgrade)\\b`), 'It deploys to a hosting service.'],
  [/\bvercel\s*(?:--prod\b|$|[;&|])|\b(?:surge|gh-pages)\b/, 'It deploys the product to a public address.'],
  [/\bgh\s+(?:release\s+(?:create|upload)|repo\s+create|workflow\s+run|secret\s+set)\b|\bgh\s+api\b[^;&|]*\/pages\b/, 'It publishes a release, creates a repository or starts a deployment on GitHub.'],
  [/\b(?:scp|sftp|ftp|lftp|ssh)\s|\brsync\b[^;&|]*\s[\w.@-]+:[\/~\w]|\bcurl\b[^;&|]*\s(?:-T|--upload-file)\b/, 'It reaches or copies files to another machine.'],
  [new RegExp(`${GIT}push\\b${REST}\\s(?:heroku|dokku|production|prod|live|deploy)\\b`), 'It pushes to a remote that deploys.'],
];
const COSTS_OR_OPENS = [
  [new RegExp(`\\b(?:${HOSTS}|stripe|paypal|namecheap|godaddy)\\b${REST}\\s(?:create|launch|buy|purchase|register|signup|sign-up|subscribe|provision|order|checkout|scale|billing)\\b`), 'It creates something on a service that may cost money, or opens an account there.'],
];
// Commands that change data kept on a server, of which no copy can be made here. [starting points]
const DESTROYS = '(?:drop\\s+(?:table|database|schema|collection|index)|truncate\\b|delete\\s+from|update\\s+\\S+\\s+set|alter\\s+table|flushall|flushdb|dropDatabase|deleteMany|\\.drop\\(|\\.remove\\()';
const CHANGES_SERVER_DATA = [
  [new RegExp(`\\b(?:psql|mysql|mariadb|mongosh|mongo|redis-cli|sqlcmd|cqlsh|turso|pscale|neonctl)\\b${REST}${DESTROYS}|\\b(?:dropdb|mysqladmin\\s+${REST}drop)\\b`, 'i'), 'It changes or deletes data in a database kept on a server.'],
  [new RegExp(`\\bwrangler\\s+d1\\b${REST}--remote\\b${REST}${DESTROYS}|\\bwrangler\\s+d1\\b${REST}${DESTROYS}${REST}--remote\\b|\\bsupabase\\s+db\\s+reset\\b${REST}--linked\\b`, 'i'), 'It changes or deletes data in the product\'s hosted database.'],
];
// A command that only runs the orchestrator may say any of these words in what it records.
const quotedOut = (command) => command.replace(/"(?:[^"\\]|\\.)*"|'[^']*'/g, '""');
const onlyTheOrchestrator = (command) => /^\s*node\s+\S*workshop\.mjs(\s|$)/.test(command) && !/[;&|`]|\$\(/.test(quotedOut(command));
const READS_ONLY = /^\s*(?:cat|head|tail|less|wc|ls|stat|file|grep|rg|jq|diff|du|sha\d*sum|md5sum|git\s+(?:diff|log|show|status|ls-files|blame))\b/;

function takeoverBash(root, command) {
  if (onlyTheOrchestrator(command)) return false;
  for (const [what, list] of [['history', ERASES_HISTORY], ['accounts-money', COSTS_OR_OPENS], ['online', GOES_ONLINE], ['data', CHANGES_SERVER_DATA]]) {
    const hit = list.find(([pattern]) => pattern.test(command));
    if (hit && waitsInTakeover(root, what, `This command is refused: ${hit[1]}`)) return true;
  }
  if (READS_ONLY.test(command) && !/[>;&|`$]|\btee\b/.test(command)) return false;
  if (new RegExp(`${GIT}clean\\b`).test(command) && waitsInTakeover(root, 'data', 'This command is refused: it deletes files that git does not track.')) return true;
  const unsaved = unsavedIn(root);
  if (!unsaved.length) return false;
  const named = unsaved.find((rel) => command.includes(rel));
  if (named) return waitsInTakeover(root, 'data', `This command names ${named}, which existed before the takeover and which git holds no copy of.`);
  // A folder that holds such files, in a command that removes, moves or overwrites.
  if (!/\b(?:rm|mv|rmdir|shred|unlink|truncate|rsync)\b|\bfind\b[^;&|]*(?:-delete|-exec)\b/.test(command)) return false;
  const folders = new Set(unsaved.flatMap((rel) => rel.split('/').slice(0, -1).map((_, i, parts) => parts.slice(0, i + 1).join('/'))));
  const folder = [...folders].find((dir) => new RegExp(`(?:^|[\\s"'=/])${dir.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/?(?=[\\s"']|$)`).test(command));
  return Boolean(folder) && waitsInTakeover(root, 'data', `This command removes or moves ${folder}/, which holds files from before the takeover that git holds no copy of.`);
}

// Tools of connectors (MCP) do not pass through the shell. The name of a
// tool says what it does. [starting points]
const THINGS_ONLINE = ['site', 'website', 'app', 'worker', 'repository', 'repo', 'deployment', 'release'];
const THINGS_PAID = ['account', 'domain', 'server', 'vps', 'hosting', 'subscription', 'instance', 'order', 'database', 'bucket', 'plan'];
const DATA_THINGS = ['database', 'table', 'collection', 'record', 'records', 'row', 'rows', 'bucket', 'data', 'document', 'documents'];
// Pages of the conversation's own app: private to the user until they share them.
const OWN_APP = /^claude[-_]artifacts$/i;
function onTool(input) {
  const m = /^mcp__(.+?)__(.+)$/.exec(String(input.tool_name || ''));
  if (!m || OWN_APP.test(m[1])) return;
  const roots = rootsFor(input.cwd || process.env.CLAUDE_PROJECT_DIR || process.cwd());
  if (!roots.length) return;
  const words = new Set(m[2].toLowerCase().split(/[^a-z0-9]+/).filter(Boolean));
  const has = (...list) => list.some((w) => words.has(w));
  const ti = input.tool_input && typeof input.tool_input === 'object' ? input.tool_input : {};
  let what = null;
  let did = '';
  if ((has('delete', 'remove') && has('repository', 'repo', 'branch', 'ref')) || (has('push') && (has('force') || ti.force === true))) { what = 'history'; did = 'It deletes a repository or a branch, or forces a push.'; }
  else if (has('purchase', 'buy', 'checkout', 'pay', 'subscribe', 'signup', 'register') || (has('create', 'add', 'new', 'provision') && has(...THINGS_PAID)) || (has('execute') && has('write'))) { what = 'accounts-money'; did = 'It opens an account, or creates or buys something on a service that may cost money.'; }
  else if (has('deploy', 'publish') || (has('create', 'add', 'new') && has(...THINGS_ONLINE))) { what = 'online'; did = 'It puts something online.'; }
  else if ((has('delete', 'drop', 'truncate', 'destroy', 'purge', 'wipe') && has(...DATA_THINGS)) || (has('execute') && has('destructive'))) { what = 'data'; did = 'It deletes data kept on a service, of which no copy can be made here.'; }
  if (!what) return;
  for (const root of roots) if (waitsInTakeover(root, what, `The tool ${m[2]} of the connector ${m[1]} is refused: ${did}`)) return;
}

function onEdit(input) {
  const ti = input.tool_input || {};
  const raw = ti.file_path || ti.notebook_path;
  if (!raw) return;
  const target = path.resolve(input.cwd || process.cwd(), raw);
  // The keys that sign the user's messages, and what a takeover lists beside them.
  if (isInside(keyDir(), target)) {
    deny('This folder holds the keys that sign the record of the user\'s messages, and the orchestrator\'s list of the files a takeover found. Nobody writes there.');
    return;
  }
  const root = findRoot(path.dirname(target)) || findRoot(input.cwd || process.env.CLAUDE_PROJECT_DIR || process.cwd());
  if (!root) return;

  // The first file edit in a workspace starts the user-message counter. From
  // then on the orchestrator knows the hooks are running, and a stage can be
  // confirmed only after the user has written since its audits passed. That
  // holds for the very first turn too.
  const turnFile = path.join(root, TURN_FILE);
  if (!exists(turnFile)) fs.writeFileSync(turnFile, '0');

  const project = path.dirname(root);
  if (path.relative(project, target).split(path.sep).includes('.git') && waitsInTakeover(root, 'history', 'This file is inside the .git folder, which holds every version of the project.')) return;
  if (isInside(project, target) && unsavedIn(root).includes(path.relative(project, target).split(path.sep).join('/')) && waitsInTakeover(root, 'data', 'This file existed before the takeover and git holds no copy of it.')) return;

  if (isInside(root, target)) {
    const base = path.basename(target);
    const segments = path.relative(root, target).split(path.sep);
    const inLocks = segments[1] === LOCKS_DIRNAME;
    if (base === 'state.json' || base === 'state.json.bak' || base === 'state.json.refused' || base === TURN_FILE || base === MESSAGES_FILE || ROOT_NAMES.some((n) => n.marker === base) || base === LOCK_FILE || inLocks || (segments.length === 1 && (base === WORKSPACE_FILE || base === TAKEOVER_FILE || base === AWAY_PAGE))) {
      deny('This file belongs to the atelier orchestrator. Change stages only through scripts/workshop.mjs (begin, submit, sprint, audit, confirm, reopen, restore, branch).');
      return;
    }
    // A report is written by the agent it names, in its own run.
    const author = reportAuthor(segments.slice(1).join('/'));
    if (author && writerOf(input) !== author) {
      const by = writerOf(input);
      deny(`${segments.slice(1).join('/')} is the report of the ${roleTitle(author)} (agent "${author}"), and a report is written by the agent it names, in a run of its own. This call comes from ${by ? `the agent "${by}"` : 'the main conversation'}. Dispatch the ${roleTitle(author)}: nobody writes or corrects its report for it. (Claude Code tells the guard which agent makes a call from version ${MIN_CLAUDE_CODE} on. With an older one every report is refused: update Claude Code.)`);
      return;
    }
    if (segments[1] === REVIEW_DIRNAME) {
      deny('The review pages are written by the orchestrator from the files of each phase, so that they show exactly what the user confirms. Nobody edits them. To change what a page shows, change the phase\'s own files in its stage, then run: node scripts/workshop.mjs review <slug> <stage>');
      return;
    }
    if ((segments[1] === IMPORT_DIRNAME && (base === 'baseline.json' || /-check\.json$/.test(base))) || [COSTS_FILE, 'reports/build/run-proof.json', 'reports/rollout/release-run.json', 'reports/build/breaks-proof.json', 'reports/build/read.json', 'design/visual/choices.json', 'design/visual/system/preview/index.html'].includes(segments.slice(1).join('/')) || (segments[1] === 'reports' && (/^(brief|checks|run)-r\d+\.(md|json)$/.test(base) || /^task-[a-z-]+-(r[\d-]+|draft|questions)\.md$/.test(base)))) {
      deny('This file is the orchestrator\'s own record of what it computed, compared, checked or ran. Nobody edits it. It is written again by the command that made it (import, step submit, submit, sprint submit, sprint check, prove).');
      return;
    }
    if (segments[1] === GUIDE_DIRNAME) {
      deny('The guidebook page, what the orchestrator found when it followed each walk, and its pictures are written by the orchestrator, so that the instructions the user follows are what is really there. Nobody edits them. A layer of the guidebook is changed in its phase (the walks, the task steps, where each step happens, the routes); then run: node scripts/workshop.mjs guidebook <slug>');
      return;
    }
    if (segments[1] === DESIGN_SYSTEM_DIRNAME) {
      deny('The page of the design system and its link are written by the orchestrator, so that the user sees what the files hold. Nobody edits them. The design system is changed in the phase that owns the part; then run: node scripts/workshop.mjs system show <slug>');
      return;
    }
    if (segments[1] === 'run' || (segments.length === 2 && (base === 'run.json' || base === 'exports.json'))) {
      deny('This belongs to the orchestrator: the edition chosen for trying, the copy made to try it, and the exports. A copy is made again each time, so an edit there is lost and never reaches the product. Change the product in its own code, through the build, and the choice with: node scripts/workshop.mjs run <slug> --edition <name>');
      return;
    }
    if (segments[0] === WORDS_DIRNAME) {
      deny('This folder holds what the user wrote, word for word, kept by the hook the moment each message arrived. Nobody edits it. What the user says about the process and the people in it also goes, verbatim, in the solution\'s notes/ folder.');
      return;
    }
  }

  const slugs = fs.readdirSync(root).filter((d) => exists(path.join(root, d, 'state.json'))).sort();

  // The published design system is written by the orchestrator alone, when
  // the user confirms a stage that changed it. A solution's own copy follows
  // the rules of the stage that holds it, below.
  if (isInside(path.join(root, DESIGN_SYSTEM_DIRNAME), target)) {
    deny(`${path.basename(root)}/${DESIGN_SYSTEM_DIRNAME}/ holds the published versions of the design system. Nobody edits them. To change the system, the Head of Design edits the solution's own copy: the rules in <slug>/${SYSTEM_PARTS.rules.dir}/ during its design direction, the look in <slug>/${SYSTEM_PARTS.look.dir}/ during its visual design system stage. The orchestrator publishes a changed copy as the next version when the user confirms that stage.`);
    return;
  }
  for (const slug of slugs) {
    const solutionDir = path.join(root, slug);
    if ((isInside(solutionDir, target) || !isInside(root, target)) && notComparedYet(root, solutionDir)) {
      deny(`The progress record of ${slug} was not made on this machine and has not been compared with the last saved one yet, so what may be written now is not known. Run first: node scripts/workshop.mjs sync (then: next ${slug})`);
      return;
    }
    let state;
    try { state = loadState(solutionDir); } catch {
      // A damaged state file: this solution stays closed, the others stay guarded.
      if (isInside(solutionDir, target)) {
        deny(`The state file of ${slug} cannot be read, so its stages cannot be checked and its files stay closed. Tell the user. The orchestrator says how to put the state back: node scripts/workshop.mjs status ${slug}`);
        return;
      }
      continue;
    }
    if (!state) continue;
    let open;
    try { open = firstOpenStage(root, solutionDir, state); } catch (e) {
      // Where this solution stands cannot be told, so nothing that may be its
      // own is written: its folder, and the product outside the workspace.
      if (isInside(solutionDir, target) || !isInside(root, target)) {
        deny(`Where ${slug} stands cannot be told (${(e && e.message) || e}), so its files and the product's stay closed. Tell the user. See: node scripts/workshop.mjs status ${slug}`);
        return;
      }
      continue;
    }
    // While a product is imported, no file of it changes. The one place that
    // is added to is the safety net, while its step is being worked on.
    if (importing(state) && !isInside(root, target) && isInside(path.dirname(root), target)) {
      const net = netPath(solutionDir);
      const netOpen = net && isInside(path.resolve(path.dirname(root), net), target) && open && open.id === NET_STEP && state.stages[NET_STEP].status === 'in_progress';
      if (!netOpen) {
        deny(`${slug} is being imported: an import records the product as it is and changes no file of it. ${net ? `The only place it adds to is the safety net, ${net}/, while the step "${NET_STEP}" is in progress.` : 'Nothing of the product is written.'} What looks wrong is listed as "intended or bug?" for the user, never fixed here.`);
        return;
      }
    }
    const ids = idsOf(state);
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      const art = stageArtifacts(root, solutionDir, id);
      const { base, rels } = art;
      if (!rels.some((rel) => isInside(path.resolve(base, rel), target))) continue;
      const st = state.stages[id];
      if (id === 'build') {
        // Files that using the product creates, and files the build plan
        // declares as leftovers of a run, are never part of the lock.
        if (inIgnored(art, target) || isRuntimeFile(target)) continue;
        // The QA Engineer's own tests are free while the build is worked on or audited.
        if (inSpecTests(art, target) && open && open.index === i && ['in_progress', 'submitted', 'ready'].includes(st.status)) continue;
      }
      if (open && i === open.index && open.reason === 'drift') {
        deny(`Files of stage "${id}" of ${slug} changed after the user confirmed it. Tell the user. To see what changed and put it back as confirmed, run: node scripts/workshop.mjs restore ${slug} ${id} . To change the stage properly, run: node scripts/workshop.mjs reopen ${slug} ${id} --reason "..." .`);
        return;
      }
      if (st.status === 'confirmed' && stageValidity(root, solutionDir, state, i).valid) {
        deny(`Stage "${id}" of ${slug} was confirmed by the user and is locked. To change it, run: node scripts/workshop.mjs reopen ${slug} ${id} --reason "..." . Every later stage then runs again with its audits.`);
        return;
      }
      if (open && i > open.index) {
        deny(`Stage order is enforced for ${slug}: "${open.id}" must be audited and confirmed by the user before files of "${id}" are written.`);
        return;
      }
      if (open && i === open.index && st.status !== 'in_progress') {
        deny(`Stage "${id}" of ${slug} is ${st.status.replace('_', ' ')}. Run: node scripts/workshop.mjs begin ${slug} ${id} before changing its files.`);
        return;
      }
    }
  }
}

// After a write went through: the receipt of a report its own agent wrote.
function onWrote(input) {
  const ti = input.tool_input || {};
  const raw = ti.file_path || ti.notebook_path;
  if (!raw) return;
  const target = path.resolve(input.cwd || process.cwd(), raw);
  const root = findRoot(path.dirname(target));
  if (!root || !isInside(root, target) || !exists(target)) return;
  const segments = path.relative(root, target).split(path.sep);
  const author = reportAuthor(segments.slice(1).join('/'));
  if (author && writerOf(input) === author) keepReceipt(target, input);
}

// A shell command can write anywhere, so the file guard above does not see
// it. A command that names one of the orchestrator's own records is refused,
// unless it only reads. What those records hold is also given by the
// orchestrator's own commands.
const STAGE_NAMES = [...STAGE_IDS, ...IMPORT_IDS].join('|');
const AGENT_REPORT = 'the report of an agent';
const OWN_RECORDS = [
  [/\bstate\.json\b/, 'a state file'],
  [/\.messages\.json\b|(?:^|[\s\/"'=])\.turn\b/, 'the record of the user\'s messages'],
  [new RegExp(`\\b${WORDS_DIRNAME}\\/`), 'the user\'s words'],
  [new RegExp(`\\b${LOCKS_DIRNAME}\\/(?:${STAGE_NAMES})\\b|\\b(?:${ROOT_NAMES.map((n) => n.dir).join('|')})\\/[\\w-]+\\/${LOCKS_DIRNAME}\\b`), 'the copy of what the user confirmed'],
  [/\.claude\/atelier\b|\bATELIER_HOME\b/, 'the keys that sign the records'],
  [/\brun-proof\.json\b|\brelease-run\.json\b|\bbreaks-proof\.json\b|\brun-r\d+\.json\b|\bbaseline\.json\b|\bexports\.json\b|\bcosts\.jsonl\b|\bbrief-r\d+\.md\b|\btask-[a-z-]+-(r[\d-]+|draft|questions)\.md\b/, 'a record the orchestrator wrote of what it ran or checked'],
  [/\btakeover\.json\b|\bwhile-you-were-away\.html\b/, 'the record of a takeover'],
  [new RegExp(`\\/${GUIDE_DIRNAME}\\/(?:index\\.html|prototype\\.json|build\\.json|shots\\b)`), 'the guidebook as the orchestrator wrote it'],
  [/\bATELIER_(?:RUN|COMMIT|PUSH|RUN_TIMEOUT)\s*=/, 'a switch of the orchestrator'],
  [new RegExp(`\\breports\\/(?:[\\w.<>-]+\\/)*(?:(?:${AGENT_IDS.join('|')})-(?:r\\d+|draft)|step-\\d+-r\\d+|Q-[\\w-]+)\\.md\\b`), AGENT_REPORT],
];
function onBash(input) {
  const command = String((input.tool_input || {}).command || '');
  if (!command.trim()) return;
  const roots = rootsFor(input.cwd || process.env.CLAUDE_PROJECT_DIR || process.cwd());
  if (!roots.length) return;
  for (const root of roots) if (takeoverBash(root, command)) return;
  // The orchestrator is given the path of a report to read it; that is no write.
  const itsOwnCall = /^\s*node\s+"?[^"\s]*workshop\.mjs"?\s/.test(command) && !/[>;&|`]|\$\(/.test(command);
  const hit = OWN_RECORDS.find(([pattern, what]) => pattern.test(command) && !(itsOwnCall && what === AGENT_REPORT));
  if (!hit) return;
  // Reading is harmless: a command that only reads, and sends nothing into a file, may name them.
  const readOnly = /^\s*(?:cat|head|tail|less|wc|ls|stat|file|grep|rg|jq|diff|git\s+(?:diff|log|show|status|ls-files|blame))\b/.test(command) && !/[>;&|`$]|\btee\b/.test(command);
  if (readOnly && hit[1] !== 'the keys that sign the records' && hit[1] !== 'a switch of the orchestrator') return;
  if (hit[1] === AGENT_REPORT) { deny('This command names the report of an agent. A report is written by the agent it names, with its own file tools (Write, Edit), in a run of its own: no shell command writes, moves, copies or deletes one, and nobody else corrects it. A command that only reads it may name it.'); return; }
  deny(`This command names ${hit[1]}, which belongs to the Atelier orchestrator. No shell command writes, moves, deletes or copies it, and its switches are the user's to set. To see where a product stands: node scripts/workshop.mjs status <slug> --json (or changes, questions, sprint). To change a stage: begin, submit, audit, confirm, reopen, restore. Run the orchestrator's command on its own, without naming these files.`);
}

// The answer to one hook call: the reason it is refused, or null. An error
// is the caller's to handle, and it handles it by refusing.
export function judge(mode, input) {
  refusal = null;
  if (mode === 'prompt') onPrompt(input);
  else if (mode === 'edit') onEdit(input);
  else if (mode === 'bash') onBash(input);
  else if (mode === 'tool') onTool(input);
  else if (mode === 'wrote') onWrote(input);
  else throw new Error(`the guard does not know "${mode}"`);
  return refusal;
}
