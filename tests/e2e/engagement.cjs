// End-to-end test of the engagement features: recruit onboarding, weekly
// availability, the handbook and its quiz, training sessions, the op debrief
// (report, commendations, survey, comments, footage), media moderation,
// mentors, squads, the career path and the scheduled tick.
//
//   npx supabase start -x studio,imgproxy,vector,logflare,edge-runtime,realtime,postgres-meta,mailpit,supavisor
//   npm run build && npm start      (with SUPABASE_SECRET_KEY, CRON_SECRET=local-test-cron and
//                                    DISCORD_OPS_WEBHOOK_URL / DISCORD_APPLICATIONS_WEBHOOK_URL
//                                    pointing at a local listener, e.g. http://127.0.0.1:9911/ops)
//   node tests/e2e/engagement.cjs [screenshot-dir]
//
// Storage (storage-api) must be running for the upload step. Never point it at production.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { APP, sql, check, shot, launch, ensureUser } = require('./helpers.cjs');

const CRON = process.env.CRON_SECRET ?? 'local-test-cron';
const users = [
  ['pl@test.local', 'Raven Actual', 'admin', '1LT', 'Actual', 200],
  ['sl@test.local', 'Hawk Lead', 'leader', 'SSG', 'Hawk', 200],
  ['wren@test.local', 'Wren Doe', 'member', 'PVT', 'Wren', 60],
  ['fresh@test.local', 'Fresh Face', 'member', 'RCT', 'Fresh', 2],
];

// A 2x2 PNG, enough for an upload.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFklEQVR4nGNkYPj/n4GBgYGJAQoAAB4ABP8ZDFcAAAAASUVORK5CYII=', 'base64');

(async () => {
  const ids = {};
  for (const [email, name, tier, rank, callsign, days] of users) {
    await ensureUser(email, name);
    const id = (ids[callsign] = sql(`select id from profiles where discord_name='${name}'`));
    sql(`update profiles set tier='${tier}', status='active', mentor_id=null, rank_id=(select id from ranks where code='${rank}'), callsign='${callsign}', timezone=null, joined_at=now() - interval '${days} days' where id='${id}'`);
  }
  const all = `('${Object.values(ids).join("','")}')`;
  sql(`update profiles set discord_id='900000000000000001' where id='${ids.Wren}'`);
  sql(`delete from operations where name like 'Op Kestrel%' or name like 'Course %'`);
  sql(`delete from availability where member_id in ${all}`);
  sql(`delete from article_reads where member_id in ${all}`);
  sql(`delete from quiz_attempts where member_id in ${all}`);
  sql(`delete from media where submitted_by in ${all}`);
  sql(`delete from articles where slug = 'radio-procedure'`);
  sql(`delete from notification_log`);
  // Fresh has no ops yet; every other op since they joined would count.
  sql(`delete from attendance where member_id in ${all}`);

  const role = (c) => `(select id from roles where code='${c}')`;
  const { browser, errors, page } = await launch();

  // --- Recruit onboarding and availability ------------------------------------
  const f = await page('fresh@test.local');
  await f.goto(APP + '/me', { waitUntil: 'load' });
  await f.getByRole('heading', { name: 'Welcome to Ravenfall, Fresh.' }).waitFor();
  check(await f.getByText('Leadership will pair you with a mentor shortly.').isVisible(), 'recruit without a mentor is told one is coming');
  check(await f.getByText('Read and pass: Your first operation').isVisible(), 'required quiz article is on the checklist');
  check(await f.getByText('Mark when you can play').isVisible(), 'availability is on the checklist');

  const grid = f.locator('#availability');
  await grid.getByRole('button', { name: 'Mon 20:00' }).waitFor();
  for (const h of ['Mon 20:00', 'Mon 21:00', 'Wed 20:00']) await grid.getByRole('button', { name: h }).click();
  await grid.getByRole('button', { name: 'Save availability' }).click();
  await f.getByText('Availability saved.').waitFor();
  check(sql(`select cardinality(hours) from availability where member_id='${ids.Fresh}'`) === '3', 'availability saved as three UTC hours');
  await f.reload({ waitUntil: 'load' });
  await f.locator('#availability button[aria-pressed="true"]').first().waitFor();
  check((await f.locator('#availability button[aria-pressed="true"]').count()) === 3, 'saved availability shows after reload');
  await shot(f, 'me-recruit');

  // --- Handbook and quiz -------------------------------------------------------
  await f.goto(APP + '/handbook', { waitUntil: 'load' });
  await f.getByText('Required reading').waitFor();
  check(await f.getByText('0/2').isVisible(), 'required reading starts at 0/2');
  await f.getByRole('link', { name: /Code of conduct/ }).click();
  await f.getByRole('button', { name: 'Mark as read' }).click();
  await f.getByText('Marked as read.').waitFor();
  check(sql(`select count(*) from article_reads where member_id='${ids.Fresh}'`) === '1', 'article marked read');

  await f.goto(APP + '/handbook/your-first-operation', { waitUntil: 'load' });
  const quiz = f.getByRole('region', { name: 'Quiz' });
  await quiz.waitFor();
  const answer = async (texts) => {
    for (const t of texts) await quiz.getByLabel(t, { exact: true }).check();
    await quiz.getByRole('button', { name: /Submit answers|Retake quiz/ }).click();
  };
  await answer(['Squad Leader', 'Nothing', 'Whoever is nearest']);
  await f.getByText('0/3 correct.').waitFor();
  check(await f.getByText('All answers must be right to pass.').isVisible(), 'wrong answers fail the quiz');
  await answer(['Rifleman', 'Leave the slot or mark yourself absent', 'Your Fireteam Leader']);
  await f.getByText('3/3 correct.').waitFor();
  check(sql(`select count(*) from quiz_attempts where member_id='${ids.Fresh}' and passed`) === '1', 'passing attempt recorded');
  await shot(f, 'handbook-quiz');
  await f.goto(APP + '/handbook', { waitUntil: 'load' });
  await f.getByText('2/2').waitFor();
  check(true, 'required reading complete');

  // --- Mentor ------------------------------------------------------------------
  const l = await page('sl@test.local');
  await l.goto(`${APP}/members/${ids.Fresh}`, { waitUntil: 'load' });
  const mentorPanel = l.getByRole('region', { name: 'Mentor' });
  await mentorPanel.getByLabel('Mentor').selectOption(ids.Hawk);
  await mentorPanel.getByRole('button', { name: 'Save' }).click();
  await l.getByText('Mentor assigned.').waitFor();
  check(sql(`select mentor_id from profiles where id='${ids.Fresh}'`) === ids.Hawk, 'leader assigned a mentor');
  await f.goto(APP + '/me', { waitUntil: 'load' });
  await f.getByText('is your go-to for questions').waitFor();
  check(await f.getByRole('link', { name: 'SSG Hawk' }).first().isVisible(), 'recruit sees their mentor');

  // --- Training session --------------------------------------------------------
  const quals = sql(`select id || ':' || code from qualifications order by code limit 1`).split(':');
  await l.goto(APP + '/ops/new/training', { waitUntil: 'load' });
  await l.getByText('When the platoon is free').waitFor();
  check(await l.getByText(/(member has|members have) set availability/).isVisible(), 'heatmap shows on the training form');
  await l.getByLabel('Session name').fill('Course Alpha');
  await l.getByLabel('Qualification awarded').selectOption(quals[0]);
  const t = new Date(Date.now() + 3 * 86400000);
  const pad = (n) => String(n).padStart(2, '0');
  await l.locator('#starts_at_local').fill(`${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}T19:00`);
  await l.getByLabel('Trainee seats').fill('4');
  await l.getByRole('button', { name: 'Create draft' }).click();
  await l.waitForURL(/\/ops\/\d+\/edit/);
  const course = sql(`select id from operations where name='Course Alpha'`);
  check(sql(`select kind || ':' || qualification_id || ':' || status from operations where id=${course}`) === `training:${quals[0]}:draft`, 'training draft created with its qualification');
  check(sql(`select count(*) from op_slots where op_id=${course}`) === '5', 'one instructor and four trainee seats');
  const wallpapers = require('../../src/content/wallpapers.json').map((w) => w.file);
  const cover = sql(`select cover_image from operations where id=${course}`);
  check(wallpapers.includes(cover), 'new training gets a random wallpaper cover');
  await l.getByRole('heading', { name: 'Cover image' }).waitFor();
  await l.getByRole('button', { name: 'Shuffle' }).click();
  await l.getByText('Cover updated.').waitFor();
  check(wallpapers.includes(sql(`select cover_image from operations where id=${course}`)), 'leader can reshuffle the cover');
  await shot(l, 'training-edit');

  // --- Debrief on a completed op -----------------------------------------------
  const op = sql(`insert into operations (name, starts_at, status, map) values ('Op Kestrel', now() - interval '1 day', 'completed', 'Foy') returning id`).split('\n')[0];
  sql(`insert into op_slots (op_id, unit_label, role_id, sort_order, member_id) values
       (${op}, '1-1', ${role('SL')}, 1, '${ids.Hawk}'), (${op}, '1-1 / Alpha', ${role('RFL')}, 2, '${ids.Wren}'),
       (${op}, '1-1 / Alpha', ${role('RFL')}, 3, '${ids.Fresh}')`);
  sql(`insert into attendance (op_id, member_id, state) values (${op}, '${ids.Hawk}', 'present'), (${op}, '${ids.Wren}', 'present'), (${op}, '${ids.Fresh}', 'late')`);

  await l.goto(`${APP}/ops/${op}`, { waitUntil: 'load' });
  await l.getByRole('heading', { name: 'After action' }).waitFor();
  check(await l.locator('main .shutter-slat > span[style*="/wallpapers/"]').count() > 0, 'op page shows a cover banner');
  await l.getByLabel('Summary').fill('Took the ridge in twenty minutes. Comms were clean.');
  await l.getByLabel('Sustain (one per line)').fill('Fire control\nMedic coverage');
  await l.getByLabel('Improve (one per line)').fill('Faster regroup');
  await l.getByRole('button', { name: 'Save report' }).click();
  await l.getByText('After-action report saved.').waitFor();
  await l.getByRole('listitem').filter({ hasText: /^Medic coverage$/ }).waitFor();
  check(true, 'report shows sustain list');

  const w = await page('wren@test.local');
  await w.goto(`${APP}/ops/${op}`, { waitUntil: 'load' });
  await w.getByText('Took the ridge in twenty minutes.').waitFor();
  check(true, 'members read the report');
  await w.getByLabel('Who').selectOption(ids.Fresh);
  await w.getByLabel('Note').fill('Held the left flank alone');
  await w.getByRole('button', { name: 'Commend', exact: true }).click();
  await w.getByText('Commendation sent.').waitFor();
  check(sql(`select count(*) from commendations where op_id=${op} and to_id='${ids.Fresh}'`) === '1', 'commendation saved');

  await w.locator('label', { has: w.locator('input[name="rating"][value="4"]') }).click();
  await w.getByLabel('Comment', { exact: true }).last().fill('Great pacing');
  await w.getByRole('button', { name: 'Send' }).click();
  await w.getByText('Thanks. Leadership reads every one.').waitFor();
  check(sql(`select rating from op_feedback where op_id=${op} and member_id='${ids.Wren}'`) === '4', 'survey answer saved');

  await w.getByRole('textbox', { name: 'Comment' }).first().fill('GG all, that push on the ridge was clean.');
  await w.getByRole('button', { name: 'Post comment' }).click();
  await w.getByText('Comment posted.').waitFor();
  await w.locator('li p', { hasText: 'that push on the ridge was clean' }).waitFor();
  check(true, 'comment shows');

  // Footage: a YouTube link and an uploaded screenshot
  await w.getByRole('radio', { name: 'YouTube clip' }).click();
  await w.getByLabel('YouTube link').fill('https://youtu.be/dQw4w9WgXcQ');
  await w.getByLabel('Caption').fill('Ridge push');
  await w.getByRole('button', { name: 'Submit for approval' }).click();
  await w.getByText('Submitted. It appears once a leader approves it.').waitFor();
  const file = path.join(os.tmpdir(), 'kestrel.png');
  fs.writeFileSync(file, PNG);
  await w.getByRole('radio', { name: 'Screenshot' }).click();
  await w.getByLabel('Screenshot').setInputFiles(file);
  await w.getByLabel('Caption').fill('Sunrise at Foy');
  await w.getByRole('button', { name: 'Submit for approval' }).click();
  await w.getByText('Submitted. It appears once a leader approves it.').last().waitFor();
  await w.waitForFunction(() => true);
  const kinds = () => sql(`select string_agg(kind::text || ':' || status::text, ',' order by kind) from media where submitted_by='${ids.Wren}'`);
  for (let i = 0; i < 20 && kinds() !== 'image:proposed,youtube:proposed'; i++) await new Promise((r) => setTimeout(r, 250));
  check(kinds() === 'image:proposed,youtube:proposed', 'both submissions wait for approval');
  const imageUrl = sql(`select url from media where submitted_by='${ids.Wren}' and kind='image'`);
  check(imageUrl.includes(`/storage/v1/object/public/media/${ids.Wren}/`), "image stored in the uploader's folder");
  check((await fetch(imageUrl)).ok, 'uploaded image is publicly readable');
  await shot(w, 'op-debrief-member');

  await l.reload({ waitUntil: 'load' });
  await l.getByText('Survey · leaders only').waitFor();
  await l.getByText('4.0', { exact: true }).waitFor();
  check(true, 'leaders see the survey average');
  check(await l.getByText('Great pacing').isVisible(), 'leaders see survey comments');
  await shot(l, 'op-debrief-leader');

  // Moderation, then the public gallery
  await l.goto(APP + '/admin/media', { waitUntil: 'load' });
  await l.getByRole('heading', { name: 'Waiting for approval (2)' }).waitFor();
  // The tab counts stream in separately from the page.
  await l.getByRole('link', { name: /Media\s*2/ }).waitFor({ timeout: 10000 });
  check(true, 'console tab counts media waiting');
  await l.getByRole('button', { name: 'Approve & feature' }).first().click();
  await l.getByRole('heading', { name: 'Waiting for approval (1)' }).waitFor();
  await l.getByRole('button', { name: 'Approve', exact: true }).first().click();
  await l.getByRole('heading', { name: 'Waiting for approval (0)' }).waitFor();
  check(sql(`select count(*) from media where submitted_by='${ids.Wren}' and status='approved'`) === '2', 'leader approved both');
  await shot(l, 'admin-media');

  const anon = await browser.newPage();
  await anon.goto(APP + '/media', { waitUntil: 'load' });
  await anon.getByText('Sunrise at Foy').waitFor();
  check(await anon.locator('iframe[src*="dQw4w9WgXcQ"]').count() === 1, 'public gallery shows approved clip');
  await shot(anon, 'media-public');

  // The recruit sees the commendation on their record and in the feed
  await f.goto(`${APP}/members/${ids.Fresh}`, { waitUntil: 'load' });
  await f.getByText('“Held the left flank alone”').waitFor();
  check(true, 'commendation on the recruit’s record');
  await f.goto(APP + '/me', { waitUntil: 'load' });
  await f.getByRole('region', { name: 'Unit activity' }).getByText(/Held the left flank alone/).waitFor();
  check(true, 'commendation in the member activity feed');

  // --- Squads and career path --------------------------------------------------
  await w.goto(APP + '/squads', { waitUntil: 'load' });
  const firstSquad = w.locator('main a[href^="/squads/"]').first();
  await firstSquad.or(w.getByText('No squads in the ORBAT yet.')).first().waitFor();
  if (await firstSquad.count()) {
    await firstSquad.click();
    await w.getByRole('heading', { name: 'Roster' }).waitFor();
    check(await w.getByText('Attendance, 30 days').isVisible(), 'squad page shows squad stats');
    await shot(w, 'squad');
  } else {
    check(await w.getByText('No squads in the ORBAT yet.').isVisible(), 'squads page handles an empty ORBAT');
  }
  await w.goto(APP + '/career', { waitUntil: 'load' });
  await w.getByText('You are here').waitFor();
  check(true, 'career path marks the current rank');
  await shot(w, 'career');

  // --- Admin handbook editor ---------------------------------------------------
  const a = await page('pl@test.local');
  await a.goto(APP + '/admin/handbook', { waitUntil: 'load' });
  await a.getByLabel('Title', { exact: true }).fill('Radio procedure');
  await a.getByLabel('Category', { exact: true }).fill('Comms');
  await a.locator('textarea[name="body"]').fill('## Brevity\n\n- Callsign first\n- Then the message\n\nSee [the ops page](/ops).');
  await a.getByRole('button', { name: 'Create article' }).click();
  await a.waitForURL(/\/admin\/handbook\/\d+/);
  await a.getByPlaceholder('Question').last().fill('What comes first?');
  await a.getByLabel('Options, one per line').last().fill('The message\nYour callsign');
  await a.getByLabel('Correct option #').last().fill('2');
  await a.getByRole('button', { name: 'Add question' }).click();
  await a.getByText('Question added.').waitFor();
  check(sql(`select answer from quiz_questions q join articles a on a.id=q.article_id where a.slug='radio-procedure'`) === '1', 'question saved with its answer');
  await w.goto(APP + '/handbook/radio-procedure', { waitUntil: 'load' });
  await w.getByRole('heading', { name: 'Brevity' }).waitFor();
  check(await w.getByRole('link', { name: 'the ops page' }).getAttribute('href') === '/ops', 'markdown renders headings and links');
  check(!(await w.content()).includes('"answer"'), 'quiz answers are not sent to members');

  // --- Scheduled tick ----------------------------------------------------------
  const soon = sql(`insert into operations (name, starts_at, status) values ('Op Kestrel Dawn', now() + interval '40 minutes', 'published') returning id`).split('\n')[0];
  sql(`insert into op_slots (op_id, unit_label, role_id, sort_order, member_id) values (${soon}, '1-1', ${role('RFL')}, 1, '${ids.Wren}'), (${soon}, '1-1', ${role('RFL')}, 2, null)`);
  check((await fetch(APP + '/api/cron/tick', { method: 'POST' })).status === 401, 'tick refuses calls without the secret');
  const tick = async () => (await fetch(APP + '/api/cron/tick', { method: 'POST', headers: { authorization: `Bearer ${CRON}` } })).json();
  const first = await tick();
  check(first.op_hour >= 1, 'op starting within the hour is announced');
  check(sql(`select count(*) from notification_log where kind='op_hour' and key='${soon}'`) === '1', 'announcement logged');
  const second = await tick();
  check(second.op_hour === 0 && second.signup_closing === 0, 'second tick sends nothing new');

  check(errors.length === 0, 'no browser errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  // Leave no ops behind: the other suites count upcoming ops and attendance.
  sql(`delete from operations where name like 'Op Kestrel%' or name like 'Course %'`);
})().catch((e) => { console.error(e.message); process.exit(1); });
