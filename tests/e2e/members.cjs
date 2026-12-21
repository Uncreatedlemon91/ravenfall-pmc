// End-to-end test of the member tools: op notices in the inbox, the five-part
// briefing and role kit, slot swaps, the reserve list as a waitlist, "Your
// ops" and "This week" on the dashboard, the calendar feed, squad notes and
// availability, training on the career page, and loadouts in the catalogue.
//
//   npx supabase start && npm run build && npm start
//   node tests/e2e/members.cjs [screenshot-dir]
//
// Same set-up as recruiting.cjs. Never point it at production.
const { APP, sql, check, shot, launch, ensureUser } = require('./helpers.cjs');

const OP = 'Op Night Heron';
const COURSE = 'Combat Lifesaver Course';
const users = [
  ['pl@test.local', 'Raven Actual', 'admin', '1LT', 'Actual', []],
  ['sl@test.local', 'Hawk Lead', 'leader', 'SSG', 'Hawk', ['RASP', 'FTL', 'SL']],
  ['wren@test.local', 'Wren Doe', 'member', 'PVT', 'Wren', ['RASP', 'MED']],
  ['fresh@test.local', 'Fresh Face', 'member', 'RCT', 'Fresh', []],
  ['kit@test.local', 'Kit Carson', 'member', 'PVT', 'Kit', []],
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
  sql(`delete from operations where name in ('${OP}', '${COURSE}')`);
  sql(`delete from calendar_feeds`);
  sql(`delete from member_notices`);
  const as = (who, q) => sql(`select set_config('request.jwt.claim.sub', '${ids[who]}', false); ${q}`).split('\n').pop();

  // A leader publishes an op with a full briefing.
  const opId = as('Hawk', `select create_operation('${OP}', now() + interval '2 days', 120::smallint, 'Foy', 'Warfare', 60)`);
  sql(`update operations set situation='Enemy holds the crossroads.', mission='Seize the crossroads by 2100.', execution='Alpha suppresses, Bravo flanks east.' where id=${opId}`);
  as('Hawk', `select set_op_status(${opId}, 'published')`);
  check(sql(`select count(*) from member_notices where kind='op_published' and member_id='${ids.Fresh}'`) === '1', 'publishing queues a notice for members');
  check(sql(`select count(*) from member_notices where kind='op_published' and member_id='${ids.Hawk}'`) === '0', 'the publishing leader is left out');

  const { browser, errors, page } = await launch();
  const f = await page('fresh@test.local', 2);
  f.on('dialog', (d) => d.accept());

  // The inbox
  await f.goto(APP + '/notifications', { waitUntil: 'load' });
  await f.getByText(`New op: ${OP}`).waitFor();
  check(true, 'the new op is in the inbox');

  // Two riflemen: Kit and Fresh. Fresh sees the briefing and their kit.
  const rfl = (n) => sql(`select s.id from op_slots s join roles r on r.id=s.role_id where s.op_id=${opId} and r.code='RFL' order by s.sort_order offset ${n} limit 1`);
  const [r1, r2] = [rfl(0), rfl(1)];
  as('Kit', `select claim_op_slot(${r1})`);
  as('Fresh', `select claim_op_slot(${r2})`);
  await f.goto(`${APP}/ops/${opId}`, { waitUntil: 'load' });
  await f.getByRole('heading', { name: OP }).waitFor();
  check(await f.getByRole('heading', { name: /Situation/ }).isVisible(), 'briefing shows the situation');
  check(await f.getByText('Alpha suppresses, Bravo flanks east.').isVisible(), 'briefing shows the plan');
  check(await f.getByRole('heading', { name: /Your kit · Rifleman/ }).isVisible(), 'your kit shows under your sign-up');

  // Fresh asks Kit to swap; Kit accepts.
  await f.locator('li', { hasText: 'PVT Kit' }).getByRole('button', { name: 'Swap' }).click();
  await f.getByText("Swap requested. They'll see it in their notifications.").waitFor();
  await f.getByText(/Waiting for an answer/).waitFor();
  check(true, 'a swap request is shown as waiting');
  await shot(f, 'op-swap-asked');
  const k = await page('kit@test.local', 2);
  await k.goto(APP + '/notifications', { waitUntil: 'load' });
  await k.getByText(`Fresh wants to swap slots for ${OP}`).waitFor();
  check(true, 'the swap request is in their inbox');
  await k.getByText(`Fresh wants to swap slots for ${OP}`).click();
  await k.waitForURL(new RegExp(`/ops/${opId}#your-signup$`));
  await k.getByText(/wants to swap: you'd take/).waitFor();
  await shot(k, 'op-swap-incoming');
  await k.getByRole('button', { name: 'Accept swap' }).click();
  await k.getByText("Swapped. You're in your new slot.").waitFor();
  check(sql(`select member_id from op_slots where id=${r1}`) === ids.Fresh && sql(`select member_id from op_slots where id=${r2}`) === ids.Kit, 'accepting swaps the slots');

  // The reserve list is a waitlist: Wren is next in line when Kit leaves.
  as('Wren', `select respond_to_op(${opId}, 'reserve')`);
  const w = await page('wren@test.local');
  await w.goto(`${APP}/ops/${opId}`, { waitUntil: 'load' });
  await w.getByText("You're on the reserve list, number 1 in line.").waitFor();
  check(true, 'reserve shows its place in line');
  await k.reload({ waitUntil: 'load' });
  await k.getByRole('button', { name: 'Leave slot' }).click();
  await k.getByText('You left your slot.').waitFor();
  check(sql(`select member_id from op_slots where id=${r2}`) === ids.Wren, 'the freed slot went to the reserve');
  await w.goto(APP + '/notifications', { waitUntil: 'load' });
  await w.getByText(`Off the reserve list: you're in ${OP}`).waitFor();
  check(true, 'they were told');

  // A changed time reaches the slotted.
  sql(`update operations set starts_at = starts_at + interval '1 hour', signup_cutoff = signup_cutoff + interval '1 hour' where id=${opId}`);
  check(sql(`select count(*) from member_notices where kind='op_changed' and member_id in ('${ids.Fresh}', '${ids.Wren}')`) === '2', 'a new start time tells the slotted');

  // Dashboard: this week, your ops, calendar.
  await f.goto(APP + '/me', { waitUntil: 'load' });
  const week = f.getByRole('list', { name: 'This week' });
  await week.waitFor();
  check(/SLOTTED\s+1\/\d+/i.test(await week.innerText()), 'this week counts the op you are slotted in');
  check(await f.getByRole('link', { name: new RegExp(`RFL\\s*${OP}`) }).isVisible(), 'your ops lists the op with your role');
  const link = await f.getByRole('textbox', { name: 'Your calendar link' }).inputValue();
  check(/\/calendar\/[0-9a-f-]{36}\.ics$/.test(link), 'calendar link shown');
  const ics = await (await fetch(link.replace(/^https?:\/\/[^/]+/, APP))).text();
  check(ics.includes('BEGIN:VCALENDAR') && ics.includes(OP) && ics.includes('Your slot:'), 'the feed lists the op with your slot');
  await f.getByRole('button', { name: 'Make a new link' }).click();
  await f.getByText('New link made. The old one has stopped working.').waitFor();
  const stale = await (await fetch(link.replace(/^https?:\/\/[^/]+/, APP))).text();
  check(!stale.includes(OP), 'the old link stops working');
  await shot(f, 'me-your-ops');

  // Career: a course for a qualification Fresh lacks.
  const courseId = as('Hawk', `select create_operation('${COURSE}', now() + interval '4 days')`);
  sql(`update operations set kind='training', qualification_id=(select id from qualifications where code='MED') where id=${courseId}`);
  as('Hawk', `select set_op_status(${courseId}, 'published')`);
  check(sql(`select count(*) from member_notices where kind='op_published' and member_id='${ids.Wren}' and detail->>'op'='${COURSE}'`) === '0', 'training skips members who hold the qual');
  await f.goto(APP + '/career', { waitUntil: 'load' });
  await f.getByRole('heading', { name: /Training for you/ }).waitFor();
  check(await f.getByRole('link', { name: new RegExp(COURSE) }).first().isVisible(), 'career lists training for a missing qual');

  // Squad notes: the admin posts, a squad member is told and reads it.
  const squad = sql(`select id from units where kind='squad' order by sort_order, id limit 1`);
  sql(`update slots set member_id=null where member_id='${ids.Fresh}'`);
  sql(`update slots set member_id='${ids.Fresh}' where id=(select s.id from slots s join units u on u.id=s.unit_id where u.parent_id=${squad} and s.member_id is null order by s.id limit 1)`);
  sql(`delete from squad_notes where unit_id=${squad}`);
  const a = await page('pl@test.local');
  await a.goto(`${APP}/squads/${squad}`, { waitUntil: 'load' });
  await a.getByRole('textbox', { name: 'Note to the squad' }).fill('Practice tonight at 2000.');
  await a.getByRole('button', { name: 'Post to squad' }).click();
  await a.getByText('Posted. The squad has been notified.').waitFor();
  check(sql(`select count(*) from member_notices where kind='squad_note' and member_id='${ids.Fresh}'`) === '1', 'squad members are notified');
  await f.goto(`${APP}/squads/${squad}`, { waitUntil: 'load' });
  await f.getByText('Practice tonight at 2000.').waitFor();
  check(!(await f.getByRole('button', { name: 'Post to squad' }).count()), 'members read notes but cannot post');
  check(await f.getByRole('heading', { name: /When the squad can play/ }).isVisible(), 'squad availability section');
  check(await f.getByText('Squad leader', { exact: true }).isVisible(), 'squad leader shown');
  await shot(f, 'squad');

  // Catalogue: an admin edits a role's loadout.
  await a.goto(APP + '/admin/catalogue', { waitUntil: 'load' });
  const rflRole = a.locator('details').filter({ has: a.locator('summary', { hasText: /^RFL\s*Rifleman/ }) });
  await rflRole.locator('summary').click();
  await rflRole.getByRole('textbox', { name: 'Loadout' }).fill('M4, 8 mags, 2 frags, 2 smoke');
  await rflRole.getByRole('button', { name: 'Save loadout' }).click();
  await a.getByText('Loadout saved.').waitFor();
  check(sql(`select loadout from roles where code='RFL'`) === 'M4, 8 mags, 2 frags, 2 smoke', 'loadout saved');

  // Cancelling tells the slotted.
  as('Hawk', `select set_op_status(${opId}, 'cancelled')`);
  check(sql(`select count(*) from member_notices where kind='op_cancelled' and member_id in ('${ids.Fresh}', '${ids.Wren}')`) === '2', 'cancelling tells the slotted');

  sql(`delete from operations where name in ('${OP}', '${COURSE}')`);
  sql(`update slots set member_id=null where member_id='${ids.Fresh}'`);
  sql(`delete from squad_notes where unit_id=${squad}`);
  sql(`update roles set loadout=description where code='RFL'`);
  await browser.close();
  check(errors.length === 0, 'no console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
