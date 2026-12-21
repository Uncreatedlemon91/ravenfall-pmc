// End-to-end test of Phase 4: a leader creates and publishes an op, members
// claim slots (locked without the right qualifications), mark reserve, a
// leader overrides a lock, sign-up closes at the cut-off, and an admin
// deletes the op.
//
//   npx supabase start && npm run build && npm start
//   node tests/e2e/ops.cjs [screenshot-dir]
//
// Same set-up as recruiting.cjs. Never point it at production.
const { APP, sql, check, shot, launch, ensureUser } = require('./helpers.cjs');

const OP = 'Op Iron Raven';
const users = [
  ['pl@test.local', 'Raven Actual', 'admin', '1LT', 'Actual', []],
  ['sl@test.local', 'Hawk Lead', 'leader', 'SSG', 'Hawk', ['RASP', 'FTL', 'SL']],
  ['wren@test.local', 'Wren Doe', 'member', 'PVT', 'Wren', ['RASP', 'MED']],
  ['fresh@test.local', 'Fresh Face', 'member', 'RCT', 'Fresh', []],
];

(async () => {
  const ids = {};
  for (const [email, name, tier, rank, callsign, quals] of users) {
    await ensureUser(email, name);
    const id = (ids[callsign] = sql(`select id from profiles where discord_name='${name}'`));
    sql(`update profiles set tier='${tier}', status='active', rank_id=(select id from ranks where code='${rank}'), callsign='${callsign}', joined_at=coalesce(joined_at, now()) where id='${id}'`);
    sql(`delete from member_quals where member_id='${id}'`);
    sql(`delete from leaves where member_id='${id}'`);
    for (const q of quals) sql(`insert into member_quals (member_id, qualification_id, status, awarded_at) select '${id}', id, 'approved', now() from qualifications where code='${q}'`);
  }
  sql(`delete from operations where name='${OP}'`);

  const { browser, errors, page } = await launch();
  const group = (p, label) => p.locator(`[role=group][aria-label="${label}"]`);
  const row = (p, label, role) => group(p, label).locator('li', { hasText: new RegExp(`^${role}`) });

  // Leader creates a draft op
  const l = await page('sl@test.local', 2);
  await l.goto(APP + '/ops', { waitUntil: 'load' });
  await l.getByRole('link', { name: 'New operation' }).click();
  await l.getByRole('heading', { name: 'New operation' }).waitFor();
  await l.fill('#name', OP);
  const start = new Date(Date.now() + 2 * 864e5);
  const local = `${start.toISOString().slice(0, 10)}T20:00`; // browser runs in UTC
  await l.locator('#starts_at_local:not([disabled])').fill(local);
  await l.fill('#duration_min', '150');
  await l.fill('#map', 'Carentan');
  await l.fill('#game_mode', 'Invasion');
  await l.fill('#cutoff_min', '90');
  await shot(l, 'op-new');
  await l.getByRole('button', { name: 'Create draft' }).click();
  await l.waitForURL(/\/ops\/\d+\/edit$/);
  const opId = l.url().match(/ops\/(\d+)/)[1];
  check(sql(`select count(*) from op_slots where op_id=${opId}`) === '22', 'draft created with the 22 standing slots');
  check(sql(`select to_char(starts_at at time zone 'UTC', 'HH24:MI') || ' ' || (starts_at - signup_cutoff) from operations where id=${opId}`) === '20:00 01:30:00', 'start time and cut-off stored in UTC');

  // Leader adds practical notes
  await l.fill('#notes', 'Muster in the Ravenfall Discord at 19:45. Server name in #ops.');
  await l.getByRole('button', { name: 'Save', exact: true }).click();
  await l.getByText('Saved.').waitFor();
  check(sql(`select notes from operations where id=${opId}`).startsWith('Muster in'), 'notes saved');

  // Members cannot see the draft
  const f = await page('fresh@test.local', 2);
  await f.goto(APP + '/ops', { waitUntil: 'load' });
  await f.getByRole('heading', { name: 'Operations' }).waitFor();
  check(!(await f.getByText(OP).count()), 'member does not see the draft');

  // Publish
  await l.getByRole('button', { name: 'Publish for sign-up' }).click();
  await l.getByText('Published: members can sign up.').waitFor();
  check(true, 'leader published the op');

  // Fresh member: MED locked, claims rifleman, then switches to reserve
  await f.goto(APP + '/ops', { waitUntil: 'load' });
  await f.getByText(OP).click();
  await f.getByRole('heading', { name: OP }).waitFor();
  check(await f.getByText('Muster in the Ravenfall Discord').isVisible(), 'member reads the notes');
  check(await row(f, '1-1 / Alpha', 'MED').getByRole('img', { name: 'Locked' }).isVisible(), 'MED slot locked for member without MED');
  check(!(await row(f, '1-1 / Alpha', 'MED').getByRole('button', { name: 'Claim' }).count()), 'no claim button on locked slot');
  await row(f, '1-1 / Bravo', 'RFL').getByRole('button', { name: 'Claim' }).click();
  await f.getByText("You're in 1-1 / Bravo as Rifleman.").waitFor();
  check(true, 'member claimed an open slot');
  await shot(f, 'op-member');
  await f.getByRole('button', { name: 'Attend as reserve' }).click();
  await f.getByText("You're on the reserve list, number 1 in line.").waitFor();
  check(sql(`select count(*) from op_slots where op_id=${opId} and member_id='${ids.Fresh}'`) === '0', 'reserve frees the slot');

  // Qualified member claims the medic slot
  const w = await page('wren@test.local');
  await w.goto(`${APP}/ops/${opId}`, { waitUntil: 'load' });
  await row(w, '1-1 / Alpha', 'MED').getByRole('button', { name: 'Claim' }).click();
  await w.getByText("You're in 1-1 / Alpha as Medic.").waitFor();
  check(true, 'qualified member claimed MED');

  // Leader overrides the lock and adds a slot
  await l.reload({ waitUntil: 'load' });
  const med12 = row(l, '1-2 / Alpha', 'MED');
  await med12.locator('select').selectOption(ids.Fresh);
  await med12.getByRole('button', { name: 'Set' }).click();
  await med12.getByText('Assigned (qualification override logged).').waitFor();
  check(sql(`select count(*) from audit_log where action='op_slot.override' and details->>'member_id'='${ids.Fresh}'`) !== '0', 'override written to audit log');
  await l.fill('#new_unit_label', '1-1 / Alpha');
  await l.selectOption('#new_role_id', sql(`select id from roles where code='RFL'`));
  await l.getByRole('button', { name: 'Add slot' }).click();
  await l.getByText('Slot added.').waitFor();
  check(sql(`select count(*) from op_slots where op_id=${opId}`) === '23', 'leader added a slot');
  await l.reload({ waitUntil: 'load' });
  await l.getByText('override').first().waitFor();
  await shot(l, 'op-editor');

  await f.reload({ waitUntil: 'load' });
  await f.getByText("You're in 1-2 / Alpha as Medic.").waitFor();
  check(true, 'member sees the slot a leader gave them');

  // Public schedule and landing page
  const anon = await (await browser.newContext()).newPage();
  await anon.goto(APP + '/ops', { waitUntil: 'load' });
  await anon.getByText(OP).waitFor();
  check(await anon.locator('main').getByRole('link', { name: 'Sign in' }).isVisible(), 'visitors see the schedule and a sign-in prompt');
  await anon.getByRole('link', { name: new RegExp(OP) }).first().click();
  await anon.getByRole('heading', { name: OP }).waitFor();
  check(await anon.locator('main').getByRole('link', { name: 'Apply to join' }).isVisible(), 'visitors open a public briefing with an Apply button');
  check(!(await anon.getByText('Muster in the Ravenfall Discord').count()), 'the briefing hides the notes from visitors');
  check(!(await anon.getByRole('button', { name: 'Claim' }).count()), 'visitors cannot claim slots');
  await anon.goto(APP + '/', { waitUntil: 'load' });
  await anon.getByRole('link', { name: OP }).waitFor();
  check(true, 'landing page lists the op');

  // Cut-off passes: sign-up closes for members
  sql(`update operations set signup_cutoff = now() - interval '1 minute' where id=${opId}`);
  await w.reload({ waitUntil: 'load' });
  await w.getByText('Sign-up is closed. Ask a leader for changes.').waitFor();
  check(!(await w.getByRole('button', { name: /Claim|Leave slot/ }).count()), 'no sign-up buttons after the cut-off');

  // Admin deletes the op
  const a = await page('pl@test.local');
  a.on('dialog', (d) => d.accept());
  await a.goto(`${APP}/ops/${opId}/edit`, { waitUntil: 'load' });
  await a.getByRole('button', { name: 'Delete' }).first().waitFor();
  await a.locator('form:has(input[name=op_id]) button', { hasText: /^Delete$/ }).click();
  await a.waitForURL(/\/ops$/);
  check(sql(`select count(*) from operations where id=${opId}`) === '0', 'admin deleted the op');

  check(errors.length === 0, 'no browser errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
