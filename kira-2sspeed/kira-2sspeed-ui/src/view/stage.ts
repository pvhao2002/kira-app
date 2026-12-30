import { Fog, PerspectiveCamera, Scene, NoToneMapping, WebGLRenderer, type Texture } from 'three';
import { display } from '../screen';
import { pixelRatio, STEPS } from './quality';
import { puffTexture, spotTexture } from './textures';

/** The device asks for less motion. */
export const calm = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The canvas, the renderer and everything that outlives a single race. */
export class Stage {
  readonly renderer: WebGLRenderer;
  readonly camera = new PerspectiveCamera(60, 1, 0.35, 2600);
  readonly spot: Texture = spotTexture();
  readonly puff: Texture = puffTexture();
  step = 1;
  /** CSS pixels. */
  width = 1;
  height = 1;
  private fixed: [width: number, height: number] | null = null;

  constructor(readonly canvas: HTMLCanvasElement, step: number) {
    this.renderer = new WebGLRenderer({ canvas, antialias: STEPS[step].detail > 0, powerPreference: 'high-performance', stencil: false });
    this.renderer.toneMapping = NoToneMapping;
    this.renderer.info.autoReset = true;
    this.step = step;
    this.resize();
  }

  /** `haze`: what smoke and name plates fade into with distance. */
  scene(haze: { color: number; far: number } | null = null): Scene {
    const scene = new Scene();
    if (haze) scene.fog = new Fog(haze.color, haze.far * 0.1, haze.far);
    scene.add(this.camera);
    return scene;
  }

  /** So many pixels, whatever the window is like; null follows the window again. */
  fix(size: [width: number, height: number] | null): void {
    this.fixed = size;
    this.resize();
  }

  resize(): void {
    [this.width, this.height] = this.fixed ?? [display.width, display.height];
    this.renderer.setPixelRatio(this.fixed ? 1 : pixelRatio(this.width, this.height, window.devicePixelRatio || 1, this.step));
    this.renderer.setSize(this.width, this.height, false);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
  }

  /** The resolution changes at once, the rest with the next race. */
  setStep(step: number): void {
    this.step = step;
    this.resize();
  }

  get detail(): number {
    return STEPS[this.step].detail;
  }

  /** Edges are smoothed by the canvas itself. */
  get smooth(): boolean {
    return this.renderer.getContext().getContextAttributes()?.antialias === true;
  }

  get sharp(): number {
    return this.renderer.capabilities.getMaxAnisotropy();
  }

  /** Height of the drawing in real pixels, for sizing particles. */
  get pixels(): number {
    return this.height * this.renderer.getPixelRatio();
  }
}
