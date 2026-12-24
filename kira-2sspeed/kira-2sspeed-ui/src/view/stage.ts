import {
  BackSide, BoxGeometry, Color, Fog, Mesh, MeshBasicMaterial, NoToneMapping, PerspectiveCamera, PMREMGenerator, Scene, SphereGeometry,
  WebGLRenderer, type Texture,
} from 'three';
import { pixelRatio, STEPS } from './quality';
import { spotTexture } from './textures';

/** The device asks for less motion. */
export const calm = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The canvas, the renderer and everything that outlives a single race. */
export class Stage {
  readonly renderer: WebGLRenderer;
  readonly camera = new PerspectiveCamera(60, 1, 0.4, 1400);
  readonly spot: Texture = spotTexture();
  step = 1;
  /** CSS pixels. */
  width = 1;
  height = 1;
  private readonly env: Texture;
  private fogFar = 0;

  constructor(readonly canvas: HTMLCanvasElement, step: number) {
    this.renderer = new WebGLRenderer({ canvas, antialias: STEPS[step].detail > 0, powerPreference: 'high-performance', stencil: false });
    this.renderer.toneMapping = NoToneMapping;
    this.renderer.info.autoReset = true;
    this.step = step;
    this.env = studio(this.renderer);
    this.resize();
  }

  scene(fog: Fog | null, background: number | null = null): Scene {
    const scene = new Scene();
    scene.environment = this.env;
    if (fog) {
      scene.fog = fog;
      this.fogFar = fog.far;
      fog.far = this.fogFar * STEPS[this.step].far;
    }
    if (background !== null) scene.background = new Color(background);
    scene.add(this.camera);
    return scene;
  }

  resize(): void {
    this.width = Math.max(1, window.innerWidth);
    this.height = Math.max(1, window.innerHeight);
    this.renderer.setPixelRatio(pixelRatio(this.width, this.height, window.devicePixelRatio || 1, this.step));
    this.renderer.setSize(this.width, this.height, false);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
  }

  /** Resolution and view distance change at once, the rest with the next map. */
  setStep(step: number, scene?: Scene): void {
    this.step = step;
    this.resize();
    if (scene?.fog instanceof Fog) scene.fog.far = this.fogFar * STEPS[step].far;
  }

  get detail(): number {
    return STEPS[this.step].detail;
  }

  /** Height of the drawing in real pixels, for sizing particles. */
  get pixels(): number {
    return this.height * this.renderer.getPixelRatio();
  }
}

/** What the car paint mirrors: a bright sky, a dark ground and two softboxes. */
function studio(renderer: WebGLRenderer): Texture {
  const scene = new Scene();
  const dome = new Mesh(new SphereGeometry(10, 16, 12), new MeshBasicMaterial({ color: 0x8b95a8, side: BackSide }));
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, light: number): void => {
    const m = new Mesh(new BoxGeometry(w, h, d), new MeshBasicMaterial({ color: new Color(light, light, light) }));
    m.position.set(x, y, z);
    scene.add(m);
  };
  scene.add(dome);
  box(14, 0.5, 14, 0, -4, 0, 0.12);
  box(7, 0.2, 3, 0, 7, 2, 5);
  box(0.2, 3, 8, 7, 3, 0, 1.6);
  box(0.2, 3, 8, -7, 3, 0, 1.6);
  const pmrem = new PMREMGenerator(renderer);
  const { texture } = pmrem.fromScene(scene, 0.03);
  pmrem.dispose();
  scene.traverse((o) => {
    if (o instanceof Mesh) {
      o.geometry.dispose();
      (o.material as MeshBasicMaterial).dispose();
    }
  });
  return texture;
}
