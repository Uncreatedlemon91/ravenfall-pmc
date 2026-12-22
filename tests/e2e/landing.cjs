// End-to-end test of the landing page shutters: on desktop the panels sit
// side by side and the wheel, keys and section bar move between them, one
// panel per gesture; tall panels scroll first; the footer is reached past the
// last panel; links to a section land on its panel. Phones get a normal page.
//
//   npm run build && npm start
//   node tests/e2e/landing.cjs [screenshot-dir]
//
// Needs no signed-in users. Never point it at production.
const { chromium } = require('playwright');
const { APP, check } = require('./helpers.cjs');

const OUT = process.argv[2];
const wait = (p, ms = 1300) => p.waitForTimeout(ms);
const state = (p) =>
  p.evaluate(() => {
    const el = document.querySelector('.shutters');
    return { panel: Math.round(el.scrollLeft / el.clientWidth), current: document.querySelector('[aria-current=step]')?.textContent ?? '', y: scrollY };
  });
// One flick of the wheel: a burst of events, as a mouse or trackpad sends.
const flick = async (p, dy = 400) => {
  for (let k = 0; k < 8; k++) {
    await p.mouse.wheel(0, dy);
    await p.waitForTimeout(20); // real wheels and trackpads send events ~16 ms apart
  }
  await wait(p);
};

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const p = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  p.on('pageerror', (e) => errors.push(String(e)));
  await p.goto(APP + '/');
  await wait(p);

  const labels = await p.locator('nav[aria-label="Landing page sections"] ol li').allTextContents();
  check(labels.length === 4, `desktop shows a section bar (${labels.length} panels)`);
  check((await state(p)).panel === 0, 'starts on the first panel');
  check(await p.locator('footer').last().evaluate((f) => f.getBoundingClientRect().top >= innerHeight), 'footer is below the panels');

  await p.mouse.move(1230, 300);
  await flick(p);
  check((await state(p)).panel === 1, 'one wheel flick moves one panel');
  check((await state(p)).current.includes(labels[1].replace(/^\d+/, '')), 'section bar marks the current panel');

  await p.keyboard.press('ArrowRight');
  await wait(p);
  check((await state(p)).panel === 2, 'right arrow moves on');
  await p.keyboard.press('ArrowLeft');
  await wait(p);
  check((await state(p)).panel === 1, 'left arrow moves back');

  await p.getByRole('button', { name: 'Next section' }).click();
  await wait(p);
  check((await state(p)).panel === 2, 'next button moves on');
  await p.locator('nav[aria-label="Landing page sections"] ol button').last().click();
  await wait(p, 2000);
  check((await state(p)).panel === labels.length - 1, 'section bar jumps to a panel');
  if (OUT) await p.screenshot({ path: `${OUT}/landing-last.png` });

  for (let i = 0; i < 4 && (await state(p)).y === 0; i++) await flick(p);
  check((await state(p)).y > 0, 'scrolling past the last panel reaches the footer');

  await p.goto(APP + '/#faq');
  await wait(p);
  check((await state(p)).panel === labels.length - 1, 'a link to the FAQ lands on its panel');
  check(await p.locator('#faq-title').isVisible(), 'FAQ heading is in view');

  const m = await browser.newPage({ viewport: { width: 390, height: 844 } });
  m.on('pageerror', (e) => errors.push(String(e)));
  await m.goto(APP + '/');
  await wait(m);
  check((await m.locator('nav[aria-label="Landing page sections"]').count()) === 0, 'phones get no section bar');
  check(await m.evaluate(() => document.documentElement.scrollHeight > innerHeight * 4), 'phones scroll down a normal page');
  await m.locator('#faq-title').scrollIntoViewIfNeeded();
  check(await m.locator('#faq-title').isVisible(), 'phones reach the FAQ');
  if (OUT) await m.screenshot({ path: `${OUT}/landing-phone.png`, fullPage: true });

  check(errors.length === 0, 'no browser errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
