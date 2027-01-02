/** The horn, and the road seen from near, from far, from the front of the vehicle and backwards. */
import { check, launch, racing, visit } from './lib.mjs';

const where = process.argv[2] ?? 'desktop';
const browser = await launch();
const page = await visit(browser, where, { name: 'Hào', coins: 100, races: 5, owned: { car: [0, 3] }, look: [Number(process.argv[3] ?? 0), 0, 0, 0, 0, 0, 0], settings: { quality: 'thap', sound: 0.5 } });
const shot = async (name) => process.env.SHOTS && (await page.screenshot({ path: `${process.env.SHOTS}/views-${name}.png` }));
await page.evaluate(() => window.kira.app.quick());
await racing(page);
await page.evaluate(() => {
  const { sound } = window.kira;
  window.honks = [];
  const honk = sound.honk.bind(sound);
  sound.honk = (...a) => (window.honks.push(a), honk(...a));
});
/** Where the camera is: metres in front of the vehicle, and whether it looks the same way. */
const eye = () => page.evaluate(() => {
  const { camera, car } = window.kira.game;
  const [sin, cos] = [Math.sin(car.yaw), Math.cos(car.yaw)];
  const e = camera.matrixWorld.elements;
  return { on: (camera.position.x - car.x) * sin + (camera.position.z - car.z) * cos, same: -(e[8] * sin + e[10] * cos) > 0 };
});
const settled = () => page.waitForTimeout(700);
const press = async (key, label) => (where === 'desktop' ? page.keyboard.press(key) : page.locator(`.touch [aria-label="${label}"]`).tap());
await page.waitForFunction(() => window.kira.game.raceMs > 300, null, { timeout: 60_000 });
await settled();
const near = await eye();
await shot('near');
await press('c', 'Đổi góc nhìn');
await settled();
const far = await eye();
await shot('far');
await press('c', 'Đổi góc nhìn');
await settled();
const nose = await eye();
await shot('nose');
check(near.on < -3 && far.on < near.on - 1.5 && nose.on > 0.5 && nose.same, `near ${near.on.toFixed(1)} m, far ${far.on.toFixed(1)} m, in front ${nose.on.toFixed(1)} m`);
await page.keyboard.down('b');
await settled();
check((await eye()).same === false, 'held, it looks back');
await shot('back');
await page.keyboard.up('b');
check((await page.evaluate(() => JSON.parse(localStorage.getItem('kira-2sspeed:v2')).settings.view)) === 2, 'the view is remembered');
await page.evaluate(() => { window.honks.length = 0; window.kira.game.patience = 1e9; });
const touch = async (type) => {
  const line = (touch.line ??= await page.context().newCDPSession(page));
  const b = await page.locator('.touch .horn').boundingBox();
  await line.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: b.x + b.width / 2, y: b.y + b.height / 2 }] });
};
if (where === 'desktop') await page.keyboard.down('h');
else await touch('touchStart');
await page.waitForTimeout(250);
if (where === 'desktop') await page.keyboard.up('h');
else await touch('touchEnd');
await settled();
check((await page.evaluate(() => window.honks.length)) > 0, 'the horn sounds');
check(page.problems.length === 0, `no errors ${page.problems.join(' | ')}`);
await browser.close();
