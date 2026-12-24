import { autopilot, check, launch, racing, visit } from './lib.mjs';

const browser = await launch();
const page = await visit(browser, 'desktop');
const read = (fn, arg) => page.evaluate(fn, arg);

// The first visit asks for a name and nothing else, and shows who will drive.
const alone = (who) => page.waitForFunction((who) => {
  const g = window.kira.garage;
  return g.crew?.units.length === 1 && g.crew.units[0].who === who && !g.car.visible;
}, who, { timeout: 20_000 }).then(() => true, () => false);
check(await alone('nam'), 'he stands on the name page');
await page.fill('#name', '   ');
await page.keyboard.press('Enter');
check(await page.locator('.help.wrong').isVisible(), 'an empty name is refused with a reason');
await page.fill('#name', '<img onerror=al>');
await page.locator('.who button', { hasText: 'Nữ' }).click();
check(await alone('nu'), 'she takes his place when "Nữ" is picked');
await page.locator('.name-page .btn').click();
await page.waitForFunction(() => window.kira.garage.car.visible);
check((await page.locator('.home .plate span').innerText()) === '<img onerror=al>', 'markup in a name stays text');
check(await read(() => window.kira.app.profile.look[6] === 1), 'she drives when "Nữ" is picked');

// Two ways on: Shopping …
await page.locator('.gantry button', { hasText: 'Shopping' }).click();
await page.locator('.tabs button', { hasText: 'Sơn' }).click();
await page.locator('.goods button', { hasText: 'Đỏ ớt' }).click();
await page.locator('.detail .btn').click();
check((await page.locator('.top .coins').innerText()).startsWith('200'), 'buying takes the price');
await page.reload();
await page.waitForFunction(() => window.kira);
check(await read(() => window.kira.app.profile.look[1] === 1), 'the purchase survives a reload');

// Clothes are tried on by the driver, everything else is shown on the vehicle.
await page.locator('.gantry button', { hasText: 'Shopping' }).click();
await page.locator('.tabs button', { hasText: 'Áo mũ' }).click();
check(await alone('nu'), 'the driver tries on the clothes');
const jacket = () => read(() => window.kira.garage.crew.units[0].u.jacket.toArray().join());
const old = await jacket();
await page.locator('.goods button').nth(2).click();
check((await jacket()) !== old, 'another jacket is put on at once');
const tall = () => read(() => window.kira.garage.aim.tall);
const whole = await tall();
await page.locator('.tabs button', { hasText: 'Nam/Nữ' }).click();
check((await alone('nu')) && (await tall()) < whole / 2, 'her face is seen from close by');
await page.locator('.tabs button', { hasText: 'Sơn' }).click();
await page.waitForFunction(() => window.kira.garage.car.visible);
await page.keyboard.press('Escape');

// … and the race: first the room, where everyone gets ready.
await page.locator('.gantry button', { hasText: 'Đua' }).click();
const next = page.locator('.room .btn', { hasText: 'Chọn map' });
check((await page.locator('.tag:visible').count()) === 8, 'seven drivers wait in the room');
check(await next.isDisabled(), 'the host waits until all are ready');
await page.waitForFunction(() => window.kira.garage.crew?.units.length === 8);
await page.waitForFunction(() => document.querySelectorAll('.tag.ready').length === 8, null, { timeout: 10_000 });
await page.keyboard.press('F5');
check((await page.locator('.stone:visible').count()) === 6, 'F5 goes on: five streets in Saigon, or any');
await page.locator('.streets button', { hasText: 'Hà Nội' }).click();
check((await page.locator('.stone:visible').count()) === 6, 'five in Hanoi, or any');
check((await page.locator('.stone.lot').getAttribute('aria-checked')) === 'true', 'left to chance unless somebody chooses');
await page.locator('.stone', { hasText: 'Hồ Gươm' }).click();

// A street that cannot be fetched leads back to the room, and the choice is kept.
await page.route(/ho-guom\.bin/, (r) => (r.request().resourceType() === 'script' ? r.continue() : r.abort()));
await page.locator('.options > .btn').click();
await page.waitForSelector('.room', { timeout: 20_000 });
check((await page.locator('#toast').innerText()).includes('Không tải được'), 'a street that does not arrive is explained');
await page.waitForTimeout(700);
const columns = await read(() => [...document.querySelectorAll('.tag:not([hidden])')].map((t) => Math.round(t.getBoundingClientRect().left)));
check(new Set(columns).size === 8, 'back in the room, everyone has their name above their head');
await page.unrouteAll();
page.problems.length = 0;
await page.keyboard.press('F5');
check((await page.locator('.stone', { hasText: 'Hồ Gươm' }).getAttribute('aria-checked')) === 'true', 'the street is still chosen');

// Everybody dances while the street is loaded.
const began = Date.now();
await page.locator('.options > .btn').click();
check((await page.locator('.loading .sign').innerText()).includes('Hồ Gươm'), 'the sign says where we go');
check(await read(() => window.kira.garage.crew.units.every((u) => u.act === 'dance')), 'all eight dance');
await racing(page);
check(Date.now() - began >= 5000, 'for five seconds at least');

// Driving with real keys.
const line = await read(() => window.kira.game.field.map((c) => c.body.progress));
check(line.length === 8 && Math.max(...line) - Math.min(...line) < 1e-3, 'all eight start on one line');
check((await page.locator('.hud .minimap').isVisible()) && (await page.locator('.hud .wheel').isVisible()), 'wheel and small map are on the screen');
// Nothing is drawn from here on, so the keys are tried in real time on any machine.
await read(() => (window.kira.stage.renderer.render = () => {}));
await page.waitForFunction(() => window.kira.game.raceMs > 400);
await page.keyboard.down('ArrowUp');
await page.waitForFunction(() => window.kira.game.car.speed > 25);
await page.keyboard.down('Shift');
await page.keyboard.down('ArrowLeft');
await page.waitForFunction(() => window.kira.game.car.drifting);
check(true, 'Shift with an arrow drifts');
check(/rotate\(-[1-9]/.test(await page.locator('.wheel > span').getAttribute('style')), 'the wheel turns with the keys');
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
await page.locator('.btn', { hasText: 'Về phòng' }).click();
check((await page.locator('.tag:visible').count()) === 8, 'the way back leads to the same room');
check(page.problems.length === 0, `no errors in the console ${page.problems.join(' | ')}`);
await browser.close();
