import { chromium } from 'playwright-core';
import { check, racing, visit } from './lib.mjs';

/* Two friends talk in their room, with the beeping microphone that Chrome has for tests. Needs the service, like online.mjs. */
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'],
});
const shot = (page, name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
const host = await visit(browser, 'desktop', { name: 'Hào', races: 5 });
check(!(await host.locator('.talk').isVisible()), 'nobody is asked for a microphone outside a room');
await host.evaluate(() => {
  window.kira.app.meet();
  window.kira.app.invite();
});
await host.waitForFunction(() => /#\/phong\/[A-Z0-9]{5}$/.test(location.href));
const guest = await visit(browser, process.env.GUEST ?? 'phone', { name: 'Trâm', races: 5 }, host.url());
await guest.locator('.drivers .go').click();
await guest.waitForSelector('.room');
await host.waitForFunction(() => document.querySelectorAll('.tag:not([hidden])').length === 2);
await shot(guest, 'voice-off');

const state = (page) => page.locator('.mic').getAttribute('data-state');
const hears = (page, who) => page.waitForFunction((slot) => window.kira.app.speaking().includes(slot), who, { timeout: 15_000 });
await host.locator('.mic').click();
await host.waitForFunction(() => document.querySelector('.mic').dataset.state === 'on');
await guest.locator('.tag.voice', { hasText: 'Hào' }).waitFor();
check((await state(guest)) === 'off', 'the others see who talks, and their own microphone stays off');
await guest.locator('.mic').click();
await Promise.all([hears(host, 1), hears(guest, 0)]);
check(true, 'two who have turned it on hear each other');
await host.locator('.tag.loud', { hasText: 'Trâm' }).waitFor();
check(true, 'the name of the one who speaks lights up');
await shot(host, 'voice-room');
await shot(guest, 'voice-guest');

await host.keyboard.press('v');
check((await state(host)) === 'muted', 'the key V makes it silent');
await guest.waitForFunction(() => !window.kira.app.speaking().includes(0), null, { timeout: 5000 });
await guest.waitForTimeout(1500);
check(!(await guest.evaluate(() => window.kira.app.speaking().includes(0))), 'and the other one hears nothing more');
await host.keyboard.press('v');
await hears(guest, 0);

await guest.locator('.room .btn', { hasText: 'Sẵn sàng' }).click();
await host.waitForFunction(() => !document.querySelector('.room .btn.go').disabled);
await host.locator('.room .btn', { hasText: 'Chọn map' }).click();
await host.locator('.options > .btn.go').click();
await Promise.all([host, guest].map(racing));
await Promise.all([hears(host, 1), hears(guest, 0)]);
check(true, 'and they go on talking in the race');
await host.locator('.talk li', { hasText: 'Trâm' }).waitFor();
check(true, 'where the name of the one who speaks stands beside the microphone');
check((await guest.evaluate(() => document.querySelector('.hud').nextElementSibling.className)).startsWith('touch'), 'the display makes room for the thumbs as ever');
await shot(host, 'voice-race');
await shot(guest, 'voice-race-guest');
await guest.locator('.hang').click();
await host.waitForFunction(() => !window.kira.app.speaking().includes(1));
check((await state(guest)) === 'off' && (await state(host)) === 'on', 'one leaves the talk, the other one stays');

await guest.evaluate(() => window.kira.app.leaveRoom());
await host.evaluate(() => window.kira.app.leaveRoom());
await host.waitForFunction(() => document.querySelector('.talk')?.hidden !== false);
check((await host.evaluate(() => window.kira.app.speaking())).length === 0, 'with the room the talk is over');
for (const page of [host, guest]) check(page.problems.length === 0, `no errors: ${page.problems.join(' | ')}`);
await browser.close();
