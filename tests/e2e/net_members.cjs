// The Net for new members: the Platoon and Recruit nets, the mentor chat,
// conversation starters, the off-net mention warning, the dashboard card and
// checklist, the phone menu, closed nets, op-channel hints and phone alerts.
// Run against a production build with the local stack up:
//   node tests/e2e/net_members.cjs [screenshot dir]
const { APP, sql, check, shot, launch } = require('./helpers.cjs');
const { devices } = require('playwright');

(async () => {
  const { browser, errors, page } = await launch();
  const tag = `e2e-${Date.now().toString(36)}`;
  const started = new Date().toISOString();
  const corvus = sql(`select id from profiles where callsign = 'Corvus'`);
  const hawkId = sql(`select id from profiles where callsign = 'Hawk'`);
  const cleanup = () => {
    sql(`update profiles set mentor_id = null where id = '${corvus}'`);
    sql(`delete from comms_messages where body like '%${tag}%' or (created_at >= '${started}' and (system or deleted_at is not null))`);
    sql(`delete from member_notices where kind in ('direct', 'mention', 'mentor', 'mentee') and created_at >= '${started}'`);
    sql(`delete from comms_reads where member_id = '${corvus}'`);
    sql(`update comms_channels set archived_at = null where kind = 'op' and archived_at >= '${started}'`);
    sql(`delete from push_subscriptions where member_id = '${corvus}'`);
  };
  try {
    cleanup();
    const platoon = sql(`select id from comms_channels where kind = 'platoon'`);
    const recruits = sql(`select id from comms_channels where kind = 'recruits'`);
    // Leadership pairs Corvus (a recruit) with Hawk: that opens their chat.
    sql(`update profiles set mentor_id = '${hawkId}' where id = '${corvus}'`);
    const chat = sql(`select id from comms_channels where kind = 'mentor' and member_id = '${corvus}' and archived_at is null`);
    check(Boolean(chat), 'pairing a mentor opens a mentor chat');

    const me = await page('recruit@test.local');
    await me.context().grantPermissions(['notifications'], { origin: APP });

    // The dashboard -------------------------------------------------------------------
    await me.goto(`${APP}/me`, { waitUntil: 'load' });
    const hello = me.getByRole('link', { name: /Say hello on the Platoon Net/ });
    await hello.waitFor();
    check((await hello.getAttribute('href')) === `/comms/${platoon}`, 'the checklist asks recruits to say hello on the Platoon Net');
    const msgMentor = me.getByRole('link', { name: /Message your mentor/ }).first();
    check((await msgMentor.getAttribute('href')) === `/comms/${chat}`, 'the welcome links straight to the mentor chat');
    const card = me.locator('#the-net');
    await card.waitFor();
    check(await card.getByRole('link', { name: /Platoon Net/ }).isVisible(), 'the dashboard has a card for The Net');
    check(await card.getByText('Message your mentor').isVisible(), 'which leads with the mentor chat');
    await shot(me, 'net-dashboard');

    // The channel list ----------------------------------------------------------------
    await me.goto(`${APP}/comms`, { waitUntil: 'load' });
    const nav = me.getByRole('navigation', { name: 'Channels' });
    await nav.waitFor();
    check(await nav.getByRole('link', { name: /Platoon Net/ }).isVisible(), 'recruits are on the Platoon Net');
    check(await nav.getByRole('link', { name: /Recruit Net/ }).isVisible(), 'and the Recruit Net');
    check(await nav.getByRole('link', { name: /Mentor · SSG Hawk/ }).isVisible(), 'and see their mentor chat by the mentor\'s name');

    // The Platoon Net: the welcome, and a starter that fills the box.
    await me.goto(`${APP}/comms/${platoon}`, { waitUntil: 'load' });
    await me.getByText('Live', { exact: true }).waitFor({ timeout: 15000 });
    const pinnedWelcome = me.locator('li[id^="m"]', { hasText: 'Welcome to the Platoon Net' });
    check(await pinnedWelcome.getByText('Ravenfall', { exact: true }).isVisible(), 'the welcome is posted by Ravenfall itself');
    check(await me.getByRole('button', { name: /Pinned/ }).isVisible(), 'and pinned');
    await me.getByRole('button', { name: 'Say hello', exact: true }).click();
    const box = me.getByRole('textbox', { name: 'Message' });
    check((await box.inputValue()).startsWith('Hey everyone'), 'a starter fills the message box');
    check(await box.evaluate((el) => el === document.activeElement), 'and puts the cursor there');
    await box.pressSequentially(`Corvus here ${tag}`);
    await box.press('Enter');
    await me.locator('li[id^="m"]', { hasText: tag }).waitFor();
    check(await me.getByRole('button', { name: 'Say hello', exact: true }).count() === 0, 'starters go away once you have posted');

    // Mentioning someone who isn't on the net.
    await me.goto(`${APP}/comms/${recruits}`, { waitUntil: 'load' });
    const rbox = me.getByRole('textbox', { name: 'Message' });
    await rbox.waitFor();
    await rbox.fill(`thanks @Wren ${tag}`);
    check(await me.getByText("Wren isn't on this net, so they won't be told.").isVisible(), 'mentioning someone not on the net warns you');
    await rbox.fill(`thanks @Hawk ${tag}`);
    check(await me.getByText(/isn't on this net/).count() === 0, 'but not for people on it');
    await rbox.fill('');

    // The mentor chat -----------------------------------------------------------------------
    const hawk = await page('sl@test.local');
    await hawk.goto(`${APP}/comms/${chat}`, { waitUntil: 'load' });
    await hawk.getByText('Live', { exact: true }).waitFor({ timeout: 15000 });
    check(await hawk.getByRole('heading', { name: 'Mentee · RCT Corvus' }).isVisible(), 'the mentor sees the chat by the recruit\'s name');
    check(await hawk.getByText('Private: just the two of you').isVisible(), 'and that it is private');
    await hawk.waitForTimeout(1500);
    await me.goto(`${APP}/comms/${chat}`, { waitUntil: 'load' });
    await me.getByText('Live', { exact: true }).waitFor({ timeout: 15000 });
    check(await me.locator('li[id^="m"]', { hasText: "SSG Hawk is Corvus's mentor" }).isVisible(), 'the chat opens with who the mentor is');
    const mbox = me.getByRole('textbox', { name: 'Message' });
    await mbox.fill(`When is the next training? ${tag}`);
    await mbox.press('Enter');
    await hawk.getByText(`When is the next training? ${tag}`).waitFor({ timeout: 10000 });
    check(true, 'the mentor sees the message live');
    check(sql(`select count(*) from member_notices where member_id = '${hawkId}' and kind = 'direct' and detail->>'body' like '%${tag}%'`) === '1', 'and it reaches their inbox');
    const inbox = await hawk.context().newPage();
    await inbox.goto(`${APP}/notifications`, { waitUntil: 'load' });
    await inbox.getByRole('link', { name: /Corvus messaged you/ }).first().waitFor();
    check(true, 'the inbox says who messaged');
    await inbox.close();
    await hawk.goto(`${APP}/members/${corvus}`, { waitUntil: 'load' });
    const chatLink = hawk.getByRole('link', { name: 'Mentor chat' });
    await chatLink.waitFor();
    check((await chatLink.getAttribute('href')) === `/comms/${chat}`, 'the recruit\'s file links the mentor to the chat');
    await shot(me, 'net-mentor-chat');

    // Switching channels: the list stays, unread counts update live, and the
    // pane swaps without reloading the page.
    await me.goto(`${APP}/comms/${platoon}`, { waitUntil: 'load' });
    await me.getByText('Live', { exact: true }).waitFor({ timeout: 15000 });
    await me.waitForTimeout(3000);
    await me.evaluate(() => { window.__list = document.querySelector('nav[aria-label="Channels"]'); window.__stay = true; });
    await hawk.goto(`${APP}/comms/${recruits}`, { waitUntil: 'load' });
    const hbox = hawk.getByRole('textbox', { name: 'Message' });
    await hbox.fill(`Welcome aboard ${tag}`);
    await hbox.press('Enter');
    const recruitLink = me.getByRole('navigation', { name: 'Channels' }).getByRole('link', { name: /Recruit Net/ });
    await me.waitForFunction((id) => /1 unread/.test(document.querySelector(`nav[aria-label="Channels"] a[href="/comms/${id}"]`)?.textContent ?? ''), recruits, { timeout: 15000 });
    check(true, 'new messages in other channels show up in the list live');
    await recruitLink.click();
    await me.getByText(`Welcome aboard ${tag}`).waitFor();
    check(!/unread/.test(await recruitLink.textContent()), 'opening the channel clears its count');
    check(await me.evaluate(() => window.__stay === true && window.__list === document.querySelector('nav[aria-label="Channels"]')), 'switching channels keeps the list and the page');
    check(await me.locator('.comms-pane-in').count() > 0, 'and slides the new channel in');

    // Closed nets fold away.
    const opChannel = sql(`select id from comms_channels where kind = 'op' and archived_at is null order by id limit 1`);
    sql(`update comms_channels set archived_at = now() where id = ${opChannel}`);
    await hawk.goto(`${APP}/comms`, { waitUntil: 'load' });
    const closed = hawk.locator('details', { hasText: /Closed \(\d+\)/ });
    await closed.waitFor();
    check(!(await closed.evaluate((d) => d.open)), 'closed nets are folded away');
    await closed.locator('summary').click();
    check(await closed.locator(`a[href="/comms/${opChannel}"]`).isVisible(), 'and open on a tap');
    sql(`update comms_channels set archived_at = null where id = ${opChannel}`);

    // The op page says sign-up gets you onto its net.
    const op = sql(`select o.id from operations o where o.status = 'published' and o.starts_at > now() and (o.signup_cutoff is null or o.signup_cutoff > now()) and not exists (select 1 from op_slots s where s.op_id = o.id and s.member_id = '${corvus}') and not exists (select 1 from op_responses r where r.op_id = o.id and r.member_id = '${corvus}' and r.response = 'reserve') order by o.starts_at limit 1`);
    if (op) {
      await me.goto(`${APP}/ops/${op}`, { waitUntil: 'load' });
      await me.getByText('Claim a slot or go reserve to join the op channel').waitFor();
      check(true, 'the op page says signing up joins the op channel');
    }

    // Phone alerts: turning them on saves this browser.
    await me.goto(`${APP}/comms`, { waitUntil: 'load' });
    await me.getByText('Phone alerts').waitFor();
    const toggle = me.getByRole('switch', { name: 'Alerts for mentions and mentor messages' });
    if (await me.getByText('Notifications are blocked for this site').isVisible()) {
      // Headless Chromium always reports notifications as denied.
      check(true, 'alerts explain when the browser blocks notifications');
    } else {
    await toggle.click();
    await me.waitForFunction(() => document.querySelector('[role=switch]')?.getAttribute('aria-checked') === 'true', null, { timeout: 20000 }).catch(() => {});
    const subscribed = sql(`select count(*) from push_subscriptions where member_id = '${corvus}'`);
    const alertError = await me.getByRole('alert').textContent().catch(() => '');
    if (subscribed === '1') {
      check(true, 'turning alerts on saves this browser');
      await toggle.click();
      await me.waitForFunction(() => document.querySelector('[role=switch]')?.getAttribute('aria-checked') === 'false', null, { timeout: 10000 });
      check(sql(`select count(*) from push_subscriptions where member_id = '${corvus}'`) === '0', 'and turning them off removes it');
    } else {
      console.log('SKIP alerts: this browser has no push service here', alertError);
    }
    }

    // The alerts prompt: members are offered alerts once, and "Not now" sticks.
    // Headless Chromium reports notifications as blocked, so pretend the
    // browser hasn't asked yet.
    const fresh = await page('recruit@test.local');
    await fresh.context().addInitScript(() => {
      Object.defineProperty(Notification, 'permission', { get: () => 'default' });
    });
    await fresh.goto(`${APP}/me`, { waitUntil: 'load' });
    const prompt = fresh.getByRole('dialog', { name: 'Turn on alerts' });
    await prompt.waitFor();
    check(await prompt.getByRole('button', { name: 'Turn on' }).isVisible(), 'members are offered alerts');
    await prompt.getByRole('button', { name: 'Not now' }).click();
    await prompt.waitFor({ state: 'detached' });
    await fresh.reload({ waitUntil: 'load' });
    await fresh.locator('#the-net').waitFor();
    await fresh.waitForTimeout(1000);
    check((await prompt.count()) === 0, 'and "Not now" is remembered');
    await fresh.context().close();

    // The phone ------------------------------------------------------------------------------
    const phoneCtx = await browser.newContext({ ...devices['iPhone 13'] });
    await phoneCtx.addCookies(await me.context().cookies());
    const phone = await phoneCtx.newPage();
    phone.on('pageerror', (e) => errors.push(String(e)));
    sql(`delete from comms_reads where member_id = '${corvus}' and channel_id = ${chat}`);
    await phone.goto(`${APP}/me`, { waitUntil: 'load' });
    const menu = phone.getByRole('button', { name: /Open menu, \d+ unread on The Net/ });
    await menu.waitFor();
    check(true, 'the phone menu button says there is something unread');
    await menu.click();
    const first = phone.locator('[id] > a').first();
    check(/The Net/.test(await first.textContent()) && /unread/.test(await first.textContent()), 'The Net is first in the phone menu, with its unread count');
    await first.click();
    await phone.waitForURL(/\/comms$/);
    await phone.goto(`${APP}/comms/${platoon}`, { waitUntil: 'load' });
    const people = phone.getByRole('button', { name: /\d+ in channel/ });
    await people.waitFor();
    check(true, 'the phone header labels the member count');
    await phone.locator('[title="Live"] .live-dot').waitFor({ timeout: 15000 });
    check(true, 'and shows the live state');
    await shot(phone, 'net-phone');

    check(errors.length === 0, `no page errors (${errors.join(' | ')})`);
  } finally {
    cleanup();
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
