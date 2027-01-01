/** A driver over several streets: through a gate without a question, with a passenger, with a meal. */
import { check, launch, racing, visit } from './lib.mjs';

const browser = await launch();
const page = await visit(browser, process.argv[2] ?? 'desktop', { name: 'Hào', coins: 100, races: 5, settings: { quality: 'thap', sound: 0, take: true } });
const shot = async (name) => process.env.SHOTS && (await page.screenshot({ path: `${process.env.SHOTS}/rounds-${name}.png` }));
const map = () => page.evaluate(() => window.kira.game?.setup.map);
/** Sets the vehicle down `m` metres before a gate or a stop, at some speed. */
const before = (m, d, speed = 16) => page.evaluate(([back, side, v]) => {
  const { game } = window.kira;
  const s = game.trip ? game.trip.target.s : game.gates[0].s;
  game.car.place(s - back - game.track.start, side ?? (game.trip ? game.trip.target.d : game.gates[0].d));
  game.car.speed = v;
}, [m, d, speed]);
const moved = async (from) => {
  await page.waitForFunction((was) => window.kira.playing && window.kira.game.setup.map !== was, from, { timeout: 60_000 });
};
/** Gives the next job by hand. */
const call = (want) => page.evaluate(async (kind) => {
  const { someErrand, errandFee } = await import('/src/sim/errands.ts');
  const { game } = window.kira;
  let errand;
  do errand = someErrand(game.setup.map, Math.random); while (errand.way.length !== kind.legs);
  game.paid = 0;
  game.leap = null;
  game.ask({ id: 0, name: 'Tèo', look: [0, 1, 0, 0, 0, 2, 4], from: errand.from, to: errand.to, metres: errand.metres, fare: errandFee(errand, 2), errand, meal: kind.meal });
  return errand;
}, want);
const until = (phase) => page.waitForFunction((p) => window.kira.game?.trip?.phase === p, phase, { timeout: 30_000 });
const stop = async () => {
  await page.waitForFunction(() => !window.kira.game.leap);
  await page.evaluate(() => {
    const { game } = window.kira;
    game.car.place(game.trip.target.s - game.track.start, game.trip.target.d);
  });
};
/** Whether the display comes to say so. */
const says = (what) => page.waitForFunction((re) => new RegExp(re).test(document.querySelector('.hud').textContent), what, { timeout: 15_000 }).then(() => true, () => false);

await page.evaluate(() => window.kira.app.ride(0));
await racing(page);
await page.evaluate(() => (window.kira.game.wait = 1e9));
await before(45, -2, 0);
await page.waitForTimeout(700);
await shot('gate');
await page.keyboard.down('ArrowUp');
await before(14, 3);
await page.waitForTimeout(1500);
check((await map()) === 0, 'whoever passes on the right stays on the street');
await before(14);
await moved(0);
const at = await page.evaluate(() => ({ speed: window.kira.game.car.speed, gas: window.kira.keys.input.gas, dialogs: document.querySelectorAll('dialog, .phone').length }));
check(at.speed > 10 && at.gas && at.dialogs === 0, `through the gate without a question, still driving (${at.speed.toFixed(0)} m/s)`);
await page.keyboard.up('ArrowUp');
await shot('there');

const ride = await call({ legs: 2 });
await until('coming');
await stop();
await until('riding');
const from = await map();
await before(60, 0, 0);
await page.waitForTimeout(700);
await shot('wide');
check(await says('Sang '), 'the way leads over another street');
await page.evaluate(() => (window.kira.game.trip.walls = 2));
await before(14, 2.5);
await moved(from);
check((await map()) === ride.way[1].map, 'the passenger comes along to the next street');
check(await page.evaluate(() => window.kira.game.seated && window.kira.game.trip.walls === 2 && window.kira.game.trip.seconds > 0.3), 'and has not forgotten anything');
await shot('seated');
const purse = await page.evaluate(() => window.kira.app.profile.coins);
await stop();
await page.locator('.receipt .stars').waitFor({ timeout: 20_000 });
check((await page.evaluate(() => window.kira.app.profile.coins)) > purse, 'and pays at the end');

await call({ legs: 1, meal: 'Cơm tấm' });
await until('coming');
check(await says('Lấy cơm tấm'), 'a meal is fetched first');
await stop();
await until('riding');
check(await says('Còn \\d+ giây, món còn 100%'), 'it is hot, and whole');
await shot('meal');
await page.evaluate(() => { const g = window.kira.game; g.trip.bump(); g.car.place(g.trip.target.s - 90 - g.track.start, 0); });
await page.waitForFunction(() => window.kira.game.served, null, { timeout: 10_000 });
check(await says('món còn 8\\d%'), 'a bump spills some');
await page.evaluate(() => { const g = window.kira.game; g.car.place(g.trip.target.s - 16 - g.track.start, 0); });
await page.waitForTimeout(600);
await shot('hungry');
await stop();
await page.locator('.receipt .stars').waitFor({ timeout: 20_000 });
check(true, 'somebody hungry gives stars');
check(page.problems.length === 0, `no errors ${page.problems.join(' | ')}`);
await browser.close();
