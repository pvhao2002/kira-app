/** The whole way into a race and out of it with a game pad, and a walk. The pad is made up; the browser hands it out like a real one. */
import { check, launch, racing, visit } from './lib.mjs';

const browser = await launch();
const page = await visit(browser, 'desktop', { name: 'Hào', races: 5 }, undefined, () => {
  const button = () => ({ pressed: false, value: 0 });
  window.pad = { connected: true, mapping: 'standard', index: 0, id: 'Test', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, button) };
  navigator.getGamepads = () => [window.pad, null, null, null];
});
const NAMES = ['a', 'b', 'x', 'y', 'lb', 'rb', 'lt', 'rt', 'select', 'start', 'l3', 'r3', 'up', 'down', 'left', 'right'];
const set = (name, on) => page.evaluate(([n, v]) => Object.assign(window.pad.buttons[n], { pressed: v, value: Number(v) }), [NAMES.indexOf(name), on]);
const stick = (...axes) => page.evaluate((v) => (window.pad.axes = v), axes);
const frames = () => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(done)))));
const press = async (...names) => {
  for (const name of names) {
    await set(name, true);
    await frames();
    await set(name, false);
    await frames();
  }
};
const on = () => page.evaluate(() => document.activeElement.textContent.trim() || document.activeElement.getAttribute('aria-label') || '');

await frames();
check((await on()).includes('Đua ngay'), 'the main button first');
await press('down');
check(await page.evaluate(() => !!document.activeElement.closest('.gantry')), 'the cross goes to the sign');
check(await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle !== 'none' || document.activeElement.matches(':focus-visible')), 'one can see where it is');
await stick(0, -1, 0, 0);
await frames();
await stick(0, 0, 0, 0);
await frames();
for (let i = 0; i < 6 && (await on()) !== 'Cài đặt'; i++) await press('up', 'right');
check((await on()) === 'Cài đặt', 'the stick and the cross find the settings');
await press('a');
await page.waitForSelector('dialog');
await page.evaluate(() => document.querySelector('input[type=range]').focus());
await press('right', 'right');
check((await page.evaluate(() => window.kira.app.profile.settings.sound)) === 0.1, 'a slider moves with the cross');
await press('b');
check(await page.evaluate(() => !document.querySelector('dialog')), 'B closes a sign');
await page.evaluate(() => window.kira.app.help());
check((await page.textContent('dialog')).includes('RT, LT'), 'how to play speaks of the pad');
await press('a');
await page.waitForSelector('dialog', { state: 'detached' });

for (let i = 0; i < 6 && !(await on()).includes('Đua ngay'); i++) await press('down', 'left');
await page.evaluate(() => document.querySelector('.go').focus());
await press('a');
await page.waitForSelector('.loading');
await racing(page);
await set('rt', true);
await stick(0.6, 0, 0, 0);
await page.waitForFunction(() => window.kira.game.raceMs > 1500, null, { timeout: 60_000 });
const car = () => page.evaluate(() => ({ speed: window.kira.game.car.speed, turn: window.kira.keys.input.turn }));
const going = await car();
check(going.speed > 3 && going.turn < -0.3, `the trigger drives, the stick steers (${going.speed.toFixed(1)} m/s)`);
if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/pad-race.png` });
await press('start');
await page.waitForSelector('dialog');
check((await on()) === 'Đua tiếp', 'Start stops the race');
await press('down', 'down', 'down', 'down');
check((await on()) === 'Bỏ cuộc', 'down to the way out');
await press('a');
await page.waitForSelector('.home');
check(true, 'and back on the front page');

await set('rt', false);
await stick(0, 0, 0, 0);
await page.evaluate(() => window.kira.app.walk(1, 0));
await page.waitForSelector('.loading');
await racing(page);
const spot = () => page.evaluate(() => [window.kira.game.foot.x, window.kira.game.foot.z]);
const from = await spot();
await stick(0, -1, 0, 0);
await page.waitForTimeout(2500);
await stick(0, 0, 0.8, 0);
const to = await spot();
check(Math.hypot(to[0] - from[0], to[1] - from[1]) > 0.5, 'the stick walks');
check(page.problems.length === 0, `no errors ${page.problems.join(' | ')}`);
await browser.close();
