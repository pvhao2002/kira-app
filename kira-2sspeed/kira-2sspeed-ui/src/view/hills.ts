import { BufferAttribute, BufferGeometry, ShaderMaterial } from 'three';
import type { Raw } from '../art/unpack';
import { AIR, linear, type Air } from './air';
import { FALLEN, type Surfaces } from './materials';

/** Land beside a mountain road: grass and soil, rock where it is steep, terraces and woods as `art/hills.py` painted them, eight numbers a corner. */

/** One piece of land. Its picture coordinates are metres along the road and to the right of it; far from the road they say 900. */
export function hill(m: Raw): BufferGeometry {
  const g = new BufferGeometry();
  const [look, more] = [new Uint8Array(m.nv * 4), new Uint8Array(m.nv * 4)];
  for (let i = 0; i < m.nv; i++) {
    look.set(m.data!.subarray(i * 8, i * 8 + 4), i * 4);
    more.set(m.data!.subarray(i * 8 + 4, i * 8 + 8), i * 4);
  }
  g.setAttribute('position', new BufferAttribute(m.position, 3));
  g.setAttribute('normal', new BufferAttribute(m.normal!, 4, true));
  g.setAttribute('road', new BufferAttribute(m.uv!, 2));
  g.setAttribute('look', new BufferAttribute(look, 4, true));
  g.setAttribute('more', new BufferAttribute(more, 4, true));
  g.setIndex(new BufferAttribute(m.index, 1));
  g.computeBoundingSphere();
  return g;
}

export function hills(air: Air, made: Surfaces, rock: number, night: boolean, afoot = false): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { ...air, asphalt: { value: made.asphalt }, land: { value: made.land }, wear: { value: made.wear }, uRock: { value: linear(rock) } },
    defines: { ...(night ? { NIGHT: 1 } : {}), ...(afoot ? { AFOOT: 1 } : {}) },
    vertexShader: /* glsl */ `
      attribute vec2 road; attribute vec4 look, more;
      varying vec2 vRoad; varying vec3 vP, vN; varying vec4 vLook, vMore;
      void main() {
        vRoad = road; vN = normal; vLook = vec4(look.rgb * look.rgb, look.a); vMore = more;
        vec4 w = modelMatrix * vec4(position, 1.0);
        vP = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      ${AIR}
      ${FALLEN}
      uniform sampler2D asphalt, land, wear; uniform vec3 uRock;
      varying vec2 vRoad; varying vec3 vP, vN; varying vec4 vLook, vMore;
      void main() {
        vec3 n = normalize(vN);
        float dist = length(cameraPosition - vP);
        vec3 w = texture2D(wear, vP.xz / 41.0).rgb, far = texture2D(wear, vP.zx / 173.0).rgb;
        // Grass and soil, laid on from above.
        vec3 t = texture2D(land, vP.xz / 4.0).rgb;
        float blade = dot(t, vec3(0.6, 1.0, 0.4)) * 4.6; // 1 on average
        vec3 c = vLook.rgb * mix(1.0, blade, exp(-dist * 0.012)) * (0.66 + 0.40 * w.r + 0.34 * far.g);
        // A wood: crowns as tall as a house, dark between them.
        float crowns = texture2D(wear, vP.xz / 31.0 + far.rg * 0.12).g * 0.45 + texture2D(wear, vP.zx / 12.0).g * 0.55;
        c = mix(c, vLook.rgb * vec3(0.50, 0.62, 0.52) * (0.22 + 1.30 * smoothstep(0.36, 0.66, crowns)), vMore.y);
        // Terraces: steps along lines of equal height, each with its own rice, a dark edge under it.
        float step_ = vP.y / 1.7 + (w.r - 0.5) * 0.35, row = floor(step_), at = fract(step_), e = fwidth(step_);
        float tone = fract(sin(row * 12.9898) * 43758.5453);
        vec3 rice = mix(vec3(0.150, 0.225, 0.040), vec3(0.420, 0.330, 0.060), smoothstep(0.35, 0.75, tone * 0.6 + far.r * 0.5)) * (0.82 + 0.36 * w.g);
        rice *= 1.0 - 0.62 * (1.0 - smoothstep(0.20 - e, 0.20 + e, at)) / (1.0 + e * 2.0);
        c = mix(c, rice, vMore.x);
        // Rock: seen from its side, in layers, with dark stains where water runs down.
        vec3 side = abs(n);
        float turn = smoothstep(0.40, 0.60, side.x / (side.x + side.z + 1e-4)), near_ = exp(-dist * 0.012);
        vec2 a_ = vec2(vP.x, vP.y), b_ = vec2(vP.z + 37.0, vP.y);
        #define FACE(k) mix(texture2D(wear, a_ * (k)).rgb, texture2D(wear, b_ * (k)).rgb, turn)
        float s = turn > 0.5 ? b_.x : a_.x;
        vec3 layer = FACE(vec2(0.0115, 0.047)), block = FACE(vec2(0.031, 0.021)), run = FACE(vec2(0.052, 0.0085));
        float grain = mix(1.0, dot(texture2D(asphalt, vec2(s, vP.y) / 5.3).rgb, vec3(2.82)), near_);
        float cracks = mix(0.90, smoothstep(0.36, 0.46, texture2D(wear, vec2(s / 9.0, vP.y / 6.5)).b), near_);
        vec3 stone = uRock * (0.40 + 0.62 * layer.g + 0.50 * block.r) * (0.55 + 0.45 * grain) * mix(0.66, 1.0, cracks) * mix(vec3(0.62, 0.60, 0.54), vec3(1.0), smoothstep(0.34, 0.62, run.r * 0.6 + block.g * 0.4));
        #ifdef AFOOT
          // Within reach: blocks as big as a hand or a chest, each a little lighter or darker, with dark cracks between them.
          float by = exp(-dist * 0.055);
          vec2 q = vec2(s + (layer.g - 0.5) * 1.6, vP.y + (block.r - 0.5) * 1.8) / vec2(1.35, 0.62);
          float seam = 9.0, tone_ = 0.0, next = 9.0;
          vec2 cell = floor(q);
          for (int i = -1; i <= 1; i++) for (int k = -1; k <= 1; k++) {
            vec2 id = cell + vec2(float(i), float(k));
            vec2 luck = fract(sin(vec2(dot(id, vec2(127.1, 311.7)), dot(id, vec2(269.5, 183.3)))) * 43758.5453);
            float d_ = length(id + 0.15 + 0.7 * luck - q);
            if (d_ < seam) { next = seam; seam = d_; tone_ = luck.x; } else next = min(next, d_);
          }
          float slit = smoothstep(0.0, 0.10, next - seam);
          float fine_ = FACE(vec2(0.42, 0.55)).g;
          stone *= mix(1.0, (0.72 + 0.44 * tone_) * mix(0.48, 1.0, slit) * (0.62 + 0.76 * fine_), by);
        #endif
        // Bushes hold on to ledges, more of them where the land is wooded.
        float ledge = smoothstep(0.52, 0.60, block.b * 0.55 + layer.r * 0.25 + run.g * 0.20 + vMore.y * 0.10);
        stone = mix(stone, vLook.rgb * vec3(0.62, 0.74, 0.58) * (0.45 + 0.9 * w.g) * (0.35 + 0.65 * grain), ledge * 0.85);
        float bare = smoothstep(0.30, 0.62, vLook.a + (w.g - 0.5) * 0.5 + (layer.b - 0.5) * 0.45);
        c = mix(c, stone, bare);

        float direct = max(dot(n, uSun), 0.0);
        vec3 l = uSky * (0.30 + 0.70 * vMore.w) * (0.72 + 0.28 * n.y) + uSunCol * direct * vMore.z;
        float lamp = 0.0;
        // Close to the road the picture of the light knows the shadows of trees, posts and vehicles.
        float near = 1.0 - smoothstep(uRoad.z - 8.0, uRoad.z - 2.0, abs(vRoad.y));
        if (near > 0.0) {
          vec3 f = fallen(vRoad, dFdx(vRoad), dFdy(vRoad), vP, lamp);
          // It was taken of this very ground, slopes and all.
          l = mix(l, f, near);
        }
        gl_FragColor = film(haze(lit(c, l, lamp), vP));
      }`,
  });
}
