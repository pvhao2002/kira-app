import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Mesh, ShaderMaterial, type Texture } from 'three';
import { drawFace, EMOTE_MS, EMOTES } from '../emotes';
import { canvasTexture, FONT } from './textures';

const [W, H] = [256, 96];
const COLUMNS = 2;
const ROWS = EMOTES.length / COLUMNS;

/** Faces in speech bubbles above the vehicles: one mesh, and none at all while nobody says anything. */
export class Bubbles {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly at: BufferAttribute;
  private readonly corner: BufferAttribute;
  private readonly uv: BufferAttribute;
  private readonly atlas: Texture;
  /** Seconds since each one was said. */
  private readonly age: Float32Array;

  constructor(count: number) {
    this.age = new Float32Array(count).fill(Infinity);
    this.atlas = canvasTexture(W * COLUMNS, H * ROWS, (g) => {
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      EMOTES.forEach(({ text }, n) => {
        g.save();
        g.translate((n % COLUMNS) * W, Math.floor(n / COLUMNS) * H);
        g.fillStyle = '#0c1b33';
        g.beginPath();
        g.roundRect(6, 4, W - 12, 74, 37);
        g.moveTo(W / 2 - 16, 76);
        g.lineTo(W / 2, 95);
        g.lineTo(W / 2 + 16, 76);
        g.fill();
        g.fillStyle = '#fff';
        g.beginPath();
        g.roundRect(11, 9, W - 22, 64, 32);
        g.moveTo(W / 2 - 10, 72);
        g.lineTo(W / 2, 86);
        g.lineTo(W / 2 + 10, 72);
        g.fill();
        drawFace(g, n, 45, 41, 29);
        g.fillStyle = '#0c1b33';
        let size = 40;
        do g.font = `700 ${size}px ${FONT}`; while (g.measureText(text).width > W - 104 && --size > 14);
        g.fillText(text, 157, 43);
        g.restore();
      });
    });
    const g = new BufferGeometry();
    const buffer = (size: number): BufferAttribute => new BufferAttribute(new Float32Array(count * 4 * size), size).setUsage(DynamicDrawUsage) as BufferAttribute;
    g.setAttribute('position', (this.at = buffer(3)));
    g.setAttribute('corner', (this.corner = buffer(2)));
    g.setAttribute('uv', (this.uv = buffer(2)));
    g.setIndex(Array.from({ length: count }, (_, i) => [0, 1, 2, 0, 2, 3].map((k) => i * 4 + k)).flat());
    this.mesh = new Mesh(g, new ShaderMaterial({
      uniforms: { map: { value: this.atlas } },
      vertexShader: `
        attribute vec2 corner; varying vec2 vUv;
        void main() {
          vec4 p = viewMatrix * vec4(position, 1.0);
          float d = -p.z;
          float size = 0.075 * max(9.0, d) * mix(1.0, 0.5, smoothstep(12.0, 70.0, d));
          p.xy += vec2(corner.x, corner.y + 1.0) * vec2(size, size * ${(H / W).toFixed(4)});
          gl_Position = d < 2.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * p;
          vUv = uv;
        }`,
      fragmentShader: `
        uniform sampler2D map; varying vec2 vUv;
        void main() {
          gl_FragColor = texture2D(map, vUv);
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false, depthTest: false,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 8;
    this.mesh.visible = false;
  }

  say(i: number, n: number): void {
    this.age[i] = 0;
    const [u, v] = [(n % COLUMNS) / COLUMNS, 1 - (Math.floor(n / COLUMNS) + 1) / ROWS];
    for (let k = 0; k < 4; k++) this.uv.setXY(i * 4 + k, u + (k === 1 || k === 2 ? 1 / COLUMNS : 0), v + (k > 1 ? 1 / ROWS : 0));
    this.uv.needsUpdate = true;
  }

  /** Before the others are placed. */
  begin(dt: number): void {
    let any = false;
    for (let i = 0; i < this.age.length; i++) {
      this.age[i] += dt;
      any ||= this.age[i] * 1000 < EMOTE_MS;
    }
    this.mesh.visible = any;
  }

  place(i: number, x: number, y: number, z: number, seen = true): void {
    if (!this.mesh.visible) return;
    const t = this.age[i];
    const left = EMOTE_MS / 1000 - t;
    // It pops up a little too large and shrinks away.
    const size = !seen || left <= 0 ? 0 : t < 0.12 ? (t / 0.12) * 1.15 : t < 0.2 ? 1.15 - ((t - 0.12) / 0.08) * 0.15 : Math.min(1, left / 0.15);
    for (let k = 0; k < 4; k++) {
      this.at.setXYZ(i * 4 + k, x, y, z);
      this.corner.setXY(i * 4 + k, k === 1 || k === 2 ? size : -size, k > 1 ? 2 * size - 1 : -1);
    }
    this.at.needsUpdate = this.corner.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.atlas.dispose();
  }
}
