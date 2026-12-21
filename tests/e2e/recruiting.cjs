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
const { APP, sql, check, shot, launch, ensureUser } = require('./helpers.cjs');

(async () => {
  for (const [email, name] of [['pl@test.local', 'Raven Actual'], ['recruit@test.local', 'NewGuy']]) await ensureUser(email, name);
  sql("update profiles set tier='admin', rank_id=(select id from ranks where code='1LT'), callsign='Actual', joined_at=now() where discord_name='Raven Actual'");
  // Reset the applicant so the test can be re-run.
  sql("delete from applications where applicant_id in (select id from profiles where discord_name='NewGuy')");
  sql("update profiles set tier='guest', rank_id=null, callsign=null, joined_at=null, timezone=null where discord_name='NewGuy'");

  const { browser, errors, page } = await launch();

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
  // The name shows in the record and again in the activity feed ("joined").
  await r.locator('main').getByText('RCT Corvus').first().waitFor();
  check(await r.locator('main').getByText('RCT Corvus').first().isVisible(), 'profile shows RCT rank and callsign from IGN');
  check(await r.getByRole('heading', { name: 'Welcome to Ravenfall, Corvus.' }).isVisible(), 'new recruit sees the welcome card');
  check(await r.getByText('Claim a slot in your first op').isVisible(), 'new recruit sees the onboarding checklist');
  check(!(await r.getByRole('link', { name: 'Console' }).count()), 'recruit has no console link');
  check(!(await r.locator('header').getByRole('link', { name: 'Apply' }).count()), 'member does not see Apply in header');
  await r.goto(APP + '/admin/applications', { waitUntil: 'load' });
  await r.getByText('Restricted').waitFor();
  check(await r.getByText('Restricted').isVisible(), 'recruit blocked from console');

  check(errors.length === 0, 'no browser errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
