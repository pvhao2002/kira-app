import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide, Group, Mesh, ShaderMaterial, type Texture } from 'three';
import { WORDS, type By, type Spot } from '../sim/gates';
import { MAPS } from '../sim/maps';
import { canvasTexture, FONT } from './textures';

/** Metres: half as wide as the frame of light and as high, and the plate above it. */
const [HALF, TALL] = [1.15, 2.75];
const [PLATE, HIGH] = [1.15, 1.44];
const [W, H] = [384, 240];

/** One quad per entry: the middle of its lower edge, sideways, half as wide, as high; both faces, so that words are never mirrored. */
function quads(list: readonly { x: number; y: number; z: number; yaw: number; half: number; high: number; v: readonly [number, number] }[], faces: 1 | 2): BufferGeometry {
  const [position, uv, index]: [number[], number[], number[]] = [[], [], []];
  for (const q of list) {
    for (let face = 0; face < faces; face++) {
      // To the right of whoever walks up to it.
      const turn = face ? 1 : -1;
      const [rx, rz] = [Math.cos(q.yaw) * turn * q.half, -Math.sin(q.yaw) * turn * q.half];
      const n = position.length / 3;
      position.push(q.x - rx, q.y, q.z - rz, q.x + rx, q.y, q.z + rz, q.x + rx, q.y + q.high, q.z + rz, q.x - rx, q.y + q.high, q.z - rz);
      uv.push(0, q.v[0], 1, q.v[0], 1, q.v[1], 0, q.v[1]);
      index.push(n, n + 1, n + 2, n, n + 2, n + 3);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(index);
  return g;
}

/** The ways to other streets: frames of light on the pavement with a street sign on top. Two draw calls for all of them. */
export class GatesView {
  readonly group = new Group();
  private readonly time = { value: 0 };
  private readonly words: Texture;
  private readonly light: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly signs: Mesh<BufferGeometry, ShaderMaterial>;

  constructor(gates: readonly { at: Spot; map: number; by: By }[]) {
    const n = gates.length;
    this.words = canvasTexture(W, H * n, (g) => {
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      gates.forEach(({ map, by }, i) => {
        const y = i * H;
        g.fillStyle = '#f6f8fa';
        g.beginPath();
        g.roundRect(4, y + 4, W - 8, H - 8, 26);
        g.fill();
        g.fillStyle = by === 'walk' ? '#0b4ea2' : '#0d7a3c';
        g.beginPath();
        g.roundRect(14, y + 14, W - 28, H - 28, 18);
        g.fill();
        g.fillStyle = '#fff';
        g.font = `600 50px ${FONT}`;
        g.fillText(WORDS[by], W / 2, y + 66);
        let size = 92;
        do g.font = `700 ${size}px ${FONT}`; while (g.measureText(MAPS[map].name).width > W - 60 && --size > 20);
        g.fillText(MAPS[map].name, W / 2, y + 152);
      });
    });
    const place = ({ at }: { at: Spot }) => ({ x: at.x, y: at.y, z: at.z, yaw: at.yaw });
    this.light = new Mesh(quads(gates.map((g) => ({ ...place(g), half: HALF, high: TALL, v: [0, 1] as const })), 1), new ShaderMaterial({
      uniforms: { uTime: this.time, uColor: { value: new Color(0x35b8ff) } },
      transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending,
      vertexShader: 'varying vec2 q; void main() { q = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float uTime; uniform vec3 uColor; varying vec2 q;
        void main() {
          // Metres from the edge of an arch.
          vec2 p = vec2((q.x - 0.5) * ${(HALF * 2).toFixed(2)}, q.y * ${TALL.toFixed(2)});
          float top = ${(TALL - HALF).toFixed(2)};
          float r = ${(HALF - 0.1).toFixed(2)} - (p.y > top ? length(p - vec2(0.0, top)) : abs(p.x));
          if (r < -0.1) discard;
          float frame = smoothstep(-0.1, 0.0, r) * (1.0 - smoothstep(0.02, 0.14, r));
          float veil = smoothstep(0.0, 0.2, r) * (0.08 + 0.05 * sin(p.y * 5.0 - uTime * 2.4 + sin(p.x * 4.0 + uTime) * 1.4));
          gl_FragColor = vec4(mix(uColor, vec3(1.0), frame * 0.3) * (frame + veil + exp(-max(r, 0.0) * 9.0) * 0.18), 1.0);
          #include <colorspace_fragment>
        }`,
    }));
    this.signs = new Mesh(quads(gates.map((g, i) => ({ ...place(g), y: g.at.y + TALL + 0.06, half: PLATE, high: HIGH, v: [1 - (i + 1) / n, 1 - i / n] as const })), 2), new ShaderMaterial({
      uniforms: { map: { value: this.words } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform sampler2D map; varying vec2 vUv;
        void main() {
          gl_FragColor = texture2D(map, vUv);
          if (gl_FragColor.a < 0.5) discard;
          #include <colorspace_fragment>
        }`,
    }));
    this.light.renderOrder = 5;
    this.group.add(this.light, this.signs);
  }

  update(dt: number): void {
    this.time.value += dt;
  }

  dispose(): void {
    this.words.dispose();
    for (const { geometry, material } of [this.light, this.signs]) {
      geometry.dispose();
      material.dispose();
    }
  }
}
