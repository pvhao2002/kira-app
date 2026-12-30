import { autopilot, check, launch, racing, visit } from './lib.mjs';

const browser = await launch();
const host = await visit(browser, 'desktop', { name: 'Hào' });

await host.locator('.gantry button', { hasText: 'Đua' }).click();
await host.locator('.drivers .go').click();
await host.locator('.btn', { hasText: 'Phòng khác' }).click();
await host.fill('#code', 'ZZZZ');
await host.locator('.join .btn').click();
await host.locator('.dialog .help', { hasText: 'Không có phòng' }).waitFor();
check(true, 'a wrong code is explained');
await host.locator('.dialog .btn', { hasText: 'Đóng' }).click();
await host.locator('.btn', { hasText: 'Mời bạn' }).click();
await host.waitForFunction(() => /#\/phong\/[A-Z0-9]{5}$/.test(location.href));
check((await host.locator('.tag:visible').count()) === 8, 'until somebody comes, the computer drivers stay');

// The link is all a friend needs: it asks who drives and leads into the room.
const guest = await visit(browser, 'phone', { name: 'Bảo Trâm' }, host.url());
await guest.locator('.racer', { hasText: 'Elena' }).click();
await guest.locator('.drivers .go').click();
await guest.waitForSelector('.room');
await host.locator('.tag', { hasText: 'Bảo Trâm' }).waitFor();
await host.waitForFunction(() => document.querySelectorAll('.tag:not([hidden])').length === 2);
check(await guest.locator('.tag', { hasText: 'Hào' }).isVisible(), 'the link leads into the same room, and the computer drivers have left');
const choose = host.locator('.room .btn', { hasText: 'Chọn map' });
check(await choose.isDisabled(), 'the host waits for the guest');
await guest.locator('.room .btn', { hasText: 'Sẵn sàng' }).click();
await host.waitForFunction(() => !document.querySelector('.room .btn.go').disabled);
await choose.click();
await host.getByRole('radio', { name: /km Nguyễn Huệ/ }).click();
await host.locator('.stepper button').first().click();
await guest.locator('.line .help', { hasText: 'Nguyễn Huệ, 1 vòng' }).waitFor();
check(true, 'the choice of the host reaches the guest');
await host.locator('.options > .btn.go').click();
await Promise.all([host, guest].map((page) => page.waitForSelector('.loading')));
check(await guest.evaluate(() => window.kira.garage.members.length === 2), 'both dance on both screens');
await Promise.all([host, guest].map(racing));

// Nothing is drawn while the test driver races, so both run in real time on any machine.
for (const page of [host, guest]) {
  await autopilot(page);
  await page.evaluate(() => (window.kira.stage.renderer.render = () => {}));
}
await host.waitForFunction(() => window.kira.game.raceMs > 5000);
const apart = async (seen, truth) => {
  const [a, b] = await Promise.all([
    seen.evaluate(() => window.kira.game.field.find((c) => c.remote).body.progress),
    truth.evaluate(() => window.kira.game.car.progress),
  ]);
  return Math.abs(a - b);
};
check((await apart(host, guest)) < 0.02, 'the host sees the guest where the guest is');
await guest.evaluate(() => window.kira.online.socket.close());
await guest.waitForFunction(() => /Đã nối lại/.test(document.querySelector('.note').textContent), null, { timeout: 10_000 });
check(true, 'a dropped line comes back in the middle of the race');
await Promise.all([host, guest].map((page) => page.waitForSelector('.result', { timeout: 120_000 })));
const [one, two] = await Promise.all([host, guest].map((page) => page.locator('.board tbody').innerText()));
check(one === two && !one.includes('Chưa'), `both see the same result: ${JSON.stringify(one)}`);

await host.locator('.btn', { hasText: 'Về phòng' }).click();
await guest.locator('.btn', { hasText: 'Rời phòng' }).click();
await host.locator('.tag', { hasText: 'Bảo Trâm' }).waitFor({ state: 'hidden' });
check((await host.locator('.tag:visible').count()) === 8, 'leaving frees the seat, the computer drivers are back');
check([host, guest].every((page) => page.problems.length === 0), `no errors in either console ${[...host.problems, ...guest.problems].join(' | ')}`);
await browser.close();
