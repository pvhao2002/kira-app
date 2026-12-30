import { CustomBlending, DoubleSide, FrontSide, OneFactor, ShaderMaterial, Vector2, Vector4, ZeroFactor, type Texture } from 'three';
import type { Paving } from '../art/load';
import { AIR, linear, type Air } from './air';

/** Houses and landmarks: their picture, lit by how much sun and sky reaches each spot. `near`: a sharper picture of the ground floors, for somebody on foot. */
export function houses(air: Air, map: Texture, night: boolean, near: Texture | null = null): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { ...air, map: { value: map }, ...(near ? { uNear: { value: near } } : {}) },
    defines: { ...(night ? { NIGHT: 1 } : {}), ...(near ? { NEAR: 1 } : {}) },
    vertexShader: /* glsl */ `
      attribute vec4 light; attribute vec3 tint;
      #ifdef NEAR
        // Where the spot is in that picture, and how far below its upper edge: 1 at the foot of the house, below 0 where there is none.
        attribute vec3 near; varying vec3 vNear;
      #endif
      varying vec2 vUv; varying vec3 vN, vP, vTint; varying vec2 vLight;
      void main() {
        vUv = uv; vN = normal; vTint = tint; vLight = light.xy;
        #ifdef NEAR
          vNear = near;
        #endif
        vec4 w = modelMatrix * vec4(position, 1.0);
        vP = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      ${AIR}
      uniform sampler2D map;
      #ifdef NEAR
        uniform sampler2D uNear; varying vec3 vNear;
      #endif
      varying vec2 vUv; varying vec3 vN, vP, vTint; varying vec2 vLight;
      void main() {
        vec4 t = texture2D(map, vUv);
        #ifdef NEAR
          vec2 g1 = dFdx(vNear.xy), g2 = dFdy(vNear.xy);
          if (vNear.z > 0.001) t = mix(t, textureGrad(uNear, vNear.xy, g1, g2), smoothstep(0.001, 0.03, vNear.z));
        #endif
        vec3 n = normalize(vN);
        #ifdef NIGHT
          // The picture was taken at night: it is the light itself.
          vec3 c = t.rgb * vTint * (1.0 + 4.0 * t.a) * 1.15;
        #else
          float glass = clamp((0.42 - t.a) / 0.30, 0.0, 1.0);
          float open = clamp((t.a - 0.45) / 0.55, 0.0, 1.0);
          float sun = max(dot(n, uSun), 0.0) * open * vLight.x;
          vec3 c = t.rgb * vTint * (uSky * (0.25 + 0.75 * vLight.y) + uSunCol * (sun + 0.05 * vLight.y));
          vec3 v = normalize(cameraPosition - vP);
          float f = 0.05 + 0.80 * pow(1.0 - max(dot(n, v), 0.0), 4.0);
          vec3 r = reflect(-v, n);
          r.y = abs(r.y) + 0.03;
          c = mix(c, dome(normalize(r), 3.0) * (0.35 + 0.65 * vLight.y), glass * f);
        #endif
        gl_FragColor = film(haze(c, vP));
      }`,
  });
}

/** Furniture, trunks, wires, and everybody in the rush hour: one colour per corner. */
/** `afoot`: for somebody who stands next to it: trunks have bark (`light.w`), everything else is worn a little. */
export function solids(air: Air, night: boolean, afoot = false): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { ...air },
    defines: { ...(night ? { NIGHT: 1 } : {}), ...(afoot ? { AFOOT: 1 } : {}) },
    vertexShader: /* glsl */ `
      ${AIR}
      attribute vec4 paint; attribute vec4 light;
      varying vec3 vC, vP;
      #ifdef AFOOT
        varying vec4 vRind;
      #endif
      void main() {
        #ifdef USE_INSTANCING
          vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
          vec3 facing = mat3(instanceMatrix) * normal;
          vec3 a = paint.rgb * mix(vec3(1.0), instanceColor, step(0.5, paint.a));
        #else
          vec4 w = modelMatrix * vec4(position, 1.0);
          vec3 facing = normal;
          vec3 a = paint.rgb;
        #endif
        vP = w.xyz;
        #ifdef AFOOT
          vRind = vec4(facing, light.w);
        #endif
        a *= a;
        vec3 sky = uSky * (0.42 + 0.58 * (facing.y * 0.5 + 0.5)) * light.y;
        #ifdef NIGHT
          // Shop windows and lamps from all sides.
          sky += vec3(0.42, 0.30, 0.24) * light.y;
        #endif
        vC = a * (sky + uSunCol * max(dot(facing, uSun), 0.0) * light.x * (0.4 + 0.6 * light.y));
        #ifdef NIGHT
          // Round lanterns are brightest in the middle.
          vC = mix(vC, a * (1.6 + 4.6 * max(dot(facing, normalize(cameraPosition - w.xyz)), 0.0)), light.z);
        #else
          vC = mix(vC, a * uSky * 1.2, light.z);
        #endif
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      ${AIR}
      varying vec3 vC, vP;
      #ifdef AFOOT
        varying vec4 vRind;
        float chance(vec3 p) { p = fract(p * vec3(0.1031, 0.1130, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
        float grain(vec3 p) {
          vec3 i = floor(p), f = fract(p);
          f *= f * (3.0 - 2.0 * f);
          return mix(mix(mix(chance(i), chance(i + vec3(1, 0, 0)), f.x), mix(chance(i + vec3(0, 1, 0)), chance(i + vec3(1, 1, 0)), f.x), f.y),
                     mix(mix(chance(i + vec3(0, 0, 1)), chance(i + vec3(1, 0, 1)), f.x), mix(chance(i + vec3(0, 1, 1)), chance(i + vec3(1, 1, 1)), f.x), f.y), f.z);
        }
        // Cracks run up the trunk, plates lie between them.
        float rind(vec3 p) {
          float bend = grain(vec3(p.x, p.y * 0.5, p.z) * 1.7);
          float crack = abs(grain(vec3(p.x * 2.1 + bend, p.y * 0.55, p.z * 2.1 + bend)) - 0.5) * 2.0;
          return smoothstep(0.0, 0.45, crack) * 0.7 + 0.3 * grain(vec3(p.x * 5.0, p.y * 3.0, p.z * 5.0));
        }
      #endif
      void main() {
        vec3 c = vC;
        #ifdef AFOOT
          float far = distance(cameraPosition, vP);
          float close = 1.0 - smoothstep(9.0, 26.0, far);
          if (close > 0.0) {
            if (vRind.w > 0.5) {
              vec3 n = normalize(vRind.xyz);
              vec3 at = vec3(vP.x * 8.5, vP.y * 5.0, vP.z * 8.5);
              float h = rind(at);
              // The side of a plate that looks to the light.
              float lit = h - rind(at + vec3(n.z, 0.6, -n.x) * 0.16);
              c *= mix(1.0, 0.5 + 0.72 * h + 0.9 * lit, close);
              // Lichen, and green where it is damp.
              c = mix(c, dot(c, vec3(0.4)) * vec3(0.92, 1.04, 0.74), close * smoothstep(0.5, 0.8, grain(at * vec3(0.8, 0.3, 0.8) + 9.0)) * 0.5);
            } else {
              float fine = grain(vP * 46.0) * 0.5 + grain(vP * 7.0) * 0.5;
              c *= mix(1.0, 0.86 + 0.26 * fine, close * (1.0 - smoothstep(4.0, 12.0, far) * 0.5));
            }
          }
        #endif
        gl_FragColor = film(haze(c, vP));
      }`,
  });
}

/** Leaves and crowd barriers: pictures cut out by their alpha. */
export function cutouts(air: Air, map: Texture, night: boolean, smooth: boolean): ShaderMaterial {
  const m = new ShaderMaterial({
    uniforms: { ...air, map: { value: map }, uTime: { value: 0 }, uTexels: { value: (map.image as ImageBitmap).height } },
    defines: { ...(night ? { NIGHT: 1 } : {}), ...(smooth ? { SMOOTH: 1 } : {}) },
    side: DoubleSide,
    vertexShader: /* glsl */ `
      ${AIR}
      attribute vec4 light; attribute vec4 paint; uniform float uTime;
      varying vec2 vUv; varying vec3 vC, vP, vBack; varying float vSway, vDry;
      void main() {
        vUv = uv; vDry = paint.a;
        vec4 w = modelMatrix * vec4(position, 1.0);
        float sway = light.z;
        w.xz += sway * 0.10 * vec2(sin(uTime * 1.3 + w.x * 0.35 + w.z * 0.2), cos(uTime * 1.1 + w.z * 0.4)) + sway * 0.03 * sin(uTime * 4.7 + w.y * 3.0 + w.x);
        vP = w.xyz;
        float wrap = dot(normal, uSun) * 0.5 + 0.5;
        vec3 sky = uSky * (0.55 + 0.45 * normal.y) * light.y;
        #ifdef NIGHT
          sky += vec3(0.48, 0.34, 0.28) * light.y;
        #endif
        vSway = sway;
        vC = paint.rgb * mix(2.0, 1.25, sway) * (sky + uSunCol * light.x * mix(max(dot(normal, uSun), 0.25), wrap * wrap, sway) * (0.35 + 0.65 * light.y));
        // Leaves between you and the sun light up.
        vBack = paint.rgb * uSunCol * light.x * sway * light.y * 0.75;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      ${AIR}
      uniform sampler2D map; uniform float uTexels;
      varying vec2 vUv; varying vec3 vC, vP, vBack; varying float vSway, vDry;
      void main() {
        vec4 t = texture2D(map, vUv);
        t.rgb = mix(t.rgb, vec3(dot(t.rgb, vec3(0.30, 0.60, 0.10))), vDry);
        // Far away the average alpha drops below the cut; lift it so that crowns stay full.
        vec2 g = fwidth(vUv) * vec2(2.0, 1.0) * uTexels;
        float a = t.a * (1.0 + mix(0.10, 0.30, vSway) * max(0.0, log2(max(max(g.x, g.y), 1.0))));
        #ifdef SMOOTH
          a = clamp((a - 0.5) / max(fwidth(a), 0.0001) + 0.5, 0.0, 1.0);
          if (a < 0.05) discard;
        #else
          if (a < 0.5) discard;
          a = 1.0;
        #endif
        float back = pow(max(dot(normalize(vP - cameraPosition), uSun), 0.0), 5.0);
        gl_FragColor = vec4(film(haze(t.rgb * (vC + vBack * back * 2.2), vP)).rgb, a);
      }`,
  });
  return smooth ? softEdges(m) : m;
}

/** Edges between two pixels, by the samples of the antialiasing. */
export function softEdges(m: ShaderMaterial): ShaderMaterial {
  m.alphaToCoverage = true;
  // The alpha is for the edges only: written into the picture it would let the page behind shine through.
  m.blending = CustomBlending;
  m.blendSrc = OneFactor;
  m.blendDst = ZeroFactor;
  m.blendSrcAlpha = m.blendDstAlpha = OneFactor;
  return m;
}

const PADS = 4;

/** Shared by everything that lies flat on the ground: the baked light there, with what the vehicles add and take away. */
export const FALLEN = /* glsl */ `
/** road: metres along and to the right; dx, dy: how it changes from pixel to pixel. lamp: how bright the headlights are there. */
vec3 fallen(vec2 road, vec2 dx, vec2 dy, vec3 p, out float lamp) {
  // The picture of the light is cut into rows, so its scale has to be told.
  vec2 k = vec2(uRoad.y / uRoad.x, -0.5 / uRoad.z / uRoad.y);
  vec3 l = textureGrad(uLight, lightAt(road), dx * k, dy * k).rgb;
  l = l * l * uRoad.w;
  // No sun, no shadows but the soft ones under trees and eaves.
  l = mix(l, min(l, uSky * 0.88), uRain.w);
  #ifdef NIGHT
    vec3 shade = l * 0.55;
  #else
    vec3 shade = min(l, uSky * 0.80);
  #endif
  lamp = 0.0;
  vec2 mu = (p.xz - uMaskAt.xy) * uMaskAt.z;
  if (max(abs(mu.x), abs(mu.y)) < 0.5) {
    vec2 uv = mu + 0.5;
    #ifdef FINE
      float o = 0.0011;
      vec4 m = (textureLod(uMask, uv + vec2(o, o * 0.4), 0.0) + textureLod(uMask, uv + vec2(-o * 0.4, o), 0.0) + textureLod(uMask, uv + vec2(-o, -o * 0.4), 0.0) + textureLod(uMask, uv + vec2(o * 0.4, -o), 0.0)) * 0.25;
    #else
      vec4 m = textureLod(uMask, uv, 0.0);
    #endif
    l = mix(l, shade, m.r) * (1.0 - 0.78 * m.g);
    lamp = m.b;
  }
  return l;
}
/** Headlights on something that is c in the light l. */
vec3 lit(vec3 c, vec3 l, float lamp) {
  return c + vec3(1.0, 0.93, 0.80) * lamp * (vec3(0.05) + c / max(dot(l, vec3(0.333)), 0.05)) * 0.9;
}
/** At night the road is a dull mirror. r: which way is reflected; f: how much. */
float gloss(float up) { return 0.05 + 0.75 * pow(1.0 - up, 4.0); }
`;

/** Repeating pictures of what the ground is made of. */
export interface Surfaces {
  asphalt: Texture;
  paving: Texture;
  land: Texture;
  /** Smooth noise: broad blotches, middling ones, streaks along the road. */
  wear: Texture;
}

/** Metres of a slab across and along the pavement, how much every other row is shifted, whether some are red. Bricks have no numbers here. */
const SLABS: Record<Paving, [number, number, number, number]> = { da: [0.6, 0.3, 0.5, 0], terrazzo: [0.4, 0.4, 0, 1], gach: [0, 0, 0, 0] };

/** How the lines on a stretch of road are told to the shader: hundreds in `way.w`; the rest is metres to the nearest crossing, 50 at most. */
export const PAINTED = { bare: 0, two: 100, pass: 100, one: 200, fast: 200 };
export const FAR_FROM_CROSSING = 50;
/** Where both ways are on one road: from half this width on, each has two lanes, and three. A road that is exactly so wide would flicker. */
export const LANES = [7.4, 10.9] as const;

/** Road, kerbs, pavement and land: small pictures repeated, wear and painted lines worked out on the spot, light from the baked picture. */
export function ground(air: Air, made: Surfaces, look: { tint: number; night: boolean; litter: boolean; fine: boolean; paving: Paving; rain: boolean; afoot?: boolean }): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: {
      ...air, asphalt: { value: made.asphalt }, paving: { value: made.paving }, land: { value: made.land }, wear: { value: made.wear }, uSlab: { value: new Vector4(...SLABS[look.paving]) },
      uTint: { value: linear(look.tint).divideScalar(0.28) }, uTime: { value: 0 }, uPave: { value: 7 }, uEnds: { value: new Vector2() },
      uPads: { value: Array.from({ length: PADS }, () => new Vector4(-1e4, 0, 0, 0)) },
    },
    defines: { ...(look.night ? { NIGHT: 1 } : {}), ...(look.litter ? { LITTER: 1 } : {}), ...(look.fine ? { FINE: 1 } : {}), ...(look.rain ? { RAIN: 1 } : {}), ...(look.afoot ? { AFOOT: 1 } : {}) },
    vertexShader: /* glsl */ `
      attribute vec4 road; attribute vec4 way;
      varying vec4 vRoad; varying vec3 vP, vN; varying vec4 vWay;
      void main() {
        vRoad = road; vWay = way; vN = normal;
        vec4 w = modelMatrix * vec4(position, 1.0);
        vP = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      ${AIR}
      ${FALLEN}
      uniform sampler2D asphalt, paving, land, wear; uniform vec3 uTint; uniform float uTime, uPave; uniform vec2 uEnds; uniform vec4 uSlab, uPads[${PADS}];
      // road: metres along, metres to the right, half width, what it is (0 road, 1 kerb stone, 2 pavement, 3 to 3.9 bare to grown land behind)
      // way: direction; on the road how sharp the bend is, beside it whether that is asphalt (1 in a side street, 2 behind the pavement); lines and crossings
      varying vec4 vRoad; varying vec3 vP, vN; varying vec4 vWay;
      float band(float x, float w, float e) { return 1.0 - smoothstep(w - e, w + e, abs(x)); }
      /** A thin joint at every so many metres, gone before it could flicker. */
      float joint(float x, float every, float w, float e) { return band(mod(x, every) - every * 0.5, w, e) / (1.0 + e * 30.0); }
      float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main() {
        float s = vRoad.x, d = vRoad.y, hw = vRoad.z, kind = vRoad.w, a = abs(d);
        vec2 dx = dFdx(vRoad.xy), dy = dFdy(vRoad.xy);
        vec2 e = (abs(dx) + abs(dy)) * 0.75 + 0.004;
        vec3 w = texture2D(wear, vRoad.yx / 37.0).rgb;
        float lamp;
        vec3 l = fallen(vRoad.xy, dx, dy, vP, lamp);

        vec3 c; float wet = 0.0, g = 1.0; vec3 shine = vec3(0.0);
        if (kind < 0.5) {
          vec3 t = textureGrad(asphalt, vRoad.yx / 3.3, dx.yx / 3.3, dy.yx / 3.3).rgb;
          t = mix(vec3(0.118), t, 0.82);
          g = dot(t, vec3(2.82)); // stones: 1 on average
          float style = floor(vWay.w / 100.0 + 0.001), cross = vWay.w - style * 100.0;
          // Lanes, by the same rule as lanesOn in roadmarks.ts: their width, and where this spot is counted in lanes.
          float n = hw < ${LANES[0]} ? 1.0 : hw < ${LANES[1]} ? 2.0 : 3.0, lw = hw / n, u = a / lw;
          if (style > 1.5) { n = max(2.0, floor((hw - 0.55) / 1.8 + 0.5)); lw = 2.0 * (hw - 0.55) / n; u = (d + hw - 0.55) / lw; }
          float line = floor(u + 0.5), off = (u - line) * lw, mid = abs(fract(u) - 0.5) * lw;
          // Laid strip by strip and mended piece by piece: every stretch has its own grey, with a joint between them.
          float strip = floor(u) + step(d, 0.0) * 7.0, at = s / 83.0 + strip * 0.37;
          c = t * (0.84 + 0.24 * hash(vec2(strip, floor(at)))) * (0.78 + 0.44 * w.r) * (0.88 + 0.24 * w.b);
          c *= 1.0 - 0.45 * (band(off - 0.24, 0.012, e.y) / (1.0 + e.y * 20.0) + band((fract(at) - 0.5) * 83.0, 0.014, e.x) / (1.0 + e.x * 20.0));
          // Tyres polish two tracks a lane, engines drip between them.
          c *= 1.0 + 0.11 * band(mid - 0.80, 0.24, 0.24) - 0.17 * band(mid, 0.22, 0.34) * smoothstep(0.25, 0.65, w.g);
          // Dust drifts to the sides, where nobody drives.
          float dust = smoothstep(hw - 1.9, hw + 0.2, a) * (0.25 + 0.65 * w.g);
          c = mix(c, vec3(0.190, 0.165, 0.128) * (0.62 + 0.38 * g), dust * 0.55);

          // Paint: yellow middle line or white lanes, white edges, all of it ending before a crossing.
          float worn = clamp(1.22 - 0.40 * max(g - 1.05, 0.0) - 1.9 * max(w.g - 0.54, 0.0) - 0.5 * max(w.b - 0.6, 0.0), 0.0, 1.0);
          float run = smoothstep(3.4 - e.x, 3.4 + e.x, cross) * step(0.5, style);
          float white = band(a - (hw - 0.55), 0.07, e.y) * run;
          float lane = band(off, 0.065, e.y) * step(0.5, line) * step(line, n - 0.5) * smoothstep(0.0, e.x, 3.0 - mod(s, 7.5)) * run;
          float yellow = band(a - 0.13, 0.055, e.y) * run;
          if (style > 1.5) { yellow = white * step(d, 0.0); white *= step(0.0, d); }
          // Metres beyond the start line; behind the line of a loop the lap before ends.
          float lap = s - uEnds.x;
          lap = lap > uRoad.x * 0.5 ? lap - uRoad.x : lap;
          float home = s - uEnds.y;
          home = abs(home) < abs(lap) ? home : lap;
          float grid = band(lap + 3.1, 0.10, e.x) * step(abs(mod(d + 1.35, 2.7) - 1.35), 1.0) * step(a, 10.8);
          float near0 = step(abs(lap), 9.0);
          white = max(max(white, lane) * (1.0 - near0 * step(a, hw - 1.0)), grid);
          yellow *= 1.0 - near0;
          c = mix(c, vec3(0.58, 0.58, 0.555) * (0.86 + 0.14 * g), white * worn * 0.94);
          c = mix(c, vec3(0.56, 0.35, 0.045) * (0.86 + 0.14 * g), yellow * worn * 0.94);
          float check = band(home - 0.6, 0.8, e.x);
          vec2 q = vec2(floor(home / 0.4), floor(d / 0.4));
          c = mix(c, mod(q.x + q.y, 2.0) < 0.5 ? vec3(0.62) : vec3(0.025), check * 0.95);
          // Red and white along the kerbs of the bends, black from tyres.
          float kerb = smoothstep(0.010, 0.013, vWay.z) * band(a - (hw - 0.30), 0.32, e.y);
          c = mix(c, (mod(floor(s / 0.9), 2.0) < 0.5 ? vec3(0.42, 0.040, 0.030) : vec3(0.52, 0.51, 0.48)) * (0.80 + 0.20 * g) * (0.65 + 0.7 * w.g), kerb * (0.55 + 0.45 * worn));
          // The gutter: concrete, darker towards the kerb.
          vec3 trough = vec3(0.225, 0.215, 0.195) * (0.80 + 0.20 * g) * (0.70 + 0.60 * w.g) * (1.0 - 0.6 * joint(s, 2.0, 0.010, e.x));
          c = mix(c, trough, smoothstep(hw + 0.02 - e.y, hw + 0.02 + e.y, a)) * (1.0 - 0.45 * smoothstep(hw + 0.16, hw + 0.42, a));
          for (int i = 0; i < ${PADS}; i++) {
            vec4 p = uPads[i];
            vec2 v = vec2(s - p.x, d - p.y) / p.wz;
            if (max(abs(v.x), abs(v.y)) < 1.0) {
              float k = fract(v.x * 1.5 - abs(v.y) * 0.75 - uTime * 1.6);
              float on = smoothstep(0.0, 0.08, k) * smoothstep(0.55, 0.45, k);
              float rim = smoothstep(0.90, 0.95, max(abs(v.x), abs(v.y)));
              c = mix(c, vec3(0.02, 0.05, 0.09), 0.75);
              shine += vec3(0.05, 0.75, 1.5) * max(on, rim) * (0.8 + 0.4 * smoothstep(1.0, 0.0, abs(v.x)));
            }
          }
          wet = 1.0;
        } else if (kind < 1.5) {
          c = vec3(0.330, 0.320, 0.295) * (0.72 + 0.50 * w.g) * (1.0 - 0.75 * joint(s, 1.0, 0.007, e.x)) * (vN.y > 0.5 ? 1.0 : 0.74);
        } else if (kind < 2.5) {
          vec3 t = textureGrad(paving, vRoad.yx / 2.4, dx.yx / 2.4, dy.yx / 2.4).rgb;
          float close = exp(-max(e.x, e.y) * 5.0); // single slabs can be told apart
          if (uSlab.x > 0.0) {
            float row = floor(s / uSlab.y);
            vec2 id = vec2(floor(d / uSlab.x + uSlab.z * (1.0 - mod(row, 2.0))), row);
            float red = max(step(mod(id.x, 5.0), 0.5), step(mod(id.y, 5.0), 0.5));
            t *= (1.0 + 0.26 * (hash(id) - 0.5) * close) * mix(vec3(1.0), vec3(1.32, 0.56, 0.42), uSlab.w * mix(0.36, red, close));
          }
          float b = a - hw - 0.64; // metres from the kerb stone
          c = t * uTint * (0.76 + 0.48 * w.r) * (0.88 + 0.24 * w.g) * (1.0 - 0.24 * smoothstep(0.30 + e.y, 0.30 - e.y, b)) * (1.0 - 0.30 * smoothstep(uPave - 1.4, uPave + 0.3, a - hw));
          // Ribbed yellow slabs that lead the blind.
          float rib = mix(0.5, 0.5 + 0.5 * cos((b - 1.62) * 83.8), close * close);
          c = mix(c, vec3(0.46, 0.30, 0.050) * (0.70 + 0.45 * rib) * (0.66 + 0.68 * w.g) * (1.0 - 0.5 * joint(s, 0.3, 0.004, e.x)), band(b - 1.62, 0.15, e.y) * step(5.5, uPave) * 0.92);
        } else {
          float green = (kind - 3.0) / 0.9;
          c = uTint * 0.154 * (0.8 + 0.4 * w.r);
          #ifdef AFOOT
            // Somebody stands on it: a yard of concrete slabs, stained and mended, instead of one colour.
            vec2 q = vRoad.xy / vec2(1.6, 1.2);
            float one = hash(floor(q)), sharp_ = exp(-max(e.x, e.y) * 4.0);
            vec3 t0 = textureGrad(paving, vRoad.xy / 3.1, dx / 3.1, dy / 3.1).rgb;
            c = mix(c, uTint * dot(t0, vec3(0.35)) * (0.72 + 0.5 * w.r) * (0.80 + 0.4 * w.g) * (1.0 + 0.24 * (one - 0.5) * sharp_), 0.85);
            c *= 1.0 - 0.55 * max(joint(vRoad.x, 1.6, 0.009, e.x), joint(vRoad.y, 1.2, 0.009, e.y));
            c *= 1.0 - 0.22 * smoothstep(0.55, 0.72, w.g) * smoothstep(0.4, 0.6, w.b);
          #endif
          if (green > 0.02) {
            vec3 t = textureGrad(land, vRoad.xy / 4.0, dx / 4.0, dy / 4.0).rgb;
            float grown = smoothstep(0.40, 0.62, green + (w.g - 0.5) * 0.9 + (w.r - 0.5) * 0.6);
            c = mix(vec3(0.150, 0.116, 0.080) * (0.70 + 0.60 * w.g), t * (0.74 + 0.52 * w.r), grown);
          }
        }
        if (kind > 0.5) {
          // Side streets, and what else is laid with asphalt: patched, dusty, with no lines.
          float street = smoothstep(0.42, 0.58, vWay.z), beyond = smoothstep(1.0, 2.0, vWay.z);
          if (street > 0.0) {
            vec3 t = textureGrad(asphalt, vRoad.yx / 3.3, dx.yx / 3.3, dy.yx / 3.3).rgb;
            float old = dot(t, vec3(2.82));
            t = mix(vec3(0.118), t, 0.82) * (0.70 + 0.52 * w.r) * (0.86 + 0.28 * w.g);
            c = mix(c, mix(t, vec3(0.190, 0.165, 0.128) * (0.62 + 0.38 * old), 0.10 + 0.55 * smoothstep(0.42, 0.75, w.g)), street);
            g = mix(g, old, street);
            wet = street;
          }
          // The picture of the light ends some way behind the pavement. Houses go on along a side street; everything else lies open.
          float open = smoothstep(uRoad.z - 6.0, uRoad.z - 1.0, a) * (1.0 - street * (1.0 - beyond));
          l = mix(l, uSky * 0.78 + uSunCol * max(uSun.y, 0.0) * (0.42 + 0.60 * w.r), open);
        }
        #ifdef LITTER
          vec2 cell = vRoad.xy / 0.34;
          vec2 id = floor(cell);
          float h = hash(id);
          vec2 o2 = fract(cell) - 0.5 - (vec2(fract(h * 17.0), fract(h * 31.0)) - 0.5) * 0.5;
          float turn = h * 40.0;
          o2 = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * o2;
          float lie = smoothstep(0.35, 1.0, a / hw) * 0.42 + 0.03;
          float leaf = step(1.0 - lie, fract(h * 7.0)) * smoothstep(0.05, 0.0, length(o2 * vec2(1.0, 2.1)) - 0.16);
          c = mix(c, mix(vec3(0.50, 0.27, 0.03), vec3(0.34, 0.12, 0.02), fract(h * 3.0)), leaf * exp(-e.x * 12.0));
        #endif
        #ifdef RAIN
          // Wet stone is darker. Water stands where the road has sunk and along the gutter.
          float soak = kind < 2.5 ? 1.0 : 0.5;
          float pool = soak * smoothstep(0.50, 0.68, w.r * 0.75 + w.g * 0.25 + 0.16 * smoothstep(hw - 1.6, hw + 0.2, a) * step(kind, 0.5));
          c *= mix(1.0, 0.62 - 0.14 * pool, soak);
          wet = soak;
        #endif
        c *= l;

        #ifdef FINE
        vec3 v = normalize(cameraPosition - vP);
        vec3 n = normalize(vN + vec3(g - 1.0, 0.0, w.g - 0.5) * 0.012 * wet);
        float up = max(dot(n, v), 0.0);
        vec3 r = reflect(-v, n);
        #ifdef RAIN
          // Rings of falling drops, where one can still see them.
          float near_ = exp(-length(cameraPosition - vP) * 0.09);
          if (near_ > 0.05 && kind < 2.5) {
            vec2 cell = vRoad.xy / 0.42, id = floor(cell);
            float h = hash(id), age = fract(uTime * 1.7 + h * 7.0);
            vec2 o2 = fract(cell) - 0.5 - (vec2(fract(h * 17.0), fract(h * 31.0)) - 0.5) * 0.4;
            float far_ = length(o2), ring = sin((far_ - age * 0.34) * 60.0) * band(far_ - age * 0.34, 0.03, 0.05) * (1.0 - age);
            r += vec3(o2.x, 0.0, o2.y) / max(far_, 0.05) * ring * 0.55 * near_ * (0.35 + 0.65 * pool);
          }
        #endif
        r.y = max(r.y, 0.01);
        vec3 at = vec3(s, d, 0.05);
        r = normalize(r);
        // Behind the houses there are none to mirror.
        bool between = a < hw + uPave;
        #if defined(RAIN)
          float film_ = mix(0.5, 1.0, pool), f = mix(0.03 + 0.80 * pow(1.0 - up, 4.0), 0.06 + 0.92 * pow(1.0 - up, 3.0), pool) * soak;
          float blur = mix(3.0 + 0.6 * g, 0.7, pool);
          c = c * (1.0 - f * film_) + (between ? street(r, at, vWay.xy, hw + uPave, blur) : dome(r, blur)) * f;
        #elif defined(NIGHT)
          float f = gloss(up) * wet * mix(0.55, 1.1, smoothstep(0.35, 0.65, w.r));
          c = c * (1.0 - f * 0.5) + (between ? street(r, at, vWay.xy, hw + uPave, 2.2 + 0.6 * g) : dome(r, 3.5)) * f;
        #else
          float f = 0.20 * pow(1.0 - up, 5.0) * (0.35 + 0.65 * wet);
          c = c * (1.0 - f) + (between ? street(r, at, vWay.xy, hw + uPave, 3.5) : dome(r, 3.5)) * f;
          // The low sun glints on worn asphalt.
          float lit_ = clamp((dot(l, vec3(0.333)) - dot(uSky, vec3(0.30))) / max(dot(uSunCol, vec3(0.333)) * max(uSun.y, 0.05), 0.01), 0.0, 1.0);
          c += uSunCol * pow(max(dot(n, normalize(uSun + v)), 0.0), 70.0) * 0.15 * wet * lit_ * (0.35 + 0.65 * g);
        #endif
        #elif defined(RAIN)
          c = mix(c, uFog * 0.8, 0.45 * soak * pow(1.0 - max(normalize(cameraPosition - vP).y, 0.0), 4.0));
        #endif
        gl_FragColor = film(haze(lit(c, l, lamp) + shine, vP));
      }`,
  });
}

/** What lies on road and pavement, drawn over them: painted marks, iron, patches, stains, leaves, soft shadows. */
export function roadmarks(air: Air, map: Texture, look: { night: boolean; fine: boolean; rain: boolean }): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { ...air, map: { value: map } },
    defines: { ...(look.night ? { NIGHT: 1 } : {}), ...(look.fine ? { FINE: 1 } : {}), ...(look.rain ? { RAIN: 1 } : {}) },
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    vertexShader: /* glsl */ `
      attribute vec2 road; attribute vec4 paint;
      varying vec2 vUv, vRoad; varying vec3 vP; varying vec4 vPaint;
      void main() {
        vUv = uv; vRoad = road; vPaint = vec4(paint.rgb * paint.rgb, paint.a);
        vec4 w = modelMatrix * vec4(position, 1.0);
        vP = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      ${AIR}
      ${FALLEN}
      uniform sampler2D map;
      varying vec2 vUv, vRoad; varying vec3 vP; varying vec4 vPaint;
      void main() {
        vec4 t = texture2D(map, vUv);
        float lamp;
        vec3 l = fallen(vRoad, dFdx(vRoad), dFdy(vRoad), vP, lamp);
        vec3 c = lit(t.rgb * vPaint.rgb * l, l, lamp);
        vec3 v = cameraPosition - vP;
        float far = length(v), a = t.a * vPaint.a * (1.0 - smoothstep(130.0, 185.0, far));
        #ifdef RAIN
          // The same water lies over all of it.
          c *= 0.72;
          a *= 0.62 * (1.0 - 0.85 * pow(1.0 - max(v.y / far, 0.0), 3.0));
        #elif defined(NIGHT) && defined(FINE)
          // Under the wet film of the road: what it mirrors stays visible.
          a *= 1.0 - 0.7 * gloss(max(v.y / far, 0.0));
        #endif
        gl_FragColor = vec4(film(haze(c, vP)).rgb, a);
      }`,
  });
}

/** Lakes and rivers, each in its own colour: `tone` of every corner. */
export function water(air: Air): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { ...air, uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute vec3 tone;
      varying vec3 vP, vTone;
      void main() { vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; vTone = tone; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      ${AIR}
      uniform float uTime; varying vec3 vP, vTone;
      vec2 wave(vec2 p, vec2 k, float w, float a) { return k * a * cos(dot(p, k) + uTime * w); }
      void main() {
        vec3 v = cameraPosition - vP;
        float dist = length(v); v /= dist;
        vec2 p = vP.xz;
        vec2 g = wave(p, vec2(0.9, 0.5), 1.1, 0.016) + wave(p, vec2(-0.6, 1.2), 1.4, 0.013) + wave(p, vec2(2.3, -1.4), 2.1, 0.007) + wave(p, vec2(-1.9, -2.7), 2.6, 0.006)
               + wave(p + g_(p), vec2(5.1, 3.7), 3.6, 0.0032) + wave(p, vec2(-4.3, 6.1), 4.1, 0.0028);
        g *= exp(-dist * 0.006) * 1.6;
        vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
        // Waves lean to and fro: seen from afar water mirrors less than a pane does, and more of what is higher up.
        float flat_ = max(dot(n, v), 0.0);
        float f = 0.03 + 0.97 * pow(max(1.0 - sqrt(flat_ * flat_ + 0.028), 0.0), 5.0);
        vec3 r = reflect(-v, n);
        r.y = abs(r.y) + 0.01 + 0.26 * smoothstep(0.0, 160.0, dist);
        r = normalize(r);
        // The far bank stands in the water before the sky does.
        vec3 sky = dome(r, 1.5);
        vec3 bank = mix(uFog * 0.55, vTone, 0.35);
        sky = mix(bank, sky, smoothstep(0.02, 0.11, r.y));
        vec3 c = vTone * (uSky + uSunCol * max(uSun.y, 0.1) * 0.7);
        c = mix(c, sky, f);
        float s = max(dot(r, uSun), 0.0);
        c += uSunCol * (pow(s, 900.0) * 3.0 + pow(s, 90.0) * 0.12);
        gl_FragColor = film(haze(c, vP));
      }`.replace('vec2 wave(', 'vec2 g_(vec2 p) { return 0.35 * vec2(sin(p.y * 0.7 + uTime * 0.4), cos(p.x * 0.6)); }\n      vec2 wave('),
  });
}

/** `bank`: something stands on the horizon, which the haze must not hide. */
export function heaven(air: Air, bank: boolean): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { ...air }, side: FrontSide, depthWrite: false, depthTest: true,
    vertexShader: /* glsl */ `
      varying vec3 vD;
      void main() {
        // A triangle over the whole screen, as far away as it gets.
        vec4 p = vec4(position.xy, 1.0, 1.0);
        vec4 v = inverse(projectionMatrix) * p;
        vD = transpose(mat3(viewMatrix)) * v.xyz;
        gl_Position = p;
      }`,
    fragmentShader: /* glsl */ `
      ${AIR}
      varying vec3 vD;
      void main() {
        vec3 d = normalize(vD);
        vec3 c = dome(d, 0.0);
        float s = max(dot(d, uSun), 0.0);
        c += uSunCol * smoothstep(0.99985, 0.99995, s) * 6.0;
        // The haze over the street reaches into the lowest part of the sky.
        c = mix(uFog + uGlow * pow(s, 6.0), c, smoothstep(-0.005, ${bank ? '0.016' : '0.10'}, d.y));
        gl_FragColor = film(c);
      }`,
  });
}
