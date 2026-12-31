/*
 * Takes the picture of every street for the map page: node e2e/photos.mjs [map id ...]
 * With PREVIEW=1 the wide ones that chat apps show beside a link instead, and `game`, the one of the whole game.
 * Needs what e2e/lib.mjs needs, without the service. Writes src/art/maps/<id>.webp or public/xem-truoc/<id>.jpg.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { launch, racing, visit } from './lib.mjs';

/** Where the camera stands: share of the lap, metres right of the middle, height, degrees to the left and up, lens. */
const SPOTS = {
  'nguyen-hue': [0.15, 0, 3, 13, 8, 46],
  'dong-khoi': [0.375, 0, 2.6, 0, 8, 46],
  'ben-thanh': [0.19, 0, 2.6, 27, 7, 44],
  'bui-vien': [0.02, 0, 2.2, 0, 6, 50],
  'bach-dang': [0.4, 0, 2.6, 5, 11, 54],
  'ho-guom': [0.042, 0, 2.6, 38, 5, 42],
  'pho-co': [0.1, 0, 2, -6, 10, 56],
  'trang-tien': [0.115, 0, 2.6, 6, 7, 42],
  'thanh-nien': [0.075, 0, 2.6, -27, 6, 42],
  'phan-dinh-phung': [0.05, 0, 2.6, -6, 6, 46],
  ute: [0.32555, 0, 2.6, -49, 7, 40],
  'thu-duc': [0.8009, 0, 2.6, 24, 9, 46],
  'tan-son-nhat': [0.01405, -4, 2.8, 42, 11, 50],
  'thai-van-lung': [0.0418, 0, 2.2, 0, 7, 46],
  'tran-duy-hung': [0.8546, 0, 2.6, 8, 6, 44],
  'ho-tay': [0.2483, 0, 2.6, 50, 5, 44],
  'ha-giang': [0.6614, -7, 3, 36, -5, 58],
  'chua-chan': [0.9692, 3, 2.5, 66, 11, 52],
  uit: [0.0101, 0, 2.6, 4, 7, 54],
  prenn: [0.531, -2, 2.4, 29, 5, 48],
  'lang-dai-hoc': [0.0028, 4, 2.4, -36, 4, 54],
  'ben-thanh-ba-son': [0.8085, 0, 2.6, 0, 11, 52],
};
const preview = !!process.env.PREVIEW;
// In front of the start, looking back at the field.
if (preview) SPOTS.game = [0.0085, 0, 1.7, 178, 5, 42];
const [W, H, scale, type, ending] = preview ? [1200, 630, 1, 'image/jpeg', 'jpg'] : [480, 300, 2, 'image/webp', 'webp'];

const out = new URL(preview ? '../public/xem-truoc/' : '../src/art/maps/', import.meta.url);
mkdirSync(out, { recursive: true });
const browser = await launch();
for (const id of process.argv.length > 2 ? process.argv.slice(2) : Object.keys(SPOTS)) {
  const page = await visit(browser, 'desktop', { name: 'Hào', settings: { quality: 'cao', sound: 0 } });
  await page.setViewportSize({ width: W * scale, height: H * scale });
  await page.evaluate(async (id) => {
    const { MAPS } = await import('/src/sim/maps.ts');
    const members = window.kira.app.party().members.slice(0, id === 'game' ? 8 : 1);
    const entrants = members.map(({ slot, name, look }, i) => ({ slot, name, look, kind: i === 0 ? 'own' : 'bot' }));
    window.kira.race({ map: Math.max(0, MAPS.findIndex((m) => m.id === id)), laps: 1, skill: 0, mode: 'race', entrants });
  }, id);
  await racing(page);
  const url = await page.evaluate(async ([[at, d, h, left, up, lens], W, H, type, field]) => {
    const { game, stage } = window.kira;
    game.frame = () => {}; // time stands still
    const { track: t, street, scene, fleet, tags, lines } = game;
    fleet.group.visible = field;
    tags.mesh.visible = lines.mesh.visible = false;
    for (const o of fleet.picture.scene.children) o.visible = field && o.visible;
    fleet.shadows(stage.renderer, game.car);
    const i = Math.round(at * t.n) % t.n;
    const c = stage.camera;
    c.clearViewOffset();
    c.fov = lens;
    c.position.set(t.x[i] - t.tz[i] * d, t.y[i] + h, t.z[i] + t.tx[i] * d);
    const [yaw, rise] = [Math.atan2(t.tx[i], t.tz[i]) + (left * Math.PI) / 180, (up * Math.PI) / 180];
    c.lookAt(c.position.x + Math.sin(yaw) * Math.cos(rise), c.position.y + Math.sin(rise), c.position.z + Math.cos(yaw) * Math.cos(rise));
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    street.update(3, c.position, 1);
    stage.renderer.render(scene, c);
    // The drawing is only there until the browser has shown it.
    const canvas = new OffscreenCanvas(W, H);
    const pen = canvas.getContext('2d');
    pen.imageSmoothingQuality = 'high';
    pen.drawImage(stage.renderer.domElement, 0, 0, W, H);
    const blob = await canvas.convertToBlob({ type, quality: 0.8 });
    return new Promise((done) => {
      const reader = new FileReader();
      reader.onload = () => done(reader.result);
      reader.readAsDataURL(blob);
    });
  }, [SPOTS[id], W, H, type, id === 'game']);
  const file = Buffer.from(url.split(',')[1], 'base64');
  writeFileSync(new URL(`${id}.${ending}`, out), file);
  console.log(id, `${(file.length / 1024).toFixed(0)} KB`, page.problems.join(' | '));
  await page.context().close();
}
await browser.close();
