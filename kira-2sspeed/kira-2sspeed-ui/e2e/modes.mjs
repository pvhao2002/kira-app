import { autopilot, check, hurry, launch, racing, visit } from './lib.mjs';

/*
 * Every way to play, alone: that it starts, how heavy it is, and how it ends. `node e2e/modes.mjs desktop knock items`; without
 * arguments all of them on a computer and on a phone, which takes a few minutes without a graphics card.
 */
const [only, ...some] = process.argv.slice(2);
const browser = await launch();
const WAYS = [
  { mode: 'knock', rain: true, task: /Mốc/ },
  { mode: 'items', rain: false },
  { mode: 'team', rain: false, task: /^Đỏ \d+ – \d+ Xanh$/ },
  { mode: 'hunt', rain: false, task: /người đi bắt|Đi bắt! Còn/ },
  { mode: 'drift', rain: false },
  { mode: 'stroll', rain: true, task: /./ },
];

const tour = async (screen) => {
  const page = await visit(browser, screen, { name: 'Hào', races: 5, settings: { quality: 'vua', sound: 0 } });
  for (const { mode, rain, task } of WAYS.filter((w) => !some.length || some.includes(w.mode))) {
    await page.evaluate(([mode, rain]) => {
      const { app } = window.kira;
      app.home();
      app.meet();
      app.choose(3, 1);
      app.rules({ mode, rain, cup: 1 });
      app.start(0.65);
    }, [mode, rain]);
    await page.locator('.loading').click();
    await racing(page);
    await autopilot(page);
    // At the start line everyone is in the picture; then at five places along the way.
    const drawn = () => page.evaluate(async () => {
      const { game, stage: { renderer: { info: { render } } } } = window.kira;
      for (const from = game.frames; game.frames < from + 2; ) await new Promise(requestAnimationFrame);
      return { calls: render.calls, triangles: render.triangles };
    });
    const grid = await drawn();
    const spots = [];
    for (let i = 0; i < 5; i++) {
      await page.evaluate(() => {
        const { game, stage: { renderer } } = window.kira;
        const { render } = renderer;
        let now = performance.now();
        renderer.render = () => {};
        for (let i = 0; i < 60 * 4; i++) game.loop.frame((now += 1000 / 60));
        renderer.render = render;
        game.loop.reset();
      });
      spots.push(await drawn());
    }
    const middle = (what) => spots.map((s) => s[what]).sort((a, b) => a - b)[2];
    const road = { calls: middle('calls'), triangles: middle('triangles') };
    const said = await page.locator('.task').innerText().catch(() => '');
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/modes-${mode}-${screen}.png` });
    check(grid.calls <= 150 && grid.triangles <= 450_000 && road.calls <= 90 && road.triangles <= 300_000, `${screen}, ${mode}: ${grid.calls} calls and ${grid.triangles} triangles at the start, ${road.calls} and ${road.triangles} on the road`);
    if (task) check(task.test(said), `${screen}, ${mode}: says what there is to do: ${said}`);
    if (mode === 'stroll') continue;
    await hurry(page);
    await page.waitForSelector('.result', { timeout: 60_000 });
    const text = (await page.locator('.result h1').innerText()).trim();
    check(mode === 'drift' ? /điểm/.test(text) : /nhất|nhì|ba|thứ|loại|đội|hòa|thoát|bắt/i.test(text), `${screen}, ${mode} ends: ${text}`);
  }
  check(page.problems.length === 0, `${screen}: no errors in the console ${page.problems.join(' | ')}`);
};

for (const screen of only ? [only] : ['desktop', 'phone']) await tour(screen);
await browser.close();
