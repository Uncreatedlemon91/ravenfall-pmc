// End-to-end test of HQ, the staff shops: a member asks S1 for a transfer,
// an admin puts a clerk on S1's staff, the clerk works and approves it, and a
// status change goes up to command. Also checks the trimmed header menus.
//
//   npx supabase start && npm run build && npm start
//   node tests/e2e/hq.cjs [screenshot-dir]
//
// Same set-up as recruiting.cjs. Never point it at production.
const { APP, sql, check, shot, launch, ensureUser } = require('./helpers.cjs');

const users = [
  ['pl@test.local', 'Raven Actual', 'admin', '1LT', 'Actual'],
  ['wren@test.local', 'Wren Doe', 'member', 'PVT', 'Wren'],
  ['clerk@test.local', 'Clerk Doe', 'member', 'CPL', 'Quill'],
];

// Waits for streamed content, then counts it as seen.
const seen = async (locator) => (await locator.first().waitFor({ timeout: 10000 }).then(() => true, () => false));

(async () => {
  const ids = {};
  for (const [email, name, tier, rank, callsign] of users) {
    await ensureUser(email, name);
    const id = (ids[callsign] = sql(`select id from profiles where discord_name='${name}'`));
    sql(`update profiles set tier='${tier}', status='active', rank_id=(select id from ranks where code='${rank}'), callsign='${callsign}', joined_at=coalesce(joined_at, now() - interval '60 days') where id='${id}'`);
  }
  const all = Object.values(ids).map((x) => `'${x}'`).join(',');
  sql(`delete from requests where requester_id in (${all})`);
  sql(`delete from staff_assignments where member_id in (${all})`);
  const before = sql(`select coalesce((select id::text from slots where member_id='${ids.Wren}'), '')`);

  const { browser, errors, page } = await launch();

  // Visitors: a short header
  const anon = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await anon.goto(APP + '/ops', { waitUntil: 'load' });
  await anon.locator('header').getByRole('link', { name: 'Sign in' }).waitFor();
  const anonNav = await anon.locator('header nav[aria-label="Main"] a').allTextContents();
  for (let i = 0; i < anonNav.length; i++) anonNav[i] = anonNav[i].replace(/^\d+/, '');
  check(anonNav.join(',') === 'Ops,ORBAT,Media,FAQ', `visitors' menu is Ops, ORBAT, Media and FAQ (${anonNav.join(', ')})`);

  // Member opens a transfer request
  const w = await page('wren@test.local');
  await w.goto(APP + '/me', { waitUntil: 'load' });
  const hqButton = w.locator('header').getByRole('button', { name: 'HQ' });
  check(await seen(hqButton), 'members get an HQ menu in the header');
  check(!(await w.locator('header nav[aria-label="Main"] > a[href="/ops"], header nav[aria-label="Main"] > a[href="/orbat"]').count()), 'Ops and ORBAT moved into the HQ menu');
  await hqButton.click();
  const menu = w.locator('header [id]').filter({ has: w.getByText('Staff shops') });
  check(await menu.getByRole('link', { name: /^Operations/ }).isVisible() && await menu.getByRole('link', { name: /^ORBAT/ }).isVisible(), 'HQ menu lists Ops and ORBAT');
  check(await menu.getByRole('link', { name: /S1\s*Personnel/ }).isVisible() && await menu.getByRole('link', { name: /^Handbook/ }).isVisible(), 'HQ menu lists the shops and unit pages');
  await shot(w, 'hq-menu');
  await w.keyboard.press('Escape');
  check(!(await menu.count()), 'Escape closes the menu');
  await hqButton.click();
  await w.locator('header').getByRole('link', { name: /S1\s*Personnel/ }).click();
  await w.waitForURL(/\/hq#s1$/);
  await w.getByRole('heading', { name: 'Personnel' }).waitFor();
  check(await w.getByRole('heading', { name: 'Operations & Training' }).isVisible() && await w.getByRole('heading', { name: 'Communications' }).isVisible(), 'HQ shows S1, S3 and S6');
  await shot(w, 'hq');
  await w.getByRole('link', { name: 'Slot change or transfer' }).click();
  await w.getByRole('heading', { name: 'Slot change or transfer' }).waitFor();
  const slot = await w.locator('select[name="slot_id"]').inputValue();
  await w.getByLabel('Details').fill('I want to carry the 249. EU evenings.');
  await w.getByRole('button', { name: 'Send to S1' }).click();
  await w.getByText('Sent to S1.').waitFor();
  check(/\/hq\/requests\/\d+/.test(w.url()), 'request page opens after sending');
  const reqId = Number(w.url().match(/requests\/(\d+)/)[1]);
  check(await w.getByText('Asking for').isVisible(), 'request shows the slot asked for');
  await shot(w, 'hq-request-sent');

  // Admin puts the clerk on S1's staff
  const a = await page('pl@test.local');
  await a.goto(APP + '/hq/staff', { waitUntil: 'load' });
  check(await seen(a.locator('header nav[aria-label="Main"]').getByRole('link', { name: 'Console' })), 'leaders get Console beside HQ');
  await shot(a, 'header-leader');
  const s1 = a.locator('section', { has: a.getByRole('heading', { name: /S1\s+Personnel/ }) });
  await s1.locator('select[name="member_id"]').selectOption(ids.Quill);
  await s1.locator('input[name="title"]').fill('S1 Clerk');
  await s1.getByRole('button', { name: 'Add' }).click();
  await s1.getByText('S1 Clerk').waitFor();
  check(sql(`select count(*) from staff_assignments where member_id='${ids.Quill}' and shop='s1'`) === '1', 'admin assigns S1 staff');

  // Clerk works the queue
  const c = await page('clerk@test.local');
  await c.goto(APP + '/hq', { waitUntil: 'load' });
  await c.getByRole('heading', { name: 'Your queues' }).waitFor();
  check(true, 'staff see their queue');
  await c.locator('section[aria-labelledby="queues"]').getByRole('link', { name: /S1\s*Personnel/ }).click();
  await c.getByText('Queue clear.').or(c.getByRole('link', { name: /Transfer request/ })).first().waitFor();
  check(await c.getByRole('link', { name: /Transfer request/ }).isVisible(), 'the request is in the S1 queue');
  await c.getByRole('link', { name: /Transfer request/ }).click();
  await c.getByRole('heading', { name: 'Staff actions' }).waitFor();
  await c.getByRole('button', { name: 'Take it' }).click();
  await c.getByText('handled by CPL Quill').waitFor();
  await c.locator('textarea[name="body"]').fill('Checked with 1-1: fine by them.');
  await c.getByLabel('Staff-only note').check();
  await c.getByRole('button', { name: 'Post' }).click();
  await c.getByText('Checked with 1-1: fine by them.').waitFor();
  await c.locator('textarea[name="body"]').fill('Approving now, welcome aboard.');
  await c.getByRole('button', { name: 'Post' }).click();
  await c.getByText('Approving now, welcome aboard.').waitFor();
  await c.getByRole('button', { name: 'Record decision' }).click();
  await c.getByText('Moved into the slot.').first().waitFor();
  check(sql(`select member_id from slots where id=${slot}`) === ids.Wren, 'approving moves the member into the slot');
  await shot(c, 'hq-request-staff');

  // Member sees the outcome and the reply, not the staff note
  await w.reload({ waitUntil: 'load' });
  await w.getByText('Moved into the slot.').waitFor();
  check(true, 'member sees the decision');
  check(await w.getByText('Approving now, welcome aboard.').isVisible(), 'member sees the reply');
  check(!(await w.getByText('Checked with 1-1').count()), 'member does not see the staff-only note');

  // Status change: the clerk cannot decide it, sends it to command, the admin approves
  await w.goto(APP + '/hq/new/status', { waitUntil: 'load' });
  await w.locator('select[name="status"]').selectOption('reserve');
  await w.getByRole('button', { name: 'Send to S1' }).click();
  await w.getByText('Sent to S1.').waitFor();
  const statusUrl = w.url().replace(/\?.*$/, '');
  await c.goto(statusUrl, { waitUntil: 'load' });
  await c.getByText('Command (an admin) decides this one.', { exact: false }).waitFor();
  check(!(await c.getByRole('button', { name: 'Record decision' }).count()), 'staff cannot decide a status change');
  await c.getByRole('button', { name: 'Send to command' }).click();
  await c.getByText('With command').first().waitFor();
  await a.goto(statusUrl, { waitUntil: 'load' });
  await a.getByRole('button', { name: 'Record decision' }).click();
  await a.getByText('Status changed.').first().waitFor();
  check(sql(`select status from profiles where id='${ids.Wren}'`) === 'reserve', 'admin approves the move to reserve');

  // Leaders see the queue count in the console
  await a.goto(APP + '/admin', { waitUntil: 'load' });
  await a.getByRole('link', { name: /HQ requests/ }).waitFor();
  check(true, 'console links to HQ requests');

  check(errors.length === 0, 'no browser errors' + (errors.length ? ': ' + errors.join(' | ') : ''));

  // Reset what this test changed
  sql(`update profiles set status='active' where id='${ids.Wren}'`);
  sql(`update slots set member_id=null where id=${slot}`);
  if (before) sql(`update slots set member_id='${ids.Wren}' where id=${before}`);
  sql(`delete from requests where requester_id in (${all})`);
  sql(`delete from staff_assignments where member_id in (${all})`);
  console.log('request', reqId);
  await browser.close();
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
