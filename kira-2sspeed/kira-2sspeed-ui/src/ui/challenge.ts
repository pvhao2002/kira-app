import type { Run } from '../net/api';
import { CARS } from '../shop/catalog';
import { courseText, MAPS } from '../sim/maps';
import type { Screen } from './app';
import { h, raceTime } from './dom';
import { photo, topBar } from './parts';
import { openSign } from './settings';

/** A real path, unlike the link of a room: chat apps ask the service for a preview of it. */
export const runLink = (id: string): string => `${location.origin}/thach-dau/${id}`;

/** 1234 → 1,234 giây */
export const seconds = (ms: number): string => `${(ms / 1000).toFixed(3).replace('.', ',')} giây`;

/** What came of a race against somebody's run. */
export function verdict(own: number | null, rival: { name: string; ms: number }): string {
  if (own === null) return `Chưa về đích, ${rival.name} giữ kèo`;
  if (own === rival.ms) return `Hòa với ${rival.name}, từng phần nghìn giây`;
  return own < rival.ms ? `Nhanh hơn ${rival.name} ${seconds(rival.ms - own)}` : `Chậm hơn ${rival.name} ${seconds(own - rival.ms)}`;
}

/** While the run of a link is on its way. */
export const waitPage = (text: string): Screen => ({
  el: h('main', { class: 'page loading' }, h('div', { class: 'sign', role: 'status' }, h('p', {}, text))),
});

/** Somebody has sent their time: take it on, or not. */
export function challengePage(run: Run, accept: () => void, back: () => void): Screen {
  const def = MAPS[run.map];
  const go = h('button', { type: 'button', class: 'btn go', onclick: accept }, 'Nhận lời', h('kbd', {}, 'F5'));
  return {
    el: h('main', { class: 'page duel' },
      topBar('Thách đấu', back, h('span')),
      h('section', { class: 'sign card' },
        h('div', { class: 'view' }, photo(run.map)),
        h('div', { class: 'words' },
          h('h2', {}, h('b', {}, run.name), ' thách bạn'),
          h('p', {}, `${def.name}, ${courseText(def, run.laps)}`),
          h('p', { class: 'mark' }, raceTime(run.ms)),
          h('p', { class: 'help' }, `Lái ${CARS[run.look[0]]?.name ?? CARS[0].name}. Bạn chọn xe nào cũng được, xe của ${run.name} hiện mờ mờ trên đường để bạn đuổi.`))),
      go),
    mode: 'room', back, focus: go, ready: accept, street: run.map,
  };
}

/** Hands out the link of a run. `make` stores it and tells its address. */
export function openSend(make: () => Promise<string>, share: (url: string) => Promise<void>): void {
  const text = h('p', { role: 'status' }, 'Đang gửi lượt chạy lên máy chủ…');
  const field = h('input', { type: 'text', readonly: true, hidden: true, 'aria-label': 'Link thách đấu', onfocus: (e: FocusEvent) => (e.target as HTMLInputElement).select() });
  const send = h('button', { type: 'button', class: 'btn go', disabled: true }, 'Gửi link');
  const ask = (): void => {
    send.disabled = true;
    make().then((url) => {
      text.textContent = 'Ai mở link này sẽ đua với đúng lượt chạy vừa rồi của bạn, lúc nào cũng được.';
      field.value = url;
      field.hidden = send.disabled = false;
      send.textContent = 'Gửi link';
      send.onclick = () => void share(url);
      send.focus();
    }, () => {
      text.textContent = 'Chưa gửi được lên máy chủ. Kiểm tra mạng rồi thử lại.';
      send.textContent = 'Thử lại';
      send.disabled = false;
      send.onclick = ask;
    });
  };
  openSign('Thách bạn bè', (close) => [
    text, field,
    h('p', { class: 'help' }, 'Link còn dùng được 30 ngày kể từ lần mở cuối.'),
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn', onclick: close }, 'Đóng'), send),
  ]);
  ask();
}
