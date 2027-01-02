import { autopilot, check, launch, racing, visit } from './lib.mjs';

// A phone that is held upright. Chrome without a window has no real full screen, so this one only notes what it is asked.
const browser = await launch();
const page = await visit(browser, 'phone', undefined, undefined, () => {
  window.asked = [];
  Object.defineProperty(document, 'fullscreenEnabled', { value: true });
  Element.prototype.requestFullscreen = async () => void window.asked.push('full');
  ScreenOrientation.prototype.lock = async (way) => void window.asked.push(way);
});
const read = (fn, arg) => page.evaluate(fn, arg);
const turned = () => read(() => document.documentElement.classList.contains('turned'));
const glass = await page.context().newCDPSession(page);
/** Fingers on the glass, in the pixels of the phone. */
const touch = (type, ...points) => glass.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
const middle = async (what) => {
  const { x, y, width, height } = await page.locator(what).boundingBox();
  return [x + width / 2, y + height / 2];
};

/** Whether these are whole on the glass. */
const inside = (what) => read((what) => [...document.querySelectorAll(what)].every((el) => {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
}), what);

// Typing goes the way the phone is held.
check(!(await turned()), 'the page for the name stays upright');
check(await inside('.name-page form, .name-page form > *, .who > *'), 'and all of it is on the glass');
await page.fill('#name', 'Hào');
check((await read(() => window.asked.length)) === 0, 'nothing takes the screen while somebody types');
await page.locator('.name-page .btn').tap();
await page.waitForSelector('.home');
check(await turned(), 'the menu lies on its side');
check((await read(() => window.asked.slice(0, 2).join())) === 'full,landscape', 'the first tap asks for the whole screen, wide');
check(await inside('.gantry, .home .plate, .gear'), 'everything on it is on the glass');

// A dialog lies the same way and starts at its top.
await page.getByRole('button', { name: 'Cài đặt' }).tap();
check(await read(() => {
  const d = document.querySelector('dialog');
  const r = d.getBoundingClientRect();
  return d.scrollTop === 0 && r.height > r.width && r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
}), 'so do the settings');
check((await page.locator('dialog').innerText()).includes('OpenStreetMap'), 'they say whose map the roads were measured in');
await page.locator('dialog .btn.go').tap();

// Swiping along the row of streets, on a small phone that has no room for all: on the glass that is up and down.
await page.setViewportSize({ width: 360, height: 640 });
await page.locator('.gantry button', { hasText: 'Đua' }).tap();
await page.locator('.pick').nth(1).tap();
check((await inside('.racer, .pick, .drivers .btn')) && (await read(() => window.kira.app.profile.look[6] === 1)), 'all drivers are on the glass and a tap takes one');
await page.locator('.drivers .go').tap();
await page.waitForFunction(() => document.querySelectorAll('.tag.ready').length === 8, null, { timeout: 20_000 });
await page.locator('.room .btn.go').tap();
const [x, y] = await middle('.stone:nth-of-type(3)');
await touch('touchStart', [x, y]);
for (let i = 1; i <= 12; i++) await touch('touchMove', [x, y - i * 20]);
await touch('touchEnd');
await page.waitForTimeout(400);
check(await read(() => document.querySelector('.stones').scrollLeft > 60), 'a swipe moves the streets');
// Held sideways with the browser's bar still there, a phone is as low as this.
const whole = () => read(() => [...document.querySelectorAll('.stone')].filter((b) => !b.hidden).every((b) => b.offsetTop >= 0));
const upright = await whole();
await page.setViewportSize({ width: 720, height: 333 });
await page.locator('.choices button', { hasText: 'Đường dài' }).tap();
check(upright && (await whole()), 'every stone is seen up to its top');
check(await read(() => [...document.querySelectorAll('.stone:not([hidden]):not(.lot) .name')].every((e) => e.getClientRects()[0].height < 36)), 'a road from here to there has two lines, no more');
await page.setViewportSize({ width: 360, height: 640 });
await page.locator('.choices button', { hasText: 'Sài Gòn' }).tap();
await page.getByRole('radio', { name: /km Nguyễn Huệ/ }).tap();
await page.locator('.options > .btn.go').tap();
await racing(page);

// Nobody touches anything: at the green light it goes by itself, no better than one who holds the key down.
await read(() => {
  const { game } = window.kira;
  const { step } = game;
  game.step = function watched(...a) {
    step.apply(this, a);
    if (this.car.boostT > 0) window.boosted = Math.round(this.raceMs);
  };
});
await page.waitForFunction(() => window.kira.game.raceMs > 500, null, { timeout: 60_000 });
check(await read(() => !window.boosted && window.kira.game.car.speed > 1), `it starts by itself at the green light, without the boost (${await read(() => window.kira.game.car.speed.toFixed(1))} m/s)`);

// Thumbs. The game stands still for this, so that a slow machine does not lose the vehicle.
await read(() => (window.kira.game.frame = () => {}));
const input = () => read(() => { const { left, right, drift, turn } = window.kira.keys.input; return { left, right, drift, turn }; });
const [left, right] = [await middle('[aria-label="Rẽ trái"]'), await middle('[aria-label="Rẽ phải"]')];
check(left[1] < 300 && right[1] > left[1], 'left and right lie under the left thumb');
/** Whether the driver in the corner keeps clear of everything there is to press. */
const clear = () => read(() => {
  const at = (what) => [...document.querySelectorAll(what)].map((el) => el.getBoundingClientRect());
  const [me] = at('.hud .driver');
  return me.width > 0 && at('.hud .pause, .touch .thumb, .touch .reset').every((r) => r.right <= me.left + 1 || r.left >= me.right - 1 || r.bottom <= me.top + 1 || r.top >= me.bottom - 1);
});
check(await clear(), 'the driver looks out from between them');
await touch('touchStart', left);
check((await input()).left, 'the left button steers to the left');
await touch('touchMove', right);
check((await input()).right && !(await input()).left, 'the thumb slides over to the right one');
await touch('touchStart', right, await middle('.actions .drift'));
check((await input()).right && (await input()).drift, 'the other thumb drifts at the same time');
await touch('touchEnd');
check(!(await input()).right && !(await input()).drift, 'and lifting them ends it');

// The wheel, for those who like it better: chosen in the middle of a race.
await page.locator('.hud .pause').tap();
await page.locator('dialog .btn', { hasText: 'Cài đặt' }).tap();
await page.locator('dialog .choices button', { hasText: 'Vô lăng' }).tap();
await page.locator('dialog .btn.go').tap();
check((await page.locator('.arrow').count()) === 0 && (await clear()), 'the buttons make room for the wheel');
const [wx, wy] = await middle('.hud .wheel');
await touch('touchStart', [wx, wy - 60]);
check((await input()).turn > 0.5, 'a thumb left of its middle turns it to the left');
await touch('touchEnd');
check((await input()).turn === 0, 'it springs back');

// Two races, drawn to the end: the second one leaves nothing more on the graphics card than the first.
const kept = [];
for (let round = 0; round < 2; round++) {
  await read(() => delete window.kira.game.frame);
  await autopilot(page);
  await read(() => {
    const { game } = window.kira;
    let now = performance.now();
    while (game.own.racer.finishMs === null) game.loop.frame((now += 1000 / 60));
    game.loop.reset();
  });
  await page.waitForSelector('.result', { timeout: 120_000 });
  await page.waitForTimeout(1000);
  kept.push(await read(() => { const { geometries, textures } = window.kira.stage.renderer.info.memory; return `${geometries} geometries, ${textures} textures`; }));
  if (round === 0) await page.locator('.result .btn.go').tap();
  if (round === 0) await racing(page);
}
check(kept[0] === kept[1], `a race takes its street with it (${kept.join(' / ')})`);
check(page.problems.length === 0, `no errors in the console ${page.problems.join(' | ')}`);
await browser.close();
