import { check, launch, racing, visit } from './lib.mjs';

/** Two players in the same app: one drives, one is taken along. Needs the service. */
const browser = await launch();
const COINS = 60;
const [driver, guest] = await Promise.all([
  visit(browser, 'desktop', { name: 'Hào', coins: COINS, races: 5, titles: ['dua-1'] }),
  visit(browser, 'phone', { name: 'Trâm', coins: COINS, races: 5, titles: ['dua-1'] }),
]);
// Nothing is drawn, so both run in real time on any machine.
const blind = (page) => page.evaluate(() => (window.kira.stage.renderer.render = () => {}));
const open = async (page, side) => {
  await page.locator('.gantry button', { hasText: 'Gọi xe' }).click();
  await page.locator('.gantry button', { hasText: side }).click();
};
const phase = (page) => page.evaluate(() => window.kira.game?.trip?.phase ?? null);
const until = (page, want, timeout = 30_000) => page.waitForFunction((p) => window.kira.game?.trip?.phase === p, want, { timeout });
/** Sets the driver down shortly before the stop and rolls into it. */
const pull = (page) => page.evaluate(() => {
  const { game } = window.kira;
  const { car, track, trip } = game;
  const { target } = trip;
  let left = 45;
  const { step } = game;
  game.step = function roll(dt) {
    if (this.trip?.target !== target || (this.trip.phase !== 'coming' && this.trip.phase !== 'riding')) {
      game.step = step;
      return step.call(this, dt);
    }
    const speed = Math.min(14, Math.sqrt(8 * left));
    left = Math.max(0, left - speed * dt);
    car.place(target.s - left - track.start, target.d);
    car.speed = left < 0.5 ? 0 : speed;
    step.call(this, dt);
  };
});

await open(driver, 'Tài xế');
await driver.locator('.options .btn.go').click();
await racing(driver);
await blind(driver);
await driver.evaluate(() => (window.kira.game.wait = 1e9)); // no computer passengers
await driver.waitForFunction(() => window.kira.online.connected);

await open(guest, 'Đặt xe');
await guest.locator('.options .btn.go').click();
await racing(guest);
await blind(guest);
await driver.locator('.phone.offer', { hasText: 'Trâm' }).waitFor();
check(true, 'the order reaches the driver');
await driver.keyboard.press('Enter');
await guest.locator('.driver-card', { hasText: 'Hào' }).waitFor();
check((await guest.evaluate(() => window.kira.game.online)) && (await driver.evaluate(() => window.kira.game.online)), 'both ride with each other');

const apart = async () => {
  const at = () => { const { x, z } = window.kira.game.body; return [x, z]; };
  const [a, b] = await Promise.all([driver.evaluate(at), guest.evaluate(at)]);
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
};
await driver.keyboard.down('ArrowUp');
await driver.waitForTimeout(2500);
await driver.keyboard.up('ArrowUp');
const gap = await apart();
check(gap < 8, `the passenger sees the vehicle where it is (${gap.toFixed(1)} m)`);

await pull(driver);
await Promise.all([until(driver, 'boarding'), until(guest, 'boarding')]);
await Promise.all([until(driver, 'riding'), until(guest, 'riding')]);
check(true, 'the passenger gets on, on both screens');
await guest.locator('.phone .btn', { hasText: 'Nhanh lên' }).click();
await driver.locator('.note', { hasText: 'Trâm: Nhanh lên' }).waitFor({ timeout: 5000 });
check(true, 'the driver hears what the passenger wants');
await pull(driver);
await guest.waitForSelector('.page.result', { timeout: 30_000 });
const fare = await driver.evaluate(() => window.kira.app.profile.coins) - COINS;
check(fare > 0, `the driver is paid ${fare}`);
check((await guest.evaluate(() => window.kira.app.profile.coins)) === Math.max(0, COINS - fare), 'the passenger has paid it');
await guest.locator('.give button').nth(4).click();
await driver.locator('.receipt .stars').waitFor({ timeout: 8000 });
check((await driver.locator('.receipt .stars .on').count()) === 5, 'the stars reach the driver');

// The phone takes passengers by itself, unless nobody has touched the wheel for long.
await driver.locator('.hud .auto').click();
check(await driver.evaluate(() => JSON.parse(localStorage.getItem('kira-2sspeed:v2')).settings.take), 'the driver has every passenger taken, and the game remembers it');
await driver.evaluate(() => Object.assign(window.kira.game, { idleFor: 99, wait: 0, paid: 0 }));
await driver.locator('.phone.offer', { hasText: 'Còn đó không?' }).waitFor();
check(true, 'but one who has left the wheel is asked');
await driver.keyboard.press('Backspace');
await driver.evaluate(() => (window.kira.game.wait = 1e9));
await driver.keyboard.press('ArrowUp', { delay: 300 });

// Once more, and the driver goes away in the middle of it.
await guest.locator('.btn', { hasText: 'Đi chuyến nữa' }).click();
await guest.locator('.options .btn.go').click();
await racing(guest);
await blind(guest);

await guest.locator('.driver-card', { hasText: 'Hào' }).waitFor({ timeout: 8000 });
check(true, 'a driver who wants every passenger need not press anything');
await driver.evaluate(() => window.kira.app.home());
await guest.waitForFunction(() => !window.kira.game.online && window.kira.game.found);
check((await phase(guest)) === 'coming', 'a computer driver goes on when the real one has left');
await until(guest, 'riding', 60_000);

// Alone with the passengers of the computer: one after the other, without a question.
await open(driver, 'Tài xế');
await driver.locator('.options .btn.go').click();
await racing(driver);
await blind(driver);
await driver.evaluate(() => {
  const { game } = window.kira;
  const { step } = game;
  Object.assign(window, { asked: 0, free: 0, waits: [] });
  game.step = function timed(dt) {
    step.call(this, dt);
    if (document.querySelector('.phone.offer')) window.asked++;
    if (!this.trip) window.free += dt;
    else if (window.free) {
      window.waits.push(Number(window.free.toFixed(1)));
      window.free = 0;
    }
  };
});
await until(driver, 'coming');
await pull(driver);
await until(driver, 'riding');
await pull(driver);
await driver.waitForFunction(() => window.waits.length > 1, null, { timeout: 30_000 });
const [waits, asked] = await driver.evaluate(() => [window.waits, window.asked]);
check(asked === 0 && waits[0] < 1.5 && waits[1] < 4, `the next passenger is taken as soon as the last one has paid (after ${waits.join(' and ')} s)`);
check([driver, guest].every((page) => page.problems.length === 0), `no errors in either console ${[...driver.problems, ...guest.problems].join(' | ')}`);
await browser.close();
