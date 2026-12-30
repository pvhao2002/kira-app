/** Pictures of what the boxes hold, in the order of `ITEMS`. Drawn here, so they look the same on every machine. */
const INK = '#2a1a08';

/** One of them within `r` around x, y. */
export function drawItem(g: CanvasRenderingContext2D, n: number, x: number, y: number, r: number): void {
  g.save();
  g.translate(x, y);
  g.scale(r, r);
  g.lineCap = g.lineJoin = 'round';
  const fill = (color: string, path: () => void, edge = 0.07): void => {
    g.beginPath();
    path();
    g.fillStyle = color;
    g.fill();
    if (!edge) return;
    g.strokeStyle = INK;
    g.lineWidth = edge;
    g.stroke();
  };
  const line = (width: number, color: string, path: () => void): void => {
    g.beginPath();
    path();
    g.strokeStyle = color;
    g.lineWidth = width;
    g.stroke();
  };
  const DRAW = [
    // Sugar cane juice in a plastic cup, with a kumquat on the rim.
    () => {
      line(0.13, '#e0231b', () => (g.moveTo(0.08, -0.2), g.lineTo(0.34, -0.92), g.lineTo(0.62, -0.92)));
      fill('#f3f8ea', () => (g.moveTo(-0.56, -0.5), g.lineTo(0.56, -0.5), g.lineTo(0.4, 0.9), g.lineTo(-0.4, 0.9), g.closePath()));
      fill('#b9d84a', () => (g.moveTo(-0.49, -0.26), g.lineTo(0.49, -0.26), g.lineTo(0.36, 0.83), g.lineTo(-0.36, 0.83), g.closePath()), 0);
      fill('#dff0a0', () => g.roundRect(-0.3, -0.14, 0.26, 0.26, 0.06), 0);
      fill('#dff0a0', () => g.roundRect(0.06, 0.06, 0.24, 0.24, 0.06), 0);
      fill('#ff9a1f', () => g.arc(-0.5, -0.52, 0.23, 0, 7));
      line(0.07, '#f3f8ea', () => (g.moveTo(-0.27, 0.4), g.lineTo(-0.22, 0.72)));
    },
    // A banana skin, flat on its face.
    () => {
      const flap = (a: number, b: number, c: number): void => fill('#ffd21f', () => (g.moveTo(-0.16, -0.32), g.quadraticCurveTo(a, -0.3, b, c), g.quadraticCurveTo(a * 0.4, c - 0.2, 0.16, -0.32), g.closePath()));
      flap(-0.75, -0.92, 0.5);
      flap(0.95, 0.92, 0.5);
      fill('#ffe06a', () => (g.moveTo(-0.18, -0.34), g.quadraticCurveTo(-0.36, 0.3, 0, 0.86), g.quadraticCurveTo(0.36, 0.3, 0.18, -0.34), g.closePath()));
      fill('#7a5a16', () => g.roundRect(-0.12, -0.84, 0.24, 0.5, 0.08));
      for (const [px, py] of [[-0.02, 0.1], [0.08, 0.4], [-0.6, 0.12], [0.6, 0.16]]) fill('#8a6414', () => g.arc(px, py, 0.05, 0, 7), 0);
    },
    // The slipper every house has.
    () => {
      g.rotate(0.5);
      fill('#2d62c9', () => g.ellipse(0, 0.06, 0.5, 0.94, 0, 0, 7));
      fill('#f4f7fb', () => g.ellipse(0, 0, 0.44, 0.86, 0, 0, 7), 0.05);
      line(0.2, INK, () => (g.moveTo(-0.42, 0.24), g.quadraticCurveTo(-0.3, -0.3, 0, -0.48), g.quadraticCurveTo(0.3, -0.3, 0.42, 0.24)));
      line(0.12, '#2d62c9', () => (g.moveTo(-0.42, 0.24), g.quadraticCurveTo(-0.3, -0.3, 0, -0.48), g.quadraticCurveTo(0.3, -0.3, 0.42, 0.24)));
    },
    // The palm leaf hat.
    () => {
      line(0.08, '#e85a9a', () => (g.moveTo(-0.5, 0.34), g.quadraticCurveTo(0, 1.15, 0.5, 0.34)));
      fill('#f3dfae', () => (g.moveTo(0, -0.72), g.lineTo(0.94, 0.34), g.quadraticCurveTo(0, 0.62, -0.94, 0.34), g.closePath()));
      for (const k of [0.35, 0.62]) line(0.05, '#c79f5a', () => (g.moveTo(-0.94 * k, -0.72 + 1.06 * k), g.quadraticCurveTo(0, -0.72 + 1.36 * k, 0.94 * k, -0.72 + 1.06 * k)));
    },
    // Smoke from a charcoal stove.
    () => {
      for (const [px, py, pr] of [[-0.42, -0.2, 0.36], [0.4, -0.3, 0.4], [0, -0.56, 0.4], [0.02, -0.08, 0.36]]) fill('#aeb6c2', () => g.arc(px, py, pr, 0, 7));
      for (const [px, py, pr] of [[-0.4, -0.2, 0.28], [0.38, -0.3, 0.32], [0, -0.52, 0.34], [0.02, -0.08, 0.34]]) fill('#d9dfe8', () => g.arc(px, py, pr, 0, 7), 0);
      fill('#a4502c', () => (g.moveTo(-0.5, 0.28), g.lineTo(0.5, 0.28), g.lineTo(0.38, 0.9), g.lineTo(-0.38, 0.9), g.closePath()));
      fill('#ffb01f', () => g.roundRect(-0.16, 0.54, 0.32, 0.2, 0.06), 0);
    },
    // The horn of a long-distance bus.
    () => {
      fill('#ffc526', () => (g.moveTo(-0.62, -0.1), g.lineTo(0.02, -0.2), g.quadraticCurveTo(0.26, -0.3, 0.36, -0.62), g.lineTo(0.36, 0.62), g.quadraticCurveTo(0.26, 0.3, 0.02, 0.2), g.lineTo(-0.62, 0.1), g.closePath()));
      fill('#e0231b', () => g.ellipse(-0.7, 0, 0.22, 0.3, 0, 0, 7));
      for (const k of [0, 1]) line(0.1, '#fff', () => g.arc(0.36, 0, 0.32 + k * 0.24, -0.7, 0.7));
    },
  ];
  DRAW[n]?.();
  g.restore();
}

export function itemPicture(n: number, size = 96): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  if (g) drawItem(g, n, size / 2, size / 2, size * 0.45);
  return canvas;
}
