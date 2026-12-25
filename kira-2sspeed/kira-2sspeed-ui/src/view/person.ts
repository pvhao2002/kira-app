import { CustomBlending, DoubleSide, Matrix4, OneFactor, ShaderMaterial, Vector2, Vector3, Vector4, ZeroFactor, type Texture } from 'three';
import type { Who } from '../art/load';
import type { PeopleHead } from '../art/motion';
import type { Look } from '../shop/catalog';
import { AIR, linear, type Air } from './air';
import { tasteOf } from './taste';
import { dressOf, JOINED, PLACE, riderOf } from './vehicle';

/** What a corner is made of. The numbers are the ones of `KINDS` in `art/figures.py`. */
export const KIND = { SKIN: 0, CLOTH: 1, JACKET: 2, HAIR: 3, EYE: 4, LEATHER: 5, METAL: 6, TROUSERS: 7, LASH: 8, GEAR: 9 };

/** The lights behind people, to the left and to the right of the picture: embers for him, neon for her. They belong to the person, not to the jacket. */
const EDGE: Record<Who, readonly [left: number, right: number]> = { nam: [0xff6a1c, 0xc23a78], nu: [0x2f7bff, 0x9a45f5] };

/** Joints and colours of one person. */
export class PersonUniforms {
  readonly parts: Matrix4[];
  readonly jacket = new Vector4(1, 1, 1, 0);
  readonly tone = new Vector3(1, 1, 1);
  readonly hair = new Vector3();
  readonly tips = new Vector3();
  readonly legs = new Vector4(1, 1, 1, 0);
  readonly top = new Vector3(1, 1, 1);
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
    const { skin, hair, tips, legs, dyed, top, tall } = tasteOf(name, who);
    this.tone.set(...skin);
    this.hair.copy(linear(hair));
    this.tips.copy(linear(tips));
    const l = linear(legs);
    this.legs.set(l.x, l.y, l.z, dyed);
    this.top.copy(linear(top));
    this.tall = tall;
  }
}

/**
 * Skin, hair and cloth. `map`: colours, with alpha saying how much of a spot is skin and not short hair, or how much of a jacket takes
 * the dye; in the strands of hair how light each is, where it shines and whether it is there.
 * `relief`: folds (across, up) and how open a spot is to light.
 */
export function personMaterial(air: Air, u: PersonUniforms, map: Texture, relief: Texture, options: { fine: boolean; smooth: boolean }): ShaderMaterial {
  const m = new ShaderMaterial({
    uniforms: {
      ...air, uParts: { value: u.parts }, uMap: { value: map }, uRelief: { value: relief },
      uJacket: { value: u.jacket }, uTone: { value: u.tone }, uHair: { value: u.hair }, uTips: { value: u.tips }, uLegs: { value: u.legs }, uTop: { value: u.top }, uEdge: { value: u.edge },
      uShut: { value: u.shut }, uEye: { value: new Vector4(...u.head.eye, u.head.lid) },
    },
    defines: { PIECES: u.parts.length, SKIN: 1, ...(options.fine ? { FINE: 1 } : {}), ...(options.smooth ? { SMOOTH: 1 } : {}) },
    side: DoubleSide,
    vertexShader: /* glsl */ `
      ${JOINED}
      uniform vec2 uShut; uniform vec4 uEye;
      varying vec2 vUv; varying vec3 vN, vP; varying float vOpen, vTip; varying vec2 vLook; flat varying int vKind;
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
        vUv = uv;
        vN = mat3(modelMatrix) * (mat3(m) * normal);
        vP = w.xyz;
        vKind = int(part.x + 0.5);
        // For skin: how much light from behind finds it. The middle of a face gets none, or it would glow on the sides of the nose.
        vOpen = vKind == ${KIND.SKIN} ? smoothstep(0.022, 0.050, abs(position.x)) : part.y / 255.0;
        vLook = normal.xy;
        // Hair is dyed from the jaw down; a lid that closes comes out of the fold it lay in.
        vTip = vKind == ${KIND.SKIN} ? part.z / 255.0 * (position.x > 0.0 ? uShut.x : uShut.y) : smoothstep(0.08, 0.34, uEye.y - position.y);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      ${AIR}
      uniform sampler2D uMap, uRelief;
      uniform vec4 uJacket, uLegs; uniform vec3 uTone, uHair, uTips, uTop, uEdge[2];
      varying vec2 vUv; varying vec3 vN, vP; varying float vOpen, vTip; varying vec2 vLook; flat varying int vKind;
      /** The room as something dull mirrors it. */
      vec3 room(vec3 r, float lod) {
        return dome(normalize(vec3(r.x, abs(r.y) + 0.08, r.z)), lod) * mix(0.25, 1.0, smoothstep(-0.45, 0.35, r.y));
      }
      /** Light from behind, from the left and from the right of the picture, however a figure is turned. */
      vec3 behind(vec3 n, float nv) {
        vec3 q = mat3(viewMatrix) * n;
        vec2 lit = max(vec2(-0.85, 0.85) * q.x + 0.25 * q.y - 0.45 * q.z, 0.0);
        return (uEdge[0] * lit.x + uEdge[1] * lit.y) * pow(1.0 - nv, 2.2) * 1.4;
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
        vec3 n = normalize(across * k * xy.x + up * k * xy.y + flat_ * sqrt(max(0.05, 1.0 - dot(xy, xy))));
        float open = vKind == ${KIND.SKIN} ? mix(relief.z, 1.0, vTip) : relief.z, alpha = 1.0;
        vec3 sun = uSunCol, h = normalize(uSun + v);
        float nl = dot(n, uSun), nv = max(dot(n, v), 0.0), nh = max(dot(n, h), 0.0);
        float edge = pow(1.0 - nv, 5.0);
        vec3 amb = mix(mix(uSky * 0.72 + sun * 0.05, uSky, max(n.y, 0.0)), (uSky + sun * max(uSun.y, 0.0)) * 0.22, max(-n.y, 0.0));
        float shade = smoothstep(0.04, 0.55, open);
        // What a spot itself is coloured; dark things catch a little of the light behind them too.
        vec3 c, own = vec3(0.0);
        if (vKind == ${KIND.SKIN}) {
          // Light gets a little way round corners under the skin, red furthest.
          vec3 wrap = vec3(0.44, 0.20, 0.13);
          vec3 lit = clamp((nl + wrap) / ((1.0 + wrap) * (1.0 + wrap)), 0.0, 1.0);
          vec3 dim = pow(vec3(open), vec3(0.70, 0.95, 1.05));
          own = mix(uHair * 1.25, t.rgb * uTone, t.a * t.a);
          c = own * (amb * dim + sun * lit * mix(dim, vec3(1.0), 0.35) * shade);
          c += sun * (pow(nh, 18.0) * 0.045 + pow(nh, 80.0) * 0.10) * max(nl, 0.0) * shade * t.a;
          #ifdef FINE
            c += room(reflect(-v, n), 4.0) * (0.022 + 0.30 * edge) * open * open * t.a;
          #endif
        } else if (vKind == ${KIND.HAIR}) {
          open = vOpen;
          vec3 strand = normalize(up);
          vec3 base = mix(uHair, uTips, vTip) * (0.40 + 1.7 * t.r);
          float shift = (t.b - 0.3) * 0.55, soft = clamp(dot(flat_, uSun) * 0.6 + 0.4, 0.0, 1.0);
          float s1 = dot(normalize(strand + flat_ * (shift - 0.10)), h), s2 = dot(normalize(strand + flat_ * (shift + 0.20)), h);
          own = base * 2.0;
          c = base * (amb + sun * soft) * open;
          c += sun * soft * open * (0.075 * pow(max(1.0 - s1 * s1, 0.0), 70.0) + base * 1.5 * pow(max(1.0 - s2 * s2, 0.0), 16.0));
          #ifdef FINE
            // Every strand mirrors the room at its own height: no lamp shows as one bright patch.
            c += room(reflect(-v, normalize(flat_ + strand * (t.b - 0.5) * 1.3)), 5.5) * (0.02 + 0.10 * edge) * open * open;
          #endif
          // Small versions of the picture lose their strands; lift them, so that hair stays full from afar.
          alpha = t.a * (1.0 + 0.30 * max(0.0, log2(max(length(abs(u1) + abs(u2)) * 700.0, 1.0))));
        } else if (vKind == ${KIND.LASH}) {
          c = (vec3(0.012, 0.009, 0.008) + t.rgb) * (amb + sun * 0.3);
          alpha = t.a * (1.0 + 0.30 * max(0.0, log2(max(length(abs(u1) + abs(u2)) * 700.0, 1.0))));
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
          } else if (vKind == ${KIND.TROUSERS}) {
            base = mix(base, uLegs.rgb * dot(base, vec3(2.6, 5.4, 2.0)), uLegs.w);
          } else if (vKind == ${KIND.CLOTH}) {
            base *= uTop;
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
        if (vKind != ${KIND.EYE} && vKind != ${KIND.LASH}) {
          // Black cloth takes little of it, hair half, and next to nothing reaches the floor.
          float much = (vKind == ${KIND.HAIR} ? 0.55 : vKind == ${KIND.SKIN} ? vOpen : 1.0) * (0.35 + 0.65 * smoothstep(0.0, 0.7, vP.y));
          c += behind(vKind == ${KIND.HAIR} ? flat_ : n, nv) * (0.16 + 0.84 * clamp(own * 3.0, 0.0, 1.0)) * open * much;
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
