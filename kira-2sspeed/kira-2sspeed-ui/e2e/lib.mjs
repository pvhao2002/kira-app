/*
 * Browser checks, run by hand against the dev server:
 *   npm run dev                                (and the service on port 8092 for online.mjs)
 *   npm i --no-save playwright-core            (needs an installed Chrome)
 *   node e2e/solo.mjs && node e2e/phone.mjs && node e2e/tablet.mjs && node e2e/keys.mjs && node e2e/online.mjs
 * and the others next to them: modes, trials, rooms, cup, daily, record, self, views, rounds, ride, walk, pad, hands, voice, clip, challenge.
 * They use `window.kira`, which only the dev server exposes. Without a graphics card everything is slower, not wrong.
 */
import { chromium } from 'playwright-core';

const URL = process.env.GAME_URL ?? 'http://localhost:4212/';
const SCREENS = {
  desktop: { viewport: { width: 1280, height: 720 } },
  phone: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 },
  tablet: { viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true },
};
const KEY = 'kira-2sspeed:v2';

export const launch = () => chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

/** A new visitor, or one with a saved profile. `first` runs in the page before anything else; `ready` tells that it is there. */
export async function visit(browser, screen, profile, url = URL, first, ready = () => window.kira) {
  const context = await browser.newContext(SCREENS[screen]);
  if (first) await context.addInitScript(first);
  const page = await context.newPage();
  page.problems = [];
  page.on('pageerror', (e) => page.problems.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/WebSocket/.test(m.text())) page.problems.push(m.text());
  });
  if (profile) {
    const saved = JSON.stringify({ settings: { quality: 'thap', sound: 0 }, ...profile });
    await context.addInitScript(([k, v]) => localStorage.getItem(k) ?? localStorage.setItem(k, v), [KEY, saved]);
  }
  await page.goto(url);
  await page.waitForFunction(ready);
  return page;
}

export const racing = (page) => page.waitForFunction(() => window.kira.playing, null, { timeout: 60_000 });

/** Puts the test driver of the unit tests behind the wheel. */
export const autopilot = (page) =>
  page.evaluate(async () => {
    const { Driver } = await import('/src/sim/driver.testkit.ts');
    const { game, keys } = window.kira;
    const driver = new Driver(game.track, true);
    const { step } = game;
    game.step = function drive(dt, left) {
      if (this.own.racer.finishMs === null) Object.assign(keys.input, driver.drive(dt, this.car));
      step.call(this, dt, left);
    };
  });

/** The rest of a race against bots or a ghost, many pictures at once and none of them drawn. */
export const hurry = (page) =>
  page.evaluate(() => {
    const { game } = window.kira;
    let now = performance.now();
    game.frame = () => {
      for (let i = 0; i < 25 && !game.dropped; i++) game.loop.frame((now += 1000 / 60));
    };
  });

export function check(ok, what) {
  console.log(ok ? 'ok   ' : 'FAIL ', what);
  if (!ok) process.exitCode = 1;
}
