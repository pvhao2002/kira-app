/* One player finishes a race and sends the link; a friend who was never here takes it on. Needs the service on port 8092. */
import { writeFileSync } from 'node:fs';
import { autopilot, check, hurry, launch, racing, visit } from './lib.mjs';

const browser = await launch();
const host = await visit(browser, 'desktop', { name: 'Hào' });
await host.evaluate(() => {
  const entrants = window.kira.app.party().members.slice(0, 2).map(({ slot, name, look, kind }) => ({ slot, name, look, kind }));
  window.kira.race({ map: 0, laps: 1, skill: 0, mode: 'race', entrants });
});
await racing(host);
await autopilot(host);
await hurry(host);
await host.waitForSelector('.result', { timeout: 90_000 });
await host.locator('.btn', { hasText: 'Thách bạn bè' }).click();
await host.waitForFunction(() => /thach-dau\/[A-Z2-9]{8}$/.test(document.querySelector('.dialog input')?.value ?? ''));
const link = await host.locator('.dialog input').inputValue();
check(true, `a finished race has a link: ${link}`);
if (process.env.SHOTS) await host.screenshot({ path: `${process.env.SHOTS}/send.jpg`, type: 'jpeg' });

await host.context().close();

const html = await (await fetch(link)).text();
check(/og:title" content="Hào thách bạn: Nguyễn Huệ, \d:\d\d\.\d{3}"/.test(html), 'a chat app reads who, where and how fast');
const picture = /og:image" content="[^"]*(\/xem-truoc\/[^"]+)"/.exec(html)[1];
const image = await fetch(new URL(picture, link));
check(image.ok && image.headers.get('content-type') === 'image/jpeg', `its picture is there: ${picture}`);

const guest = await visit(browser, process.env.PHONE ? 'phone' : 'desktop', { name: '' }, link);
await guest.locator('.duel h2', { hasText: 'Hào thách bạn' }).waitFor();
check(true, 'the link opens the challenge before it asks for a name');
if (process.env.SHOTS) await guest.screenshot({ path: `${process.env.SHOTS}/duel.jpg`, type: 'jpeg' });
await guest.locator('.back').click();
check(await guest.locator('.name-page').isVisible(), 'who turns it down is asked for a name all the same');
await guest.goto(link);
await guest.locator('.duel .btn.go').click();
await guest.fill('#name', 'Bảo Trâm');
await guest.locator('.name-page .btn.go').click();
await guest.locator('.drivers .go').click();
await racing(guest);
const start = await guest.evaluate(() => {
  const { field, ownIndex } = window.kira.game;
  const other = field.find((c) => c.ghost);
  return { cars: field.length, apart: Math.hypot(other.body.x - field[ownIndex].body.x, other.body.z - field[ownIndex].body.z) };
});
check(start.cars === 2 && start.apart > 2, `two at the start, side by side (${start.apart.toFixed(1)} m)`);
if (process.env.SHOTS) {
  await guest.waitForFunction(() => window.kira.game.raceMs > 700, null, { timeout: 60_000 });
  await guest.screenshot({ path: `${process.env.SHOTS}/ghost.jpg`, type: 'jpeg' });
}
await autopilot(guest);
await hurry(guest);
await guest.waitForSelector('.result', { timeout: 90_000 });
const news = await guest.locator('.pay .record').first().innerText();
check(/^(Nhanh|Chậm) hơn Hào \d+,\d{3} giây$|^Hòa/.test(news), `the result says who was faster: ${news}`);
check((await guest.locator('.board tbody tr').count()) === 2 && !(await guest.locator('.board').innerText()).includes('Chưa'), 'both have a time');
check((await guest.locator('.btn', { hasText: 'Thách bạn bè' }).count()) === 1, 'one can answer with a challenge of one\'s own');
if (process.env.SHOTS) await guest.screenshot({ path: `${process.env.SHOTS}/duel-result.jpg`, type: 'jpeg' });

await guest.locator('.btn', { hasText: 'Ảnh khoe' }).click();
const photo = await guest.locator('canvas.brag').evaluate((c) => c.toDataURL('image/jpeg', 0.9));
check(photo.length > 60_000, `there is a picture to show off with (${(photo.length / 1366).toFixed(0)} KB)`);
if (process.env.SHOTS) writeFileSync(`${process.env.SHOTS}/brag.jpg`, Buffer.from(photo.split(',')[1], 'base64'));
if (process.env.SHOTS) await guest.screenshot({ path: `${process.env.SHOTS}/brag-sign.jpg`, type: 'jpeg' });
const [saved] = await Promise.all([guest.waitForEvent('download'), guest.locator('.dialog .btn.go').click()]);
check(saved.suggestedFilename() === 'kira-2s-speed-nguyen-hue.jpg', 'it can be saved');

const late = await visit(browser, 'desktop', { name: 'Tí' }, link.replace(/.{8}$/, 'ZZZZZZZZ'));
await late.locator('#toast', { hasText: 'không còn nữa' }).waitFor();
check(await late.locator('.home').isVisible(), 'a link that is gone leads to the menu and says so');
const problems = [host, guest, late].flatMap((p) => p.problems).filter((p) => !/404/.test(p));
check(problems.length === 0, `no errors in the console ${problems.join(' | ')}`);
await browser.close();
