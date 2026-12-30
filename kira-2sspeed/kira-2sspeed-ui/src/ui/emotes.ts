import { EMOTES, facePicture } from '../emotes';
import { h } from './dom';

const PICTURES: HTMLCanvasElement[] = [];
const picture = (n: number): HTMLCanvasElement => (PICTURES[n] ??= facePicture(n));

/** A canvas can only be in one place, so everyone gets a copy. */
function copy(n: number): HTMLCanvasElement {
  const c = picture(n).cloneNode() as HTMLCanvasElement;
  c.getContext('2d')?.drawImage(picture(n), 0, 0);
  return c;
}

/** A button with a face that opens all of them. `keys`: with the number that does the same. */
export function emoteButton(say: (n: number) => void, keys: boolean): HTMLElement {
  const list = h('div', { class: 'faces', role: 'group', 'aria-label': 'Biểu cảm', hidden: true }, EMOTES.map(({ text }, n) =>
    h('button', {
      type: 'button', tabindex: -1,
      onclick: () => {
        list.hidden = true;
        say(n);
      },
    }, copy(n), h('small', {}, text), keys ? h('kbd', {}, String(n + 1)) : null)));
  return h('div', { class: 'emote' }, list,
    h('button', { type: 'button', class: 'thumb round', 'aria-label': 'Biểu cảm', title: 'Biểu cảm (phím 1–8)', tabindex: -1, onclick: () => (list.hidden = !list.hidden) }, copy(0)));
}

/** What somebody says, above their name. */
export const emoteBubble = (n: number): HTMLElement => h('span', { class: 'said', role: 'img', 'aria-label': EMOTES[n].text }, copy(n), EMOTES[n].text);
