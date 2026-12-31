// The portraits on the driver page and in the corner of a race -> src/art/drivers/: everybody as they stand in the workshop, before a
// street of the game. Only after somebody's model has changed: node e2e/portraits.mjs [name ...]
import { writeFile, readFile } from 'node:fs/promises';
import { launch, visit } from './lib.mjs';

const OUT = process.env.OUT ?? new URL('../src/art/drivers/', import.meta.url).pathname;
const MAPS = new URL('../src/art/maps/', import.meta.url).pathname;
/** Name of the file, street behind them, how they are turned. */
const WHO = [['alex', 'nguyen-hue', 0.30], ['elena', 'bui-vien', -0.12], ['khoa', 'ho-tay', 0.30], ['akari', 'prenn', 0.10], ['vy', 'ho-tay', 0.22], ['mia', 'bui-vien', 0.25],
  ['na', 'nguyen-hue', -0.2], ['lily', 'prenn', 0.28], ['thu', 'thai-van-lung', -0.18], ['ruby', 'nguyen-hue', 0.2], ['yuki', 'thai-van-lung', 0.24]];

const browser = await launch();
const page = await visit(browser, 'desktop', { name: 'Hào', races: 5, settings: { quality: 'cao', sound: 0 } });
await page.setViewportSize({ width: 1500, height: 1500 });
await page.addStyleTag({ content: 'body > *:not(canvas):not(:has(canvas)), #ui { visibility: hidden !important }' });
for (const [who, [name, street, turned]] of WHO.entries()) {
  if (process.argv.length > 2 && !process.argv.includes(name)) continue;
  await page.evaluate(([who, turned]) => {
    const g = window.kira.garage;
    g.stand({ left: 50, top: 50, width: 1400, height: 1400 }, true);
    g.model({ name: 'Mận', look: [0, 0, 0, 0, 0, 0, who], act: 'idle' }, 'face');
    g.turned = turned;
    g.arrange();
  }, [who, turned]);
  await page.waitForFunction((who) => window.kira.garage.crew?.units[0]?.look.startsWith(`0,0,0,0,0,0,${who} `), who, { timeout: 20_000 });
  await page.evaluate(() => {
    const g = window.kira.garage;
    Object.assign(g.at, g.aim);
    g.scene.traverse((o) => { if (o.isMesh && !g.crew.units.some((u) => u.mesh === o)) o.visible = false; });
  });
  await page.waitForTimeout(900);
  const shot = (await page.screenshot({ clip: { x: 50, y: 50, width: 1400, height: 1400 } })).toString('base64');
  const back = (await readFile(`${MAPS}${street}.webp`)).toString('base64');
  const made = await page.evaluate(async ([shot, back]) => {
    const picture = async (type, data) => createImageBitmap(await (await fetch(`data:image/${type};base64,${data}`)).blob());
    const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d', { willReadFrequently: true });
    const N = 1400;
    const cut = canvas(N, N);
    cut.drawImage(await picture('png', shot), 0, 0);
    const d = cut.getImageData(0, 0, N, N);
    // Nothing but the empty room is quite black: from the edge inwards it goes.
    const dark = (i) => d.data[i * 4 + 3] && Math.max(d.data[i * 4], d.data[i * 4 + 1], d.data[i * 4 + 2]) < 3;
    const next = [];
    for (let i = 0; i < N; i++) next.push(i, i * N, i * N + N - 1);
    // Between an arm and the body one sees the room too, with no way there from the edge: any black square.
    const B = 14;
    for (let y = 0; y + B <= N; y += B) for (let x = 0; x + B <= N; x += B) if (Array.from({ length: B * B }, (_, k) => (y + Math.floor(k / B)) * N + x + (k % B)).every(dark)) next.push(y * N + x);
    while (next.length) {
      const i = next.pop();
      if (!dark(i)) continue;
      d.data[i * 4 + 3] = 0;
      const x = i % N;
      if (x > 0) next.push(i - 1);
      if (x < N - 1) next.push(i + 1);
      if (i >= N) next.push(i - N);
      if (i < N * (N - 1)) next.push(i + N);
    }
    // Where the head is.
    let [top, sum, count] = [N, 0, 0];
    for (let i = 0; i < N * N; i++) if (d.data[i * 4 + 3]) { if (i < top * N) top = Math.floor(i / N); if (i < (top + 330) * N) { sum += i % N; count++; } }
    cut.putImageData(d, 0, 0);
    const middle = sum / count;
    const street = await picture('webp', back);
    /** `wide`: how much of the 1400 the picture shows across, `up` of that above the hair. */
    const make = async (size, wide, up, soft) => {
      const c = canvas(size, size);
      const k = Math.max(size / street.width, size / street.height) * 1.25;
      c.filter = `blur(${soft}px) brightness(0.72) saturate(1.25)`;
      c.drawImage(street, (size - street.width * k) / 2, (size - street.height * k) / 2, street.width * k, street.height * k);
      c.filter = 'none';
      c.imageSmoothingQuality = 'high';
      const s = size / wide;
      c.drawImage(cut.canvas, -(middle - wide / 2) * s, -(top - up * wide) * s, N * s, N * s);
      const blob = await new Promise((done) => c.canvas.toBlob(done, 'image/webp', 0.86));
      return btoa(String.fromCharCode(...new Uint8Array(await blob.arrayBuffer())));
    };
    return { '': await make(704, 1060, 0.10, 9), '.face': await make(192, 560, 0.08, 4) };
  }, [shot, back]);
  for (const [part, data] of Object.entries(made)) await writeFile(`${OUT}${name}${part}.webp`, Buffer.from(data, 'base64'));
}
console.log('portraits', OUT, page.problems);
await browser.close();
