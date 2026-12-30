import { clamp, smoothstep } from '../sim/math';
import { PLATE, SITE, WORDS, write } from '../ui/brag';
import type { Script } from './shots';

/** The size clips have where people watch them on a phone. */
export const [WIDE, HIGH] = [720, 1280];

export interface Titles {
  name: string;
  street: string;
  /** What the moment is called, and how the race ended. */
  moment: string;
  result: string;
}

/** Everything written on the clip at `t` seconds. The edges stay free: apps put their own signs there. */
export function title(c: CanvasRenderingContext2D, { name, street, moment, result }: Titles, script: Script, t: number): void {
  c.textBaseline = 'alphabetic';
  c.textAlign = 'left';
  const plate = (x: number, y: number, w: number, h: number): void => {
    c.fillStyle = '#0b4ea2';
    c.beginPath();
    c.roundRect(x, y, w, h, 18);
    c.fill();
    c.strokeStyle = '#fff';
    c.lineWidth = 4;
    c.beginPath();
    c.roundRect(x + 8, y + 8, w - 16, h - 16, 12);
    c.stroke();
  };
  if (t < script.card) {
    c.shadowColor = 'rgb(0 0 0 / 60%)';
    c.shadowBlur = 10;
    write(c, SITE, 40, 118, 40, `700 $ ${PLATE}`, '#ffc526', 400);
    write(c, street, 40, 156, 30, `700 $ ${WORDS}`, '#fff', 520);
    c.shadowBlur = 0;
  }
  const { slowAt } = script;
  if (t >= slowAt && t < script.card) {
    // Comes in with a bounce and goes with the next cut.
    const u = t - slowAt;
    const size = 1 + 0.35 * Math.exp(-9 * u) * Math.cos(16 * u) - (1 - smoothstep(0, 0.06, u));
    c.save();
    c.translate(WIDE / 2, 1000);
    c.scale(Math.max(0.01, size), Math.max(0.01, size));
    c.rotate(-0.03);
    plate(-300, -72, 600, 128);
    c.textAlign = 'center';
    write(c, moment, 0, 22, 84, `700 $ ${PLATE}`, '#ffc526', 540);
    c.restore();
  }
  if (t >= script.card) {
    const up = (1 - smoothstep(0, 0.3, t - script.card)) * 460;
    plate(40, 830 + up, WIDE - 80, 290);
    c.textAlign = 'center';
    write(c, name, WIDE / 2, 900 + up, 50, `800 $ ${WORDS}`, '#ffc526', 560);
    write(c, result, WIDE / 2, 988 + up, 92, `700 $ ${PLATE}`, '#fff', 580);
    write(c, street, WIDE / 2, 1032 + up, 30, `700 $ ${WORDS}`, '#fff', 580);
    write(c, SITE, WIDE / 2, 1086 + up, 46, `700 $ ${PLATE}`, '#ffc526', 560);
  }
  // White for a moment at every cut, like a flash.
  for (const at of script.cuts) {
    const flash = at > 0 && t >= at ? clamp(0.5 - (t - at) * 4, 0, 0.5) : 0;
    if (!flash) continue;
    c.fillStyle = `rgb(255 255 255 / ${flash})`;
    c.fillRect(0, 0, WIDE, HIGH);
  }
}
