import { autopilot, check, launch, racing, visit } from './lib.mjs';

/* The rush hour, with the service running: `node e2e/rush.mjs`. Whoever keeps to the middle of the road gets a few points, and then a bus. */
const browser = await launch();

/** Drives on without pictures until so many milliseconds have gone, or until it is over. */
const forward = (page, until) =>
  page.evaluate((until) => {
    const { game } = window.kira;
    let now = performance.now();
    game.loop.reset();
    while (game.raceMs < until && game.ended === null) game.loop.frame((now += 1000 / 60));
    game.loop.reset();
  }, until === Infinity ? 1e9 : until);

const only = process.argv[2];
const drive = async (screen, map) => {
  const page = await visit(browser, screen, { name: 'Hào', races: 5, settings: { quality: 'vua', sound: 50 } });
  const shot = (name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/rush-${name}-${screen}.png` });
  await page.evaluate((map) => {
    const { app } = window.kira;
    app.meet();
    app.choose(map, 2);
    app.rules({ mode: 'rush', rain: false, cup: 1 });
    app.start(0.65);
  }, map);
  await page.locator('.loading').click();
  await racing(page);
  const weight = [];
  const look = async (name) => {
    weight.push(await page.evaluate(async () => {
      const { game, stage: { renderer: { info: { render } } } } = window.kira;
      for (const from = game.frames; game.frames < from + 2; ) await new Promise(requestAnimationFrame);
      return [render.calls, render.triangles];
    }));
    await shot(name);
  };
  // Nobody can fall while the pictures are taken.
  await page.evaluate(() => {
    const [play] = window.kira.game.plays;
    window.kept = Object.getPrototypeOf(play).crash;
    play.crash = () => (window.saved = (window.saved ?? 0) + 1);
  });
  await autopilot(page);
  for (const t of [5, 9, 13]) {
    await forward(page, t * 1000);
    await look(t);
  }
  const before = await page.evaluate(() => window.kira.game.points);
  await page.evaluate(() => delete window.kira.game.plays[0].crash);
  await forward(page, Infinity);
  await page.waitForTimeout(500);
  await shot('crash');
  await page.waitForSelector('.result', { timeout: 60_000 });
  const title = await page.locator('.result h1').innerText();
  check(/điểm/.test(title), `${screen}: it ends with points: ${title}, ${before} of them early on`);
  check(weight.every(([calls, triangles]) => calls <= 150 && triangles <= 450_000), `${screen}: light enough: ${JSON.stringify(weight)}`);
  await page.waitForSelector('.pay .record .link', { timeout: 20_000 }).catch(() => {});
  await shot('result');
  const place = page.locator('.pay .record .link');
  check(await place.count() === 1, `${screen}: it has a place in the table`);
  await place.click();
  await page.waitForSelector('.week table', { timeout: 20_000 });
  check(/điểm/.test(await page.locator('.week tr.own').innerText()), `${screen}: the table of the rush hour`);
  await shot('table');
  check(page.problems.length === 0, `${screen}: no errors in the console ${page.problems.join(' | ')}`);
};

await Promise.all([['desktop', 5], ['phone', 3]].filter(([screen]) => !only || screen === only).map((way) => drive(...way)));
await browser.close();
