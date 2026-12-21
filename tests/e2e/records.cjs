// End-to-end test of Phase 3: ORBAT assignment, proposals and approvals,
// promotion gating, leadership notes and the member's own profile.
//
//   npx supabase start && npm run build && npm start
//   node tests/e2e/records.cjs [screenshot-dir]
//
// Same set-up as recruiting.cjs. It resets its own test users' records, so
// never point it at production.
const { APP, sql, check, shot, launch, ensureUser } = require('./helpers.cjs');

const users = [
  ['pl@test.local', 'Raven Actual', 'admin', '1LT', 'Actual'],
  ['sl@test.local', 'Hawk Lead', 'leader', 'SSG', 'Hawk'],
  ['wren@test.local', 'Wren Doe', 'member', 'RCT', 'Wren'],
];

const slotId = (squad, team, role) =>
  sql(`select s.id from slots s join roles r on r.id=s.role_id join units u on u.id=s.unit_id
       left join units p on p.id=u.parent_id
       where r.code='${role}' and ${team ? `u.name='${team}' and p.callsign='${squad}'` : `u.callsign='${squad}'`}`);

(async () => {
  for (const [email, name] of users) await ensureUser(email, name);
  const ids = {};
  for (const [, name, tier, rank, callsign] of users) {
    ids[callsign] = sql(`select id from profiles where discord_name='${name}'`);
    const who = `'${ids[callsign]}'`;
    sql(`update slots set member_id=null where member_id=${who}`);
    for (const t of ['member_quals', 'member_awards', 'promotions', 'notes', 'leaves']) sql(`delete from ${t} where member_id=${who}`);
    sql(`update profiles set tier='${tier}', status='active', rank_id=(select id from ranks where code='${rank}'), callsign='${callsign}', bio=null, joined_at=coalesce(joined_at, now()) where id=${who}`);
    sql(`delete from member_notices where member_id=${who}`); // the reset above queues some of its own
  }
  const sl11 = slotId('1-1', null, 'SL');
  const sl12 = slotId('1-2', null, 'SL');
  const med = slotId('1-1', 'Alpha', 'MED');
  const qual = (c) => sql(`select id from qualifications where code='${c}'`);
  const rank = (c) => sql(`select id from ranks where code='${c}'`);
  const slotForm = (p, id) => p.locator(`form:has(input[name=slot_id][value="${id}"]):has(select)`);

  const { browser, errors, page } = await launch();

  // Admin assigns the squad leader and a recruit from the console.
  const a = await page('pl@test.local', 2);
  await a.goto(APP + '/admin/orbat', { waitUntil: 'load' });
  await a.getByRole('heading', { name: 'ORBAT editor' }).waitFor();
  check(await a.getByText('Unassigned members', { exact: true }).waitFor({ timeout: 10000 }).then(() => true, () => false), 'unassigned members listed');
  await slotForm(a, sl11).locator('select').selectOption(ids.Hawk);
  await slotForm(a, sl11).getByRole('button', { name: 'Set' }).click();
  await slotForm(a, sl11).getByText('Assigned.').waitFor();
  check(true, 'admin assigned 1-1 SL');
  await slotForm(a, med).locator('select').selectOption(ids.Wren);
  await slotForm(a, med).getByRole('button', { name: 'Set' }).click();
  await slotForm(a, med).getByText('Assigned.').waitFor();
  await a.reload({ waitUntil: 'load' });
  await a.getByText('lacks MED').waitFor();
  check(true, 'warns that the medic lacks the MED qualification');
  await shot(a, 'admin-orbat');

  // Public ORBAT shows the change straight away.
  await a.goto(APP + '/orbat', { waitUntil: 'load' });
  await a.locator('main').getByText('Hawk').first().waitFor();
  check(await a.locator('main').getByText('Hawk').first().isVisible(), 'public ORBAT shows the new squad leader');
  check(await a.locator('main').getByText('Wren').first().isVisible(), 'public ORBAT shows the new medic');
  await shot(a, 'orbat');

  // Leader: can assign only within their own squad.
  const l = await page('sl@test.local', 2);
  await l.goto(APP + '/admin/orbat', { waitUntil: 'load' });
  await l.getByText('You can assign members within 1-1.').waitFor();
  check((await slotForm(l, med).count()) === 1, 'leader can assign in own squad');
  check((await slotForm(l, sl12).count()) === 0, 'leader cannot assign in another squad');
  check(!(await l.getByRole('button', { name: 'Add slot' }).count()), 'leader cannot change structure');

  // Leader proposes a qualification and a promotion, and writes a note.
  await l.goto(`${APP}/members/${ids.Wren}`, { waitUntil: 'load' });
  await l.selectOption('#qualification_id', qual('MED'));
  await l.getByRole('button', { name: 'Propose qualification' }).click();
  await l.getByText('Qualification proposed.').waitFor();
  await l.selectOption('#rank_id', rank('PVT'));
  await l.getByRole('button', { name: 'Propose rank change' }).click();
  await l.getByText('Rank change proposed.').waitFor();
  await l.getByRole('textbox', { name: 'Note' }).fill('Missed two ops without notice; spoke about it and agreed to post LOAs.');
  await l.getByRole('button', { name: 'Add note' }).click();
  await l.getByText('Missed two ops without notice').waitFor();
  check(sql(`select count(*) from member_quals where member_id='${ids.Wren}' and status='proposed'`) === '1', 'qualification proposed, not granted');
  check(sql(`select count(*) from promotions where member_id='${ids.Wren}' and status='proposed'`) === '1', 'promotion proposed, not applied');
  await shot(l, 'member-record-leader');

  // Admin works the approvals queue.
  await a.goto(APP + '/admin/approvals', { waitUntil: 'load' });
  const group = (title) => a.locator('section', { has: a.getByRole('heading', { name: new RegExp('^' + title) }) });
  await group('Promotions').getByText('Needs RASP first').waitFor();
  check(await group('Promotions').getByText('Needs RASP first').isVisible(), 'promotion shows missing RASP');
  await shot(a, 'approvals');
  await group('Qualifications').getByRole('button', { name: 'Approve' }).click();
  await group('Qualifications').waitFor({ state: 'detached' });
  check(sql(`select status from member_quals mq join qualifications q on q.id=mq.qualification_id where member_id='${ids.Wren}' and q.code='MED'`) === 'approved', 'admin approved MED');
  await group('Promotions').getByRole('button', { name: 'Approve' }).click();
  await a.getByText('Not eligible yet. Requires: RASP').waitFor();
  check(true, 'promotion blocked until RASP is held');

  // Admin grants RASP directly, then the promotion goes through.
  await a.goto(`${APP}/members/${ids.Wren}`, { waitUntil: 'load' });
  await a.selectOption('#qualification_id', qual('RASP'));
  await a.getByRole('button', { name: 'Award qualification' }).click();
  await a.getByText('Qualification approved.').waitFor();
  await a.goto(APP + '/admin/approvals', { waitUntil: 'load' });
  await group('Promotions').getByRole('button', { name: 'Approve' }).click();
  await a.getByText('Nothing waiting').waitFor();
  check(sql(`select r.code from profiles p join ranks r on r.id=p.rank_id where p.id='${ids.Wren}'`) === 'PVT', 'promoted to PVT once eligible');

  // Admin views the catalogue.
  await a.goto(APP + '/admin/catalogue', { waitUntil: 'load' });
  await a.getByRole('heading', { name: 'Rank requirements' }).waitFor();
  check(await a.getByLabel('Award name').first().isVisible(), 'catalogue lists awards for editing');
  await shot(a, 'catalogue');

  // Member: own record, no leadership notes, edits profile, logs leave.
  const w = await page('wren@test.local', 2);
  await w.goto(APP + '/me', { waitUntil: 'load' });
  await w.locator('main').getByText('PVT Wren').first().waitFor();
  check(!(await w.getByText('Missed two ops without notice').count()), 'member cannot see leadership notes');
  check(await w.locator('main').getByText('1-1').first().isVisible(), 'member sees their slot');

  // Notifications: the slot, the qualification and the promotion reached the inbox.
  const bell = w.getByRole('link', { name: /^Notifications, \d+ unread$/ });
  await bell.waitFor();
  const unreadOf = async () => Number((await w.getByRole('link', { name: /^Notifications/ }).getAttribute('aria-label')).match(/\d+/)?.[0] ?? 0);
  const before = await unreadOf();
  check(before >= 3, `bell shows unread notifications (${before})`);
  await bell.click();
  await w.getByRole('heading', { name: 'Notifications' }).waitFor();
  const inbox = w.locator('main');
  check(await inbox.getByText('Promoted to Private').isVisible(), 'inbox lists the promotion');
  check(await inbox.getByText('Qualified: Combat Medic').isVisible(), 'inbox lists the qualification');
  check(await inbox.getByText(/You're slotted as Medic/).isVisible(), 'inbox lists the slot');
  await inbox.getByText('Promoted to Private').click();
  await w.waitForURL(/\/me#rank-history$/);
  check((await unreadOf()) === before - 1, 'opening a notification marks it read');
  await w.goto(APP + '/notifications', { waitUntil: 'load' });
  await w.getByRole('button', { name: 'Mark all as read' }).click();
  await w.getByText(/all caught up/).waitFor();
  await w.getByRole('link', { name: 'Notifications', exact: true }).waitFor();
  check(sql(`select count(*) from member_notices where member_id='${ids.Wren}' and read_at is null`) === '0', 'mark all as read clears the inbox');
  await w.goto(APP + '/me', { waitUntil: 'load' });
  await w.locator('main').getByText('PVT Wren').first().waitFor();
  await w.fill('input[name=callsign]', 'Wren-Doc');
  await w.fill('textarea[name=bio]', 'Medic. EU evenings.');
  await w.getByRole('button', { name: 'Save profile' }).click();
  await w.locator('main').getByText('PVT Wren-Doc').first().waitFor();
  check(true, 'member changed callsign');
  const today = new Date().toISOString().slice(0, 10);
  const later = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);
  await w.fill('input[name=starts_on]', today);
  await w.fill('input[name=ends_on]', later);
  await w.getByLabel('Reason').fill('Family trip');
  await w.getByRole('button', { name: 'Log leave' }).click();
  await w.getByText('Family trip').first().waitFor();
  check(sql(`select status from public_roster where id='${ids.Wren}'`) === 'loa', 'roster shows LOA during leave');
  await shot(w, 'me');
  await w.goto(APP + '/admin/orbat', { waitUntil: 'load' });
  await w.getByText('Restricted').waitFor();
  check(true, 'member blocked from ORBAT editor');

  check(errors.length === 0, 'no browser errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
