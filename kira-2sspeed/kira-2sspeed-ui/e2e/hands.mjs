import { check, launch, racing, visit } from './lib.mjs';

/* The steering is dragged to another place from the settings, `node e2e/hands.mjs tablet` or `phone` (held upright), or both. */
const browser = await launch();
async function go(screen) {
  const page = await visit(browser, screen, { name: 'Hào', races: 1 });
  const say = (ok, what) => check(ok, `${screen}: ${what}`);
  const shot = (name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/hands-${screen}-${name}.png`, scale: 'css' });
  const read = (fn, arg) => page.evaluate(fn, arg);
  /** Middle of something, in the pixels of the game: x along the wide side. */
  const at = (what) => read((what) => {
    const r = [...document.querySelectorAll(what)].at(-1).getBoundingClientRect();
    const [x, y] = [r.left + r.width / 2, r.top + r.height / 2];
    return innerHeight > innerWidth ? [y, innerWidth - x] : [x, y];
  }, what);
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, at) => read(() => [innerWidth, innerHeight]).then(([w, h]) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [h > w ? { x: w - at[1], y: at[0] } : { x: at[0], y: at[1] }] : [] }));
  const way = () => read(() => { const { left, right } = window.kira.keys.input; return left ? 'left' : right ? 'right' : '-'; });
  const begin = async () => {
    await read(() => { const { app } = window.kira; app.meet(); app.choose(3, 1); app.start(0.5); });
    await page.locator('.loading').tap();
    await racing(page);
  };
  await begin();
  const before = await at('.touch [aria-label="Rẽ trái"]');
  await page.locator('.hud .pause').tap();
  await page.locator('dialog .btn', { hasText: 'Cài đặt' }).tap();
  await page.locator('dialog .btn', { hasText: 'Kéo chỉnh' }).tap();
  const [x, y] = [360, 300];
  await touch('touchStart', [x, y]);
  await touch('touchMove', [x + 20, y - 20]);
  await touch('touchMove', [x + 40, y - 40]);
  await touch('touchEnd');
  await shot('drag');
  const shown = await at('.hands .arrow');
  await touch('touchStart', [x, y]);
  await touch('touchMove', [x + 300, y + 200]);
  await touch('touchEnd');
  const [far, pace] = await read(() => ['.hands .thumb.arrow:last-child', '.hands .pace'].map((q) => document.querySelector(q).getBoundingClientRect().toJSON()));
  say(far.right <= pace.left || far.left >= pace.right || far.bottom <= pace.top || far.top >= pace.bottom, 'pulled as far as it goes it does not cover the speed');
  await page.locator('.hands .btn', { hasText: 'Về như cũ' }).tap();
  const old = await at('.hands .arrow');
  say(Math.abs(old[0] - shown[0] + 40) < 2, 'and goes back to where it was made');
  await touch('touchStart', [x, y]);
  await touch('touchMove', [x + 40, y - 40]);
  await touch('touchEnd');
  await page.locator('.hands .btn', { hasText: 'Xong' }).tap();
  await page.locator('dialog .btn.go', { hasText: 'Xong' }).tap();
  const after = await at('.touch [aria-label="Rẽ trái"]');
  say(Math.abs(after[0] - before[0] - 40) < 2 && before[1] - after[1] > 38 && before[1] - after[1] < 50, `the buttons follow the finger, and keep off the speed (${after.map((v, i) => Math.round(v - before[i]))})`);
  const right = await at('.touch [aria-label="Rẽ phải"]');
  say(Math.hypot(shown[0] - right[0], shown[1] - right[1]) < 2, 'in the race they are where they were shown');
  await page.waitForTimeout(300);
  await shot('race');
  const apart = await read(() => {
    const box = (q) => document.querySelector(q).getBoundingClientRect();
    return ['.hud .driver', '.hud .dash', '.touch .reset', '.touch .emote'].filter((q) => [...document.querySelectorAll('.touch .arrow')].some((el) => {
      const [a, b] = [el.getBoundingClientRect(), box(q)];
      return a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
    }));
  });
  say(apart.length === 0, `and cover nothing ${apart}`);
  const ways = [];
  for (const p of [[after[0] + 42, after[1]], [right[0] - 42, right[1]], [after[0] - 42, after[1]]]) {
    await touch('touchStart', p);
    ways.push(await way());
    await touch('touchEnd');
  }
  say(ways.join() === 'left,right,left', `each is heard up to its rim (${ways})`);
  await page.reload();
  await page.waitForFunction(() => window.kira);
  await begin();
  const again = await at('.touch [aria-label="Rẽ trái"]');
  say(Math.hypot(again[0] - after[0], again[1] - after[1]) < 2, 'the place is kept for the next visit');
  await page.locator('.hud .pause').tap();
  await page.locator('dialog .btn', { hasText: 'Cài đặt' }).tap();
  await page.locator('dialog .choices button', { hasText: 'Vô lăng' }).tap();
  await page.locator('dialog .btn', { hasText: 'Kéo chỉnh' }).tap();
  await shot('wheel');
  const wheel = await at('.hands .steer');
  await page.locator('.hands .btn', { hasText: 'Xong' }).tap();
  await page.locator('dialog .btn.go', { hasText: 'Xong' }).tap();
  const [drawn, glass] = [await at('.hud .wheel'), await at('.touch .steer')];
  say(Math.abs(drawn[0] - glass[0]) < 2 && Math.abs(wheel[0] - glass[0]) < 2, 'the wheel moves with its glass');
  await page.waitForTimeout(300);
  await shot('wheel-race');
  say(page.problems.length === 0, `no errors ${page.problems.join(' | ')}`);
}
for (const screen of process.argv[2] ? [process.argv[2]] : ['tablet', 'phone']) await go(screen);
await browser.close();
