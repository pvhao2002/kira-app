import { AdditiveBlending, DoubleSide, OrthographicCamera, Scene, ShaderMaterial, WebGLRenderTarget, type WebGLRenderer } from 'three';
import type { Air } from './air';

/**
 * A picture of what lies on the ground around a point, taken from above: shadows in red, the dark under wheels and shoes in
 * green, headlights in blue. The road and the workshop floor read it.
 */
export class ShadowPicture {
  /** Put here what is to be drawn into the picture. */
  readonly scene = new Scene();
  private readonly target: WebGLRenderTarget;
  private readonly lens: OrthographicCamera;

  /** `wide`: metres from edge to edge, `px`: pixels. */
  constructor(private readonly air: Air, private readonly px: number, private readonly wide: number) {
    this.target = new WebGLRenderTarget(px, px, { depthBuffer: false, generateMipmaps: false });
    this.lens = new OrthographicCamera(wide / 2, -wide / 2, wide / 2, -wide / 2, 1, 400);
    this.lens.up.set(0, 0, 1);
  }

  /** Call before the scene itself. */
  draw(renderer: WebGLRenderer, atX: number, atZ: number): void {
    const { lens, target, air } = this;
    // In whole pixels, or the edges of the shadows would crawl.
    const step = this.wide / this.px;
    const x = Math.round(atX / step) * step;
    const z = Math.round(atZ / step) * step;
    lens.position.set(x, 200, z);
    lens.lookAt(x, 0, z);
    air.uMask.value = target.texture;
    air.uMaskAt.value.set(x, z, 1 / this.wide);
    const before = renderer.getRenderTarget();
    renderer.setRenderTarget(target);
    renderer.setClearColor(0, 1);
    renderer.clear();
    renderer.render(this.scene, lens);
    renderer.setRenderTarget(before);
  }

  dispose(): void {
    this.target.dispose();
  }
}

/** A soft mark in that picture; `draw` sets gl_FragColor from vUv, -1..1 both ways. */
export function blot(draw: string): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader: `varying vec2 vUv;
      void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec2 vUv;
      void main() { ${draw} }`,
    blending: AdditiveBlending, transparent: true, depthTest: false, depthWrite: false, side: DoubleSide,
  });
}
