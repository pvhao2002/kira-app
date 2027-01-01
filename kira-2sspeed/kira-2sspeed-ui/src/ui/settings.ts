import type { Profile, QualityChoice, Settings } from '../shop/profile';
import { canTakeScreen, takeScreen } from '../screen';
import { h, type Child } from './dom';
import type { Steering } from './coach';
import { openHands } from './hands';
import { choices, iphoneHint } from './parts';

/** A modal sign. Escape and the browser's own close work; `closed` runs either way. */
export function openSign(title: string, body: (close: () => void) => Child[], closed: () => void = () => {}): HTMLDialogElement {
  const dialog = h('dialog', { class: 'sign dialog', 'aria-label': title });
  const close = (): void => dialog.close();
  dialog.append(h('h2', {}, title), h('div', { class: 'content' }, body(close)));
  dialog.addEventListener('close', () => {
    dialog.remove();
    closed();
  });
  document.getElementById('screen')!.append(dialog);
  dialog.showModal();
  // The button that has the focus is at the end; on a low screen the reader starts at the top all the same.
  dialog.scrollTop = 0;
  return dialog;
}

const QUALITY: { value: QualityChoice; label: string }[] = [
  { value: 'auto', label: 'Tự động' }, { value: 'thap', label: 'Thấp' }, { value: 'vua', label: 'Vừa' }, { value: 'cao', label: 'Cao' },
];

const TET: { value: Settings['tet']; label: string }[] = [{ value: 'auto', label: 'Theo mùa' }, { value: 'on', label: 'Luôn có' }, { value: 'off', label: 'Tắt' }];
const STEERING = [{ value: false, label: 'Nút ← →' }, { value: true, label: 'Vô lăng' }];

export interface SettingsHooks {
  /** Played with thumbs. */
  touch: boolean;
  /** Called after every change. */
  changed(): void;
  help(): void;
  closed(): void;
}

export function openSettings(profile: Profile, hooks: SettingsHooks): void {
  const { settings } = profile;
  openSign('Cài đặt', (close) => [
    h('label', { class: 'field' }, 'Âm thanh', h('input', {
      type: 'range', min: 0, max: 100, step: 5, value: Math.round(settings.sound * 100),
      oninput: (e: Event) => {
        settings.sound = Number((e.target as HTMLInputElement).value) / 100;
        hooks.changed();
      },
    })),
    h('div', { class: 'field' }, 'Đồ họa', choices('Đồ họa', QUALITY, settings.quality, (q) => {
      settings.quality = q;
      hooks.changed();
    })),
    h('p', { class: 'help' }, 'Tự động sẽ giảm hình khi máy đuối. Mức mới áp dụng đầy đủ từ trận sau.'),
    hooks.touch ? h('div', { class: 'field' }, 'Lái bằng', choices('Lái bằng', STEERING, settings.wheel, (wheel) => {
      settings.wheel = wheel;
      hooks.changed();
    })) : null,
    hooks.touch ? h('div', { class: 'field' }, 'Vị trí nút lái', h('button', {
      type: 'button', class: 'btn', onclick: () => openHands(settings.hands, settings.wheel, () => hooks.changed()),
    }, 'Kéo chỉnh')) : null,
    h('label', { class: 'field' }, 'Đua với lượt nhanh nhất của mình', h('input', {
      type: 'checkbox', checked: settings.self,
      onchange: (e: Event) => {
        settings.self = (e.target as HTMLInputElement).checked;
        hooks.changed();
      },
    })),
    h('p', { class: 'help' }, 'Khi đua với máy, xe mờ mờ chạy lại đúng lượt nhanh nhất của bạn trên đường đó.'),
    h('div', { class: 'field' }, 'Trang trí Tết', choices('Trang trí Tết', TET, settings.tet, (tet) => {
      settings.tet = tet;
      hooks.changed();
    })),
    h('label', { class: 'field' }, 'Hiện số khung hình', h('input', {
      type: 'checkbox', checked: settings.fps,
      onchange: (e: Event) => {
        settings.fps = (e.target as HTMLInputElement).checked;
        hooks.changed();
      },
    })),
    iphoneHint(),
    h('p', { class: 'help' }, 'Nhân vật dựng từ mẫu 3D trên Sketchfab, đã chỉnh sửa, giấy phép CC BY 4.0: Alex của Sunny, Elena của OSCAR CREATIVO, Khoa của sherry_arian, Akari của Yudi.Anggara, Vy, Mia và Na của eventdesignws, Lily và Thu của kiemtruongkts, Ruby của Roberto Domínguez, Yuki của YØD; người đứng trong phố của eventdesignws và kiemtruongkts.'),
    h('p', { class: 'help' }, 'Mười một đường đua mới đo theo bản đồ thật, dữ liệu © OpenStreetMap contributors (ODbL).'),
    h('div', { class: 'row' },
      h('button', { type: 'button', class: 'btn', onclick: hooks.help }, 'Cách chơi'),
      canTakeScreen() ? h('button', { type: 'button', class: 'btn', onclick: () => void (document.fullscreenElement ? document.exitFullscreen() : takeScreen()) }, 'Toàn màn hình') : null,
      h('button', { type: 'button', class: 'btn go', autofocus: true, onclick: close }, 'Xong')),
  ], hooks.closed);
}

const KEYS: [keys: string[], what: string][] = [
  [['↑', '↓', '←', '→'], 'Ga, phanh, lái'],
  [['Shift', '←', '→'], 'Giữ để văng đuôi, bình N2O đầy dần. Nhả Shift thì trượt tiếp, bẻ ngược thì thẳng đầu xe'],
  [['Ctrl'], 'Xả N2O (phím cách cũng được), hoặc xài món đồ khi đua đạo cụ'],
  [['W'], 'Nhấn khi vừa nhả Shift: phun nhỏ. Nháy drift thêm một cái rồi nhấn nữa: phun đôi'],
  [['↑'], 'Nhấn đúng lúc đèn xanh: xuất phát nhanh'],
  [['R'], 'Đưa xe về giữa đường'],
  [['H'], 'Bấm còi, mỗi xe một tiếng. Trong phòng ai ở gần cũng nghe'],
  [['C'], 'Đổi góc nhìn: gần, xa, trước mũi xe'],
  [['B'], 'Giữ để nhìn lại phía sau'],
  [['1', '…', '8'], 'Thả biểu cảm cho mọi người thấy'],
  [['F5'], 'Sẵn sàng, chọn map, bắt đầu khi đang trong phòng'],
  [['↑', '↓', '←', '→', 'Enter'], 'Trong menu: đi tới nút muốn chọn, rồi bấm nó'],
  [['Backspace'], 'Quay lại, trong menu Esc cũng được'],
  [['Esc'], 'Tạm dừng'],
];
const THUMBS: [name: string, what: string][] = [
  ['Drift', 'Vừa rẽ vừa giữ: bình N2O đầy dần. Thả ra rồi bẻ ngược là phun nhỏ'],
  ['Bình', 'Xả N2O khi bình đã đầy. Đua đạo cụ thì đây là nút Xài'],
  ['Phanh', 'Giữ để chậm lại hoặc lùi'],
  ['Còi', 'Mỗi xe một tiếng. Trong phòng ai ở gần cũng nghe'],
  ['Con mắt', 'Đổi góc nhìn: gần, xa, trước mũi xe'],
];
const PAD: (typeof THUMBS)[number][] = [
  ['RT, LT', 'Ga, phanh'],
  ['Cần trái', 'Lái. Trong menu thì đi tới nút muốn chọn'],
  ['A', 'Giữ để văng đuôi, bình N2O đầy dần. RB cũng được. Trong menu là chọn'],
  ['X', 'Xả N2O, hoặc xài món đồ khi đua đạo cụ. LB cũng được'],
  ['B', 'Nhấn khi vừa nhả A: phun nhỏ. Trong menu là quay lại'],
  ['Y', 'Bấm còi'],
  ['Nhấn cần phải', 'Đổi góc nhìn. Kéo cần phải về phía mình là nhìn lại sau'],
  ['Select', 'Đưa xe về giữa đường'],
  ['Start', 'Tạm dừng, trong phòng là sẵn sàng'],
  ['↑ ↓', 'Nhận hoặc bỏ cuốc xe khi làm tài xế'],
  ['Đi bộ', 'Cần trái đi, cần phải nhìn quanh, A nhảy, X nói chuyện, Y vẫy tay, B nhảy múa, Select chọn chỗ'],
];
const WHEEL: (typeof THUMBS)[number] = ['Vô lăng', 'Đặt ngón cái lên, càng xa giữa càng cua gắt'];
const ARROWS: (typeof THUMBS)[number] = ['← →', 'Giữ để rẽ, trượt ngón cái qua lại được'];

/** `by`: what the player drives with. */
export function openHelp(by: Steering, closed: () => void = () => {}): void {
  const touch = by === 'arrows' || by === 'wheel';
  openSign('Cách chơi', (close) => [
    h('p', {}, touch ? 'Xe tự ga. Drift qua cua để đầy bình, xả N2O trên đường thẳng, về trước là có nhiều xu.' : 'Drift qua cua để đầy bình, xả N2O trên đường thẳng, về trước là có nhiều xu.'),
    touch
      ? h('dl', { class: 'keys' }, [by === 'wheel' ? WHEEL : ARROWS, ...THUMBS].flatMap(([name, what]) => [h('dt', {}, name), h('dd', {}, what)]))
      : by === 'pad' ? h('dl', { class: 'keys' }, PAD.flatMap(([name, what]) => [h('dt', {}, name), h('dd', {}, what)]))
      : h('dl', { class: 'keys' }, KEYS.flatMap(([keys, what]) => [h('dt', {}, keys.map((k) => h('kbd', {}, k))), h('dd', {}, what)])),
    h('p', {}, 'Muốn đua loại trực tiếp, đua đạo cụ, tính điểm drift, lách xe giờ tan tầm, dạo phố, chạy trong mưa hay đấu giải nhiều chặng thì bấm nút kiểu chơi ở đầu trang chọn map.'),
    by !== 'keys' ? null : h('p', { class: 'help' }, 'Windows hiện bảng Sticky Keys khi nhấn Shift liên tục? Chọn No, rồi tắt phím tắt đó trong Cài đặt, mục Trợ năng, Bàn phím.'),
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn go', autofocus: true, onclick: close }, 'Đã hiểu')),
  ], closed);
}

export interface PauseHooks {
  /** On a ride, which is no race. */
  ride?: boolean;
  online: boolean;
  resume(): void;
  restart?(): void;
  /** Alone only: a picture of something that stands still. */
  photograph?(): void;
  settings(): void;
  quit(): void;
}

export function openPause(hooks: PauseHooks): void {
  let next = hooks.resume;
  openSign(!hooks.online ? 'Tạm dừng' : hooks.ride ? 'Đang trên đường' : 'Đang đua online', (close) => {
    const then = (fn: () => void) => (): void => {
      next = fn;
      close();
    };
    return [
      h('p', {}, hooks.online ? (hooks.ride ? 'Chuyến xe không dừng lại trong lúc này.' : 'Trận đua không dừng lại trong lúc này.') : hooks.ride ? 'Đi tiếp lúc nào cũng được.' : 'Đua tiếp lúc nào cũng được.'),
      h('div', { class: 'column' },
        h('button', { type: 'button', class: 'btn go', autofocus: true, onclick: close }, hooks.ride ? 'Đi tiếp' : 'Đua tiếp'),
        ...(!hooks.restart ? [] : [h('button', { type: 'button', class: 'btn', onclick: then(hooks.restart) }, 'Đua lại từ đầu')]),
        ...(!hooks.photograph ? [] : [h('button', { type: 'button', class: 'btn', onclick: then(hooks.photograph) }, 'Chụp ảnh')]),
        h('button', { type: 'button', class: 'btn', onclick: then(hooks.settings) }, 'Cài đặt'),
        h('button', { type: 'button', class: 'btn', onclick: then(hooks.quit) }, hooks.ride ? 'Nghỉ, về trang chính' : hooks.online ? 'Rời phòng' : 'Bỏ cuộc')),
    ];
  }, () => next());
}
