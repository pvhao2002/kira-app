import { CustomBlending, DoubleSide, Matrix4, OneFactor, ShaderMaterial, Vector2, Vector3, Vector4, ZeroFactor, type Texture } from 'three';
import type { Who } from '../art/load';
import type { PeopleHead } from '../art/motion';
import type { Look } from '../shop/catalog';
import { AIR, linear, type Air } from './air';
import { tallOf } from './taste';
import { dressOf, JOINED, PLACE, riderOf } from './vehicle';

/** What a corner is made of. The numbers are the ones of `KINDS` in `art/figures.py`. */
export const KIND = { SKIN: 0, CLOTH: 1, JACKET: 2, HAIR: 3, EYE: 4, LEATHER: 5, METAL: 6, TROUSERS: 7, LASH: 8, GEAR: 9, LOCK: 10 };

/** The lights behind people, to the left and to the right of the picture: embers, neon, morning sun, lanterns. They belong to the person, not to the jacket. */
const EDGE: Record<Who, readonly [left: number, right: number]> = {
  nam: [0xff6a1c, 0xc23a78], nu: [0x2f7bff, 0x9a45f5], khoa: [0xffb347, 0x3fb8c8], akari: [0xe0402c, 0x4a5fd0],
  nem: [0xff8fa8, 0xffc27a], singer: [0xd0246a, 0x6a5cff], bather: [0x28b4e8, 0xffa04a], model: [0x19c2b0, 0xff7f9c], chair: [0xc9d4e6, 0x5f86ff], red: [0xff2e38, 0xff9a3c], japan: [0x3fc6ff, 0xe05cff],
};

/** Joints and colours of one person. */
export class PersonUniforms {
  readonly parts: Matrix4[];
  readonly jacket = new Vector4(1, 1, 1, 0);
  readonly edge = [new Vector3(), new Vector3()] as const;
  /** How far the left and the right eye are closed, 0 to 1. */
  readonly shut = new Vector2();
  /** Compared with the figure in the file. */
  tall = 1;

  constructor(joints: number, readonly head: Pick<PeopleHead, 'eye' | 'lid'>) {
    this.parts = Array.from({ length: joints }, () => new Matrix4());
  }

  wear(look: Look, name: string): void {
    const { color, leather } = dressOf(look);
    const c = linear(color);
    this.jacket.set(c.x, c.y, c.z, leather ? 1 : 0);
    const who = riderOf(look);
    EDGE[who].forEach((light, side) => this.edge[side].copy(linear(light)));
    this.tall = tallOf(name);
  }
}

/**
 * Skin, hair and cloth. `map`: colours, with alpha saying whether a spot is there, or how much of a jacket takes
 * the dye.
 * `relief`: folds (across, up) and how open a spot is to light.
 */
export function personMaterial(air: Air, u: PersonUniforms, map: Texture, relief: Texture, options: { fine: boolean; smooth: boolean; night?: boolean }, road?: { value: Vector2 }): ShaderMaterial {
  const m = new ShaderMaterial({
    uniforms: {
      ...air, uParts: { value: u.parts }, uMap: { value: map }, uRelief: { value: relief },
      uJacket: { value: u.jacket }, uEdge: { value: u.edge },
      ...(road ? { uRoadAt: road } : {}), uShut: { value: u.shut }, uEye: { value: new Vector4(...u.head.eye, u.head.lid) },
    },
    defines: { PIECES: u.parts.length, SKIN: 1, ...(options.fine ? { FINE: 1 } : {}), ...(options.smooth ? { SMOOTH: 1 } : {}), ...(road ? { ROAD: 1 } : {}), ...(options.night ? { NIGHT: 1 } : {}) },
    side: DoubleSide,
    vertexShader: /* glsl */ `
      #ifdef ROAD
        ${AIR}
        uniform vec2 uRoadAt; flat varying vec3 vFall;
      #endif
      ${JOINED}
      uniform vec2 uShut; uniform vec4 uEye;
      varying vec2 vUv; varying vec3 vN, vP, vT; varying float vOpen, vLid; varying vec2 vLook; flat varying int vKind;
      /** Lids and lashes turn about the middle of the eye. */
      vec3 blink(vec3 p) {
        if (part.z < 0.5) return p;
        float a = part.z / 255.0 * uEye.w * (p.x > 0.0 ? uShut.x : uShut.y);
        vec2 d = p.yz - uEye.yz;
        return vec3(p.x, uEye.yz + vec2(d.x * cos(a) - d.y * sin(a), d.x * sin(a) + d.y * cos(a)));
      }
      void main() {
        vec3 lidded = blink(position);
        #define position lidded
        ${PLACE}
        #undef position
        #ifdef ROAD
          vFall = lightOn(uRoadAt, 1.5);
        #endif
        vUv = uv;
        vN = mat3(modelMatrix) * (mat3(m) * normal);
        vP = w.xyz;
        // Which way the picture runs, as an angle about the normal: see turns in art/graft.py.
        vT = vec3(0.0);
        if (part.w > 0.5) {
          vec3 n = normalize(normal);
          float s = n.z >= 0.0 ? 1.0 : -1.0, a = -1.0 / (s + n.z), b = n.x * n.y * a, turn = (part.w - 1.0) / 254.0 * 6.2831853;
          vT = mat3(modelMatrix) * (mat3(m) * (cos(turn) * vec3(1.0 + s * n.x * n.x * a, s * b, -s * n.x) + sin(turn) * vec3(b, s + n.y * n.y * a, -n.y)));
        }
        vKind = int(part.x + 0.5);
        // For skin: how much light from behind finds it. The middle of a face gets none, or it would glow on the sides of the nose.
        vOpen = vKind == ${KIND.SKIN} ? smoothstep(0.022, 0.050, abs(position.x)) : part.y / 255.0;
        vLook = normal.xy;
        // A lid that closes comes out of the fold it lay in.
        vLid = vKind == ${KIND.SKIN} ? part.z / 255.0 * (position.x > 0.0 ? uShut.x : uShut.y) : 0.0;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      ${AIR}
      uniform sampler2D uMap, uRelief;
      uniform vec4 uJacket; uniform vec3 uEdge[2];
      #ifdef ROAD
        flat varying vec3 vFall;
      #endif
      varying vec2 vUv; varying vec3 vN, vP, vT; varying float vOpen, vLid; varying vec2 vLook; flat varying int vKind;
      /** The room as something dull mirrors it. */
      vec3 room(vec3 r, float lod) {
        return dome(normalize(vec3(r.x, abs(r.y) + 0.08, r.z)), lod) * mix(0.25, 1.0, smoothstep(-0.45, 0.35, r.y));
      }
      /** Light from behind, from the left and from the right of the picture, however a figure is turned. */
      vec3 behind(vec3 n, float nv) {
        vec3 q = mat3(viewMatrix) * n;
        vec2 lit = max(vec2(-0.85, 0.85) * q.x + 0.25 * q.y - 0.45 * q.z, 0.0);
        vec3 edge = (uEdge[0] * lit.x + uEdge[1] * lit.y) * pow(1.0 - nv, 2.2) * 1.4;
        #if defined(ROAD) && !defined(NIGHT)
          edge *= 0.12; // nobody has neon behind them at noon
        #endif
        return edge;
      }
      void main() {
        vec4 t = texture2D(uMap, vUv);
        vec3 v = normalize(cameraPosition - vP), flat_ = normalize(vN);
        if (!gl_FrontFacing) flat_ = -flat_;
        // Which way u and v grow here; art/bake.py works them out the same way.
        vec3 p1 = dFdx(vP), p2 = dFdy(vP);
        vec2 u1 = dFdx(vUv), u2 = dFdy(vUv);
        vec3 a1 = cross(p2, flat_), a2 = cross(flat_, p1);
        vec3 across = a1 * u1.x + a2 * u2.x, up = a1 * u1.y + a2 * u2.y;
        float k = inversesqrt(max(max(dot(across, across), dot(up, up)), 1e-20));
        vec3 relief = texture2D(uRelief, vUv).xyz;
        vec2 xy = (relief.xy * 255.0 - 127.5) / 127.5;
        across *= k;
        up *= k;
        if (dot(vT, vT) > 0.01) {
          across = normalize(vT - flat_ * dot(vT, flat_));
          up = cross(across, normalize(vN));
        }
        vec3 n = normalize(across * xy.x + up * xy.y + flat_ * sqrt(max(0.05, 1.0 - dot(xy, xy))));
        float open = vKind == ${KIND.SKIN} ? mix(relief.z, 1.0, vLid) : relief.z, alpha = 1.0;
        vec3 sun = uSunCol, h = normalize(uSun + v);
        float nl = dot(n, uSun), nv = max(dot(n, v), 0.0), nh = max(dot(n, h), 0.0);
        float edge = pow(1.0 - nv, 5.0);
        vec3 amb = mix(mix(uSky * 0.72 + sun * 0.05, uSky, max(n.y, 0.0)), (uSky + sun * max(uSun.y, 0.0)) * 0.22, max(-n.y, 0.0));
        #ifdef ROAD
          // Under trees and awnings, between houses, by lamplight: as the ground they stand on.
          #ifdef NIGHT
            amb = mix(vFall * 0.55 + uSky, vFall * 1.05 + uSky, n.y * 0.5 + 0.5) + vec3(0.16, 0.115, 0.095);
          #else
            float bright = clamp((dot(vFall, vec3(0.333)) - dot(uSky, vec3(0.26))) / max(dot(uSunCol, vec3(0.333)) * max(uSun.y, 0.05), 0.01), 0.0, 1.0);
            sun *= bright;
            amb *= mix(0.62, 1.0, bright);
          #endif
        #endif
        float shade = smoothstep(0.04, 0.55, open);
        // What a spot itself is coloured; dark things catch a little of the light behind them too.
        vec3 c, own = vec3(0.0);
        if (vKind == ${KIND.SKIN}) {
          // Light gets a little way round corners under the skin, red furthest.
          vec3 wrap = vec3(0.44, 0.20, 0.13);
          vec3 lit = clamp((nl + wrap) / ((1.0 + wrap) * (1.0 + wrap)), 0.0, 1.0);
          vec3 dim = pow(vec3(open), vec3(0.70, 0.95, 1.05));
          // Pale skin in full light stays skin and does not turn into paper.
          own = t.rgb * mix(0.90, 0.74, smoothstep(0.30, 0.75, t.g));
          c = own * (amb * dim + sun * lit * mix(dim, vec3(1.0), 0.35) * shade);
          c += sun * (pow(nh, 18.0) * 0.045 + pow(nh, 80.0) * 0.10) * max(nl, 0.0) * shade * t.a;
          #ifdef FINE
            c += room(reflect(-v, n), 4.0) * (0.022 + 0.30 * edge) * open * open * t.a;
          #endif
        } else if (vKind == ${KIND.LOCK}) {
          // Hair that brings its own colour, as a closed shape: it shines along the head, in a band that follows the light.
          own = t.rgb;
          float soft = clamp(nl * 0.6 + 0.4, 0.0, 1.0), band = dot(normalize(vec3(0.0, 1.0, 0.0) - n * n.y + 0.0001), h);
          c = own * (amb * open + sun * soft * shade);
          c += sun * soft * shade * (0.05 + own * 0.8) * pow(max(1.0 - band * band, 0.0), 24.0) * max(nl, 0.0);
          #ifdef FINE
            c += room(reflect(-v, n), 5.0) * (0.02 + 0.10 * edge) * open * open;
          #endif
          alpha = t.a;
        } else if (vKind == ${KIND.EYE}) {
          c = t.rgb * (amb + sun * max(nl, 0.0) * shade) * mix(open, 1.0, 0.25);
          // As drawn: a large light above the pupil and a small one across from it, on the same side of both eyes, wherever they look.
          float lights = smoothstep(0.115, 0.085, distance(vLook, vec2(-0.19, 0.21))) + 0.5 * smoothstep(0.060, 0.040, distance(vLook, vec2(0.20, -0.20)));
          c += (amb * 0.75 + sun * 0.35) * lights * open + room(reflect(-v, flat_), 3.0) * (0.015 + 0.5 * edge) * shade;
        } else {
          float gloss = 9.0, shine = 0.03, mirror = 0.0;
          vec3 base = t.rgb;
          if (vKind == ${KIND.JACKET}) {
            base = mix(base, base * uJacket.rgb * 1.65, t.a);
            gloss = mix(12.0, 26.0, uJacket.w);
            shine = mix(0.030, 0.11, uJacket.w);
            mirror = uJacket.w * 0.07;
          } else if (vKind == ${KIND.TROUSERS} || vKind == ${KIND.CLOTH}) {
            // As painted.
          } else if (vKind == ${KIND.GEAR}) {
            gloss = 20.0;
            shine = 0.05;
          } else {
            gloss = 60.0;
            // Metal mirrors, the holes in it do not.
            shine = vKind == ${KIND.METAL} ? 0.9 * smoothstep(0.05, 0.40, base.g) : 0.12;
            mirror = shine * 0.6;
          }
          if (!gl_FrontFacing) open *= 0.45;
          own = base;
          c = base * (amb * open + sun * max(nl, 0.0) * shade);
          c += sun * shine * pow(nh, gloss) * max(nl, 0.0) * shade;
          // Fluff catches the light from behind.
          c += (amb + sun * 0.25) * base * pow(1.0 - nv, 3.0) * 0.35 * open;
          #ifdef FINE
            c += room(reflect(-v, n), 4.0) * mirror * (0.6 + edge) * open * open;
          #endif
        }
        if (vKind != ${KIND.EYE}) {
          // Black cloth takes little of it, and next to nothing reaches the floor.
          float much = (vKind == ${KIND.SKIN} ? vOpen : 1.0) * (0.35 + 0.65 * smoothstep(0.0, 0.7, vP.y));
          if (vKind == ${KIND.SKIN}) much *= 0.45 * (1.0 - nv);
          c += behind(n, nv) * (0.16 + 0.84 * clamp(own * 3.0, 0.0, 1.0)) * open * much;
        }
        #ifdef SMOOTH
          alpha = clamp((alpha - 0.5) / max(fwidth(alpha), 0.0001) + 0.5, 0.0, 1.0);
          if (alpha < 0.05) discard;
        #else
          if (alpha < 0.5) discard;
          alpha = 1.0;
        #endif
        gl_FragColor = vec4(film(haze(c, vP)).rgb, alpha);
      }`,
  });
  if (options.smooth) {
    m.alphaToCoverage = true;
    // The alpha is for the edges only: written into the picture it would let the page behind shine through.
    m.blending = CustomBlending;
    m.blendSrc = OneFactor;
    m.blendDst = ZeroFactor;
    m.blendSrcAlpha = m.blendDstAlpha = OneFactor;
  }
  return m;
}
