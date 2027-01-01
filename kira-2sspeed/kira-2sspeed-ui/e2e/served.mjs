/*
 * What people get: the build, with the headers of nginx.conf, which the dev server does not send. Needs `npm run build`, neither the
 * dev server nor the service. Walks and races in high detail, because low detail loads fewer files.
 */
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { check, launch, visit } from './lib.mjs';

const root = process.env.DIST ?? new URL('../dist', import.meta.url).pathname;
const conf = readFileSync(process.env.NGINX ?? new URL('../nginx.conf', import.meta.url).pathname, 'utf8');
const headers = Object.fromEntries([...conf.matchAll(/add_header (\S+) (?:"([^"]*)"|(\S+)) always;/g)].map(([, name, quoted, bare]) => [name, quoted ?? bare]));
const TYPES = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const server = createServer((ask, answer) => {
  const file = normalize(join(root, decodeURIComponent(ask.url.split('?')[0]).replace(/\/$/, '/index.html')));
  const found = file.startsWith(root) && existsSync(file) && statSync(file).isFile();
  const set = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k, v.replaceAll('$host', ask.headers.host)]));
  answer.writeHead(found ? 200 : 404, { ...set, 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' });
  if (found) createReadStream(file).pipe(answer);
  else answer.end();
}).listen(0);
await new Promise((done) => server.once('listening', done));
const url = `http://localhost:${server.address().port}/`;

const browser = await launch();
async function go(name, open, there) {
  const page = await visit(browser, 'desktop', { name: 'Hào', races: 5, settings: { quality: 'cao', sound: 0 } }, url, null, () => document.querySelector('.gantry'));
  await open(page);
  const came = await page.locator(there).waitFor({ timeout: 60_000 }).then(() => true, () => false);
  check(came, `${name}: gets there`);
  // The service is not here, and nobody misses it.
  if (name === 'walk') check(await page.evaluate(() => document.featurePolicy.allowsFeature('microphone')), 'friends may talk');
  const wrong = page.problems.filter((p) => !/status of 404/.test(p));
  check(wrong.length === 0, `${name}: no errors ${wrong.join(' | ').slice(0, 400)}`);
  await page.context().close();
}
await go('walk', async (page) => {
  await page.locator('.gantry button', { hasText: 'Nhập vai' }).click();
  await page.locator('button', { hasText: 'Chọn phố' }).click();
  await page.locator('.options .btn.go').click();
}, '.hud.walking');
await go('race', (page) => page.locator('button', { hasText: 'Đua ngay' }).click(), '.hud:not(.walking)');
await browser.close();
server.close();
