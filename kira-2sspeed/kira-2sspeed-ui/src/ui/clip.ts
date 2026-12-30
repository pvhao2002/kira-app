import type { Screen } from './app';
import { h } from './dom';
import { hand } from './picture';

/** The film is shown first; it leaves the device only when the player sends it. */
export function clipPage(film: File, back: () => void): Screen {
  const url = URL.createObjectURL(film);
  const { can, save, send } = hand(film);
  const video = h('video', { src: url, autoplay: true, loop: true, playsinline: true, controls: true, 'aria-label': 'Clip pha hay của bạn' });
  const go = h('button', { type: 'button', class: 'btn go', onclick: can ? () => void send() : save }, can ? 'Gửi clip' : 'Lưu clip');
  return {
    el: h('main', { class: 'page filming' }, video,
      h('div', { class: 'sheet' },
        h('p', {}, 'Clip quay xong rồi. Đăng TikTok, Reels hay Shorts đều vừa khung.'),
        h('div', { class: 'row' },
          h('button', { type: 'button', class: 'btn', onclick: back }, 'Quay lại'),
          can ? h('button', { type: 'button', class: 'btn', onclick: save }, 'Lưu clip') : null, go))),
    upright: true, focus: go, back,
    leave() {
      video.pause();
      URL.revokeObjectURL(url);
    },
  };
}
