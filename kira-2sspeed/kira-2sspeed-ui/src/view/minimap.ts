import { sample, type Track } from '../sim/track';

/** Seen from above; a car heading along +z goes up the picture. */
export class Outline {
  /** SVG path of the centre line. */
  readonly d: string;
  private readonly scale: number;
  private readonly ox: number;
  private readonly oy: number;

  /** Fits the road into a square of `size` with `margin` left free on every side. */
  constructor(track: Track, readonly size: number, margin: number) {
    let [x0, x1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (let i = 0; i < track.n; i++) {
      x0 = Math.min(x0, track.x[i]);
      x1 = Math.max(x1, track.x[i]);
      z0 = Math.min(z0, track.z[i]);
      z1 = Math.max(z1, track.z[i]);
    }
    this.scale = (size - 2 * margin) / Math.max(x1 - x0, z1 - z0);
    this.ox = size / 2 + ((x0 + x1) / 2) * this.scale;
    this.oy = size / 2 + ((z0 + z1) / 2) * this.scale;
    let d = '';
    for (let i = 0; i < track.n; i += 2) d += `${i ? 'L' : 'M'}${this.x(track.x[i]).toFixed(1)} ${this.y(track.z[i]).toFixed(1)}`;
    this.d = track.open ? d : `${d}Z`;
  }

  x(worldX: number): number {
    return this.ox - worldX * this.scale;
  }

  y(worldZ: number): number {
    return this.oy - worldZ * this.scale;
  }
}

/** The small map in a race. The road is drawn once, the cars on a canvas above it. */
export class Minimap {
  readonly canvas = document.createElement('canvas');
  private readonly road = document.createElement('canvas');
  private readonly g: CanvasRenderingContext2D;
  private readonly outline: Outline;
  private readonly dpr = Math.min(2, window.devicePixelRatio || 1);

  constructor(track: Track, size = 180) {
    this.outline = new Outline(track, size, 20);
    for (const c of [this.canvas, this.road]) c.width = c.height = Math.round(size * this.dpr);
    this.canvas.className = 'minimap';
    this.g = this.canvas.getContext('2d')!;
    const r = this.road.getContext('2d')!;
    r.scale(this.dpr, this.dpr);
    const path = new Path2D(this.outline.d);
    r.lineJoin = r.lineCap = 'round';
    r.strokeStyle = '#fff';
    r.lineWidth = 9;
    r.stroke(path);
    r.strokeStyle = '#3c4653';
    r.lineWidth = 6;
    r.stroke(path);
    // Across the road: red where the race ends, green where it begins somewhere else.
    r.lineCap = 'butt';
    const line = (s: number, color: string): void => {
      const i = sample(track, Math.round(s / track.ds));
      const [x, y] = [this.outline.x(track.x[i]), this.outline.y(track.z[i])];
      const [nx, ny] = [track.tz[i], -track.tx[i]];
      r.strokeStyle = color;
      r.lineWidth = 4;
      r.beginPath();
      r.moveTo(x - nx * 7, y - ny * 7);
      r.lineTo(x + nx * 7, y + ny * 7);
      r.stroke();
    };
    if (track.open) line(track.start, '#2fae5c');
    line(track.start + track.span, '#d3231f');
  }

  clear(): void {
    const { g, canvas } = this;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.drawImage(this.road, 0, 0);
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.strokeStyle = '#0c1b33';
  }

  dot(x: number, z: number, color: string): void {
    const { g } = this;
    g.fillStyle = color;
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(this.outline.x(x), this.outline.y(z), 5, 0, 6.2832);
    g.fill();
    g.stroke();
  }

  /** The player: a pointer that shows which way the vehicle is heading. */
  arrow(x: number, z: number, yaw: number, color: string): void {
    const { g } = this;
    g.save();
    g.translate(this.outline.x(x), this.outline.y(z));
    g.rotate(-yaw);
    g.fillStyle = color;
    g.lineWidth = 2;
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(0, -11);
    g.lineTo(8, 9);
    g.lineTo(0, 4.5);
    g.lineTo(-8, 9);
    g.closePath();
    g.fill();
    g.stroke();
    g.restore();
  }
}
