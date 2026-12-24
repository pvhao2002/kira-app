import { BufferAttribute, BufferGeometry, Color } from 'three';

export type V = readonly [x: number, y: number, z: number];
type RGB = readonly [number, number, number];

const scratch = new Color();
const linear = new Map<number, RGB>();

/** sRGB hex to the linear values the shaders work with. */
export function rgb(hex: number): RGB {
  let c = linear.get(hex);
  if (!c) {
    scratch.setHex(hex);
    c = [scratch.r, scratch.g, scratch.b];
    linear.set(hex, c);
  }
  return c;
}

/** `t` of the way from one sRGB colour to another. */
export function mix(a: number, b: number, t: number): number {
  const at = (shift: number): number => {
    const x = (a >> shift) & 255;
    const y = (b >> shift) & 255;
    return Math.max(0, Math.min(255, Math.round(x + (y - x) * t))) << shift;
  };
  return at(16) | at(8) | at(0);
}

/** Darker below 1, lighter above. */
export const tone = (hex: number, f: number): number => (f <= 1 ? mix(0, hex, f) : mix(hex, 0xffffff, f - 1));

const STRIDE = 9;

/**
 * Collects flat-shaded, coloured triangles and turns them into one mesh. Everything in the game is built with it, so
 * there is nothing to download, and a street full of houses is a single draw call.
 * Local axes: x to the right, y up, z forward; `at` moves the origin.
 */
export class Kit {
  private data = new Float32Array(STRIDE * 3 * 256);
  private count = 0;
  private x = 0;
  private y = 0;
  private z = 0;
  private cos = 1;
  private sin = 0;
  private size = 1;
  private plain = false;

  get triangles(): number {
    return this.count / 3;
  }

  at(x: number, y: number, z: number, yaw = 0, size = 1): this {
    this.x = x;
    this.y = y;
    this.z = z;
    this.cos = Math.cos(yaw);
    this.sin = Math.sin(yaw);
    this.size = size;
    this.plain = false;
    return this;
  }

  /** Coordinates that follow are world coordinates. */
  raw(): this {
    this.plain = true;
    return this;
  }

  private world(p: V): V {
    if (this.plain) return p;
    const x = p[0] * this.size;
    const z = p[2] * this.size;
    // Local x is the right-hand side of a body that looks along +z, which is -x in world space at yaw 0.
    return [this.x - x * this.cos + z * this.sin, this.y + p[1] * this.size, this.z + x * this.sin + z * this.cos];
  }

  /** Counter-clockwise from the front. */
  tri(a: V, b: V, c: V, ca: number, cb = ca, cc = ca): this {
    const p = this.world(a);
    const q = this.world(b);
    const r = this.world(c);
    let nx = (q[1] - p[1]) * (r[2] - p[2]) - (q[2] - p[2]) * (r[1] - p[1]);
    let ny = (q[2] - p[2]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[2] - p[2]);
    let nz = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
    const len = Math.hypot(nx, ny, nz);
    if (len < 1e-9) return this;
    nx /= len;
    ny /= len;
    nz /= len;
    if ((this.count + 3) * STRIDE > this.data.length) {
      const bigger = new Float32Array(this.data.length * 2);
      bigger.set(this.data);
      this.data = bigger;
    }
    this.vertex(p, nx, ny, nz, rgb(ca));
    this.vertex(q, nx, ny, nz, rgb(cb));
    this.vertex(r, nx, ny, nz, rgb(cc));
    return this;
  }

  private vertex(p: V, nx: number, ny: number, nz: number, c: RGB): void {
    this.data.set([p[0], p[1], p[2], nx, ny, nz, c[0], c[1], c[2]], this.count * STRIDE);
    this.count++;
  }

  /** a, b along the bottom, c, d back along the top; `top` colours the upper edge. */
  quad(a: V, b: V, c: V, d: V, color: number, top = color): this {
    return this.tri(a, b, c, color, color, top).tri(a, c, d, color, top, top);
  }

  /** Stands on y, centred on x and z. The sides darken towards the ground; the underside only when asked for. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, color: number, top = color, under = false): this {
    const [x0, x1, y1, z0, z1] = [x - w / 2, x + w / 2, y + h, z - d / 2, z + d / 2];
    const low = tone(color, 0.72);
    this.quad([x1, y, z1], [x0, y, z1], [x0, y1, z1], [x1, y1, z1], low, color);
    this.quad([x0, y, z0], [x1, y, z0], [x1, y1, z0], [x0, y1, z0], low, color);
    this.quad([x1, y, z0], [x1, y, z1], [x1, y1, z1], [x1, y1, z0], low, color);
    this.quad([x0, y, z1], [x0, y, z0], [x0, y1, z0], [x0, y1, z1], low, color);
    this.quad([x1, y1, z1], [x0, y1, z1], [x0, y1, z0], [x1, y1, z0], top);
    if (under) this.quad([x1, y, z0], [x0, y, z0], [x0, y, z1], [x1, y, z1], low);
    return this;
  }

  /** Pitched roof: the ridge runs along x, eaves reach `over` beyond the walls. */
  roof(x: number, y: number, z: number, w: number, h: number, d: number, color: number, gable: number, over = 0.4): this {
    const [x0, x1] = [x - w / 2 - over, x + w / 2 + over];
    const [z0, z1] = [z - d / 2 - over, z + d / 2 + over];
    const dark = tone(color, 0.7);
    this.quad([x1, y, z1], [x0, y, z1], [x0, y + h, z], [x1, y + h, z], dark, color);
    this.quad([x0, y, z0], [x1, y, z0], [x1, y + h, z], [x0, y + h, z], dark, color);
    this.tri([x1, y, z0], [x1, y, z1], [x1, y + h, z], gable);
    this.tri([x0, y, z1], [x0, y, z0], [x0, y + h, z], gable);
    return this;
  }

  /**
   * Rings stacked from bottom to top, [radius, height, colour]: cylinders, cones, balls, lanterns, trunks, rocks.
   * `bump` moves every corner by up to that share of its radius.
   */
  lathe(x: number, y: number, z: number, rings: readonly (readonly [r: number, h: number, color: number])[], sides: number, bump?: { by: number; random: () => number }): this {
    const points = rings.map(([r, h], j) =>
      Array.from({ length: sides }, (_, i): V => {
        const a = ((i + (j % 2) * 0.5 * (bump ? 1 : 0)) / sides) * Math.PI * 2;
        const f = bump && r > 0 ? r * (1 + (bump.random() - 0.5) * 2 * bump.by) : r;
        return [x + Math.sin(a) * f, y + h, z + Math.cos(a) * f];
      }),
    );
    for (let j = 0; j + 1 < rings.length; j++) {
      for (let i = 0; i < sides; i++) {
        const k = (i + 1) % sides;
        const [a, b, c, d] = [points[j][i], points[j][k], points[j + 1][k], points[j + 1][i]];
        if (rings[j][0] > 0) this.tri(a, c, b, rings[j][2], rings[j + 1][2], rings[j][2]);
        if (rings[j + 1][0] > 0) this.tri(a, d, c, rings[j][2], rings[j + 1][2], rings[j + 1][2]);
      }
    }
    return this;
  }

  /** Empty kits give null, so nobody draws them. */
  geometry(): BufferGeometry | null {
    if (this.count === 0) return null;
    const { count, data } = this;
    const position = new Float32Array(count * 3);
    const normal = new Int8Array(count * 4);
    const color = new Uint16Array(count * 4);
    for (let i = 0; i < count; i++) {
      const at = i * STRIDE;
      position.set(data.subarray(at, at + 3), i * 3);
      for (let j = 0; j < 3; j++) {
        normal[i * 4 + j] = Math.round(data[at + 3 + j] * 127);
        color[i * 4 + j] = Math.round(data[at + 6 + j] * 65535);
      }
      color[i * 4 + 3] = 65535;
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(position, 3));
    g.setAttribute('normal', new BufferAttribute(normal, 4, true));
    g.setAttribute('color', new BufferAttribute(color, 4, true));
    g.computeBoundingSphere();
    return g;
  }
}

/** Upright textured rectangles (shop signs, lit windows), tinted per quad. */
export class Panels {
  private readonly position: number[] = [];
  private readonly uv: number[] = [];
  private readonly color: number[] = [];

  /** Bottom left, bottom right, top right, top left as seen from the front; `uv` is [u0, v0, u1, v1]. */
  quad(a: V, b: V, c: V, d: V, [u0, v0, u1, v1]: readonly [number, number, number, number], tint: number): void {
    this.position.push(...a, ...b, ...c, ...a, ...c, ...d);
    this.uv.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
    for (let i = 0; i < 6; i++) this.color.push(...rgb(tint));
  }

  get triangles(): number {
    return this.position.length / 9;
  }

  geometry(): BufferGeometry | null {
    if (!this.position.length) return null;
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.position), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uv), 2));
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.color), 3));
    g.computeBoundingSphere();
    return g;
  }
}
