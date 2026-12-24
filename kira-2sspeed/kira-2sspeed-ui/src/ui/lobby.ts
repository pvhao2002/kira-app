import type { RoomView, SeatView, Status } from '../net/online';
import { CARS } from '../shop/catalog';
import { MAPS } from '../sim/maps';
import type { App, Screen } from './app';
import { h, icon } from './dom';
import { coins, stepper, stones, topBar } from './parts';

const SEATS = 8;
/** Room codes as the service makes them: no letters or digits that look alike. */
const CODE = /^[A-Z0-9]{4,8}$/;

export const roomLink = (code: string): string => `${location.origin}${location.pathname}#/phong/${code}`;

/** The code in a link or typed by hand, or null. */
export function codeFrom(text: string): string | null {
  const code = (/#\/phong\/([^/?#\s]+)/.exec(text)?.[1] ?? text).trim().toUpperCase();
  return CODE.test(code) ? code : null;
}

const STATUS: Record<Status, string> = {
  connecting: 'Đang nối máy chủ…',
  retrying: 'Mất kết nối, đang nối lại…',
  open: 'Đã nối máy chủ',
  closed: 'Không nối được máy chủ. Đua với máy thì vẫn chơi được.',
};

export function onlinePage(app: App, notice = ''): Screen {
  const { online } = app;
  const line = h('p', { class: 'help', role: 'status' }, notice);
  const retry = h('button', { type: 'button', class: 'btn', hidden: true, onclick: () => app.dial() }, 'Nối lại');
  const code = h('input', {
    id: 'code', type: 'text', maxlength: 80, autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', enterkeyhint: 'go', placeholder: 'Mã phòng',
  });
  const join = (e: SubmitEvent): void => {
    e.preventDefault();
    const room = codeFrom(code.value);
    if (!room) {
      line.textContent = 'Dán link hoặc gõ mã phòng bạn gửi, ví dụ K7QX.';
      code.focus();
      return;
    }
    app.dial();
    online.join(room);
  };
  const quick = h('button', { type: 'button', onclick: () => { app.dial(); online.quick(); } },
    icon('up'), h('span', {}, 'Chơi nhanh', h('small', {}, 'Vào phòng đang chờ người')));
  const stand = h('div', { class: 'stand' });
  const off = [
    online.on('status', (s) => {
      line.textContent = STATUS[s];
      retry.hidden = s !== 'closed';
    }),
    online.on('err', ({ code: why }) => {
      line.textContent = REASONS[why] ?? 'Máy chủ từ chối yêu cầu này. Thử lại xem.';
    }),
  ];
  app.dial();
  if (notice) line.textContent = notice;
  return {
    el: h('main', { class: 'page home online' },
      topBar('Đua online', () => app.home(), coins(app)),
      h('nav', { class: 'sign directions', 'aria-label': 'Vào phòng' },
        quick,
        h('button', { type: 'button', onclick: () => { app.dial(); online.create(0, MAPS[0].laps); } },
          icon('right'), h('span', {}, 'Tạo phòng riêng', h('small', {}, 'Gửi link cho bạn vào, tối đa 8 người'))),
        h('form', { class: 'join', onsubmit: join, novalidate: true },
          h('label', { for: 'code' }, 'Có mã rồi'), h('div', { class: 'plate' }, code), h('button', { class: 'btn go' }, 'Vào phòng')),
      ),
      stand, h('div', { class: 'sheet line' }, line, retry)),
    stand, focus: quick, back: () => app.home(),
    leave: () => off.forEach((fn) => fn()),
  };
}

/** Error codes of the service, and why a seat was lost. */
export const REASONS: Record<string, string> = {
  'not-found': 'Không có phòng nào mang mã này. Có khi cả nhóm đã rời đi.',
  full: 'Phòng đủ 8 người rồi.',
  gone: 'Phòng này không còn nữa.',
  idle: 'Chờ lâu quá nên bạn đã được đưa ra khỏi phòng.',
  replaced: 'Bạn đã vào phòng này ở một tab khác.',
  alone: 'Cần ít nhất 2 người mới bắt đầu được.',
  crowded: 'Máy chủ đang kín phòng. Chờ một lát rồi thử lại.',
  name: 'Máy chủ không nhận tên này. Đổi tên khác nhé.',
};

export function roomPage(app: App): Screen {
  const { online } = app;
  const { room: code, slot } = app.seat!;
  let room: RoomView | null = null;
  let shown = -1;
  let shownLaps = -1;
  let shownHost: boolean | null = null;

  const seats = h('ul', { class: 'seats' });
  const course = h('div', { class: 'course' });
  const line = h('p', { class: 'help', role: 'status' });
  const ready = h('button', { type: 'button', class: 'btn go', onclick: () => toggle() }, 'Sẵn sàng');
  const start = h('button', { type: 'button', class: 'btn', hidden: true, onclick: () => online.start() }, 'Đua luôn');

  const share = async (): Promise<void> => {
    const url = roomLink(code);
    // Phones have a proper share sheet; elsewhere the clipboard is quicker.
    if (matchMedia('(pointer: coarse)').matches && navigator.share) {
      await navigator.share({ title: 'Kira 2S Speed', text: `Vào phòng ${code} đua với tôi`, url }).catch(() => {});
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      app.toast('Đã chép link phòng');
    } catch {
      app.toast(url);
    }
  };

  const mine = (): SeatView | undefined => room?.seats.find((s) => s.slot === slot);
  const toggle = (): void => {
    if (room?.phase === 'LOBBY') online.ready(!mine()?.ready);
  };

  const seat = (s: SeatView | undefined): HTMLElement => {
    if (!s) return h('li', { class: 'free' }, 'Trống');
    const state = s.away ? 'Mất mạng' : s.racing ? 'Đang đua' : s.ready ? 'Sẵn sàng' : 'Chưa sẵn sàng';
    return h('li', { class: `plate${s.slot === slot ? ' own' : ''}${s.ready ? ' ready' : ''}${s.away ? ' away' : ''}` },
      h('small', {}, s.slot === room?.host ? 'Chủ phòng' : (CARS[s.look[0]] ?? CARS[0]).name),
      h('span', {}, s.name),
      h('i', { class: 'lamp', role: 'img', 'aria-label': state, title: state }));
  };

  const drawCourse = (r: RoomView, host: boolean): void => {
    if (r.map === shown && r.laps === shownLaps && host === shownHost) return;
    const rebuild = host !== shownHost || shown < 0;
    if (rebuild) {
      const row = stones(r.map, {}, host ? (map) => online.choose(map, MAPS[map].laps) : null);
      const laps = h('div', { class: 'laps' });
      course.replaceChildren(row.el, laps);
      pick = row.select;
    } else if (r.map !== shown) {
      pick(r.map);
    }
    course.querySelector('.laps')!.replaceChildren(host
      ? stepper('Số vòng', 'vòng', r.laps, 1, 5, (n) => online.choose(r.map, n))
      : h('p', { class: 'about' }, `${MAPS[r.map].name}, ${r.laps} vòng. Chủ phòng chọn đường.`));
    [shown, shownLaps, shownHost] = [r.map, r.laps, host];
  };
  let pick: (map: number) => void = () => {};

  const draw = (r: RoomView): void => {
    room = r;
    const host = r.host === slot;
    const here = r.seats.filter((s) => !s.away).length;
    seats.replaceChildren(...Array.from({ length: SEATS }, (_, i) => seat(r.seats.find((s) => s.slot === i))));
    drawCourse(r, host);
    const lobby = r.phase === 'LOBBY';
    ready.disabled = !lobby;
    ready.replaceChildren(mine()?.ready ? 'Bỏ sẵn sàng' : 'Sẵn sàng', h('kbd', {}, 'F5'));
    ready.classList.toggle('go', !mine()?.ready);
    start.hidden = !host || !lobby || here < 2;
    line.textContent = !lobby
      ? 'Phòng đang đua. Bạn sẽ vào trận sau.'
      : here < 2
        ? 'Gửi link cho bạn bè. Từ 2 người là đua được.'
        : mine()?.ready
          ? 'Đủ người sẵn sàng là xuất phát.'
          : 'Mọi người cùng sẵn sàng là xuất phát.';
  };

  const off = [
    online.on('room', draw),
    online.on('err', ({ code: why }) => app.toast(REASONS[why] ?? 'Máy chủ từ chối yêu cầu này.')),
    online.on('status', (s) => {
      if (s === 'retrying') line.textContent = STATUS.retrying;
      else if (s === 'open' && room) draw(room);
    }),
  ];
  if (app.room) draw(app.room);
  return {
    el: h('main', { class: 'page room' },
      topBar('Phòng', () => app.leaveRoom(),
        h('p', { class: 'plate code' }, code),
        h('button', { type: 'button', class: 'btn', onclick: () => void share() }, 'Gửi link')),
      seats, course,
      h('div', { class: 'sheet line' }, line, h('div', { class: 'row' }, start, ready))),
    mode: 'room', focus: ready, back: () => app.leaveRoom(), ready: toggle,
    leave: () => off.forEach((fn) => fn()),
  };
}
