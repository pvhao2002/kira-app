import { dayOf, doneOn, tasksOf } from '../shop/daily';
import { cleanName, NAME_MAX, type Rivals } from '../shop/profile';
import { KINDS, type Look } from '../shop/catalog';
import { DRIVERS } from '../shop/drivers';
import { starsIn } from '../shop/stars';
import { SKILLS } from '../sim/bot';
import { ALL_STARS } from '../sim/trials';
import { RANDOM } from '../party';
import { MAPS } from '../sim/maps';
import { ALL_MEDALS, medalsIn } from '../sim/medals';
import type { App, Screen } from './app';
import { h, icon, type Icon } from './dom';
import { driverPage, preload } from './drivers';
import { choices, coins, iphoneHint, lengthOf, nextGoal, stepper, stones, topBar, turn } from './parts';
import { ridePage } from './ride';
import { counts, modeOf } from '../sim/modes';
import { cupOf, openRules, pours, rulesText } from './rules';
import { garagePage } from './shop';
import { todayPage } from './today';
import { trialsPage } from './trials';
import { walkPage } from './walk';
import { recordPage } from './record';
import { topPage } from './top';

/** Place of the driver in a look. */
const WHO = KINDS.indexOf('who');

const logo = (): HTMLElement => h('p', { class: 'logo' }, h('b', {}, 'QL.2S'), 'Kira 2S Speed');

/** First visit, or a new name. `next` runs with the name saved. */
export function namePage(app: App, next: () => void): Screen {
  const first = app.profile.name === '';
  const input = h('input', {
    id: 'name', name: 'nickname', type: 'text', autocomplete: 'nickname', enterkeyhint: 'go', spellcheck: 'false', maxlength: 48,
    'aria-describedby': 'name-help', value: app.profile.name, placeholder: 'Tên của bạn',
  });
  const help = h('p', { id: 'name-help', class: 'help' }, first ? 'Gõ tên là chơi, khỏi đăng ký. Tên hiện trên biển số và trên bảng tuần, ai cũng thấy. Xe và xu lưu trong trình duyệt này.' : 'Tên này hiện trên biển số, trong lời thách đấu và trên bảng tuần.');
  const stand = h('div', { class: 'stand' });
  const look = [...app.profile.look] as Look;
  const who = h('output', { 'aria-live': 'polite' });
  const show = (): void => {
    const { name, role } = DRIVERS[look[WHO]] ?? DRIVERS[0];
    who.replaceChildren(h('b', {}, name), h('small', {}, role));
    app.garage.model({ name: app.profile.name, look, act: 'cool' }, 'clothes');
  };
  const move = (by: number): void => {
    look[WHO] = (look[WHO] + by + DRIVERS.length) % DRIVERS.length;
    show();
  };
  show();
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
    app.profile.look = look;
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
        h('div', { class: 'who', role: 'group', 'aria-label': 'Tay đua' }, turn('Người trước', -1, move), who, turn('Người kế', 1, move)),
        h('button', { class: 'btn go' }, first ? 'Lên xe' : 'Đổi tên'),
        first ? iphoneHint() : null,
      )),
    stand, focus: input, upright: true,
    back: first ? undefined : () => app.home(),
    leave: () => {
      app.garage.gather(null);
      app.garage.show(app.profile);
    },
  };
}

/** Straight into a race, or one of five ways on: what today has to offer, a race with others, a walk, a ride, the shop. */
export function homePage(app: App): Screen {
  const race = (): void => app.show(driverPage(app, () => app.meet(), () => app.home()));
  const shop = (): void => app.show(garagePage(app));
  const rides = (): void => app.show(ridePage(app));
  const walk = (): void => app.show(walkPage(app));
  const lane = (arrow: Icon, title: string, note: string, go: () => void): HTMLButtonElement =>
    h('button', { type: 'button', onclick: go }, icon(arrow), h('span', {}, title, h('small', {}, note)));
  const day = dayOf(Date.now());
  const today = (): void => app.show(todayPage(app));
  const now = h('button', { type: 'button', class: 'btn go', onclick: () => app.quick() }, icon('chevron'), 'Đua ngay');
  const stand = h('div', { class: 'stand' });
  const won = medalsIn(app.profile.best);
  preload();
  return {
    el: h('main', { class: 'page home' },
      h('header', { class: 'top' }, logo(), coins(app),
        h('button', { type: 'button', class: 'btn gear', 'aria-label': 'Hồ sơ', title: 'Hồ sơ', onclick: () => app.show(recordPage(app)) }, icon('cup')),
        h('button', { type: 'button', class: 'btn gear', 'aria-label': 'Cài đặt', title: 'Cài đặt', onclick: () => app.settings() }, icon('gear'))),
      stand,
      h('div', { class: 'starts' },
        h('button', { type: 'button', class: 'plate', title: 'Đổi tên, đổi tay đua', onclick: () => app.show(namePage(app, () => app.home())) },
          h('small', {}, 'KIRA 2S'), h('span', {}, app.profile.name)),
        now),
      h('nav', { class: 'sign gantry', 'aria-label': 'Chọn lối đi' },
        lane('left', 'Hôm nay', `${doneOn(app.profile.daily, day).filter((n, i) => n >= tasksOf(day)[i].goal).length}/3 nhiệm vụ`, today), lane('up', 'Đua', won ? `${won}/${ALL_MEDALS} huy chương` : 'Với bạn hoặc với máy', race),
        lane('star', 'Thử thách', `${starsIn(app.profile)}/${ALL_STARS} sao`, () => app.show(trialsPage(app))),
        lane('walk', 'Nhập vai', 'Đi bộ dạo phố', walk),
        lane('down', 'Gọi xe', 'Làm khách hoặc tài xế', rides), lane('right', 'Shopping', 'Xe, sơn, áo mũ, đèn', shop)),
    ),
    stand, focus: now,
  };
}

/** The host picks a street, or leaves it to chance, and starts. */
export function mapPage(app: App): Screen {
  const { online } = app;
  const { alone } = app.party();
  let { map, laps, mode, rain, cup } = app.party();
  const about = h('p', { class: 'about', 'aria-live': 'polite' });
  const lapBox = h('div');
  const start = h('button', { type: 'button', class: 'btn go', onclick: () => go() }, 'Bắt đầu', h('kbd', {}, 'F5'));
  const go = (): void => {
    if (!start.disabled) app.start();
  };
  const draw = (): void => {
    const { settled, waiting } = app.party();
    // Medals are for the usual distance.
    const goal = counts(mode) && !rain && map !== RANDOM && laps === MAPS[map].laps ? ` ${nextGoal(MAPS[map].id, app.profile.best[MAPS[map].id])}.` : '';
    about.textContent = settled ? (map === RANDOM ? 'Lên xe mới biết chạy phố nào' : `${MAPS[map].note}.${goal}`) : `Đợi ${waiting.map((m) => m.name).join(', ')} sẵn sàng`;
  };
  const drawLaps = (): void => lapBox.replaceChildren(map !== RANDOM && MAPS[map].open
    ? h('p', { class: 'course' }, `Một chặng, ${lengthOf(map)}`)
    : stepper('Số vòng', 'vòng', laps, 1, 5, (n) => {
      app.choose(map, (laps = n));
      draw();
    }));
  const row = stones(map, app.profile.best, (next) => {
    map = next;
    laps = map === RANDOM ? 2 : MAPS[map].laps;
    app.choose(map, laps);
    drawLaps();
    draw();
  });
  const back = (): void => app.meet();
  const off = online.on('room', () => {
    // Somebody took over, or the friends have started without this page.
    const now = app.party();
    if (!now.host) return back();
    // A friend has come in, or the last one has left: other things can be chosen.
    if (now.alone !== alone) return app.show(mapPage(app));
    ({ mode, rain, cup } = now);
    drawRules();
  });
  drawLaps();
  const week = h('button', { type: 'button', class: 'btn', onclick: () => app.show(topPage(app, map === RANDOM ? undefined : map, () => app.show(mapPage(app)))) }, 'Bảng tuần');
  const rules = h('button', { type: 'button', class: 'btn', onclick: () => openRules({ mode, rain, cup }, (next) => {
    ({ mode, rain, cup } = next);
    app.rules(next);
    drawRules();
  }, !alone) });
  const drawRules = (): void => {
    draw();
    if (skills) skills.hidden = !modeOf(mode).rivals;
    way.hidden = mode === 'stroll';
    rules.setAttribute('aria-label', `Kiểu chơi: ${rulesText({ mode, rain, cup })}`);
    rules.replaceChildren(modeOf(mode).name, ...(pours(mode, rain) ? [icon('rain')] : []), ...(cupOf({ mode, rain, cup }) > 1 ? [icon('cup'), String(cup)] : []), icon('gear'));
  };
  const skills = alone ? h('div', {}, h('h2', {}, 'Máy chạy'), choices<Rivals>('Máy chạy', [{ value: 'suc', label: 'Vừa sức' }, ...SKILLS.map(({ id, name }) => ({ value: id, label: name }))], app.profile.settings.rivals, (id) => {
    app.profile.settings.rivals = id;
    app.save();
  })) : null;
  const way = h('div', {}, h('h2', {}, 'Quãng đường'), lapBox);
  drawRules();
  return {
    el: h('main', { class: 'page maps' },
      topBar('Chọn map', back, alone ? [rules, week] : rules, coins(app)),
      row.el,
      h('div', { class: 'sheet options' }, about,
        skills, way,
        start,
      )),
    mode: 'room', back, focus: start, ready: go, leave: off, key: (e) => row.key(e, start),
  };
}
