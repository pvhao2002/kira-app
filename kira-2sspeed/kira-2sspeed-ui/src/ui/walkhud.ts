import type { Track } from '../sim/track';
import { Minimap } from '../view/minimap';
import { km } from './board';
import { h, icon } from './dom';

export interface WalkHooks {
  pause(): void;
  talk(): void;
  wave(): void;
  dance(): void;
  /** The list of places. */
  places(): void;
  photograph(): void;
}

/** What is shown over a walk. It touches the page only where something has changed. */
export class WalkHud {
  readonly el: HTMLElement;
  readonly map: Minimap;
  readonly veil = h('div', { class: 'veil' });
  private readonly next = h('b');
  private readonly far = h('span');
  private readonly seen = h('p', { class: 'seen' });
  private readonly note = h('p', { class: 'note', role: 'status' });
  private readonly words = h('p', { class: 'words', role: 'status', hidden: true });
  private readonly hail: HTMLButtonElement;
  private readonly hint = h('p', { class: 'coach', role: 'status', hidden: true });
  private shown = '';
  private shownFar = '';
  private noteUntil = 0;
  private wordsUntil = 0;
  private hintUntil = 0;

  constructor(street: string, track: Track, private readonly touch: boolean, hooks: WalkHooks) {
    this.map = new Minimap(track);
    const deed = (content: Node, label: string, key: string | null, go: () => void): HTMLElement =>
      h('button', { type: 'button', class: 'deed', tabindex: -1, 'aria-label': label, title: key ? `${label} (phím ${key})` : label, onclick: go }, content, h('small', {}, label), touch || !key ? null : h('kbd', {}, key));
    this.hail = h('button', { type: 'button', class: 'btn go hail', tabindex: -1, hidden: true, onclick: () => hooks.talk() }, 'Bắt chuyện', touch ? null : h('kbd', {}, 'E'));
    this.el = h('div', { class: 'hud walking' },
      this.veil,
      h('button', { class: 'pause', type: 'button', 'aria-label': 'Tạm dừng', onclick: () => hooks.pause() }, icon('pause')),
      h('div', { class: 'whereabouts' }, h('p', { class: 'street' }, street), h('p', { class: 'next' }, this.next, this.far), this.seen),
      this.map.canvas,
      h('div', { class: 'deeds' },
        deed(icon('pin'), 'Đi tới', 'M', () => hooks.places()), deed(icon('camera'), 'Chụp ảnh', null, () => hooks.photograph()),
        deed(icon('hand'), 'Vẫy tay', 'F', () => hooks.wave()), deed(icon('note'), 'Nhảy múa', 'G', () => hooks.dance())),
      this.words, this.hail, this.hint, this.note);
  }

  say(text: string, ms = 2200): void {
    this.note.textContent = text;
    this.note.classList.remove('pop');
    void this.note.offsetWidth; // restarts the animation
    this.note.classList.add('pop');
    this.noteUntil = performance.now() + ms;
  }

  /** What somebody says to the player. */
  hear(who: string, line: string): void {
    this.words.replaceChildren(h('b', {}, `${who}:`), ` ${line}`);
    this.words.hidden = false;
    this.wordsUntil = performance.now() + 2600 + line.length * 45;
  }

  /** How to walk, for those who have not done it yet. */
  coach(): void {
    this.hint.textContent = this.touch ? 'Kéo cần bên trái để đi, đẩy hết cỡ để chạy. Vuốt màn hình để nhìn quanh.' : 'Mũi tên hoặc WASD để đi, giữ Shift để chạy, Space để nhảy. Kéo chuột để nhìn quanh.';
    this.hint.hidden = false;
    this.hintUntil = performance.now() + 9000;
  }

  ahead(place: { name: string; metres: number } | null, been: number, all: number): void {
    const key = `${place?.name}|${been}`;
    if (key !== this.shown) {
      this.shown = key;
      this.next.textContent = place?.name ?? 'Cuối đường rồi';
      this.seen.textContent = `Đã ghé ${been}/${all} chỗ`;
    }
    const far = place ? km(place.metres) : '';
    if (far !== this.shownFar) this.far.textContent = this.shownFar = far;
  }

  /** Somebody stands close enough. */
  meet(on: boolean): void {
    if (this.hail.hidden === on) this.hail.hidden = !on;
  }

  dark(on: boolean): void {
    this.veil.classList.toggle('on', on);
  }

  tick(): void {
    const now = performance.now();
    if (this.noteUntil && now > this.noteUntil) {
      this.noteUntil = 0;
      this.note.textContent = '';
      this.note.classList.remove('pop');
    }
    if (this.wordsUntil && now > this.wordsUntil) {
      this.wordsUntil = 0;
      this.words.hidden = true;
    }
    if (this.hintUntil && now > this.hintUntil) {
      this.hintUntil = 0;
      this.hint.hidden = true;
    }
  }
}
