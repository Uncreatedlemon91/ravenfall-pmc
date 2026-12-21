// Shared helpers for the end-to-end tests: connection details from the
// running local stack, a cookie-based sign-in for email/password test users,
// and small assertion and screenshot helpers.
const { createServerClient } = require('@supabase/ssr');
const { createClient } = require('@supabase/supabase-js');
const { chromium } = require('playwright');
const { execSync } = require('child_process');

// Connection details come from the running local stack (`supabase status`).
const local = Object.fromEntries(
  execSync('npx supabase status -o env', { stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, SUPABASE_TELEMETRY_DISABLED: '1' } })
    .toString()
    .split('\n')
    .map((l) => l.match(/^([A-Z_]+)="?(.*?)"?$/))
    .filter(Boolean)
    .map((m) => [m[1], m[2]]),
);
const URL = local.API_URL;
const PUB = local.PUBLISHABLE_KEY;
const SECRET = local.SECRET_KEY;
const DB = local.DB_URL;
const APP = process.env.APP_URL ?? 'http://localhost:3000';
const OUT = process.argv[2];
if (!URL || !/127\.0\.0\.1|localhost/.test(URL)) throw new Error('Start the local stack first: npx supabase start');

const sql = (q) => execSync(`psql "${DB}" -tAc "${q}"`).toString().trim();
const check = (cond, label) => { if (!cond) throw new Error('FAIL ' + label); console.log('PASS', label); };
const shot = async (p, name) => {
  if (!OUT) return;
  await p.addStyleTag({ content: 'header.sticky{position:static!important}' });
  await p.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
};

async function cookiesFor(email) {
  const jar = [];
  const sb = createServerClient(URL, PUB, { cookies: { getAll: () => jar, setAll: (c) => c.forEach((x) => { const i = jar.findIndex((j) => j.name === x.name); if (i >= 0) jar.splice(i, 1); if (x.value) jar.push({ name: x.name, value: x.value }); }) } });
  const { error } = await sb.auth.signInWithPassword({ email, password: 'password123' });
  if (error) throw error;
  return jar.map((c) => ({ name: c.name, value: c.value, domain: new globalThis.URL(APP).hostname, path: '/' }));
}

async function launch() {
  const browser = await chromium.launch();
  const errors = [];
  const page = async (email, scale = 1) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: scale });
    await ctx.addCookies(await cookiesFor(email));
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errors.push(String(e)));
    p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    return p;
  };
  return { browser, errors, page };
}

async function ensureUser(email, name) {
  const admin = createClient(URL, SECRET, { auth: { persistSession: false } });
  await admin.auth.admin.createUser({ email, password: 'password123', email_confirm: true, user_metadata: { full_name: name } });
}

module.exports = { APP, sql, check, shot, launch, ensureUser };
