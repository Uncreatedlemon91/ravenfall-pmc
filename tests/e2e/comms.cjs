// Comms: channels, live messages between two browsers, mentions to the
// inbox, editing and deleting, pins, who can open what, and the phone layout.
// Run against a production build with the local stack up:
//   node tests/e2e/comms.cjs [screenshot dir]
const { APP, sql, check, shot, launch } = require('./helpers.cjs');
const { devices } = require('playwright');

(async () => {
  const { browser, errors, page } = await launch();
  const tag = `e2e-${Date.now().toString(36)}`;
  const started = new Date().toISOString();
  const cleanup = () => {
    sql(`delete from comms_messages where body like '%${tag}%' or (deleted_at is not null and created_at >= '${started}')`);
    sql(`delete from member_notices where kind = 'mention' and detail->>'body' like '%${tag}%'`);
  };
  try {
    const squad = sql(`select c.id from comms_channels c join units u on u.id = c.unit_id where u.name = '1-1 Rifle Squad'`);
    const leaders = sql(`select id from comms_channels where kind = 'leaders'`);

    const hawk = await page('sl@test.local');
    const wren = await page('wren@test.local');

    // The channel list ------------------------------------------------------------
    // Pages stream in after load: wait for the part under test.
    const channels = async (p) => { const n = p.getByRole('navigation', { name: 'Channels' }); await n.waitFor(); return n; };
    await wren.goto(`${APP}/comms`, { waitUntil: 'load' });
    const nav = await channels(wren);
    check(await nav.getByRole('link', { name: /1-1 Rifle Squad/ }).isVisible(), 'a member sees their squad channel');
    check((await nav.getByText('Leadership', { exact: true }).count()) === 0, 'members do not see the leadership channel');
    check(await wren.locator('header').getByRole('link', { name: /Comms/ }).isVisible(), 'comms is in the header');
    await hawk.goto(`${APP}/comms`, { waitUntil: 'load' });
    check(await (await channels(hawk)).getByRole('link', { name: /Leadership/ }).isVisible(), 'leaders see the leadership channel');

    // Live messages -------------------------------------------------------------------
    await wren.goto(`${APP}/comms/${squad}`, { waitUntil: 'load' });
    await hawk.goto(`${APP}/comms/${squad}`, { waitUntil: 'load' });
    await wren.getByText('Live', { exact: true }).waitFor({ timeout: 15000 });
    await hawk.getByText('Live', { exact: true }).waitFor({ timeout: 15000 });
    await wren.waitForTimeout(1500);

    const box = hawk.getByRole('textbox', { name: 'Message' });
    await box.fill(`Kit check at 1845 ${tag} @Wr`);
    check(await hawk.getByRole('option', { name: /@Wren/ }).isVisible(), 'typing @ suggests people in the channel');
    await box.press('Enter');
    check((await box.inputValue()).endsWith('@Wren '), 'picking a suggestion completes the callsign');
    await box.press('Enter');
    await hawk.getByText(`Kit check at 1845 ${tag}`).waitFor();
    await hawk.waitForFunction(() => document.querySelector('textarea[aria-label="Message"]').value === '', null, { timeout: 5000 });
    check(true, 'sending clears the box');
    await wren.getByText(`Kit check at 1845 ${tag}`).waitFor({ timeout: 10000 });
    check(true, 'the message arrives in the other browser without a reload');
    check(await wren.locator('li[id^="m"]', { hasText: tag }).locator('span', { hasText: '@Wren' }).isVisible(), 'the mention is marked up');

    // The mention reaches the inbox.
    const notice = sql(`select count(*) from member_notices n join profiles p on p.id = n.member_id where p.callsign = 'Wren' and n.kind = 'mention' and n.detail->>'body' like '%${tag}%'`);
    check(notice === '1', 'the mention reaches the inbox');
    const inbox = await wren.context().newPage();
    await inbox.goto(`${APP}/notifications`, { waitUntil: 'load' });
    const item = inbox.getByRole('link', { name: /Hawk mentioned you in 1-1 Rifle Squad/ }).first();
    await item.waitFor();
    check(true, 'the inbox says who mentioned you and where');
    await item.click();
    await inbox.waitForURL(/\/comms\/\d+#m\d+$/);
    await inbox.locator('li.comms-flash', { hasText: tag }).waitFor();
    check(true, 'and opens the channel at the message, highlighted');
    await inbox.close();

    // Wren answers; Hawk sees it live.
    const reply = wren.getByRole('textbox', { name: 'Message' });
    await reply.fill(`Copy, bringing smokes ${tag}`);
    await reply.press('Shift+Enter');
    await reply.type('and a spare radio');
    await reply.press('Enter');
    await hawk.getByText(`Copy, bringing smokes ${tag}`).waitFor({ timeout: 10000 });
    check(await hawk.getByText('and a spare radio').isVisible(), 'Shift+Enter keeps a new line');

    // Editing and deleting your own -------------------------------------------------
    const mineId = await wren.locator('li[id^="m"]', { hasText: `Copy, bringing smokes ${tag}` }).getAttribute('id');
    const mine = wren.locator(`li#${mineId}`);
    await mine.hover();
    await mine.getByRole('button', { name: 'Edit' }).click();
    const edit = mine.getByRole('textbox', { name: 'Edit message' });
    await edit.fill(`Copy, bringing smokes and flares ${tag}`);
    await edit.press('Enter');
    await hawk.getByText(`Copy, bringing smokes and flares ${tag}`).waitFor({ timeout: 10000 });
    check(await hawk.locator('li[id^="m"]', { hasText: 'and flares' }).getByText('(edited)').isVisible(), 'edits show live, marked edited');
    check((await wren.locator('li[id^="m"]', { hasText: `Kit check at 1845 ${tag}` }).getByRole('button', { name: 'Edit' }).count()) === 0, 'members cannot edit others\' messages');

    // Pins: leaders only, shown live.
    const hawksMsg = hawk.locator('li[id^="m"]', { hasText: `Kit check at 1845 ${tag}` });
    await hawksMsg.hover();
    await hawksMsg.getByRole('button', { name: 'Pin' }).click();
    await wren.getByRole('button', { name: /Pinned/ }).waitFor({ timeout: 10000 });
    check(true, 'a pin appears for everyone');
    await shot(wren, 'comms-desktop');
    await hawksMsg.hover();
    await hawksMsg.getByRole('button', { name: 'Unpin' }).click();
    await wren.getByRole('button', { name: /Pinned/ }).waitFor({ state: 'detached', timeout: 10000 });

    wren.once('dialog', (d) => d.accept());
    await mine.hover();
    await mine.getByRole('button', { name: 'Delete' }).click();
    await hawk.locator(`li#${mineId}`).waitFor({ state: 'detached', timeout: 10000 });
    check((await wren.locator(`li#${mineId}`).count()) === 0, 'a deleted message is gone for everyone');

    // Unread counts -------------------------------------------------------------------
    await wren.goto(`${APP}/me`, { waitUntil: 'load' });
    await hawk.getByRole('textbox', { name: 'Message' }).fill(`While you were away ${tag}`);
    await hawk.getByRole('textbox', { name: 'Message' }).press('Enter');
    await hawk.getByText(`While you were away ${tag}`).waitFor();
    await wren.goto(`${APP}/comms`, { waitUntil: 'load' });
    const squadLink = async () => (await channels(wren)).getByRole('link', { name: /1-1 Rifle Squad/ });
    check(/1 unread/.test(await (await squadLink()).textContent()), 'the channel list counts unread messages');
    check(/\d+\s*unread/.test(await wren.locator('header').getByRole('link', { name: /Comms/ }).textContent()), 'so does the header');
    await wren.goto(`${APP}/comms/${squad}`, { waitUntil: 'load' });
    await wren.waitForTimeout(1500);
    await wren.goto(`${APP}/comms`, { waitUntil: 'load' });
    check(!/unread/.test(await (await squadLink()).textContent()), 'opening the channel marks it read');

    // Who can open what ------------------------------------------------------------------
    const kit = await page('kit@test.local');
    // The page streams, so a missing channel shows the not-found page rather than a 404 status.
    const offMap = async (p) => { await p.getByText('Off the map').waitFor(); return (await p.getByRole('textbox', { name: 'Message' }).count()) === 0; };
    await kit.goto(`${APP}/comms/${squad}`, { waitUntil: 'load' });
    check(await offMap(kit), 'a member outside the squad cannot open its channel');
    await wren.goto(`${APP}/comms/${leaders}`, { waitUntil: 'load' });
    check(await offMap(wren), 'members cannot open the leadership channel');

    // Links from the op and squad pages.
    const op = sql(`select o.id from operations o join comms_channels c on c.op_id = o.id where o.status = 'published' order by o.starts_at limit 1`);
    await hawk.goto(`${APP}/ops/${op}`, { waitUntil: 'load' });
    await hawk.getByRole('link', { name: /Op channel/ }).waitFor();
    check(true, 'the op page links to its channel');
    await wren.goto(`${APP}/squads/${sql(`select id from units where name = '1-1 Rifle Squad'`)}`, { waitUntil: 'load' });
    await wren.getByRole('link', { name: /Squad channel/ }).waitFor();
    check(true, 'the squad page links to its channel');

    // Phones: the list, then the channel full screen.
    const phone = await browser.newContext({ ...devices['iPhone 13'], storageState: await wren.context().storageState() });
    const m = await phone.newPage();
    m.on('pageerror', (e) => errors.push(String(e)));
    await m.goto(`${APP}/comms`, { waitUntil: 'load' });
    await m.getByRole('link', { name: /1-1 Rifle Squad/ }).click();
    await m.waitForURL(/\/comms\/\d+/);
    await m.getByRole('textbox', { name: 'Message' }).waitFor();
    const fits = await m.evaluate(() => {
      const b = document.querySelector('textarea[aria-label="Message"]').getBoundingClientRect();
      return b.bottom <= innerHeight && document.documentElement.scrollHeight <= innerHeight + 2;
    });
    check(fits, 'on a phone the channel fits the screen with the box in view');
    check(await m.getByRole('link', { name: 'All channels' }).isVisible(), 'with a way back to the list');
    await shot(m, 'comms-phone');
    await phone.close();

    check(errors.length === 0, 'no browser errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  } finally {
    cleanup();
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
