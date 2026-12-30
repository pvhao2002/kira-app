import { autopilot, check, hurry, launch, racing, visit } from './lib.mjs';

/* The film of the best moment: `node e2e/clip.mjs`, on the desktop and on a phone. The browser of the tests may only know webm. */
const browser = await launch();
const shot = (page, name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });

const film = async (screen) => {
  const page = await visit(browser, screen, { name: 'Hào', races: 5, settings: { quality: 'thap', sound: 50 } });
  await page.evaluate(() => window.kira.app.quick());
  await page.locator('.loading').click();
  await racing(page);
  await autopilot(page);
  await hurry(page);
  await page.waitForSelector('.result', { timeout: 100_000 });
  await shot(page, `clip-result-${screen}`);
  await page.locator('.pay .btn', { hasText: 'Quay clip' }).click();
  await page.waitForFunction(() => window.kira.playing && document.querySelector('.filming canvas'), null, { timeout: 60_000 });
  // One picture out of every shot, as it is on the film.
  await page.evaluate(() => {
    const { game } = window.kira;
    window.stills = [];
    const wanted = [0.8, 2.8, ...[0.3, 1.7].map((t) => game.script.slowAt + t), game.script.slowAt + 3, game.script.card + 1.2].filter((t) => t < game.script.seconds);
    const { frame } = game;
    game.frame = function film(now, ms) {
      frame.call(this, now, ms);
      if (wanted.length && this.t >= wanted[0]) {
        wanted.shift();
        window.stills.push(this.canvas.toDataURL('image/jpeg', 0.8));
      }
    };
  });
  await page.waitForTimeout(1500);
  await shot(page, `clip-filming-${screen}`);
  await page.waitForSelector('.filming video', { timeout: 150_000 });
  const stills = await page.evaluate(() => window.stills);
  if (process.env.SHOTS) for (const [i, s] of stills.entries()) (await import('node:fs')).writeFileSync(`${process.env.SHOTS}/clip-${screen}-${i}.jpg`, Buffer.from(s.split(',')[1], 'base64'));
  const facts = await page.evaluate(async () => {
    const video = document.querySelector('.filming video');
    await new Promise((done) => (video.readyState >= 1 ? done() : video.addEventListener('loadedmetadata', done)));
    const blob = await (await fetch(video.src)).blob();
    const seen = video.videoWidth;
    video.pause();
    // The length of a film that was written as it came is known only at its end.
    video.currentTime = 1e6;
    await new Promise((done) => video.addEventListener('seeked', done, { once: true }));
    const c = document.createElement('canvas');
    [c.width, c.height] = [36, 64];
    const g = c.getContext('2d');
    g.drawImage(video, 0, 0, 36, 64);
    const p = g.getImageData(0, 0, 36, 64).data;
    return { type: blob.type, size: blob.size, wide: seen, high: video.videoHeight, seconds: video.currentTime, sound: video.webkitAudioDecodedByteCount, blue: p.filter((v, i) => i % 4 === 2 && v > 120).length };
  });
  check(facts.wide === 720 && facts.high === 1280, `${screen}: the film stands upright: ${JSON.stringify(facts)}`);
  check(facts.seconds > 5 && facts.size > 200_000 && facts.sound > 0, `${screen}: it has some length, and sound`);
  check(facts.blue > 200, `${screen}: it ends with the card`);
  await shot(page, `clip-page-${screen}`);
  const canvas = await page.evaluate(() => [window.kira.stage.width, window.kira.stage.height]);
  check(canvas[0] !== 720 || canvas[1] !== 1280, `${screen}: the stage has its own size again: ${canvas}`);
  await page.locator('.filming .btn', { hasText: 'Quay lại' }).click();
  check(await page.locator('.result .btn', { hasText: 'Quay clip' }).isVisible(), `${screen}: back to the result`);
  await page.locator('.pay .btn', { hasText: 'Quay clip' }).click();
  await page.locator('.filming .btn', { hasText: 'Thôi' }).click({ timeout: 60_000 });
  check(await page.locator('.result').isVisible(), `${screen}: one can stop it`);
  check(page.problems.length === 0, `${screen}: no errors in the console ${page.problems.join(' | ')}`);
};

await Promise.all(['desktop', 'phone'].map(film));
await browser.close();
