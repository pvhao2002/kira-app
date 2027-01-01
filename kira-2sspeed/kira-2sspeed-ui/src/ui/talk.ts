import type { Problem, Voice } from '../net/voice';
import { h, icon } from './dom';

/** Why there is no voice. */
export const WHY: Record<Problem, string> = {
  denied: 'Trình duyệt chưa cho dùng micro. Mở cài đặt của trang này trong trình duyệt để cho phép rồi bấm lại.',
  none: 'Không mở được micro trên máy này.',
  gone: 'Micro vừa bị ngắt nên bạn đã rời cuộc nói chuyện.',
};

const NEXT: Record<Voice['state'], string> = { off: 'Bật micro nói chuyện', asking: 'Đang mở micro', on: 'Tắt micro', muted: 'Bật lại micro' };
const SHORT: Record<Voice['state'], string> = { off: 'Nói chuyện', asking: 'Chờ chút', on: 'Đang mở', muted: 'Đang tắt' };
/** Times a second that is looked who speaks. */
const PULSE_MS = 150;

/** The microphone of somebody in a room, and who is speaking. There is one, and it moves from page to page. */
export class Talk {
  readonly el: HTMLElement;
  private readonly button: HTMLButtonElement;
  private readonly word = h('small');
  private readonly hang: HTMLButtonElement;
  private readonly list = h('ul', { 'aria-label': 'Đang nói' });
  private shown = '';
  private timer = 0;

  /** `quiet`: somebody else speaks. */
  constructor(private readonly voice: Voice, private readonly nameOf: (slot: number) => string | undefined, private me: number, private readonly quiet: (on: boolean) => void) {
    this.button = h('button', { type: 'button', class: 'mic', tabindex: -1, onclick: () => void voice.toggle() }, icon('mic'), this.word);
    this.hang = h('button', { type: 'button', class: 'hang', tabindex: -1, 'aria-label': 'Rời cuộc nói chuyện', title: 'Rời cuộc nói chuyện', onclick: () => voice.off() }, '✕');
    this.el = h('div', { class: 'talk', hidden: true }, this.button, this.hang, this.list);
    this.draw();
  }

  set seat(slot: number) {
    this.me = slot;
  }

  draw(): void {
    const { voice, button, word, hang, list, me, nameOf } = this;
    const { state } = voice;
    const talks = state === 'on' || state === 'muted';
    const speaking = talks ? voice.speaking() : [];
    const others = speaking.filter((slot) => slot !== me);
    button.classList.toggle('loud', speaking.includes(me));
    this.quiet(others.length > 0);
    clearTimeout(this.timer);
    if (talks) this.timer = window.setTimeout(() => this.draw(), PULSE_MS);
    const lost = talks ? voice.unreachable() : [];
    const key = `${state}|${others}|${lost}`;
    if (key === this.shown) return;
    this.shown = key;
    button.dataset.state = state;
    button.setAttribute('aria-pressed', String(state === 'on'));
    button.setAttribute('aria-label', NEXT[state]);
    button.title = `${NEXT[state]} (phím V)`;
    word.textContent = SHORT[state];
    hang.hidden = !talks;
    const name = (slot: number): string => nameOf(slot) ?? 'một người';
    list.replaceChildren(...others.map((slot) => h('li', {}, name(slot))), ...(lost.length ? [h('li', { class: 'lost' }, `Không nối được tiếng với ${lost.map(name).join(', ')}`)] : []));
  }
}
