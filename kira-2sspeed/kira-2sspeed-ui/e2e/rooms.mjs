import { autopilot, check, launch, racing, visit } from './lib.mjs';

/* Three friends in one room, `node e2e/rooms.mjs knock` in the rain or `items`. Needs the service, like online.mjs. */
const way = process.argv[2] ?? 'knock';
const browser = await launch();
const shot = (page, name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
const host = await visit(browser, 'desktop', { name: 'Hào', races: 5 });
await host.evaluate(() => {
  window.kira.app.meet();
  window.kira.app.invite();
});
await host.waitForFunction(() => /#\/phong\/[A-Z0-9]{5}$/.test(location.href));
const guests = await Promise.all([['phone', 'Trâm'], ['desktop', 'Tèo']].map(async ([screen, name]) => {
  const page = await visit(browser, screen, { name, races: 5 }, host.url());
  await page.locator('.drivers .go').click();
  await page.waitForSelector('.room');
  await page.locator('.room .btn', { hasText: 'Sẵn sàng' }).click();
  return page;
}));
const [fast, slow] = guests;
const all = [host, ...guests];

await host.waitForFunction(() => document.querySelectorAll('.tag:not([hidden])').length === 3 && !document.querySelector('.room .btn.go').disabled);
await host.locator('.room .btn', { hasText: 'Chọn map' }).click();
await host.getByRole('radio', { name: /km Nguyễn Huệ/ }).click();
await host.locator('.stepper button').first().click();
const pick = async (name) => {
  await host.locator('.top .btn', { hasText: /Đua thường|Loại trực tiếp|Đạo cụ/ }).click();
  const ways = await host.locator('.modes [role=radio] b').allInnerTexts();
  await host.locator('.modes [role=radio]', { hasText: name }).click();
  return ways;
};
/** Nothing is drawn while they race, so three run in real time on any machine. */
const still = (page) => page.evaluate(() => {
  const { renderer } = window.kira.stage;
  window.draw ??= renderer.render;
  renderer.render = () => {};
});
const drawn = async (page, name) => {
  await page.evaluate(() => (window.kira.stage.renderer.render = window.draw));
  await page.waitForTimeout(400);
  await shot(page, name);
  await still(page);
};
const begin = async () => {
  await host.locator('.options > .btn.go').click();
  await Promise.all(all.map(racing));
  await Promise.all(all.map(still));
};

if (way === 'knock') {
  check((await pick('Loại trực tiếp')).join() === 'Đua thường,Loại trực tiếp,Đạo cụ', 'the host is offered what friends can play together');
  await host.locator('.top .btn', { hasText: 'Loại trực tiếp' }).click();
  await host.locator('.choices button', { hasText: 'Trời mưa' }).click();
  await host.keyboard.press('Escape');
  await fast.locator('.line .help', { hasText: 'Loại trực tiếp, mưa' }).waitFor();
  check(true, 'the way to play and the weather reach the guests');
  await shot(host, 'rooms-maps');
  await shot(fast, 'rooms-guest');

  await begin();
  check((await Promise.all(all.map((p) => p.evaluate(() => window.kira.game.setup.mode === 'knock' && window.kira.game.car.wet)))).every(Boolean), 'everybody races a knockout in the rain');
  await Promise.all([host, fast].map(autopilot));
  await slow.waitForFunction(() => window.kira.game.own.racer.out > 0, null, { timeout: 60_000 });
  check((await slow.locator('.note').innerText()) === 'Bị loại, hạng 3', 'whoever has not moved is out at the first mark');
  await host.waitForFunction(() => window.kira.game.field.some((c) => c.gone));
  await slow.waitForFunction(() => window.kira.game.watched !== window.kira.game.own, null, { timeout: 10_000 });
  check(/Đang xem/.test(await slow.locator('.task').innerText().catch(() => '')), 'and watches the others from then on');
  await drawn(slow, 'rooms-watching');
  await Promise.all(all.map((page) => page.waitForSelector('.result', { timeout: 90_000 })));
  const boards = await Promise.all(all.map((page) => page.locator('.board tbody').innerText()));
  check(new Set(boards).size === 1 && /Tèo\s+Bị loại/.test(boards[0]), `all see the same result: ${JSON.stringify(boards[0])}`);
} else {
  await pick('Đạo cụ');
  await begin();
  await Promise.all([host, fast].map(autopilot));
  await host.waitForFunction(() => window.kira.game.raceMs > 4000);
  /** What this player holds, used with the key. */
  const use = async (page, item) => {
    await page.evaluate((n) => {
      const { game } = window.kira;
      const play = game.plays.find((p) => p.held);
      play.held[game.ownIndex] = n;
      play.pressed = false;
      game.obey = ((obey) => function once() {
        obey.call(this);
        this.controls.nitro = true;
        this.obey = obey;
      })(game.obey);
    }, item);
  };
  await use(host, 1);
  const dropped = (page) => page.waitForFunction(() => window.kira.game.plays.find((p) => p.held).things.peels.some((p) => p.on), null, { timeout: 5000 }).then(() => true, () => false);
  check((await Promise.all(all.map(dropped))).every(Boolean), 'a skin that one has dropped lies on every road');
  await use(slow, 2);
  const hit = await Promise.all([host, fast].map((page) => page.waitForFunction(() => window.kira.game.car.spinT > 0, null, { timeout: 12_000 }).then(() => 1, () => 0)));
  check(hit[0] + hit[1] === 1, `the sandal of the last one finds the one in front, and only that one: ${hit}`);
  await drawn(fast, 'rooms-items');
}
check(all.every((page) => page.problems.length === 0), `no errors in any console ${all.flatMap((p) => p.problems).join(' | ')}`);
await browser.close();
