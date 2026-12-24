import { autopilot, check, launch, racing, visit } from './lib.mjs';

const browser = await launch();
const host = await visit(browser, 'desktop', { name: 'Hào' });

await host.locator('button', { hasText: 'Đua online' }).click();
await host.fill('#code', 'ZZZZ');
await host.locator('.join .btn').click();
await host.locator('.line .help', { hasText: 'Không có phòng' }).waitFor();
check(true, 'a wrong code is explained');
await host.locator('button', { hasText: 'Tạo phòng riêng' }).click();
await host.waitForSelector('.room');

// The link is all a friend needs.
const guest = await visit(browser, 'phone', { name: 'Bảo Trâm' }, host.url());
await guest.waitForSelector('.room');
await host.locator('.seats .plate', { hasText: 'Bảo Trâm' }).waitFor();
check(await guest.locator('.seats .plate', { hasText: 'Hào' }).isVisible(), 'the link leads into the same room');
await host.locator('.stepper button').first().click();
await host.locator('.stepper button').first().click();
await guest.locator('.about', { hasText: '1 vòng' }).waitFor();
check(true, 'the choice of the host reaches the guest');
await host.keyboard.press('F5');
await guest.locator('.row .btn', { hasText: 'Sẵn sàng' }).click();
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
await host.locator('.seats .plate', { hasText: 'Bảo Trâm' }).waitFor({ state: 'detached' });
check(true, 'leaving frees the seat');
check([host, guest].every((page) => page.problems.length === 0), `no errors in either console ${[...host.problems, ...guest.problems].join(' | ')}`);
await browser.close();
