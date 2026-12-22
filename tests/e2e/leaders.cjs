// End-to-end test of the leader tools: leadership notices, "not answered"
// with a reminder, messages to an op, leave flagged when planning and taking
// attendance, duplicating ops, the promotion board and coverage, and the log.
//
//   npx supabase start && npm run build && npm start
//   node tests/e2e/leaders.cjs [screenshot-dir]
//
// Same set-up as recruiting.cjs. Never point it at production.
const { APP, sql, check, shot, launch, ensureUser } = require('./helpers.cjs');

const OP = 'Op Grey Heron';
const users = [
  ['pl@test.local', 'Raven Actual', 'admin', '1LT', 'Actual', []],
  ['sl@test.local', 'Hawk Lead', 'leader', 'SSG', 'Hawk', ['RASP', 'FTL', 'SL']],
  ['wren@test.local', 'Wren Doe', 'member', 'PVT', 'Wren', ['RASP', 'MED']],
  ['fresh@test.local', 'Fresh Face', 'member', 'RCT', 'Fresh', []],
  ['kit@test.local', 'Kit Carson', 'member', 'PVT', 'Kit', []],
  ['newbie@test.local', 'Nova Newbie', 'guest', null, null, []],
];

(async () => {
  const ids = {};
  for (const [email, name, tier, rank, callsign, quals] of users) {
    await ensureUser(email, name);
    const id = (ids[callsign ?? 'Nova'] = sql(`select id from profiles where discord_name='${name}'`));
    sql(`update profiles set tier='${tier}', status='active', rank_id=${rank ? `(select id from ranks where code='${rank}')` : 'null'}, callsign=${callsign ? `'${callsign}'` : 'null'}, joined_at=coalesce(joined_at, now()) where id='${id}'`);
    sql(`delete from member_quals where member_id='${id}'`);
    sql(`delete from leaves where member_id='${id}'`);
    sql(`delete from promotions where member_id='${id}'`);
    for (const q of quals) sql(`insert into member_quals (member_id, qualification_id, status, awarded_at) select '${id}', id, 'approved', now() from qualifications where code='${q}'`);
  }
  // Fresh holds everything the next rank needs, so the board shows them ready.
  sql(`insert into member_quals (member_id, qualification_id, status, awarded_at) select '${ids.Fresh}', rr.qualification_id, 'approved', now() from rank_requirements rr where rr.rank_id = (select id from ranks where sort_order > (select sort_order from ranks where code='RCT') order by sort_order limit 1)`);
  sql(`delete from operations where name='${OP}'`);
  sql(`delete from applications where applicant_id='${ids.Nova}'`);
  sql(`delete from requests where requester_id='${ids.Kit}'`);
  sql(`delete from staff_assignments where shop='s6'`);
  sql(`delete from notification_log where kind in ('op_nudge', 'site_attendance_due')`);
  sql(`delete from member_notices`);
  const as = (who, q) => sql(`select set_config('request.jwt.claim.sub', '${ids[who]}', false); ${q}`).split('\n').pop();

  // Queues for leadership: an application, a proposal, a request.
  as('Nova', `insert into applications (applicant_id, answers, is_adult) values ('${ids.Nova}', '{}', true) returning id`);
  as('Hawk', `select propose_qual('${ids.Kit}', (select id from qualifications where code='MED'))`);
  as('Kit', `insert into requests (kind, requester_id, subject) values ('website', '${ids.Kit}', 'Broken link') returning id`);

  const { browser, errors, page } = await launch();
  const a = await page('pl@test.local', 2);
  a.on('dialog', (d) => d.accept());
  await a.goto(APP + '/notifications', { waitUntil: 'load' });
  await a.getByText('New application from Nova Newbie').waitFor();
  check(true, 'admins hear about new applications');
  check(await a.getByText('A qualification for Kit needs sign-off').isVisible(), 'and proposals waiting for sign-off');
  check(await a.getByText(/New .* for S6/).isVisible(), 'and requests for a shop with no staff');
  await shot(a, 'leader-inbox');

  // An op: Kit slotted, Wren on leave, Fresh silent.
  const opId = as('Hawk', `select create_operation('${OP}', now() + interval '2 days', 120::smallint, 'Foy', 'Warfare', 60)`);
  as('Hawk', `select set_op_status(${opId}, 'published')`);
  const rfl = sql(`select s.id from op_slots s join roles r on r.id=s.role_id where s.op_id=${opId} and r.code='RFL' order by s.sort_order limit 1`);
  as('Kit', `select claim_op_slot(${rfl})`);
  sql(`insert into leaves (member_id, starts_on, ends_on) values ('${ids.Wren}', current_date - 1, current_date + 5)`);

  const l = await page('sl@test.local', 2);
  l.on('dialog', (d) => d.accept());
  await l.goto(`${APP}/ops/${opId}`, { waitUntil: 'load' });
  const silent = l.getByRole('list', { name: "Members who haven't answered" });
  await silent.waitFor();
  check(await silent.getByRole('link', { name: /Fresh/ }).isVisible(), 'not answered lists the silent');
  check(await silent.getByRole('link', { name: /Wren.*Leave/ }).isVisible(), 'and flags those on leave');
  check(!(await silent.getByRole('link', { name: /Kit/ }).count()), 'but not the slotted');
  await l.getByRole('button', { name: 'Remind them' }).click();
  await l.getByText(/Reminder sent to \d+ members?\./).waitFor();
  check(sql(`select count(*) from member_notices where kind='op_nudge' and member_id='${ids.Fresh}'`) === '1', 'the silent are reminded');
  check(sql(`select count(*) from member_notices where kind='op_nudge' and member_id='${ids.Wren}'`) === '0', 'those on leave are not');

  await l.getByRole('textbox', { name: 'Message to everyone in this op' }).fill('Server is EU-2 tonight.');
  await l.getByRole('button', { name: 'Send to the op' }).click();
  await l.getByText('Sent to everyone slotted or on reserve.').waitFor();
  await shot(l, 'op-leader');
  const k = await page('kit@test.local');
  await k.goto(APP + '/notifications', { waitUntil: 'load' });
  await k.getByText(`Hawk on ${OP}`).click();
  await k.waitForURL(new RegExp(`/ops/${opId}#updates$`));
  await k.getByText('Server is EU-2 tonight.').waitFor();
  check(true, 'the slotted read the message from their inbox');
  check(!(await k.getByRole('list', { name: "Members who haven't answered" }).count()), 'members do not see who has not answered');

  // Planning: leave shows in the slot pickers; duplicate for two weeks.
  await l.goto(`${APP}/ops/${opId}/edit`, { waitUntil: 'load' });
  const option = await l.locator('select[name=member_id] option', { hasText: 'Wren' }).first().innerText();
  check(option.includes('on leave'), 'slot pickers flag members on leave');
  await l.getByLabel('How many weeks').selectOption('2');
  await l.getByRole('button', { name: 'Make copies' }).click();
  await l.waitForURL((u) => /\/ops\/\d+\/edit$/.test(u.pathname) && !u.pathname.includes(`/${opId}/`));
  check(sql(`select count(*) from operations where name='${OP}' and status='draft'`) === '2', 'two weekly drafts');
  check(sql(`select count(*) from op_slots s join operations o on o.id=s.op_id where o.name='${OP}' and o.status='draft' and s.member_id is not null`) === '0', 'copied without the people');

  // After the op: Wren was slotted but on leave; the sheet says so, and the
  // leader who made the op is told to take attendance.
  const med = sql(`select s.id from op_slots s join roles r on r.id=s.role_id where s.op_id=${opId} and r.code='MED' order by s.sort_order limit 1`);
  sql(`update op_slots set member_id='${ids.Wren}' where id=${med}`);
  sql(`update operations set starts_at = now() - interval '4 hours', signup_cutoff = now() - interval '5 hours' where id=${opId}`);
  check(Number(sql(`select queue_attendance_due()`)) >= 1, 'the job flags the open sheet');
  check(sql(`select count(*) from member_notices where kind='attendance_due' and member_id='${ids.Hawk}'`) === '1', 'the leader who made the op is told');
  await l.goto(`${APP}/ops/${opId}/attendance`, { waitUntil: 'load' });
  await l.getByText('On leave: mark excused').waitFor();
  check(true, 'the attendance sheet flags leave');

  // Readiness: Fresh is ready; promote them from the board.
  await a.goto(APP + '/admin/readiness', { waitUntil: 'load' });
  const row = a.locator('tr', { hasText: 'Fresh' });
  await row.waitFor();
  check((await row.innerText()).includes('Nothing'), 'the board shows Fresh needs nothing more');
  check(await a.getByRole('heading', { name: /Qualification coverage/ }).isVisible(), 'coverage section');
  check(await a.locator('div', { hasText: /^MED/ }).first().isVisible(), 'coverage lists qualifications');
  await shot(a, 'readiness');
  await row.getByRole('button', { name: /^Promote to / }).click();
  const rankOf = () => sql(`select r.code from profiles p join ranks r on r.id=p.rank_id where p.id='${ids.Fresh}'`);
  for (let i = 0; i < 40 && rankOf() === 'RCT'; i++) await a.waitForTimeout(250);
  check(rankOf() !== 'RCT', 'an admin promotes from the board');

  // The log shows it, for admins only.
  await a.goto(APP + '/admin/log?q=rank', { waitUntil: 'load' });
  await a.getByText('changed the rank of').first().waitFor();
  check(await a.locator('li', { hasText: 'changed the rank of' }).first().getByRole('link', { name: 'Fresh' }).isVisible(), 'the log names who was promoted');
  await shot(a, 'log');
  await l.goto(APP + '/admin/log', { waitUntil: 'load' });
  check(!(await l.getByText('changed the rank of').count()), 'leaders who are not admins cannot read the log');

  sql(`delete from operations where name='${OP}'`);
  sql(`delete from applications where applicant_id='${ids.Nova}'`);
  sql(`delete from requests where requester_id='${ids.Kit}'`);
  sql(`delete from leaves where member_id='${ids.Wren}'`);
  sql(`delete from member_quals where member_id='${ids.Kit}' and status='proposed'`);
  sql(`delete from promotions where member_id='${ids.Fresh}'`);
  await browser.close();
  check(errors.length === 0, 'no console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
