import { BoxGeometry, CanvasTexture, Group, Mesh, MeshBasicMaterial, SRGBColorSpace } from 'three';
import type { Place } from './crew';
import { FONT } from './textures';

/** Where the first three of a cup stand, the second at the right hand of the first, and whoever looks on from beside it. */
export const STEPS: readonly Place[] = [[0.1, 0.15, 0.6], [-0.95, 0.15, 0.4], [1.15, 0.15, 0.24], [2.1, 1.0, 0]];
const [WIDE, DEEP] = [1.04, 0.95];

/** One side of a step: enamelled like a road sign, `text` on it. */
function side(text: string, light: number, wide: number, high: number): MeshBasicMaterial {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = Math.round((256 * high) / wide);
  const c = canvas.getContext('2d')!;
  const down = c.createLinearGradient(0, 0, 0, canvas.height);
  down.addColorStop(0, `rgb(${22 * light} ${98 * light} ${190 * light})`);
  down.addColorStop(1, `rgb(${8 * light} ${52 * light} ${112 * light})`);
  c.fillStyle = down;
  c.fillRect(0, 0, 256, canvas.height);
  if (text) {
    c.strokeStyle = '#fff';
    c.lineWidth = 5;
    c.strokeRect(9, 9, 238, canvas.height - 18);
    c.fillStyle = '#ffc526';
    c.font = `700 ${Math.round(Math.min(150, canvas.height * 0.86))}px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(text, 128, canvas.height * 0.54);
  }
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  return new MeshBasicMaterial({ map });
}

/** Three steps for the end of a cup. */
export function buildPodium(): Group {
  const group = new Group();
  STEPS.slice(0, 3).forEach(([x, z, high = 0], i) => {
    const [front, flank, top] = [side(String(i + 1), 1, WIDE, high), side('', 0.62, DEEP, high), side('', 1.5, WIDE, DEEP)];
    const box = new Mesh(new BoxGeometry(WIDE, high, DEEP), [flank, flank, top, flank, front, flank]);
    box.position.set(x, high / 2, z);
    group.add(box);
  });
  return group;
}
