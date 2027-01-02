import { BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Mesh, ShaderMaterial, type Texture } from 'three';
import { canvasTexture } from './textures';
import { FONT } from './textures';

const W = 256;
const H = 56;
const FAR = 90;
const WHITE = new Color(0xffffff);

/**
 * Names above the other cars, as small licence plates. All of them are one mesh, turned to the camera by the graphics
 * card, so they cost one draw call and no layout work.
 */
export class Tags {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly at: BufferAttribute;
  private readonly tint: BufferAttribute;
  private readonly atlas: Texture;

  constructor(names: readonly (string | null)[]) {
    const n = names.length;
    this.atlas = canvasTexture(W, H * n, (g) => {
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      names.forEach((name, i) => {
        if (!name) return;
        const y = i * H;
        let size = 34;
        do g.font = `700 ${size}px ${FONT}`; while (g.measureText(name).width > W - 44 && --size > 12);
        const w = Math.min(W - 4, g.measureText(name).width + 32);
        g.fillStyle = '#f6f8fa';
        g.beginPath();
        g.roundRect((W - w) / 2, y + 4, w, H - 8, 9);
        g.fill();
        g.lineWidth = 3;
        g.strokeStyle = '#0c1b33';
        g.beginPath();
        g.roundRect((W - w) / 2 + 4, y + 8, w - 8, H - 16, 6);
        g.stroke();
        g.fillStyle = '#0c1b33';
        g.fillText(name, W / 2, y + H / 2 + 2);
      });
    });
    const g = new BufferGeometry();
    this.at = new BufferAttribute(new Float32Array(n * 12), 3).setUsage(DynamicDrawUsage) as BufferAttribute;
    const corner = new Float32Array(n * 8);
    const uv = new Float32Array(n * 8);
    const index: number[] = [];
    for (let i = 0; i < n; i++) {
      corner.set([-1, -1, 1, -1, 1, 1, -1, 1], i * 8);
      const [v0, v1] = [1 - (i + 1) / n, 1 - i / n];
      uv.set([0, v0, 1, v0, 1, v1, 0, v1], i * 8);
      index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
    }
    g.setAttribute('position', this.at);
    this.tint = new BufferAttribute(new Float32Array(n * 12).fill(1), 3);
    g.setAttribute('tint', this.tint);
    g.setAttribute('corner', new BufferAttribute(corner, 2));
    g.setAttribute('uv', new BufferAttribute(uv, 2));
    g.setIndex(index);
    this.mesh = new Mesh(g, new ShaderMaterial({
      uniforms: { map: { value: this.atlas } },
      vertexShader: `
        attribute vec2 corner; attribute vec3 tint; varying vec2 vUv; varying vec3 colour; varying float a;
        void main() {
          vec4 p = viewMatrix * vec4(position, 1.0);
          float d = -p.z;
          // Shrinks slower than the car, so it can still be read further away.
          float size = 0.0135 * max(9.0, d) * mix(1.0, 0.5, smoothstep(12.0, 70.0, d)) * 5.0;
          p.xy += corner * vec2(size, size * ${(H / W).toFixed(4)});
          a = (1.0 - smoothstep(${FAR - 25}.0, ${FAR}.0, d)) * smoothstep(2.5, 5.0, d);
          gl_Position = position.y < -900.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * p;
          vUv = uv;
          colour = tint;
        }`,
      fragmentShader: `
        uniform sampler2D map; varying vec2 vUv; varying vec3 colour; varying float a;
        void main() {
          vec4 c = texture2D(map, vUv);
          gl_FragColor = vec4(c.rgb * colour, c.a * a);
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 7;
    for (let i = 0; i < n; i++) this.hide(i);
  }

  place(i: number, x: number, y: number, z: number): void {
    for (let k = 0; k < 4; k++) this.at.setXYZ(i * 4 + k, x, y, z);
    this.at.needsUpdate = true;
  }

  /** Another plate, light enough to read the name on it. */
  paint(i: number, color: string): void {
    const c = new Color(color).lerp(WHITE, 0.25);
    for (let k = 0; k < 4; k++) this.tint.setXYZ(i * 4 + k, c.r, c.g, c.b);
    this.tint.needsUpdate = true;
  }

  hide(i: number): void {
    this.place(i, 0, -1000, 0);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.atlas.dispose();
  }
}
