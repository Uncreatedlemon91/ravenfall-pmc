// End-to-end test of Phase 5: a leader takes attendance after an op, adds a
// walk-in and completes the sheet; members see their own stats; the
// overview flags inactive members.
//
//   npx supabase start && npm run build && npm start
//   node tests/e2e/attendance.cjs [screenshot-dir]
//
// Same set-up as recruiting.cjs. Never point it at production.
const { APP, sql, check, shot, launch, ensureUser } = require('./helpers.cjs');

const users = [
  ['pl@test.local', 'Raven Actual', 'admin', '1LT', 'Actual'],
  ['sl@test.local', 'Hawk Lead', 'leader', 'SSG', 'Hawk'],
  ['wren@test.local', 'Wren Doe', 'member', 'PVT', 'Wren'],
  ['fresh@test.local', 'Fresh Face', 'member', 'RCT', 'Fresh'],
];

(async () => {
  const ids = {};
  for (const [email, name, tier, rank, callsign] of users) {
    await ensureUser(email, name);
    const id = (ids[callsign] = sql(`select id from profiles where discord_name='${name}'`));
    sql(`update profiles set tier='${tier}', status='active', rank_id=(select id from ranks where code='${rank}'), callsign='${callsign}', joined_at=now() - interval '60 days' where id='${id}'`);
    sql(`delete from leaves where member_id='${id}'`);
  }
  // Every test user's attendance comes only from the ops below.
  sql(`delete from operations where name like 'Op Night Owl%' or name like 'Op Iron Raven%'`);
  sql(`delete from attendance where member_id in ('${Object.values(ids).join("','")}')`);

  // An earlier completed op (Wren present, Fresh absent) and tonight's op, started 3 hours ago.
  const role = (c) => `(select id from roles where code='${c}')`;
  const past = sql(`insert into operations (name, starts_at, status) values ('Op Night Owl I', now() - interval '5 days', 'completed') returning id`).split('\n')[0];
  sql(`insert into attendance (op_id, member_id, state) values (${past}, '${ids.Wren}', 'present'), (${past}, '${ids.Fresh}', 'absent')`);
  const op = sql(`insert into operations (name, starts_at, status, map) values ('Op Night Owl II', now() - interval '3 hours', 'published', 'Carentan') returning id`).split('\n')[0];
  sql(`insert into op_slots (op_id, unit_label, role_id, sort_order, member_id) values
       (${op}, '1-1 Rifle Squad', ${role('SL')}, 1, '${ids.Hawk}'),
       (${op}, '1-1 / Alpha', ${role('MED')}, 2, '${ids.Wren}'),
       (${op}, '1-1 / Bravo', ${role('RFL')}, 3, '${ids.Fresh}'),
       (${op}, '1-1 / Bravo', ${role('AR')}, 4, null)`);

  const { browser, errors, page } = await launch();

  // Leader opens the sheet from the op page
  const l = await page('sl@test.local', 2);
  await l.goto(`${APP}/ops/${op}`, { waitUntil: 'load' });
  await l.getByRole('link', { name: 'Take attendance' }).click();
  await l.getByText('slotted unmarked').waitFor();
  check((await l.locator('main li', { hasText: '1-1 / Alpha · MED' }).count()) === 1, 'sheet is pre-filled with everyone slotted');

  const mark = async (label, who) => {
    const btn = l.getByRole('button', { name: `${label}: ${who}` });
    await btn.click();
    await l.locator(`button[aria-label="${label}: ${who}"][aria-pressed="true"]`).waitFor();
  };
  await mark('Present', 'PVT Wren');
  await mark('Absent', 'RCT Fresh');
  check(sql(`select state from attendance where op_id=${op} and member_id='${ids.Fresh}'`) === 'absent', 'one-click mark saved');

  await l.getByRole('button', { name: 'Complete attendance' }).click();
  await l.getByText('1 slotted member(s) still unmarked').waitFor();
  check(true, 'cannot complete while someone slotted is unmarked');
  await l.getByRole('button', { name: 'Mark remaining present' }).click();
  await l.locator('button[aria-label="Present: SSG Hawk"][aria-pressed="true"]').waitFor();
  check(true, 'mark remaining present');

  // Walk-in
  await l.locator('select[name=member_id]').selectOption(ids.Actual);
  await l.getByRole('button', { name: 'Add walk-in' }).click();
  await l.locator('main li', { hasText: 'Walk-in' }).waitFor();
  check(sql(`select state from attendance where op_id=${op} and member_id='${ids.Actual}'`) === 'present', 'walk-in recorded');
  await shot(l, 'attendance-sheet');

  await l.getByRole('button', { name: 'Complete attendance' }).click();
  await l.getByText('This op is completed. You can still correct marks.').waitFor();
  check(sql(`select status from operations where id=${op}`) === 'completed', 'completing the sheet completes the op');

  // Overview flags the member who missed both ops
  await l.goto(APP + '/admin/attendance', { waitUntil: 'load' });
  const freshRow = l.locator('tr', { hasText: 'RCT Fresh' });
  await freshRow.waitFor();
  check(await freshRow.getByText('Inactive').isVisible(), 'member who missed every op is flagged inactive');
  check(await l.locator('tr', { hasText: 'PVT Wren' }).getByText('100%').first().isVisible(), 'full attendance shows 100%');
  await shot(l, 'attendance-overview');

  // Members see their own stats, not anyone else's
  const w = await page('wren@test.local', 2);
  await w.goto(APP + '/me', { waitUntil: 'load' });
  const panel = w.getByRole('region', { name: 'Attendance' });
  await panel.waitFor();
  check(await panel.getByText('2/2').first().isVisible(), 'member sees own 30-day attendance');
  check(await panel.getByText('Op Night Owl II').isVisible(), 'member sees recent ops');
  await shot(w, 'me-attendance');
  const f = await page('fresh@test.local');
  await f.goto(`${APP}/members/${ids.Wren}`, { waitUntil: 'load' });
  await f.getByRole('region', { name: 'Qualifications' }).waitFor();
  check(!(await f.getByRole('region', { name: 'Attendance' }).count()), "member cannot see someone else's attendance");
  await f.goto(APP + '/admin/attendance', { waitUntil: 'load' });
  await f.getByText('Restricted').waitFor();
  check(true, 'member blocked from overview');

  check(errors.length === 0, 'no browser errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
