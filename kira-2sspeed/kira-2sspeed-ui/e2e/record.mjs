/** The record of a player: numbers, titles and the notebook with a stamp for every place. Works without the service. */
import { check, launch, racing, visit } from './lib.mjs';

const where = process.argv[2] ?? 'desktop';
const browser = await launch();
const page = await visit(browser, where, { name: 'Hào', coins: 100, races: 30, stats: { wins: 9 }, titles: ['dua-1', 'dua-25'], stamps: { 'nguyen-hue': [0, 1, 2] }, settings: { quality: 'thap', sound: 0 } });
const shot = async (name) => process.env.SHOTS && (await page.screenshot({ path: `${process.env.SHOTS}/record-${where}-${name}.png` }));
const press = (at) => (where === 'desktop' ? at.click() : at.tap());
const kept = () => page.evaluate(() => JSON.parse(localStorage.getItem('kira-2sspeed:v2')));

await press(page.locator('[aria-label="Hồ sơ"]'));
check((await page.locator('.facts p').innerText()) === 'Quen đường', 'a title has been earned');
check((await page.locator('.tasks li.full').count()) === 2, 'and the titles are listed');
await shot('titles');
await press(page.locator('.facts .btn.go'));
check((await page.locator('.stamps .on').count()) === 3, 'three stamps in the notebook');
await shot('notebook');
await press(page.locator('.options .btn.go'));
await racing(page);
// Carried to the last place of the street.
await page.evaluate(() => window.kira.game.go(3));
await page.waitForFunction(() => JSON.parse(localStorage.getItem('kira-2sspeed:v2')).stamps['nguyen-hue'].length === 4, null, { timeout: 60_000 });
const after = await kept();
check(after.coins === 100 + 20 + 150 + 100 && after.titles.includes('pho-1'), `the last stamp pays for itself, for the street and for a title: ${after.coins} coins`);
await shot('stamped');
check(page.problems.length === 0, `no errors ${page.problems.join(' | ')}`);

// A race counts.
await page.evaluate(() => window.kira.app.quick());
await racing(page);
await page.waitForFunction(() => window.kira.game.raceMs > 0, null, { timeout: 60_000 });
await page.evaluate(() => {
  const { game } = window.kira;
  game.hooks.over([{ slot: game.setup.entrants.find((e) => e.kind === 'own').slot, ms: 90_000, points: null }, { slot: 1, ms: 91_000 }], null);
});
const then = await kept();
check(then.stats.wins === 10 && then.stats.metres > 1000 && then.titles.includes('nhat-10'), 'a race won is counted, and brings a title');
check((await page.locator('main').innerText()).includes('Quen mặt ở bục'), 'which the page after the race tells');
await shot('race');
await browser.close();
