/** Against oneself: the fastest run is kept, and drives along the next time. */
import { check, launch, racing, visit } from './lib.mjs';

const browser = await launch();
const page = await visit(browser, process.argv[2] ?? 'desktop', { name: 'Hào', coins: 100, races: 5, settings: { quality: 'thap', sound: 0 } });
const shot = async (name) => process.env.SHOTS && (await page.screenshot({ path: `${process.env.SHOTS}/self-${name}.png` }));
await page.evaluate(() => window.kira.app.quick());
await racing(page);
check(await page.evaluate(() => window.kira.game.past === null), 'nobody has driven here yet');

// A run is made by the vehicle alone, far faster than this browser can show it, and told to the game as its result.
const key = await page.evaluate(async () => {
  const [{ Recorder }, { Bot }, { pack }, { keepRun }, { gridSpot }] = await Promise.all(['/src/net/ghost.ts', '/src/sim/bot.ts', '/src/net/api.ts', '/src/shop/runs.ts', '/src/sim/race.ts'].map((m) => import(m)));
  const { game } = window.kira;
  const { track, setup } = game;
  const bot = new Bot(track, 0.5, 7);
  const { s, d } = gridSpot(game.ownIndex);
  bot.place(s, d);
  const recorder = new Recorder();
  let ms = 0;
  while (bot.progress < setup.laps) {
    bot.step(1 / 60, ms, bot.progress);
    recorder.note(bot, ms);
    ms += 1000 / 60;
  }
  keepRun(localStorage, { map: setup.map, laps: setup.laps, ms: Math.round(ms), name: 'Hào', look: [4, 2, 0, 0, 0, 0, 1], road: Math.round(track.length * 100), path: pack(recorder.path()) });
  return Object.keys(localStorage).find((k) => k.includes(':run:'));
});
check(key !== undefined, `it is kept as ${key}, ${await page.evaluate((k) => Math.round(localStorage.getItem(k).length / 1024), key)} kB`);

const where = await page.evaluate(() => [window.kira.game.setup.map, window.kira.game.setup.laps]);
const again = async () => {
  await page.evaluate(([map, laps]) => {
    window.kira.app.choose(map, laps);
    window.kira.app.start();
  }, where);
  await page.waitForFunction(() => window.kira.playing && window.kira.game.raceMs < 1000 && window.kira.game.raceMs > -4000, null, { timeout: 60_000 });
};
await again();
await racing(page);
const seen = await page.evaluate(() => ({ past: window.kira.game.past !== null, field: window.kira.game.field.length, units: window.kira.game.fleet.units.length }));
check(seen.past && seen.units === seen.field + 1, 'the next time it drives along, and is no rival');
await page.waitForFunction(() => window.kira.game.raceMs > 4000, null, { timeout: 60_000 });
await page.evaluate(() => {
  const { car, past, track, own } = window.kira.game;
  car.place(past.s - 14 - track.start, past.d + 2);
  car.speed = past.speed;
  own.racer.progress = car.progress;
  window.kira.game.bots.forEach((b) => b.place(b.s - 60 - track.start, 0, 5));
});
await page.keyboard.down('ArrowUp');
await page.waitForTimeout(900);
await shot('road');
const words = await page.waitForFunction(() => /(Nhanh|Chậm) hơn lượt cũ [\d,]+ giây/.exec(document.querySelector('.hud').textContent)?.[0], null, { timeout: 60_000 }).then((w) => w.jsonValue(), () => null);
check(words !== null, `the display compares: ${words}`);
await page.keyboard.up('ArrowUp');
const before = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).ms, key);
await page.evaluate(() => { const g = window.kira.game; g.car.progress = g.setup.laps + 0.001; });
await page.locator('.page.result, main:has-text("hơn lượt cũ")').first().waitFor({ timeout: 60_000 });
await page.waitForFunction(() => /Nhanh hơn lượt cũ/.test(document.querySelector('main').textContent), null, { timeout: 30_000 });
check((await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).ms, key)) < before, 'a faster run takes its place, and the result says so');
await shot('result');

await page.evaluate(() => { window.kira.app.profile.settings.self = false; });
await again();
check(await page.evaluate(() => window.kira.game.past === null), 'whoever does not want it is alone with the others');
// The service takes no time that nobody can drive.
const problems = page.problems.filter((p) => !p.includes('400'));
check(problems.length === 0, `no errors ${problems.join(' | ')}`);
await browser.close();
