import { check, launch, racing, visit } from './lib.mjs';

/*
 * The short trials: the page, that every one of them starts, tells what there is to do and ends within its time, how heavy it is,
 * and that the stars are paid and kept. `node e2e/trials.mjs desktop coc-1 tan-1`; without names all of them.
 */
const [screen = 'desktop', ...some] = process.argv.slice(2);
const browser = await launch();
const page = await visit(browser, screen, { name: 'Hào', races: 5, settings: { quality: 'vua', sound: 0 } });
const TRIALS = await page.evaluate(async () => (await import('/src/sim/trials.ts')).TRIALS);
const SAYS = { gates: /^Cổng \d+\/\d+, còn/, drift: /điểm, còn/, rush: /điểm, còn/, pass: /^Vượt \d\/3 xe, còn/, pho: /% nước, còn/, camera: /^Máy đo còn/, sprint: /^Còn \d+ m/ };

await page.evaluate(() => window.kira.app.home());
await page.getByRole('button', { name: /Thử thách/ }).click();
await page.waitForSelector('.trials');
check((await page.locator('.trial').count()) === TRIALS.length, `${screen}: ${TRIALS.length} trials in the list`);
if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/trials-${screen}.png` });

let sum = 0;
for (const [n, trial] of TRIALS.entries()) {
  if (some.length && !some.includes(trial.id)) continue;
  await page.evaluate((n) => window.kira.app.trial(n), n);
  await page.locator('.loading').click();
  await racing(page);
  await page.evaluate(async (trial) => {
    const { game, keys } = window.kira;
    const { Driver } = await import('/src/sim/driver.testkit.ts');
    const { gatesOf } = await import('/src/sim/trials.ts');
    const { sample } = await import('/src/sim/track.ts');
    const t = game.track;
    const driver = new Driver(t, trial.task !== 'pho');
    const gates = gatesOf(trial, t);
    const { step } = game;
    game.step = function drive(dt, left) {
      const { car } = this;
      if (gates.length) {
        const gate = gates.find((g) => g.s > car.progress * t.span + t.start + 2);
        const i = sample(t, Math.round((gate ? gate.s : car.s + 50) / t.ds));
        const d = gate?.d ?? 0;
        const off = Math.atan2(t.x[i] - t.tz[i] * d - car.x, t.z[i] + t.tx[i] * d - car.z) - car.dir;
        const turn = Math.atan2(Math.sin(off), Math.cos(off));
        Object.assign(keys.input, { left: turn > 0.03, right: turn < -0.03, gas: car.speed < 31 });
      } else {
        Object.assign(keys.input, driver.drive(dt, car));
        if (trial.task === 'camera') keys.input.nitro = car.progress * t.span > trial.at + trial.reach - 110;
      }
      step.call(this, dt, left);
    };
  }, trial);
  /** So many seconds of the race, unseen, then one picture. */
  const go = (seconds) => page.evaluate(async (seconds) => {
    const { game, stage: { renderer } } = window.kira;
    if (!game) return null;
    const { render } = renderer;
    let now = performance.now();
    renderer.render = () => {};
    for (let i = 0; i < 60 * seconds && window.kira.game === game && !game.done; i++) game.loop.frame((now += 1000 / 60));
    renderer.render = render;
    if (window.kira.game !== game || game.done) return null;
    game.loop.reset();
    for (const from = game.frames; game.frames < from + 2; ) await new Promise(requestAnimationFrame);
    return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
  }, seconds);
  const grid = await go(0.1);
  await go(4.3);
  const road = [await go(5)];
  const said = (await page.locator('.hud .task').innerText()).trim();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/trial-${trial.id}-${screen}.png` });
  check(SAYS[trial.task].test(said) || trial.task === 'rush', `${trial.id}: says "${said}"`);
  // One stretch may be fuller than the middle of a whole lap, which is what `modes.mjs` and `rush.mjs` look at.
  for (let i = 0; i < 4; i++) road.push(await go(2));
  const middle = (what) => road.filter(Boolean).map((r) => r[what]).sort((a, b) => a - b)[Math.floor(road.filter(Boolean).length / 2)];
  const [calls, triangles] = [middle('calls'), middle('triangles')];
  check(grid.calls <= 150 && grid.triangles <= 450_000 && calls <= 150 && triangles <= 450_000, `${trial.id}: ${grid.calls} calls and ${grid.triangles} triangles at the start, ${calls} and ${triangles} on the road`);
  await go(trial.seconds + 5);
  await page.waitForSelector('.tried', { timeout: 20_000 });
  const got = await page.evaluate(() => ({
    head: document.querySelector('.tried h1').textContent, value: document.querySelector('.reached').textContent,
    stars: document.querySelectorAll('.tried .stars .icon.on').length, kept: JSON.parse(localStorage.getItem('kira-2sspeed') ?? 'null')?.trials ?? window.kira.app.profile.trials,
  }));
  sum += got.stars;
  check(trial.task === 'rush' || trial.task === 'drift' || got.stars >= 1, `${trial.id}: ${got.head}, ${got.value}`);
  check(got.stars === 0 || got.kept[trial.id] > 0, `${trial.id}: is kept`);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/tried-${trial.id}-${screen}.png` });
}
await page.getByRole('button', { name: 'Danh sách' }).click();
check((await page.locator('.trials .coins').first().innerText()).startsWith(`${sum}/`), `the list knows ${sum} stars`);
check(page.problems.length === 0, `no errors in the console ${page.problems.join(' | ')}`);
await browser.close();
