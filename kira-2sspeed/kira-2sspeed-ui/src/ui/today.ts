import { ALL_COINS, bonusOf, calendar, dateOf, dayOf, doneOn, streakOn, streetOf, TASK_COINS, tasksOf } from '../shop/daily';
import { courseText, MAPS } from '../sim/maps';
import type { App, Screen } from './app';
import { count, h, icon, raceTime } from './dom';
import { driverPage } from './drivers';
import { coins, photo, topBar } from './parts';
import { topPage } from './top';

const WEEK = 7;

/** The street, the tasks and the streak of the day. */
export function todayPage(app: App): Screen {
  const { daily } = app.profile;
  const day = dayOf(Date.now());
  const map = streetOf(day);
  const def = MAPS[map];
  const done = doneOn(daily, day);
  const streak = streakOn(daily, day);
  const paid = daily.last === day;
  const go = (): void => app.show(driverPage(app, () => app.today(), () => app.show(todayPage(app)), 'Vào đua'));
  const start = h('button', { type: 'button', class: 'btn go', onclick: go }, 'Đua đường này', h('kbd', {}, 'F5'));
  return {
    el: h('main', { class: 'page today' },
      topBar('Hôm nay', () => app.home(), coins(app)),
      h('section', { class: 'sign street' },
        h('div', { class: 'view' }, photo(map)),
        h('div', { class: 'words' },
          h('h2', {}, def.name),
          h('p', {}, `Đường của ngày, ${courseText(def, def.laps)}. Xu thưởng nhân đôi.`)),
        h('div', { class: 'row' },
          h('button', { type: 'button', class: 'btn', onclick: () => app.show(calendarPage(app)) }, 'Lịch'),
          h('button', { type: 'button', class: 'btn', onclick: () => app.show(topPage(app, map, () => app.show(todayPage(app)))) }, 'Bảng tuần'), start)),
      h('section', { class: 'sheet tasks' },
        h('h2', {}, 'Nhiệm vụ'),
        h('ul', {}, tasksOf(day).map((task, i) => {
          const full = done[i] >= task.goal;
          return h('li', { class: full ? 'full' : undefined },
            h('span', { class: 'what' }, task.text),
            h('span', { class: 'pays' }, full ? [icon('check'), ' Xong'] : `+${TASK_COINS} xu`),
            h('progress', { max: task.goal, value: done[i], 'aria-label': `${Math.floor(done[i])} trên ${task.goal}` }),
            h('small', {}, `${Math.floor(done[i])}/${task.goal}`));
        })),
        h('p', { class: 'help' }, `Xong cả ba thưởng thêm ${ALL_COINS} xu. Nửa đêm có nhiệm vụ mới.`),
        h('h2', {}, streak ? `Chuỗi ${count(streak)} ngày` : 'Chuỗi ngày'),
        h('ol', { class: 'streak', 'aria-hidden': 'true' }, Array.from({ length: WEEK }, (_, i) => h('li', { class: i < streak ? 'on' : undefined }, `+${bonusOf(i + 1)}`))),
        h('p', { class: 'help' }, paid ? 'Hôm nay tính rồi. Mai quay lại để nối chuỗi.' : 'Mỗi ngày xong ít nhất một nhiệm vụ là nối thêm chuỗi, thưởng cao dần tới ngày thứ bảy.'))),
    mode: 'room', back: () => app.home(), focus: start, ready: go, street: map,
  };
}

/** The streets of the last two weeks. Whoever has missed one can still drive it. */
export function calendarPage(app: App): Screen {
  const today = dayOf(Date.now());
  const back = (): void => app.show(todayPage(app));
  const { days } = app.profile;
  const all = calendar(today);
  const buttons = all.map((day) => {
    const map = streetOf(day);
    const go = (): void => app.show(driverPage(app, () => app.today(day), () => app.show(calendarPage(app)), 'Vào đua'));
    return h('button', { type: 'button', class: day === today ? 'day now' : 'day', onclick: go },
      h('span', { class: 'photo' }, photo(map)),
      h('b', {}, day === today ? 'Hôm nay' : dateOf(day)),
      h('span', {}, MAPS[map].name),
      h('small', {}, days[day] ? [icon('check'), ` ${raceTime(days[day])}`] : 'Chưa chạy'));
  });
  return {
    el: h('main', { class: 'page calendar' },
      topBar('Lịch đường của ngày', back, h('p', { class: 'coins' }, h('b', {}, `${all.filter((day) => days[day]).length}/${all.length}`), ' ngày')),
      h('div', { class: 'days' }, buttons)),
    mode: 'room', back, focus: buttons.at(-1),
  };
}
