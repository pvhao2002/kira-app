/** The menus with nothing but the keyboard: arrows, Enter, Escape. */
import { autopilot, check, hurry, launch, racing, visit } from './lib.mjs';

const browser = await launch();
const page = await visit(browser, 'desktop', { name: 'Hào', coins: 5000 });
const read = (what) => page.evaluate(what);
const on = () => read(() => document.activeElement.textContent.trim() || document.activeElement.getAttribute('aria-label') || '');
const press = async (...keys) => {
  for (const key of keys) await page.keyboard.press(key);
};
/** Presses one arrow until a button with this text has the keyboard. */
const goTo = async (text, key, most = 8) => {
  for (let i = 0; i < most && !(await on()).includes(text); i++) await press(key);
  return (await on()).includes(text);
};

check((await on()).includes('Đua ngay'), 'the main button has the keyboard first');
await press('ArrowDown');
check((await read(() => !!document.querySelector('.home'))) && (await read(() => !!document.activeElement.closest('.gantry'))), 'an arrow goes to the sign and leaves the page as it is');
check((await goTo('Hôm nay', 'ArrowLeft')) && (await goTo('Shopping', 'ArrowRight')), 'left and right walk along the sign');

// The record lies beside them.
for (let i = 0; i < 3 && !/Cài đặt|Hồ sơ/.test(await on()); i++) await press('ArrowUp');
check((await goTo('Cài đặt', 'ArrowRight')) && (await on()) === 'Cài đặt', 'up to the settings');
await press('Enter');
await page.waitForSelector('dialog');
await press('ArrowUp');
check(await read(() => !!document.activeElement.closest('dialog')), 'the arrows stay inside a sign');
await press('Escape');
await page.waitForSelector('dialog', { state: 'detached' });

check((await goTo('Đua ngay', 'ArrowDown')) || (await read(() => !!document.activeElement.closest('.gantry'))), 'down again');
await press('ArrowDown');
check(await goTo('Shopping', 'ArrowRight'), 'to the shop');
await press('Enter');
await page.waitForSelector('.garage');
check((await on()) === 'Xe', 'the tabs come first');
await press('ArrowRight', 'Enter');
check(await read(() => document.querySelector('.tabs [aria-selected="true"]').textContent === 'Sơn'), 'Enter opens the next tab');
for (let i = 0; i < 3 && !(await read(() => !!document.activeElement.closest('.goods'))); i++) await press('ArrowDown');
check(await read(() => document.activeElement.getAttribute('aria-selected') === 'true'), 'down to the goods, at the one in use');
const first = await on();
await press('ArrowDown');
if ((await on()) === first) await press('ArrowRight');
check((await on()) !== first && (await read(() => document.activeElement.getAttribute('aria-selected') === 'true')), 'what the keyboard gets to is tried on');
await press('Enter');
check(/^(Mua|Dùng)/.test(await on()), 'Enter goes on to the button that buys it');
await press('Enter');
check(await read(() => window.kira.app.profile.look[1] !== 0), 'and Enter again buys and wears it');
await press('Escape');
await page.waitForSelector('.home');

await press('ArrowDown');
check((await goTo('Nhập vai', 'ArrowLeft')) || (await goTo('Nhập vai', 'ArrowRight')), 'to the walk');
await press('Enter');
await page.waitForSelector('.drivers');
const who = () => read(() => window.kira.app.profile.look[6]);
const before = await who();
await press('ArrowRight');
check((await who()) !== before, 'an arrow picks the next one');
await press('Enter');
await page.waitForSelector('.streets');
const street = () => read(() => document.querySelector('.stone[aria-checked="true"]').textContent);
const old = await street();
await press('ArrowRight');
check((await street()) !== old, 'an arrow picks the next street');
const stone = () => read(() => document.activeElement === document.querySelector('.stone[aria-checked="true"]'));
for (let i = 0; i < 3 && !(await stone()); i++) await press('ArrowUp');
check(await stone(), 'further up is the stone that is chosen');
await press('Enter');
check((await on()) === 'Vào phố', 'Enter on it goes on to the button');
await page.locator('.stone:visible').nth(3).click();
check((await on()) === 'Vào phố', 'and so does the mouse, so that Enter is enough');
await press('Enter');
await page.waitForFunction(() => window.kira.playing, null, { timeout: 60_000 });
await press('Escape');
await page.waitForSelector('dialog');
const paused = await on();
await press('ArrowDown');
if ((await on()) === paused) await press('ArrowRight');
if ((await on()) === paused) await press('ArrowUp');
check((await on()) !== paused, 'the arrows work on the sign over the street too');
check((await goTo(paused, 'ArrowUp', 6)) || (await goTo(paused, 'ArrowLeft', 6)), 'and back');
await press('Enter');
await page.waitForSelector('dialog', { state: 'detached' });
check(await read(() => window.kira.playing && !window.kira.game.pause), 'Enter goes on walking');

// A race, once more, and one somewhere else, without the mouse.
await read(() => window.kira.app.home());
await page.waitForSelector('.home');
const form = await read(() => window.kira.app.profile.form);
await press('Enter');
await page.waitForFunction(() => /Nhấn Enter/.test(document.querySelector('.city')?.textContent ?? '') || window.kira.playing, null, { timeout: 60_000 });
check(await read(() => !!document.querySelector('.tip')?.textContent), 'there is something to read while everybody dances');
await press('Enter');
await racing(page);
const home = await read(() => window.kira.game.setup.map);
const race = async () => {
  await autopilot(page);
  await hurry(page);
  await page.waitForSelector('.result', { timeout: 120_000 });
};
await race();
check(await read(() => [...document.querySelectorAll('.ways .btn')].every((b) => b.getBoundingClientRect().bottom <= innerHeight)), 'every way on from the result is in sight');
check((await read(() => window.kira.app.profile.form)) !== form, 'the next ones will be as good as this player is');
await press('Enter');
await racing(page);
check(await read(() => window.kira.game.setup.again === true) && (await read(() => window.kira.game.setup.map)) === home, 'Enter races again on the same street, and nobody dances first');
await race();
check(await goTo('Đường khác', 'ArrowLeft', 3), 'beside it is another street');
await press('Enter');
await racing(page);
check((await read(() => window.kira.game.setup.map)) !== home, 'and it is another one');
await browser.close();
