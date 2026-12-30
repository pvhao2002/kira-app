import { courseText, MAPS } from '../sim/maps';
import { h, raceTime } from './dom';
import { openSign } from './settings';

export interface Brag {
  name: string;
  map: number;
  laps: number;
  ms: number;
  /** 1 for the winner. */
  rank: number;
  field: number;
  vehicle: string;
  record: boolean;
}

const SIZE = 1080;
const SITE = 'speed.kira.id.vn';
const PLATE = '"Barlow Condensed", "Arial Narrow", sans-serif';
const WORDS = '"Overpass Variable", system-ui, sans-serif';

export function bragLines(b: Brag): { time: string; street: string; name: string; facts: string } {
  const place = b.field > 1 ? `Về ${b.rank === 1 ? 'nhất' : b.rank === 2 ? 'nhì' : `thứ ${b.rank}`} trong ${b.field} xe` : '';
  const first = [place, b.record ? (place ? 'kỷ lục mới' : 'Kỷ lục mới') : ''].filter(Boolean).join(', ');
  return { time: raceTime(b.ms), street: `${MAPS[b.map].name}, ${courseText(MAPS[b.map], b.laps)}`, name: b.name, facts: `${first ? `${first}. ` : ''}Lái ${b.vehicle}.` };
}

/** The size, or a smaller one at which the words are no wider than `room`. */
export const fit = (width: (size: number) => number, size: number, room: number): number =>
  Math.min(size, Math.floor((size * room) / Math.max(1, width(size))));

/** Writes the result on the picture, as a guide sign along the road. */
export function paint(canvas: HTMLCanvasElement, b: Brag): void {
  const c = canvas.getContext('2d')!;
  const { time, street, name, facts } = bragLines(b);
  const text = (words: string, x: number, y: number, size: number, font: string, colour: string, room = SIZE - 2 * x): void => {
    const at = (n: number): string => font.replace('$', `${n}px`);
    c.font = at(fit((n) => ((c.font = at(n)), c.measureText(words).width), size, room));
    c.fillStyle = colour;
    c.fillText(words, x, y);
  };
  const top = 706;
  c.textBaseline = 'alphabetic';
  c.fillStyle = '#0b4ea2';
  c.beginPath();
  c.roundRect(36, top, SIZE - 72, SIZE - top - 36, 30);
  c.fill();
  c.strokeStyle = '#fff';
  c.lineWidth = 6;
  c.beginPath();
  c.roundRect(48, top + 12, SIZE - 96, SIZE - top - 60, 20);
  c.stroke();
  text(name, 84, top + 82, 54, `800 $ ${WORDS}`, '#ffc526', 560);
  text(time, 80, top + 226, 168, `700 $ ${PLATE}`, '#fff');
  text(`${street}. ${facts}`, 84, top + 286, 32, `700 $ ${WORDS}`, '#fff');
  c.textAlign = 'right';
  text(SITE, SIZE - 84, top + 78, 38, `700 $ ${PLATE}`, '#fff', 330);
  c.textAlign = 'left';
}

/** Shows the picture first; it leaves the phone only when the player sends it. */
export async function openBrag(photo: HTMLCanvasElement, b: Brag, toast: (text: string) => void): Promise<void> {
  // A canvas does not wait for a font as a page does.
  await Promise.all([document.fonts.load(`700 40px ${PLATE}`, b.name), document.fonts.load(`800 40px ${WORDS}`, b.name)]).catch(() => {});
  const canvas = h('canvas', { width: SIZE, height: SIZE, class: 'brag', role: 'img', 'aria-label': Object.values(bragLines(b)).join(', ') });
  canvas.getContext('2d')!.drawImage(photo, 0, 0, SIZE, SIZE);
  paint(canvas, b);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.9));
  if (!blob) return toast('Trình duyệt này không tạo được ảnh.');
  const file = new File([blob], `kira-2s-speed-${MAPS[b.map].id}.jpg`, { type: blob.type });
  const save = (): void => {
    const url = URL.createObjectURL(file);
    h('a', { href: url, download: file.name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  const send = async (): Promise<void> => {
    try {
      await navigator.share({ files: [file] });
    } catch (e) {
      if ((e as DOMException).name !== 'AbortError') save();
    }
  };
  const can = navigator.canShare?.({ files: [file] }) === true;
  openSign('Ảnh khoe', (close) => [
    canvas,
    h('div', { class: 'row' },
      h('button', { type: 'button', class: 'btn', onclick: close }, 'Đóng'),
      can ? h('button', { type: 'button', class: 'btn', onclick: save }, 'Lưu ảnh') : null,
      h('button', { type: 'button', class: 'btn go', onclick: can ? () => void send() : save }, can ? 'Gửi ảnh' : 'Lưu ảnh')),
  ]);
}
