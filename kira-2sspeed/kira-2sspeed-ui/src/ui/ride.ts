import { carOf } from '../view/vehicle';
import type { Bill, Order } from '../ride';
import { SHOWN } from '../sim/maps';
import { price, STARS } from '../sim/fares';
import { distance, PLACES, reachable } from '../sim/places';
import { MAPS, trackOf } from '../sim/maps';
import type { App, Screen } from './app';
import { km, wayText } from './board';
import { count, h, icon } from './dom';
import { choices, coins, stones, topBar } from './parts';

/** Remembered while the page is open. */
let map = SHOWN[0];
let wheels: Order['wheels'] = 2;

/** Two sides of the same app. */
export function ridePage(app: App): Screen {
  const back = (): void => app.home();
  const guest = (): void => app.show(bookPage(app));
  const driver = (): void => app.show(workPage(app));
  const stand = h('div', { class: 'stand' });
  const card = (title: string, note: string, arrow: 'left' | 'right', go: () => void): HTMLButtonElement =>
    h('button', { type: 'button', onclick: go }, icon(arrow), h('span', {}, title, h('small', {}, note)));
  const first = card('Khách', 'Đặt xe, đội nón, ngắm phố', 'left', guest);
  return {
    el: h('main', { class: 'page home rides' },
      topBar('Gọi xe', back, coins(app)), stand,
      h('nav', { class: 'sign gantry', 'aria-label': 'Khách hay tài xế' }, first, card('Tài xế', 'Chở khách, giao đồ ăn, lấy xu', 'right', driver))),
    stand, back, focus: first,
  };
}

/** From where to where, and on what. */
export function bookPage(app: App): Screen {
  let from = 0;
  let to = 0;
  const about = h('p', { class: 'about', 'aria-live': 'polite' });
  const cost = h('span');
  const pick = h('select', { id: 'from', onchange: () => {
    from = Number(pick.value);
    drawTo();
  } });
  const drop = h('select', { id: 'to', onchange: () => {
    to = Number(drop.value);
    draw();
  } });
  const option = (place: number): HTMLElement => h('option', { value: place }, PLACES[map][place].name);
  const draw = (): void => {
    const t = trackOf(map);
    const m = distance(t, PLACES[map][from].s, PLACES[map][to].s);
    about.textContent = `Đi ${km(m)}, trả khi tới nơi`;
    cost.textContent = `${count(price(m, wheels))} xu`;
  };
  const drawTo = (): void => {
    const ways = reachable(map, from);
    if (!ways.includes(to)) to = ways[0];
    drop.replaceChildren(...ways.map(option));
    drop.value = String(to);
    draw();
  };
  const drawAll = (): void => {
    const starts = PLACES[map].flatMap((_, i) => (reachable(map, i).length ? [i] : []));
    from = starts[0];
    pick.replaceChildren(...starts.map(option));
    pick.value = String(from);
    drawTo();
    app.ahead(map);
  };
  const row = stones(map, {}, (next) => {
    map = next;
    drawAll();
  }, false);
  drawAll();
  const go = (): void => app.ride(map, { from, to, wheels });
  const start = h('button', { type: 'button', class: 'btn go', onclick: go }, h('span', {}, 'Đặt xe'), cost);
  const back = (): void => app.show(ridePage(app));
  return {
    el: h('main', { class: 'page maps booking' },
      topBar('Đặt xe', back, coins(app)), row.el,
      h('div', { class: 'sheet options' }, about,
        h('div', {}, h('label', { for: 'from' }, 'Điểm đón'), pick),
        h('div', {}, h('label', { for: 'to' }, 'Điểm đến'), drop),
        h('div', {}, h('h2', {}, 'Đi bằng'), choices('Đi bằng', [{ value: 2 as const, label: 'Xe máy' }, { value: 4 as const, label: 'Ô tô' }], wheels, (w) => {
          wheels = w;
          draw();
        })),
        start)),
    back, focus: start, key: (e) => row.key(e, start),
  };
}

/** Where to look for passengers, with the own vehicle. */
export function workPage(app: App): Screen {
  const { name } = carOf(app.profile.look);
  const about = h('p', { class: 'about' });
  const draw = (): void => {
    about.textContent = `Chạy ${name} từ ${MAPS[map].name}. Qua cổng sáng bên trái đường là sang phố khác`;
    app.ahead(map);
  };
  const row = stones(map, {}, (next) => {
    map = next;
    draw();
  }, false);
  draw();
  const start = h('button', { type: 'button', class: 'btn go', onclick: () => app.ride(map) }, 'Bật nhận cuốc');
  const taking = choices('Nhận cuốc', [{ value: false, label: 'Hỏi trước' }, { value: true, label: 'Tự nhận' }], app.profile.settings.take, (all) => {
    app.profile.settings.take = all;
    app.save();
  });
  const jobs = choices('Chạy gì', [{ value: 'all' as const, label: 'Cả hai' }, { value: 'ride' as const, label: 'Chở khách' }, { value: 'meal' as const, label: 'Giao đồ ăn' }], app.profile.settings.jobs, (kind) => {
    app.profile.settings.jobs = kind;
    app.save();
  });
  const back = (): void => app.show(ridePage(app));
  return {
    el: h('main', { class: 'page maps' },
      topBar('Chạy xe', back, coins(app)), row.el,
      h('div', { class: 'sheet options' }, about, h('div', {}, h('h2', {}, 'Chạy gì'), jobs), h('div', {}, h('h2', {}, 'Nhận cuốc'), taking), start)),
    back, focus: start, key: (e) => row.key(e, start),
  };
}

/** Got off: pay, and say how it was. `paid`: what was in the purse for it. */
export function paidPage(app: App, on: number, bill: Bill, paid: number, rate: (stars: number) => void, again: () => void): Screen {
  let given = 0;
  let told = false;
  /** Once, and not before the fingers are done with it. */
  const tell = (): void => {
    clearTimeout(timer);
    if (given && !told) rate(given);
    told ||= given > 0;
  };
  let timer = 0;
  const words = ['', 'Chuyến này hơi mệt', 'Cần chạy êm hơn', 'Tạm được', 'Đi ổn, cảm ơn', 'Năm sao, quá đã'];
  const said = h('p', { class: 'help', role: 'status' }, 'Chấm sao cho tài xế nhé');
  const buttons = Array.from({ length: STARS }, (_, i) =>
    h('button', {
      type: 'button', 'aria-label': `${i + 1} sao`, onclick: () => {
        given = i + 1;
        clearTimeout(timer);
        timer = window.setTimeout(tell, 1500);
        buttons.forEach((b, k) => b.classList.toggle('on', k <= i));
        said.textContent = words[i + 1];
      },
    }, icon('star')));
  const then = (go: () => void) => (): void => {
    tell();
    go();
  };
  const more = h('button', { type: 'button', class: 'btn go', onclick: then(again) }, 'Đi chuyến nữa');
  const { fare, driver } = bill;
  return {
    el: h('main', { class: 'page result' },
      h('section', { class: 'sign board' }, h('h1', {}, 'Tới nơi rồi'), h('p', {}, MAPS[on].name), wayText(on, bill.from, bill.to),
        h('p', {}, `${km(bill.metres)} trên ${carOf(driver.look).name}`)),
      h('div', { class: 'sheet pay' },
        h('p', { class: 'coins' }, h('b', {}, `−${count(paid)}`), ' xu'),
        paid < fare ? h('p', { class: 'help' }, `Ví không đủ ${count(fare)} xu nên app bao phần còn lại`) : null,
        h('p', { class: 'help' }, `Trong ví còn ${count(app.profile.coins)} xu`),
        h('p', { class: 'rated' }, `${driver.name} chở bạn`),
        h('div', { class: 'give', role: 'group', 'aria-label': 'Chấm sao' }, buttons), said,
        h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn', onclick: then(() => app.home()) }, 'Trang chính'), more))),
    focus: more, back: then(() => app.home()),
  };
}
