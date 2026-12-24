import { cleanName, NAME_MAX } from '../shop/profile';
import { SKILLS } from '../sim/bot';
import { MAPS } from '../sim/maps';
import type { App, Screen } from './app';
import { h, icon, type Icon } from './dom';
import { choices, coins, stepper, stones, topBar } from './parts';
import { garagePage } from './shop';
import { onlinePage } from './lobby';

export const logo = (): HTMLElement => h('p', { class: 'logo' }, h('b', {}, 'QL.2S'), 'Kira 2S Speed');

/** First visit, or a new name. `next` runs with the name saved. */
export function namePage(app: App, next: () => void): Screen {
  const first = app.profile.name === '';
  const input = h('input', {
    id: 'name', name: 'nickname', type: 'text', autocomplete: 'nickname', enterkeyhint: 'go', spellcheck: 'false', maxlength: 48,
    'aria-describedby': 'name-help', value: app.profile.name, placeholder: 'Tên của bạn',
  });
  const help = h('p', { id: 'name-help', class: 'help' }, first ? 'Gõ tên là chơi, khỏi đăng ký. Xe và xu lưu trong trình duyệt này.' : 'Bạn bè sẽ thấy tên này trên biển số.');
  const stand = h('div', { class: 'stand' });
  const submit = (e: SubmitEvent): void => {
    e.preventDefault();
    const name = cleanName(input.value);
    if (!name) {
      help.textContent = input.value.trim() ? `Tên dài quá, tối đa ${NAME_MAX} chữ.` : 'Biển số còn trống. Gõ ít nhất một chữ.';
      help.classList.add('wrong');
      input.setAttribute('aria-invalid', 'true');
      input.focus();
      return;
    }
    app.profile.name = name;
    app.save();
    next();
  };
  return {
    el: h('main', { class: 'page name-page' },
      logo(), stand,
      h('form', { class: 'sheet', onsubmit: submit, novalidate: true },
        h('label', { for: 'name' }, 'Tên trên biển số'),
        h('div', { class: 'plate big' }, h('small', {}, 'KIRA 2S'), input),
        help,
        h('button', { class: 'btn go' }, first ? 'Lên xe' : 'Đổi tên'),
      )),
    stand, focus: input,
    back: first ? undefined : () => app.home(),
  };
}

export function homePage(app: App): Screen {
  const solo = (): void => app.show(mapPage(app));
  const net = (): void => app.show(onlinePage(app));
  const shop = (): void => app.show(garagePage(app));
  const row = (arrow: Icon, title: string, note: string, go: () => void): HTMLButtonElement =>
    h('button', { type: 'button', onclick: go }, icon(arrow), h('span', {}, title, h('small', {}, note)));
  const first = row('up', 'Đua với máy', '5 đường đua, 7 đối thủ', solo);
  const stand = h('div', { class: 'stand' });
  const keys: Record<string, () => void> = { ArrowUp: solo, ArrowRight: net, ArrowLeft: shop, ArrowDown: () => app.settings() };
  return {
    el: h('main', { class: 'page home' },
      h('header', { class: 'top' }, logo(), coins(app)),
      h('nav', { class: 'sign directions', 'aria-label': 'Chọn lối đi' },
        first,
        row('right', 'Đua online', 'Vào phòng hoặc gửi link cho bạn', net),
        row('left', 'Gara', 'Mua xe, sơn, khói, đèn', shop),
        row('down', 'Cài đặt', 'Âm thanh, đồ họa, cách chơi', () => app.settings()),
      ),
      stand,
      h('button', { type: 'button', class: 'plate', title: 'Đổi tên', onclick: () => app.show(namePage(app, () => app.home())) },
        h('small', {}, 'KIRA 2S'), h('span', {}, app.profile.name)),
    ),
    stand, focus: first,
    key(e) {
      const go = keys[e.key];
      if (!go) return;
      e.preventDefault();
      go();
    },
  };
}

/** Remembered while the page is open, so "Đổi đường" comes back to the same settings. */
const last = { map: 0, skill: 1, laps: 0 };

export function mapPage(app: App): Screen {
  let laps = last.laps || MAPS[last.map].laps;
  const lapBox = h('div');
  const drawLaps = (): void => lapBox.replaceChildren(stepper('Số vòng', 'vòng', laps, 1, 5, (n) => (laps = last.laps = n)));
  const note = h('p', { class: 'about', 'aria-live': 'polite' }, MAPS[last.map].note);
  const row = stones(last.map, app.profile.best, (map) => {
    last.map = map;
    laps = MAPS[map].laps;
    last.laps = 0;
    note.textContent = MAPS[map].note;
    drawLaps();
  });
  drawLaps();
  const go = (): void => app.solo(row.map, laps, SKILLS[last.skill].skill);
  const start = h('button', { type: 'button', class: 'btn go', onclick: go }, 'Đua');
  return {
    el: h('main', { class: 'page maps' },
      topBar('Chọn đường đua', () => app.home(), coins(app)),
      row.el,
      h('div', { class: 'sheet options' }, note,
        h('div', {}, h('h2', {}, 'Máy chạy'), choices('Máy chạy', SKILLS.map((s, i) => ({ value: i, label: s.name })), last.skill, (i) => (last.skill = i))),
        h('div', {}, h('h2', {}, 'Quãng đường'), lapBox),
        start,
      )),
    back: () => app.home(), focus: start,
    key(e) {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      row.move(e.key === 'ArrowLeft' ? -1 : 1);
    },
  };
}
