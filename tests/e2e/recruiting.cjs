// End-to-end test of the recruiting flow (apply → review → approve) against a
// local Supabase stack and a running build of the site.
//
//   npx supabase start            (applies migrations and seed)
//   npm run build && npm start    (with .env.local pointing at local Supabase)
//   node tests/e2e/recruiting.cjs [screenshot-dir]
//
// Discord cannot be used locally, so the test signs two email/password users
// in directly and gives their session cookies to the browser. It needs the
// `playwright` package with a Chromium browser, and `psql` on the PATH.
// It resets its own test users' data, so never point it at production.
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
  await p.addStyleTag({ content: 'header{position:static!important}' });
  await p.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
};

async function cookiesFor(email) {
  const jar = [];
  const sb = createServerClient(URL, PUB, { cookies: { getAll: () => jar, setAll: (c) => c.forEach((x) => { const i = jar.findIndex((j) => j.name === x.name); if (i >= 0) jar.splice(i, 1); if (x.value) jar.push({ name: x.name, value: x.value }); }) } });
  const { error } = await sb.auth.signInWithPassword({ email, password: 'password123' });
  if (error) throw error;
  return jar.map((c) => ({ name: c.name, value: c.value, domain: new globalThis.URL(APP).hostname, path: '/' }));
}

(async () => {
  const admin = createClient(URL, SECRET, { auth: { persistSession: false } });
  for (const [email, name] of [['pl@test.local', 'Raven Actual'], ['recruit@test.local', 'NewGuy']]) {
    await admin.auth.admin.createUser({ email, password: 'password123', email_confirm: true, user_metadata: { full_name: name } });
  }
  sql("update profiles set tier='admin', rank_id=(select id from ranks where code='1LT'), callsign='Actual', joined_at=now() where discord_name='Raven Actual'");
  // Reset the applicant so the test can be re-run.
  sql("delete from applications where applicant_id in (select id from profiles where discord_name='NewGuy')");
  sql("update profiles set tier='guest', rank_id=null, callsign=null, joined_at=null, timezone=null where discord_name='NewGuy'");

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

  // Recruit: empty submit shows errors and keeps typed values
  const r = await page('recruit@test.local', 2);
  await r.goto(APP + '/apply', { waitUntil: 'networkidle' });
  check(await r.getByRole('button', { name: 'Submit application' }).isVisible(), 'guest sees application form');
  await r.fill('#ign', 'Corvus');
  await r.getByRole('button', { name: 'Submit application' }).click();
  await r.getByText('Please fix the highlighted fields.').waitFor();
  check((await r.locator('#ign').inputValue()) === 'Corvus', 'typed values kept after validation error');
  check(await r.getByText('You must be 18 or older').isVisible(), 'age confirmation enforced');
  check((await r.locator('#timezone').inputValue()) === 'UTC', 'time zone auto-detected (browser runs in UTC)');

  await r.selectOption('#region', 'eu');
  check(!(await r.getByText('Choose your region').count()), 'fixed field clears its error');
  await r.getByText('50–200 hours').click();
  await r.fill('#experience', 'Two years in an Arma 3 milsim unit as a rifleman and team leader.');
  await r.selectOption('#preferred_role', 'MED');
  for (const d of ['Fri', 'Sat', 'Sun']) await r.locator('label', { hasText: new RegExp(`^${d}$`) }).click();
  await r.fill('#availability_times', 'Evenings 19:00–23:00');
  await r.selectOption('#referral', 'reddit');
  await r.fill('#why', 'I want organised ops with real leadership and a good medic culture.');
  await r.check('input[name=is_adult]'); await r.check('input[name=has_mic]'); await r.check('input[name=agrees]');
  await shot(r, 'apply-form');
  await r.getByRole('button', { name: 'Submit application' }).click();
  await r.getByText(/Application (received|under review)/).first().waitFor();
  check(true, 'application submitted');
  await r.reload({ waitUntil: 'networkidle' });
  check(await r.getByText('Application under review').isVisible(), 'pending status shown after reload');
  check(sql("select answers->>'preferred_role' || ',' || is_adult from applications") === 'MED,true', 'answers stored');

  // PL: review, comment, approve
  const a = await page('pl@test.local', 2);
  await a.goto(APP + '/admin/applications', { waitUntil: 'networkidle' });
  check(await a.getByRole('cell', { name: 'Corvus' }).isVisible(), 'admin sees pending application');
  await a.getByRole('link', { name: 'NewGuy' }).click();
  await a.getByRole('heading', { name: 'Corvus' }).waitFor();
  await a.fill('#comment', 'Good comms in the interview. Vouched for by 1-1.');
  await a.getByRole('button', { name: 'Add comment' }).click();
  await a.getByText('Good comms in the interview').waitFor();
  check(true, 'leadership comment added');
  await a.fill('#note', 'Welcome to Ravenfall. Report to 1-1 for your first op.');
  await shot(a, 'admin-review');
  await a.getByRole('button', { name: 'Approve as Recruit' }).click();
  await a.getByText(/Approved\. They are now a Recruit\.|by Actual/).first().waitFor();
  check(await a.getByText('Welcome to Ravenfall. Report to 1-1').isVisible(), 'decision and note shown to admin');
  check(true, 'admin approved application');

  // Recruit after approval
  await r.goto(APP + '/apply', { waitUntil: 'load' });
  await r.getByText('Welcome to Ravenfall, Recruit').waitFor();
  check(await r.getByText('Welcome to Ravenfall, Recruit').isVisible(), 'applicant sees welcome');
  check(!(await r.getByText('Good comms in the interview').count()), 'applicant cannot see leadership comment');
  await r.goto(APP + '/me', { waitUntil: 'load' });
  await r.locator('main').getByText('RCT Corvus').waitFor();
  check(await r.locator('main').getByText('RCT Corvus').isVisible(), 'profile shows RCT rank and callsign from IGN');
  check(!(await r.getByRole('link', { name: 'Console' }).count()), 'recruit has no console link');
  check(!(await r.locator('header').getByRole('link', { name: 'Apply' }).count()), 'member does not see Apply in header');
  await r.goto(APP + '/admin/applications', { waitUntil: 'load' });
  await r.getByText('Restricted').waitFor();
  check(await r.getByText('Restricted').isVisible(), 'recruit blocked from console');

  check(errors.length === 0, 'no browser errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
