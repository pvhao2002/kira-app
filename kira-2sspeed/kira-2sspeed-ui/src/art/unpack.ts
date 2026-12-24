/** Reads the mesh files that `art/pack.py` writes: `u32 header length, JSON, byte planes`, all of it gzipped. */

export interface Raw {
  name: string;
  nv: number;
  /** Metres. */
  position: Float32Array;
  /** Three components of -127..127, plus one unused, so it can go to the graphics card as it is. */
  normal: Int8Array | null;
  /** `cols` bytes per vertex; what they mean is up to the file. */
  data: Uint8Array | null;
  cols: number;
  uv: Float32Array | null;
  index: Uint16Array | Uint32Array;
  /** Corners of the box around it. */
  lo: [number, number, number];
  hi: [number, number, number];
}

export interface Pack<H> {
  head: H;
  meshes: Map<string, Raw>;
  tables: Record<string, Uint8Array>;
}

interface Entry {
  name: string;
  nv: number;
  nt: number;
  lo: [number, number, number];
  size: number;
  has: string[];
  cols?: number;
  uv?: [number, number, number, number];
  wide: boolean;
}

const unzig = (z: number): number => (z & 1 ? -((z + 1) >> 1) : z >> 1);

/** A table of 16 bit numbers written by `planes(…, 16)`: column by column, low bytes, high bytes, differences. Returned row by row. */
export function columns(bytes: Uint8Array, rows: number): Int16Array {
  const cols = bytes.length / rows / 2;
  const out = new Int16Array(rows * cols);
  for (let c = 0; c < cols; c++) {
    const at = c * rows * 2;
    let v = 0;
    for (let r = 0; r < rows; r++) {
      v += unzig(bytes[at + r] | (bytes[at + rows + r] << 8));
      out[r * cols + c] = v; // wraps round like the writer did
    }
  }
  return out;
}

export function unpack<H>(bytes: Uint8Array): Pack<H> {
  const length = new DataView(bytes.buffer, bytes.byteOffset).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + length))) as H & { meshes: Entry[]; tables?: Record<string, number> };
  let at = 4 + length;
  /** One column of 16 bit values: all low bytes, then all high bytes, each value the difference to the one before. */
  const wide = (n: number, out: Float32Array, step: number, first: number, add: number, mul: number): void => {
    let v = 0;
    for (let i = 0; i < n; i++) {
      v = (v + unzig(bytes[at + i] | (bytes[at + n + i] << 8))) & 65535;
      out[first + i * step] = add + v * mul;
    }
    at += 2 * n;
  };
  const narrow = (n: number, out: Int8Array | Uint8Array, step: number, first: number): void => {
    let v = 0;
    for (let i = 0; i < n; i++) {
      v = (v + unzig(bytes[at + i])) & 255;
      out[first + i * step] = v;
    }
    at += n;
  };
  const meshes = new Map<string, Raw>();
  for (const e of head.meshes) {
    const { nv, nt } = e;
    const position = new Float32Array(nv * 3);
    for (let c = 0; c < 3; c++) wide(nv, position, 3, c, e.lo[c], e.size / 65535);
    let normal: Int8Array | null = null;
    let data: Uint8Array | null = null;
    let uv: Float32Array | null = null;
    for (const kind of e.has) {
      if (kind === 'n') {
        normal = new Int8Array(nv * 4);
        for (let c = 0; c < 3; c++) narrow(nv, normal, 4, c);
      } else if (kind === 'data') {
        data = new Uint8Array(nv * e.cols!);
        for (let c = 0; c < e.cols!; c++) narrow(nv, data, e.cols!, c);
      } else if (kind === 'uv') {
        uv = new Float32Array(nv * 2);
        for (let c = 0; c < 2; c++) wide(nv, uv, 2, c, e.uv![c], e.uv![c + 2] / 65535);
      }
    }
    const count = nt * 3;
    const index = nv > 65535 ? new Uint32Array(count) : new Uint16Array(count);
    let next = 0;
    for (let i = 0; i < count; i++) {
      let code = bytes[at + i] | (bytes[at + count + i] << 8);
      if (e.wide) code |= bytes[at + 2 * count + i] << 16;
      index[i] = next - code;
      if (code === 0) next++;
    }
    at += count * (e.wide ? 3 : 2);
    const lo: Raw['lo'] = [Infinity, Infinity, Infinity];
    const hi: Raw['hi'] = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < position.length; i++) {
      const c = i % 3;
      if (position[i] < lo[c]) lo[c] = position[i];
      if (position[i] > hi[c]) hi[c] = position[i];
    }
    meshes.set(e.name, { name: e.name, nv, position, normal, data, cols: e.cols ?? 0, uv, index, lo, hi });
  }
  const tables: Record<string, Uint8Array> = {};
  for (const [name, n] of Object.entries(head.tables ?? {})) tables[name] = bytes.subarray(at, (at += n));
  if (at !== bytes.length) throw new Error(`Art file: ${bytes.length - at} bytes left over`);
  return { head, meshes, tables };
}
