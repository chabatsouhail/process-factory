// What the Product Manager could reach while the user is away: keys that can
// move money, put something online or change a live system. The workshop
// refuses the commands it recognises, and no list of commands is complete, so
// the surest protection is that no such key is within reach. This finds the
// ones it can see and names them. It never reads out a value.
//
// It cannot see everything: a tool that is signed in some other way, a
// connector of the session, a key under a name that says nothing.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { SKIP_DIRS, secretReason } from './lib.mjs';

export const REACH_KINDS = {
  payment: 'can move money',
  deployment: 'can put something online, or change what is online',
  other: 'is a key or password of another kind',
};
// Starting points, by the word a key's name holds.
const PAYMENT = /(^|_)(STRIPE|PAYPAL|BRAINTREE|ADYEN|SQUARE|MOLLIE|KLARNA|RAZORPAY|GOCARDLESS|PADDLE|LEMONSQUEEZY|LEMON|CHECKOUTCOM|CMI|PAYZONE|FLUTTERWAVE|PAYSTACK|AUTHORIZENET|WORLDPAY|PLAID|WISE|REVOLUT|COINBASE|PAYMENTS?|BILLING|BANK)(_|$)/i;
const DEPLOYMENT = /(^|_)(AWS|AZURE|ARM|GCP|GCLOUD|GOOGLE_APPLICATION_CREDENTIALS|CLOUDFLARE|CF|VERCEL|NETLIFY|HEROKU|FLY|RENDER|RAILWAY|DIGITALOCEAN|DO|LINODE|HETZNER|VULTR|SCALEWAY|OVH|HOSTINGER|SUPABASE|FIREBASE|NEON|PLANETSCALE|KUBE|KUBECONFIG|DOCKER|DOCKERHUB|REGISTRY|TERRAFORM|TF|TFE|PULUMI|SSH|SFTP|FTP|DEPLOY|DEPLOYMENT|RELEASE|PUBLISH|PROD|PRODUCTION|LIVE|NPM|NODE_AUTH|PYPI|TWINE|RUBYGEMS|CARGO|EXPO|EAS|FASTLANE|APPLE|APPSTORE|PLAYSTORE|SENTRY)(_|$)/i;
const IS_KEY = /(KEY|SECRET|TOKEN|PASSWORD|PASSWD|PASS|PWD|CREDENTIALS?|AUTH|PAT|DSN|CERT|KUBECONFIG)(_|$|S$)|(^|_)(DATABASE|DB|MONGO|POSTGRES|MYSQL|REDIS)_?(URL|URI)$/i;
// What a value itself says, whatever its name.
const BY_VALUE = [
  [/^(sk|rk)_live_/, 'payment'], [/^(sk|rk|pk)_test_|^pk_live_/, null],
  [/^AKIA[0-9A-Z]{16}$/, 'deployment'], [/^(ghp|gho|ghs|github_pat)_/, 'deployment'], [/^npm_[A-Za-z0-9]{30,}/, 'deployment'], [/^pypi-/, 'deployment'],
];
// Values that are plainly a place to fill in.
const BLANK = /^(|x{3,}|\.{3}|<.*>|your[-_ ].*|change[-_ ]?me|todo|example|dummy|placeholder|null|none|true|false|\d{1,5})$/i;

function kindOf(name, value) {
  const v = String(value ?? '').trim().replace(/^(['"])(.*)\1$/, '$2');
  if (BLANK.test(v)) return null;
  for (const [re, kind] of BY_VALUE) if (re.test(v)) return kind;
  if (name === 'GOOGLE_APPLICATION_CREDENTIALS' || /^KUBECONFIG$/i.test(name)) return 'deployment';
  if (!IS_KEY.test(name)) return null;
  if (/(^|_)(TEST|SANDBOX|PUBLIC|PUBLISHABLE)(_|$)/i.test(name)) return null;
  if (PAYMENT.test(name)) return 'payment';
  if (DEPLOYMENT.test(name)) return 'deployment';
  return 'other';
}

const SETTINGS = /^(\.env(\..+)?|\.?envrc|.*\.env|.*\.tfvars|\.npmrc|\.pypirc|\.netrc|\.dev\.vars|secrets?\.(ya?ml|json|toml|ini)|credentials(\.\w+)?|wrangler\.toml|config\.(ya?ml|json|toml|ini)|settings\.(ya?ml|json|toml|ini)|application(-\w+)?\.(properties|ya?ml))$/i;
const EXAMPLE = /\.(example|sample|dist|template)$|^(example|sample)\./i;
const MAX_FILES = 40000;
const MAX_BYTES = 256 * 1024;
function* settingsFiles(dir, skip, left = { n: MAX_FILES }) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const d of entries) {
    if (left.n-- <= 0) return;
    const p = path.join(dir, d.name);
    if (d.isDirectory()) { if (d.name !== '.git' && !SKIP_DIRS.has(d.name) && p !== skip) yield* settingsFiles(p, skip, left); } else if (d.isFile() && !EXAMPLE.test(d.name)) yield p;
  }
}

// [{ name, where, kind }], the most serious first. `rootDir` is the workspace.
export function keysInReach(projectDir, rootDir, { env = process.env, home = os.homedir() } = {}) {
  const found = new Map();
  const add = (name, where, kind) => { if (kind) found.set(`${where}|${name}`, { name, where, kind }); };
  for (const file of settingsFiles(projectDir, rootDir)) {
    const rel = path.relative(projectDir, file).split(path.sep).join('/');
    const base = path.basename(file);
    let size = 0;
    try { size = fs.statSync(file).size; } catch { continue; }
    if (size > MAX_BYTES) continue;
    if (SETTINGS.test(base)) {
      let body = '';
      try { body = fs.readFileSync(file, 'utf8'); } catch { continue; }
      let any = false;
      for (const line of body.split(/\r?\n/)) {
        const m = /^\s*(?:export\s+|-\s+)?["']?([A-Za-z_][A-Za-z0-9_.-]*)["']?\s*[:=]\s*(.*?),?\s*$/.exec(line);
        if (!m) continue;
        const name = m[1].replace(/([a-z])([A-Z])/g, '$1_$2').replace(/[.-]/g, '_').toUpperCase();
        const kind = kindOf(name, m[2]);
        if (kind) { add(m[1], rel, kind); any = true; }
      }
      if (any) continue;
    }
    const why = secretReason(file);
    if (why) add(`the file (${why.replace(/^it holds /, 'holds ')})`, rel, /AWS|GitHub|registry|service account|SSH|private key/i.test(why) ? 'deployment' : 'other');
  }
  // Of the machine only what pays or deploys is named: it holds many other keys.
  for (const [name, value] of Object.entries(env)) { const kind = kindOf(name, value); if (kind && kind !== 'other') add(name, 'the environment of this session', kind); }
  const holds = (rel, re) => { try { const p = path.join(home, rel); const st = fs.statSync(p); return st.isDirectory() ? !re : st.size > 0 && (!re || re.test(fs.readFileSync(p, 'utf8'))); } catch { return false; } };
  const SIGNED_IN = [
    ['.aws/credentials', /aws_secret_access_key/, 'Amazon Web Services'], ['.config/gcloud/application_default_credentials.json', null, 'Google Cloud'], ['.azure/msal_token_cache.json', null, 'Microsoft Azure'],
    ['.kube/config', /(token|client-key-data|password)/, 'a Kubernetes cluster'], ['.docker/config.json', /"auth"\s*:/, 'a container registry'], ['.npmrc', /_authToken\s*=/, 'the npm registry'], ['.pypirc', /password/, 'the Python registry'],
    ['.config/.wrangler/config/default.toml', /token/, 'Cloudflare'], ['.wrangler/config/default.toml', /token/, 'Cloudflare'], ['.local/share/com.vercel.cli/auth.json', /token/, 'Vercel'], ['.config/netlify/config.json', /token/, 'Netlify'], ['.fly/config.yml', /access_token/, 'Fly.io'],
    ['.config/stripe/config.toml', /live_mode_api_key/, 'Stripe'], ['.netrc', /password/, 'a server'],
  ];
  for (const [rel, re, what] of SIGNED_IN) if (holds(rel, re)) add(`signed in to ${what}`, `~/${rel}`, what === 'Stripe' ? 'payment' : 'deployment');
  try { for (const n of fs.readdirSync(path.join(home, '.ssh'))) if (/^id_[a-z0-9_]+$/i.test(n)) add('a private SSH key', `~/.ssh/${n}`, 'deployment'); } catch { /* none */ }
  const order = Object.keys(REACH_KINDS);
  return [...found.values()].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || a.where.localeCompare(b.where) || a.name.localeCompare(b.name));
}

const LIMIT = 'This finds the keys it can recognise by their name, their form or their place, and there can be others: a tool signed in some other way, or a connector of this session that can pay or publish.';
export function reachLines(keys) {
  const serious = keys.filter((k) => k.kind !== 'other');
  const others = keys.length - serious.length;
  if (!serious.length) return [`No payment or deployment key was found within reach.${others ? ` ${others} other key(s) or password(s) stand in the project's settings files: ${keys.slice(0, 8).map((k) => `${k.name} (${k.where})`).join(', ')}${others > 8 ? ', and more' : ''}.` : ''} ${LIMIT}`];
  return [
    `WARNING, tell the user before they leave: ${serious.length} key(s) that can move money or change what is online are within reach while they are away. The workshop refuses the commands it recognises, and no list of commands is complete. The surest protection is to take these keys away before leaving, and to keep them where the product runs, never in the project.`,
    ...serious.slice(0, 25).map((k) => `  - ${k.name}, in ${k.where}: ${REACH_KINDS[k.kind]}`),
    ...(serious.length > 25 ? [`  - and ${serious.length - 25} more`] : []),
    ...(others ? [`  ${others} other key(s) or password(s) stand in the project's settings files.`] : []),
    LIMIT,
  ];
}
