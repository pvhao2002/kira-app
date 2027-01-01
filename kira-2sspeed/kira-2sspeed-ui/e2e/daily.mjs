/* A first day: the coach, the street of the day, its tasks, and the table of the week. Needs the service on port 8092. */
import { autopilot, check, hurry, launch, racing, visit } from './lib.mjs';

const browser = await launch();
// The browser remembers 250 files, and the dev server sends every module as one.
const page = await visit(browser, process.env.PHONE ? 'phone' : 'desktop', { name: 'Hào' }, undefined, () => performance.setResourceTimingBufferSize(2000));
const shot = async (name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/${process.env.PHONE ? 'p-' : ''}${name}.jpg`, type: 'jpeg' });
await page.locator('.gantry').waitFor();
await shot('home');
await page.locator('.gantry button', { hasText: 'Hôm nay' }).click();
await page.locator('.tasks li').first().waitFor();
check((await page.locator('.tasks ul li').count()) === 3, 'today has three tasks');
await shot('today');
await page.waitForFunction(() => {
  const got = performance.getEntriesByType('resource').map((r) => r.name);
  return got.some((n) => /streets\/kit\.bin/.test(n)) && got.some((n) => /streets\/[a-z-]+\.fronts\.webp/.test(n));
});
check(true, 'its files come while one reads');
await page.locator('.today .btn.go').click();
await page.locator('.drivers .go').click();
await racing(page);
await page.locator('.hud .coach:not([hidden])').waitFor({ timeout: 30_000 });
check(/để lái/.test(await page.locator('.hud .coach').innerText()), 'the first race explains how to drive');
await shot('coach');
await autopilot(page);
await hurry(page);
await page.waitForSelector('.result', { timeout: 60_000 });
const news = (await page.locator('.pay .record').allInnerTexts()).join('\n');
check(/nhân đôi/.test(news) && /Về đích ở .*\+150 xu/.test(news) && /Chuỗi 1 ngày: \+50 xu/.test(news), `the result pays for the day: ${news.replaceAll('\n', ' | ')}`);
await page.locator('.pay .record', { hasText: 'tuần này' }).waitFor();
check(true, 'and tells the place of the week');
await shot('result');
await page.locator('.pay .link').click();
await page.locator('.week tr.own').waitFor();
check((await page.locator('.week tr.own th').innerText()).startsWith('Hào'), 'the own row stands out in the table');
await shot('week');
await page.locator('.week tr.own .btn').click();
await page.locator('.duel h2', { hasText: 'Hào thách bạn' }).waitFor();
check(true, 'everyone in the table can be raced against');
await page.locator('.back').click();
await page.locator('.gantry button', { hasText: /[1-3]\/3/ }).waitFor();
const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('kira-2sspeed:v2')));
check(kept.races === 1 && kept.daily.streak === 1 && kept.coins === (await page.evaluate(() => window.kira.app.profile.coins)), 'and all of it is kept');
check(page.problems.length === 0, `no errors in the console ${page.problems.join(' | ')}`);
await browser.close();
