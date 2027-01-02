import type { Status } from '../net/online';
import { RANDOM, type Member, type PartyView } from '../party';
import { EMOTE_MS } from '../emotes';
import { KINDS } from '../shop/catalog';
import { TEAMS } from '../sim/teams';
import { courseText, MAPS } from '../sim/maps';
import type { Act } from '../art/motion';
import type { App, Screen } from './app';
import { h, icon } from './dom';
import { driverPage, face } from './drivers';
import { emoteBubble, emoteButton } from './emotes';
import { mapPage } from './menu';
import { coins, topBar } from './parts';
import { cupOf, rulesText } from './rules';
import { openSign } from './settings';

/** Room codes as the service makes them: no letters or digits that look alike. */
const CODE = /^[A-Z0-9]{4,8}$/;
/** Seconds after which a host need not wait any longer for someone who does not get ready. */
const PATIENCE_MS = 20_000;
/** How long somebody cheers after getting ready. */
const CHEER_MS = 2400;

export const roomLink = (code: string): string => `${location.origin}${location.pathname}#/phong/${code}`;

/** The code in a link or typed by hand, or null. */
export function codeFrom(text: string): string | null {
  const code = (/#\/phong\/([^/?#\s]+)/.exec(text)?.[1] ?? text).trim().toUpperCase();
  return CODE.test(code) ? code : null;
}

/** Error codes of the service, and why a seat was lost. */
export const REASONS: Record<string, string> = {
  'not-found': 'Không có phòng nào mang mã này. Có khi cả nhóm đã rời đi.',
  full: 'Phòng đủ 8 người rồi.',
  gone: 'Phòng này không còn nữa.',
  idle: 'Chờ lâu quá nên bạn đã được đưa ra khỏi phòng.',
  replaced: 'Bạn đã vào phòng này ở một tab khác.',
  alone: 'Bạn bè vừa rời phòng hết rồi.',
  crowded: 'Máy chủ đang kín phòng. Chờ một lát rồi thử lại.',
  name: 'Máy chủ không nhận tên này. Đổi tên khác nhé.',
};

const LINE: Partial<Record<Status, string>> = {
  connecting: 'Đang nối máy chủ…',
  retrying: 'Mất kết nối, đang nối lại…',
};

const list = (members: Member[]): string => {
  const names = members.map((m) => m.name);
  return names.length > 3 ? `${names.slice(0, 2).join(', ')} và ${names.length - 2} người nữa` : names.join(', ').replace(/, ([^,]*)$/, ' và $1');
};

/** What the race will be on, in words. */
const course = (v: PartyView): string => (v.map === RANDOM ? `Đường ngẫu nhiên, ${v.laps} vòng` : `${MAPS[v.map].name}, ${courseText(MAPS[v.map], v.laps)}`)
  + (v.mode === 'race' && !v.rain && cupOf(v) === 1 ? '' : `. ${rulesText(v)}`);

/** The race of a cup that comes next, 0 before the first one. */
const nextLeg = (v: PartyView): number => (cupOf(v) > 1 && v.leg > 0 ? v.leg + 1 : 0);

/** Everybody stands in the workshop with their name above their head, until all are ready. */
export function roomPage(app: App, notice = ''): Screen {
  const { online, garage } = app;
  const stand = h('div', { class: 'stand' });
  const tags = Array.from({ length: 8 }, () => {
    const name = document.createTextNode('');
    const role = h('small');
    const said = h('div');
    const mic = icon('mic');
    return { el: h('li', { class: 'tag', hidden: true }, h('i', { class: 'lamp' }), h('span', {}, name), mic, role, said), name, role, said };
  });
  const line = h('p', { class: 'help', role: 'status' });
  const code = h('p', { class: 'plate code', hidden: true });
  const label = document.createTextNode('');
  const main = h('button', { type: 'button', class: 'btn go', onclick: () => next() }, label, h('kbd', {}, 'F5'));
  /** When each seat got ready, for the cheer. */
  const since = new Map<number, number>();
  const opened = performance.now();
  let line_: Status | null = null;
  let view = app.party();
  let said = notice;

  const next = (): void => {
    if (view.busy) return;
    if (!view.host) online.ready(!view.members[0].ready);
    else if (!main.disabled) nextLeg(view) ? app.start() : app.show(mapPage(app));
  };

  const act = (m: Member, now: number): Act => {
    if (!m.ready) {
      since.delete(m.slot);
      return 'idle';
    }
    if (!since.has(m.slot)) since.set(m.slot, m.host ? -Infinity : now);
    return now - since.get(m.slot)! < CHEER_MS ? 'ready' : 'cool';
  };

  const draw = (): void => {
    const now = performance.now();
    const speaking = app.speaking();
    view = app.party();
    const { members, host, waiting, settled, busy, alone } = view;
    garage.gather(members.map((m) => ({ name: m.name, look: m.look, act: act(m, now) })));
    tags.forEach(({ el, name, role }, i) => {
      const m = members[i];
      el.hidden = !m;
      if (!m) return;
      if (name.data !== m.name) name.data = m.name;
      const what = m.away ? 'Mất mạng' : view.teams ? `Đội ${TEAMS[m.team].name}` : nextLeg(view) ? `${m.points} điểm` : m.host ? 'Chủ phòng' : '';
      if (role.textContent !== what) role.textContent = what;
      el.className = `tag${m.kind === 'own' ? ' own' : ''}${m.ready ? ' ready' : ''}${m.away ? ' away' : ''}${m.voice ? ' voice' : ''}${speaking.includes(m.slot) ? ' loud' : ''}`;
      if (view.teams) el.dataset.side = String(m.team);
      else delete el.dataset.side;
      el.setAttribute('aria-label', `${m.name}, ${view.teams ? `đội ${TEAMS[m.team].name}, ` : ''}${m.ready ? 'sẵn sàng' : 'chưa sẵn sàng'}`);
    });
    code.hidden = view.code === null;
    code.textContent = view.code ?? '';
    const bored = now - opened > PATIENCE_MS && waiting.length > 0;
    main.disabled = busy || (host && !settled && !bored);
    const leg = nextLeg(view);
    street.hidden = !leg || !host;
    other.hidden = !view.teams || busy;
    elsewhere.hidden = leg > 0;
    label.data = host ? leg ? `Chạy chặng ${leg}` : (bored && !settled ? 'Không đợi nữa, chọn map' : 'Chọn map') : members[0].ready ? 'Khoan đã' : 'Sẵn sàng';
    main.classList.toggle('go', host || !members[0].ready);
    line.textContent = said || (line_ && LINE[line_]) || (
      busy ? 'Phòng đang đua. Bạn sẽ vào trận sau.'
        : waiting.length ? `Đang đợi ${list(waiting)}`
          : leg ? `Chặng ${leg}/${view.cup}. ${host ? course(view) : `Đợi ${view.hostName} bấm chạy. ${course(view)}`}`
          : host ? (alone ? 'Đủ 8 tay đua, máy ngồi 7 chỗ. Có bạn vào thì máy nhường.' : 'Mọi người sẵn sàng rồi.')
            : members[0].ready ? `Đợi ${view.hostName} chọn map. Đang chọn: ${course(view)}` : `${view.hostName} đang đợi bạn. ${course(view)}`);
  };

  const emote = (slot: number, n: number): void => {
    const at = view.members.findIndex((m) => m.slot === slot);
    if (at < 0) return;
    const bubble = emoteBubble(n);
    tags[at].said.replaceChildren(bubble);
    app.sound.play('pop');
    setTimeout(() => bubble.remove(), EMOTE_MS);
  };

  const elsewhere = h('button', { type: 'button', class: 'btn', onclick: () => openRooms(app) }, 'Phòng khác');
  const street = h('button', { type: 'button', class: 'btn', hidden: true, onclick: () => app.show(mapPage(app)) }, 'Đổi đường');
  const other = h('button', { type: 'button', class: 'btn', hidden: true, onclick: () => online.team(1 - view.members[0].team) }, 'Đổi đội');
  const who = app.profile.look[KINDS.indexOf('who')];
  const swap = h('button', {
    type: 'button', class: 'avatar', 'data-who': who, 'aria-label': 'Đổi tay đua', title: 'Đổi tay đua',
    onclick: () => app.show(driverPage(app, () => app.meet(), () => app.meet())),
  }, face(who));
  const off = [
    online.on('room', () => {
      said = '';
      draw();
    }),
    online.on('err', ({ code: why }) => app.toast(REASONS[why] ?? 'Máy chủ từ chối yêu cầu này.')),
    online.on('status', (s) => {
      line_ = s;
      if (s === 'closed' && view.code === null) line_ = null;
      draw();
    }),
  ];
  // Computer drivers get ready by themselves, cheers end, patience runs out.
  const pulse = window.setInterval(draw, 200);
  if (notice) setTimeout(() => (said = ''), 6000);
  garage.tellPlaces((x, y) => tags.forEach(({ el }, i) => (el.style.transform = `translate(${(x[i] ?? 0).toFixed(1)}px, ${(y[i] ?? 0).toFixed(1)}px) translate(-50%, -100%)`)));
  draw();
  return {
    el: h('main', { class: 'page room' },
      topBar('Phòng chờ', () => app.leaveRoom(), code, coins(app), app.talk.el, emoteButton(app.emote, !matchMedia('(pointer: coarse)').matches), swap),
      stand,
      h('ul', { class: 'tags', 'aria-label': 'Người trong phòng' }, tags.map((t) => t.el)),
      h('div', { class: 'sheet line' }, line,
        h('div', { class: 'row' },
          h('button', { type: 'button', class: 'btn', onclick: () => app.invite() }, 'Mời bạn'),
          elsewhere, street, other,
          main))),
    mode: 'room', stand, focus: main, back: () => app.leaveRoom(), ready: next, refresh: draw, emote,
    leave() {
      off.forEach((fn) => fn());
      clearInterval(pulse);
      garage.tellPlaces(null);
      garage.gather(null);
    },
  };
}

/** Someone else's room: by code, or any that is waiting. */
function openRooms(app: App): void {
  const { online } = app;
  const line = h('p', { class: 'help', role: 'status' });
  const input = h('input', {
    id: 'code', type: 'text', maxlength: 80, autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', enterkeyhint: 'go', placeholder: 'Mã phòng',
  });
  const say = (text: string): void => void (line.textContent = text);
  const dialog = openSign('Sang phòng khác', (close) => [
    h('form', {
      class: 'join', novalidate: true,
      onsubmit: (e: SubmitEvent) => {
        e.preventDefault();
        const room = codeFrom(input.value);
        if (!room) {
          say('Dán link hoặc gõ mã phòng bạn gửi, ví dụ K7QXZ.');
          input.focus();
          return;
        }
        say('');
        app.enter(room);
      },
    }, h('label', { for: 'code' }, 'Mã hoặc link bạn gửi'), h('div', { class: 'plate' }, input), h('button', { class: 'btn go' }, 'Vào')),
    line,
    h('div', { class: 'row' },
      h('button', { type: 'button', class: 'btn', onclick: close }, 'Đóng'),
      h('button', { type: 'button', class: 'btn', onclick: () => { say(''); app.enter(null); } }, icon('right'), 'Ghép nhanh với người lạ')),
  ], () => off.forEach((fn) => fn()));
  const off = [
    online.on('joined', () => dialog.close()),
    online.on('err', ({ code }) => say(REASONS[code] ?? 'Máy chủ từ chối yêu cầu này. Thử lại xem.')),
    online.on('status', (s) => {
      if (s === 'connecting') say('Đang nối máy chủ…');
      else if (s === 'closed') say('Không nối được máy chủ. Đua với máy thì vẫn chơi được.');
      else if (s === 'open') say('');
    }),
  ];
  input.focus();
}
