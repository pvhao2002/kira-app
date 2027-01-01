import { check, launch, racing, visit } from './lib.mjs';

/** On foot through a street, on a computer and on a phone. Works without the service. SHOTS=folder keeps pictures of the pages. */
const browser = await launch();
const shots = process.env.SHOTS;

async function stroll(screen) {
  const page = await visit(browser, screen, { name: 'Hào', races: 5 });
  const told = (ok, what) => check(ok, `${screen}: ${what}`);
  const look = (name) => shots && page.screenshot({ path: `${shots}/walk-${screen}-${name}.png`, timeout: 90_000 });
  const foot = () => page.evaluate(() => { const { x, y, z, way, yaw } = window.kira.game.foot; return { x, y, z, way, yaw }; });
  /** So many seconds of the street, none of them drawn. */
  const pass = (seconds) => page.evaluate((n) => {
    const { game } = window.kira;
    game.at ??= performance.now() + 1e6;
    for (let i = 0; i < n * 30; i++) game.loop.frame((game.at += 1000 / 30));
  }, seconds);

  await look('home');
  await page.locator('.gantry button', { hasText: 'Nhập vai' }).click();
  await page.locator('button', { hasText: 'Chọn phố' }).waitFor();
  await look('who');
  await page.locator('button', { hasText: 'Chọn phố' }).click();
  await page.locator('#from').waitFor();
  told((await page.locator('#from option').count()) >= 4, 'a street has places to start from');
  await look('where');
  await page.locator('.options .btn.go').click();
  await racing(page);
  await page.evaluate(() => (window.kira.game.frame = () => {}));
  const from = await foot();
  told(await page.locator('.hud.walking .coach').isVisible(), 'the first walk is explained');

  if (screen === 'desktop') await page.keyboard.down('ArrowUp');
  else await page.evaluate(() => window.kira.keys.stick(0, 0.8));
  await pass(3);
  if (screen === 'desktop') await page.keyboard.up('ArrowUp');
  else await page.evaluate(() => window.kira.keys.stick(0, 0));
  await pass(1);
  const to = await foot();
  told(to.way - from.way > 2.5 && Math.hypot(to.x - from.x, to.z - from.z) > 2, `walks ${(to.way - from.way).toFixed(1)} m in three seconds`);

  // Somebody within reach.
  const met = await page.evaluate(() => {
    const { game } = window.kira;
    const { passers: p, foot } = game;
    for (let k = 0; k < p.active; k++) {
      const i = p.list[k];
      for (let a = 0; a < 8; a++) {
        const [x, z] = [p.x[i] + Math.sin(a * 0.785) * 1.2, p.z[i] + Math.cos(a * 0.785) * 1.2];
        if (i >= p.count - p.walkers || foot.over(x, z) === null) continue;
        Object.assign(foot, { x, z, yaw: a * 0.785 + Math.PI });
        return true;
      }
    }
    return false;
  });
  await pass(0.4);
  told(met && (await page.locator('.hail').isVisible()), 'is told that there is somebody to talk to');
  if (screen === 'desktop') await page.keyboard.press('e');
  else await page.locator('.hail').tap();
  await pass(0.1);
  const words = await page.locator('.words').textContent();
  told(/.+: .+/.test(words), `hears: ${words}`);
  await look('talk');

  // Somewhere else at once.
  if (screen === 'desktop') await page.keyboard.press('m');
  else await page.locator('.deed', { hasText: 'Đi tới' }).tap();
  const place = page.locator('.places button').nth(2);
  const name = await place.textContent();
  await look('places');
  await place.click();
  await pass(1.5);
  const away = await foot();
  told(Math.hypot(away.x - to.x, away.z - to.z) > 100, `is at “${name}” at once`);

  await page.locator('.deed', { hasText: 'Nhảy múa' }).click();
  await pass(0.5);
  told(await page.evaluate(() => window.kira.game.deed?.act === 'dance'), 'dances');
  await look('dance');

  // Into the next street.
  const other = await page.evaluate(() => {
    const { game } = window.kira;
    const { at, gate } = game.gates[0];
    Object.assign(game.foot, { x: at.x, z: at.z });
    return gate.to;
  });
  await pass(1.5);
  await page.locator('.loading').waitFor({ timeout: 20_000 });
  await racing(page);
  await page.evaluate(() => (window.kira.game.frame = () => {}));
  const { map: there, from: door } = await page.evaluate(() => window.kira.game.setup);
  told(there === other.map && door === other.place, 'comes out in another street through a gate');
  await look('through');

  // Stops, takes a picture, goes home.
  if (screen === 'desktop') await page.keyboard.press('Escape');
  else await page.locator('.hud .pause').tap();
  await page.locator('dialog[open]').waitFor();
  await look('pause');
  await page.locator('dialog[open] button', { hasText: 'Chụp ảnh' }).click();
  await page.locator('.photo, .camera, .shutter').first().waitFor({ timeout: 10_000 });
  await look('photo');
  told(true, 'takes pictures');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  if (!(await page.locator('dialog[open]').count())) await page.locator('.hud .pause').click();
  await page.locator('dialog[open] button', { hasText: /Về trang chủ|Thoát|Nghỉ|Về nhà/ }).click();
  await page.locator('.gantry').waitFor();
  told(await page.evaluate(() => !window.kira.game), 'goes home');
  told(page.problems.length === 0, `no errors ${page.problems.join(' | ')}`);
}

await Promise.all(['desktop', 'phone'].map(stroll));
await browser.close();
