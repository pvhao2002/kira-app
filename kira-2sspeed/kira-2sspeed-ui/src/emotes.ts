/** Faces for the others, sent by their place in the list: append only. Drawn here, so they look the same on every machine. */
export const EMOTES = [
  { text: 'Haha!' }, { text: 'Quá ngầu' }, { text: 'Huhu' }, { text: 'Tránh ra!' },
  { text: 'Yêu ghê' }, { text: 'Ối trời!' }, { text: 'Chậm thế' }, { text: 'Đuổi đi nè' },
] as const;

/** The service lets one through in this time too. */
const PAUSE_MS = 1000;
/** How long one stays. */
export const EMOTE_MS = 2600;

export class Calm {
  private at = -Infinity;

  may(now: number): boolean {
    if (now - this.at < PAUSE_MS) return false;
    this.at = now;
    return true;
  }
}

const INK = '#2a1a08';

/** A face of radius `r` around x, y. */
export function drawFace(g: CanvasRenderingContext2D, n: number, x: number, y: number, r: number): void {
  g.save();
  g.translate(x, y);
  g.scale(r, r);
  g.lineCap = g.lineJoin = 'round';
  const fill = (color: string, path: () => void): void => {
    g.fillStyle = color;
    g.beginPath();
    path();
    g.fill();
  };
  const line = (width: number, color: string, path: () => void): void => {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.beginPath();
    path();
    g.stroke();
  };
  /** Something for both sides of the face; `s` is -1 and 1. */
  const both = (draw: (s: number) => void): void => {
    draw(-1);
    draw(1);
  };
  const dot = (px: number, py: number, pr: number) => (): void => g.arc(px, py, pr, 0, 7);
  const skin = g.createLinearGradient(0, -1, 0, 1);
  const [light, dark] = n === 3 ? ['#ff8a5c', '#d9311f'] : ['#ffe26a', '#ffb01f'];
  skin.addColorStop(0, light);
  skin.addColorStop(1, dark);
  g.fillStyle = skin;
  g.beginPath();
  g.arc(0, 0, 0.94, 0, 7);
  g.fill();
  line(0.09, n === 3 ? '#8c1610' : '#b86f00', dot(0, 0, 0.93));
  const mouth = (): void => {
    g.moveTo(-0.52, 0.12);
    g.quadraticCurveTo(0, 0.26, 0.52, 0.12);
    g.quadraticCurveTo(0.42, 0.72, 0, 0.72);
    g.quadraticCurveTo(-0.42, 0.72, -0.52, 0.12);
  };
  switch (n) {
    case 0:
      both((s) => line(0.13, INK, () => g.arc(s * 0.38, -0.12, 0.2, Math.PI * 1.1, Math.PI * 1.9)));
      fill('#7a1420', mouth);
      fill('#ff7a86', () => g.ellipse(0, 0.6, 0.24, 0.11, 0, 0, 7));
      break;
    case 1:
      fill('#10151d', () => {
        g.roundRect(-0.78, -0.4, 0.7, 0.44, [0.08, 0.08, 0.24, 0.24]);
        g.roundRect(0.08, -0.4, 0.7, 0.44, [0.08, 0.08, 0.24, 0.24]);
        g.rect(-0.9, -0.4, 1.8, 0.12);
      });
      both((s) => line(0.07, '#6fc3ff', () => {
        g.moveTo(s * 0.43 - 0.18, -0.08);
        g.lineTo(s * 0.43 + 0.02, -0.26);
      }));
      line(0.12, INK, () => {
        g.moveTo(-0.3, 0.42);
        g.quadraticCurveTo(0.12, 0.58, 0.46, 0.26);
      });
      break;
    case 2:
      both((s) => {
        line(0.12, INK, () => g.arc(s * 0.38, -0.2, 0.2, Math.PI * 0.12, Math.PI * 0.88));
        fill('#4db4ff', () => {
          g.moveTo(s * 0.5, -0.02);
          g.quadraticCurveTo(s * 0.5 + 0.2, 0.44, s * 0.5, 0.5);
          g.quadraticCurveTo(s * 0.5 - 0.2, 0.44, s * 0.5, -0.02);
        });
      });
      fill('#7a1420', () => g.ellipse(0, 0.46, 0.24, 0.2, 0, Math.PI, 0));
      break;
    case 3:
      both((s) => {
        line(0.14, INK, () => {
          g.moveTo(s * 0.62, -0.44);
          g.lineTo(s * 0.16, -0.22);
        });
        fill(INK, dot(s * 0.36, -0.06, 0.12));
      });
      line(0.13, INK, () => {
        g.moveTo(-0.36, 0.5);
        g.quadraticCurveTo(0, 0.24, 0.36, 0.5);
      });
      break;
    case 4:
      both((s) => fill('#e8203a', () => {
        const [hx, hy] = [s * 0.38, -0.18];
        g.moveTo(hx, hy + 0.28);
        g.bezierCurveTo(hx - 0.42, hy, hx - 0.24, hy - 0.34, hx, hy - 0.1);
        g.bezierCurveTo(hx + 0.24, hy - 0.34, hx + 0.42, hy, hx, hy + 0.28);
      }));
      fill('#7a1420', mouth);
      break;
    case 5:
      both((s) => {
        fill('#fff', dot(s * 0.36, -0.2, 0.24));
        fill(INK, dot(s * 0.36, -0.18, 0.1));
      });
      fill('#7a1420', () => g.ellipse(0, 0.44, 0.2, 0.28, 0, 0, 7));
      break;
    case 6:
      both((s) => {
        line(0.12, INK, () => {
          g.moveTo(s * 0.38 - 0.2, -0.12);
          g.lineTo(s * 0.38 + 0.2, -0.12);
        });
        fill(INK, () => g.arc(s * 0.38, -0.12, 0.13, 0, Math.PI));
      });
      fill('#7a1420', () => g.ellipse(0.08, 0.44, 0.16, 0.14, 0, 0, 7));
      break;
    default:
      fill(INK, dot(-0.38, -0.14, 0.14));
      line(0.13, INK, () => g.arc(0.38, -0.08, 0.2, Math.PI * 1.1, Math.PI * 1.9));
      fill('#7a1420', mouth);
      fill('#ff5f76', () => g.roundRect(-0.02, 0.4, 0.34, 0.5, 0.17));
  }
  g.restore();
}

/** One of them for a page. */
export function facePicture(n: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 96;
  const g = c.getContext('2d');
  if (g) drawFace(g, n, 48, 48, 46);
  return c;
}
