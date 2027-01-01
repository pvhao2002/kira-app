import { check, launch, racing, visit } from './lib.mjs';

// A tablet held wide. Chrome without a window has no keyboard on the glass, so this one only tells how much it leaves.
const browser = await launch();
// As on an iPad, where the game leaves the full screen alone.
const page = await visit(browser, 'tablet', undefined, undefined, () => Object.defineProperty(navigator, 'standalone', { value: false }));
const read = (fn, arg) => page.evaluate(fn, arg);
/** A keyboard that leaves `height` pixels, after the browser has moved the page up by `from`; none without. */
const keyboard = (height, from = 0) => read(([height, from]) => {
  for (const [what, value] of [['height', height ?? innerHeight], ['offsetTop', from]]) Object.defineProperty(visualViewport, what, { configurable: true, value });
  visualViewport.dispatchEvent(new Event('resize'));
}, [height, from]);
/** Whether these are whole between the top of what is seen and the keyboard. */
const above = (what) => read((what) => {
  const all = [...document.querySelectorAll(what)];
  const [top, bottom] = [visualViewport.offsetTop, visualViewport.offsetTop + visualViewport.height];
  return all.length > 0 && all.every((el) => {
    const r = el.getBoundingClientRect();
    const [x, y] = [r.left + r.width / 2, r.top + r.height / 2];
    return r.width > 0 && r.top >= top && r.bottom <= bottom && el.contains(document.elementFromPoint(x, y));
  });
}, what);
const shot = (name) => (process.env.SHOTS ? page.screenshot({ path: `${process.env.SHOTS}/${name}.jpg`, type: 'jpeg', quality: 80, timeout: 90_000 }) : null);

// Typing: the name, then the code of a room.
await page.locator('#name').tap();
await keyboard(400);
check(await above('#name, .name-page .btn.go'), 'the name and its button are above the keyboard');
await shot('tablet-name');
await page.fill('#name', 'Hào');
await page.locator('.name-page .btn.go').tap();
await keyboard();
await page.waitForSelector('.home');
const others = async () => {
  await page.locator('button', { hasText: 'Phòng khác' }).first().tap();
  await page.waitForSelector('#code');
  await page.locator('#code').tap();
};
await read(() => window.kira.app.meet());
await others();
for (const [height, from] of [[400, 0], [400, 150], [330, 0]]) {
  await keyboard(height, from);
  check(await above('#code, .join .btn'), `the code of a room is above a keyboard that leaves ${height} pixels, from ${from}`);
  if (!from) await shot(`tablet-code-${height}`);
}
await keyboard();
check(await read(() => document.querySelector('#screen').clientHeight === innerHeight && document.querySelector('#screen').offsetTop === 0), 'without it the page is whole again');
// A phone held sideways has next to nothing left.
await page.setViewportSize({ width: 844, height: 390 });
await keyboard(190);
check(await above('#code'), 'on a phone held sideways one still sees what one types');
await shot('phone-code');
await keyboard();
await page.setViewportSize({ width: 1180, height: 820 });
await page.locator('dialog .btn', { hasText: 'Đóng' }).tap();

// Nothing on any of these pages lets two taps or two fingers make it larger.
const loose = () => read(() => [...document.querySelectorAll('body *')].filter((el) => !/^(pan-x pan-y|none)$/.test(getComputedStyle(el).touchAction) && el.type !== 'range').map((el) => el.outerHTML.slice(0, 60)));
check((await loose()).length === 0, 'no part of the waiting room can be made larger');
await read(() => { const { app } = window.kira; app.choose(3, 1); app.start(0.5); });
await page.locator('.loading').tap();
await racing(page);
check((await loose()).length === 0, 'nor of the race');

// Two fingers on the two buttons, as when the tablet lies on a table. The game stands still, so that a slow machine keeps up.
await read(() => (window.kira.game.frame = () => {}));
const glass = await page.context().newCDPSession(page);
const touch = (type, ...points) => glass.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y, id]) => ({ x, y, id })) });
const middle = async (what) => {
  const { x, y, width, height } = await page.locator(what).boundingBox();
  return [x + width / 2, y + height / 2];
};
const way = () => read(() => { const { left, right } = window.kira.keys.input; return left ? 'left' : right ? 'right' : '-'; });
const [left, right] = [[...(await middle('[aria-label="Rẽ trái"]')), 0], [...(await middle('[aria-label="Rẽ phải"]')), 1]];
check((await page.locator('[aria-label="Rẽ trái"]').boundingBox()).x >= 44, 'the left button keeps clear of the edge, where the tablet waits for a swipe');
const ways = [];
// A script can lift all fingers here but not one of them: for that see `touch.test.ts`.
for (const points of [[left], [left, right], [left, right, [left[0], left[1], 2]], []]) {
  await touch(points.length ? 'touchStart' : 'touchEnd', ...points);
  ways.push(await way());
}
check(ways.join() === 'left,right,left,-', `of several fingers on the two buttons the last one steers (${ways.join()})`);

// The system takes the glass, and the page never hears that the finger has gone.
await read(() => {
  window.deaf = true;
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) addEventListener(type, (e) => window.deaf && e.stopImmediatePropagation(), true);
});
await touch('touchStart', left);
await touch('touchEnd');
await read(() => (window.deaf = false));
await touch('touchStart', right);
check((await way()) === 'right', 'the buttons still steer after the system took the glass');
await touch('touchEnd');
check((await way()) === '-', 'and let go');
await shot('tablet-race');
check(await read(() => {
  const [a, b] = ['.hud .rank', '.touch .emote'].map((what) => document.querySelector(what).getBoundingClientRect());
  return a.bottom <= b.top || a.right <= b.left || a.left >= b.right;
}), 'the faces keep clear of the place');
check(page.problems.length === 0, `no errors in the console ${page.problems.join(' | ')}`);
await browser.close();
