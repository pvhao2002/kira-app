import { autopilot, check, launch, racing, visit } from './lib.mjs';

const browser = await launch();
const page = await visit(browser, 'desktop');
const read = (fn, arg) => page.evaluate(fn, arg);

// The first visit asks for a name and nothing else, and shows who will drive.
const alone = (who) => page.waitForFunction((who) => {
  const g = window.kira.garage;
  return g.crew?.units.length === 1 && g.crew.units[0].who === who && !g.car.visible;
}, who, { timeout: 20_000 }).then(() => true, () => false);
check(await alone('nam'), 'he stands on the name page');
await page.fill('#name', '   ');
await page.keyboard.press('Enter');
check(await page.locator('.help.wrong').isVisible(), 'an empty name is refused with a reason');
await page.fill('#name', '<img onerror=al>');
await page.locator('.who button', { hasText: 'Elena' }).click();
check(await alone('nu'), 'she takes his place when Elena is picked');
await page.locator('.name-page .btn').click();
await page.waitForFunction(() => window.kira.garage.car.visible);
check((await page.locator('.home .plate span').innerText()) === '<img onerror=al>', 'markup in a name stays text');
check(await read(() => window.kira.app.profile.look[6] === 1), 'she drives when Elena is picked');

// Two ways on: Shopping …
await page.locator('.gantry button', { hasText: 'Shopping' }).click();
await page.locator('.tabs button', { hasText: 'Sơn' }).click();
await page.locator('.goods button', { hasText: 'Đỏ ớt' }).click();
await page.locator('.detail .btn').click();
check((await page.locator('.top .coins').innerText()).startsWith('200'), 'buying takes the price');
await page.reload();
await page.waitForFunction(() => window.kira);
check(await read(() => window.kira.app.profile.look[1] === 1), 'the purchase survives a reload');

// Clothes are tried on by the driver, everything else is shown on the vehicle.
await page.locator('.gantry button', { hasText: 'Shopping' }).click();
await page.locator('.tabs button', { hasText: 'Áo mũ' }).click();
check(await alone('nu'), 'the driver tries on the clothes');
// Shot, click and shot in one go, so that she does not move in between.
const dyed = await read(() => {
  const { stage: { canvas, renderer, camera }, garage: { scene, crew } } = window.kira;
  const shot = () => {
    renderer.render(scene, camera);
    const pen = new OffscreenCanvas(canvas.width, canvas.height).getContext('2d');
    pen.drawImage(canvas, 0, 0);
    return pen.getImageData(0, 0, canvas.width, canvas.height).data;
  };
  const before = shot();
  // Not the red one: her own is crimson.
  [...document.querySelectorAll('.goods button')].find((b) => b.textContent.includes('xanh ngọc')).click();
  const after = shot();
  crew.group.visible = false;
  const empty = shot();
  crew.group.visible = true;
  const differ = (a, b, i) => Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 24;
  let [all, other] = [0, 0];
  for (let i = 0; i < empty.length; i += 4) {
    if (!differ(before, empty, i)) continue;
    all++;
    if (differ(before, after, i)) other++;
  }
  return other / all;
});
check(dyed > 0.1 && dyed < 0.5, `another jacket dyes the panels of her suit at once, not all of her (${(dyed * 100).toFixed(0)} %)`);
const tall = () => read(() => window.kira.garage.aim.tall);
const whole = await tall();
await page.locator('.tabs button', { hasText: 'Tay đua' }).click();
check((await alone('nu')) && (await tall()) < whole / 2, 'her face is seen from close by');
await page.locator('.tabs button', { hasText: 'Sơn' }).click();
await page.waitForFunction(() => window.kira.garage.car.visible);
await page.keyboard.press('Escape');

// … and the race: first who drives …
await page.locator('.gantry button', { hasText: 'Đua' }).click();
const card = (name) => page.locator('.pick', { hasText: name });
const chosen = async (name) => (await card(name).getAttribute('aria-checked')) === 'true';
check((await chosen('Elena')) && !(await chosen('Alex')), 'the one who drove last is chosen');
await card('Alex').click();
check((await chosen('Alex')) && (await read(() => window.kira.app.profile.look[6] === 0)), 'a click takes the other one');
await page.keyboard.press('ArrowRight');
check(await chosen('Elena'), 'so do the arrows');
check((await page.locator('.pick').count()) === 11, 'eleven of them');
await page.keyboard.press('F5');

// … then the room, where everyone gets ready.
const next = page.locator('.room .btn', { hasText: 'Chọn map' });
check((await page.locator('.tag:visible').count()) === 8, 'seven drivers wait in the room');
check(await next.isDisabled(), 'the host waits until all are ready');
await page.locator('.avatar').click();
check(await chosen('Elena'), 'the portrait in the room leads back to the drivers');
await page.locator('.drivers .go').click();
await page.waitForFunction(() => window.kira.garage.crew?.units.length === 8);
await page.waitForFunction(() => document.querySelectorAll('.tag.ready').length === 8, null, { timeout: 10_000 });
await page.keyboard.press('F5');
check((await page.locator('.stone:visible').count()) === 7, 'F5 goes on: six streets in Saigon, or any');
await page.locator('.streets button', { hasText: 'Đường dài' }).click();
check((await page.locator('.stone:visible').count()) === 9, 'eight long roads, or any');
await page.locator('.streets button', { hasText: 'Hà Nội' }).click();
check((await page.locator('.stone:visible').count()) === 8, 'seven streets in Hanoi, or any');
check(await read(() => [...document.querySelectorAll('.stone:not(.lot) .photo')].every((p) => p.querySelector('img'))), 'each with its picture');
check((await page.locator('.stone.lot').getAttribute('aria-checked')) === 'true', 'left to chance unless somebody chooses');
await page.locator('.stone', { hasText: 'Hồ Gươm' }).click();

// A street that cannot be fetched leads back to the room, and the choice is kept.
await page.route(/ho-guom\.bin/, (r) => (r.request().resourceType() === 'script' ? r.continue() : r.abort()));
await page.locator('.options > .btn.go').click();
await page.waitForSelector('.room', { timeout: 20_000 });
check((await page.locator('#toast').innerText()).includes('Không tải được'), 'a street that does not arrive is explained');
await page.waitForTimeout(700);
const columns = await read(() => [...document.querySelectorAll('.tag:not([hidden])')].map((t) => Math.round(t.getBoundingClientRect().left)));
check(new Set(columns).size === 8, 'back in the room, everyone has their name above their head');
await page.unrouteAll();
page.problems.length = 0;
await page.keyboard.press('F5');
check((await page.locator('.stone', { hasText: 'Hồ Gươm' }).getAttribute('aria-checked')) === 'true', 'the street is still chosen');

// Everybody dances while the street is loaded.
const began = Date.now();
await page.locator('.options > .btn.go').click();
check((await page.locator('.loading .sign').innerText()).includes('Hồ Gươm'), 'the sign says where we go');
check(await read(() => window.kira.garage.crew.units.every((u) => u.act === 'dance')), 'all eight dance');
await racing(page);
check(Date.now() - began >= 5000, 'for five seconds at least');

// Driving with real keys.
const line = await read(() => window.kira.game.field.map((c) => c.body.progress));
check(line.length === 8 && Math.max(...line) - Math.min(...line) < 1e-3, 'all eight start on one line');
check((await page.locator('.hud .minimap').isVisible()) && (await page.locator('.hud .wheel').isVisible()), 'wheel and small map are on the screen');
check((await page.locator('.hud .driver').getAttribute('data-who')) === '1' && (await page.locator('.hud .driver').isVisible()), 'and so is the driver');
check(await read(() => window.kira.game.car.spec.vMax > 46 && window.kira.game.car.spec.drift < 1), 'who changes how the vehicle runs');
// Nothing is drawn from here on, so the keys are tried in real time on any machine.
await read(() => (window.kira.stage.renderer.render = () => {}));
await page.waitForFunction(() => window.kira.game.raceMs > 400);
await page.keyboard.down('ArrowUp');
await page.waitForFunction(() => window.kira.game.car.speed > 25);
await page.keyboard.down('Shift');
await page.keyboard.down('ArrowLeft');
await page.waitForFunction(() => window.kira.game.car.drifting);
check(true, 'Shift with an arrow drifts');
check(/rotate\(-[1-9]/.test(await page.locator('.wheel > span').getAttribute('style')), 'the wheel turns with the keys');
await page.locator('.driver[data-on="drift"] .radio:not([hidden])').waitFor();
check(true, 'the driver lights up and says something about it');
await page.keyboard.up('ArrowLeft');
await page.keyboard.up('Shift');
// Back to the middle of the road: a wall would put the N2O out. Until the vehicle runs again it takes no orders.
await page.keyboard.down('r');
await page.waitForFunction(() => window.kira.game.car.speed === 0);
await page.keyboard.up('r');
await page.waitForFunction(() => window.kira.game.car.speed > 5);
await read(() => (window.kira.game.car.bottles = 1));
await page.keyboard.down('Control');
await page.waitForFunction(() => window.kira.game.car.nitroT > 0);
await page.keyboard.press('r');
await page.waitForTimeout(300);
check(await read(() => window.kira.playing), 'Ctrl + R resets the car instead of reloading the page');
await page.keyboard.up('Control');
await page.keyboard.press('Escape');
const stopped = await read(() => window.kira.game.raceMs);
await page.waitForTimeout(500);
check((await read(() => window.kira.game.raceMs)) === stopped, 'Escape stops a solo race');
await page.keyboard.press('Escape');
await page.keyboard.up('ArrowUp');

// The rest of the race, without drawing.
const before = await read(() => window.kira.app.profile.coins);
const finish = async () => {
  await autopilot(page);
  await read(() => {
    const { game } = window.kira;
    let now = performance.now();
    for (let i = 0; i < 60 * 300 && !game.done; i++) game.loop.frame((now += 1000 / 60));
  });
  await page.waitForSelector('.result');
};
await finish();
check((await page.locator('.board tbody tr').count()) === 8, 'the result lists all eight');
check((await read(() => window.kira.app.profile.coins)) > before, 'the race pays');
await page.locator('.btn', { hasText: 'Về phòng' }).click();
check((await page.locator('.tag:visible').count()) === 8, 'the way back leads to the same room');

// A road with two ends: from the airport to District 7, once.
await page.waitForFunction(() => document.querySelectorAll('.tag.ready').length === 8, null, { timeout: 20_000 });
await page.keyboard.press('F5');
await page.locator('.streets button', { hasText: 'Đường dài' }).click();
await page.locator('.stone', { hasText: 'Quận 7' }).click();
await page.locator('.options > .btn.go').click();
await racing(page);
const left = await page.locator('.hud .lap').innerText();
check(/^Còn 5,[0-9] km$/i.test(left.replace(/\s+/g, ' ')), `it tells how far the finish is (${left})`);
await read(() => (window.kira.stage.renderer.render = () => {}));
await finish();
const { place, took } = await read(() => ({ place: document.querySelectorAll('.board tbody tr').length, took: window.kira.game?.raceMs ?? 0 }));
check(place === 8, `and there all eight come in (${Math.round(took / 1000)} s)`);
await page.locator('.btn', { hasText: 'Về phòng' }).click();
check(page.problems.length === 0, `no errors in the console ${page.problems.join(' | ')}`);
await browser.close();
