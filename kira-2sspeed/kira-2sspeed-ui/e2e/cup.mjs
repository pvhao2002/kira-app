import { autopilot, check, hurry, launch, racing, visit } from './lib.mjs';

/* A cup: three races against the computer, `node e2e/cup.mjs`, or among two friends, `node e2e/cup.mjs room` (needs the service). */
const browser = await launch();
const shot = (page, name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
const sums = (page) => page.locator('.board tbody tr').evaluateAll((rows) => rows.map((r) => parseInt(r.cells[3]?.textContent ?? r.cells[2].textContent, 10)));
const legs = async (page, n) => {
  await page.locator('.top .btn', { hasText: 'Đua thường' }).click();
  await page.locator('[aria-label="Giải đấu"] button', { hasText: n }).click();
  await page.waitForTimeout(150);
  await shot(page, 'cup-rules');
  await page.keyboard.press('Escape');
};

if (process.argv[2] !== 'room') {
  const page = await visit(browser, 'desktop', { name: 'Hào', races: 5 });
  await page.evaluate(() => window.kira.app.meet());
  await page.locator('.room .btn', { hasText: 'Chọn map' }).click({ timeout: 30_000 });
  await page.getByRole('radio', { name: /km Nguyễn Huệ/ }).click();
  await legs(page, '3 chặng');
  await page.locator('.options > .btn.go').click();
  const purse = await page.evaluate(() => window.kira.app.profile.coins);
  const ran = [];
  let before = null;
  for (let leg = 1; leg <= 3; leg++) {
    await racing(page);
    await autopilot(page);
    await hurry(page);
    await page.waitForSelector('.result', { timeout: 150_000 });
    ran.push(await page.locator('.board p').first().innerText());
    const now = await sums(page);
    check((await page.locator('.board').innerText()).includes(`Chặng ${leg}/3`) && now.length === 8 && now.reduce((a, b) => a + b, 0) <= 39 * leg, `leg ${leg} is added up: ${now}`);
    check(before === null || now.some((n) => n > 10), 'points of the legs before are kept');
    before = now;
    await shot(page, `cup-leg${leg}`);
    if (leg === 1) {
      await page.locator('.pay .btn', { hasText: 'Về phòng' }).click();
      await page.waitForSelector('.room');
      check(/Chặng 2\/3. Đường ngẫu nhiên/.test(await page.locator('.line .help').innerText()), 'the room says what comes next');
      check((await page.locator('.tag small').allInnerTexts()).filter((t) => /^\d+ điểm$/.test(t)).length === 8, 'everybody wears their points');
      await shot(page, 'cup-room');
      await page.locator('.room .btn', { hasText: 'Chạy chặng 2' }).click();
    } else if (leg === 2) await page.locator('.pay .btn', { hasText: 'Chặng 3' }).click();
  }
  check(new Set(ran.map((r) => r.split(',')[0])).size > 1, `the legs are on different streets: ${ran.join(' | ')}`);
  await page.locator('.pay .btn', { hasText: 'Lên bục' }).click();
  await page.waitForSelector('.podium');
  const table = await sums(page);
  check(table.length === 8 && table.every((n, i) => i === 0 || n <= table[i - 1]), `the podium has the table in order: ${table}`);
  await page.waitForTimeout(2500);
  await shot(page, 'cup-podium');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(900);
  await shot(page, 'cup-podium-phone');
  await page.setViewportSize({ width: 740, height: 360 });
  await page.waitForTimeout(900);
  await shot(page, 'cup-podium-low');
  check((await page.evaluate(() => window.kira.app.profile.coins)) > purse, 'the purse has grown');
  await page.locator('.podium .btn', { hasText: 'Về phòng' }).click();
  check(await page.locator('.room .btn', { hasText: 'Chọn map' }).isVisible() && !/Chặng/.test(await page.locator('.line .help').innerText()), 'then the next cup can begin');
  check(page.problems.length === 0, `no errors in the console ${page.problems.join(' | ')}`);
} else {
  const host = await visit(browser, 'desktop', { name: 'Hào', races: 5 });
  await host.evaluate(() => {
    window.kira.app.meet();
    window.kira.app.invite();
  });
  await host.waitForFunction(() => /#\/phong\/[A-Z0-9]{5}$/.test(location.href));
  const guest = await visit(browser, 'phone', { name: 'Trâm', races: 5 }, host.url());
  await guest.locator('.drivers .go').click();
  const all = [host, guest];
  /** Nothing is drawn while they race, so both run in real time on any machine. */
  const run = async () => {
    await Promise.all(all.map(racing));
    for (const page of all) await page.evaluate(() => (window.kira.stage.renderer.render = () => {}));
    await Promise.all(all.map(autopilot));
    await Promise.all(all.map((page) => page.waitForSelector('.result', { timeout: 240_000 })));
  };
  await guest.locator('.room .btn', { hasText: 'Sẵn sàng' }).click();
  await host.locator('.room .btn', { hasText: 'Chọn map' }).click({ timeout: 30_000 });
  await host.getByRole('radio', { name: /km Nguyễn Huệ/ }).click();
  await host.locator('.stepper button').first().click();
  await legs(host, '3 chặng');
  await guest.locator('.line .help', { hasText: 'giải 3 chặng' }).waitFor();
  check(true, 'the guest reads that it is a cup');
  await host.locator('.options > .btn.go').click();
  for (let leg = 1; leg <= 3; leg++) {
    await run();
    const [a, b] = await Promise.all(all.map(sums));
    check(a.join() === b.join() && a.reduce((x, y) => x + y, 0) === 18 * leg, `leg ${leg}: both see the same points: ${a}`);
    if (leg === 3) break;
    await guest.locator('.pay .btn', { hasText: 'Về phòng' }).click();
    await host.locator('.pay .btn', { hasText: 'Về phòng' }).click();
    await guest.locator('.line .help', { hasText: `Chặng ${leg + 1}/3` }).waitFor();
    await guest.locator('.room .btn', { hasText: 'Sẵn sàng' }).click();
    if (leg === 1) {
      // The host may say where the next one is; a short one here.
      check(await host.locator('.line .help').innerText().then((t) => /Đường ngẫu nhiên|Đang đợi/.test(t)), 'the next street is left to chance');
    }
    await host.locator('.room .btn', { hasText: `Chạy chặng ${leg + 1}` }).waitFor();
    await host.waitForFunction(() => !document.querySelector('.room .btn.go').disabled);
    await host.locator('.room .btn', { hasText: 'Đổi đường' }).click();
    await host.getByRole('radio', { name: /km Nguyễn Huệ/ }).click();
    await host.locator('.options > .btn.go').click();
  }
  await Promise.all(all.map((page) => page.locator('.pay .btn', { hasText: 'Lên bục' }).click()));
  await Promise.all(all.map((page) => page.waitForSelector('.podium')));
  check((await sums(host)).join() === (await sums(guest)).join(), 'both stand on the same podium');
  await guest.waitForTimeout(500);
  await shot(guest, 'cup-podium-guest');
  await host.locator('.podium .btn', { hasText: 'Về phòng' }).click();
  await host.locator('.room .btn', { hasText: 'Chọn map' }).waitFor();
  check(all.every((page) => page.problems.length === 0), `no errors in any console ${all.flatMap((p) => p.problems).join(' | ')}`);
}
await browser.close();
