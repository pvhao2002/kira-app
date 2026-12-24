import { autopilot, check, launch, racing, visit } from './lib.mjs';

const browser = await launch();
const page = await visit(browser, 'desktop');
const read = (fn) => page.evaluate(fn);

// The first visit asks for a name and nothing else.
await page.fill('#name', '   ');
await page.keyboard.press('Enter');
check(await page.locator('.help.wrong').isVisible(), 'an empty name is refused with a reason');
await page.fill('#name', '<img onerror=al>');
await page.keyboard.press('Enter');
check((await page.locator('.home .plate span').innerText()) === '<img onerror=al>', 'markup in a name stays text');

// Shop.
await page.keyboard.press('ArrowLeft');
await page.locator('.tabs button', { hasText: 'Sơn' }).click();
await page.locator('.goods button', { hasText: 'Đỏ ớt' }).click();
await page.locator('.detail .btn').click();
check((await page.locator('.top .coins').innerText()).startsWith('200'), 'buying takes the price');
await page.reload();
await page.waitForFunction(() => window.kira);
check(await read(() => window.kira.app.profile.look[1] === 1), 'the purchase survives a reload');

// Driving with real keys.
await page.keyboard.press('ArrowUp');
await page.keyboard.press('Enter');
await racing(page);
await page.waitForFunction(() => window.kira.game.raceMs > 400);
await page.keyboard.down('ArrowUp');
await page.waitForFunction(() => window.kira.game.car.speed > 25);
await page.keyboard.down('Shift');
await page.keyboard.down('ArrowLeft');
await page.waitForFunction(() => window.kira.game.car.drifting);
check(true, 'Shift with an arrow drifts');
await page.keyboard.up('ArrowLeft');
await page.keyboard.up('Shift');
await read(() => (window.kira.game.car.bottles = 1));
await page.keyboard.down('Control');
await page.waitForFunction(() => window.kira.game.car.nitroT > 0);
await page.keyboard.press('r');
await page.waitForTimeout(300);
check(await read(() => window.kira.playing), 'Ctrl + R resets the car instead of reloading the page');
await page.keyboard.up('Control');
await page.keyboard.press('Escape');
const stopped = await read(() => window.kira.game.raceMs);
await page.waitForTimeout(500);
check((await read(() => window.kira.game.raceMs)) === stopped, 'Escape stops a solo race');
await page.keyboard.press('Escape');
await page.keyboard.up('ArrowUp');

// The rest of the race, without drawing.
const before = await read(() => window.kira.app.profile.coins);
await autopilot(page);
await read(() => {
  const { game } = window.kira;
  let now = performance.now();
  for (let i = 0; i < 60 * 300 && !game.done; i++) game.loop.frame((now += 1000 / 60));
});
await page.waitForSelector('.result');
check((await page.locator('.board tbody tr').count()) === 8, 'the result lists all eight');
check((await read(() => window.kira.app.profile.coins)) > before, 'the race pays');
check(page.problems.length === 0, `no errors in the console ${page.problems.join(' | ')}`);
await browser.close();
